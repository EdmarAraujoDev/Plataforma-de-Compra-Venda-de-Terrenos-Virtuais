import {
  Component,
  type ComponentRef,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, Stars } from '@react-three/drei';
import { cellToLatLng } from 'h3-js';
import * as THREE from 'three';
import {
  isLandLatLng,
  type LandPlot,
  type PlotOverviewItem,
} from '@virtual-planet/shared';
import { latLngToVector3 } from '../utils/geo';
import {
  H3PlanetGrid,
  type GridFilters,
  type GridViewMode,
} from './H3PlanetGrid';

export interface CameraFlyTarget {
  h3Index: string | null;
  radius: number;
  seq: number;
}

export interface PlanetCanvasProps {
  viewMode: GridViewMode;
  filters: GridFilters;
  soldPlots: Map<string, LandPlot>;
  overviewMap: Map<string, PlotOverviewItem>;
  hoveredH3: string | null;
  selectedH3: string | null;
  flyTarget: CameraFlyTarget | null;
  activeResolution: 2 | 3 | 4 | 5;
  onFocusComplete?: () => void;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onZoomToCell: (h3Index: string, targetRadius: number) => void;
  onResolutionChange?: (resolution: 2 | 3 | 4 | 5) => void;
  onVisibleParentsChange?: (res3Parents: string[]) => void;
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
    gl_FragColor = vec4(0.18, 0.68, 0.98, 1.0) * max(intensity, 0.0) * 0.72;
  }
`;

const DEBUG_CITIES = [
  { name: 'São Paulo', lat: -23.5505, lng: -46.6333, color: '#22d3ee' },
  { name: 'Lisboa', lat: 38.7223, lng: -9.1393, color: '#f59e0b' },
  { name: 'Tóquio', lat: 35.6762, lng: 139.6503, color: '#22c55e' },
];

const LOCKED_REGION_MARKERS = [
  { id: 'phase2', label: 'Fases 2 e 3', lat: 14.0, lng: 18.0 },
  { id: 'phase3', label: 'Fases 2 e 3', lat: 34.0, lng: 102.0 },
];

/**
 * Gera uma textura equiretangular de fallback usando a máscara real Natural Earth
 * enquanto /textures/earth_color.jpg não estiver presente.
 */
function createFallbackEarthTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const imgData = ctx.createImageData(width, height);
    const data = imgData.data;

    for (let y = 0; y < height; y++) {
      const lat = 90 - (y / height) * 180;
      const absLat = Math.abs(lat);

      for (let x = 0; x < width; x++) {
        const lng = (x / width) * 360 - 180;
        const idx = (y * width + x) * 4;
        const land = isLandLatLng(lat, lng);

        if (!land) {
          // Oceano profundo com leve gradiente latitudinal
          const depthFactor = 1 - absLat / 130;
          data[idx] = Math.round(8 + 10 * depthFactor);
          data[idx + 1] = Math.round(32 + 30 * depthFactor);
          data[idx + 2] = Math.round(68 + 42 * depthFactor);
          data[idx + 3] = 255;
        } else if (absLat > 68) {
          // Regiões polares
          data[idx] = 185;
          data[idx + 1] = 200;
          data[idx + 2] = 212;
          data[idx + 3] = 255;
        } else if (absLat > 17 && absLat < 35) {
          // Faixa árida / savana
          data[idx] = 112;
          data[idx + 1] = 116;
          data[idx + 2] = 68;
          data[idx + 3] = 255;
        } else {
          // Vegetação / planícies
          data[idx] = 36;
          data[idx + 1] = 88;
          data[idx + 2] = 52;
          data[idx + 3] = 255;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function PlanetCore({
  activeResolution,
}: {
  activeResolution: 2 | 3 | 4 | 5;
}) {
  const [colorMap, setColorMap] = useState<THREE.Texture>(() =>
    createFallbackEarthTexture(),
  );
  const [bumpMap, setBumpMap] = useState<THREE.Texture | null>(null);
  const [specularMap, setSpecularMap] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    const loader = new THREE.TextureLoader();
    let disposed = false;

    loader.load(
      '/textures/earth_color.jpg',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        setColorMap((prev) => {
          prev.dispose();
          return tex;
        });
      },
      undefined,
      () => {
        // Mantém fallback equiretangular se earth_color.jpg ainda não existir
      },
    );

    loader.load(
      '/textures/earth_bump.jpg',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.anisotropy = 4;
        setBumpMap(tex);
      },
      undefined,
      () => {
        // Mapa opcional ausente
      },
    );

    loader.load(
      '/textures/earth_specular.jpg',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.anisotropy = 4;
        setSpecularMap(tex);
      },
      undefined,
      () => {
        // Mapa opcional ausente
      },
    );

    return () => {
      disposed = true;
    };
  }, []);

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

  useEffect(() => {
    return () => {
      colorMap.dispose();
      bumpMap?.dispose();
      specularMap?.dispose();
      atmosphereMaterial.dispose();
    };
  }, [colorMap, bumpMap, specularMap, atmosphereMaterial]);

  const showDebugCoords =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debugCoords') === '1';

  return (
    <group>
      {/* Esfera base terrestre (raio 2.0, alinhada com UV padrão SphereGeometry) */}
      <mesh>
        <sphereGeometry args={[2, 64, 64]} />
        <meshStandardMaterial
          map={colorMap}
          bumpMap={bumpMap}
          bumpScale={bumpMap ? 0.03 : 0}
          roughnessMap={specularMap}
          roughness={specularMap ? 0.85 : 0.78}
          metalness={specularMap ? 0.15 : 0.08}
        />
      </mesh>

      {/* Halo atmosférico fino em ciano */}
      <mesh material={atmosphereMaterial}>
        <sphereGeometry args={[2.18, 64, 64]} />
      </mesh>

      {/* Marcadores de calibração UV/H3 (?debugCoords=1) */}
      {showDebugCoords &&
        DEBUG_CITIES.map((city) => {
          const pos = latLngToVector3(city.lat, city.lng, 2.025);
          return (
            <mesh key={city.name} position={pos}>
              <sphereGeometry args={[0.025, 16, 16]} />
              <meshBasicMaterial color={city.color} />
            </mesh>
          );
        })}

      {/* Cadeados discretos sobre regiões bloqueadas na visão orbital */}
      {activeResolution <= 3 &&
        LOCKED_REGION_MARKERS.map((marker) => {
          const pos = latLngToVector3(marker.lat, marker.lng, 2.04);
          return (
            <Html
              key={marker.id}
              position={pos}
              center
              distanceFactor={6}
              occlude
              zIndexRange={[1, 5]}
            >
              <div className="pointer-events-none flex flex-col items-center gap-0.5 text-slate-300/80 select-none">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-3.5 w-3.5 drop-shadow"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="whitespace-nowrap text-[9px] font-medium tracking-wide text-slate-300/80 drop-shadow">
                  {marker.label}
                </span>
              </div>
            </Html>
          );
        })}
    </group>
  );
}

interface OrbitalCameraRigProps {
  flyTarget: CameraFlyTarget | null;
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
  flyTarget,
  onFocusComplete,
}: OrbitalCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animRef = useRef<FlyAnimationState | null>(null);
  const tempDir = useMemo(() => new THREE.Vector3(), []);
  const { camera } = useThree();

  useEffect(() => {
    if (!flyTarget) {
      animRef.current = null;
      return;
    }

    const startRadius = camera.position.length();
    const startDir = camera.position.clone().normalize();
    let targetDir: THREE.Vector3;

    if (flyTarget.h3Index) {
      const [lat, lng] = cellToLatLng(flyTarget.h3Index);
      targetDir = latLngToVector3(lat, lng, 1).normalize();
    } else {
      targetDir = startDir.clone();
    }

    if (startDir.dot(targetDir) < -0.999) {
      startDir.add(new THREE.Vector3(0.01, 0.01, 0)).normalize();
    }

    animRef.current = {
      startDir,
      targetDir,
      startRadius: startRadius > 0.1 ? startRadius : 5.2,
      targetRadius: flyTarget.radius,
      progress: 0,
    };
  }, [flyTarget, camera]);

  useFrame((_state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return;

    const anim = animRef.current;
    if (!anim) return;

    anim.progress = Math.min(1, anim.progress + delta * 1.55);
    const t = 1 - Math.pow(1 - anim.progress, 3);

    tempDir.lerpVectors(anim.startDir, anim.targetDir, t).normalize();
    const r = THREE.MathUtils.lerp(anim.startRadius, anim.targetRadius, t);

    camera.position.copy(tempDir).multiplyScalar(r);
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
      minDistance={2.22}
      maxDistance={8.5}
      rotateSpeed={0.62}
      zoomSpeed={0.78}
      onStart={handleUserControlStart}
    />
  );
}

class WebGLErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#050816] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-slate-400/20 bg-[#0b1120] p-6 shadow-xl">
            <h2 className="text-base font-semibold text-white">
              Falha ao iniciar o globo 3D
            </h2>
            <p className="mt-2 text-xs text-slate-400">
              O contexto gráfico WebGL encontrou um problema neste dispositivo.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-[44px] w-full rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] hover:bg-cyan-300"
            >
              Recarregar Planeta
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function PlanetCanvas({
  viewMode,
  filters,
  soldPlots,
  overviewMap,
  hoveredH3,
  selectedH3,
  flyTarget,
  activeResolution,
  onFocusComplete,
  onHoverChange,
  onSelectPlot,
  onZoomToCell,
  onResolutionChange,
  onVisibleParentsChange,
  onFilteredCountChange,
}: PlanetCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const isMobile =
    typeof window !== 'undefined' && window.innerWidth < 768;

  return (
    <WebGLErrorBoundary>
      <div
        className="relative h-screen w-screen touch-none bg-[#050816]"
        style={{ touchAction: 'none' }}
      >
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050816]/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-slate-400/20 bg-[#0b1120] p-6 shadow-xl">
              <h2 className="text-base font-semibold text-white">
                Contexto WebGL perdido
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                A GPU liberou a memória gráfica temporariamente.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 min-h-[44px] w-full rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] hover:bg-cyan-300"
              >
                Recarregar Planeta
              </button>
            </div>
          </div>
        )}

        <Canvas
          camera={{ position: [0, 1.2, 5.2], fov: 45, near: 0.05, far: 100 }}
          dpr={isMobile ? [1, 1.25] : [1, 1.5]}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
            };
            const handleRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener(
              'webglcontextrestored',
              handleRestored,
              false,
            );
            cleanupRef.current = () => {
              canvas.removeEventListener('webglcontextlost', handleLost);
              canvas.removeEventListener(
                'webglcontextrestored',
                handleRestored,
              );
            };
          }}
        >
          <color attach="background" args={['#050816']} />

          {/* Iluminação solar + preenchimento suave */}
          <ambientLight intensity={0.65} color="#cbd5e1" />
          <directionalLight
            position={[6, 4, 5]}
            intensity={1.7}
            color="#f8fafc"
          />
          <directionalLight
            position={[-5, -3, -4]}
            intensity={0.45}
            color="#38bdf8"
          />

          <Stars
            radius={55}
            depth={35}
            count={2200}
            factor={2.4}
            saturation={0.2}
            fade
            speed={0.35}
          />

          <PlanetCore activeResolution={activeResolution} />
          <H3PlanetGrid
            radius={2.008}
            viewMode={viewMode}
            filters={filters}
            soldPlots={soldPlots}
            overviewMap={overviewMap}
            hoveredH3={hoveredH3}
            selectedH3={selectedH3}
            onHoverChange={onHoverChange}
            onSelectPlot={onSelectPlot}
            onZoomToCell={onZoomToCell}
            onResolutionChange={onResolutionChange}
            onVisibleParentsChange={onVisibleParentsChange}
            onFilteredCountChange={onFilteredCountChange}
          />

          <OrbitalCameraRig
            flyTarget={flyTarget}
            onFocusComplete={onFocusComplete}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
