import { describe, expect, it } from 'vitest';
import { createSeedStoreData } from '../db/seedData';
import type { Expense } from '../types/models';
import { canEditAttendanceDate, toLocalDateString } from '../utils/date';
import {
  canAddBillToSite,
  canDeleteBill,
  canEditBill,
  canManageMembers,
  canManageSites,
  canManageWorkersOnSite,
  getVisibleExpenses,
  getVisibleMembers,
  getVisibleSites,
  getVisibleWorkers,
} from '../utils/rbac';

describe('RBAC permissions & scoping (ADJS Ledger)', () => {
  const now = new Date(2026, 11, 10, 14, 30, 0); // Dec 10, 2026 14:30 local
  const seed = createSeedStoreData('dev-1', now);
  const owner = seed.members.find((m) => m.role === 'owner')!;
  const head1 = seed.members.find((m) => m.phone === '9800000002')!;
  const head2 = seed.members.find((m) => m.phone === '9800000003')!;

  it('Owner sees all 6 sites and 5 users; Site Head sees only assigned sites & workers', () => {
    const ownerSites = getVisibleSites(owner, seed.sites, seed.site_assignments);
    expect(ownerSites).toHaveLength(6);

    const ownerMembers = getVisibleMembers(owner, seed.members, seed.site_assignments);
    expect(ownerMembers).toHaveLength(5);

    const head1Sites = getVisibleSites(head1, seed.sites, seed.site_assignments);
    expect(head1Sites).toHaveLength(2);
    expect(head1Sites.map((s) => s.name)).toContain('Sunrise Residency');
    expect(head1Sites.map((s) => s.name)).toContain('Metro Plaza Commercial');

    const head1Members = getVisibleMembers(head1, seed.members, seed.site_assignments);
    expect(head1Members.map((m) => m.phone).sort()).toEqual(['9800000002', '9800000005']);

    const head1Workers = getVisibleWorkers(head1, seed.workers, seed.site_assignments);
    const head1SiteIds = head1Sites.map((s) => s.id);
    expect(head1Workers.length).toBeGreaterThan(0);
    for (const w of head1Workers) {
      expect(head1SiteIds).toContain(w.site_id);
    }
  });

  it('Owner has full site/member management permissions; Site Head does not', () => {
    expect(canManageSites(owner)).toBe(true);
    expect(canManageMembers(owner)).toBe(true);
    expect(canManageSites(head1)).toBe(false);
    expect(canManageMembers(head1)).toBe(false);
  });

  it('Site Head can add bills & manage People only on assigned sites', () => {
    const head1Sites = getVisibleSites(head1, seed.sites, seed.site_assignments);
    const assignedSiteId = head1Sites[0].id;
    const unassignedSite = seed.sites.find(
      (s) => head1Sites.every((es) => es.id !== s.id)
    )!;

    expect(canAddBillToSite(head1, assignedSiteId, seed.site_assignments)).toBe(true);
    expect(canAddBillToSite(head1, unassignedSite.id, seed.site_assignments)).toBe(false);
    expect(canAddBillToSite(owner, unassignedSite.id, seed.site_assignments)).toBe(true);

    expect(canManageWorkersOnSite(head1, assignedSiteId, seed.site_assignments)).toBe(true);
    expect(canManageWorkersOnSite(head1, unassignedSite.id, seed.site_assignments)).toBe(false);
    expect(canManageWorkersOnSite(owner, unassignedSite.id, seed.site_assignments)).toBe(true);
  });

  it("Site Head can edit/delete ONLY today's bills created by themselves", () => {
    const todayStr = toLocalDateString(now);
    const head1Sites = getVisibleSites(head1, seed.sites, seed.site_assignments);
    const assignedSiteId = head1Sites[0].id;

    const head1TodayBill: Expense = {
      id: 'bill-1',
      site_id: assignedSiteId,
      date: todayStr,
      category: 'Materials',
      vendor: 'Cement Store',
      amount: 5000,
      payment_mode: 'Cash',
      notes: '',
      photo_data_url: null,
      created_by: head1.id,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      deleted_at: null,
      sync_status: 'pending',
      updated_by: head1.id,
    };

    expect(canEditBill(head1, head1TodayBill, seed.site_assignments, now)).toBe(true);
    expect(canDeleteBill(head1, head1TodayBill, seed.site_assignments, now)).toBe(true);
    expect(canEditBill(owner, head1TodayBill, seed.site_assignments, now)).toBe(true);
    expect(canEditBill(head2, head1TodayBill, seed.site_assignments, now)).toBe(false);

    const tomorrow = new Date(2026, 11, 11, 9, 0, 0);
    expect(canEditBill(head1, head1TodayBill, seed.site_assignments, tomorrow)).toBe(false);
    expect(canDeleteBill(head1, head1TodayBill, seed.site_assignments, tomorrow)).toBe(false);
    expect(canEditBill(owner, head1TodayBill, seed.site_assignments, tomorrow)).toBe(true);
    expect(canDeleteBill(owner, head1TodayBill, seed.site_assignments, tomorrow)).toBe(true);
  });

  it('Attendance edit window: Site Head current month up to Today only; Owner any past/current month up to Today', () => {
    expect(canEditAttendanceDate('site_head', '2026-12-10', now)).toBe(true);
    expect(canEditAttendanceDate('site_head', '2026-12-01', now)).toBe(true);
    expect(canEditAttendanceDate('site_head', '2026-12-11', now)).toBe(false); // future
    expect(canEditAttendanceDate('site_head', '2026-11-30', now)).toBe(false); // past month

    expect(canEditAttendanceDate('owner', '2026-11-30', now)).toBe(true);
    expect(canEditAttendanceDate('owner', '2026-12-10', now)).toBe(true);
    expect(canEditAttendanceDate('owner', '2026-12-11', now)).toBe(false); // future
  });

  it('Site Head only sees expenses for their assigned sites', () => {
    const head1Expenses = getVisibleExpenses(head1, seed.expenses, seed.site_assignments);
    const head1SiteIds = getVisibleSites(head1, seed.sites, seed.site_assignments).map(
      (s) => s.id
    );
    expect(head1Expenses.length).toBeGreaterThan(0);
    for (const exp of head1Expenses) {
      expect(head1SiteIds).toContain(exp.site_id);
    }
  });
});
