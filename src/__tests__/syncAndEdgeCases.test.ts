import { describe, expect, it } from 'vitest';
import { MemoryStorageAdapter } from '../db/storageAdapter';
import { SiteManagerRepository } from '../repositories/siteManagerRepo';
import { LocalOnlySyncTransport } from '../sync/syncTransport';
import { hashPassword, verifyPassword } from '../utils/crypto';
import { toLocalDateString } from '../utils/date';
import { getVisibleSites } from '../utils/rbac';

describe('Sync transport, password hashing & edge cases', () => {
  it('hashes and verifies passwords deterministically without WebCrypto subtle', () => {
    const h = hashPassword('owner123');
    expect(h).toMatch(/^v1\$/);
    expect(verifyPassword('owner123', h)).toBe(true);
    expect(verifyPassword(' owner123 ', h)).toBe(true);
    expect(verifyPassword('wrong', h)).toBe(false);
  });

  it('prevents Site Head from moving a bill to an unassigned site or changing its date', async () => {
    const now = new Date(2026, 11, 10, 10, 0, 0);
    const today = toLocalDateString(now);
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init(now);
    const head1 = state.members.find((m) => m.phone === '9800000002')!;
    const head1Sites = getVisibleSites(head1, state.sites, state.site_assignments);
    const unassigned = state.sites.find((s) => head1Sites.every((es) => es.id !== s.id))!;

    const bill = await repo.addExpense(
      head1,
      {
        site_id: head1Sites[0].id,
        date: today,
        category: 'Transport',
        vendor: 'Tempo',
        amount: 900,
        payment_mode: 'Cash',
      },
      now
    );

    await expect(
      repo.updateExpense(head1, bill.id, { site_id: unassigned.id }, now)
    ).rejects.toThrow(/unassigned site/i);

    await expect(
      repo.updateExpense(head1, bill.id, { date: '2026-12-09' }, now)
    ).rejects.toThrow(/away from today/i);
  });

  it('rejects duplicate phone numbers and short passwords on createMember', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const owner = state.members.find((m) => m.role === 'owner')!;

    await expect(
      repo.createMember(owner, {
        name: 'Dup Phone',
        phone: '9800000002',
        role: 'site_head',
        password: 'pass123',
      })
    ).rejects.toThrow(/already exists/i);

    await expect(
      repo.createMember(owner, {
        name: 'Short Pass',
        phone: '9800000088',
        role: 'site_head',
        password: '12',
      })
    ).rejects.toThrow(/at least 4 characters/i);
  });

  it('reports pending outbox mutations via LocalOnlySyncTransport', async () => {
    const repo = new SiteManagerRepository(new MemoryStorageAdapter());
    const state = await repo.init();
    const owner = state.members.find((m) => m.role === 'owner')!;
    await repo.createSite(owner, { name: 'Outbox Site', location: '', status: 'active' });

    const transport = new LocalOnlySyncTransport();
    const res = await transport.sync(repo.getSnapshot());
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('local_only');
    expect(res.message).toContain('1 change(s) queued');
  });
});
