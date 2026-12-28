import React, { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { GLYPH_INSPECTOR_SET, OPENTYPE_OPTIONS } from '../data/fontainerData';

interface TypeLabSectionProps {
  onWeightChange: (wght: number) => void;
}

type LabTab = 'specimen' | 'glyphs' | 'waterfall' | 'compare';

export const TypeLabSection: React.FC<TypeLabSectionProps> = ({ onWeightChange }) => {
  const [tab, setTab] = useState<LabTab>('specimen');
  const [sampleText, setSampleText] = useState('Form follows fi fl 0198');
  const [weight, setWeight] = useState(600);
  const [sizePx, setSizePx] = useState(56);
  const [trackingEm, setTrackingEm] = useState(-0.02);
  const [selectedGlyph, setSelectedGlyph] = useState('&');
  const [copiedCss, setCopiedCss] = useState(false);
  const [otState, setOtState] = useState<Record<string, boolean>>({
    liga: true,
    dlig: false,
    tnum: true,
    onum: false,
    smcp: false,
    zero: true,
  });

  const featureSettings = useMemo(() => {
    return Object.entries(otState)
      .map(([k, v]) => `"${k}" ${v ? 1 : 0}`)
      .join(', ');
  }, [otState]);

  const handleWeight = (value: number) => {
    setWeight(value);
    onWeightChange(value);
  };

  const resetLab = () => {
    setSampleText('Form follows fi fl 0198');
    handleWeight(600);
    setSizePx(56);
    setTrackingEm(-0.02);
    setOtState({ liga: true, dlig: false, tnum: true, onum: false, smcp: false, zero: true });
  };

  const cssSnippet = `.specimen {\n  font-family: 'Fraunces', serif;\n  font-weight: ${weight};\n  font-size: ${(sizePx / 16).toFixed(2)}rem;\n  letter-spacing: ${trackingEm.toFixed(3)}em;\n  font-feature-settings: ${featureSettings};\n}`;

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(cssSnippet);
    } catch {
      // ignore clipboard refusal in restricted environments
    }
    window.getSelection()?.removeAllRanges();
    setCopiedCss(true);
    window.setTimeout(() => setCopiedCss(false), 1800);
  };

  const unicodeHex = `U+${selectedGlyph.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`;

  return (
    <section
      id="type-lab"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32 border-t border-[var(--rule)]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-10">
        <div className="lg:col-span-7 space-y-3">
          <div className="swiss-badge-vermilion">
            <span>05 / Live Variable &amp; OpenType Lab</span>
          </div>
          <h2 className="swiss-section-title">
            Test axes, ligatures, and glyphs right here.
          </h2>
        </div>
        <p className="lg:col-span-5 text-sm sm:text-base text-[var(--ink-secondary)] max-w-[46ch] lg:justify-self-end">
          Drag the weight axis to morph both the live specimen and the 3D sculpture behind it. Flip
          OpenType flags, browse glyphs, or copy ready-to-paste CSS.
        </p>
      </div>

      <div className="swiss-paper-solid rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(20,20,22,0.09)] border border-[var(--rule-strong)]">
        {/* Top Mode Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[var(--rule)] bg-[var(--paper)]">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[var(--paper-recessed)] p-1 text-xs">
            {(
              [
                { id: 'specimen', label: 'Specimen' },
                { id: 'glyphs', label: 'Glyph Map' },
                { id: 'waterfall', label: 'Waterfall' },
                { id: 'compare', label: 'Compare 2×' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold press-feedback min-h-[36px] ${
                  tab === item.id
                    ? 'bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetLab}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--rule)] bg-[var(--paper-elevated)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] press-feedback min-h-[36px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={copyCss}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--ink)] text-[var(--paper-elevated)] text-xs font-semibold hover:bg-[var(--vermilion)] press-feedback min-h-[36px]"
            >
              {copiedCss ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCss ? 'Copied CSS' : 'Copy CSS'}</span>
            </button>
          </div>
        </div>

        {/* Controls + Preview Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Controls Column */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--rule)] p-5 sm:p-6 space-y-5 bg-[var(--paper)]">
            <div className="space-y-2">
              <label htmlFor="lab-sample" className="swiss-mono text-xs text-[var(--ink-muted)] block">
                PREVIEW TEXT
              </label>
              <input
                id="lab-sample"
                type="text"
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-base sm:text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--vermilion)]"
              />
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between swiss-mono text-xs">
                  <span className="text-[var(--ink-muted)]">WEIGHT (wght)</span>
                  <span className="font-semibold text-[var(--vermilion-text)]">{weight}</span>
                </div>
                <input
                  type="range"
                  min={200}
                  max={900}
                  step={10}
                  value={weight}
                  onChange={(e) => handleWeight(Number(e.target.value))}
                  aria-label="Variable font weight"
                  className="swiss-range w-full"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between swiss-mono text-xs">
                  <span className="text-[var(--ink-muted)]">SIZE</span>
                  <span className="font-semibold">{sizePx}px</span>
                </div>
                <input
                  type="range"
                  min={28}
                  max={92}
                  step={2}
                  value={sizePx}
                  onChange={(e) => setSizePx(Number(e.target.value))}
                  aria-label="Preview font size"
                  className="swiss-range w-full"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between swiss-mono text-xs">
                  <span className="text-[var(--ink-muted)]">TRACKING</span>
                  <span className="font-semibold">{trackingEm.toFixed(3)}em</span>
                </div>
                <input
                  type="range"
                  min={-0.05}
                  max={0.12}
                  step={0.005}
                  value={trackingEm}
                  onChange={(e) => setTrackingEm(Number(e.target.value))}
                  aria-label="Letter spacing"
                  className="swiss-range w-full"
                />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
              <div className="swiss-mono text-xs text-[var(--ink-muted)]">OPENTYPE FEATURES</div>
              <div className="grid grid-cols-2 gap-2">
                {OPENTYPE_OPTIONS.map((opt) => {
                  const active = otState[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setOtState((prev) => ({ ...prev, [opt.key]: !prev[opt.key] }))}
                      className={`px-2.5 py-2 rounded-lg border text-left press-feedback min-h-[44px] ${
                        active
                          ? 'border-[var(--vermilion)] bg-[var(--vermilion-soft)] text-[var(--ink)]'
                          : 'border-[var(--rule)] bg-[var(--paper-elevated)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      <div className="swiss-mono text-xs font-semibold">{opt.code}</div>
                      <div className="text-xs text-[var(--ink-secondary)]">{opt.sample}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Preview Stage */}
          <div className="lg:col-span-8 p-6 sm:p-8 flex flex-col justify-between min-h-[380px] bg-[var(--paper-elevated)]">
            {tab === 'specimen' && (
              <div className="my-auto space-y-6">
                <div className="border-y border-dashed border-[var(--vermilion)]/40 py-8 overflow-x-auto">
                  <div
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => setSampleText(e.currentTarget.textContent || '')}
                    className="leading-[1.06] outline-none break-words"
                    style={{
                      fontFamily: 'var(--font-display-var)',
                      fontWeight: weight,
                      fontSize: `clamp(2rem, ${sizePx}px, 5.75rem)`,
                      letterSpacing: `${trackingEm}em`,
                      fontFeatureSettings: featureSettings,
                    }}
                  >
                    {sampleText || 'Type something...'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 swiss-mono text-xs text-[var(--ink-muted)]">
                  <span>Fraunces Variable · Click specimen to edit</span>
                  <span>{featureSettings}</span>
                </div>
              </div>
            )}

            {tab === 'glyphs' && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                <div className="sm:col-span-4 rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-5 text-center space-y-3">
                  <div
                    className="text-7xl leading-none py-4"
                    style={{ fontFamily: 'var(--font-display-var)', fontWeight: weight }}
                  >
                    {selectedGlyph}
                  </div>
                  <div className="border-t border-[var(--rule)] pt-2 flex justify-between swiss-mono text-xs text-[var(--ink-muted)]">
                    <span>Codepoint</span>
                    <span className="font-semibold text-[var(--ink)]">{unicodeHex}</span>
                  </div>
                </div>
                <div className="sm:col-span-8 grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                  {GLYPH_INSPECTOR_SET.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setSelectedGlyph(ch)}
                      className={`aspect-square rounded-lg border text-lg flex items-center justify-center press-feedback min-h-[40px] ${
                        selectedGlyph === ch
                          ? 'bg-[var(--ink)] text-[var(--paper-elevated)] border-[var(--ink)]'
                          : 'bg-[var(--paper)] border-[var(--rule)] hover:border-[var(--vermilion)]'
                      }`}
                      style={{ fontFamily: 'var(--font-display-var)', fontWeight: Math.min(800, weight) }}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === 'waterfall' && (
              <div className="space-y-3 my-auto">
                {[14, 18, 24, 34, 48].map((sz) => (
                  <div
                    key={sz}
                    className="flex items-baseline gap-4 border-b border-[var(--rule)] pb-2.5 overflow-hidden"
                  >
                    <span className="swiss-mono text-xs text-[var(--ink-muted)] w-11 shrink-0">
                      {sz}px
                    </span>
                    <span
                      className="leading-tight truncate"
                      style={{
                        fontFamily: 'var(--font-display-var)',
                        fontWeight: weight,
                        fontSize: `${sz}px`,
                        letterSpacing: `${trackingEm}em`,
                      }}
                    >
                      {sampleText || 'Specimen cascade'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {tab === 'compare' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-auto">
                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-5 space-y-2">
                  <div className="swiss-mono text-xs text-[var(--vermilion-text)]">A · SERIF DISPLAY</div>
                  <div
                    className="text-3xl leading-tight"
                    style={{ fontFamily: 'var(--font-display-var)', fontWeight: weight }}
                  >
                    {sampleText || 'Editorial voice'}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Fraunces · Optical softness at display scale.
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-5 space-y-2">
                  <div className="swiss-mono text-xs text-[var(--ink-muted)]">B · GEOMETRIC SANS</div>
                  <div
                    className="text-3xl leading-tight tracking-tight"
                    style={{ fontWeight: Math.min(800, weight) }}
                  >
                    {sampleText || 'Interface precision'}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Plus Jakarta Sans · Crisp clarity for UI labels.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
