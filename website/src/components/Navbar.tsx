import React from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { APP_VERSION, MAC_DMG_URL } from '../data/fontainerData';
import { BrandWordmark } from './BrandLogo';

interface NavbarProps {
  activeSceneIndex: number;
  progressBarRef: React.RefObject<HTMLDivElement | null>;
  motionPaused: boolean;
  onToggleMotion: () => void;
  onNavigate: (sectionId: string) => void;
}

const NAV_LINKS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'os-engine', label: 'OS Sync' },
  { id: 'cloud-hub', label: 'Cloud Hub' },
  { id: 'type-lab', label: 'Type Lab' },
  { id: 'ecosystem', label: 'Ecosystem' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeSceneIndex,
  progressBarRef,
  motionPaused,
  onToggleMotion,
  onNavigate,
}) => {
  return (
    <header className="fixed top-0 inset-x-0 z-40 pointer-events-none">
      {/* Vermilion hairline scroll progress indicator */}
      <div className="h-[2px] w-full bg-[var(--rule)] overflow-hidden">
        <div
          ref={progressBarRef}
          className="h-full bg-[var(--vermilion)] swiss-scroll-progress"
          aria-hidden="true"
        />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3">
        <nav
          aria-label="Primary"
          className="pointer-events-auto flex items-center justify-between gap-3 px-3 sm:px-4 py-2 rounded-2xl swiss-nav-glass shadow-[0_6px_28px_rgba(20,20,22,0.06)]"
        >
          {/* Brand */}
          <button
            type="button"
            onClick={() => onNavigate('hero')}
            className="flex items-center gap-2.5 press-feedback shrink-0"
          >
            <BrandWordmark size={26} />
            <span className="hidden sm:inline-block swiss-mono text-xs px-1.5 py-0.5 rounded bg-[var(--paper-recessed)] text-[var(--ink-secondary)]">
              v{APP_VERSION}
            </span>
          </button>

          {/* Center nav links */}
          <div className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((link, idx) => {
              const isActive = activeSceneIndex === idx + 1;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onNavigate(link.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium press-feedback min-h-[36px] ${
                    isActive
                      ? 'bg-[var(--ink)] text-[var(--paper-elevated)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--paper-recessed)]'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMotion}
              aria-label={motionPaused ? 'Play motion' : 'Pause motion'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] press-feedback min-h-[40px]"
              title={motionPaused ? 'Resume 3D and scroll animations' : 'Pause 3D and scroll animations'}
            >
              {motionPaused ? <Play className="w-3.5 h-3.5 text-[var(--vermilion)]" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{motionPaused ? 'Play motion' : 'Pause motion'}</span>
            </button>

            <a
              href={MAC_DMG_URL}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ink)] text-[var(--paper-elevated)] text-xs font-semibold hover:bg-[var(--vermilion)] press-feedback min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
          </div>
        </nav>
      </div>
    </header>
  );
};
