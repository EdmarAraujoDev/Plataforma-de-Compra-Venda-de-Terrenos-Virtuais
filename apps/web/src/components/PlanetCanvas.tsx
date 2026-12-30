import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { LandPlot } from '@virtual-planet/shared';
import { H3PlanetGrid, type GridViewMode } from './H3PlanetGrid';

export interface PlanetCanvasProps {
  viewMode: GridViewMode;
  soldPlots: Map<string, LandPlot>;
  hoveredH3: string | null;
  selectedH3: string | null;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onGridReady?: (totalCells: number) => void;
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

export function PlanetCanvas({
  viewMode,
  soldPlots,
  hoveredH3,
  selectedH3,
  onHoverChange,
  onSelectPlot,
  onGridReady,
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
          soldPlots={soldPlots}
          hoveredH3={hoveredH3}
          selectedH3={selectedH3}
          onHoverChange={onHoverChange}
          onSelectPlot={onSelectPlot}
          onGridReady={onGridReady}
        />

        <OrbitControls
          enableDamping
          dampingFactor={0.06}
          enablePan={false}
          minDistance={2.8}
          maxDistance={9}
          rotateSpeed={0.65}
          zoomSpeed={0.8}
        />
      </Canvas>
    </div>
  );
}
