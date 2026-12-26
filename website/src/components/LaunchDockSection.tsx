import React from 'react';
import { ArrowUpRight, Download, Globe, Monitor, Puzzle } from 'lucide-react';
import {
  APP_VERSION,
  FIGMA_PLUGIN_URL,
  MAC_DMG_URL,
  RELEASES_URL,
  WEB_APP_URL,
  WIN_EXE_URL,
} from '../data/fontainerData';
import { BrandWordmark } from './BrandLogo';

export const LaunchDockSection: React.FC = () => {
  return (
    <section
      id="download"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-24 pb-12 border-t border-[var(--rule)]"
    >
      <div className="swiss-paper-card rounded-3xl p-8 sm:p-12 lg:p-16 text-center space-y-8 shadow-[0_24px_70px_rgba(20,20,22,0.08)]">
        <div className="space-y-4 max-w-2xl mx-auto">
          <div className="swiss-badge-vermilion justify-center">
            <span>07 / Launch Dock · Release v{APP_VERSION}</span>
          </div>
          <h2 className="swiss-display" style={{ fontSize: 'clamp(2.2rem, 1.3rem + 3.2vw, 4.25rem)' }}>
            Put your fonts to work.
          </h2>
          <p className="text-sm sm:text-base text-[var(--ink-secondary)] leading-relaxed">
            Download the native desktop app for OS-level activation, open the web app directly, or
            add the companion plugin to Figma.
          </p>
        </div>

        {/* 4 Clean Download Targets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-left max-w-5xl mx-auto">
          <a
            href={MAC_DMG_URL}
            className="rounded-2xl bg-[var(--ink)] text-[var(--paper-elevated)] p-5 flex flex-col justify-between gap-5 hover:bg-[var(--vermilion)] press-feedback min-h-[140px]"
          >
            <div className="flex items-center justify-between">
              <Download className="w-5 h-5" />
              <span className="swiss-mono text-xs opacity-75">v{APP_VERSION}</span>
            </div>
            <div>
              <div className="text-base font-bold">macOS Universal</div>
              <div className="swiss-mono text-xs opacity-80 mt-0.5">.dmg · Apple Silicon &amp; Intel</div>
            </div>
          </a>

          <a
            href={WIN_EXE_URL}
            className="rounded-2xl bg-[var(--paper-elevated)] border border-[var(--rule-strong)] p-5 flex flex-col justify-between gap-5 hover:border-[var(--ink)] press-feedback min-h-[140px]"
          >
            <div className="flex items-center justify-between">
              <Monitor className="w-5 h-5 text-[var(--ink)]" />
              <span className="swiss-mono text-xs text-[var(--ink-muted)]">v{APP_VERSION}</span>
            </div>
            <div>
              <div className="text-base font-bold">Windows x64</div>
              <div className="swiss-mono text-xs text-[var(--ink-secondary)] mt-0.5">.exe Installer · Signed</div>
            </div>
          </a>

          <a
            href={WEB_APP_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-2xl bg-[var(--paper-elevated)] border border-[var(--rule-strong)] p-5 flex flex-col justify-between gap-5 hover:border-[var(--ink)] press-feedback min-h-[140px]"
          >
            <div className="flex items-center justify-between">
              <Globe className="w-5 h-5 text-[var(--ink)]" />
              <ArrowUpRight className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
            <div>
              <div className="text-base font-bold">Web / PWA App</div>
              <div className="swiss-mono text-xs text-[var(--ink-secondary)] mt-0.5">Preview &amp; Cloud Sync</div>
            </div>
          </a>

          <a
            href={FIGMA_PLUGIN_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-2xl bg-[var(--paper-elevated)] border border-[var(--rule-strong)] p-5 flex flex-col justify-between gap-5 hover:border-[var(--ink)] press-feedback min-h-[140px]"
          >
            <div className="flex items-center justify-between">
              <Puzzle className="w-5 h-5 text-[var(--ink)]" />
              <ArrowUpRight className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
            <div>
              <div className="text-base font-bold">Figma Plugin</div>
              <div className="swiss-mono text-xs text-[var(--ink-secondary)] mt-0.5">Scan &amp; Apply Fonts</div>
            </div>
          </a>
        </div>
      </div>

      {/* Minimal Swiss Footer */}
      <footer className="mt-10 pt-6 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ink-secondary)]">
        <div className="flex items-center gap-2.5">
          <BrandWordmark size={22} />
          <span className="swiss-mono text-[var(--ink-muted)]">Release v{APP_VERSION}</span>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="hover:text-[var(--ink)]">
            GitHub Releases
          </a>
          <a href={`${WEB_APP_URL}/privacy`} target="_blank" rel="noreferrer" className="hover:text-[var(--ink)]">
            Privacy
          </a>
          <a href={`${WEB_APP_URL}/terms`} target="_blank" rel="noreferrer" className="hover:text-[var(--ink)]">
            Terms
          </a>
        </div>
      </footer>
    </section>
  );
};
