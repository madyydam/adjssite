import { createSeedStoreData } from '../db/seedData';
import type { StorageAdapter } from '../db/storageAdapter';
import type {
  AttendanceRecord,
  AttendanceStatus,
  BackupPayload,
  Expense,
  ExpenseCategory,
  Member,
  OutboxEntityType,
  PaymentMode,
  Role,
  Site,
  SiteAssignment,
  SiteStatus,
  StoreData,
  SyncOutboxItem,
  Worker,
} from '../types/models';
import { generateUuid, hashPassword, verifyPassword } from '../utils/crypto';
import {
  canEditAttendanceDate,
  isValidLocalDate,
  nowUtcIso,
  toLocalDateString,
} from '../utils/date';
import {
  activeRecords,
  canAddBillToSite,
  canAssignSites,
  canDeleteBill,
  canEditBill,
  canManageMembers,
  canManageSites,
  canManageWorkersOnSite,
  canMarkAttendanceForSite,
} from '../utils/rbac';

export interface CreateSiteInput {
  name: string;
  location: string;
  status: SiteStatus;
  notes?: string;
}

export interface UpdateSiteInput {
  name?: string;
  location?: string;
  status?: SiteStatus;
  notes?: string;
}

export interface NewSiteHeadDraft {
  name: string;
  phone: string;
  password: string;
  resetPasswordIfExisting?: boolean;
}

export interface SaveSiteWithHeadsInput {
  siteId?: string;
  name: string;
  location: string;
  status: SiteStatus;
  notes?: string;
  existingHeadIds: string[];
  newHeads?: NewSiteHeadDraft[];
}

export interface CreateMemberInput {
  name: string;
  phone: string;
  role: Role;
  password: string;
  active?: boolean;
  daily_wage?: number | null;
  siteIds?: string[];
}

export interface UpdateMemberInput {
  name?: string;
  phone?: string;
  role?: Role;
  password?: string;
  active?: boolean;
  daily_wage?: number | null;
}

export interface CreateWorkerInput {
  site_id: string;
  name?: string;
  phone?: string;
  active?: boolean;
  daily_wage?: number | null;
}

export interface UpdateWorkerInput {
  name?: string;
  phone?: string;
  active?: boolean;
  daily_wage?: number | null;
}

export interface AddExpenseInput {
  site_id: string;
  date: string;
  category: ExpenseCategory;
  vendor: string;
  amount: number;
  payment_mode: PaymentMode;
  notes?: string;
  photo_data_url?: string | null;
}

export interface UpdateExpenseInput {
  site_id?: string;
  date?: string;
  category?: ExpenseCategory;
  vendor?: string;
  amount?: number;
  payment_mode?: PaymentMode;
  notes?: string;
  photo_data_url?: string | null;
}

export class SiteManagerRepository {
  private adapter: StorageAdapter;
  private state: StoreData | null = null;

  constructor(adapter: StorageAdapter) {
    this.adapter = adapter;
  }

  async init(now: Date = new Date()): Promise<StoreData> {
    const existing = await this.adapter.load();
    if (
      existing &&
      Array.isArray(existing.members) &&
      existing.members.length > 0 &&
      Array.isArray(existing.workers)
    ) {
      this.state = existing;
      return this.getSnapshot();
    }
    const seeded = createSeedStoreData(existing?.app_meta?.device_id, now);
    this.state = seeded;
    await this.adapter.save(seeded);
    return this.getSnapshot();
  }

  getSnapshot(): StoreData {
    if (!this.state) {
      throw new Error('Repository not initialized. Call init() first.');
    }
    return JSON.parse(JSON.stringify(this.state)) as StoreData;
  }

  getStorageKind(): StorageAdapter['kind'] {
    return this.adapter.kind;
  }

  private ensureState(): StoreData {
    if (!this.state) {
      throw new Error('Repository not initialized. Call init() first.');
    }
    return this.state;
  }

  private queueOutbox(
    state: StoreData,
    entityType: OutboxEntityType,
    entityId: string,
    operation: 'upsert' | 'delete',
    payload: unknown
  ): void {
    const item: SyncOutboxItem = {
      id: generateUuid(),
      entity_type: entityType,
      entity_id: entityId,
      operation,
      payload,
      created_at: nowUtcIso(),
      retry_count: 0,
      status: 'pending',
      last_error: null,
    };
    state.sync_outbox.push(item);
  }

  private async persist(): Promise<void> {
    const state = this.ensureState();
    await this.adapter.save(state);
  }

  authenticateByPhonePassword(phone: string, password: string): Member | null {
    const state = this.ensureState();
    const cleanPhone = phone.trim();
    if (!cleanPhone || !password.trim()) return null;
    const found = state.members.find(
      (m) => m.deleted_at === null && m.active && m.phone.trim() === cleanPhone
    );
    if (!found) return null;
    if (!verifyPassword(password, found.password_hash)) return null;
    return { ...found };
  }

  findMemberByPhone(phone: string): Member | null {
    const state = this.ensureState();
    const cleanPhone = phone.trim();
    if (!cleanPhone) return null;
    const found = state.members.find(
      (m) => m.deleted_at === null && m.phone.trim() === cleanPhone
    );
    return found ? { ...found } : null;
  }

  // -------------------- SITES & SITE HEADS --------------------

  async createSite(actor: Member, input: CreateSiteInput): Promise<Site> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can create construction sites.');
    }
    const name = input.name.trim();
    if (!name) {
      throw new Error('Site name is required.');
    }
    const state = this.ensureState();
    const ts = nowUtcIso();
    const site: Site = {
      id: generateUuid(),
      name,
      location: (input.location || '').trim(),
      status: input.status || 'active',
      notes: (input.notes || '').trim(),
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.sites.push(site);
    this.queueOutbox(state, 'sites', site.id, 'upsert', site);
    await this.persist();
    return { ...site };
  }

  async updateSite(actor: Member, siteId: string, input: UpdateSiteInput): Promise<Site> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can edit construction sites.');
    }
    const state = this.ensureState();
    const idx = state.sites.findIndex((s) => s.id === siteId && s.deleted_at === null);
    if (idx === -1) {
      throw new Error('Site not found.');
    }
    const current = state.sites[idx];
    const nextName = input.name !== undefined ? input.name.trim() : current.name;
    if (!nextName) {
      throw new Error('Site name cannot be empty.');
    }
    const updated: Site = {
      ...current,
      name: nextName,
      location: input.location !== undefined ? input.location.trim() : current.location,
      status: input.status !== undefined ? input.status : current.status,
      notes: input.notes !== undefined ? input.notes.trim() : current.notes,
      updated_at: nowUtcIso(),
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.sites[idx] = updated;
    this.queueOutbox(state, 'sites', updated.id, 'upsert', updated);
    await this.persist();
    return { ...updated };
  }

  /**
   * Atomically creates or updates a Site along with linked Site Heads and new Site Head drafts.
   * Supports 2+ Site Heads on 1 Site and 1 Site Head on 2+ Sites, detecting duplicate phone numbers cleanly.
   */
  async saveSiteWithHeads(actor: Member, input: SaveSiteWithHeadsInput): Promise<Site> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can manage sites and site heads.');
    }
    const name = input.name.trim();
    if (!name) {
      throw new Error('Site name is required.');
    }

    const state = this.ensureState();
    const drafts = input.newHeads || [];
    const seenDraftPhones: Record<string, boolean> = {};

    // Pre-validate every new Site Head draft before mutating state
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      const phone = d.phone.trim();
      const headName = d.name.trim();
      const password = d.password.trim();
      if (phone.length < 6) {
        throw new Error('Site Head phone number must be at least 6 digits.');
      }
      if (seenDraftPhones[phone]) {
        throw new Error(`Duplicate phone number "${phone}" in the Site Head list.`);
      }
      seenDraftPhones[phone] = true;

      const existing = state.members.find(
        (m) => m.deleted_at === null && m.phone.trim() === phone
      );
      if (existing) {
        if (existing.role === 'owner') {
          throw new Error(
            `Phone "${phone}" belongs to the Owner account, which already has access to all sites.`
          );
        }
        if (d.resetPasswordIfExisting && password.length < 4) {
          throw new Error('New password for existing Site Head must be at least 4 characters.');
        }
      } else {
        if (!headName) {
          throw new Error('Site Head name is required for new Site Heads.');
        }
        if (password.length < 4) {
          throw new Error('Site Head password must be at least 4 characters.');
        }
      }
    }

    const ts = nowUtcIso();
    let targetSite: Site;

    if (input.siteId) {
      const idx = state.sites.findIndex((s) => s.id === input.siteId && s.deleted_at === null);
      if (idx === -1) {
        throw new Error('Site not found.');
      }
      const current = state.sites[idx];
      targetSite = {
        ...current,
        name,
        location: (input.location || '').trim(),
        status: input.status || current.status,
        notes: (input.notes || '').trim(),
        updated_at: ts,
        sync_status: 'pending',
        updated_by: actor.id,
      };
      state.sites[idx] = targetSite;
      this.queueOutbox(state, 'sites', targetSite.id, 'upsert', targetSite);
    } else {
      targetSite = {
        id: generateUuid(),
        name,
        location: (input.location || '').trim(),
        status: input.status || 'active',
        notes: (input.notes || '').trim(),
        created_at: ts,
        updated_at: ts,
        deleted_at: null,
        sync_status: 'pending',
        updated_by: actor.id,
      };
      state.sites.push(targetSite);
      this.queueOutbox(state, 'sites', targetSite.id, 'upsert', targetSite);
    }

    const headIdsToAssign = [...input.existingHeadIds];

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      const phone = d.phone.trim();
      const headName = d.name.trim();
      const password = d.password.trim();

      const existingIdx = state.members.findIndex(
        (m) => m.deleted_at === null && m.phone.trim() === phone
      );
      if (existingIdx !== -1) {
        const existing = state.members[existingIdx];
        if (d.resetPasswordIfExisting && password.length >= 4) {
          const updatedMember: Member = {
            ...existing,
            name: headName || existing.name,
            password_hash: hashPassword(password),
            active: true,
            updated_at: ts,
            sync_status: 'pending',
            updated_by: actor.id,
          };
          state.members[existingIdx] = updatedMember;
          this.queueOutbox(state, 'members', updatedMember.id, 'upsert', updatedMember);
        }
        headIdsToAssign.push(existing.id);
      } else {
        const createdHead: Member = {
          id: generateUuid(),
          name: headName,
          phone,
          role: 'site_head',
          password_hash: hashPassword(password),
          active: true,
          daily_wage: null,
          created_at: ts,
          updated_at: ts,
          deleted_at: null,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.members.push(createdHead);
        this.queueOutbox(state, 'members', createdHead.id, 'upsert', createdHead);
        headIdsToAssign.push(createdHead.id);
      }
    }

    this.applySiteMembersInMemory(state, actor, targetSite.id, headIdsToAssign, ts);
    await this.persist();
    return { ...targetSite };
  }

  async deleteSite(actor: Member, siteId: string): Promise<void> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can archive/remove sites.');
    }
    const state = this.ensureState();
    const idx = state.sites.findIndex((s) => s.id === siteId && s.deleted_at === null);
    if (idx === -1) {
      throw new Error('Site not found.');
    }
    const ts = nowUtcIso();
    const updated: Site = {
      ...state.sites[idx],
      deleted_at: ts,
      updated_at: ts,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.sites[idx] = updated;
    this.queueOutbox(state, 'sites', updated.id, 'delete', updated);

    for (let i = 0; i < state.site_assignments.length; i++) {
      const a = state.site_assignments[i];
      if (a.site_id === siteId && a.deleted_at === null) {
        const deletedAssign: SiteAssignment = {
          ...a,
          deleted_at: ts,
          updated_at: ts,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.site_assignments[i] = deletedAssign;
        this.queueOutbox(state, 'site_assignments', deletedAssign.id, 'delete', deletedAssign);
      }
    }

    await this.persist();
  }

  // -------------------- MEMBERS (OWNER & SITE HEADS) --------------------

  async createMember(actor: Member, input: CreateMemberInput): Promise<Member> {
    if (!canManageMembers(actor)) {
      throw new Error('Only the Owner can add Site Heads.');
    }
    const name = input.name.trim();
    const phone = input.phone.trim();
    const password = input.password.trim();
    if (!name) throw new Error('Name is required.');
    if (phone.length < 6) throw new Error('Enter a valid phone number (at least 6 digits).');
    if (password.length < 4) throw new Error('Password must be at least 4 characters.');
    if (
      input.daily_wage !== undefined &&
      input.daily_wage !== null &&
      (!Number.isFinite(input.daily_wage) || input.daily_wage < 0)
    ) {
      throw new Error('Daily wage cannot be negative.');
    }

    const state = this.ensureState();
    const dupPhone = state.members.some(
      (m) => m.deleted_at === null && m.phone.trim() === phone
    );
    if (dupPhone) {
      throw new Error('A user with this phone number already exists.');
    }

    const ts = nowUtcIso();
    const member: Member = {
      id: generateUuid(),
      name,
      phone,
      role: input.role,
      password_hash: hashPassword(password),
      active: input.active !== undefined ? input.active : true,
      daily_wage:
        input.daily_wage !== undefined &&
        input.daily_wage !== null &&
        Number.isFinite(input.daily_wage)
          ? Number(input.daily_wage)
          : null,
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.members.push(member);
    this.queueOutbox(state, 'members', member.id, 'upsert', member);

    if (Array.isArray(input.siteIds) && input.siteIds.length > 0) {
      this.applyMemberSitesInMemory(state, actor, member.id, input.siteIds, ts);
    }

    await this.persist();
    return { ...member };
  }

  async updateMember(actor: Member, memberId: string, input: UpdateMemberInput): Promise<Member> {
    if (!canManageMembers(actor)) {
      throw new Error('Only the Owner can update Site Heads.');
    }
    const state = this.ensureState();
    const idx = state.members.findIndex((m) => m.id === memberId && m.deleted_at === null);
    if (idx === -1) {
      throw new Error('User not found.');
    }
    const current = state.members[idx];

    const nextName = input.name !== undefined ? input.name.trim() : current.name;
    const nextPhone = input.phone !== undefined ? input.phone.trim() : current.phone;
    const nextRole = input.role !== undefined ? input.role : current.role;
    const nextActive = input.active !== undefined ? input.active : current.active;

    if (!nextName) throw new Error('Name cannot be empty.');
    if (nextPhone.length < 6) throw new Error('Enter a valid phone number.');

    const dupPhone = state.members.some(
      (m) => m.id !== memberId && m.deleted_at === null && m.phone.trim() === nextPhone
    );
    if (dupPhone) {
      throw new Error('Another user already uses this phone number.');
    }

    if (current.role === 'owner' && (nextRole !== 'owner' || !nextActive)) {
      const otherActiveOwners = state.members.filter(
        (m) =>
          m.id !== memberId &&
          m.deleted_at === null &&
          m.active &&
          m.role === 'owner'
      );
      if (otherActiveOwners.length === 0) {
        throw new Error('At least one active Owner is required in the system.');
      }
    }

    if (
      input.daily_wage !== undefined &&
      input.daily_wage !== null &&
      (!Number.isFinite(input.daily_wage) || input.daily_wage < 0)
    ) {
      throw new Error('Daily wage cannot be negative.');
    }

    let nextPasswordHash = current.password_hash;
    if (input.password !== undefined && input.password.trim() !== '') {
      const cleanPass = input.password.trim();
      if (cleanPass.length < 4) {
        throw new Error('Password must be at least 4 characters.');
      }
      nextPasswordHash = hashPassword(cleanPass);
    }

    const updated: Member = {
      ...current,
      name: nextName,
      phone: nextPhone,
      role: nextRole,
      password_hash: nextPasswordHash,
      active: nextActive,
      daily_wage:
        input.daily_wage !== undefined
          ? input.daily_wage !== null && Number.isFinite(input.daily_wage)
            ? Number(input.daily_wage)
            : null
          : current.daily_wage,
      updated_at: nowUtcIso(),
      sync_status: 'pending',
      updated_by: actor.id,
    };

    state.members[idx] = updated;
    this.queueOutbox(state, 'members', updated.id, 'upsert', updated);
    await this.persist();
    return { ...updated };
  }

  private applyMemberSitesInMemory(
    state: StoreData,
    actor: Member,
    memberId: string,
    siteIds: string[],
    ts: string
  ): void {
    const validSiteIds = activeRecords(state.sites).map((s) => s.id);
    const desired = Array.from(new Set(siteIds.filter((id) => validSiteIds.indexOf(id) !== -1)));

    for (let i = 0; i < state.site_assignments.length; i++) {
      const a = state.site_assignments[i];
      if (a.deleted_at === null && a.member_id === memberId && desired.indexOf(a.site_id) === -1) {
        const del: SiteAssignment = {
          ...a,
          deleted_at: ts,
          updated_at: ts,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.site_assignments[i] = del;
        this.queueOutbox(state, 'site_assignments', del.id, 'delete', del);
      }
    }

    for (let j = 0; j < desired.length; j++) {
      const siteId = desired[j];
      const exists = state.site_assignments.some(
        (a) => a.deleted_at === null && a.member_id === memberId && a.site_id === siteId
      );
      if (!exists) {
        const created: SiteAssignment = {
          id: generateUuid(),
          site_id: siteId,
          member_id: memberId,
          created_at: ts,
          updated_at: ts,
          deleted_at: null,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.site_assignments.push(created);
        this.queueOutbox(state, 'site_assignments', created.id, 'upsert', created);
      }
    }
  }

  private applySiteMembersInMemory(
    state: StoreData,
    actor: Member,
    siteId: string,
    memberIds: string[],
    ts: string
  ): void {
    const validMemberIds = activeRecords(state.members).map((m) => m.id);
    const desired = Array.from(new Set(memberIds.filter((id) => validMemberIds.indexOf(id) !== -1)));

    for (let i = 0; i < state.site_assignments.length; i++) {
      const a = state.site_assignments[i];
      if (a.deleted_at === null && a.site_id === siteId && desired.indexOf(a.member_id) === -1) {
        const del: SiteAssignment = {
          ...a,
          deleted_at: ts,
          updated_at: ts,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.site_assignments[i] = del;
        this.queueOutbox(state, 'site_assignments', del.id, 'delete', del);
      }
    }

    for (let j = 0; j < desired.length; j++) {
      const memberId = desired[j];
      const exists = state.site_assignments.some(
        (a) => a.deleted_at === null && a.site_id === siteId && a.member_id === memberId
      );
      if (!exists) {
        const created: SiteAssignment = {
          id: generateUuid(),
          site_id: siteId,
          member_id: memberId,
          created_at: ts,
          updated_at: ts,
          deleted_at: null,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.site_assignments.push(created);
        this.queueOutbox(state, 'site_assignments', created.id, 'upsert', created);
      }
    }
  }

  async setMemberSites(actor: Member, memberId: string, siteIds: string[]): Promise<void> {
    if (!canAssignSites(actor)) {
      throw new Error('Only the Owner can assign Site Heads to sites.');
    }
    const state = this.ensureState();
    const member = state.members.find((m) => m.id === memberId && m.deleted_at === null);
    if (!member) {
      throw new Error('User not found.');
    }
    this.applyMemberSitesInMemory(state, actor, memberId, siteIds, nowUtcIso());
    await this.persist();
  }

  async setSiteMembers(actor: Member, siteId: string, memberIds: string[]): Promise<void> {
    if (!canAssignSites(actor)) {
      throw new Error('Only the Owner can assign Site Heads to sites.');
    }
    const state = this.ensureState();
    const site = state.sites.find((s) => s.id === siteId && s.deleted_at === null);
    if (!site) {
      throw new Error('Site not found.');
    }
    this.applySiteMembersInMemory(state, actor, siteId, memberIds, nowUtcIso());
    await this.persist();
  }

  // -------------------- PEOPLE (SITE WORKERS) --------------------

  async createWorker(actor: Member, input: CreateWorkerInput): Promise<Worker> {
    const state = this.ensureState();
    if (!canManageWorkersOnSite(actor, input.site_id, state.site_assignments)) {
      throw new Error('You do not have permission to add workers to this site.');
    }
    const siteExists = state.sites.some((s) => s.id === input.site_id && s.deleted_at === null);
    if (!siteExists) {
      throw new Error('Selected site does not exist.');
    }

    const name = (input.name || '').trim();
    const phone = (input.phone || '').trim();
    if (!name && !phone) {
      throw new Error('Enter at least a Name or a Phone number.');
    }
    if (phone && phone.length < 6) {
      throw new Error('If provided, phone number must be at least 6 digits.');
    }
    if (
      input.daily_wage !== undefined &&
      input.daily_wage !== null &&
      (!Number.isFinite(input.daily_wage) || input.daily_wage < 0)
    ) {
      throw new Error('Daily wage cannot be negative.');
    }
    if (phone) {
      const dupOnSite = state.workers.some(
        (w) =>
          w.deleted_at === null &&
          w.site_id === input.site_id &&
          w.phone.trim() === phone
      );
      if (dupOnSite) {
        throw new Error('A worker with this phone number already exists on this site.');
      }
    }

    const ts = nowUtcIso();
    const worker: Worker = {
      id: generateUuid(),
      site_id: input.site_id,
      name,
      phone,
      active: input.active !== undefined ? input.active : true,
      daily_wage:
        input.daily_wage !== undefined &&
        input.daily_wage !== null &&
        Number.isFinite(input.daily_wage)
          ? Number(input.daily_wage)
          : null,
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      sync_status: 'pending',
      updated_by: actor.id,
    };

    state.workers.push(worker);
    this.queueOutbox(state, 'workers', worker.id, 'upsert', worker);
    await this.persist();
    return { ...worker };
  }

  async updateWorker(
    actor: Member,
    workerId: string,
    input: UpdateWorkerInput
  ): Promise<Worker> {
    const state = this.ensureState();
    const idx = state.workers.findIndex((w) => w.id === workerId && w.deleted_at === null);
    if (idx === -1) {
      throw new Error('Worker not found.');
    }
    const current = state.workers[idx];
    if (!canManageWorkersOnSite(actor, current.site_id, state.site_assignments)) {
      throw new Error('You do not have permission to edit workers on this site.');
    }

    const nextName = input.name !== undefined ? input.name.trim() : current.name;
    const nextPhone = input.phone !== undefined ? input.phone.trim() : current.phone;
    if (!nextName && !nextPhone) {
      throw new Error('Enter at least a Name or a Phone number.');
    }
    if (nextPhone && nextPhone.length < 6) {
      throw new Error('If provided, phone number must be at least 6 digits.');
    }
    if (
      input.daily_wage !== undefined &&
      input.daily_wage !== null &&
      (!Number.isFinite(input.daily_wage) || input.daily_wage < 0)
    ) {
      throw new Error('Daily wage cannot be negative.');
    }
    if (nextPhone) {
      const dupOnSite = state.workers.some(
        (w) =>
          w.id !== workerId &&
          w.deleted_at === null &&
          w.site_id === current.site_id &&
          w.phone.trim() === nextPhone
      );
      if (dupOnSite) {
        throw new Error('Another worker on this site already uses this phone number.');
      }
    }

    const updated: Worker = {
      ...current,
      name: nextName,
      phone: nextPhone,
      active: input.active !== undefined ? input.active : current.active,
      daily_wage:
        input.daily_wage !== undefined
          ? input.daily_wage !== null && Number.isFinite(input.daily_wage)
            ? Number(input.daily_wage)
            : null
          : current.daily_wage,
      updated_at: nowUtcIso(),
      sync_status: 'pending',
      updated_by: actor.id,
    };

    state.workers[idx] = updated;
    this.queueOutbox(state, 'workers', updated.id, 'upsert', updated);
    await this.persist();
    return { ...updated };
  }

  async deleteWorker(actor: Member, workerId: string): Promise<void> {
    const state = this.ensureState();
    const idx = state.workers.findIndex((w) => w.id === workerId && w.deleted_at === null);
    if (idx === -1) {
      throw new Error('Worker not found.');
    }
    const current = state.workers[idx];
    if (!canManageWorkersOnSite(actor, current.site_id, state.site_assignments)) {
      throw new Error('You do not have permission to remove workers from this site.');
    }
    const ts = nowUtcIso();
    const deleted: Worker = {
      ...current,
      deleted_at: ts,
      updated_at: ts,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.workers[idx] = deleted;
    this.queueOutbox(state, 'workers', deleted.id, 'delete', deleted);
    await this.persist();
  }

  // -------------------- BILLS & EXPENSES --------------------

  async addExpense(
    actor: Member,
    input: AddExpenseInput,
    now: Date = new Date()
  ): Promise<Expense> {
    const state = this.ensureState();
    if (!canAddBillToSite(actor, input.site_id, state.site_assignments)) {
      throw new Error('You do not have permission to add bills to this site.');
    }
    const siteExists = state.sites.some(
      (s) => s.id === input.site_id && s.deleted_at === null
    );
    if (!siteExists) {
      throw new Error('Selected site does not exist.');
    }
    const vendor = input.vendor.trim();
    if (!vendor) {
      throw new Error('Vendor or bill title is required.');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('Bill amount must be greater than zero.');
    }
    const dateStr = (input.date || toLocalDateString(now)).trim();
    if (!isValidLocalDate(dateStr)) {
      throw new Error('Invalid bill date.');
    }

    const ts = now.toISOString();
    const expense: Expense = {
      id: generateUuid(),
      site_id: input.site_id,
      date: dateStr,
      category: input.category,
      vendor,
      amount: Math.round(input.amount * 100) / 100,
      payment_mode: input.payment_mode,
      notes: (input.notes || '').trim(),
      photo_data_url: input.photo_data_url || null,
      created_by: actor.id,
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      sync_status: 'pending',
      updated_by: actor.id,
    };

    state.expenses.push(expense);
    this.queueOutbox(state, 'expenses', expense.id, 'upsert', expense);
    await this.persist();
    return { ...expense };
  }

  async updateExpense(
    actor: Member,
    expenseId: string,
    input: UpdateExpenseInput,
    now: Date = new Date()
  ): Promise<Expense> {
    const state = this.ensureState();
    const idx = state.expenses.findIndex((e) => e.id === expenseId && e.deleted_at === null);
    if (idx === -1) {
      throw new Error('Bill not found.');
    }
    const existing = state.expenses[idx];
    if (!canEditBill(actor, existing, state.site_assignments, now)) {
      throw new Error(
        actor.role === 'site_head'
          ? "Site Heads can only edit today's bills created by themselves."
          : 'You do not have permission to edit this bill.'
      );
    }

    const nextSiteId = input.site_id !== undefined ? input.site_id : existing.site_id;
    if (!canAddBillToSite(actor, nextSiteId, state.site_assignments)) {
      throw new Error('You cannot move this bill to an unassigned site.');
    }
    const siteExists = state.sites.some((s) => s.id === nextSiteId && s.deleted_at === null);
    if (!siteExists) {
      throw new Error('Target site does not exist.');
    }

    const nextVendor = input.vendor !== undefined ? input.vendor.trim() : existing.vendor;
    if (!nextVendor) {
      throw new Error('Vendor or bill title is required.');
    }
    const nextAmount = input.amount !== undefined ? input.amount : existing.amount;
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      throw new Error('Bill amount must be greater than zero.');
    }
    const nextDate = input.date !== undefined ? input.date.trim() : existing.date;
    if (!isValidLocalDate(nextDate)) {
      throw new Error('Invalid bill date.');
    }
    if (actor.role === 'site_head' && nextDate !== toLocalDateString(now)) {
      throw new Error("Site Heads cannot change a bill's date away from today.");
    }

    const updated: Expense = {
      ...existing,
      site_id: nextSiteId,
      date: nextDate,
      category: input.category !== undefined ? input.category : existing.category,
      vendor: nextVendor,
      amount: Math.round(nextAmount * 100) / 100,
      payment_mode: input.payment_mode !== undefined ? input.payment_mode : existing.payment_mode,
      notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
      photo_data_url:
        input.photo_data_url !== undefined ? input.photo_data_url : existing.photo_data_url,
      updated_at: now.toISOString(),
      sync_status: 'pending',
      updated_by: actor.id,
    };

    state.expenses[idx] = updated;
    this.queueOutbox(state, 'expenses', updated.id, 'upsert', updated);
    await this.persist();
    return { ...updated };
  }

  async deleteExpense(
    actor: Member,
    expenseId: string,
    now: Date = new Date()
  ): Promise<void> {
    const state = this.ensureState();
    const idx = state.expenses.findIndex((e) => e.id === expenseId && e.deleted_at === null);
    if (idx === -1) {
      throw new Error('Bill not found.');
    }
    const existing = state.expenses[idx];
    if (!canDeleteBill(actor, existing, state.site_assignments, now)) {
      throw new Error(
        actor.role === 'site_head'
          ? "Site Heads can only delete today's bills created by themselves."
          : 'You do not have permission to delete this bill.'
      );
    }

    const ts = now.toISOString();
    const deleted: Expense = {
      ...existing,
      deleted_at: ts,
      updated_at: ts,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.expenses[idx] = deleted;
    this.queueOutbox(state, 'expenses', deleted.id, 'delete', deleted);
    await this.persist();
  }

  // -------------------- DAILY ATTENDANCE (PER WORKER, UNMARKED = LEAVE) --------------------

  private assertAttendanceEditable(actor: Member, date: string, now: Date): void {
    if (!isValidLocalDate(date)) {
      throw new Error('Invalid date format.');
    }
    const todayStr = toLocalDateString(now);
    if (date > todayStr) {
      throw new Error('Cannot mark attendance for future dates.');
    }
    if (!canEditAttendanceDate(actor.role, date, now)) {
      throw new Error(
        'Past month attendance is view-only for Site Heads. Only the current month up to today is editable.'
      );
    }
  }

  async upsertAttendance(
    actor: Member,
    siteId: string,
    workerId: string,
    date: string,
    status: AttendanceStatus,
    notes = '',
    now: Date = new Date()
  ): Promise<AttendanceRecord> {
    const state = this.ensureState();
    if (!canMarkAttendanceForSite(actor, siteId, state.site_assignments)) {
      throw new Error('You do not have permission to mark attendance for this site.');
    }
    const siteExists = state.sites.some((s) => s.id === siteId && s.deleted_at === null);
    if (!siteExists) throw new Error('Site not found.');

    const targetWorker = state.workers.find(
      (w) => w.id === workerId && w.deleted_at === null && w.site_id === siteId
    );
    if (!targetWorker) throw new Error('Worker not found on this site.');

    this.assertAttendanceEditable(actor, date, now);

    const ts = now.toISOString();
    const existingIdx = state.attendance.findIndex(
      (a) =>
        a.deleted_at === null &&
        a.site_id === siteId &&
        a.worker_id === workerId &&
        a.date === date
    );

    if (existingIdx !== -1) {
      const existing = state.attendance[existingIdx];
      const updated: AttendanceRecord = {
        ...existing,
        status,
        notes: notes.trim(),
        daily_wage_snapshot:
          existing.daily_wage_snapshot !== null
            ? existing.daily_wage_snapshot
            : targetWorker.daily_wage,
        updated_at: ts,
        sync_status: 'pending',
        updated_by: actor.id,
      };
      state.attendance[existingIdx] = updated;
      this.queueOutbox(state, 'attendance', updated.id, 'upsert', updated);
      await this.persist();
      return { ...updated };
    }

    const created: AttendanceRecord = {
      id: generateUuid(),
      site_id: siteId,
      worker_id: workerId,
      date,
      status,
      daily_wage_snapshot: targetWorker.daily_wage,
      notes: notes.trim(),
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.attendance.push(created);
    this.queueOutbox(state, 'attendance', created.id, 'upsert', created);
    await this.persist();
    return { ...created };
  }

  /**
   * Clears an attendance mark for (siteId, workerId, date), returning that worker to unmarked (Leave).
   */
  async clearAttendance(
    actor: Member,
    siteId: string,
    workerId: string,
    date: string,
    now: Date = new Date()
  ): Promise<void> {
    const state = this.ensureState();
    if (!canMarkAttendanceForSite(actor, siteId, state.site_assignments)) {
      throw new Error('You do not have permission to edit attendance for this site.');
    }
    this.assertAttendanceEditable(actor, date, now);

    const existingIdx = state.attendance.findIndex(
      (a) =>
        a.deleted_at === null &&
        a.site_id === siteId &&
        a.worker_id === workerId &&
        a.date === date
    );
    if (existingIdx === -1) return;

    const ts = now.toISOString();
    const deleted: AttendanceRecord = {
      ...state.attendance[existingIdx],
      deleted_at: ts,
      updated_at: ts,
      sync_status: 'pending',
      updated_by: actor.id,
    };
    state.attendance[existingIdx] = deleted;
    this.queueOutbox(state, 'attendance', deleted.id, 'delete', deleted);
    await this.persist();
  }

  async bulkMarkAttendance(
    actor: Member,
    siteId: string,
    workerIds: string[],
    date: string,
    status: AttendanceStatus,
    now: Date = new Date()
  ): Promise<AttendanceRecord[]> {
    const state = this.ensureState();
    if (!canMarkAttendanceForSite(actor, siteId, state.site_assignments)) {
      throw new Error('You do not have permission to mark attendance for this site.');
    }
    const siteExists = state.sites.some((s) => s.id === siteId && s.deleted_at === null);
    if (!siteExists) throw new Error('Site not found.');

    this.assertAttendanceEditable(actor, date, now);

    const uniqueWorkerIds = Array.from(new Set(workerIds));
    const targets: Worker[] = [];
    for (let i = 0; i < uniqueWorkerIds.length; i++) {
      const w = state.workers.find(
        (item) =>
          item.id === uniqueWorkerIds[i] &&
          item.deleted_at === null &&
          item.site_id === siteId
      );
      if (!w) {
        throw new Error('Worker not found on this site.');
      }
      targets.push(w);
    }

    const ts = now.toISOString();
    const results: AttendanceRecord[] = [];
    for (let i = 0; i < targets.length; i++) {
      const targetWorker = targets[i];
      const existingIdx = state.attendance.findIndex(
        (a) =>
          a.deleted_at === null &&
          a.site_id === siteId &&
          a.worker_id === targetWorker.id &&
          a.date === date
      );

      if (existingIdx !== -1) {
        const existing = state.attendance[existingIdx];
        const updated: AttendanceRecord = {
          ...existing,
          status,
          daily_wage_snapshot:
            existing.daily_wage_snapshot !== null
              ? existing.daily_wage_snapshot
              : targetWorker.daily_wage,
          updated_at: ts,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.attendance[existingIdx] = updated;
        this.queueOutbox(state, 'attendance', updated.id, 'upsert', updated);
        results.push({ ...updated });
      } else {
        const created: AttendanceRecord = {
          id: generateUuid(),
          site_id: siteId,
          worker_id: targetWorker.id,
          date,
          status,
          daily_wage_snapshot: targetWorker.daily_wage,
          notes: '',
          created_at: ts,
          updated_at: ts,
          deleted_at: null,
          sync_status: 'pending',
          updated_by: actor.id,
        };
        state.attendance.push(created);
        this.queueOutbox(state, 'attendance', created.id, 'upsert', created);
        results.push({ ...created });
      }
    }

    if (results.length > 0) {
      await this.persist();
    }
    return results;
  }

  // -------------------- BACKUP, SYNC CONFIG & RESET --------------------

  async setVpsBaseUrl(actor: Member, url: string): Promise<void> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can configure VPS sync settings.');
    }
    const state = this.ensureState();
    state.app_meta = {
      ...state.app_meta,
      vps_base_url: url.trim(),
    };
    await this.persist();
  }

  exportBackupJson(): string {
    const state = this.ensureState();
    const payload: BackupPayload = {
      schema_version: 2,
      exported_at: nowUtcIso(),
      data: state,
    };
    return JSON.stringify(payload, null, 2);
  }

  async importBackupJson(actor: Member, rawJson: string): Promise<StoreData> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can import a database backup.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('Invalid JSON backup file.');
    }

    const candidate = parsed as Partial<BackupPayload>;
    if (
      !candidate ||
      candidate.schema_version !== 2 ||
      !candidate.data ||
      !Array.isArray(candidate.data.sites) ||
      !Array.isArray(candidate.data.members) ||
      !Array.isArray(candidate.data.site_assignments) ||
      !Array.isArray(candidate.data.workers) ||
      !Array.isArray(candidate.data.expenses) ||
      !Array.isArray(candidate.data.attendance)
    ) {
      throw new Error('Backup file format is invalid or unsupported.');
    }

    const hasActiveOwner = candidate.data.members.some(
      (m) => m.deleted_at === null && m.active && m.role === 'owner'
    );
    if (!hasActiveOwner) {
      throw new Error('Backup rejected: must contain at least one active Owner.');
    }

    const nextState: StoreData = {
      ...candidate.data,
      sync_outbox: Array.isArray(candidate.data.sync_outbox) ? candidate.data.sync_outbox : [],
      app_meta: candidate.data.app_meta || {
        device_id: this.ensureState().app_meta.device_id,
        seeded_at: nowUtcIso(),
        vps_base_url: '',
        last_sync_at: null,
      },
    };
    this.state = nextState;
    await this.persist();
    return this.getSnapshot();
  }

  async resetToSeedData(actor: Member): Promise<StoreData> {
    if (!canManageSites(actor)) {
      throw new Error('Only the Owner can reset app data.');
    }
    const currentDeviceId = this.ensureState().app_meta.device_id;
    const fresh = createSeedStoreData(currentDeviceId);
    this.state = fresh;
    await this.persist();
    return this.getSnapshot();
  }
}
