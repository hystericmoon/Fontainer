import type { FontStyleVariant } from '../types/font';

const DB_NAME = 'fontainer-font-store';
const STORE_NAME = 'uploaded-fonts';
const DB_VERSION = 1;

const loadedGoogleFamilies = new Set<string>();
const loadedFontshareSlugs = new Set<string>();
const loadedRemoteUrls = new Set<string>();
const loadedAdobeKits = new Set<string>();
const loadedCustomFontIds = new Set<string>();

export interface StoredFontBlob {
  id: string;
  familyName: string;
  buffer: ArrayBuffer;
  fileName: string;
}

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveFontBuffer(record: StoredFontBlob): Promise<void> {
  try {
    const db = await openFontDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal in private browsing or restricted contexts
  }
}

export async function getStoredFontBuffer(id: string): Promise<StoredFontBlob | null> {
  try {
    const db = await openFontDb();
    return await new Promise<StoredFontBlob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredFontBlob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteStoredFontBuffer(id: string): Promise<void> {
  try {
    const db = await openFontDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

/** Lazily loads a single custom/Drive font preview from IndexedDB only when visible in viewport */
export async function ensureCustomFontLoaded(fontId: string, familyName: string): Promise<void> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return;
  if (loadedCustomFontIds.has(fontId)) return;
  loadedCustomFontIds.add(fontId);

  try {
    const rec = await getStoredFontBuffer(fontId);
    if (!rec) return;
    const face = new FontFace(familyName || rec.familyName, rec.buffer, { display: 'swap' });
    const loaded = await face.load();
    document.fonts.add(loaded);
  } catch {
    // Non-fatal if preview binary isn't cached in IndexedDB (e.g. OS-activated directly by Rust)
  }
}

export async function restoreUploadedFonts(): Promise<void> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return;
  try {
    const db = await openFontDb();
    const records = await new Promise<StoredFontBlob[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result as StoredFontBlob[]);
      req.onerror = () => reject(req.error);
    });

    // Only eagerly hydrate up to 30 fonts on startup; larger libraries lazy-load as rows enter view
    for (const rec of records.slice(0, 30)) {
      if (loadedCustomFontIds.has(rec.id)) continue;
      loadedCustomFontIds.add(rec.id);
      try {
        const face = new FontFace(rec.familyName, rec.buffer, { display: 'swap' });
        const loaded = await face.load();
        document.fonts.add(loaded);
      } catch {
        // skip corrupted blob
      }
    }
  } catch {
    // ignore
  }
}

/** Dynamically inject a real Google Fonts CSS2 stylesheet for a visible family */
export function ensureGoogleFontLoaded(
  familyName: string,
  styles?: FontStyleVariant[],
  isVariableWght = false,
): void {
  if (typeof document === 'undefined' || !familyName) return;
  const key = familyName.trim();
  if (loadedGoogleFamilies.has(key)) return;
  loadedGoogleFamilies.add(key);

  const weights =
    styles && styles.length > 0
      ? Array.from(new Set(styles.map((s) => s.weight))).sort((a, b) => a - b)
      : [400, 700];
  const hasItalic = styles?.some((s) => s.italic) ?? false;
  const minW = weights[0] ?? 400;
  const maxW = weights[weights.length - 1] ?? minW;

  const encoded = encodeURIComponent(key).replace(/%20/g, '+');
  let query: string;
  if (isVariableWght && minW < maxW) {
    const range = `${minW}..${maxW}`;
    query = hasItalic
      ? `family=${encoded}:ital,wght@0,${range};1,${range}`
      : `family=${encoded}:wght@${range}`;
  } else {
    query = hasItalic
      ? `family=${encoded}:ital,wght@${weights.map((w) => `0,${w}`).concat(weights.slice(0, 3).map((w) => `1,${w}`)).join(';')}`
      : `family=${encoded}:wght@${weights.join(';')}`;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
  link.dataset.fontainerGfont = key;
  document.head.appendChild(link);
}

/** Dynamically inject a real Fontshare CSS stylesheet on demand */
export function ensureFontshareFontLoaded(slug: string, styles?: FontStyleVariant[]): void {
  if (typeof document === 'undefined' || !slug) return;
  const clean = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!clean || loadedFontshareSlugs.has(clean)) return;
  loadedFontshareSlugs.add(clean);

  const weights =
    styles && styles.length > 0
      ? Array.from(new Set(styles.map((s) => s.weight))).sort((a, b) => a - b)
      : [400, 700];
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://api.fontshare.com/v2/css?f[]=${encodeURIComponent(clean)}@${weights.join(',')}&display=swap`;
  link.dataset.fontainerFontshare = clean;
  document.head.appendChild(link);
}

/** Dynamically load a remote open-source CDN font (Collletttivo / UNCUT / Open Foundry / GitHub) via FontFace */
export async function ensureRemoteFontLoaded(familyName: string, url: string): Promise<void> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined' || !url || !familyName) return;
  const key = `${familyName}::${url}`;
  if (loadedRemoteUrls.has(key)) return;
  loadedRemoteUrls.add(key);

  try {
    const face = new FontFace(familyName, `url(${url})`, { display: 'swap' });
    const loaded = await face.load();
    document.fonts.add(loaded);
  } catch {
    // Non-fatal if CDN asset is temporarily unavailable
  }
}

/** Dynamically inject a real Adobe Fonts (Typekit) stylesheet */
export function ensureAdobeKitStylesheet(kitId: string): void {
  if (typeof document === 'undefined' || !/^[a-zA-Z0-9]{4,20}$/.test(kitId)) return;
  if (loadedAdobeKits.has(kitId)) return;
  loadedAdobeKits.add(kitId);

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://use.typekit.net/${kitId}.css`;
  link.dataset.fontainerAdobeKit = kitId;
  document.head.appendChild(link);
}
