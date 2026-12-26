import React from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUpRight, Download, Monitor } from 'lucide-react';
import { APP_VERSION, MAC_DMG_URL, WEB_APP_URL, WIN_EXE_URL } from '../data/fontainerData';

interface HeroSectionProps {
  onExplore: () => void;
  motionPaused: boolean;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onExplore, motionPaused }) => {
  return (
    <section
      id="hero"
      className="relative z-10 min-h-[100dvh] flex flex-col justify-between max-w-7xl mx-auto px-4 sm:px-6 pt-28 pb-10"
    >
      {/* Top registration line */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-4">
        <div className="swiss-badge-vermilion">
          <span className="w-2 h-2 rounded-full bg-[var(--vermilion)]" aria-hidden="true" />
          <span>Specimen No. 01 · v{APP_VERSION} Native</span>
        </div>
        <div className="swiss-mono text-xs text-[var(--ink-secondary)]">
          macOS Universal · Windows x64 · Web / PWA
        </div>
      </div>

      {/* Main asymmetric editorial hero — huge quiet paper space for 3D extruded glyphs */}
      <div className="my-auto py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
        <motion.div
          initial={motionPaused ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-8 space-y-6"
        >
          <h1 className="swiss-display max-w-[11ch]">
            Typography{' '}
            <span className="swiss-serif italic font-normal text-[var(--vermilion)]">in</span>{' '}
            motion.
          </h1>

          <p className="text-base sm:text-lg text-[var(--ink-secondary)] max-w-[46ch] leading-relaxed">
            A native-grade font manager for macOS and Windows. Organize local files, Google Fonts,
            Adobe Kits, Fontshare, and Drive mirrors—and activate them in one click.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={MAC_DMG_URL}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--ink)] text-[var(--paper-elevated)] text-sm font-semibold hover:bg-[var(--vermilion)] press-feedback min-h-[48px]"
            >
              <Download className="w-4 h-4" />
              <span>Download macOS (.dmg)</span>
            </a>

            <a
              href={WIN_EXE_URL}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl swiss-paper-card text-sm font-semibold text-[var(--ink)] hover:border-[var(--ink)] press-feedback min-h-[48px]"
            >
              <Monitor className="w-4 h-4" />
              <span>Windows (.exe)</span>
            </a>

            <a
              href={WEB_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)] press-feedback min-h-[48px]"
            >
              <span>Launch Web App</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
        </motion.div>

        {/* Right architectural index card */}
        <motion.div
          initial={motionPaused ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-4 lg:justify-self-end w-full max-w-sm"
        >
          <div className="swiss-paper-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2.5">
              <span className="swiss-mono text-xs text-[var(--ink-muted)]">RELEASE SHEET</span>
              <span className="swiss-mono text-xs font-semibold text-[var(--vermilion)]">v{APP_VERSION}</span>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--ink-secondary)]">OS Activator</dt>
                <dd className="font-semibold text-right">Rust Native (Mac / Win)</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--ink-secondary)]">Font Sources</dt>
                <dd className="font-semibold text-right">Google · Adobe · Drive</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--ink-secondary)]">Design Plugin</dt>
                <dd className="font-semibold text-right">Figma Companion</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--ink-secondary)]">Auto-Updater</dt>
                <dd className="font-semibold text-right">Signed Tauri v2</dd>
              </div>
            </dl>
          </div>
        </motion.div>
      </div>

      {/* Bottom baseline cue */}
      <div className="flex items-center justify-between border-t border-[var(--rule)] pt-4 gap-4">
        <button
          type="button"
          onClick={onExplore}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)] hover:text-[var(--vermilion)] press-feedback min-h-[40px]"
        >
          <ArrowDown className="w-4 h-4" />
          <span>Scroll to explore 7 acts</span>
        </button>
        <div className="swiss-mono text-xs text-[var(--ink-muted)]">
          Move cursor for 3D depth parallax
        </div>
      </div>
    </section>
  );
};
