import React, { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  GLYPH_SPECS,
  clamp01,
  computeTargetTransform,
  lerp,
  type StageRefs,
} from './SwissTypeStageShared';

export type { StageRefs };

const SwissTypeStageWebGL = lazy(() => import('./SwissTypeStageWebGL'));

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|basic render driver|mesa offscreen/i;

function detectHardwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const attrs: WebGLContextAttributes = {
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'high-performance',
    };
    const gl =
      (probe.getContext('webgl2', attrs) as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl', attrs) as WebGLRenderingContext | null);
    if (!gl) return false;

    const loseExt = gl.getExtension('WEBGL_lose_context');
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
      if (SOFTWARE_RENDERER_RE.test(renderer)) {
        loseExt?.loseContext();
        return false;
      }
    }

    loseExt?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const FINISH_PALETTE = {
  ink: { front: '#18181c', side: '#0b0b0d', rim: 'rgba(255,255,255,0.22)' },
  plaster: { front: '#e5dfd3', side: '#c2baa9', rim: 'rgba(255,255,255,0.65)' },
  vermilion: { front: '#e6391a', side: '#99220e', rim: 'rgba(255,214,204,0.45)' },
} as const;

const SPRITE_SIZE = 256;

function buildGlyphSprites(): HTMLCanvasElement[] {
  return GLYPH_SPECS.map((spec) => {
    const off = document.createElement('canvas');
    off.width = SPRITE_SIZE;
    off.height = SPRITE_SIZE;
    const octx = off.getContext('2d');
    if (!octx) return off;

    const palette = FINISH_PALETTE[spec.finish];
    const fontSize = 154;
    const depthSteps = Math.max(4, Math.min(8, Math.round(spec.depth * 14)));
    const stepX = (spec.heroPos[0] < 0 ? 1 : -1) * 2.2;
    const stepY = 2.6;

    octx.translate(SPRITE_SIZE * 0.5, SPRITE_SIZE * 0.5);
    octx.font =
      spec.font === 'serif'
        ? `700 ${fontSize}px "Instrument Serif", Georgia, serif`
        : `700 ${fontSize}px "DM Sans", system-ui, sans-serif`;
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';

    octx.fillStyle = palette.side;
    for (let d = depthSteps; d >= 1; d--) {
      octx.globalAlpha = 0.25 + (1 - d / (depthSteps + 1)) * 0.55;
      octx.fillText(spec.char, d * stepX, d * stepY);
    }

    octx.globalAlpha = spec.finish === 'plaster' ? 0.92 : 0.96;
    octx.fillStyle = palette.front;
    octx.fillText(spec.char, 0, 0);

    octx.strokeStyle = palette.rim;
    octx.lineWidth = Math.max(1.5, fontSize * 0.015);
    octx.strokeText(spec.char, -0.75, -0.75);

    return off;
  });
}

const Canvas2DFallback: React.FC<{ stageRefs: StageRefs }> = ({ stageRefs }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = 0;
    let time = 0;
    let isRunning = false;
    let disposed = false;

    let sprites = buildGlyphSprites();
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!disposed) {
          sprites = buildGlyphSprites();
        }
      });
    }

    const count = GLYPH_SPECS.length;
    const curState = GLYPH_SPECS.map((s) => ({
      x: s.heroPos[0],
      y: s.heroPos[1],
      z: s.heroPos[2],
      rz: s.heroRot[2],
      s: 0.9,
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (ts: number) => {
      if (!isRunning) return;
      const rawDelta = lastTs ? (ts - lastTs) * 0.001 : 0.016;
      lastTs = ts;
      const delta = Math.min(rawDelta, 0.05);

      const paused = stageRefs.motionPaused.current;
      if (!paused) time += delta;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const isMobile = w < 640;
      const isCompact = w < 1024;
      const spreadScale = isMobile ? 0.62 : isCompact ? 0.86 : 1.08;
      const pxPerUnit = Math.min(w / 14.5, h / 8.2);
      const cx = w * 0.5;
      const cy = h * 0.5;

      const p = stageRefs.scrollProgress.current;
      const mx = stageRefs.mouse.current.x;
      const my = stageRefs.mouse.current.y;
      const vel = stageRefs.scrollVelocity.current;
      const labWeightNorm = clamp01((stageRefs.labWeight.current - 200) / 700);
      const damp = 1 - Math.exp(-5.5 * delta);

      ctx.clearRect(0, 0, w, h);

      const drawOrder = GLYPH_SPECS.map((spec, i) => {
        const target = computeTargetTransform(
          spec,
          count,
          time,
          p,
          mx,
          my,
          vel,
          labWeightNorm,
          paused,
          isMobile,
          isCompact,
          spreadScale,
        );
        const st = curState[i];
        st.x = lerp(st.x, target.targetX, damp);
        st.y = lerp(st.y, target.targetY, damp);
        st.z = lerp(st.z, target.targetZ, damp);
        st.rz = lerp(st.rz, target.targetRz, damp);
        st.s = lerp(st.s, target.targetS, damp);
        return { spec, st, sprite: sprites[i] };
      }).sort((a, b) => a.st.z - b.st.z);

      for (const { spec, st, sprite } of drawOrder) {
        const persp = 12 / Math.max(4, 12 - st.z);
        const sx = cx + st.x * pxPerUnit * persp;
        const sy = cy - st.y * pxPerUnit * persp;
        const drawSize = Math.max(40, spec.size * pxPerUnit * st.s * persp * 1.96);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-st.rz);
        ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    const start = () => {
      if (isRunning || document.hidden) return;
      isRunning = true;
      lastTs = 0;
      rafId = requestAnimationFrame(draw);
    };

    const stop = () => {
      isRunning = false;
      cancelAnimationFrame(rafId);
    };

    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else start();
    };

    start();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
    };
  }, [stageRefs]);

  return (
    <canvas
      ref={canvasRef}
      data-stage-mode="canvas2d"
      className="fixed inset-0 z-0 h-full w-full pointer-events-none opacity-100 [contain:strict] transform-gpu"
      aria-hidden="true"
    />
  );
};

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const SwissTypeStage: React.FC<{ stageRefs: StageRefs }> = React.memo(({ stageRefs }) => {
  const [mountWebGL, setMountWebGL] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );

  // Paint lightweight Canvas2D immediately; defer the 1.5MB Three.js bundle until idle on hardware GPUs
  useEffect(() => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (!isDesktop || !detectHardwareWebGL()) return;

    let cancelled = false;
    let idleId: number | undefined;
    let timerId: number | undefined;
    const activate = () => {
      if (!cancelled) setMountWebGL(true);
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(activate, { timeout: 1200 });
    } else {
      timerId = window.setTimeout(activate, 450);
    }

    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => setIsTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const dpr = useMemo<[number, number]>(() => {
    const dprMax = typeof window !== 'undefined' && window.innerWidth < 768 ? 1 : 1.25;
    return [1, dprMax];
  }, []);

  if (!mountWebGL) {
    return <Canvas2DFallback stageRefs={stageRefs} />;
  }

  return (
    <div
      data-stage-mode="webgl"
      className="fixed inset-0 z-0 pointer-events-none opacity-100 [contain:strict] transform-gpu"
      aria-hidden="true"
    >
      <WebGLErrorBoundary fallback={<Canvas2DFallback stageRefs={stageRefs} />}>
        <Suspense fallback={<Canvas2DFallback stageRefs={stageRefs} />}>
          <SwissTypeStageWebGL
            stageRefs={stageRefs}
            dpr={dpr}
            isTabVisible={isTabVisible}
            onFallback={() => setMountWebGL(false)}
          />
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
});

SwissTypeStage.displayName = 'SwissTypeStage';
