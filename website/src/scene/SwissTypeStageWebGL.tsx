import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import helvetikerBold from 'three/examples/fonts/helvetiker_bold.typeface.json';
import gentilisBold from 'three/examples/fonts/gentilis_bold.typeface.json';
import {
  GLYPH_SPECS,
  clamp01,
  computeTargetTransform,
  lerp,
  type StageRefs,
} from './SwissTypeStageShared';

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

interface SwissTypeStageWebGLProps {
  stageRefs: StageRefs;
  dpr: [number, number];
  isTabVisible: boolean;
  onFallback: () => void;
}

const SwissTypeStageWebGL: React.FC<SwissTypeStageWebGLProps> = ({
  stageRefs,
  dpr,
  isTabVisible,
  onFallback,
}) => {
  return (
    <Canvas
      dpr={dpr}
      frameloop={isTabVisible ? 'always' : 'never'}
      camera={CAMERA_CONFIG}
      gl={GL_CONFIG}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onFallback();
        });
      }}
    >
      <ambientLight intensity={0.72} color="#fffcf5" />
      <hemisphereLight args={['#fffdf8', '#d8d0c2', 0.95]} />
      <directionalLight position={[7, 9, 10]} intensity={2.1} color="#fffaf0" />
      <directionalLight position={[-8, -4, 6]} intensity={0.85} color="#f5e7d8" />
      <pointLight position={[5, -2, 5]} intensity={1.4} color="#e6391a" distance={18} />

      <GlyphSwarm stageRefs={stageRefs} onSlowWebGL={onFallback} />
    </Canvas>
  );
};

export default SwissTypeStageWebGL;
