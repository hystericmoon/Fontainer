import type { FontFamily } from '../types/font';

const DB_NAME = 'fontainer-catalog-cache';
const STORE_NAME = 'catalogs';
const DB_VERSION = 1;
const LS_PREFIX = 'fontainer-catalog-cache-v1:';

export const CATALOG_CACHE_VERSION = 1;

export type CatalogCacheKey = 'google' | 'fontshare' | 'indie';

export interface CachedCatalogEntry {
  key: CatalogCacheKey;
  version: number;
  updatedAt: number;
  total: number;
  source?: string;
  fonts: FontFamily[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openCatalogDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function isValidEntry(value: unknown, key: CatalogCacheKey): value is CachedCatalogEntry {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CachedCatalogEntry>;
  return (
    candidate.key === key &&
    candidate.version === CATALOG_CACHE_VERSION &&
    typeof candidate.updatedAt === 'number' &&
    typeof candidate.total === 'number' &&
    Array.isArray(candidate.fonts) &&
    candidate.fonts.length > 0
  );
}

export async function readCachedCatalog(
  key: CatalogCacheKey,
): Promise<CachedCatalogEntry | null> {
  try {
    const db = await openCatalogDb();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (isValidEntry(record, key)) return record;
  } catch {
    // Fall back to localStorage below
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${LS_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      if (isValidEntry(parsed, key)) return parsed;
    } catch {
      // Ignore storage errors
    }
  }

  return null;
}

export async function writeCachedCatalog(
  key: CatalogCacheKey,
  payload: { total: number; source?: string; fonts: FontFamily[] },
): Promise<void> {
  if (payload.fonts.length === 0) return;

  const entry: CachedCatalogEntry = {
    key,
    version: CATALOG_CACHE_VERSION,
    updatedAt: Date.now(),
    total: payload.total,
    source: payload.source,
    fonts: payload.fonts,
  };

  try {
    const db = await openCatalogDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  } catch {
    // Fall back to localStorage for smaller catalogs if IndexedDB fails
  }

  if (typeof window !== 'undefined' && key !== 'google') {
    try {
      window.localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(entry));
    } catch {
      // Ignore quota errors
    }
  }
}

export async function clearCatalogCache(): Promise<void> {
  try {
    const db = await openCatalogDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    for (const key of ['google', 'fontshare', 'indie'] as const) {
      try {
        window.localStorage.removeItem(`${LS_PREFIX}${key}`);
      } catch {
        // ignore
      }
    }
  }
}
