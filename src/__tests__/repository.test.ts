import { describe, expect, it } from 'vitest';
import { MemoryStorageAdapter } from '../db/storageAdapter';
import { SiteManagerRepository } from '../repositories/siteManagerRepo';
import { toLocalDateString } from '../utils/date';
import { getVisibleSites } from '../utils/rbac';

describe('SiteManagerRepository integration (ADJS Ledger)', () => {
  it('seeds 5 users (1 Owner, 4 Site Heads), 6 sites, and site workers on init', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init(new Date(2026, 11, 10, 12, 0, 0));

    expect(state.members).toHaveLength(5);
    expect(state.members.filter((m) => m.role === 'owner')).toHaveLength(1);
    expect(state.members.filter((m) => m.role === 'site_head')).toHaveLength(4);
    expect(state.sites).toHaveLength(6);
    expect(state.workers.length).toBeGreaterThanOrEqual(6);
  });

  it('authenticates via phone + password and rejects wrong password or inactive user', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const owner = state.members.find((m) => m.role === 'owner')!;
    const head1 = state.members.find((m) => m.phone === '9800000002')!;

    expect(repo.authenticateByPhonePassword('9800000001', 'owner123')?.id).toBe(owner.id);
    expect(repo.authenticateByPhonePassword('9800000002', 'site123')?.id).toBe(head1.id);
    expect(repo.authenticateByPhonePassword('9800000001', 'wrong')).toBeNull();

    await repo.updateMember(owner, head1.id, { active: false });
    expect(repo.authenticateByPhonePassword('9800000002', 'site123')).toBeNull();
  });

  it('supports atomic saveSiteWithHeads (2 Site Heads on 1 site, 1 Site Head on 2 sites, duplicate-phone linking)', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const owner = state.members.find((m) => m.role === 'owner')!;
    const head1 = state.members.find((m) => m.phone === '9800000002')!;

    // Reject Owner phone as Site Head
    await expect(
      repo.saveSiteWithHeads(owner, {
        name: 'Bad Site',
        location: '',
        status: 'active',
        existingHeadIds: [],
        newHeads: [{ name: 'Owner', phone: owner.phone, password: 'pass' }],
      })
    ).rejects.toThrow(/Owner account/i);

    // Create new site linking existing head1 AND creating a brand new Site Head (2 Site Heads on 1 site)
    const siteA = await repo.saveSiteWithHeads(owner, {
      name: 'Skyline Tower',
      location: 'Sector 21',
      status: 'active',
      existingHeadIds: [head1.id],
      newHeads: [{ name: 'Rohan Desai', phone: '9800000099', password: 'rohan99' }],
    });

    // Verify new Site Head can log in and sees Skyline Tower
    const rohan = repo.authenticateByPhonePassword('9800000099', 'rohan99')!;
    expect(rohan).not.toBeNull();
    expect(rohan.role).toBe('site_head');

    // Create 2nd site reusing Rohan's phone in newHeads without overwriting password -> links Rohan to 2 sites!
    const siteB = await repo.saveSiteWithHeads(owner, {
      name: 'Riverfront Mall',
      location: 'West Bank',
      status: 'active',
      existingHeadIds: [],
      newHeads: [{ name: 'Rohan Duplicate', phone: '9800000099', password: '' }],
    });

    const snap = repo.getSnapshot();
    const rohanSites = getVisibleSites(rohan, snap.sites, snap.site_assignments).map((s) => s.id);
    expect(rohanSites).toContain(siteA.id);
    expect(rohanSites).toContain(siteB.id);
    // Rohan's original password still works
    expect(repo.authenticateByPhonePassword('9800000099', 'rohan99')?.id).toBe(rohan.id);
  });

  it('People tab workers: requires at least Name or Phone, supports Name-only and Phone-only', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const head1 = state.members.find((m) => m.phone === '9800000002')!;
    const head1Sites = getVisibleSites(head1, state.sites, state.site_assignments);
    const siteId = head1Sites[0].id;

    // Neither name nor phone -> reject
    await expect(
      repo.createWorker(head1, { site_id: siteId, name: '   ', phone: '' })
    ).rejects.toThrow(/at least a Name or a Phone/i);

    // Name only -> passes
    const wNameOnly = await repo.createWorker(head1, {
      site_id: siteId,
      name: 'Chotu Helper',
      phone: '',
    });
    expect(wNameOnly.name).toBe('Chotu Helper');

    // Phone only -> passes
    const wPhoneOnly = await repo.createWorker(head1, {
      site_id: siteId,
      name: '',
      phone: '9899990001',
    });
    expect(wPhoneOnly.phone).toBe('9899990001');

    // Cannot add worker to unassigned site
    const unassigned = state.sites.find((s) => head1Sites.every((hs) => hs.id !== s.id))!;
    await expect(
      repo.createWorker(head1, { site_id: unassigned.id, name: 'Test', phone: '' })
    ).rejects.toThrow(/permission/i);
  });

  it('handles Site Head bill permissions and outbox soft-delete tracking', async () => {
    const now = new Date(2026, 11, 10, 11, 0, 0);
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init(now);
    const owner = state.members.find((m) => m.role === 'owner')!;
    const head1 = state.members.find((m) => m.phone === '9800000002')!;
    const head1Sites = getVisibleSites(head1, state.sites, state.site_assignments);
    const unassignedSite = state.sites.find((s) => head1Sites.every((es) => es.id !== s.id))!;

    await expect(
      repo.addExpense(
        head1,
        {
          site_id: unassignedSite.id,
          date: toLocalDateString(now),
          category: 'Misc',
          vendor: 'Test',
          amount: 100,
          payment_mode: 'Cash',
        },
        now
      )
    ).rejects.toThrow(/permission/i);

    const bill = await repo.addExpense(
      head1,
      {
        site_id: head1Sites[0].id,
        date: toLocalDateString(now),
        category: 'Materials',
        vendor: 'Bricks Supplier',
        amount: 4500,
        payment_mode: 'UPI',
      },
      now
    );

    const edited = await repo.updateExpense(head1, bill.id, { amount: 4800 }, now);
    expect(edited.amount).toBe(4800);

    const tomorrow = new Date(2026, 11, 11, 10, 0, 0);
    await expect(
      repo.updateExpense(head1, bill.id, { amount: 5000 }, tomorrow)
    ).rejects.toThrow(/today's bills/i);

    await repo.deleteExpense(owner, bill.id, tomorrow);
    const snap = repo.getSnapshot();
    const deletedRow = snap.expenses.find((e) => e.id === bill.id)!;
    expect(deletedRow.deleted_at).not.toBeNull();
  });

  it('enforces current-month edit lock for Site Head, Owner past-month edit, Leave clearing & bulkMark', async () => {
    const now = new Date(2026, 11, 10, 10, 0, 0); // Dec 10, 2026
    const today = toLocalDateString(now);
    const adapter = new MemoryStorageAdapter();
    let saveCount = 0;
    const origSave = adapter.save.bind(adapter);
    adapter.save = async (d) => {
      saveCount += 1;
      return origSave(d);
    };

    const repo = new SiteManagerRepository(adapter);
    const state = await repo.init(now);
    const owner = state.members.find((m) => m.role === 'owner')!;
    const head1 = state.members.find((m) => m.phone === '9800000002')!;
    const site0 = state.sites[0].id;
    const site0Workers = state.workers.filter((w) => w.site_id === site0);

    // Site Head CANNOT edit past month
    await expect(
      repo.upsertAttendance(head1, site0, site0Workers[0].id, '2026-11-15', 'late', '', now)
    ).rejects.toThrow(/view-only/i);

    // Site Head CANNOT mark future date
    await expect(
      repo.upsertAttendance(head1, site0, site0Workers[0].id, '2026-12-11', 'present', '', now)
    ).rejects.toThrow(/future/i);

    // Owner CAN edit past month
    const pastEdit = await repo.upsertAttendance(
      owner,
      site0,
      site0Workers[0].id,
      '2026-11-15',
      'half_day',
      'Corrected by Owner',
      now
    );
    expect(pastEdit.status).toBe('half_day');

    // Marking a worker 'late' (e.g. from 3s hold on Half Day) moves them to Late and can revert to Leave
    const lateRec = await repo.upsertAttendance(
      head1,
      site0,
      site0Workers[2].id,
      today,
      'late',
      'Arrived at 11am',
      now
    );
    expect(lateRec.status).toBe('late');

    // Clear attendance -> unmarked (Leave)
    await repo.clearAttendance(head1, site0, site0Workers[0].id, today, now);
    const afterClear = repo
      .getSnapshot()
      .attendance.find(
        (a) =>
          a.deleted_at === null &&
          a.site_id === site0 &&
          a.worker_id === site0Workers[0].id &&
          a.date === today
      );
    expect(afterClear).toBeUndefined();

    // Atomic bulkMarkAttendance preserves existing notes on site0Workers[1] ("Left at lunch")
    saveCount = 0;
    const bulkRes = await repo.bulkMarkAttendance(
      head1,
      site0,
      [site0Workers[0].id, site0Workers[1].id],
      today,
      'present',
      now
    );
    expect(bulkRes).toHaveLength(2);
    expect(saveCount).toBe(1);
    const w1Rec = bulkRes.find((r) => r.worker_id === site0Workers[1].id)!;
    expect(w1Rec.notes).toBe('Left at lunch');
  });

  it('exports and imports schema v2 JSON backups with validation', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const owner = state.members.find((m) => m.role === 'owner')!;
    const head1 = state.members.find((m) => m.phone === '9800000002')!;

    await repo.createSite(owner, { name: 'Backup Test Site', location: 'Delhi', status: 'active' });
    const backup = repo.exportBackupJson();

    const repo2 = new SiteManagerRepository(new MemoryStorageAdapter());
    await repo2.init();
    await expect(repo2.importBackupJson(head1, backup)).rejects.toThrow(/Owner/);
    await expect(repo2.importBackupJson(owner, '{"bad":true}')).rejects.toThrow(/invalid/i);

    const restored = await repo2.importBackupJson(owner, backup);
    expect(restored.sites.some((s) => s.name === 'Backup Test Site')).toBe(true);
  });
});
