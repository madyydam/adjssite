import type { StoreData } from '../types/models';
import { generateUuid } from '../utils/crypto';

export interface StorageAdapter {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  load(): Promise<StoreData | null>;
  save(data: StoreData): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'adjs_ledger_db_v2';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';
const STATE_KEY = 'app_state';
const LS_FALLBACK_KEY = 'adjs_ledger_state_v2';

export function createEmptyStoreData(deviceId?: string): StoreData {
  return {
    sites: [],
    members: [],
    site_assignments: [],
    workers: [],
    expenses: [],
    attendance: [],
    sync_outbox: [],
    app_meta: {
      device_id: deviceId || generateUuid(),
      seeded_at: null,
      vps_base_url: '',
      last_sync_at: null,
    },
  };
}

export class MemoryStorageAdapter implements StorageAdapter {
  readonly kind = 'memory' as const;
  private snapshot: StoreData | null = null;

  constructor(initial?: StoreData | null) {
    this.snapshot = initial ? JSON.parse(JSON.stringify(initial)) : null;
  }

  async load(): Promise<StoreData | null> {
    if (!this.snapshot) return null;
    return JSON.parse(JSON.stringify(this.snapshot)) as StoreData;
  }

  async save(data: StoreData): Promise<void> {
    this.snapshot = JSON.parse(JSON.stringify(data)) as StoreData;
  }

  async clear(): Promise<void> {
    this.snapshot = null;
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly kind = 'localstorage' as const;

  async load(): Promise<StoreData | null> {
    try {
      const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as StoreData;
    } catch {
      return null;
    }
  }

  async save(data: StoreData): Promise<void> {
    try {
      window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
    } catch (err) {
      throw new Error(
        'Browser storage is full or unavailable: ' +
          (err instanceof Error ? err.message : String(err))
      );
    }
  }

  async clear(): Promise<void> {
    try {
      window.localStorage.removeItem(LS_FALLBACK_KEY);
    } catch {
      // ignore
    }
  }
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    } catch (err) {
      reject(err);
    }
  });
}

export class IndexedDbAdapter implements StorageAdapter {
  private fallback = new LocalStorageAdapter();
  private useFallback = false;

  get kind(): 'indexeddb' | 'localstorage' {
    return this.useFallback ? 'localstorage' : 'indexeddb';
  }

  async load(): Promise<StoreData | null> {
    if (this.useFallback) {
      return this.fallback.load();
    }
    try {
      const db = await openIdb();
      const result = await new Promise<StoreData | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () => {
          resolve((req.result as StoreData | undefined) || null);
        };
        req.onerror = () => reject(req.error || new Error('IDB read failed'));
      });
      db.close();
      if (result) return result;
      return await this.fallback.load();
    } catch {
      this.useFallback = true;
      return this.fallback.load();
    }
  }

  async save(data: StoreData): Promise<void> {
    if (this.useFallback) {
      await this.fallback.save(data);
      return;
    }
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(data, STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IDB write failed'));
      });
      db.close();
    } catch {
      this.useFallback = true;
      await this.fallback.save(data);
    }
  }

  async clear(): Promise<void> {
    if (!this.useFallback) {
      try {
        const db = await openIdb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.delete(STATE_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('IDB clear failed'));
        });
        db.close();
      } catch {
        this.useFallback = true;
      }
    }
    await this.fallback.clear();
  }
}
