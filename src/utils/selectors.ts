import type {
  AttendanceRecord,
  Expense,
  Member,
  Site,
  SiteAssignment,
  Worker,
} from '../types/models';
import {
  buildLocalDate,
  getDaysInMonth,
  isSameMonth,
  MONTHS_FULL,
  pad2,
  toLocalDateString,
} from './date';
import {
  activeRecords,
  getVisibleAttendance,
  getVisibleExpenses,
  getVisibleMembers,
  getVisibleSites,
  getVisibleWorkers,
} from './rbac';

export interface SiteExpenseSummary {
  site: Site;
  totalAmount: number;
  monthAmount: number;
  billCount: number;
  siteHeadCount: number;
  workerCount: number;
}

export interface AttendanceSummaryCounts {
  present: number;
  halfDay: number;
  late: number;
  leave: number;
  totalMarked: number;
  expectedWorkers: number;
}

export interface DashboardMetrics {
  activeSitesCount: number;
  totalSitesCount: number;
  siteHeadsCount: number;
  activeWorkersCount: number;
  totalExpenses: number;
  monthExpenses: number;
  todayExpenses: number;
  attendanceToday: AttendanceSummaryCounts;
  siteBreakdown: SiteExpenseSummary[];
}

export interface DayAttendanceSummary {
  date: string;
  day: number;
  present: number;
  halfDay: number;
  late: number;
  leave: number;
  totalWorkers: number;
  hasRecords: boolean;
}

export interface MonthAttendanceSummary {
  year: number;
  month: number; // 1..12
  label: string;
  markedDays: number;
  presentMarks: number;
  halfDayMarks: number;
  lateMarks: number;
}

export function getSiteAssignedHeadIds(
  siteId: string,
  assignments: SiteAssignment[],
  members: Member[]
): string[] {
  const activeHeadIds: Record<string, boolean> = {};
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.deleted_at === null && m.active) {
      activeHeadIds[m.id] = true;
    }
  }
  const seen: Record<string, boolean> = {};
  const result: string[] = [];
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (
      a.deleted_at === null &&
      a.site_id === siteId &&
      activeHeadIds[a.member_id] &&
      !seen[a.member_id]
    ) {
      seen[a.member_id] = true;
      result.push(a.member_id);
    }
  }
  return result;
}

export function getSiteActiveWorkers(siteId: string, workers: Worker[]): Worker[] {
  return workers.filter(
    (w) => w.deleted_at === null && w.active && w.site_id === siteId
  );
}

export function formatWorkerLabel(worker: Pick<Worker, 'name' | 'phone'>): string {
  const name = worker.name.trim();
  const phone = worker.phone.trim();
  if (name && phone) return name;
  if (name) return name;
  if (phone) return phone;
  return 'Worker';
}

export function computeDayAttendanceSummary(
  siteId: string,
  dateStr: string,
  allWorkers: Worker[],
  allAttendance: AttendanceRecord[]
): DayAttendanceSummary {
  const siteWorkers = getSiteActiveWorkers(siteId, allWorkers);
  const activeWorkerSet: Record<string, boolean> = {};
  for (let i = 0; i < siteWorkers.length; i++) {
    activeWorkerSet[siteWorkers[i].id] = true;
  }

  let present = 0;
  let halfDay = 0;
  let late = 0;
  const markedWorkerIds: Record<string, boolean> = {};
  let anyRecord = false;

  for (let i = 0; i < allAttendance.length; i++) {
    const rec = allAttendance[i];
    if (rec.deleted_at !== null || rec.site_id !== siteId || rec.date !== dateStr) {
      continue;
    }
    anyRecord = true;
    if (!activeWorkerSet[rec.worker_id] || markedWorkerIds[rec.worker_id]) {
      continue;
    }
    if (rec.status === 'present') {
      markedWorkerIds[rec.worker_id] = true;
      present += 1;
    } else if (rec.status === 'half_day') {
      markedWorkerIds[rec.worker_id] = true;
      halfDay += 1;
    } else if (rec.status === 'late') {
      markedWorkerIds[rec.worker_id] = true;
      late += 1;
    }
    // Any unmarked or legacy non-present status falls into Leave
  }

  const markedCount = present + halfDay + late;
  const leave = Math.max(0, siteWorkers.length - markedCount);
  const day = Number(dateStr.split('-')[2] || '1');

  return {
    date: dateStr,
    day,
    present,
    halfDay,
    late,
    leave,
    totalWorkers: siteWorkers.length,
    hasRecords: anyRecord,
  };
}

export function getAvailableAttendanceYears(
  siteId: string,
  allAttendance: AttendanceRecord[],
  now: Date = new Date()
): number[] {
  const currentYear = now.getFullYear();
  const yearSet: Record<number, boolean> = {};
  yearSet[currentYear] = true;
  yearSet[currentYear - 1] = true;

  for (let i = 0; i < allAttendance.length; i++) {
    const rec = allAttendance[i];
    if (rec.deleted_at === null && rec.site_id === siteId) {
      const y = Number(rec.date.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000 && y <= 2100) {
        yearSet[y] = true;
      }
    }
  }

  return Object.keys(yearSet)
    .map((y) => Number(y))
    .sort((a, b) => b - a);
}

export function computeMonthsForYearSummary(
  siteId: string,
  year: number,
  allAttendance: AttendanceRecord[]
): MonthAttendanceSummary[] {
  const prefix = String(year) + '-';
  const siteYearRecs = allAttendance.filter(
    (a) => a.deleted_at === null && a.site_id === siteId && a.date.indexOf(prefix) === 0
  );

  const summaries: MonthAttendanceSummary[] = [];
  for (let m = 1; m <= 12; m++) {
    const monthPrefix = prefix + pad2(m) + '-';
    const monthRecs = siteYearRecs.filter((a) => a.date.indexOf(monthPrefix) === 0);
    const daySet: Record<string, boolean> = {};
    let presentMarks = 0;
    let halfDayMarks = 0;
    let lateMarks = 0;

    for (let i = 0; i < monthRecs.length; i++) {
      const rec = monthRecs[i];
      if (rec.status === 'present') {
        daySet[rec.date] = true;
        presentMarks += 1;
      } else if (rec.status === 'half_day') {
        daySet[rec.date] = true;
        halfDayMarks += 1;
      } else if (rec.status === 'late') {
        daySet[rec.date] = true;
        lateMarks += 1;
      }
    }

    summaries.push({
      year,
      month: m,
      label: MONTHS_FULL[m - 1],
      markedDays: Object.keys(daySet).length,
      presentMarks,
      halfDayMarks,
      lateMarks,
    });
  }

  return summaries;
}

export function computeMonthDaysSummary(
  siteId: string,
  year: number,
  month1To12: number,
  allWorkers: Worker[],
  allAttendance: AttendanceRecord[]
): DayAttendanceSummary[] {
  const daysCount = getDaysInMonth(year, month1To12);
  const result: DayAttendanceSummary[] = [];
  for (let day = 1; day <= daysCount; day++) {
    const dateStr = buildLocalDate(year, month1To12, day);
    result.push(computeDayAttendanceSummary(siteId, dateStr, allWorkers, allAttendance));
  }
  return result;
}

export function computeDashboardMetrics(
  actor: Member,
  allSites: Site[],
  allMembers: Member[],
  allAssignments: SiteAssignment[],
  allWorkers: Worker[],
  allExpenses: Expense[],
  allAttendance: AttendanceRecord[],
  now: Date = new Date()
): DashboardMetrics {
  const today = toLocalDateString(now);
  const visibleSites = getVisibleSites(actor, allSites, allAssignments);
  const visibleSiteIds: Record<string, boolean> = {};
  for (let i = 0; i < visibleSites.length; i++) {
    visibleSiteIds[visibleSites[i].id] = true;
  }

  const visibleHeads = getVisibleMembers(actor, allMembers, allAssignments).filter(
    (m) => m.active && m.role === 'site_head'
  );
  const visibleWorkers = getVisibleWorkers(actor, allWorkers, allAssignments).filter(
    (w) => w.active && Boolean(visibleSiteIds[w.site_id])
  );
  const visibleWorkerIds: Record<string, boolean> = {};
  for (let i = 0; i < visibleWorkers.length; i++) {
    visibleWorkerIds[visibleWorkers[i].id] = true;
  }

  const visibleExpenses = getVisibleExpenses(actor, allExpenses, allAssignments).filter(
    (e) => Boolean(visibleSiteIds[e.site_id])
  );
  const visibleAttendance = getVisibleAttendance(actor, allAttendance, allAssignments).filter(
    (a) => Boolean(visibleSiteIds[a.site_id])
  );

  let totalExpenses = 0;
  let monthExpenses = 0;
  let todayExpenses = 0;

  const totalBySite: Record<string, number> = {};
  const monthBySite: Record<string, number> = {};
  const countBySite: Record<string, number> = {};

  for (let i = 0; i < visibleExpenses.length; i++) {
    const e = visibleExpenses[i];
    totalExpenses += e.amount;
    totalBySite[e.site_id] = (totalBySite[e.site_id] || 0) + e.amount;
    countBySite[e.site_id] = (countBySite[e.site_id] || 0) + 1;

    if (isSameMonth(e.date, today)) {
      monthExpenses += e.amount;
      monthBySite[e.site_id] = (monthBySite[e.site_id] || 0) + e.amount;
    }
    if (e.date === today) {
      todayExpenses += e.amount;
    }
  }

  const todayRecs = visibleAttendance.filter(
    (a) => a.date === today && Boolean(visibleWorkerIds[a.worker_id])
  );
  const statusByWorker: Record<string, AttendanceRecord['status']> = {};
  const rank: Record<AttendanceRecord['status'], number> = {
    present: 3,
    late: 2,
    half_day: 1,
  };

  for (let i = 0; i < todayRecs.length; i++) {
    const rec = todayRecs[i];
    if (rec.status !== 'present' && rec.status !== 'half_day' && rec.status !== 'late') {
      continue;
    }
    const prev = statusByWorker[rec.worker_id];
    if (!prev || rank[rec.status] > rank[prev]) {
      statusByWorker[rec.worker_id] = rec.status;
    }
  }

  let present = 0;
  let halfDay = 0;
  let late = 0;
  const workerStatuses = Object.values(statusByWorker);
  for (let i = 0; i < workerStatuses.length; i++) {
    const st = workerStatuses[i];
    if (st === 'present') present += 1;
    else if (st === 'half_day') halfDay += 1;
    else if (st === 'late') late += 1;
  }

  const expectedWorkers = visibleWorkers.length;
  const totalMarked = present + halfDay + late;
  const leave = Math.max(0, expectedWorkers - totalMarked);

  const activeHeads = activeRecords(allMembers).filter(
    (m) => m.active && m.role === 'site_head'
  );
  const activeWorkers = activeRecords(allWorkers).filter((w) => w.active);

  const siteBreakdown: SiteExpenseSummary[] = visibleSites
    .map((site) => ({
      site,
      totalAmount: totalBySite[site.id] || 0,
      monthAmount: monthBySite[site.id] || 0,
      billCount: countBySite[site.id] || 0,
      siteHeadCount: getSiteAssignedHeadIds(site.id, allAssignments, activeHeads).length,
      workerCount: activeWorkers.filter((w) => w.site_id === site.id).length,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  return {
    activeSitesCount: visibleSites.filter((s) => s.status === 'active').length,
    totalSitesCount: visibleSites.length,
    siteHeadsCount: visibleHeads.length,
    activeWorkersCount: expectedWorkers,
    totalExpenses,
    monthExpenses,
    todayExpenses,
    attendanceToday: {
      present,
      halfDay,
      late,
      leave,
      totalMarked,
      expectedWorkers,
    },
    siteBreakdown,
  };
}
