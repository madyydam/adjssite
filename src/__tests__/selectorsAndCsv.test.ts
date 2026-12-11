import { describe, expect, it } from 'vitest';
import { createSeedStoreData } from '../db/seedData';
import { generateUuid } from '../utils/crypto';
import { escapeCsvCell, expensesToCsv } from '../utils/csv';
import {
  computeDashboardMetrics,
  computeDayAttendanceSummary,
  computeMonthDaysSummary,
  computeMonthsForYearSummary,
  getAvailableAttendanceYears,
} from '../utils/selectors';

describe('Dashboard selectors, drill-down attendance, CSV & UUID', () => {
  const now = new Date(2026, 11, 10, 12, 0, 0); // Dec 10, 2026
  const seed = createSeedStoreData('dev-test', now);
  const owner = seed.members.find((m) => m.role === 'owner')!;
  const head1 = seed.members.find((m) => m.phone === '9800000002')!;

  it('computes scoped dashboard KPIs & Leave counts for Owner vs Site Head', () => {
    const ownerMetrics = computeDashboardMetrics(
      owner,
      seed.sites,
      seed.members,
      seed.site_assignments,
      seed.workers,
      seed.expenses,
      seed.attendance,
      now
    );
    expect(ownerMetrics.totalSitesCount).toBe(6);
    expect(ownerMetrics.activeSitesCount).toBe(5);
    expect(ownerMetrics.siteHeadsCount).toBe(4);
    expect(ownerMetrics.activeWorkersCount).toBe(8);
    expect(ownerMetrics.totalExpenses).toBe(24500 + 9600 + 6800 + 14200 + 11350);
    // Today seeded: w1=present, w2=half_day, w5=present; remaining 5 workers unmarked=Leave
    expect(ownerMetrics.attendanceToday.present).toBe(2);
    expect(ownerMetrics.attendanceToday.halfDay).toBe(1);
    expect(ownerMetrics.attendanceToday.late).toBe(0);
    expect(ownerMetrics.attendanceToday.leave).toBe(5);

    const head1Metrics = computeDashboardMetrics(
      head1,
      seed.sites,
      seed.members,
      seed.site_assignments,
      seed.workers,
      seed.expenses,
      seed.attendance,
      now
    );
    expect(head1Metrics.totalSitesCount).toBe(2);
    expect(head1Metrics.totalExpenses).toBe(24500 + 9600);
    // head1 has w1..w4 on site0 + w5 on site1 = 5 workers; 3 marked + 2 unmarked (w3, w4)=Leave
    expect(head1Metrics.attendanceToday.expectedWorkers).toBe(5);
    expect(head1Metrics.attendanceToday.leave).toBe(2);
  });

  it('computes Site -> Year -> Month -> Day summaries with unmarked = Leave', () => {
    const site0Id = seed.sites[0].id; // 4 active workers (w1..w4)
    const years = getAvailableAttendanceYears(site0Id, seed.attendance, now);
    expect(years).toContain(2026);
    expect(years).toContain(2025);

    const months2026 = computeMonthsForYearSummary(site0Id, 2026, seed.attendance);
    expect(months2026).toHaveLength(12);
    const decSummary = months2026.find((m) => m.month === 12)!;
    expect(decSummary.markedDays).toBe(1);
    expect(decSummary.presentMarks).toBe(1);
    expect(decSummary.halfDayMarks).toBe(1);
    expect(decSummary.lateMarks).toBe(0);

    const decDays = computeMonthDaysSummary(site0Id, 2026, 12, seed.workers, seed.attendance);
    expect(decDays).toHaveLength(31);

    const dec10 = computeDayAttendanceSummary(site0Id, '2026-12-10', seed.workers, seed.attendance);
    expect(dec10.present).toBe(1);
    expect(dec10.halfDay).toBe(1);
    expect(dec10.late).toBe(0);
    expect(dec10.leave).toBe(2); // w3 & w4 unmarked = Leave

    // Moving w2 from half_day to late moves count from halfDay to late
    const w2Id = seed.workers.filter((w) => w.site_id === site0Id)[1].id;
    const withLate = seed.attendance.map((a) =>
      a.site_id === site0Id && a.worker_id === w2Id && a.date === '2026-12-10'
        ? { ...a, status: 'late' as const }
        : a
    );
    const dec10Late = computeDayAttendanceSummary(site0Id, '2026-12-10', seed.workers, withLate);
    expect(dec10Late.halfDay).toBe(0);
    expect(dec10Late.late).toBe(1);
    expect(dec10Late.leave).toBe(2);
  });

  it('excludes deleted sites from active dashboard totals', () => {
    const deletedSiteId = seed.sites[0].id;
    const sitesAfterDelete = seed.sites.map((s) =>
      s.id === deletedSiteId ? { ...s, deleted_at: now.toISOString() } : s
    );
    const metricsAfterDelete = computeDashboardMetrics(
      owner,
      sitesAfterDelete,
      seed.members,
      seed.site_assignments,
      seed.workers,
      seed.expenses,
      seed.attendance,
      now
    );
    const breakdownSum = metricsAfterDelete.siteBreakdown.reduce(
      (sum, row) => sum + row.totalAmount,
      0
    );
    expect(metricsAfterDelete.totalExpenses).toBe(breakdownSum);
  });

  it('escapes CSV cells and generates valid UUIDv4 strings', () => {
    expect(escapeCsvCell('Simple')).toBe('Simple');
    expect(escapeCsvCell('Cement, 50 Bags')).toBe('"Cement, 50 Bags"');
    expect(escapeCsvCell('Said "OK"')).toBe('"Said ""OK"""');

    const sitesById = Object.fromEntries(seed.sites.map((s) => [s.id, s]));
    const membersById = Object.fromEntries(seed.members.map((m) => [m.id, m]));
    const csv = expensesToCsv(seed.expenses.slice(0, 2), sitesById, membersById);
    expect(csv.split('\r\n')).toHaveLength(3);

    const u1 = generateUuid();
    const u2 = generateUuid();
    expect(u1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(u1).not.toBe(u2);
  });
});
