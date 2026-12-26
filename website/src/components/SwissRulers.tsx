import React from 'react';
import { SCENES } from '../data/fontainerData';

interface SwissRulersProps {
  activeSceneIndex: number;
  scrollProgress: number;
  onNavigate: (id: string) => void;
}

export const SwissRulers: React.FC<SwissRulersProps> = ({
  activeSceneIndex,
  scrollProgress,
  onNavigate,
}) => {
  const active = SCENES[activeSceneIndex] ?? SCENES[0];
  const pct = Math.round(scrollProgress * 100);

  return (
    <>
      {/* Left vertical registration coordinate */}
      <aside
        className="hidden 2xl:flex fixed left-5 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-3 pointer-events-none select-none"
        aria-hidden="true"
      >
        <div className="reg-crosshair w-4 h-4" />
        <div className="h-24 w-px bg-[var(--rule-strong)]" />
        <div className="swiss-mono text-xs text-[var(--ink-muted)] [writing-mode:vertical-rl] rotate-180 tracking-widest">
          SPEC {active.code} / 07 · {active.label.toUpperCase()}
        </div>
        <div className="h-24 w-px bg-[var(--rule-strong)]" />
        <div className="swiss-mono text-xs font-semibold text-[var(--vermilion)]">{String(pct).padStart(2, '0')}%</div>
      </aside>

      {/* Right vertical dot scene jump rail */}
      <nav
        aria-label="Section index"
        className="hidden 2xl:flex fixed right-5 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-2.5"
      >
        {SCENES.map((scene, idx) => {
          const isCurrent = idx === activeSceneIndex;
          return (
            <button
              key={scene.id}
              type="button"
              onClick={() => onNavigate(scene.id)}
              title={`${scene.code} · ${scene.label}`}
              aria-label={`Jump to ${scene.label}`}
              className="group flex items-center justify-end gap-2 p-1 press-feedback"
            >
              <span
                className={`swiss-mono text-xs transition-opacity duration-150 ${
                  isCurrent
                    ? 'opacity-100 text-[var(--vermilion)] font-semibold'
                    : 'opacity-0 group-hover:opacity-100 text-[var(--ink-muted)]'
                }`}
              >
                {scene.code}
              </span>
              <span
                className={`block rounded-full transition-all duration-200 ${
                  isCurrent
                    ? 'w-2.5 h-2.5 bg-[var(--vermilion)]'
                    : 'w-2 h-2 bg-[var(--rule-strong)] group-hover:bg-[var(--ink)]'
                }`}
              />
            </button>
          );
        })}
      </nav>
    </>
  );
};
