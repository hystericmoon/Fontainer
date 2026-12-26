import React, { useCallback, useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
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

gsap.registerPlugin(ScrollTrigger);

export const App: React.FC = () => {
  const [motionPaused, setMotionPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [scrollProgressUi, setScrollProgressUi] = useState(0);

  // High-frequency refs shared with Three.js useFrame (zero React re-renders per frame)
  const scrollProgressRef = useRef(0);
  const scrollVelocityRef = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });
  const labWeightRef = useRef(600);
  const motionPausedRef = useRef(motionPaused);
  const lenisRef = useRef<Lenis | null>(null);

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

  // Lenis smooth scroll + ScrollTrigger sync (disabled when motionPaused is active)
  useEffect(() => {
    let lastScroll = window.scrollY;
    let rafId = 0;

    const updateProgress = (scrollY: number, velocity = 0) => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, scrollY / maxScroll));
      scrollProgressRef.current = progress;
      scrollVelocityRef.current = velocity;
      setScrollProgressUi(progress);
    };

    if (!motionPaused) {
      const lenis = new Lenis({
        duration: 1.05,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenisRef.current = lenis;

      lenis.on('scroll', (e: { scroll: number; velocity: number }) => {
        updateProgress(e.scroll, e.velocity);
        ScrollTrigger.update();
      });

      const tick = (time: number) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      updateProgress(window.scrollY, 0);

      return () => {
        gsap.ticker.remove(tick);
        lenis.destroy();
        lenisRef.current = null;
      };
    }

    // Native scroll listener when motion is paused
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const y = window.scrollY;
        const vel = y - lastScroll;
        lastScroll = y;
        updateProgress(y, vel);
      });
    };
    updateProgress(window.scrollY, 0);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, [motionPaused]);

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
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -20 });
    } else {
      target.scrollIntoView({ behavior: motionPaused ? 'auto' : 'smooth' });
    }
  }, [motionPaused]);

  const handleWeightChange = useCallback((wght: number) => {
    labWeightRef.current = wght;
  }, []);

  const stageRefs = {
    scrollProgress: scrollProgressRef,
    scrollVelocity: scrollVelocityRef,
    mouse: mouseRef,
    labWeight: labWeightRef,
    motionPaused: motionPausedRef,
  };

  return (
    <div className={`min-h-[100dvh] swiss-grid-bg relative ${motionPaused ? 'motion-paused' : ''}`}>
      {/* Fixed full-viewport 3D extruded typography stage */}
      <SwissTypeStage stageRefs={stageRefs} />

      {/* Persistent minimal Swiss navigation & scroll rulers */}
      <Navbar
        activeSceneIndex={activeSceneIndex}
        scrollProgress={scrollProgressUi}
        motionPaused={motionPaused}
        onToggleMotion={() => setMotionPaused((v) => !v)}
        onNavigate={handleNavigate}
      />
      <SwissRulers
        activeSceneIndex={activeSceneIndex}
        scrollProgress={scrollProgressUi}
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
