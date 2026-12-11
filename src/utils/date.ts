import type { Role } from '../types/models';

export function pad2(n: number): string {
  return n < 10 ? '0' + String(n) : String(n);
}

/**
 * Returns local calendar date as YYYY-MM-DD.
 * Uses local year/month/day so IST/UTC offsets near midnight never shift today's bills.
 */
export function toLocalDateString(input: Date | string = new Date()): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (isNaN(d.getTime())) {
    const fallback = new Date();
    return (
      String(fallback.getFullYear()) +
      '-' +
      pad2(fallback.getMonth() + 1) +
      '-' +
      pad2(fallback.getDate())
    );
  }
  return String(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function addDaysToLocalDate(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return toLocalDateString();
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const dt = new Date(y, m, d + deltaDays);
  return toLocalDateString(dt);
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function isSameMonth(dateStr: string, refDateStr: string): boolean {
  return dateStr.slice(0, 7) === refDateStr.slice(0, 7);
}

export function isValidLocalDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

export function buildLocalDate(year: number, month1To12: number, day: number): string {
  return String(year) + '-' + pad2(month1To12) + '-' + pad2(day);
}

/**
 * Confirmed Attendance Edit Window:
 * - Future dates (> today) are locked for everyone.
 * - Site Head: current month up to Today is editable; previous months are view-only.
 * - Owner: can edit any past or current month up to Today.
 */
export function canEditAttendanceDate(
  role: Role,
  dateStr: string,
  now: Date = new Date()
): boolean {
  if (!isValidLocalDate(dateStr)) return false;
  const todayStr = toLocalDateString(now);
  if (dateStr > todayStr) return false;
  if (role === 'owner') return true;
  return isSameMonth(dateStr, todayStr);
}

export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthName = MONTHS_SHORT[monthIdx] || parts[1];
  return `${day} ${monthName} ${year}`;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
    }).format(safe);
  } catch {
    const rounded = safe % 1 === 0 ? String(Math.round(safe)) : safe.toFixed(2);
    return '₹' + rounded;
  }
}
