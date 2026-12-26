import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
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

const GlyphSwarm: React.FC<{ stageRefs: StageRefs }> = ({ stageRefs }) => {
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const timeRef = useRef(0);
  const { viewport } = useThree();
  const isCompact = viewport.width < 9.5;
  const isMobile = viewport.width < 6.0;
  const spreadScale = isMobile ? 0.62 : isCompact ? 0.86 : 1.08;

  const { geometries, materials } = useMemo(() => {
    const loader = new FontLoader();
    const sansFont = loader.parse(helvetikerBold as unknown as Parameters<FontLoader['parse']>[0]);
    const serifFont = loader.parse(gentilisBold as unknown as Parameters<FontLoader['parse']>[0]);

    const geos = GLYPH_SPECS.map((spec) => {
      const geo = new TextGeometry(spec.char, {
        font: spec.font === 'serif' ? serifFont : sansFont,
        size: spec.size,
        depth: spec.depth,
        curveSegments: 10,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.032,
        bevelOffset: 0,
        bevelSegments: 4,
      });
      geo.center();
      return geo;
    });

    const mats = {
      ink: new THREE.MeshPhysicalMaterial({
        color: '#17171A',
        roughness: 0.42,
        metalness: 0.12,
        clearcoat: 0.25,
        clearcoatRoughness: 0.4,
      }),
      plaster: new THREE.MeshPhysicalMaterial({
        color: '#E6E1D6',
        roughness: 0.72,
        metalness: 0.04,
      }),
      vermilion: new THREE.MeshPhysicalMaterial({
        color: '#E6391A',
        roughness: 0.34,
        metalness: 0.08,
        clearcoat: 0.35,
        clearcoatRoughness: 0.28,
      }),
    };

    return { geometries: geos, materials: mats };
  }, []);

  useEffect(() => {
    return () => {
      geometries.forEach((g) => g.dispose());
      materials.ink.dispose();
      materials.plaster.dispose();
      materials.vermilion.dispose();
    };
  }, [geometries, materials]);

  useFrame((_, rawDelta) => {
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

    // Smooth blend factors across the 7 cinematic acts
    const wCol = smoothstep(0.08, 0.22, p); // Hero -> Columns
    const wOs = smoothstep(0.26, 0.38, p); // Columns -> OS Engine
    const wOrbit = smoothstep(0.42, 0.54, p); // OS -> Cloud Orbit
    const wLab = smoothstep(0.58, 0.68, p); // Orbit -> Type Lab
    const wEco = smoothstep(0.73, 0.83, p); // Lab -> Ecosystem
    const wHalo = smoothstep(0.88, 0.96, p); // Ecosystem -> Launch Halo

    const count = GLYPH_SPECS.length;

    for (let i = 0; i < count; i++) {
      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      const spec = GLYPH_SPECS[i];

      const floatY = paused ? 0 : Math.sin(t * spec.speed + spec.phase) * 0.22;
      const floatX = paused ? 0 : Math.cos(t * spec.speed * 0.6 + spec.phase) * 0.1;

      // Push glyphs cleanly outside the center reading lane on all screens
      const outerBoostX = isMobile ? 1.38 : isCompact ? 1.24 : 1.16;
      // Scene 1: Hero swarm — dramatic outer framing with calm center reading lane
      let tx = spec.heroPos[0] * spreadScale * outerBoostX;
      let ty = spec.heroPos[1] * (isMobile ? 1.05 : isCompact ? 0.96 : 1.04);
      let tz = spec.heroPos[2] - (isMobile ? 1.4 : 0);
      // Keep top-left & center-left clear for the Hero headline on mobile/desktop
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

      // Scene 3: OS Engine right-flank focus (away from left heading copy)
      const osShiftX = spec.osPos[0] < 0 ? spec.osPos[0] * 1.22 : spec.osPos[0] * 1.16;
      tx = lerp(tx, osShiftX * spreadScale, wOs);
      ty = lerp(ty, spec.osPos[1], wOs);
      tz = lerp(tz, spec.osPos[2] - 0.8, wOs);
      s = lerp(s, isMobile ? 0.42 : isCompact ? 0.5 : 0.72, wOs);

      // Scene 4: 3D Elliptical Cloud Orbit
      const baseAngle = (spec.orbitIndex / count) * Math.PI * 2;
      const orbitAngle = baseAngle + (paused ? 0 : t * 0.22) + p * 6.5 + vel * 0.0005;
      const orbitRx = (isCompact ? 3.2 : 5.9);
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

      // Scene 6: Ecosystem corner framing (well clear of heading/subtitle)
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

      // Mouse parallax scaled by depth
      const depthFactor = 0.28 + Math.max(0, (tz + 4) / 6) * 0.48;
      const targetX = tx + floatX + mx * depthFactor * (paused ? 0.15 : 0.65);
      const targetY = ty + floatY - my * depthFactor * (paused ? 0.1 : 0.45);

      const damp = 1 - Math.exp(-5.5 * delta);
      mesh.position.x = lerp(mesh.position.x, targetX, damp);
      mesh.position.y = lerp(mesh.position.y, targetY, damp);
      mesh.position.z = lerp(mesh.position.z, tz, damp);

      mesh.rotation.x = lerp(mesh.rotation.x, rx + my * 0.14 + (paused ? 0 : Math.sin(t * 0.35 + spec.phase) * 0.08), damp);
      mesh.rotation.y = lerp(mesh.rotation.y, ry + mx * 0.18 + (paused ? 0 : Math.cos(t * 0.28 + spec.phase) * 0.1), damp);
      mesh.rotation.z = lerp(mesh.rotation.z, rz + (paused ? 0 : Math.sin(t * 0.24 + spec.phase) * 0.06), damp);

      const curScale = mesh.scale.x;
      const nextScale = lerp(curScale, s, damp);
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
          position={spec.heroPos}
          rotation={spec.heroRot}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
};

/* Clean Canvas2D extruded-glyph fallback when WebGL is unavailable */
const Canvas2DFallback: React.FC<{ stageRefs: StageRefs }> = ({ stageRefs }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const items = [
      { ch: 'A', x: 0.12, y: 0.22, s: 120, r: -0.2, c: '#17171A' },
      { ch: 'g', x: 0.88, y: 0.25, s: 130, r: 0.15, c: '#17171A' },
      { ch: '&', x: 0.82, y: 0.72, s: 145, r: -0.18, c: '#E6391A' },
      { ch: 'F', x: 0.14, y: 0.76, s: 112, r: 0.14, c: '#E6391A' },
      { ch: '§', x: 0.92, y: 0.5, s: 94, r: 0.24, c: '#D6D0C4' },
      { ch: 'Q', x: 0.08, y: 0.5, s: 96, r: -0.16, c: '#D6D0C4' },
    ];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (ts: number) => {
      const t = stageRefs.motionPaused.current ? 0 : ts * 0.001;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      const mx = stageRefs.mouse.current.x;
      const my = stageRefs.mouse.current.y;
      const p = stageRefs.scrollProgress.current;

      items.forEach((it, idx) => {
        const px = it.x * w + mx * 22;
        const py = it.y * h + Math.sin(t * 0.7 + idx) * 10 - (p - 0.5) * 60 + my * 16;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(it.r + mx * 0.06);
        ctx.font = `800 ${it.s}px "Instrument Serif", Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let d = 5; d >= 1; d--) {
          ctx.fillStyle = `rgba(20,20,22,${0.04 + d * 0.02})`;
          ctx.fillText(it.ch, d * 2, d * 2.5);
        }
        ctx.fillStyle = it.c;
        ctx.globalAlpha = 0.85;
        ctx.fillText(it.ch, 0, 0);
        ctx.restore();
      });

      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [stageRefs]);

  return <canvas ref={canvasRef} className="fixed inset-0 h-full w-full pointer-events-none" aria-hidden="true" />;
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

export const SwissTypeStage: React.FC<{ stageRefs: StageRefs }> = ({ stageRefs }) => {
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) setWebglReady(false);
    } catch {
      setWebglReady(false);
    }
  }, []);

  if (!webglReady) {
    return <Canvas2DFallback stageRefs={stageRefs} />;
  }

  const dprMax = typeof window !== 'undefined' && window.innerWidth < 768 ? 1.5 : 2;

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none opacity-65 sm:opacity-80 lg:opacity-95"
      aria-hidden="true"
    >
      <WebGLErrorBoundary fallback={<Canvas2DFallback stageRefs={stageRefs} />}>
        <Canvas
          dpr={[1, dprMax]}
          shadows="percentage"
          camera={{ position: [0, 0, 12], fov: 38, near: 0.1, far: 60 }}
          gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setWebglReady(false);
            });
          }}
        >
          <ambientLight intensity={0.78} color="#fffcf5" />
          <directionalLight
            position={[7, 9, 10]}
            intensity={2.1}
            color="#fffaf0"
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-radius={4}
          />
          <directionalLight position={[-8, -4, 5]} intensity={0.65} color="#f5e7d8" />
          <pointLight position={[5, -2, 4]} intensity={1.1} color="#e6391a" distance={16} />

          {/* Procedural studio softboxes (zero external HDR fetch) */}
          <Environment resolution={256} frames={1}>
            <Lightformer
              form="rect"
              intensity={2.2}
              position={[0, 8, 4]}
              rotation={[Math.PI / 2.2, 0, 0]}
              scale={[16, 6, 1]}
              color="#fffcf4"
            />
            <Lightformer
              form="rect"
              intensity={1.6}
              position={[-9, 3, 2]}
              rotation={[0, Math.PI / 2.4, 0]}
              scale={[10, 6, 1]}
              color="#f3efe6"
            />
            <Lightformer
              form="circle"
              intensity={2.0}
              position={[8, -2, 6]}
              rotation={[0, -Math.PI / 3, 0]}
              scale={5}
              color="#ffd6cc"
            />
          </Environment>

          <GlyphSwarm stageRefs={stageRefs} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
};
