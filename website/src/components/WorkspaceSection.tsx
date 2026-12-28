import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlignLeft, LayoutGrid, List, Search, Sparkles } from 'lucide-react';
import { MOCK_FONTS, type MockFont } from '../data/fontainerData';

interface WorkspaceSectionProps {
  motionPaused: boolean;
}

type ViewMode = 'list' | 'grid' | 'waterfall';

export const WorkspaceSection: React.FC<WorkspaceSectionProps> = ({ motionPaused }) => {
  const [view, setView] = useState<ViewMode>('list');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(MOCK_FONTS[0].id);
  const [activeMap, setActiveMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(MOCK_FONTS.map((f) => [f.id, f.active])),
  );
  const windowRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  // Scroll-locked perspective pitch flattening fallback (compositor CSS drives this when supported)
  useEffect(() => {
    const el = windowRef.current;
    const sec = sectionRef.current;
    if (!el || !sec) return;

    if (
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline', 'view()')
    ) {
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || motionPaused) {
      el.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
      return;
    }

    let rafId = 0;
    const update = () => {
      const rect = sec.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      // 0 when section top enters bottom, 1 when centered
      const progress = Math.max(0, Math.min(1, (vh * 0.9 - rect.top) / (vh * 0.72)));
      const rx = 14 * (1 - progress);
      const ry = -6 * (1 - progress);
      const scale = 0.96 + progress * 0.04;
      el.style.transform = `perspective(1200px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, [motionPaused]);

  const filteredFonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MOCK_FONTS;
    return MOCK_FONTS.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q),
    );
  }, [query]);

  const toggleFont = (font: MockFont) => {
    setActiveMap((prev) => ({ ...prev, [font.id]: !prev[font.id] }));
  };

  const activeCount = Object.values(activeMap).filter(Boolean).length;

  return (
    <section
      id="workspace"
      ref={sectionRef}
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32"
    >
      {/* Header */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-10">
        <div className="lg:col-span-7 space-y-3">
          <div className="swiss-badge-vermilion">
            <span>02 / Chaos → Clarity</span>
          </div>
          <h2 className="swiss-section-title">
            One calm workspace for every family.
          </h2>
        </div>
        <p className="lg:col-span-5 text-sm sm:text-base text-[var(--ink-secondary)] max-w-[46ch] lg:justify-self-end">
          Fontainer keeps large libraries responsive with a virtualized font list, lazy OpenType
          parsing, and instant List, Grid, and Waterfall views.
        </p>
      </div>

      {/* 3D Tilt-to-Flat macOS Fontainer Window Mockup */}
      <div className="relative">
        <div
          ref={windowRef}
          className="workspace-tilt-card swiss-paper-solid rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(20,20,22,0.12)] border border-[var(--rule-strong)]"
        >
          {/* macOS Chrome Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--rule)] bg-[var(--paper)]">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#FF5F57] border border-black/10" aria-hidden="true" />
              <span className="w-3 h-3 rounded-full bg-[#FEBC2E] border border-black/10" aria-hidden="true" />
              <span className="w-3 h-3 rounded-full bg-[#28C840] border border-black/10" aria-hidden="true" />
              <span className="ml-2 swiss-mono text-xs text-[var(--ink-secondary)]">
                Fontainer — All Fonts
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter families..."
                  aria-label="Filter mock font library"
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--rule)] bg-[var(--paper-elevated)] text-base sm:text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] w-44 focus:outline-none focus:border-[var(--vermilion)]"
                />
              </label>

              <div className="inline-flex items-center rounded-lg border border-[var(--rule)] bg-[var(--paper-recessed)] p-0.5 text-xs">
                {(
                  [
                    { id: 'list', label: 'List', icon: List },
                    { id: 'grid', label: 'Grid', icon: LayoutGrid },
                    { id: 'waterfall', label: 'Waterfall', icon: AlignLeft },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={`${label} view`}
                    aria-pressed={view === id}
                    onClick={() => setView(id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium press-feedback min-h-[32px] ${
                      view === id
                        ? 'bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Window Body */}
          <div className="grid grid-cols-1 md:grid-cols-12 min-h-[380px]">
            {/* Sidebar */}
            <aside className="md:col-span-3 border-b md:border-b-0 md:border-r border-[var(--rule)] p-4 space-y-4 bg-[var(--paper)]">
              <div className="space-y-1 text-xs">
                <div className="swiss-mono text-[var(--ink-muted)] px-2 pb-1">LIBRARY</div>
                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--ink)] text-[var(--paper-elevated)] font-semibold">
                  <span>All Fonts</span>
                  <span className="swiss-mono">{MOCK_FONTS.length}</span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--ink-secondary)]">
                  <span>Activated</span>
                  <span className="swiss-mono text-[var(--vermilion-text)] font-semibold">{activeCount}</span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--ink-secondary)]">
                  <span>Smart Lists</span>
                  <span className="swiss-mono">3</span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg text-[var(--ink-secondary)]">
                  <span>Duplicate Finder</span>
                  <span className="swiss-mono">Clean</span>
                </div>
              </div>

              <div className="space-y-1 text-xs border-t border-[var(--rule)] pt-3">
                <div className="swiss-mono text-[var(--ink-muted)] px-2 pb-1">SOURCES</div>
                {['Google Fonts', 'Adobe Kits', 'Fontshare', 'Google Drive'].map((src) => (
                  <div key={src} className="px-2.5 py-1.5 text-[var(--ink-secondary)]">
                    {src}
                  </div>
                ))}
              </div>
            </aside>

            {/* Main Font List / Grid / Waterfall */}
            <div className="md:col-span-9 p-4 sm:p-5 bg-[var(--paper-elevated)]">
              {filteredFonts.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <p className="text-sm font-semibold">No families match “{query}”.</p>
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-xs font-semibold text-[var(--vermilion)] underline"
                  >
                    Clear filter
                  </button>
                </div>
              ) : view === 'list' ? (
                <div className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
                  {filteredFonts.map((font) => {
                    const isOn = activeMap[font.id];
                    const isSelected = selectedId === font.id;
                    return (
                      <div
                        key={font.id}
                        onClick={() => setSelectedId(font.id)}
                        className={`flex flex-wrap items-center justify-between gap-4 py-3.5 px-3 rounded-lg transition-colors cursor-pointer ${
                          isSelected ? 'bg-[var(--paper)]' : 'hover:bg-[var(--paper)]/60'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span
                              className={`text-xl sm:text-2xl leading-tight ${font.fontClass}`}
                              style={font.id === 'fraunces' ? { fontFamily: 'var(--font-display-var)' } : undefined}
                            >
                              {font.name}
                            </span>
                            {font.variable && (
                              <span className="swiss-mono text-xs px-1.5 py-0.5 rounded bg-[var(--paper-recessed)] text-[var(--ink-secondary)]">
                                VF
                              </span>
                            )}
                          </div>
                          <div className="swiss-mono text-xs text-[var(--ink-muted)]">
                            {font.source} · {font.weights}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFont(font);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold press-feedback min-h-[36px] ${
                            isOn
                              ? 'border-[var(--vermilion)] bg-[var(--vermilion-soft)] text-[var(--vermilion-text)]'
                              : 'border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${isOn ? 'bg-[var(--vermilion)]' : 'bg-[var(--ink-muted)]'}`}
                            aria-hidden="true"
                          />
                          <span>{isOn ? 'Active' : 'Activate'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : view === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredFonts.map((font) => {
                    const isOn = activeMap[font.id];
                    return (
                      <div
                        key={font.id}
                        className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-4 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between swiss-mono text-xs text-[var(--ink-muted)]">
                            <span>{font.source}</span>
                            <span>{font.category}</span>
                          </div>
                          <div
                            className={`text-3xl pt-2 leading-tight ${font.fontClass}`}
                            style={font.id === 'fraunces' ? { fontFamily: 'var(--font-display-var)' } : undefined}
                          >
                            Aa
                          </div>
                          <div className="text-sm font-bold pt-1">{font.name}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFont(font)}
                          className={`w-full py-2 rounded-lg border text-xs font-semibold press-feedback min-h-[36px] ${
                            isOn
                              ? 'border-[var(--vermilion)] bg-[var(--vermilion-soft)] text-[var(--vermilion-text)]'
                              : 'border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          {isOn ? '● Active' : 'Activate'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    { size: '1rem', label: '16px' },
                    { size: '1.35rem', label: '22px' },
                    { size: '1.85rem', label: '30px' },
                    { size: '2.45rem', label: '39px' },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-baseline gap-4 border-b border-[var(--rule)] pb-2.5"
                    >
                      <span className="swiss-mono text-xs text-[var(--ink-muted)] w-12 shrink-0">
                        {row.label}
                      </span>
                      <span
                        className="swiss-serif italic leading-tight truncate"
                        style={{ fontSize: row.size }}
                      >
                        The quick brown fox jumps over the lazy dog.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3 Parallax Feature Callout Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-8">
        {[
          {
            num: '01',
            title: 'Virtualized 60fps list',
            body: 'Built on @tanstack/react-virtual so scrolling through large catalogs stays responsive without bogging down memory.',
          },
          {
            num: '02',
            title: 'Lazy OpenType parsing',
            body: 'opentype.js loads only when you inspect glyphs or metadata—keeping initial launch fast and light.',
          },
          {
            num: '03',
            title: 'Smart Lists & duplicates',
            body: 'Group families automatically by source, weight, or tags and spot duplicate font files before they clash in design tools.',
          },
        ].map((card, i) => (
          <motion.div
            key={card.num}
            initial={motionPaused ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.35 }}
            transition={{ duration: 0.5, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] }}
            className="swiss-paper-card rounded-2xl p-5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="swiss-mono text-xs font-semibold text-[var(--vermilion-text)]">{card.num}</span>
              <Sparkles className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
            </div>
            <h3 className="text-base font-bold">{card.title}</h3>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{card.body}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
};
