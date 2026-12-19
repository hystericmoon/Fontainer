/**
 * Shared scroll-aware font preview loader.
 *
 * Uses a single IntersectionObserver across all font rows/cards instead of
 * creating thousands of observers, and pauses/debounces stylesheet injection
 * while the user is fast-scrolling so offscreen fonts never trigger network
 * requests or style recalculations.
 */

type LoadFn = () => void;

const SCROLL_IDLE_MS = 130;
const FAST_SCROLL_PX_PER_MS = 1.1;
const MAX_LOADS_PER_FRAME = 6;

const elementCallbacks = new Map<Element, LoadFn>();
const visibleElements = new Set<Element>();
const loadedElements = new WeakSet<Element>();

let sharedObserver: IntersectionObserver | null = null;
let scrollRoot: HTMLElement | null = null;
let isFastScrolling = false;
let settleTimer: number | null = null;
let drainRafId: number | null = null;
let lastScrollTop = 0;
let lastScrollTime = 0;

function ensureObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (sharedObserver) return sharedObserver;

  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          if (!loadedElements.has(entry.target)) {
            visibleElements.add(entry.target);
          }
        } else {
          visibleElements.delete(entry.target);
        }
      }
      if (!isFastScrolling && visibleElements.size > 0) {
        scheduleDrain();
      }
    },
    {
      root: scrollRoot,
      rootMargin: '200px 0px',
    },
  );

  return sharedObserver;
}

function rebuildObserver(): void {
  if (sharedObserver) {
    sharedObserver.disconnect();
    sharedObserver = null;
  }
  const obs = ensureObserver();
  if (!obs) return;
  for (const el of elementCallbacks.keys()) {
    if (!loadedElements.has(el)) {
      obs.observe(el);
    }
  }
}

function drainVisibleBatch(): void {
  drainRafId = null;
  if (isFastScrolling || visibleElements.size === 0) return;

  let processed = 0;
  for (const el of Array.from(visibleElements)) {
    if (processed >= MAX_LOADS_PER_FRAME) break;
    visibleElements.delete(el);
    if (loadedElements.has(el)) continue;

    const load = elementCallbacks.get(el);
    if (!load) continue;

    loadedElements.add(el);
    elementCallbacks.delete(el);
    sharedObserver?.unobserve(el);
    try {
      load();
    } catch {
      // Ignore individual preview load errors
    }
    processed += 1;
  }

  if (visibleElements.size > 0 && !isFastScrolling) {
    scheduleDrain();
  }
}

function scheduleDrain(): void {
  if (drainRafId !== null) return;
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    drainVisibleBatch();
    return;
  }
  drainRafId = window.requestAnimationFrame(drainVisibleBatch);
}

/**
 * Attaches a passive scroll listener to the main scroll container so
 * fast-scrolling pauses font preview loading until momentum settles.
 */
export function attachFontPreviewScrollContainer(el: HTMLElement | null): () => void {
  scrollRoot = el;
  rebuildObserver();

  if (!el) return () => {};

  lastScrollTop = el.scrollTop;
  lastScrollTime = performance.now();

  const onScroll = () => {
    const now = performance.now();
    const currentTop = el.scrollTop;
    const dt = Math.max(1, now - lastScrollTime);
    const velocity = Math.abs(currentTop - lastScrollTop) / dt;
    lastScrollTop = currentTop;
    lastScrollTime = now;

    if (velocity >= FAST_SCROLL_PX_PER_MS) {
      isFastScrolling = true;
    }

    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
    }
    settleTimer = window.setTimeout(() => {
      settleTimer = null;
      isFastScrolling = false;
      if (visibleElements.size > 0) {
        scheduleDrain();
      }
    }, SCROLL_IDLE_MS);
  };

  el.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    el.removeEventListener('scroll', onScroll);
    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
      settleTimer = null;
    }
    isFastScrolling = false;
    if (scrollRoot === el) {
      scrollRoot = null;
      rebuildObserver();
    }
  };
}

/**
 * Registers an element with the shared observer and loads its font preview
 * only when visible and not fast-scrolling.
 */
export function observeFontPreview(el: Element, load: LoadFn): () => void {
  const obs = ensureObserver();
  if (!obs) {
    load();
    return () => {};
  }

  loadedElements.delete(el);
  elementCallbacks.set(el, load);
  obs.observe(el);

  return () => {
    elementCallbacks.delete(el);
    visibleElements.delete(el);
    sharedObserver?.unobserve(el);
  };
}
