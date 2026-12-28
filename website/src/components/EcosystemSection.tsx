import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Columns2,
  Compass,
  Copy,
  Download,
  Folder,
  Globe,
  Layers,
  Lock,
  Palette,
  Search,
  Share2,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import { FIGMA_PLUGIN_URL, PAIRING_PRESETS } from '../data/fontainerData';

const ICON_SAMPLES = [
  { name: 'Type', Icon: Type },
  { name: 'Layers', Icon: Layers },
  { name: 'Sparkles', Icon: Sparkles },
  { name: 'Columns2', Icon: Columns2 },
  { name: 'Compass', Icon: Compass },
  { name: 'Palette', Icon: Palette },
  { name: 'Folder', Icon: Folder },
  { name: 'Globe', Icon: Globe },
  { name: 'Share2', Icon: Share2 },
  { name: 'Download', Icon: Download },
  { name: 'Lock', Icon: Lock },
  { name: 'Wand2', Icon: Wand2 },
];

export const EcosystemSection: React.FC = () => {
  const [presetId, setPresetId] = useState(PAIRING_PRESETS[0].id);
  const [copiedPair, setCopiedPair] = useState(false);
  const [figmaResolved, setFigmaResolved] = useState(false);
  const [copiedStack, setCopiedStack] = useState(false);
  const [iconQuery, setIconQuery] = useState('');
  const [copiedIcon, setCopiedIcon] = useState<string | null>(null);

  const preset = PAIRING_PRESETS.find((p) => p.id === presetId) ?? PAIRING_PRESETS[0];

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    if (!q) return ICON_SAMPLES;
    return ICON_SAMPLES.filter((item) => item.name.toLowerCase().includes(q));
  }, [iconQuery]);

  const copyText = async (text: string, onDone: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    window.getSelection()?.removeAllRanges();
    onDone();
  };

  return (
    <section
      id="ecosystem"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32 border-t border-[var(--rule)]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-10">
        <div className="lg:col-span-7 space-y-3">
          <div className="swiss-badge-vermilion">
            <span>06 / Workflow Ecosystem</span>
          </div>
          <h2 className="swiss-section-title">
            Pairing, Figma handoff, and icons in one place.
          </h2>
        </div>
        <p className="lg:col-span-5 text-sm sm:text-base text-[var(--ink-secondary)] max-w-[46ch] lg:justify-self-end">
          Fontainer pairs with your design system beyond activation—from Gemini-assisted pairings to
          missing-font repair right inside Figma.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: AI Font Pairing */}
        <article className="swiss-paper-card rounded-2xl p-6 flex flex-col justify-between gap-5 hover-lift transition-all duration-200 scroll-ruler-drift">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="swiss-mono text-xs text-[var(--vermilion-text)] font-semibold">01 · AI PAIRING</span>
              <Sparkles className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
            <h3 className="text-xl font-bold">Gemini + Local Pairing</h3>

            <div className="flex flex-wrap gap-1.5">
              {PAIRING_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPresetId(item.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium press-feedback min-h-[34px] ${
                    item.id === presetId
                      ? 'bg-[var(--ink)] text-[var(--paper-elevated)] border-[var(--ink)]'
                      : 'bg-[var(--paper-elevated)] text-[var(--ink-secondary)] border-[var(--rule)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-elevated)] p-4 space-y-2">
              <div
                className={`text-2xl leading-tight ${preset.headingClass}`}
                style={preset.id === 'brand' ? { fontFamily: 'var(--font-display-var)' } : undefined}
              >
                {preset.headingSample}
              </div>
              <div className={`text-xs text-[var(--ink-secondary)] ${preset.bodyClass}`}>
                {preset.bodySample}
              </div>
              <div className="swiss-mono text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--rule)]">
                {preset.heading} + {preset.body}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              copyText(preset.css, () => {
                setCopiedPair(true);
                window.setTimeout(() => setCopiedPair(false), 1800);
              })
            }
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-xs font-semibold hover:border-[var(--ink)] press-feedback min-h-[44px]"
          >
            {copiedPair ? <Check className="w-3.5 h-3.5 text-[var(--vermilion)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedPair ? 'Copied CSS Tokens' : 'Copy Pairing CSS'}</span>
          </button>
        </article>

        {/* Card 2: Figma Companion Plugin */}
        <article className="swiss-paper-card rounded-2xl p-6 flex flex-col justify-between gap-5 hover-lift transition-all duration-200 border-[var(--rule-strong)]">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="swiss-mono text-xs text-[var(--vermilion-text)] font-semibold">02 · FIGMA BRIDGE</span>
              <Wand2 className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
            <h3 className="text-xl font-bold">Figma Companion Plugin</h3>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Scan open frames for missing font families and apply replacements or jump straight to
              Fontainer to activate them.
            </p>

            <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-elevated)] p-3.5 space-y-2">
              {['Instrument Serif', 'Plus Jakarta Sans', 'JetBrains Mono'].map((name) => (
                <div
                  key={name}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--paper)] text-xs"
                >
                  <span className="font-semibold truncate">{name}</span>
                  <span
                    className={`swiss-mono font-semibold shrink-0 ${
                      figmaResolved ? 'text-emerald-700' : 'text-[var(--vermilion-text)]'
                    }`}
                  >
                    {figmaResolved ? '● Applied' : '○ Missing'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setFigmaResolved((v) => !v)}
              className="w-full py-2.5 rounded-xl bg-[var(--ink)] text-[var(--paper-elevated)] text-xs font-semibold hover:bg-[var(--vermilion)] press-feedback min-h-[44px]"
            >
              {figmaResolved ? 'Reset Demo Scan' : 'Scan & Apply Missing Fonts'}
            </button>
            <a
              href={FIGMA_PLUGIN_URL}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
            >
              <span>View Plugin Source</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </article>

        {/* Card 3: Shared Stacks + Built-in Icon Library */}
        <article className="swiss-paper-card rounded-2xl p-6 flex flex-col justify-between gap-5 hover-lift transition-all duration-200 scroll-ruler-drift">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="swiss-mono text-xs text-[var(--vermilion-text)] font-semibold">03 · STACKS &amp; ICONS</span>
              <Share2 className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
            <h3 className="text-xl font-bold">Share Stacks &amp; Icons</h3>

            <label className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 pointer-events-none" />
              <input
                type="search"
                value={iconQuery}
                onChange={(e) => setIconQuery(e.target.value)}
                placeholder="Search sample icons..."
                aria-label="Search sample icons"
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[var(--rule)] bg-[var(--paper-elevated)] text-base sm:text-xs focus:outline-none focus:border-[var(--vermilion)]"
              />
            </label>

            <div className="grid grid-cols-4 gap-2">
              {filteredIcons.map(({ name, Icon }) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`Copy ${name} icon`}
                  title={`Copy <${name} />`}
                  onClick={() =>
                    copyText(`<${name} />`, () => {
                      setCopiedIcon(name);
                      window.setTimeout(() => setCopiedIcon(null), 1400);
                    })
                  }
                  className={`aspect-square rounded-lg border flex flex-col items-center justify-center gap-1 press-feedback min-h-[48px] ${
                    copiedIcon === name
                      ? 'border-[var(--vermilion)] bg-[var(--vermilion-soft)] text-[var(--vermilion-text)]'
                      : 'border-[var(--rule)] bg-[var(--paper-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--rule-strong)]'
                  }`}
                >
                  {copiedIcon === name ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              copyText('https://app.fontainer.hahostudio.id/?stack=brand-kit', () => {
                setCopiedStack(true);
                window.setTimeout(() => setCopiedStack(false), 1800);
              })
            }
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-xs font-semibold hover:border-[var(--ink)] press-feedback min-h-[44px]"
          >
            {copiedStack ? <Check className="w-3.5 h-3.5 text-[var(--vermilion)]" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copiedStack ? 'Stack Link Copied' : 'Copy Shared Stack Link'}</span>
          </button>
        </article>
      </div>
    </section>
  );
};
