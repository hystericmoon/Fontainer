import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SCENES } from './data/fontainerData';
import { SwissTypeStage } from './scene/SwissTypeStage';
import { Navbar } from './components/Navbar';
import { SwissRulers } from './components/SwissRulers';
import { HeroSection } from './components/HeroSection';
import { WorkspaceSection } from './components/WorkspaceSection';
import { OsEngineSection } from './components/OsEngineSection';
import { CloudHubSection } from './components/CloudHubSection';
import { TypeLabSection } from './components/TypeLabSection';
import { EcosystemSection } from './components/EcosystemSection';
import { LaunchDockSection } from './components/LaunchDockSection';

export const App: React.FC = () => {
  const [motionPaused, setMotionPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);

  // High-frequency refs shared with Three.js useFrame & DOM readouts (zero React re-renders per frame)
  const scrollProgressRef = useRef(0);
  const scrollVelocityRef = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });
  const labWeightRef = useRef(600);
  const motionPausedRef = useRef(motionPaused);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const scrollPctRef = useRef<HTMLDivElement | null>(null);
  const lastPctRef = useRef(-1);

  useEffect(() => {
    motionPausedRef.current = motionPaused;
  }, [motionPaused]);

  // Listen to OS reduced-motion preference changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setMotionPaused(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Pointer parallax listener
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onLeave = () => {
      mouseRef.current.x = 0;
      mouseRef.current.y = 0;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  // Native compositor-threaded scroll listener (zero wheel hijacking, zero idle rAF)
  useEffect(() => {
    let maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    let lastScroll = window.scrollY;
    let lastTime = performance.now();
    let velResetTimer = 0;

    const supportsScrollTimeline =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline', 'scroll()');

    const updateProgress = (scrollY: number, velocity = 0) => {
      const progress = Math.max(0, Math.min(1, scrollY / maxScroll));
      scrollProgressRef.current = progress;
      scrollVelocityRef.current = velocity;

      const pct = Math.round(progress * 100);
      if (pct !== lastPctRef.current) {
        lastPctRef.current = pct;
        if (scrollPctRef.current) {
          scrollPctRef.current.textContent = `${String(pct).padStart(2, '0')}%`;
        }
      }

      if (!supportsScrollTimeline && progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.max(0.01, progress)})`;
      }
    };

    const onResize = () => {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      updateProgress(window.scrollY, 0);
    };

    const onScroll = () => {
      const now = performance.now();
      const y = window.scrollY;
      const dt = Math.max(8, now - lastTime);
      const velocity = ((y - lastScroll) / dt) * 16;
      lastScroll = y;
      lastTime = now;
      updateProgress(y, velocity);

      window.clearTimeout(velResetTimer);
      velResetTimer = window.setTimeout(() => {
        scrollVelocityRef.current = 0;
      }, 120);
    };

    updateProgress(window.scrollY, 0);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.clearTimeout(velResetTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Track which of the 7 scenes is currently centered
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = SCENES.findIndex((s) => s.id === entry.target.id);
            if (idx !== -1) setActiveSceneIndex(idx);
          }
        });
      },
      { rootMargin: '-40% 0px -45% 0px', threshold: 0.01 },
    );

    SCENES.forEach((scene) => {
      const el = document.getElementById(scene.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const handleNavigate = useCallback((sectionId: string) => {
    const target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({ behavior: motionPaused ? 'auto' : 'smooth', block: 'start' });
  }, [motionPaused]);

  const handleWeightChange = useCallback((wght: number) => {
    labWeightRef.current = wght;
  }, []);

  const stageRefs = useMemo(
    () => ({
      scrollProgress: scrollProgressRef,
      scrollVelocity: scrollVelocityRef,
      mouse: mouseRef,
      labWeight: labWeightRef,
      motionPaused: motionPausedRef,
    }),
    [],
  );

  return (
    <div className={`min-h-[100dvh] swiss-grid-bg relative ${motionPaused ? 'motion-paused' : ''}`}>
      {/* Fixed full-viewport 3D extruded typography stage */}
      <SwissTypeStage stageRefs={stageRefs} />

      {/* Persistent minimal Swiss navigation & scroll rulers */}
      <Navbar
        activeSceneIndex={activeSceneIndex}
        progressBarRef={progressBarRef}
        motionPaused={motionPaused}
        onToggleMotion={() => setMotionPaused((v) => !v)}
        onNavigate={handleNavigate}
      />
      <SwissRulers
        activeSceneIndex={activeSceneIndex}
        scrollPctRef={scrollPctRef}
        onNavigate={handleNavigate}
      />

      {/* 7 Cinematic Scroll Acts */}
      <main className="relative z-10">
        <HeroSection onExplore={() => handleNavigate('workspace')} motionPaused={motionPaused} />
        <WorkspaceSection motionPaused={motionPaused} />
        <OsEngineSection motionPaused={motionPaused} />
        <CloudHubSection />
        <TypeLabSection onWeightChange={handleWeightChange} />
        <EcosystemSection />
        <LaunchDockSection />
      </main>
    </div>
  );
};
