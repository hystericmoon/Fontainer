import React, { useState } from 'react';
import { CheckCircle2, Cloud } from 'lucide-react';
import { CLOUD_PROVIDERS } from '../data/fontainerData';

export const CloudHubSection: React.FC = () => {
  const [selectedId, setSelectedId] = useState(CLOUD_PROVIDERS[0].id);
  const current = CLOUD_PROVIDERS.find((p) => p.id === selectedId) ?? CLOUD_PROVIDERS[0];

  return (
    <section
      id="cloud-hub"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32 border-t border-[var(--rule)]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-10">
        <div className="lg:col-span-7 space-y-3">
          <div className="swiss-badge-vermilion">
            <span>04 / Unified Cloud &amp; Foundry Hub</span>
          </div>
          <h2 className="swiss-section-title">
            Seven sources. One indexed catalog.
          </h2>
        </div>
        <p className="lg:col-span-5 text-sm sm:text-base text-[var(--ink-secondary)] max-w-[46ch] lg:justify-self-end">
          Connect cloud foundries, open-source GitHub repositories, and Google Drive mirrors
          alongside your local font folders—without juggling separate installers.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Clickable architectural source list */}
        <div className="lg:col-span-5 swiss-paper-card rounded-2xl overflow-hidden divide-y divide-[var(--rule)]">
          {CLOUD_PROVIDERS.map((provider) => {
            const isActive = provider.id === selectedId;
            return (
              <button
                key={provider.id}
                type="button"
                onClick={() => setSelectedId(provider.id)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors press-feedback min-h-[52px] ${
                  isActive
                    ? 'bg-[var(--ink)] text-[var(--paper-elevated)]'
                    : 'hover:bg-[var(--paper-recessed)]/60 text-[var(--ink)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`swiss-mono text-xs ${
                      isActive ? 'text-[var(--vermilion)] font-semibold' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {provider.code}
                  </span>
                  <span className="text-sm font-semibold truncate">{provider.name}</span>
                </div>
                <span
                  className={`swiss-mono text-xs shrink-0 px-2 py-0.5 rounded ${
                    isActive
                      ? 'bg-white/15 text-[var(--paper-elevated)]'
                      : 'bg-[var(--paper-recessed)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {provider.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Detailed Specimen Sheet Card */}
        <div className="lg:col-span-7 swiss-paper-solid rounded-2xl p-6 sm:p-8 space-y-6 shadow-[0_20px_50px_rgba(20,20,22,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
            <div className="flex items-center gap-2 swiss-mono text-xs text-[var(--ink-muted)]">
              <Cloud className="w-4 h-4 text-[var(--vermilion)]" />
              <span>SOURCE {current.code} · {current.metaLabel}</span>
            </div>
            <span className="swiss-mono text-xs px-2.5 py-1 rounded-full bg-[var(--vermilion-soft)] text-[var(--vermilion)] font-semibold">
              {current.badge}
            </span>
          </div>

          <div className="py-4 px-5 rounded-xl bg-[var(--paper)] border border-[var(--rule)] flex flex-wrap items-center justify-between gap-4">
            <span
              className={`text-4xl sm:text-5xl leading-tight ${
                current.specimenStyle === 'serif'
                  ? 'swiss-serif italic'
                  : current.specimenStyle === 'mono'
                    ? 'swiss-mono font-semibold text-3xl sm:text-4xl'
                    : 'font-sans font-extrabold tracking-tight'
              }`}
            >
              {current.specimen}
            </span>
            <span className="swiss-mono text-xs text-[var(--ink-muted)]">LIVE SPECIMEN</span>
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl font-bold">{current.name}</h3>
            <p className="text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed">
              {current.summary}
            </p>
          </div>

          <ul className="space-y-2.5 pt-2 border-t border-[var(--rule)]">
            {current.mechanics.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-sm text-[var(--ink-secondary)]">
                <CheckCircle2 className="w-4 h-4 mt-0.5 text-[var(--vermilion)] shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
