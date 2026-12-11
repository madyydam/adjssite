import type {
  AttendanceRecord,
  Expense,
  Member,
  Site,
  SiteAssignment,
  Worker,
} from '../types/models';
import { toLocalDateString } from './date';

export function activeRecords<T extends { deleted_at: string | null }>(items: T[]): T[] {
  return items.filter((item) => item.deleted_at === null);
}

export function getAssignedSiteIds(member: Member, assignments: SiteAssignment[]): string[] {
  const seen: Record<string, boolean> = {};
  const result: string[] = [];
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (a.deleted_at === null && a.member_id === member.id && !seen[a.site_id]) {
      seen[a.site_id] = true;
      result.push(a.site_id);
    }
  }
  return result;
}

export function canManageSites(member: Member): boolean {
  return member.active && member.deleted_at === null && member.role === 'owner';
}

export function canManageMembers(member: Member): boolean {
  return member.active && member.deleted_at === null && member.role === 'owner';
}

export function canAssignSites(member: Member): boolean {
  return member.active && member.deleted_at === null && member.role === 'owner';
}

export function getVisibleSites(
  member: Member,
  sites: Site[],
  assignments: SiteAssignment[]
): Site[] {
  const activeSites = activeRecords(sites);
  if (member.role === 'owner') {
    return activeSites;
  }
  const allowed = getAssignedSiteIds(member, assignments);
  return activeSites.filter((s) => allowed.indexOf(s.id) !== -1);
}

export function getVisibleMembers(
  member: Member,
  members: Member[],
  assignments: SiteAssignment[]
): Member[] {
  const nonDeleted = activeRecords(members);
  if (member.role === 'owner') {
    return nonDeleted;
  }
  const mySiteIds = getAssignedSiteIds(member, assignments);
  const coWorkerIds: Record<string, boolean> = {};
  coWorkerIds[member.id] = true;
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (a.deleted_at === null && mySiteIds.indexOf(a.site_id) !== -1) {
      coWorkerIds[a.member_id] = true;
    }
  }
  return nonDeleted.filter((m) => Boolean(coWorkerIds[m.id]));
}

export function getVisibleWorkers(
  member: Member,
  workers: Worker[],
  assignments: SiteAssignment[]
): Worker[] {
  const nonDeleted = activeRecords(workers);
  if (member.role === 'owner') {
    return nonDeleted;
  }
  const allowed = getAssignedSiteIds(member, assignments);
  return nonDeleted.filter((w) => allowed.indexOf(w.site_id) !== -1);
}

export function canManageWorkersOnSite(
  member: Member,
  siteId: string,
  assignments: SiteAssignment[]
): boolean {
  if (!member.active || member.deleted_at !== null) return false;
  if (member.role === 'owner') return true;
  const allowed = getAssignedSiteIds(member, assignments);
  return allowed.indexOf(siteId) !== -1;
}

export function getVisibleExpenses(
  member: Member,
  expenses: Expense[],
  assignments: SiteAssignment[]
): Expense[] {
  const nonDeleted = activeRecords(expenses);
  if (member.role === 'owner') {
    return nonDeleted;
  }
  const allowed = getAssignedSiteIds(member, assignments);
  return nonDeleted.filter((e) => allowed.indexOf(e.site_id) !== -1);
}

export function getVisibleAttendance(
  member: Member,
  attendance: AttendanceRecord[],
  assignments: SiteAssignment[]
): AttendanceRecord[] {
  const nonDeleted = activeRecords(attendance);
  if (member.role === 'owner') {
    return nonDeleted;
  }
  const allowed = getAssignedSiteIds(member, assignments);
  return nonDeleted.filter((a) => allowed.indexOf(a.site_id) !== -1);
}

export function canAddBillToSite(
  member: Member,
  siteId: string,
  assignments: SiteAssignment[]
): boolean {
  if (!member.active || member.deleted_at !== null) return false;
  if (member.role === 'owner') return true;
  const allowed = getAssignedSiteIds(member, assignments);
  return allowed.indexOf(siteId) !== -1;
}

/**
 * RBAC Rule:
 * - Owner: can edit/delete any non-deleted bill.
 * - Site Head: can edit/delete ONLY today's bills created by themselves on an assigned site.
 */
export function canEditBill(
  member: Member,
  bill: Expense,
  assignments: SiteAssignment[],
  now: Date = new Date()
): boolean {
  if (!member.active || member.deleted_at !== null || bill.deleted_at !== null) {
    return false;
  }
  if (member.role === 'owner') {
    return true;
  }
  const allowed = getAssignedSiteIds(member, assignments);
  if (allowed.indexOf(bill.site_id) === -1) {
    return false;
  }
  if (bill.created_by !== member.id) {
    return false;
  }
  const todayStr = toLocalDateString(now);
  const createdLocalStr = toLocalDateString(bill.created_at);
  return bill.date === todayStr && createdLocalStr === todayStr;
}

export function canDeleteBill(
  member: Member,
  bill: Expense,
  assignments: SiteAssignment[],
  now: Date = new Date()
): boolean {
  return canEditBill(member, bill, assignments, now);
}

export function canMarkAttendanceForSite(
  member: Member,
  siteId: string,
  assignments: SiteAssignment[]
): boolean {
  if (!member.active || member.deleted_at !== null) return false;
  if (member.role === 'owner') return true;
  const allowed = getAssignedSiteIds(member, assignments);
  return allowed.indexOf(siteId) !== -1;
}
