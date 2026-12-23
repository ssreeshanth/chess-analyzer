import type { EngineLine } from '../types/chess';

const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_DB_NAME = 'chess-analyzer-eval-cache';
const DEFAULT_STORE_NAME = 'evaluations';
const DB_VERSION = 1;

export interface EvalCacheOptions {
  maxEntries?: number;
  dbName?: string;
  storeName?: string;
  enableIndexedDb?: boolean;
}

interface StoredEvalRecord {
  key: string;
  lines: EngineLine[];
  updatedAt: number;
}

/**
 * Builds a deterministic cache key for an engine evaluation.
 */
export function buildEvalCacheKey(fen: string, depth: number, multiPv = 2): string {
  return `${fen.trim()}|${depth}|${multiPv}`;
}

function cloneEngineLines(lines: EngineLine[]): EngineLine[] {
  return lines.map((line) => ({
    ...line,
    ...(line.pvMoves ? { pvMoves: [...line.pvMoves] } : {}),
  }));
}

function getAvailableIndexedDb(): IDBFactory | null {
  try {
    if (typeof globalThis.indexedDB === 'undefined' || globalThis.indexedDB === null) {
      return null;
    }
    return globalThis.indexedDB;
  } catch {
    return null;
  }
}

/**
 * In-memory LRU evaluation cache with optional IndexedDB persistence.
 * Falls back silently to memory-only operation when IndexedDB is unavailable
 * or blocked (Node, JSDOM, private browsing).
 */
export class EvalCache {
  readonly maxEntries: number;
  private readonly dbName: string;
  private readonly storeName: string;
  private readonly enableIndexedDb: boolean;
  private readonly memory = new Map<string, EngineLine[]>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  constructor(options: EvalCacheOptions = {}) {
    this.maxEntries = Math.max(0, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.storeName = options.storeName ?? DEFAULT_STORE_NAME;
    this.enableIndexedDb = options.enableIndexedDb ?? true;
  }

  get size(): number {
    return this.memory.size;
  }

  hasIndexedDb(): boolean {
    return this.enableIndexedDb && getAvailableIndexedDb() !== null;
  }

  getSync(key: string): EngineLine[] | undefined {
    const inMem = this.memory.get(key);
    if (!inMem) {
      return undefined;
    }
    // Refresh recency in LRU order
    this.memory.delete(key);
    this.memory.set(key, inMem);
    return cloneEngineLines(inMem);
  }

  async get(key: string): Promise<EngineLine[] | undefined> {
    const inMem = this.getSync(key);
    if (inMem) {
      return inMem;
    }

    const fromDb = await this.readFromDb(key);
    if (fromDb) {
      this.setInMemory(key, fromDb);
      return cloneEngineLines(fromDb);
    }

    return undefined;
  }

  async set(key: string, lines: EngineLine[]): Promise<void> {
    const cloned = cloneEngineLines(lines);
    this.setInMemory(key, cloned);
    await this.writeToDb(key, cloned);
  }

  async clear(): Promise<void> {
    this.memory.clear();
    await this.clearDb();
  }

  private setInMemory(key: string, lines: EngineLine[]): void {
    if (this.maxEntries <= 0) {
      return;
    }
    if (this.memory.has(key)) {
      this.memory.delete(key);
    }
    this.memory.set(key, lines);
    while (this.memory.size > this.maxEntries) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.memory.delete(oldestKey);
    }
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!this.enableIndexedDb) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    const idb = getAvailableIndexedDb();
    if (!idb) {
      return Promise.resolve(null);
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const request = idb.open(this.dbName, DB_VERSION);
        request.onupgradeneeded = () => {
          try {
            const db = request.result;
            if (!db.objectStoreNames.contains(this.storeName)) {
              db.createObjectStore(this.storeName, { keyPath: 'key' });
            }
          } catch {
            // Ignore upgrade errors and fall back to memory-only.
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          this.dbPromise = null;
          resolve(null);
        };
        request.onblocked = () => {
          resolve(null);
        };
      } catch {
        this.dbPromise = null;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private async readFromDb(key: string): Promise<EngineLine[] | undefined> {
    const db = await this.openDb();
    if (!db) {
      return undefined;
    }

    return new Promise<EngineLine[] | undefined>((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.get(key);
        req.onsuccess = () => {
          const record = req.result as StoredEvalRecord | undefined;
          resolve(Array.isArray(record?.lines) ? record.lines : undefined);
        };
        req.onerror = () => resolve(undefined);
        tx.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  private async writeToDb(key: string, lines: EngineLine[]): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const record: StoredEvalRecord = {
          key,
          lines,
          updatedAt: Date.now(),
        };
        const req = store.put(record);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private async clearDb(): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      return;
    }

    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const sharedEvalCache = new EvalCache();
