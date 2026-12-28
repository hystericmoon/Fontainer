import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_PREVIEW_SETTINGS,
  INITIAL_FONT_LISTS,
  INITIAL_LIBRARIES,
  INITIAL_SMART_LISTS,
} from '../data/catalog';
import {
  downloadGoogleDriveFont,
  DriveAuthExpiredError,
  fetchAdobeFontsKit,
  fetchGoogleDriveFileMetadata,
  fetchLiveFontshareFonts,
  fetchLiveGoogleFonts,
  fetchLiveIndieFoundries,
  getCachedFontshareFonts,
  getCachedGoogleFonts,
  getCachedIndieFoundries,
  groupDriveFilesIntoFamilies,
  importGitHubFontRepo,
  listGoogleDriveFonts,
  type RemoteFontFile,
} from '../services/cloudProviders';
import {
  activateCachedFontInOs,
  activateFontBinaryInOs,
  activateFontshareFontInOs,
  activateGoogleFontInOs,
  activateLocalDriveFolderZeroCopy,
  activateUrlFontInOs,
  batchActivateDriveFonts,
  batchActivateFontshareFonts,
  batchActivateGoogleFonts,
  batchDeactivateOsFonts,
  deactivateOsFont,
  detectLocalGoogleDriveFolders,
  extractDriveFileId,
  getAdobeCoreSyncHealth,
  getFontCacheStats,
  getOsFontStatus,
  isTauriDesktop,
  listWatchedFolders,
  openOsFontsFolder,
  pruneInactiveFontCache,
  setAutoPruneCache,
  setSessionOnlyMode,
  subscribeBatchProgress,
  unwatchLocalFolder,
  watchLocalFolder,
  type AdobeCoreSyncHealth,
  type DetectedLocalDriveFolder,
  type DriveBatchFontItem,
  type FontCacheStats,
  type FontshareBatchFontItem,
} from '../services/desktopFontActivator';
import {
  clearGoogleDriveAccessToken,
  getGoogleDriveAccessToken,
} from '../services/firebaseToken';
import type { CloudFontMeta } from '../services/firestoreSync';

let firebaseAuthModulePromise: Promise<typeof import('../services/firebase')> | null = null;
function loadFirebaseAuth() {
  if (!firebaseAuthModulePromise) {
    firebaseAuthModulePromise = import('../services/firebase');
  }
  return firebaseAuthModulePromise;
}

let firestoreSyncModulePromise: Promise<typeof import('../services/firestoreSync')> | null = null;
function loadFirestoreSync() {
  if (!firestoreSyncModulePromise) {
    firestoreSyncModulePromise = import('../services/firestoreSync');
  }
  return firestoreSyncModulePromise;
}
import type {
  AdobeKitRecord,
  FilterState,
  FontFamily,
  FontLibrary,
  FontList,
  LibraryProvider,
  PreviewSettings,
  SidebarDestination,
  SmartList,
  ThemeMode,
  ViewMode,
} from '../types/font';
import { clearCatalogCache } from '../utils/catalogCache';
import {
  applyFontFilters,
  DEFAULT_FILTER_STATE,
  findDuplicateFonts,
  isRecentFont,
  matchesSmartList,
} from '../utils/fontFilter';
import {
  deleteStoredFontBuffer,
  getStoredFontBuffer,
  restoreUploadedFonts,
} from '../utils/fontLoader';

const STORAGE_KEY = 'fontainer-prod-v2';

interface LocalPersistedState {
  customFonts: FontFamily[];
  libraries: FontLibrary[];
  fontLists: FontList[];
  smartLists: SmartList[];
  adobeKits: AdobeKitRecord[];
  fontMeta: Record<string, CloudFontMeta>;
  preview: PreviewSettings;
  theme: ThemeMode;
  compareIds: string[];
}

function loadLocalState(): LocalPersistedState {
  const defaults: LocalPersistedState = {
    customFonts: [],
    libraries: INITIAL_LIBRARIES,
    fontLists: INITIAL_FONT_LISTS,
    smartLists: INITIAL_SMART_LISTS,
    adobeKits: [],
    fontMeta: {},
    preview: DEFAULT_PREVIEW_SETTINGS,
    theme: 'light',
    compareIds: [],
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<LocalPersistedState>;
    const libs = Array.isArray(parsed.libraries) && parsed.libraries.length > 0
      ? parsed.libraries
      : INITIAL_LIBRARIES;
    const builtInIdSet = new Set(INITIAL_LIBRARIES.map((l) => l.id));
    const customLibs = libs.filter((l) => !builtInIdSet.has(l.id) && l.id !== 'lib-indie');
    const mergedLibs = [...INITIAL_LIBRARIES, ...customLibs];
    return {
      customFonts: Array.isArray(parsed.customFonts) ? parsed.customFonts : [],
      libraries: mergedLibs,
      fontLists: Array.isArray(parsed.fontLists) ? parsed.fontLists : [],
      smartLists: Array.isArray(parsed.smartLists) && parsed.smartLists.length > 0
        ? parsed.smartLists
        : INITIAL_SMART_LISTS,
      adobeKits: Array.isArray(parsed.adobeKits) ? parsed.adobeKits : [],
      fontMeta: parsed.fontMeta && typeof parsed.fontMeta === 'object' ? parsed.fontMeta : {},
      preview: parsed.preview
        ? {
            ...DEFAULT_PREVIEW_SETTINGS,
            ...parsed.preview,
            openType: {
              ...DEFAULT_PREVIEW_SETTINGS.openType,
              ...(parsed.preview.openType ?? {}),
            },
          }
        : DEFAULT_PREVIEW_SETTINGS,
      theme: parsed.theme === 'dark' || parsed.theme === 'sepia' ? parsed.theme : 'light',
      compareIds: Array.isArray(parsed.compareIds) ? parsed.compareIds : [],
    };
  } catch {
    return defaults;
  }
}

export function useFontainerStore() {
  const initial = useMemo(() => loadLocalState(), []);

  // Auth & Cloud Sync State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  // Desktop OS Font Activator State (Tauri v2 macOS & Windows — cleanly idle on Vercel Web)
  const isDesktop = useMemo(() => isTauriDesktop(), []);
  const [osReady, setOsReady] = useState(false);
  const [osPlatform, setOsPlatform] = useState<string | null>(null);
  const [osFontsDir, setOsFontsDir] = useState<string | null>(null);
  const [osActiveCount, setOsActiveCount] = useState(0);
  const [osSyncBusy, setOsSyncBusy] = useState(false);
  const [pendingDriveSyncIds, setPendingDriveSyncIds] = useState<string[]>([]);
  const [osSyncNonce, setOsSyncNonce] = useState(0);
  const [localDriveFolders, setLocalDriveFolders] = useState<DetectedLocalDriveFolder[]>([]);
  const [watchedFolders, setWatchedFolders] = useState<string[]>([]);
  const [sessionOnlyMode, setSessionOnlyModeState] = useState(false);
  const [fontCacheStats, setFontCacheStats] = useState<FontCacheStats | null>(null);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [adobeCoreSyncHealth, setAdobeCoreSyncHealth] = useState<AdobeCoreSyncHealth | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{
    label: string;
    completed: number;
    total: number;
    currentName?: string;
  } | null>(null);

  // Live Font Sources (Zero fake data)
  const [googleFonts, setGoogleFonts] = useState<FontFamily[]>([]);
  const [googleLoading, setGoogleLoading] = useState(true);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleTotal, setGoogleTotal] = useState(0);
  const [fontshareFonts, setFontshareFonts] = useState<FontFamily[]>([]);
  const [indieFonts, setIndieFonts] = useState<FontFamily[]>([]);
  const [styleOverrides, setStyleOverrides] = useState<Record<string, Record<string, boolean>>>({});
  const [adobeFonts, setAdobeFonts] = useState<FontFamily[]>([]);
  const [customFonts, setCustomFonts] = useState<FontFamily[]>(initial.customFonts);
  const [adobeKits, setAdobeKits] = useState<AdobeKitRecord[]>(initial.adobeKits);

  // User Workspace Organization
  const [libraries, setLibraries] = useState<FontLibrary[]>(initial.libraries);
  const [fontLists, setFontLists] = useState<FontList[]>(initial.fontLists);
  const [smartLists, setSmartLists] = useState<SmartList[]>(initial.smartLists);
  const [fontMeta, setFontMeta] = useState<Record<string, CloudFontMeta>>(initial.fontMeta);
  const [preview, setPreview] = useState<PreviewSettings>(initial.preview);
  const [theme, setTheme] = useState<ThemeMode>(initial.theme);
  const [compareIds, setCompareIds] = useState<string[]>(initial.compareIds);

  // Navigation & UI state
  const [destination, setDestinationState] = useState<SidebarDestination>({ type: 'all' });
  const [history, setHistory] = useState<SidebarDestination[]>([{ type: 'all' }]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTER_STATE);
  const [selectedFontId, setSelectedFontId] = useState<string | null>(null);
  const [checkedFontIds, setCheckedFontIds] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const hydratedKitsRef = useRef<Set<string>>(new Set());
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const fontMetaRef = useRef<Record<string, CloudFontMeta>>(fontMeta);
  fontMetaRef.current = fontMeta;
  const googleFontsRef = useRef<FontFamily[]>(googleFonts);
  googleFontsRef.current = googleFonts;
  const fontshareFontsRef = useRef<FontFamily[]>(fontshareFonts);
  fontshareFontsRef.current = fontshareFonts;
  const indieFontsRef = useRef<FontFamily[]>(indieFonts);
  indieFontsRef.current = indieFonts;
  const customFontsRef = useRef<FontFamily[]>(customFonts);
  customFontsRef.current = customFonts;
  const osActiveIdsRef = useRef<Set<string>>(new Set());
  const osSkippedIdsRef = useRef<Set<string>>(new Set());
  const osReconcileRunningRef = useRef(false);
  const osReconcileDirtyRef = useRef(false);
  const batchOpInProgressRef = useRef(false);

  // Debounced Firestore write buffers (prevents per-keystroke / per-slider-tick write floods)
  const workspacePatchTimerRef = useRef<number | null>(null);
  const pendingWorkspacePatchRef = useRef<{
    previewText?: string;
    previewFontSize?: number;
  }>({});
  const notesTimersRef = useRef<Map<string, number>>(new Map());
  const pendingNotesRef = useRef<Map<string, CloudFontMeta>>(new Map());

  const flushPendingCloudWrites = useCallback(() => {
    const uid = userRef.current?.uid;
    if (workspacePatchTimerRef.current !== null) {
      window.clearTimeout(workspacePatchTimerRef.current);
      workspacePatchTimerRef.current = null;
    }
    const wsPatch = pendingWorkspacePatchRef.current;
    if (uid && (wsPatch.previewText !== undefined || wsPatch.previewFontSize !== undefined)) {
      pendingWorkspacePatchRef.current = {};
      void loadFirestoreSync()
        .then((fs) => fs.saveUserWorkspacePatch(uid, wsPatch))
        .catch(() => {});
    } else {
      pendingWorkspacePatchRef.current = {};
    }

    for (const timer of notesTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    notesTimersRef.current.clear();

    if (uid && pendingNotesRef.current.size > 0) {
      const items = Array.from(pendingNotesRef.current.values());
      pendingNotesRef.current.clear();
      void loadFirestoreSync()
        .then((fs) => fs.saveFontMetaBatch(uid, items))
        .catch(() => {});
    } else {
      pendingNotesRef.current.clear();
    }
  }, []);

  useEffect(() => {
    const onPageHide = () => flushPendingCloudWrites();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushPendingCloudWrites();
    };
  }, [flushPendingCloudWrites]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Restore local IndexedDB uploaded font binaries on mount
  useEffect(() => {
    void restoreUploadedFonts();
  }, []);

  // Load REAL Live Google Fonts Directory (stale-while-revalidate over local catalog cache)
  const refreshGoogleFonts = useCallback(
    async (silent = false) => {
      if (googleFontsRef.current.length === 0) {
        setGoogleLoading(true);
      }
      setGoogleError(null);
      try {
        const res = await fetchLiveGoogleFonts('lib-google', 2000);
        setGoogleFonts(res.fonts);
        setGoogleTotal(res.total);
        setLibraries((prev) =>
          prev.map((l) => (l.id === 'lib-google' ? { ...l, syncedAt: new Date().toISOString() } : l)),
        );
        if (!silent) {
          showToast(`Synced ${res.fonts.length.toLocaleString()} live Google Fonts`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Google Fonts';
        if (googleFontsRef.current.length === 0) {
          setGoogleError(msg);
        }
        if (!silent) showToast(msg);
      } finally {
        setGoogleLoading(false);
      }
    },
    [showToast],
  );

  // Load REAL Live Fontshare Directory (100+ free commercial designer fonts)
  const refreshFontshareFonts = useCallback(
    async (silent = false) => {
      try {
        const res = await fetchLiveFontshareFonts('lib-fontshare');
        setFontshareFonts(res.fonts);
        setLibraries((prev) =>
          prev.map((l) =>
            l.id === 'lib-fontshare' ? { ...l, syncedAt: new Date().toISOString() } : l,
          ),
        );
        if (!silent) {
          showToast(`Synced ${res.fonts.length} live Fontshare families`);
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to reach Fontshare');
        }
      }
    },
    [showToast],
  );

  // Load REAL Live Indie Foundries (Collletttivo, Open Foundry, UNCUT — SIL OFL 1.1)
  const refreshIndieFoundries = useCallback(
    async (silent = false) => {
      try {
        const res = await fetchLiveIndieFoundries();
        setIndieFonts(res.fonts);
        const now = new Date().toISOString();
        setLibraries((prev) =>
          prev.map((l) =>
            l.id === 'lib-collletttivo' || l.id === 'lib-openfoundry' || l.id === 'lib-uncut'
              ? { ...l, syncedAt: now }
              : l,
          ),
        );
        if (!silent) {
          showToast(`Synced ${res.fonts.length} open-source Indie Foundry families`);
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to reach Indie Foundries');
        }
      }
    },
    [showToast],
  );

  // Instant Startup Catalog Hydration (<50ms from IndexedDB/localStorage) + silent background refresh
  useEffect(() => {
    let active = true;

    void Promise.all([
      getCachedGoogleFonts(),
      getCachedFontshareFonts(),
      getCachedIndieFoundries(),
    ])
      .then(([cachedGoogle, cachedFontshare, cachedIndie]) => {
        if (!active) return;
        if (cachedGoogle && cachedGoogle.fonts.length > 0 && googleFontsRef.current.length === 0) {
          setGoogleFonts(cachedGoogle.fonts);
          setGoogleTotal(cachedGoogle.total);
          setGoogleLoading(false);
        }
        if (
          cachedFontshare &&
          cachedFontshare.fonts.length > 0 &&
          fontshareFontsRef.current.length === 0
        ) {
          setFontshareFonts(cachedFontshare.fonts);
        }
        if (cachedIndie && cachedIndie.fonts.length > 0 && indieFontsRef.current.length === 0) {
          setIndieFonts(cachedIndie.fonts);
        }
      })
      .finally(() => {
        if (!active) return;
        void refreshGoogleFonts(true);
        void refreshFontshareFonts(true);
        void refreshIndieFoundries(true);
      });

    return () => {
      active = false;
    };
  }, [refreshGoogleFonts, refreshFontshareFonts, refreshIndieFoundries]);

  // Hydrate any persisted Adobe Fonts Web Project kits live
  useEffect(() => {
    for (const kit of adobeKits) {
      if (hydratedKitsRef.current.has(kit.kitId)) continue;
      hydratedKitsRef.current.add(kit.kitId);
      const libId = `lib-adobe-${kit.kitId}`;
      void fetchAdobeFontsKit(kit.kitId, libId)
        .then((res) => {
          setAdobeFonts((prev) => {
            const withoutKit = prev.filter((f) => f.adobeKitId !== res.kitId);
            return [...res.fonts, ...withoutKit];
          });
        })
        .catch(() => {
          // Kit may be unreachable offline; keep record for manual refresh
        });
    }
  }, [adobeKits]);

  // Only load Firebase Auth + gapi on startup if a session/redirect exists (avoids ~69KB gzip for signed-out visitors)
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;
    let idleId: number | undefined;
    let timerId: number | undefined;

    const AUTH_SESSION_KEY = 'fontainer_has_session';
    const AUTH_REDIRECT_KEY = 'fontainer_auth_redirect';

    const startAuth = () => {
      void loadFirebaseAuth().then((mod) => {
        if (!active) return;
        unsub = mod.subscribeAuth((u, driveReady) => {
          if (!active) return;
          try {
            sessionStorage.removeItem(AUTH_REDIRECT_KEY);
            if (u) localStorage.setItem(AUTH_SESSION_KEY, '1');
            else localStorage.removeItem(AUTH_SESSION_KEY);
          } catch {
            // ignore storage errors
          }
          setUser(u);
          setHasDriveToken(driveReady);
          setAuthReady(true);
          if (!u) setCloudSynced(false);
        });
      });
    };

    const scheduleAuth = () => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(startAuth, { timeout: 1500 });
      } else {
        timerId = window.setTimeout(startAuth, 600);
      }
    };

    let hasHint = false;
    let hasRedirect = false;
    try {
      hasHint = localStorage.getItem(AUTH_SESSION_KEY) === '1';
      hasRedirect = sessionStorage.getItem(AUTH_REDIRECT_KEY) === '1';
    } catch {
      // ignore storage errors
    }

    if (hasRedirect) {
      startAuth();
    } else if (hasHint) {
      scheduleAuth();
    } else if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      // Preserve seamless reconnect for users who signed in before this flag existed
      void indexedDB
        .databases()
        .then((dbs) => {
          if (!active) return;
          if (dbs.some((d) => d.name === 'firebaseLocalStorageDb')) {
            scheduleAuth();
          } else {
            setAuthReady(true);
          }
        })
        .catch(() => {
          if (active) setAuthReady(true);
        });
    } else {
      setAuthReady(true);
    }

    return () => {
      active = false;
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== undefined && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== undefined) window.clearTimeout(timerId);
      unsub?.();
    };
  }, []);

  // Subscribe to Firestore Multi-User Workspace once authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    let unsub: (() => void) | null = null;

    void (async () => {
      const fs = await loadFirestoreSync();
      if (!active) return;
      await fs.ensureUserWorkspace(user.uid, {
        displayName: user.displayName,
        theme,
        previewText: preview.text,
        previewFontSize: preview.fontSize,
        compareIds,
      });
      if (!active) return;

      unsub = fs.subscribeUserWorkspace(user.uid, {
        onWorkspace: (ws) => {
          if (ws.theme) setTheme(ws.theme);
          // Avoid overwriting in-progress local typing / slider drag while a debounced save is pending
          const hasPendingText = pendingWorkspacePatchRef.current.previewText !== undefined;
          const hasPendingSize = pendingWorkspacePatchRef.current.previewFontSize !== undefined;
          if (
            (!hasPendingText && ws.previewText !== undefined) ||
            (!hasPendingSize && ws.previewFontSize !== undefined)
          ) {
            setPreview((prev) => ({
              ...prev,
              ...(!hasPendingText && ws.previewText !== undefined ? { text: ws.previewText } : {}),
              ...(!hasPendingSize && ws.previewFontSize !== undefined ? { fontSize: ws.previewFontSize } : {}),
            }));
          }
          if (ws.compareIds) setCompareIds(ws.compareIds);
          setCloudSynced(true);
        },
        onLibraries: (cloudLibs) => {
          if (cloudLibs.length === 0) return;
          const builtInIds = new Set([
            'lib-google',
            'lib-fontshare',
            'lib-collletttivo',
            'lib-openfoundry',
            'lib-uncut',
            'lib-local',
            'lib-indie',
          ]);
          setLibraries((prev) => {
            const base = prev.filter((l) => builtInIds.has(l.id) && l.id !== 'lib-indie');
            const custom = cloudLibs.filter((l) => !builtInIds.has(l.id));
            return [...base, ...custom];
          });
        },
        onFontLists: (cloudLists) => setFontLists(cloudLists),
        onSmartLists: (cloudSmart) => {
          if (cloudSmart.length > 0) setSmartLists(cloudSmart);
        },
        onFontMeta: (cloudMeta) => setFontMeta(cloudMeta),
        onAdobeKits: (kits) => setAdobeKits(kits),
      });
    })();

    return () => {
      active = false;
      if (unsub) unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  // Apply theme class immediately and debounce localStorage serialization (300ms)
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const persist = () => {
      try {
        const state: LocalPersistedState = {
          customFonts: customFonts.slice(0, 500),
          libraries,
          fontLists,
          smartLists,
          adobeKits,
          fontMeta,
          preview,
          theme,
          compareIds,
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // ignore storage quota
      }
    };

    const timer = window.setTimeout(persist, 300);
    const onPageHide = () => {
      window.clearTimeout(timer);
      persist();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [
    customFonts,
    libraries,
    fontLists,
    smartLists,
    adobeKits,
    fontMeta,
    preview,
    theme,
    compareIds,
  ]);

  // Merge all real font sources + apply per-user metadata & per-weight style overrides
  const fonts: FontFamily[] = useMemo(() => {
    const combined = [
      ...customFonts,
      ...adobeFonts,
      ...indieFonts,
      ...fontshareFonts,
      ...googleFonts,
    ];
    return combined.map((font) => {
      const override = fontMeta[font.id];
      const perStyle = styleOverrides[font.id];
      if (!override && !perStyle) return font;
      const baseActivated = override ? override.activated : font.activated;
      const styles = font.styles.map((s) => ({
        ...s,
        activated: perStyle && s.id in perStyle ? perStyle[s.id] : baseActivated,
      }));
      const anyStyleActive = styles.some((s) => s.activated);
      return {
        ...font,
        starred: override ? override.starred : font.starred,
        activated: perStyle ? anyStyleActive : baseActivated,
        tags: override && override.tags.length > 0 ? override.tags : font.tags,
        notes: override?.notes || font.notes,
        styles,
      };
    });
  }, [customFonts, adobeFonts, indieFonts, fontshareFonts, googleFonts, fontMeta, styleOverrides]);

  // Auto-select first available font for the inspector
  useEffect(() => {
    if (!selectedFontId && fonts.length > 0) {
      setSelectedFontId(fonts[0].id);
    }
  }, [fonts, selectedFontId]);

  const handleSignInGoogle = useCallback(async (requestDriveScope = false) => {
    try {
      const fb = await loadFirebaseAuth();
      const res = await fb.signInWithGoogle(requestDriveScope);
      if (res.redirected || !res.user) {
        showToast('Redirecting to Google sign-in…');
        return res;
      }
      setUser(res.user);
      setHasDriveToken(Boolean(res.accessToken));
      try {
        localStorage.setItem('fontainer_has_session', '1');
      } catch {
        // ignore storage errors
      }
      showToast(
        res.accessToken
          ? `Signed in as ${res.user.displayName || res.user.email} — Cloud sync & Google Drive ready`
          : `Signed in as ${res.user.displayName || res.user.email} — Cloud sync ready`,
      );
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      showToast(msg);
      throw err;
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    flushPendingCloudWrites();
    if (firestoreSyncModulePromise) {
      const fs = await firestoreSyncModulePromise;
      fs.clearFirestoreKnownCache(user?.uid);
    }
    const fb = await loadFirebaseAuth();
    await fb.signOutGoogle();
    try {
      localStorage.removeItem('fontainer_has_session');
    } catch {
      // ignore storage errors
    }
    setUser(null);
    setHasDriveToken(false);
    setCloudSynced(false);
    showToast('Signed out — local mode active');
  }, [flushPendingCloudWrites, showToast, user?.uid]);

  const invalidateDriveToken = useCallback(() => {
    clearGoogleDriveAccessToken();
    setHasDriveToken(false);
  }, []);

  const navigate = useCallback(
    (dest: SidebarDestination) => {
      setDestinationState(dest);
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, dest];
      });
      setHistoryIndex((i) => i + 1);
      setCheckedFontIds([]);
      if (viewMode === 'compare') setViewMode('list');
    },
    [historyIndex, viewMode],
  );

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const goBack = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setDestinationState(history[nextIdx]);
  }, [history, historyIndex]);

  const goForward = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setDestinationState(history[nextIdx]);
  }, [history, historyIndex]);

  const visibleFonts = useMemo(
    () => applyFontFilters(fonts, destination, filters, fontLists, smartLists),
    [fonts, destination, filters, fontLists, smartLists],
  );

  const selectedFont = useMemo(
    () => fonts.find((f) => f.id === selectedFontId) ?? visibleFonts[0] ?? null,
    [fonts, selectedFontId, visibleFonts],
  );

  const duplicateGroups = useMemo(() => findDuplicateFonts(fonts), [fonts]);

  const compareFonts = useMemo(
    () => compareIds.map((id) => fonts.find((f) => f.id === id)).filter((f): f is FontFamily => Boolean(f)),
    [compareIds, fonts],
  );

  const sidebarCounts = useMemo(() => {
    const libraryCounts: Record<string, number> = {};
    for (const lib of libraries) libraryCounts[lib.id] = 0;
    let activated = 0;
    let deactivated = 0;
    let starred = 0;
    let recent = 0;

    for (const f of fonts) {
      if (f.activated) activated += 1;
      else deactivated += 1;
      if (f.starred) starred += 1;
      if (isRecentFont(f)) recent += 1;
      libraryCounts[f.libraryId] = (libraryCounts[f.libraryId] ?? 0) + 1;
    }

    const listCounts: Record<string, number> = {};
    const fontIdSet = new Set(fonts.map((f) => f.id));
    for (const l of fontLists) {
      listCounts[l.id] = l.fontIds.filter((id) => fontIdSet.has(id)).length;
    }

    const smartCounts: Record<string, number> = {};
    for (const s of smartLists) {
      smartCounts[s.id] = fonts.filter((f) => matchesSmartList(f, s)).length;
    }

    return {
      all: fonts.length,
      activated,
      deactivated,
      starred,
      recent,
      libraryCounts,
      listCounts,
      smartCounts,
    };
  }, [fonts, libraries, fontLists, smartLists]);

  // Helper to update per-user font metadata & sync to Firestore if signed in
  const updateFontUserMeta = useCallback(
    (fontId: string, updater: (cur: CloudFontMeta, base?: FontFamily) => CloudFontMeta) => {
      const base = fonts.find((f) => f.id === fontId);
      setFontMeta((prev) => {
        const cur: CloudFontMeta = prev[fontId] ?? {
          fontId,
          starred: base?.starred ?? false,
          activated: base?.activated ?? false,
          tags: base?.tags ?? [],
          notes: base?.notes ?? '',
        };
        const next = updater(cur, base);
        if (user) {
          void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(user.uid, next));
        }
        return { ...prev, [fontId]: next };
      });
    },
    [fonts, user],
  );

  const toggleFontActivation = useCallback(
    (fontId: string) => {
      updateFontUserMeta(fontId, (cur) => {
        const nextActive = !cur.activated;
        showToast(nextActive ? 'Font activated' : 'Font deactivated');
        return { ...cur, activated: nextActive };
      });
    },
    [updateFontUserMeta, showToast],
  );

  const toggleStyleActivation = useCallback(
    (fontId: string, styleId: string) => {
      const target = fonts.find((f) => f.id === fontId);
      if (!target) return;
      const nextStyleMap: Record<string, boolean> = {};
      for (const s of target.styles) {
        nextStyleMap[s.id] = s.id === styleId ? !s.activated : s.activated;
      }
      setStyleOverrides((prev) => ({ ...prev, [fontId]: nextStyleMap }));
      const anyActive = Object.values(nextStyleMap).some(Boolean);
      const toggledStyle = target.styles.find((s) => s.id === styleId);
      showToast(
        `${nextStyleMap[styleId] ? 'Activated' : 'Deactivated'} ${target.name} ${toggledStyle?.name ?? ''}`.trim(),
      );
      if (anyActive !== target.activated) {
        updateFontUserMeta(fontId, (cur) => ({ ...cur, activated: anyActive }));
      } else if (isDesktop && target.id.startsWith('gf-') && anyActive) {
        // Re-sync selected Google Font weights to OS
        const activeStyles = target.styles
          .filter((s) => nextStyleMap[s.id])
          .map((s) => ({ weight: s.weight, italic: s.italic }));
        void deactivateOsFont(fontId)
          .then(() => activateGoogleFontInOs(fontId, target.name, activeStyles))
          .catch(() => {});
      }
    },
    [fonts, isDesktop, showToast, updateFontUserMeta],
  );

  const batchSetActivation = useCallback(
    (
      ids: string[],
      activated: boolean,
      options?: { skipDuplicates?: boolean; toastOverride?: string },
    ) => {
      if (ids.length === 0) return { appliedIds: [] as string[], skippedDuplicates: 0 };
      const uniqueIds = Array.from(new Set(ids));
      const fontMap = new Map(fonts.map((f) => [f.id, f]));
      const currentMeta = fontMetaRef.current;

      // When bulk activating with skipDuplicates, skip any family whose normalized name is already active
      const activeNames = new Set<string>();
      if (activated && options?.skipDuplicates) {
        for (const f of fonts) {
          if (f.activated) {
            activeNames.add(f.name.trim().toLowerCase().replace(/\s+/g, ' '));
          }
        }
      }

      const targetIds: string[] = [];
      let skippedDuplicates = 0;
      for (const fontId of uniqueIds) {
        const base = fontMap.get(fontId);
        if (activated && options?.skipDuplicates && base) {
          const norm = base.name.trim().toLowerCase().replace(/\s+/g, ' ');
          if (!base.activated && activeNames.has(norm)) {
            skippedDuplicates += 1;
            continue;
          }
          activeNames.add(norm);
        }
        targetIds.push(fontId);
      }

      const updatedBatch: CloudFontMeta[] = targetIds.map((fontId) => {
        const base = fontMap.get(fontId);
        const cur: CloudFontMeta = currentMeta[fontId] ?? {
          fontId,
          starred: base?.starred ?? false,
          activated: base?.activated ?? false,
          tags: base?.tags ?? [],
          notes: base?.notes ?? '',
        };
        return { ...cur, activated };
      });

      if (updatedBatch.length > 0) {
        setFontMeta((prev) => {
          const nextMap = { ...prev };
          for (const item of updatedBatch) {
            nextMap[item.fontId] = item;
          }
          return nextMap;
        });

        if (user) {
          void loadFirestoreSync().then((fs) => fs.saveFontMetaBatch(user.uid, updatedBatch));
        }
      }

      if (options?.toastOverride) {
        showToast(options.toastOverride);
      } else if (activated && skippedDuplicates > 0) {
        showToast(
          `Activated ${targetIds.length} ${targetIds.length === 1 ? 'family' : 'families'} (skipped ${skippedDuplicates} ${skippedDuplicates === 1 ? 'duplicate' : 'duplicates'})`,
        );
      } else {
        showToast(
          `${activated ? 'Activated' : 'Deactivated'} ${targetIds.length} font ${targetIds.length === 1 ? 'family' : 'families'}`,
        );
      }

      return { appliedIds: targetIds, skippedDuplicates };
    },
    [fonts, user, showToast],
  );

  const toggleStar = useCallback(
    (fontId: string) => {
      updateFontUserMeta(fontId, (cur) => ({ ...cur, starred: !cur.starred }));
    },
    [updateFontUserMeta],
  );

  const addTagToFont = useCallback(
    (fontId: string, rawTag: string) => {
      const tag = rawTag.trim().toLowerCase().replace(/^#/, '');
      if (!tag) return;
      updateFontUserMeta(fontId, (cur) => ({
        ...cur,
        tags: cur.tags.includes(tag) ? cur.tags : [...cur.tags, tag].slice(0, 20),
      }));
    },
    [updateFontUserMeta],
  );

  const removeTagFromFont = useCallback(
    (fontId: string, tag: string) => {
      updateFontUserMeta(fontId, (cur) => ({
        ...cur,
        tags: cur.tags.filter((t) => t !== tag),
      }));
    },
    [updateFontUserMeta],
  );

  const updateFontNotes = useCallback(
    (fontId: string, notes: string) => {
      const clamped = notes.slice(0, 2000);
      const base = fonts.find((f) => f.id === fontId);
      setFontMeta((prev) => {
        const cur: CloudFontMeta = prev[fontId] ?? {
          fontId,
          starred: base?.starred ?? false,
          activated: base?.activated ?? false,
          tags: base?.tags ?? [],
          notes: base?.notes ?? '',
        };
        const next: CloudFontMeta = { ...cur, notes: clamped };
        if (user) {
          pendingNotesRef.current.set(fontId, next);
          const existingTimer = notesTimersRef.current.get(fontId);
          if (existingTimer !== undefined) window.clearTimeout(existingTimer);
          const timer = window.setTimeout(() => {
            notesTimersRef.current.delete(fontId);
            const latest = pendingNotesRef.current.get(fontId);
            pendingNotesRef.current.delete(fontId);
            if (latest && userRef.current) {
              const uid = userRef.current.uid;
              void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(uid, latest));
            }
          }, 600);
          notesTimersRef.current.set(fontId, timer);
        }
        return { ...prev, [fontId]: next };
      });
    },
    [fonts, user],
  );

  const removeFontFamily = useCallback(
    (fontId: string) => {
      setCustomFonts((prev) => prev.filter((f) => f.id !== fontId));
      setAdobeFonts((prev) => prev.filter((f) => f.id !== fontId));
      setFontLists((prev) =>
        prev.map((l) => {
          const next = { ...l, fontIds: l.fontIds.filter((id) => id !== fontId) };
          if (user && next.fontIds.length !== l.fontIds.length) {
            void loadFirestoreSync().then((fs) => fs.saveFontListDoc(user.uid, next));
          }
          return next;
        }),
      );
      setCompareIds((prev) => prev.filter((id) => id !== fontId));
      setCheckedFontIds((prev) => prev.filter((id) => id !== fontId));
      void deleteStoredFontBuffer(fontId);
      if (isDesktop) {
        void deactivateOsFont(fontId)
          .then(() => {
            osActiveIdsRef.current.delete(fontId);
            setOsActiveCount(osActiveIdsRef.current.size);
          })
          .catch(() => {});
      }
      const existingMeta = fontMetaRef.current[fontId];
      if (existingMeta?.activated) {
        const deactivatedMeta: CloudFontMeta = { ...existingMeta, activated: false };
        setFontMeta((prev) => ({ ...prev, [fontId]: deactivatedMeta }));
        if (user) void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(user.uid, deactivatedMeta));
      }
      showToast('Removed font family');
    },
    [isDesktop, showToast, user],
  );

  const removeFontFamilies = useCallback(
    (fontIds: string[], toastLabel?: string) => {
      if (fontIds.length === 0) return;
      const idSet = new Set(fontIds);
      setCustomFonts((prev) => prev.filter((f) => !idSet.has(f.id)));
      setAdobeFonts((prev) => prev.filter((f) => !idSet.has(f.id)));
      setFontLists((prev) =>
        prev.map((l) => {
          const next = { ...l, fontIds: l.fontIds.filter((id) => !idSet.has(id)) };
          if (user && next.fontIds.length !== l.fontIds.length) {
            void loadFirestoreSync().then((fs) => fs.saveFontListDoc(user.uid, next));
          }
          return next;
        }),
      );
      setCompareIds((prev) => prev.filter((id) => !idSet.has(id)));
      setCheckedFontIds((prev) => prev.filter((id) => !idSet.has(id)));

      const metaUpdates: Record<string, CloudFontMeta> = {};
      for (const fontId of idSet) {
        void deleteStoredFontBuffer(fontId);
        if (isDesktop) {
          void deactivateOsFont(fontId)
            .then(() => {
              osActiveIdsRef.current.delete(fontId);
              setOsActiveCount(osActiveIdsRef.current.size);
            })
            .catch(() => {});
        }
        const existingMeta = fontMetaRef.current[fontId];
        if (existingMeta?.activated) {
          const deactivatedMeta: CloudFontMeta = { ...existingMeta, activated: false };
          metaUpdates[fontId] = deactivatedMeta;
          if (user) {
            void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(user.uid, deactivatedMeta));
          }
        }
      }
      if (Object.keys(metaUpdates).length > 0) {
        setFontMeta((prev) => ({ ...prev, ...metaUpdates }));
      }
      showToast(toastLabel ?? `Removed ${idSet.size} duplicate ${idSet.size === 1 ? 'font' : 'fonts'}`);
    },
    [isDesktop, showToast, user],
  );

  // Font Lists
  const createFontList = useCallback(
    (name: string, color: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newList: FontList = {
        id: `list-${Date.now()}`,
        name: trimmed,
        color,
        fontIds: [],
        createdAt: new Date().toISOString(),
      };
      setFontLists((prev) => [...prev, newList]);
      if (user) void loadFirestoreSync().then((fs) => fs.saveFontListDoc(user.uid, newList));
      navigate({ type: 'list', id: newList.id });
      showToast(`Created Font List "${trimmed}"`);
    },
    [navigate, showToast, user],
  );

  const deleteFontList = useCallback(
    (listId: string) => {
      setFontLists((prev) => prev.filter((l) => l.id !== listId));
      if (user) void loadFirestoreSync().then((fs) => fs.deleteFontListDoc(user.uid, listId));
      if (destination.type === 'list' && destination.id === listId) {
        navigate({ type: 'all' });
      }
      showToast('Deleted Font List');
    },
    [destination, navigate, showToast, user],
  );

  const addFontsToList = useCallback(
    (listId: string, ids: string[]) => {
      setFontLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const merged = Array.from(new Set([...l.fontIds, ...ids]));
          const next = { ...l, fontIds: merged };
          if (user) void loadFirestoreSync().then((fs) => fs.saveFontListDoc(user.uid, next));
          return next;
        }),
      );
      const target = fontLists.find((l) => l.id === listId);
      showToast(`Added ${ids.length} ${ids.length === 1 ? 'font' : 'fonts'} to "${target?.name ?? 'list'}"`);
    },
    [fontLists, showToast, user],
  );

  const activateAllInList = useCallback(
    (listId: string, active: boolean) => {
      const list = fontLists.find((l) => l.id === listId);
      if (!list) return;
      batchSetActivation(list.fontIds, active, { skipDuplicates: active });
    },
    [fontLists, batchSetActivation],
  );

  const activateAllInLibrary = useCallback(
    async (libraryId: string, active: boolean, topLimit?: number) => {
      let libFonts = fonts.filter((f) => f.libraryId === libraryId);
      if (libFonts.length === 0) {
        showToast('No fonts in this library yet');
        return;
      }

      if (active && topLimit && topLimit > 0) {
        libFonts = [...libFonts]
          .sort((a, b) => (a.popularityRank ?? 99999) - (b.popularityRank ?? 99999))
          .slice(0, topLimit);
      }

      const handlesBatchInDesktop =
        isDesktop &&
        (!active ||
          libraryId === 'lib-google' ||
          libraryId === 'lib-fontshare' ||
          libraryId === 'lib-gdrive');
      if (handlesBatchInDesktop) {
        batchOpInProgressRef.current = true;
      }

      try {
        const ids = libFonts.map((f) => f.id);
        const { appliedIds } = batchSetActivation(ids, active, { skipDuplicates: active });
        const appliedSet = new Set(appliedIds);
        const targetFonts = active ? libFonts.filter((f) => appliedSet.has(f.id)) : libFonts;

        if (isDesktop && !active) {
          const osIdsToRemove: string[] = [];
          for (const f of libFonts) {
            osIdsToRemove.push(f.id);
            if (f.driveFiles) {
              for (const df of f.driveFiles) osIdsToRemove.push(df.fontId);
            }
          }
          try {
            await batchDeactivateOsFonts(Array.from(new Set(osIdsToRemove)));
            for (const id of osIdsToRemove) osActiveIdsRef.current.delete(id);
            setOsActiveCount(osActiveIdsRef.current.size);
          } catch {
            // reconcile loop will retry cleanly
          }
        } else if (isDesktop && active && libraryId === 'lib-google') {
          const batchItems = targetFonts.map((f) => ({
            fontId: f.id,
            familyName: f.name,
            styles: f.styles.map((s) => ({ weight: s.weight, italic: s.italic })),
          }));
          if (batchItems.length > 0) {
            setBulkProgress({
              label: `Activating ${batchItems.length.toLocaleString()} Google Fonts (parallel)`,
              completed: 0,
              total: batchItems.length,
            });
            try {
              const summary = await batchActivateGoogleFonts(batchItems);
              if (summary) {
                osActiveIdsRef.current = new Set(summary.activeFontIds);
                setOsActiveCount(summary.activeFontIds.length);
                showToast(
                  `Activated ${summary.activated + summary.skipped} Google Fonts in OS with zero lag`,
                );
              }
            } finally {
              setBulkProgress(null);
            }
          }
        } else if (isDesktop && active && libraryId === 'lib-fontshare') {
          const batchItems: FontshareBatchFontItem[] = targetFonts.map((f) => ({
            fontId: f.id,
            slug: f.fontshareSlug || f.id.slice(3),
            familyName: f.name,
          }));
          if (batchItems.length > 0) {
            setBulkProgress({
              label: `Activating ${batchItems.length.toLocaleString()} Fontshare families`,
              completed: 0,
              total: batchItems.length,
            });
            try {
              const summary = await batchActivateFontshareFonts(batchItems);
              if (summary) {
                osActiveIdsRef.current = new Set(summary.activeFontIds);
                setOsActiveCount(summary.activeFontIds.length);
                showToast(
                  `Activated ${summary.activated + summary.skipped} Fontshare families in OS with zero lag`,
                );
              }
            } finally {
              setBulkProgress(null);
            }
          }
        } else if (isDesktop && active && libraryId === 'lib-gdrive') {
          const token = getGoogleDriveAccessToken() ?? '';
          const batchItems: DriveBatchFontItem[] = [];
          for (const f of targetFonts) {
            if (f.driveFiles && f.driveFiles.length > 0) {
              for (const df of f.driveFiles) {
                batchItems.push({
                  fontId: df.fontId,
                  fileId: df.fileId,
                  displayName: f.name,
                  fileName: df.fileName,
                });
              }
            } else if (f.driveFileId && f.driveFileName) {
              batchItems.push({
                fontId: f.id,
                fileId: f.driveFileId,
                displayName: f.name,
                fileName: f.driveFileName,
              });
            }
          }
          if (batchItems.length > 0) {
            setBulkProgress({
              label: 'Activating Google Drive fonts',
              completed: 0,
              total: batchItems.length,
            });
            try {
              const summary = await batchActivateDriveFonts(token, batchItems);
              if (summary) {
                osActiveIdsRef.current = new Set(summary.activeFontIds);
                setOsActiveCount(summary.activeFontIds.length);
                if (summary.authExpired) {
                  invalidateDriveToken();
                  showToast('Reconnect Google Drive to download remaining uncached fonts');
                } else {
                  showToast(
                    `Activated ${summary.activated + summary.skipped} Google Drive font files with zero lag`,
                  );
                }
              }
            } finally {
              setBulkProgress(null);
            }
          }
        }
      } finally {
        if (handlesBatchInDesktop) {
          batchOpInProgressRef.current = false;
          setOsSyncNonce((n) => n + 1);
        }
      }
    },
    [fonts, batchSetActivation, isDesktop, invalidateDriveToken, showToast],
  );

  // Smart Lists
  const createSmartList = useCallback(
    (smart: Omit<SmartList, 'id'>) => {
      const created: SmartList = { ...smart, id: `smart-${Date.now()}` };
      setSmartLists((prev) => [...prev, created]);
      if (user) void loadFirestoreSync().then((fs) => fs.saveSmartListDoc(user.uid, created));
      navigate({ type: 'smart', id: created.id });
      showToast(`Created Smart List "${created.name}"`);
    },
    [navigate, showToast, user],
  );

  const deleteSmartList = useCallback(
    (smartId: string) => {
      setSmartLists((prev) => prev.filter((s) => s.id !== smartId));
      if (user) void loadFirestoreSync().then((fs) => fs.deleteSmartListDoc(user.uid, smartId));
      if (destination.type === 'smart' && destination.id === smartId) {
        navigate({ type: 'all' });
      }
      showToast('Deleted Smart List');
    },
    [destination, navigate, showToast, user],
  );

  // Real Library Connections
  const ensureLibraryExists = useCallback(
    (lib: FontLibrary) => {
      setLibraries((prev) => {
        const exists = prev.some((l) => l.id === lib.id);
        const next = exists
          ? prev.map((l) => (l.id === lib.id ? { ...l, ...lib } : l))
          : [...prev, lib];
        return next;
      });
      const builtInIds = new Set([
        'lib-google',
        'lib-fontshare',
        'lib-collletttivo',
        'lib-openfoundry',
        'lib-uncut',
        'lib-local',
      ]);
      if (user && !builtInIds.has(lib.id)) {
        void loadFirestoreSync().then((fs) => fs.saveLibraryDoc(user.uid, lib));
      }
    },
    [user],
  );

  const addLibrary = useCallback(
    (name: string, provider: LibraryProvider, path: string) => {
      const lib: FontLibrary = {
        id: `lib-${provider}-${Date.now()}`,
        name: name.trim() || 'Connected Library',
        provider,
        path: path.trim() || 'Connected',
        syncedAt: new Date().toISOString(),
        autoSync: true,
      };
      ensureLibraryExists(lib);
      navigate({ type: 'library', id: lib.id });
      showToast(`Connected library "${lib.name}"`);
      return lib;
    },
    [ensureLibraryExists, navigate, showToast],
  );

  // REAL Adobe Fonts Web Project Connection
  const connectAdobeKit = useCallback(
    async (rawKitId: string, customName?: string) => {
      const cleanPreview = rawKitId.trim();
      const tempLibId = `lib-adobe-${cleanPreview.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`;
      const res = await fetchAdobeFontsKit(rawKitId, tempLibId);
      const libId = `lib-adobe-${res.kitId}`;
      const fixedFonts = res.fonts.map((f) => ({ ...f, libraryId: libId }));

      const lib: FontLibrary = {
        id: libId,
        name: customName?.trim() || `Adobe Fonts (${res.kitId})`,
        provider: 'adobe',
        path: res.cssUrl,
        remoteId: res.kitId,
        syncedAt: new Date().toISOString(),
        autoSync: true,
      };
      ensureLibraryExists(lib);

      const kitRec: AdobeKitRecord = {
        kitId: res.kitId,
        name: lib.name,
        familyCount: fixedFonts.length,
      };
      hydratedKitsRef.current.add(res.kitId);
      setAdobeKits((prev) => [...prev.filter((k) => k.kitId !== res.kitId), kitRec]);
      setAdobeFonts((prev) => [...fixedFonts, ...prev.filter((f) => f.adobeKitId !== res.kitId)]);
      if (user) void loadFirestoreSync().then((fs) => fs.saveAdobeKitDoc(user.uid, kitRec));

      navigate({ type: 'library', id: libId });
      showToast(`Connected Adobe Fonts project "${res.kitId}" (${fixedFonts.length} families)`);
      return fixedFonts.length;
    },
    [ensureLibraryExists, navigate, showToast, user],
  );

  const removeAdobeKit = useCallback(
    (kitId: string) => {
      const libId = `lib-adobe-${kitId}`;
      hydratedKitsRef.current.delete(kitId);
      setAdobeKits((prev) => prev.filter((k) => k.kitId !== kitId));
      setAdobeFonts((prev) => prev.filter((f) => f.adobeKitId !== kitId));
      setLibraries((prev) => prev.filter((l) => l.id !== libId));
      if (user) {
        void loadFirestoreSync().then((fs) => {
          void fs.deleteAdobeKitDoc(user.uid, kitId);
          void fs.deleteLibraryDoc(user.uid, libId);
        });
      }
      if (destination.type === 'library' && destination.id === libId) {
        navigate({ type: 'all' });
      }
      showToast(`Disconnected Adobe Fonts project "${kitId}"`);
    },
    [destination, navigate, showToast, user],
  );

  // REAL Google Drive Import — Zero-Lag Rust Batch Engine on Desktop + Family Grouping on all platforms
  const importGoogleDriveFiles = useCallback(
    async (files: RemoteFontFile[]) => {
      const token = getGoogleDriveAccessToken();
      if (!token) throw new DriveAuthExpiredError('Sign in with Google to access Google Drive.');
      if (files.length === 0) return 0;

      const libId = 'lib-gdrive';
      ensureLibraryExists({
        id: libId,
        name: 'Google Drive',
        provider: 'gdrive',
        path: 'drive.google.com',
        syncedAt: new Date().toISOString(),
        autoSync: true,
      });

      // Desktop Zero-Lag Path: group all files into families in <5ms, then let Rust download &
      // activate all .ttf/.otf files in parallel off the UI thread with 1 single OS refresh!
      if (isDesktop) {
        const groupedFamilies = groupDriveFilesIntoFamilies(files, libId, true);
        const groupedIdSet = new Set(groupedFamilies.map((f) => f.id));
        setCustomFonts((prev) => [
          ...groupedFamilies,
          ...prev.filter((f) => !groupedIdSet.has(f.id) && f.libraryId !== libId),
        ]);

        const currentMeta = fontMetaRef.current;
        const metaBatch: CloudFontMeta[] = groupedFamilies.map((family) => {
          const existing = currentMeta[family.id];
          return {
            fontId: family.id,
            starred: existing?.starred ?? false,
            activated: true,
            tags: existing?.tags?.length ? existing.tags : family.tags,
            notes: existing?.notes || family.notes,
          };
        });
        setFontMeta((prev) => {
          const next = { ...prev };
          for (const item of metaBatch) next[item.fontId] = item;
          return next;
        });
        if (user) {
          void loadFirestoreSync().then((fs) => fs.saveFontMetaBatch(user.uid, metaBatch));
        }

        if (groupedFamilies.length > 0) {
          setSelectedFontId(groupedFamilies[0].id);
          navigate({ type: 'library', id: libId });
        }

        const batchItems: DriveBatchFontItem[] = [];
        for (const fam of groupedFamilies) {
          for (const df of fam.driveFiles ?? []) {
            batchItems.push({
              fontId: df.fontId,
              fileId: df.fileId,
              displayName: fam.name,
              fileName: df.fileName,
            });
          }
        }

        setBulkProgress({
          label: `Activating ${groupedFamilies.length} Google Drive families`,
          completed: 0,
          total: batchItems.length,
        });
        try {
          const summary = await batchActivateDriveFonts(token, batchItems);
          if (summary) {
            osActiveIdsRef.current = new Set(summary.activeFontIds);
            setOsActiveCount(summary.activeFontIds.length);
            if (summary.authExpired) {
              invalidateDriveToken();
              throw new DriveAuthExpiredError();
            }
            showToast(
              `Activated ${groupedFamilies.length} Google Drive families (${summary.activated + summary.skipped} font files) in OS Fonts`,
            );
          }
        } finally {
          setBulkProgress(null);
        }

        return groupedFamilies.length;
      }

      // Web Browser Path: bounded concurrency + family grouping without exhausting browser memory
      const previewBatch = files.slice(0, 60);
      const imported: FontFamily[] = [];
      const CONCURRENCY = 4;
      let cursor = 0;
      let authError: DriveAuthExpiredError | null = null;

      async function worker() {
        while (cursor < previewBatch.length && !authError) {
          const idx = cursor++;
          const file = previewBatch[idx];
          try {
            const family = await downloadGoogleDriveFont(token!, file, libId);
            imported.push(family);
          } catch (err) {
            if (err instanceof DriveAuthExpiredError) {
              authError = err;
              return;
            }
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, previewBatch.length) }, () => worker()),
      );

      if (authError) {
        invalidateDriveToken();
        throw authError;
      }

      // Also include any remaining files beyond 60 as lightweight grouped families so Cloud Sync still tracks them
      const remainingFamilies =
        files.length > 60 ? groupDriveFilesIntoFamilies(files.slice(60), libId, true) : [];
      const allImported = [...imported, ...remainingFamilies];

      if (allImported.length > 0) {
        const importedIdSet = new Set(allImported.map((f) => f.id));
        setCustomFonts((prev) => [
          ...allImported,
          ...prev.filter((f) => !importedIdSet.has(f.id)),
        ]);
        const currentMeta = fontMetaRef.current;
        const metaBatch: CloudFontMeta[] = allImported.map((family) => {
          const existing = currentMeta[family.id];
          return {
            fontId: family.id,
            starred: existing?.starred ?? false,
            activated: true,
            tags: existing?.tags?.length ? existing.tags : family.tags,
            notes: existing?.notes || family.notes,
          };
        });
        setFontMeta((prev) => {
          const next = { ...prev };
          for (const item of metaBatch) next[item.fontId] = item;
          return next;
        });
        if (user) {
          void loadFirestoreSync().then((fs) => fs.saveFontMetaBatch(user.uid, metaBatch));
        }
        setSelectedFontId(allImported[0].id);
        navigate({ type: 'library', id: libId });
        showToast(
          `Loaded ${allImported.length} font ${allImported.length === 1 ? 'family' : 'families'} from Google Drive`,
        );
      }
      return allImported.length;
    },
    [ensureLibraryExists, invalidateDriveToken, isDesktop, navigate, showToast, user],
  );

  // 1-Click Activate Entire Google Drive Font Library (Full pagination, zero-lag)
  const activateAllGoogleDriveFonts = useCallback(async () => {
    let token = getGoogleDriveAccessToken();
    if (!token) {
      const res = await handleSignInGoogle(true);
      if (res?.redirected) return 0;
      token = getGoogleDriveAccessToken();
    }
    if (!token) {
      throw new DriveAuthExpiredError('Grant Google Drive access to activate your Drive fonts.');
    }
    setBulkProgress({
      label: 'Scanning entire Google Drive for fonts…',
      completed: 0,
      total: 0,
    });
    try {
      const allFiles = await listGoogleDriveFonts(token);
      if (allFiles.length === 0) {
        showToast('No .ttf, .otf, .woff, or .woff2 font files found in Google Drive');
        return 0;
      }
      return await importGoogleDriveFiles(allFiles);
    } finally {
      setBulkProgress(null);
    }
  }, [handleSignInGoogle, importGoogleDriveFiles, showToast]);

  // Zero-Copy Local Google Drive Desktop Folder Activation (RightFont-style instant in-place)
  const activateLocalDriveZeroCopy = useCallback(
    async (folderPath: string, label = 'Google Drive (Local)') => {
      if (!isDesktop) return 0;
      setBulkProgress({
        label: `Activating ${label} in-place (zero-copy)…`,
        completed: 0,
        total: 0,
      });
      try {
        const res = await activateLocalDriveFolderZeroCopy(folderPath);
        if (!res || res.fonts.length === 0) {
          showToast(`No .ttf or .otf fonts found inside ${label}`);
          return 0;
        }
        const libId = `lib-gdrive-local-${folderPath.replace(/[^a-zA-Z0-9]/g, '').slice(-12)}`;
        ensureLibraryExists({
          id: libId,
          name: label,
          provider: 'gdrive',
          path: folderPath,
          syncedAt: new Date().toISOString(),
          autoSync: true,
        });
        const now = new Date().toISOString();
        const families: FontFamily[] = res.fonts.map((nf) => {
          const slug = `localzc-${nf.family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
          const format = nf.format === 'OTF' ? 'OTF' : 'TTF';
          return {
            id: slug,
            name: nf.family,
            cssFamily: `'${nf.family}', sans-serif`,
            foundry: label,
            designer: 'Zero-Copy Local Drive',
            classification: 'Sans Serif',
            format,
            width: 'Normal',
            isVariable: false,
            license: 'User Google Drive Font',
            version: 'Local Sync',
            languages: ['Latin'],
            openTypeFeatures: ['liga', 'kern'],
            libraryId: libId,
            addedAt: now,
            starred: false,
            activated: true,
            tags: ['google-drive', 'zero-copy'],
            notes: `Zero-copy activated from ${nf.sourcePath}`,
            sourcePath: nf.sourcePath,
            styles: nf.styles.map((s, idx) => ({
              id: `${slug}-${idx}`,
              name: s.name || 'Regular',
              weight: s.weight || 400,
              italic: Boolean(s.italic),
              postScriptName: s.postScriptName,
              activated: true,
              fileSizeKb: s.fileSizeKb,
            })),
          };
        });
        setCustomFonts((prev) => [
          ...families,
          ...prev.filter((f) => f.libraryId !== libId),
        ]);
        const status = await getOsFontStatus();
        if (status) {
          osActiveIdsRef.current = new Set(status.activeFontIds);
          setOsActiveCount(status.activeFontIds.length);
        }
        setSelectedFontId(families[0].id);
        navigate({ type: 'library', id: libId });
        showToast(
          `Instantly activated ${families.length} families (${res.activatedCount} files) in-place with zero copy`,
        );
        return families.length;
      } finally {
        setBulkProgress(null);
      }
    },
    [ensureLibraryExists, isDesktop, navigate, showToast],
  );

  // REAL Local Mac / OS System Fonts Scan (queryLocalFonts — lazy-loads fontParser)
  const scanSystemFonts = useCallback(async () => {
    const libId = 'lib-system-os';
    const { scanSystemLocalFonts } = await import('../utils/fontParser');
    const detected = await scanSystemLocalFonts(libId);
    ensureLibraryExists({
      id: libId,
      name: 'System Fonts',
      provider: 'local',
      path: 'OS Installed Fonts',
      syncedAt: new Date().toISOString(),
      autoSync: false,
    });
    setCustomFonts((prev) => [...detected, ...prev.filter((f) => f.libraryId !== libId)]);
    if (detected.length > 0) setSelectedFontId(detected[0].id);
    navigate({ type: 'library', id: libId });
    showToast(`Loaded ${detected.length} installed system font families`);
    return detected.length;
  }, [ensureLibraryExists, navigate, showToast]);

  // REAL Folder Scan (iCloud Drive, Box Drive, ~/Library/Fonts — lazy-loads fontParser + opentype.js)
  const connectLocalFolder = useCallback(
    async (provider: LibraryProvider, label: string) => {
      const libId = `lib-${provider}-${Date.now()}`;
      const { scanLocalDirectoryFonts } = await import('../utils/fontParser');
      const { folderName, fonts: scanned } = await scanLocalDirectoryFonts(libId, label);
      ensureLibraryExists({
        id: libId,
        name: `${label} — ${folderName}`,
        provider,
        path: folderName,
        syncedAt: new Date().toISOString(),
        autoSync: false,
      });
      if (scanned.length > 0) {
        setCustomFonts((prev) => [...scanned, ...prev]);
        setSelectedFontId(scanned[0].id);
        navigate({ type: 'library', id: libId });
        showToast(`Loaded ${scanned.length} font ${scanned.length === 1 ? 'file' : 'files'} from ${folderName}`);
      } else {
        showToast(`No .ttf, .otf, .woff, or .woff2 files found in "${folderName}"`);
      }
      return scanned.length;
    },
    [ensureLibraryExists, navigate, showToast],
  );

  const syncLibrary = useCallback(
    (libraryId: string) => {
      if (libraryId === 'lib-google') {
        void refreshGoogleFonts(false);
        return;
      }
      if (libraryId === 'lib-fontshare') {
        void refreshFontshareFonts(false);
        return;
      }
      if (
        libraryId === 'lib-collletttivo' ||
        libraryId === 'lib-openfoundry' ||
        libraryId === 'lib-uncut'
      ) {
        void refreshIndieFoundries(false);
        return;
      }
      const lib = libraries.find((l) => l.id === libraryId);
      if (lib?.provider === 'adobe' && lib.remoteId) {
        void connectAdobeKit(lib.remoteId, lib.name).catch((err) => {
          showToast(err instanceof Error ? err.message : 'Adobe kit refresh failed');
        });
        return;
      }
      setLibraries((prev) =>
        prev.map((l) => (l.id === libraryId ? { ...l, syncedAt: new Date().toISOString() } : l)),
      );
      showToast(`Refreshed "${lib?.name ?? 'Library'}"`);
    },
    [
      libraries,
      refreshGoogleFonts,
      refreshFontshareFonts,
      refreshIndieFoundries,
      connectAdobeKit,
      showToast,
    ],
  );

  // Import ANY open-source GitHub font repository (UNCUT, Collletttivo, Open Foundry, etc.)
  const handleImportGitHubRepo = useCallback(
    async (rawRepo: string) => {
      const normalizedQuery = rawRepo
        .trim()
        .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
        .replace(/\.git$/i, '')
        .replace(/\/+$/, '')
        .toLowerCase();
      const existingIndie = indieFontsRef.current.find((f) =>
        f.notes.toLowerCase().includes(`github.com/${normalizedQuery}`),
      );
      if (existingIndie) {
        const curMeta = fontMetaRef.current[existingIndie.id];
        const nextMeta: CloudFontMeta = {
          fontId: existingIndie.id,
          starred: curMeta?.starred ?? false,
          activated: true,
          tags: curMeta?.tags?.length ? curMeta.tags : existingIndie.tags,
          notes: curMeta?.notes || existingIndie.notes,
        };
        setFontMeta((prev) => ({ ...prev, [existingIndie.id]: nextMeta }));
        if (user) void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(user.uid, nextMeta));
        setSelectedFontId(existingIndie.id);
        navigate({ type: 'library', id: existingIndie.libraryId });
        showToast(`"${existingIndie.name}" is already in ${existingIndie.foundry} — activated it for you`);
        return;
      }

      const targetLibId = normalizedQuery.startsWith('collletttivo/')
        ? 'lib-collletttivo'
        : 'lib-local';
      const family = await importGitHubFontRepo(rawRepo, targetLibId);
      setCustomFonts((prev) => [family, ...prev.filter((f) => f.id !== family.id)]);
      const existing = fontMetaRef.current[family.id];
      const nextMeta: CloudFontMeta = {
        fontId: family.id,
        starred: existing?.starred ?? false,
        activated: true,
        tags: existing?.tags?.length ? existing.tags : family.tags,
        notes: existing?.notes || family.notes,
      };
      setFontMeta((prev) => ({ ...prev, [family.id]: nextMeta }));
      if (user) {
        void loadFirestoreSync().then((fs) => fs.saveFontMetaDoc(user.uid, nextMeta));
      }
      setSelectedFontId(family.id);
      navigate({ type: 'library', id: targetLibId });
      showToast(`Imported "${family.name}" from GitHub`);
    },
    [navigate, showToast, user],
  );

  const importLocalFonts = useCallback(
    async (files: FileList | File[], targetLibraryId = 'lib-local') => {
      const fileArray = Array.from(files).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f.name));
      if (fileArray.length === 0) {
        showToast('Select .ttf, .otf, .woff, or .woff2 font files');
        return 0;
      }
      const { importLocalFontFile } = await import('../utils/fontParser');
      const imported: FontFamily[] = [];
      for (const file of fileArray) {
        try {
          const family = await importLocalFontFile(file, targetLibraryId);
          imported.push(family);
        } catch {
          showToast(`Could not load ${file.name}`);
        }
      }
      if (imported.length > 0) {
        setCustomFonts((prev) => [...imported, ...prev]);
        setSelectedFontId(imported[0].id);
        showToast(`Imported ${imported.length} real font ${imported.length === 1 ? 'file' : 'files'}`);
      }
      return imported.length;
    },
    [showToast],
  );

  const toggleCompare = useCallback(
    (fontId: string) => {
      setCompareIds((prev) => {
        const next = prev.includes(fontId)
          ? prev.filter((id) => id !== fontId)
          : prev.length >= 6
            ? prev
            : [...prev, fontId];
        if (prev.length >= 6 && !prev.includes(fontId)) {
          showToast('Compare supports up to 6 fonts at once');
          return prev;
        }
        if (user) {
          void loadFirestoreSync().then((fs) => fs.saveUserWorkspacePatch(user.uid, { compareIds: next }));
        }
        return next;
      });
    },
    [showToast, user],
  );

  const compareFontPair = useCallback(
    (primaryFontId: string, secondaryFontId: string) => {
      const pair = Array.from(new Set([primaryFontId, secondaryFontId]));
      setCompareIds((prev) => {
        const merged = Array.from(new Set([...pair, ...prev])).slice(0, 6);
        if (user) {
          void loadFirestoreSync().then((fs) =>
            fs.saveUserWorkspacePatch(user.uid, { compareIds: merged }),
          );
        }
        return merged;
      });
      setViewMode('compare');
      showToast('Opened pairing in Compare View');
    },
    [showToast, user],
  );

  const toggleCheckedFont = useCallback((fontId: string) => {
    setCheckedFontIds((prev) =>
      prev.includes(fontId) ? prev.filter((id) => id !== fontId) : [...prev, fontId],
    );
  }, []);

  const clearCheckedFonts = useCallback(() => setCheckedFontIds([]), []);

  const updatePreview = useCallback(
    (patch: Partial<PreviewSettings>) => {
      setPreview((prev) => {
        const syncedAxes =
          patch.fontWeight !== undefined && patch.variableAxes === undefined
            ? {
                wght: patch.fontWeight,
                wdth: prev.variableAxes?.wdth ?? 100,
                slnt: prev.variableAxes?.slnt ?? 0,
                opsz: prev.variableAxes?.opsz ?? 14,
              }
            : prev.variableAxes;
        const next = { ...prev, ...patch, variableAxes: syncedAxes };
        if (user && (patch.text !== undefined || patch.fontSize !== undefined)) {
          if (patch.text !== undefined) pendingWorkspacePatchRef.current.previewText = patch.text;
          if (patch.fontSize !== undefined) pendingWorkspacePatchRef.current.previewFontSize = patch.fontSize;
          if (workspacePatchTimerRef.current !== null) {
            window.clearTimeout(workspacePatchTimerRef.current);
          }
          workspacePatchTimerRef.current = window.setTimeout(() => {
            workspacePatchTimerRef.current = null;
            const pending = pendingWorkspacePatchRef.current;
            pendingWorkspacePatchRef.current = {};
            if (
              userRef.current &&
              (pending.previewText !== undefined || pending.previewFontSize !== undefined)
            ) {
              const uid = userRef.current.uid;
              void loadFirestoreSync().then((fs) => fs.saveUserWorkspacePatch(uid, pending));
            }
          }, 600);
        }
        return next;
      });
    },
    [user],
  );

  const updateOpenType = useCallback((patch: Partial<PreviewSettings['openType']>) => {
    setPreview((prev) => ({ ...prev, openType: { ...prev.openType, ...patch } }));
  }, []);

  const updateVariableAxes = useCallback(
    (patch: Partial<NonNullable<PreviewSettings['variableAxes']>>) => {
      setPreview((prev) => ({
        ...prev,
        variableAxes: {
          wght: prev.variableAxes?.wght ?? 400,
          wdth: prev.variableAxes?.wdth ?? 100,
          slnt: prev.variableAxes?.slnt ?? 0,
          opsz: prev.variableAxes?.opsz ?? 14,
          ...patch,
        },
      }));
    },
    [],
  );

  const updateFilters = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTER_STATE);
  }, []);

  const handleSetTheme = useCallback(
    (nextTheme: ThemeMode) => {
      setTheme(nextTheme);
      if (user) {
        void loadFirestoreSync().then((fs) => fs.saveUserWorkspacePatch(user.uid, { theme: nextTheme }));
      }
    },
    [user],
  );

  const resetAllData = useCallback(() => {
    setCustomFonts([]);
    setAdobeFonts([]);
    setAdobeKits([]);
    setLibraries(INITIAL_LIBRARIES);
    setFontLists([]);
    setSmartLists(INITIAL_SMART_LISTS);
    setFontMeta({});
    setPreview(DEFAULT_PREVIEW_SETTINGS);
    setCompareIds([]);
    setFilters(DEFAULT_FILTER_STATE);
    setDestinationState({ type: 'all' });
    window.localStorage.removeItem(STORAGE_KEY);
    void clearCatalogCache();
    showToast('Cleared local workspace cache');
  }, [showToast]);

  const handleOpenOsFontsFolder = useCallback(async () => {
    if (!isDesktop) return;
    try {
      await openOsFontsFolder();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open OS Fonts folder');
    }
  }, [isDesktop, showToast]);

  const triggerOsFontResync = useCallback(() => {
    osSkippedIdsRef.current.clear();
    setOsSyncNonce((n) => n + 1);
  }, []);

  const toggleSessionOnlyMode = useCallback(async () => {
    if (!isDesktop) return;
    const next = !sessionOnlyMode;
    try {
      const confirmed = await setSessionOnlyMode(next);
      setSessionOnlyModeState(confirmed);
      showToast(
        confirmed
          ? 'Session-Only Mode ON — newly activated fonts auto-deactivate when you quit'
          : 'Session-Only Mode OFF — activated fonts stay installed across restarts',
      );
    } catch {
      showToast('Unable to toggle Session-Only Mode');
    }
  }, [isDesktop, sessionOnlyMode, showToast]);

  const addWatchedFolder = useCallback(
    async (folderPath: string) => {
      if (!isDesktop) return 0;
      const res = await watchLocalFolder(folderPath);
      const updated = await listWatchedFolders();
      setWatchedFolders(updated);
      if (res) {
        const status = await getOsFontStatus();
        if (status) {
          osActiveIdsRef.current = new Set(status.activeFontIds);
          setOsActiveCount(status.activeFontIds.length);
        }
        showToast(`Watching folder — ${res.activatedCount} fonts auto-activated in-place`);
        return res.fonts.length;
      }
      return 0;
    },
    [isDesktop, showToast],
  );

  const removeWatchedFolder = useCallback(
    async (folderPath: string) => {
      if (!isDesktop) return;
      const updated = await unwatchLocalFolder(folderPath);
      setWatchedFolders(updated);
      showToast('Stopped watching folder');
    },
    [isDesktop, showToast],
  );

  const refreshFontCacheStats = useCallback(async () => {
    if (!isDesktop) return null;
    try {
      const stats = await getFontCacheStats();
      if (stats) setFontCacheStats(stats);
      return stats;
    } catch {
      return null;
    }
  }, [isDesktop]);

  const pruneInactiveCache = useCallback(async () => {
    if (!isDesktop || cacheBusy) return null;
    setCacheBusy(true);
    try {
      const res = await pruneInactiveFontCache();
      if (res) {
        setFontCacheStats((prev) =>
          prev
            ? {
                ...prev,
                activeBytes: res.activeBytes,
                inactiveBytes: res.inactiveBytes,
                inactiveCount: res.inactiveCount,
              }
            : null,
        );
        void refreshFontCacheStats();
        const freedMb = res.freedBytes / (1024 * 1024);
        const formatted =
          freedMb >= 1024
            ? `${(freedMb / 1024).toFixed(2)} GB`
            : `${Math.max(0.1, freedMb).toFixed(1)} MB`;
        showToast(
          res.removedFolders > 0
            ? `Freed ${formatted} (${res.removedFolders.toLocaleString()} inactive cache ${res.removedFolders === 1 ? 'folder' : 'folders'})`
            : 'No inactive cached folders to clear',
        );
      }
      return res;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clear inactive font cache');
      return null;
    } finally {
      setCacheBusy(false);
    }
  }, [cacheBusy, isDesktop, refreshFontCacheStats, showToast]);

  const toggleAutoPruneCache = useCallback(
    async (enabled: boolean) => {
      if (!isDesktop) return;
      try {
        const confirmed = await setAutoPruneCache(enabled);
        setFontCacheStats((prev) =>
          prev ? { ...prev, autoPruneInactive: confirmed } : prev,
        );
        showToast(
          confirmed
            ? 'Auto-prune enabled — deactivated cache folders will clear automatically'
            : 'Auto-prune disabled — deactivated fonts stay cached for faster re-activation',
        );
      } catch {
        showToast('Unable to update auto-prune setting');
      }
    },
    [isDesktop, showToast],
  );

  const refreshAdobeCoreSyncHealth = useCallback(async () => {
    if (!isDesktop) return null;
    try {
      const health = await getAdobeCoreSyncHealth();
      setAdobeCoreSyncHealth(health);
      return health;
    } catch {
      return null;
    }
  }, [isDesktop]);

  // Load current OS font activator status + cache stats + detect local Google Drive Desktop folders + subscribe to batch progress
  useEffect(() => {
    if (!isDesktop) return;
    let mounted = true;
    let unlistenProgress: (() => void) | null = null;

    void getOsFontStatus()
      .then((status) => {
        if (!mounted || !status) return;
        setOsPlatform(status.platform);
        setOsFontsDir(status.fontsDir);
        setSessionOnlyModeState(Boolean(status.sessionOnly));
        osActiveIdsRef.current = new Set(status.activeFontIds);
        setOsActiveCount(status.activeFontIds.length);
        setOsReady(true);
      })
      .catch(() => {
        if (mounted) setOsReady(true);
      });

    void getFontCacheStats()
      .then((stats) => {
        if (mounted && stats) setFontCacheStats(stats);
      })
      .catch(() => {});

    void detectLocalGoogleDriveFolders()
      .then((folders) => {
        if (mounted) setLocalDriveFolders(folders);
      })
      .catch(() => {});

    void listWatchedFolders()
      .then((folders) => {
        if (mounted) setWatchedFolders(folders);
      })
      .catch(() => {});

    void subscribeBatchProgress((payload) => {
      if (!mounted) return;
      setBulkProgress((prev) => ({
        label: prev?.label || 'Syncing fonts to OS',
        completed: payload.completed,
        total: payload.total,
        currentName: payload.currentName,
      }));
    }).then((unlisten) => {
      if (!mounted) {
        unlisten();
      } else {
        unlistenProgress = unlisten;
      }
    });

    return () => {
      mounted = false;
      if (unlistenProgress) unlistenProgress();
    };
  }, [isDesktop]);

  // Lightweight macOS Adobe Creative Cloud (Core Sync) health check when Adobe Fonts are connected
  const hasAdobeConnected = useMemo(
    () => adobeKits.length > 0 || libraries.some((l) => l.provider === 'adobe'),
    [adobeKits.length, libraries],
  );

  useEffect(() => {
    if (!isDesktop || !hasAdobeConnected) {
      setAdobeCoreSyncHealth(null);
      return;
    }
    let mounted = true;
    void getAdobeCoreSyncHealth()
      .then((health) => {
        if (mounted) setAdobeCoreSyncHealth(health);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isDesktop, hasAdobeConnected]);

  // Clear skipped Drive failures whenever a fresh Google Drive token becomes available
  useEffect(() => {
    if (hasDriveToken) {
      osSkippedIdsRef.current.clear();
      setOsSyncNonce((n) => n + 1);
    }
  }, [hasDriveToken]);

  // Real-time Firebase <-> OS Font Activator reconciliation loop (Desktop only; no-op on Vercel Web)
  useEffect(() => {
    if (!isDesktop || !osReady) return;
    // Wait for initial Firestore snapshot when signed in so startup never deactivates synced fonts
    if (user && !cloudSynced) return;
    if (batchOpInProgressRef.current) return;

    const runReconcile = async () => {
      if (batchOpInProgressRef.current) return;
      if (osReconcileRunningRef.current) {
        osReconcileDirtyRef.current = true;
        return;
      }
      osReconcileRunningRef.current = true;
      setOsSyncBusy(true);

      let totalActivated = 0;
      let totalDeactivated = 0;

      try {
        do {
          osReconcileDirtyRef.current = false;

          const currentMeta = fontMetaRef.current;
          const currentGoogle = googleFontsRef.current;
          const currentCustom = customFontsRef.current;

          const desiredActiveIds = new Set<string>();
          for (const [fid, meta] of Object.entries(currentMeta)) {
            if (meta.activated) desiredActiveIds.add(fid);
          }
          for (const f of currentCustom) {
            if (f.id.startsWith('sys-')) continue;
            if (f.activated && currentMeta[f.id]?.activated !== false) {
              desiredActiveIds.add(f.id);
            }
          }

          // 1. Deactivate fonts no longer active in Firebase / local state
          for (const activeId of Array.from(osActiveIdsRef.current)) {
            if (!desiredActiveIds.has(activeId)) {
              try {
                await deactivateOsFont(activeId);
                osActiveIdsRef.current.delete(activeId);
                totalDeactivated += 1;
              } catch {
                // Keep in active set so next sync can retry cleanly
              }
            }
          }

          // 2. Activate newly active Google Fonts, Fontshare fonts, Google Drive fonts, and local .ttf/.otf fonts
          const waitingDrive: string[] = [];
          const pendingFontshare: FontshareBatchFontItem[] = [];

          for (const targetId of desiredActiveIds) {
            if (osActiveIdsRef.current.has(targetId) || osSkippedIdsRef.current.has(targetId)) {
              continue;
            }
            if (targetId.startsWith('sys-') || targetId.startsWith('adobe-')) {
              continue;
            }

            // A) Google Fonts -> Rust downloads real desktop .ttf files & registers with OS
            if (targetId.startsWith('gf-')) {
              const gFont = currentGoogle.find((f) => f.id === targetId);
              if (!gFont) continue; // Catalog still loading; effect will re-run once loaded
              try {
                const res = await activateGoogleFontInOs(
                  gFont.id,
                  gFont.name,
                  gFont.styles.map((s) => ({ weight: s.weight, italic: s.italic })),
                );
                if (res?.installed) {
                  osActiveIdsRef.current.add(targetId);
                  if (!res.alreadyActive) totalActivated += 1;
                }
              } catch {
                osSkippedIdsRef.current.add(targetId);
              }
              continue;
            }

            // A2) Fontshare Fonts -> queue for bounded batch activation (or single if 1)
            if (targetId.startsWith('fs-')) {
              const fsFont = fontshareFontsRef.current.find((f) => f.id === targetId);
              if (!fsFont && fontshareFontsRef.current.length === 0) {
                continue; // Catalog still loading; effect will re-run once loaded
              }
              const slug = fsFont?.fontshareSlug || targetId.slice(3);
              const displayName = fsFont?.name || slug;
              pendingFontshare.push({ fontId: targetId, slug, familyName: displayName });
              continue;
            }

            // A3) Indie Foundries & Imported GitHub Repos (SIL OFL 1.1 via jsDelivr CDN)
            const remoteFont =
              indieFontsRef.current.find((f) => f.id === targetId) ??
              currentCustom.find((f) => f.id === targetId && (f.remoteDesktopUrls?.length ?? 0) > 0);
            if (remoteFont && remoteFont.remoteDesktopUrls && remoteFont.remoteDesktopUrls.length > 0) {
              try {
                const res = await activateUrlFontInOs(
                  targetId,
                  remoteFont.name,
                  remoteFont.remoteDesktopUrls,
                );
                if (res?.installed) {
                  osActiveIdsRef.current.add(targetId);
                  if (!res.alreadyActive) totalActivated += 1;
                }
              } catch {
                osSkippedIdsRef.current.add(targetId);
              }
              continue;
            }

            // B) Google Drive Fonts -> use local cache / IndexedDB, or auto-download from Drive
            const driveFileId = extractDriveFileId(targetId);
            if (driveFileId) {
              const localEntry = currentCustom.find((f) => f.id === targetId);
              const displayName = localEntry?.name || targetId;

              try {
                const cachedRes = await activateCachedFontInOs(targetId, displayName);
                if (cachedRes?.installed) {
                  osActiveIdsRef.current.add(targetId);
                  if (!cachedRes.alreadyActive) totalActivated += 1;
                  continue;
                }
              } catch {
                // Fall through to IndexedDB / Drive download
              }

              const stored = await getStoredFontBuffer(targetId);
              if (stored) {
                try {
                  const binRes = await activateFontBinaryInOs(
                    targetId,
                    stored.familyName,
                    stored.fileName,
                    stored.buffer,
                  );
                  if (binRes?.installed) {
                    osActiveIdsRef.current.add(targetId);
                    if (!binRes.alreadyActive) totalActivated += 1;
                  }
                } catch {
                  // Likely web-only .woff/.woff2 format; skip OS install without error spam
                  osSkippedIdsRef.current.add(targetId);
                }
                continue;
              }

              const driveToken = getGoogleDriveAccessToken();
              if (!driveToken) {
                waitingDrive.push(targetId);
                continue;
              }

              try {
                const remoteFile = await fetchGoogleDriveFileMetadata(driveToken, driveFileId);
                ensureLibraryExists({
                  id: 'lib-gdrive',
                  name: 'Google Drive',
                  provider: 'gdrive',
                  path: 'drive.google.com',
                  syncedAt: new Date().toISOString(),
                  autoSync: true,
                });
                const downloadedFamily = await downloadGoogleDriveFont(
                  driveToken,
                  remoteFile,
                  'lib-gdrive',
                );
                setCustomFonts((prev) => [
                  downloadedFamily,
                  ...prev.filter((f) => f.id !== downloadedFamily.id),
                ]);

                const freshBlob = await getStoredFontBuffer(downloadedFamily.id);
                if (freshBlob) {
                  const binRes = await activateFontBinaryInOs(
                    downloadedFamily.id,
                    downloadedFamily.name,
                    freshBlob.fileName,
                    freshBlob.buffer,
                  );
                  if (binRes?.installed) {
                    osActiveIdsRef.current.add(targetId);
                    totalActivated += 1;
                  }
                }
              } catch (err) {
                if (err instanceof DriveAuthExpiredError) {
                  invalidateDriveToken();
                  waitingDrive.push(targetId);
                } else {
                  osSkippedIdsRef.current.add(targetId);
                }
              }
              continue;
            }

            // C) Local Imported Custom Font (.ttf/.otf)
            const localEntry = currentCustom.find((f) => f.id === targetId);
            if (localEntry?.isCustomUpload) {
              try {
                const cachedRes = await activateCachedFontInOs(targetId, localEntry.name);
                if (cachedRes?.installed) {
                  osActiveIdsRef.current.add(targetId);
                  if (!cachedRes.alreadyActive) totalActivated += 1;
                  continue;
                }
              } catch {
                // Fall through to IndexedDB
              }

              const stored = await getStoredFontBuffer(targetId);
              if (stored) {
                try {
                  const binRes = await activateFontBinaryInOs(
                    targetId,
                    stored.familyName,
                    stored.fileName,
                    stored.buffer,
                  );
                  if (binRes?.installed) {
                    osActiveIdsRef.current.add(targetId);
                    if (!binRes.alreadyActive) totalActivated += 1;
                  }
                } catch {
                  osSkippedIdsRef.current.add(targetId);
                }
              }
            }
          }

          if (pendingFontshare.length === 1) {
            const item = pendingFontshare[0];
            try {
              const res = await activateFontshareFontInOs(item.fontId, item.slug, item.familyName);
              if (res?.installed) {
                osActiveIdsRef.current.add(item.fontId);
                if (!res.alreadyActive) totalActivated += 1;
              }
            } catch {
              osSkippedIdsRef.current.add(item.fontId);
            }
          } else if (pendingFontshare.length > 1) {
            setBulkProgress({
              label: `Activating ${pendingFontshare.length.toLocaleString()} Fontshare families`,
              completed: 0,
              total: pendingFontshare.length,
            });
            try {
              const summary = await batchActivateFontshareFonts(pendingFontshare);
              if (summary) {
                osActiveIdsRef.current = new Set(summary.activeFontIds);
                totalActivated += summary.activated;
                for (const item of pendingFontshare) {
                  if (!osActiveIdsRef.current.has(item.fontId)) {
                    osSkippedIdsRef.current.add(item.fontId);
                  }
                }
              }
            } catch {
              for (const item of pendingFontshare) {
                osSkippedIdsRef.current.add(item.fontId);
              }
            } finally {
              setBulkProgress(null);
            }
          }

          setOsActiveCount(osActiveIdsRef.current.size);
          setPendingDriveSyncIds(waitingDrive);
        } while (osReconcileDirtyRef.current);

        if (totalActivated > 0 || totalDeactivated > 0) {
          void refreshFontCacheStats();
        }
        const osLabel = osPlatform === 'windows' ? 'Windows Fonts' : 'macOS Fonts';
        if (totalActivated > 0 && totalDeactivated > 0) {
          showToast(`Synced ${totalActivated} activated & ${totalDeactivated} deactivated in ${osLabel}`);
        } else if (totalActivated > 0) {
          showToast(
            `Installed ${totalActivated} ${totalActivated === 1 ? 'font' : 'fonts'} into ${osLabel}`,
          );
        } else if (totalDeactivated > 0) {
          showToast(
            `Removed ${totalDeactivated} ${totalDeactivated === 1 ? 'font' : 'fonts'} from ${osLabel}`,
          );
        }
      } finally {
        osReconcileRunningRef.current = false;
        setOsSyncBusy(false);
      }
    };

    void runReconcile();
  }, [
    isDesktop,
    osReady,
    user,
    cloudSynced,
    fontMeta,
    googleFonts,
    fontshareFonts,
    indieFonts,
    customFonts,
    hasDriveToken,
    osSyncNonce,
    osPlatform,
    ensureLibraryExists,
    invalidateDriveToken,
    refreshFontCacheStats,
    showToast,
  ]);

  return {
    // Auth & Sync
    user,
    authReady,
    hasDriveToken,
    cloudSynced,
    signInWithGoogle: handleSignInGoogle,
    signOut: handleSignOut,
    invalidateDriveToken,
    // Desktop OS Font Activator
    isDesktop,
    osPlatform,
    osFontsDir,
    osActiveCount,
    osSyncBusy,
    pendingDriveSyncIds,
    localDriveFolders,
    watchedFolders,
    sessionOnlyMode,
    fontCacheStats,
    cacheBusy,
    adobeCoreSyncHealth,
    bulkProgress,
    openOsFontsFolder: handleOpenOsFontsFolder,
    triggerOsFontResync,
    toggleSessionOnlyMode,
    refreshFontCacheStats,
    pruneInactiveCache,
    toggleAutoPruneCache,
    refreshAdobeCoreSyncHealth,
    addWatchedFolder,
    removeWatchedFolder,
    activateAllGoogleDriveFonts,
    activateLocalDriveZeroCopy,
    activateAllInLibrary,
    // Live Sources
    googleLoading,
    googleError,
    googleTotal,
    fontshareTotal: fontshareFonts.length,
    indieTotal: indieFonts.length,
    adobeKits,
    refreshGoogleFonts,
    refreshFontshareFonts,
    refreshIndieFoundries,
    importGitHubRepo: handleImportGitHubRepo,
    connectAdobeKit,
    removeAdobeKit,
    importGoogleDriveFiles,
    scanSystemFonts,
    connectLocalFolder,
    // Core Workspace
    fonts,
    visibleFonts,
    libraries,
    fontLists,
    smartLists,
    preview,
    theme,
    setTheme: handleSetTheme,
    destination,
    navigate,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    viewMode,
    setViewMode,
    filters,
    updateFilters,
    resetFilters,
    selectedFont,
    selectedFontId,
    setSelectedFontId,
    checkedFontIds,
    toggleCheckedFont,
    clearCheckedFonts,
    compareIds,
    compareFonts,
    toggleCompare,
    compareFontPair,
    duplicateGroups,
    sidebarCounts,
    toast,
    showToast,
    toggleFontActivation,
    toggleStyleActivation,
    batchSetActivation,
    toggleStar,
    addTagToFont,
    removeTagFromFont,
    updateFontNotes,
    removeFontFamily,
    removeFontFamilies,
    createFontList,
    deleteFontList,
    addFontsToList,
    activateAllInList,
    createSmartList,
    deleteSmartList,
    addLibrary,
    syncLibrary,
    importLocalFonts,
    updatePreview,
    updateOpenType,
    updateVariableAxes,
    resetAllData,
  };
}
