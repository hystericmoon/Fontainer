import React, { useState } from 'react';
import { Check, Cpu, HardDrive, Layers, RefreshCw } from 'lucide-react';
import { MOCK_FONTS } from '../data/fontainerData';
import { BrandLogo } from './BrandLogo';

interface OsEngineSectionProps {
  motionPaused: boolean;
}

export const OsEngineSection: React.FC<OsEngineSectionProps> = ({ motionPaused }) => {
  const [activatedIds, setActivatedIds] = useState<string[]>([
    'instrument-serif',
    'plus-jakarta-sans',
  ]);
  const [sessionOnly, setSessionOnly] = useState(true);
  const [cacheMb, setCacheMb] = useState(142);
  const [prunedNotice, setPrunedNotice] = useState(false);

  const toggleFont = (id: string) => {
    setActivatedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handlePrune = () => {
    setCacheMb(18);
    setPrunedNotice(true);
    window.setTimeout(() => setPrunedNotice(false), 2000);
  };

  const demoFonts = MOCK_FONTS.slice(0, 4);
  const hasActive = activatedIds.length > 0;

  return (
    <section
      id="os-engine"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32 border-t border-[var(--rule)]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: Copy + Interactive Toggles */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="swiss-badge-vermilion">
              <span>03 / Native OS Engine</span>
            </div>
            <h2 className="swiss-section-title">
              Flip a switch. Ready in every app.
            </h2>
            <p className="text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed">
              The desktop app runs a Rust-powered font activator built with Tauri v2. Toggle fonts
              directly into macOS or Windows without digging through Font Book or restarting your
              workflow.
            </p>
          </div>

          {/* Interactive font switches */}
          <div className="swiss-paper-card rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2.5">
              <span className="swiss-mono text-xs text-[var(--ink-muted)]">TRY LIVE TOGGLE</span>
              <button
                type="button"
                onClick={() => setSessionOnly((v) => !v)}
                className={`swiss-mono text-xs px-2.5 py-1 rounded-md border press-feedback ${
                  sessionOnly
                    ? 'border-[var(--vermilion)] bg-[var(--vermilion-soft)] text-[var(--vermilion-text)]'
                    : 'border-[var(--rule-strong)] text-[var(--ink-secondary)]'
                }`}
              >
                Session-Only: {sessionOnly ? 'ON' : 'OFF'}
              </button>
            </div>

            {demoFonts.map((font) => {
              const isOn = activatedIds.includes(font.id);
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => toggleFont(font.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left press-feedback min-h-[48px] ${
                    isOn
                      ? 'bg-[var(--paper-elevated)] border-[var(--vermilion)]'
                      : 'bg-[var(--paper)] border-[var(--rule)] hover:border-[var(--rule-strong)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-bold leading-tight ${
                        font.id === 'instrument-serif' ? 'swiss-serif italic text-lg font-normal' : ''
                      }`}
                    >
                      {font.name}
                    </div>
                    <div className="swiss-mono text-xs text-[var(--ink-muted)]">{font.source}</div>
                  </div>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      isOn ? 'bg-[var(--vermilion)] justify-end' : 'bg-[var(--rule-strong)] justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[var(--paper-elevated)] shadow-xs" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Sticky Architectural Signal Schematic + Cache Manager */}
        <div className="lg:col-span-7 lg:sticky lg:top-28 space-y-4">
          <div className="swiss-paper-card rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between swiss-mono text-xs text-[var(--ink-muted)]">
              <span>ACTIVATION PIPELINE</span>
              <span className={hasActive ? 'text-[var(--vermilion-text)] font-semibold' : ''}>
                {hasActive ? `${activatedIds.length} ACTIVE` : 'IDLE'}
              </span>
            </div>

            {/* Flow Nodes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div className="rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] p-4 text-center space-y-1.5">
                <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--paper-recessed)] flex items-center justify-center">
                  <BrandLogo size={24} />
                </div>
                <div className="text-sm font-bold">Fontainer Core</div>
                <div className="swiss-mono text-xs text-[var(--ink-muted)]">
                  {sessionOnly ? 'Temporary Mode' : 'Persistent Mode'}
                </div>
              </div>

              {/* Animated vermilion pulse beam */}
              <div className="flex flex-col items-center gap-2">
                <div className="relative h-[3px] w-full rounded-full bg-[var(--rule-strong)] overflow-hidden">
                  {hasActive && !motionPaused && (
                    <div className="signal-beam absolute inset-y-0 left-0 w-1/3 bg-[var(--vermilion)] rounded-full" />
                  )}
                </div>
                <div className="inline-flex items-center gap-1.5 swiss-mono text-xs text-[var(--ink-secondary)]">
                  <Cpu className="w-3.5 h-3.5 text-[var(--vermilion)]" />
                  <span>Rust Activator</span>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] p-4 text-center space-y-1.5">
                <div className="w-9 h-9 mx-auto rounded-lg bg-[var(--paper-recessed)] text-[var(--ink)] flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="text-sm font-bold">macOS &amp; Windows</div>
                <div className="swiss-mono text-xs text-[var(--ink-muted)]">
                  Figma · Adobe · Sketch
                </div>
              </div>
            </div>

            {/* Active pills readout */}
            <div className="border-t border-[var(--rule)] pt-4 flex flex-wrap gap-2">
              {hasActive ? (
                activatedIds.map((id) => {
                  const font = MOCK_FONTS.find((f) => f.id === id);
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--paper-recessed)] text-xs font-medium"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--vermilion)]" />
                      {font?.name}
                    </span>
                  );
                })
              ) : (
                <span className="text-xs text-[var(--ink-muted)]">
                  Toggle a font on the left to watch it register into your system.
                </span>
              )}
            </div>
          </div>

          {/* Desktop Cache Manager Strip */}
          <div className="swiss-paper-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--paper-recessed)] flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4 text-[var(--ink)]" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold">Desktop Cache Manager</div>
                <div className="text-xs text-[var(--ink-secondary)]">
                  Auto-prunes unused downloaded font files so your disk stays lean.
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="swiss-mono text-sm font-semibold">{cacheMb} MB</span>
              <button
                type="button"
                onClick={handlePrune}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-xs font-semibold hover:border-[var(--ink)] press-feedback min-h-[40px]"
              >
                {prunedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--vermilion)]" />
                    <span>Pruned</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Prune cache</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
