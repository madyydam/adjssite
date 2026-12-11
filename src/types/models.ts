export type Role = 'owner' | 'site_head';

export type SiteStatus = 'active' | 'on_hold' | 'completed';

export type ExpenseCategory =
  | 'Materials'
  | 'Labour'
  | 'Transport'
  | 'Equipment'
  | 'Utilities'
  | 'Misc';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Materials',
  'Labour',
  'Transport',
  'Equipment',
  'Utilities',
  'Misc',
];

export type PaymentMode = 'Cash' | 'UPI' | 'Bank Transfer';

export const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank Transfer'];

export type AttendanceStatus = 'present' | 'half_day' | 'late';

export type SyncStatus = 'pending' | 'synced' | 'error';

export interface SyncMetadata {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
  updated_by: string;
}

export interface Site extends SyncMetadata {
  name: string;
  location: string;
  status: SiteStatus;
  notes: string;
}

/** App login users: Owner and Site Heads */
export interface Member extends SyncMetadata {
  name: string;
  phone: string;
  role: Role;
  password_hash: string;
  active: boolean;
  daily_wage: number | null;
}

/** Site Workers managed in the People tab (at least one of name or phone required) */
export interface Worker extends SyncMetadata {
  site_id: string;
  name: string;
  phone: string;
  active: boolean;
  daily_wage: number | null;
}

export interface SiteAssignment extends SyncMetadata {
  site_id: string;
  member_id: string;
}

export interface Expense extends SyncMetadata {
  site_id: string;
  date: string; // YYYY-MM-DD (local date)
  category: ExpenseCategory;
  vendor: string;
  amount: number;
  payment_mode: PaymentMode;
  notes: string;
  photo_data_url: string | null;
  created_by: string;
}

/** Daily attendance per worker per site. Absent / Unmarked = Leave. */
export interface AttendanceRecord extends SyncMetadata {
  site_id: string;
  worker_id: string;
  date: string; // YYYY-MM-DD (local date)
  status: AttendanceStatus;
  daily_wage_snapshot: number | null;
  notes: string;
}

export type OutboxEntityType =
  | 'sites'
  | 'members'
  | 'site_assignments'
  | 'workers'
  | 'expenses'
  | 'attendance';

export interface SyncOutboxItem {
  id: string;
  entity_type: OutboxEntityType;
  entity_id: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  created_at: string;
  retry_count: number;
  status: SyncStatus;
  last_error: string | null;
}

export interface AppMeta {
  device_id: string;
  seeded_at: string | null;
  vps_base_url: string;
  last_sync_at: string | null;
}

export interface StoreData {
  sites: Site[];
  members: Member[];
  site_assignments: SiteAssignment[];
  workers: Worker[];
  expenses: Expense[];
  attendance: AttendanceRecord[];
  sync_outbox: SyncOutboxItem[];
  app_meta: AppMeta;
}

export interface BackupPayload {
  schema_version: 2;
  exported_at: string;
  data: StoreData;
}
