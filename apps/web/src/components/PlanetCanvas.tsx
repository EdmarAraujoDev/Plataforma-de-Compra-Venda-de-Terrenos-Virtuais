import { type ComponentRef, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import { cellToLatLng } from 'h3-js';
import * as THREE from 'three';
import type { LandPlot } from '@virtual-planet/shared';
import { latLngToVector3 } from '../utils/geo';
import { H3PlanetGrid, type GridFilters, type GridViewMode } from './H3PlanetGrid';

export interface PlanetCanvasProps {
  viewMode: GridViewMode;
  filters: GridFilters;
  soldPlots: Map<string, LandPlot>;
  hoveredH3: string | null;
  selectedH3: string | null;
  focusH3Index: string | null;
  onFocusComplete?: () => void;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onGridReady?: (totalCells: number) => void;
  onFilteredCountChange?: (count: number) => void;
}

const atmosphereVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const atmosphereFragmentShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float intensity = pow(0.62 - dot(vNormal, vViewDir), 3.2);
    gl_FragColor = vec4(0.18, 0.68, 0.98, 1.0) * max(intensity, 0.0) * 0.75;
  }
`;

function PlanetCore() {
  const atmosphereMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: atmosphereVertexShader,
        fragmentShader: atmosphereFragmentShader,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  return (
    <group>
      {/* Esfera base oceânica (raio 2) */}
      <mesh>
        <sphereGeometry args={[2, 64, 64]} />
        <meshStandardMaterial
          color="#071630"
          roughness={0.78}
          metalness={0.28}
        />
      </mesh>

      {/* Halo atmosférico sutil */}
      <mesh material={atmosphereMaterial}>
        <sphereGeometry args={[2.22, 64, 64]} />
      </mesh>
    </group>
  );
}

interface OrbitalCameraRigProps {
  focusH3Index: string | null;
  onFocusComplete?: () => void;
}

interface FlyAnimationState {
  startDir: THREE.Vector3;
  targetDir: THREE.Vector3;
  startRadius: number;
  targetRadius: number;
  progress: number;
}

function OrbitalCameraRig({
  focusH3Index,
  onFocusComplete,
}: OrbitalCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animRef = useRef<FlyAnimationState | null>(null);
  const tempDir = useMemo(() => new THREE.Vector3(), []);
  const { camera } = useThree();

  useEffect(() => {
    if (!focusH3Index) {
      animRef.current = null;
      return;
    }

    const [lat, lng] = cellToLatLng(focusH3Index);
    const targetDir = latLngToVector3(lat, lng, 1).normalize();
    const startRadius = camera.position.length();
    const startDir = camera.position.clone().normalize();

    // Evita degeneração se o destino estiver exatamente no polo oposto
    if (startDir.dot(targetDir) < -0.999) {
      startDir.add(new THREE.Vector3(0.01, 0.01, 0)).normalize();
    }

    animRef.current = {
      startDir,
      targetDir,
      startRadius: startRadius > 0.1 ? startRadius : 5.2,
      targetRadius: 3.4,
      progress: 0,
    };
  }, [focusH3Index, camera]);

  useFrame((_state, delta) => {
    const anim = animRef.current;
    if (!anim) return;

    anim.progress = Math.min(1, anim.progress + delta * 1.5);
    const t = 1 - Math.pow(1 - anim.progress, 3);

    // Interpolação esférica (nunca atravessa o interior do planeta)
    tempDir.lerpVectors(anim.startDir, anim.targetDir, t).normalize();
    const radius = THREE.MathUtils.lerp(
      anim.startRadius,
      anim.targetRadius,
      t,
    );

    camera.position.copy(tempDir).multiplyScalar(radius);
    camera.lookAt(0, 0, 0);

    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }

    if (anim.progress >= 1) {
      animRef.current = null;
      onFocusComplete?.();
    }
  });

  const handleUserControlStart = () => {
    if (animRef.current) {
      animRef.current = null;
      onFocusComplete?.();
    }
  };

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.06}
      enablePan={false}
      minDistance={2.8}
      maxDistance={9}
      rotateSpeed={0.65}
      zoomSpeed={0.8}
      onStart={handleUserControlStart}
    />
  );
}

export function PlanetCanvas({
  viewMode,
  filters,
  soldPlots,
  hoveredH3,
  selectedH3,
  focusH3Index,
  onFocusComplete,
  onHoverChange,
  onSelectPlot,
  onGridReady,
  onFilteredCountChange,
}: PlanetCanvasProps) {
  return (
    <div className="h-screen w-screen bg-[#050816]">
      <Canvas
        camera={{ position: [0, 1.2, 5.2], fov: 45, near: 0.1, far: 100 }}
        dpr={[1, 2]}
        gl={{ antialias: true }}
      >
        <color attach="background" args={['#050816']} />

        {/* Iluminação esférica */}
        <ambientLight intensity={0.45} color="#93c5fd" />
        <directionalLight
          position={[6, 4, 5]}
          intensity={1.6}
          color="#e0f2fe"
        />
        <directionalLight
          position={[-5, -3, -4]}
          intensity={0.45}
          color="#1d4ed8"
        />

        <Stars
          radius={55}
          depth={35}
          count={2500}
          factor={2.6}
          saturation={0.2}
          fade
          speed={0.4}
        />

        <PlanetCore />
        <H3PlanetGrid
          radius={2.01}
          resolution={2}
          viewMode={viewMode}
          filters={filters}
          soldPlots={soldPlots}
          hoveredH3={hoveredH3}
          selectedH3={selectedH3}
          onHoverChange={onHoverChange}
          onSelectPlot={onSelectPlot}
          onGridReady={onGridReady}
          onFilteredCountChange={onFilteredCountChange}
        />

        <OrbitalCameraRig
          focusH3Index={focusH3Index}
          onFocusComplete={onFocusComplete}
        />
      </Canvas>
    </div>
  );
}
