import type { StoreData, SyncOutboxItem } from '../types/models';

export interface SyncResult {
  ok: boolean;
  mode: 'local_only' | 'vps';
  pushedCount: number;
  pulledCount: number;
  message: string;
}

export interface SyncTransport {
  readonly mode: 'local_only' | 'vps';
  sync(state: StoreData): Promise<SyncResult>;
}

/**
 * Phase 1 Transport: operates fully offline/locally with outbox inspection.
 */
export class LocalOnlySyncTransport implements SyncTransport {
  readonly mode = 'local_only' as const;

  async sync(state: StoreData): Promise<SyncResult> {
    const pending = state.sync_outbox.filter((o) => o.status === 'pending').length;
    return {
      ok: true,
      mode: 'local_only',
      pushedCount: 0,
      pulledCount: 0,
      message:
        pending > 0
          ? `Phase 1 Local Mode: ${pending} change(s) queued in outbox and ready for Phase 2 VPS sync.`
          : 'Phase 1 Local Mode: All local changes saved cleanly.',
    };
  }
}

/**
 * Phase 2 Transport Blueprint: connects to Shared VPS Backend API
 * matching docs/vps_sync_api_contract.md.
 */
export class HttpVpsSyncTransport implements SyncTransport {
  readonly mode = 'vps' as const;
  private baseUrl: string;
  private authToken: string | null;

  constructor(baseUrl: string, authToken: string | null = null) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.authToken = authToken;
  }

  async sync(state: StoreData): Promise<SyncResult> {
    if (!this.baseUrl) {
      return new LocalOnlySyncTransport().sync(state);
    }

    const pendingItems: SyncOutboxItem[] = state.sync_outbox.filter(
      (item) => item.status === 'pending'
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.authToken) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    }

    const pushResponse = await fetch(`${this.baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        device_id: state.app_meta.device_id,
        mutations: pendingItems.map((m) => ({
          outbox_id: m.id,
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          operation: m.operation,
          client_updated_at: m.created_at,
          payload: m.payload,
        })),
      }),
    });

    if (!pushResponse.ok) {
      throw new Error(`VPS Sync Push failed with HTTP ${pushResponse.status}`);
    }

    const since = state.app_meta.last_sync_at || '1970-01-01T00:00:00.000Z';
    const pullResponse = await fetch(
      `${this.baseUrl}/api/v1/sync/pull?since=${encodeURIComponent(since)}`,
      { headers }
    );
    if (!pullResponse.ok) {
      throw new Error(`VPS Sync Pull failed with HTTP ${pullResponse.status}`);
    }

    const pullJson = (await pullResponse.json()) as {
      changes?: Record<string, unknown[]>;
    };
    const changes = pullJson.changes || {};
    const pulledCount = Object.values(changes).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );

    return {
      ok: true,
      mode: 'vps',
      pushedCount: pendingItems.length,
      pulledCount,
      message: `Synced ${pendingItems.length} pushed, ${pulledCount} pulled.`,
    };
  }
}
