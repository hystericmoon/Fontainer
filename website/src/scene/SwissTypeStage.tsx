import React, { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import helvetikerBold from 'three/examples/fonts/helvetiker_bold.typeface.json';
import gentilisBold from 'three/examples/fonts/gentilis_bold.typeface.json';

export interface StageRefs {
  scrollProgress: React.MutableRefObject<number>;
  scrollVelocity: React.MutableRefObject<number>;
  mouse: React.MutableRefObject<{ x: number; y: number }>;
  labWeight: React.MutableRefObject<number>;
  motionPaused: React.MutableRefObject<boolean>;
}

interface GlyphSpec {
  char: string;
  font: 'sans' | 'serif';
  finish: 'ink' | 'plaster' | 'vermilion';
  size: number;
  depth: number;
  heroPos: [number, number, number];
  heroRot: [number, number, number];
  columnPos: [number, number, number];
  osPos: [number, number, number];
  orbitIndex: number;
  ecoPos: [number, number, number];
  haloAngle: number;
  haloRadius: number;
  speed: number;
  phase: number;
  isLabHero?: boolean;
}

const GLYPH_SPECS: GlyphSpec[] = [
  {
    char: 'A',
    font: 'sans',
    finish: 'ink',
    size: 1.55,
    depth: 0.42,
    heroPos: [-4.9, 1.9, -1.0],
    heroRot: [0.18, 0.42, -0.14],
    columnPos: [-5.8, 2.2, -1.4],
    osPos: [-6.8, 3.2, -3.4],
    orbitIndex: 0,
    ecoPos: [-5.8, 2.5, -2.2],
    haloAngle: 0.15,
    haloRadius: 6.1,
    speed: 0.6,
    phase: 0.0,
  },
  {
    char: 'g',
    font: 'serif',
    finish: 'ink',
    size: 1.75,
    depth: 0.44,
    heroPos: [4.6, 1.5, -0.6],
    heroRot: [-0.14, -0.45, 0.12],
    columnPos: [5.9, 1.9, -1.2],
    osPos: [4.7, 1.4, -1.0],
    orbitIndex: 1,
    ecoPos: [5.9, 2.1, -1.6],
    haloAngle: 0.6,
    haloRadius: 6.4,
    speed: 0.72,
    phase: 1.1,
  },
  {
    char: '&',
    font: 'serif',
    finish: 'vermilion',
    size: 1.9,
    depth: 0.46,
    heroPos: [3.2, -1.7, 0.4],
    heroRot: [0.12, -0.35, -0.16],
    columnPos: [5.8, -2.1, -0.8],
    osPos: [4.4, -1.3, 0.1],
    orbitIndex: 2,
    ecoPos: [5.7, -2.0, -1.2],
    haloAngle: 1.15,
    haloRadius: 5.9,
    speed: 0.55,
    phase: 2.2,
    isLabHero: true,
  },
  {
    char: 'F',
    font: 'sans',
    finish: 'vermilion',
    size: 1.35,
    depth: 0.36,
    heroPos: [-3.9, -2.0, 0.2],
    heroRot: [-0.1, 0.38, 0.15],
    columnPos: [-5.9, -2.2, -0.9],
    osPos: [5.2, 0.1, -1.6],
    orbitIndex: 3,
    ecoPos: [-5.6, -2.4, -1.4],
    haloAngle: 1.65,
    haloRadius: 6.2,
    speed: 0.8,
    phase: 3.0,
  },
  {
    char: '§',
    font: 'serif',
    finish: 'plaster',
    size: 1.45,
    depth: 0.38,
    heroPos: [5.6, -0.2, -2.1],
    heroRot: [0.22, -0.2, 0.2],
    columnPos: [6.4, 0.0, -2.6],
    osPos: [6.3, -2.4, -2.6],
    orbitIndex: 4,
    ecoPos: [6.4, 0.2, -3.1],
    haloAngle: 2.15,
    haloRadius: 6.6,
    speed: 0.5,
    phase: 3.9,
  },
  {
    char: 'Q',
    font: 'serif',
    finish: 'plaster',
    size: 1.4,
    depth: 0.38,
    heroPos: [-5.8, -0.3, -2.3],
    heroRot: [-0.2, 0.3, -0.18],
    columnPos: [-6.4, 0.1, -2.7],
    osPos: [-6.2, -0.8, -2.8],
    orbitIndex: 5,
    ecoPos: [-6.5, -0.2, -3.2],
    haloAngle: 2.65,
    haloRadius: 6.5,
    speed: 0.65,
    phase: 4.7,
  },
  {
    char: 'R',
    font: 'sans',
    finish: 'ink',
    size: 1.15,
    depth: 0.3,
    heroPos: [1.6, 2.75, -2.2],
    heroRot: [0.16, -0.28, 0.1],
    columnPos: [6.0, 3.2, -3.0],
    osPos: [-4.9, 3.1, -3.2],
    orbitIndex: 6,
    ecoPos: [3.2, 3.4, -3.4],
    haloAngle: 3.15,
    haloRadius: 6.0,
    speed: 0.78,
    phase: 5.2,
  },
  {
    char: '0',
    font: 'sans',
    finish: 'plaster',
    size: 1.05,
    depth: 0.28,
    heroPos: [-1.5, 2.8, -2.6],
    heroRot: [-0.12, 0.22, -0.12],
    columnPos: [-6.1, 3.2, -3.0],
    osPos: [3.1, 3.0, -3.4],
    orbitIndex: 7,
    ecoPos: [-2.8, 3.3, -3.5],
    haloAngle: 3.6,
    haloRadius: 6.3,
    speed: 0.68,
    phase: 0.6,
  },
  {
    char: '1',
    font: 'sans',
    finish: 'ink',
    size: 0.95,
    depth: 0.26,
    heroPos: [0.8, -2.65, -2.4],
    heroRot: [0.1, 0.18, 0.22],
    columnPos: [6.1, -3.2, -3.0],
    osPos: [-3.4, -3.2, -3.5],
    orbitIndex: 8,
    ecoPos: [2.6, -3.2, -3.4],
    haloAngle: 4.05,
    haloRadius: 6.1,
    speed: 0.9,
    phase: 1.7,
  },
  {
    char: 'f',
    font: 'serif',
    finish: 'ink',
    size: 1.25,
    depth: 0.3,
    heroPos: [-2.1, -2.8, -2.7],
    heroRot: [0.24, -0.2, -0.18],
    columnPos: [-6.2, -3.2, -3.1],
    osPos: [2.2, -3.1, -3.4],
    orbitIndex: 9,
    ecoPos: [-2.9, -3.3, -3.2],
    haloAngle: 4.5,
    haloRadius: 6.4,
    speed: 0.62,
    phase: 2.8,
  },
  {
    char: 'i',
    font: 'serif',
    finish: 'plaster',
    size: 1.15,
    depth: 0.28,
    heroPos: [5.2, 2.8, -3.0],
    heroRot: [-0.2, -0.3, 0.14],
    columnPos: [6.6, 2.8, -3.5],
    osPos: [6.2, 2.8, -3.4],
    orbitIndex: 10,
    ecoPos: [6.2, 3.0, -3.4],
    haloAngle: 4.95,
    haloRadius: 6.2,
    speed: 0.74,
    phase: 3.5,
  },
  {
    char: 'S',
    font: 'sans',
    finish: 'plaster',
    size: 1.1,
    depth: 0.28,
    heroPos: [-5.3, 2.9, -3.1],
    heroRot: [0.15, 0.25, -0.22],
    columnPos: [-6.7, 2.9, -3.6],
    osPos: [-6.4, 2.9, -3.6],
    orbitIndex: 11,
    ecoPos: [-6.3, 2.8, -3.5],
    haloAngle: 5.4,
    haloRadius: 6.3,
    speed: 0.58,
    phase: 4.2,
  },
  {
    char: '7',
    font: 'sans',
    finish: 'ink',
    size: 0.9,
    depth: 0.24,
    heroPos: [2.8, 0.5, -3.6],
    heroRot: [0.1, -0.4, 0.18],
    columnPos: [6.5, -1.0, -3.6],
    osPos: [5.8, -1.1, -3.4],
    orbitIndex: 12,
    ecoPos: [6.0, -0.9, -3.7],
    haloAngle: 5.8,
    haloRadius: 6.6,
    speed: 0.86,
    phase: 5.0,
  },
  {
    char: '2',
    font: 'serif',
    finish: 'plaster',
    size: 0.95,
    depth: 0.26,
    heroPos: [-2.4, 0.6, -3.7],
    heroRot: [-0.14, 0.35, -0.15],
    columnPos: [-6.6, -1.1, -3.6],
    osPos: [-5.9, 1.3, -3.6],
    orbitIndex: 13,
    ecoPos: [-6.0, 1.0, -3.6],
    haloAngle: 6.1,
    haloRadius: 6.5,
    speed: 0.7,
    phase: 5.9,
  },
];

const CAMERA_CONFIG = {
  position: [0, 0, 12] as [number, number, number],
  fov: 38,
  near: 0.1,
  far: 60,
};

const GL_CONFIG = {
  alpha: true,
  antialias: true,
  powerPreference: 'high-performance' as const,
  failIfMajorPerformanceCaveat: true,
  depth: true,
  stencil: false,
};

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|basic render driver|mesa offscreen/i;

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/* Lazy module-level singleton cache so React 19 StrictMode never disposes shared assets */
interface GlyphAssets {
  geometries: TextGeometry[];
  materials: {
    ink: THREE.MeshStandardMaterial;
    plaster: THREE.MeshStandardMaterial;
    vermilion: THREE.MeshStandardMaterial;
  };
}

let cachedGlyphAssets: GlyphAssets | null = null;

function getGlyphAssets(): GlyphAssets {
  if (cachedGlyphAssets) return cachedGlyphAssets;

  const loader = new FontLoader();
  const sansFont = loader.parse(helvetikerBold as unknown as Parameters<FontLoader['parse']>[0]);
  const serifFont = loader.parse(gentilisBold as unknown as Parameters<FontLoader['parse']>[0]);

  const geometries = GLYPH_SPECS.map((spec) => {
    const geo = new TextGeometry(spec.char, {
      font: spec.font === 'serif' ? serifFont : sansFont,
      size: spec.size,
      depth: spec.depth,
      curveSegments: 4,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.03,
      bevelOffset: 0,
      bevelSegments: 1,
    });
    geo.center();
    return geo;
  });

  const materials = {
    ink: new THREE.MeshStandardMaterial({
      color: '#18181c',
      roughness: 0.36,
      metalness: 0.16,
    }),
    plaster: new THREE.MeshStandardMaterial({
      color: '#e5dfd3',
      roughness: 0.74,
      metalness: 0.04,
    }),
    vermilion: new THREE.MeshStandardMaterial({
      color: '#e6391a',
      roughness: 0.3,
      metalness: 0.1,
      emissive: '#3a0b03',
      emissiveIntensity: 0.2,
    }),
  };

  cachedGlyphAssets = { geometries, materials };
  return cachedGlyphAssets;
}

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

function computeTargetTransform(
  spec: GlyphSpec,
  count: number,
  t: number,
  p: number,
  mx: number,
  my: number,
  vel: number,
  labWeightNorm: number,
  paused: boolean,
  isMobile: boolean,
  isCompact: boolean,
  spreadScale: number,
) {
  const wCol = smoothstep(0.08, 0.22, p);
  const wOs = smoothstep(0.26, 0.38, p);
  const wOrbit = smoothstep(0.42, 0.54, p);
  const wLab = smoothstep(0.58, 0.68, p);
  const wEco = smoothstep(0.73, 0.83, p);
  const wHalo = smoothstep(0.88, 0.96, p);

  const floatY = paused ? 0 : Math.sin(t * spec.speed + spec.phase) * 0.22;
  const floatX = paused ? 0 : Math.cos(t * spec.speed * 0.6 + spec.phase) * 0.1;

  // Scene 1: Hero swarm — dramatic outer framing with calm center reading lane
  const outerBoostX = isMobile ? 1.38 : isCompact ? 1.24 : 1.16;
  let tx = spec.heroPos[0] * spreadScale * outerBoostX;
  let ty = spec.heroPos[1] * (isMobile ? 1.05 : isCompact ? 0.96 : 1.04);
  let tz = spec.heroPos[2] - (isMobile ? 1.4 : 0);
  if (tx < -0.5 && tx > -4.6 && ty > -1.4 && ty < 2.6) {
    tx = Math.min(tx, isMobile ? -2.95 : -5.6);
  }
  if (isMobile && Math.abs(tx) < 2.15 && ty > -1.8 && ty < 2.4) {
    tx = tx >= 0 ? 2.55 : -2.55;
  }
  let rx = spec.heroRot[0];
  let ry = spec.heroRot[1];
  let rz = spec.heroRot[2];
  let s = isMobile ? 0.52 : isCompact ? 0.68 : 0.96;

  // Scene 2: Architectural flanking columns (wide perimeter)
  tx = lerp(tx, spec.columnPos[0] * spreadScale * (isMobile ? 1.2 : 1.12), wCol);
  ty = lerp(ty, spec.columnPos[1], wCol);
  tz = lerp(tz, spec.columnPos[2] - 0.6, wCol);
  rx = lerp(rx, 0.06, wCol);
  ry = lerp(ry, spec.columnPos[0] > 0 ? -0.35 : 0.35, wCol);
  rz = lerp(rz, 0, wCol);
  s = lerp(s, isMobile ? 0.45 : isCompact ? 0.56 : 0.8, wCol);

  // Scene 3: OS Engine right-flank focus
  const osShiftX = spec.osPos[0] < 0 ? spec.osPos[0] * 1.22 : spec.osPos[0] * 1.16;
  tx = lerp(tx, osShiftX * spreadScale, wOs);
  ty = lerp(ty, spec.osPos[1], wOs);
  tz = lerp(tz, spec.osPos[2] - 0.8, wOs);
  s = lerp(s, isMobile ? 0.42 : isCompact ? 0.5 : 0.72, wOs);

  // Scene 4: 3D Elliptical Cloud Orbit
  const baseAngle = (spec.orbitIndex / count) * Math.PI * 2;
  const orbitAngle = baseAngle + (paused ? 0 : t * 0.22) + p * 6.5 + vel * 0.0005;
  const orbitRx = isCompact ? 3.2 : 5.9;
  const orbitRz = 3.2;
  const ox = Math.cos(orbitAngle) * orbitRx;
  const oy = Math.sin(orbitAngle) * 2.15 + Math.sin(orbitAngle * 2) * 0.35;
  const oz = Math.sin(orbitAngle) * orbitRz - 2.6;
  tx = lerp(tx, ox, wOrbit);
  ty = lerp(ty, oy, wOrbit);
  tz = lerp(tz, oz, wOrbit);
  ry = lerp(ry, -orbitAngle * 0.35, wOrbit);
  s = lerp(s, isCompact ? 0.5 : 0.72, wOrbit);

  // Scene 5: Monumental Lab glyph + cleared stage
  if (spec.isLabHero) {
    tx = lerp(tx, isCompact ? 0 : 4.2, wLab);
    ty = lerp(ty, isCompact ? 2.5 : -0.2, wLab);
    tz = lerp(tz, -0.4, wLab);
    rx = lerp(rx, -0.08 + my * 0.16, wLab);
    ry = lerp(ry, -0.28 + labWeightNorm * 0.75 + mx * 0.25, wLab);
    rz = lerp(rz, -0.08, wLab);
    s = lerp(s, (isCompact ? 0.8 : 1.38) * (0.88 + labWeightNorm * 0.32), wLab);
  } else {
    tx = lerp(tx, ox * 1.45, wLab);
    ty = lerp(ty, oy * 1.35, wLab);
    tz = lerp(tz, -4.6, wLab);
    s = lerp(s, isCompact ? 0.35 : 0.52, wLab);
  }

  // Scene 6: Ecosystem corner framing
  tx = lerp(tx, spec.ecoPos[0] * spreadScale * 1.16, wEco);
  ty = lerp(ty, spec.ecoPos[1], wEco);
  tz = lerp(tz, spec.ecoPos[2] - 0.8, wEco);
  s = lerp(s, isMobile ? 0.4 : isCompact ? 0.48 : 0.68, wEco);

  // Scene 7: Grand Launch Dock halo
  const hx = Math.cos(spec.haloAngle + (paused ? 0 : t * 0.08)) * spec.haloRadius * (isCompact ? 0.58 : 1);
  const hy = Math.sin(spec.haloAngle + (paused ? 0 : t * 0.08)) * (isCompact ? 3.2 : 3.55);
  tx = lerp(tx, hx, wHalo);
  ty = lerp(ty, hy, wHalo);
  tz = lerp(tz, -2.0, wHalo);
  ry = lerp(ry, -Math.cos(spec.haloAngle) * 0.32, wHalo);
  s = lerp(s, isCompact ? 0.58 : 0.85, wHalo);

  const depthFactor = 0.28 + Math.max(0, (tz + 4) / 6) * 0.48;
  return {
    targetX: tx + floatX + mx * depthFactor * (paused ? 0.15 : 0.65),
    targetY: ty + floatY - my * depthFactor * (paused ? 0.1 : 0.45),
    targetZ: tz,
    targetRx: rx + my * 0.14 + (paused ? 0 : Math.sin(t * 0.35 + spec.phase) * 0.08),
    targetRy: ry + mx * 0.18 + (paused ? 0 : Math.cos(t * 0.28 + spec.phase) * 0.1),
    targetRz: rz + (paused ? 0 : Math.sin(t * 0.24 + spec.phase) * 0.06),
    targetS: s,
  };
}

const GlyphSwarm: React.FC<{ stageRefs: StageRefs; onSlowWebGL: () => void }> = ({
  stageRefs,
  onSlowWebGL,
}) => {
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const timeRef = useRef(0);
  const elapsedRef = useRef(0);
  const windowFramesRef = useRef(0);
  const windowTimeRef = useRef(0);
  const trippedRef = useRef(false);
  const { viewport } = useThree();
  const isCompact = viewport.width < 9.5;
  const isMobile = viewport.width < 6.0;
  const spreadScale = isMobile ? 0.62 : isCompact ? 0.86 : 1.08;

  const { geometries, materials } = useMemo(() => getGlyphAssets(), []);

  // Initialize mesh transforms once so no React re-render can reset positions
  useLayoutEffect(() => {
    for (let i = 0; i < GLYPH_SPECS.length; i++) {
      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      const spec = GLYPH_SPECS[i];
      mesh.position.set(spec.heroPos[0], spec.heroPos[1], spec.heroPos[2]);
      mesh.rotation.set(spec.heroRot[0], spec.heroRot[1], spec.heroRot[2]);
      mesh.scale.setScalar(isMobile ? 0.52 : isCompact ? 0.68 : 0.96);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, rawDelta) => {
    if (!document.hidden && !trippedRef.current) {
      elapsedRef.current += rawDelta;
      if (elapsedRef.current > 1.5) {
        windowFramesRef.current += 1;
        windowTimeRef.current += rawDelta;
        if (windowTimeRef.current >= 1.5) {
          const avgFrameTime = windowTimeRef.current / windowFramesRef.current;
          windowFramesRef.current = 0;
          windowTimeRef.current = 0;
          if (avgFrameTime > 0.045) {
            trippedRef.current = true;
            onSlowWebGL();
            return;
          }
        }
      }
    }

    const delta = Math.min(rawDelta, 0.05);
    const paused = stageRefs.motionPaused.current;
    if (!paused) {
      timeRef.current += delta;
    }
    const t = timeRef.current;
    const p = stageRefs.scrollProgress.current;
    const mx = stageRefs.mouse.current.x;
    const my = stageRefs.mouse.current.y;
    const vel = stageRefs.scrollVelocity.current;
    const labWeightNorm = clamp01((stageRefs.labWeight.current - 200) / 700);
    const count = GLYPH_SPECS.length;
    const damp = 1 - Math.exp(-5.5 * delta);

    for (let i = 0; i < count; i++) {
      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      const target = computeTargetTransform(
        GLYPH_SPECS[i],
        count,
        t,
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

      mesh.position.x = lerp(mesh.position.x, target.targetX, damp);
      mesh.position.y = lerp(mesh.position.y, target.targetY, damp);
      mesh.position.z = lerp(mesh.position.z, target.targetZ, damp);

      mesh.rotation.x = lerp(mesh.rotation.x, target.targetRx, damp);
      mesh.rotation.y = lerp(mesh.rotation.y, target.targetRy, damp);
      mesh.rotation.z = lerp(mesh.rotation.z, target.targetRz, damp);

      const nextScale = lerp(mesh.scale.x, target.targetS, damp);
      mesh.scale.setScalar(nextScale);
    }
  });

  return (
    <group>
      {GLYPH_SPECS.map((spec, idx) => (
        <mesh
          key={spec.char + idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          geometry={geometries[idx]}
          material={materials[spec.finish]}
        />
      ))}
    </group>
  );
};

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

    // Extruded 3D side layers baked once
    octx.fillStyle = palette.side;
    for (let d = depthSteps; d >= 1; d--) {
      octx.globalAlpha = 0.25 + (1 - d / (depthSteps + 1)) * 0.55;
      octx.fillText(spec.char, d * stepX, d * stepY);
    }

    // Front face
    octx.globalAlpha = spec.finish === 'plaster' ? 0.92 : 0.96;
    octx.fillStyle = palette.front;
    octx.fillText(spec.char, 0, 0);

    // Subtle rim highlight
    octx.strokeStyle = palette.rim;
    octx.lineWidth = Math.max(1.5, fontSize * 0.015);
    octx.strokeText(spec.char, -0.75, -0.75);

    return off;
  });
}

/* Smooth 60fps sprite-cached Canvas2D extruded-glyph fallback (zero per-frame glyph-atlas churn) */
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

      // Update positions and sort back-to-front by Z depth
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
  const [webglReady, setWebglReady] = useState<boolean>(() => detectHardwareWebGL());
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );

  useEffect(() => {
    const onVisibility = () => setIsTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const dpr = useMemo<[number, number]>(() => {
    const dprMax = typeof window !== 'undefined' && window.innerWidth < 768 ? 1 : 1.25;
    return [1, dprMax];
  }, []);

  if (!webglReady) {
    return <Canvas2DFallback stageRefs={stageRefs} />;
  }

  return (
    <div
      data-stage-mode="webgl"
      className="fixed inset-0 z-0 pointer-events-none opacity-100 [contain:strict] transform-gpu"
      aria-hidden="true"
    >
      <WebGLErrorBoundary fallback={<Canvas2DFallback stageRefs={stageRefs} />}>
        <Canvas
          dpr={dpr}
          frameloop={isTabVisible ? 'always' : 'never'}
          camera={CAMERA_CONFIG}
          gl={GL_CONFIG}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setWebglReady(false);
            });
          }}
        >
          <ambientLight intensity={0.72} color="#fffcf5" />
          <hemisphereLight args={['#fffdf8', '#d8d0c2', 0.95]} />
          <directionalLight position={[7, 9, 10]} intensity={2.1} color="#fffaf0" />
          <directionalLight position={[-8, -4, 6]} intensity={0.85} color="#f5e7d8" />
          <pointLight position={[5, -2, 5]} intensity={1.4} color="#e6391a" distance={18} />

          <GlyphSwarm stageRefs={stageRefs} onSlowWebGL={() => setWebglReady(false)} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
});

SwissTypeStage.displayName = 'SwissTypeStage';
