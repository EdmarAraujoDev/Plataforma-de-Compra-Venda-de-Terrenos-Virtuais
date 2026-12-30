import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  getRes0Cells,
  getResolution,
  isPentagon,
} from 'h3-js';
import {
  computePlotMetadata,
  MACRO_RESOLUTION,
  PLOT_RESOLUTION,
  type LandPlot,
  type PlotMetadata,
  type PlotOverviewItem,
} from '@virtual-planet/shared';
import { latLngToVector3 } from '../utils/geo';

export type GridViewMode = 'biomes' | 'phases' | 'rarity' | 'market';

export interface GridFilters {
  status: 'ALL' | 'AVAILABLE' | 'SOLD' | 'LISTED';
  phase: 'ALL' | 'PHASE_1' | 'PHASE_2_3';
  rarity: 'ALL' | 'COMMON' | 'RARE' | 'EPIC';
}

export const DEFAULT_GRID_FILTERS: GridFilters = {
  status: 'ALL',
  phase: 'ALL',
  rarity: 'ALL',
};

export interface H3PlanetGridProps {
  radius?: number;
  viewMode: GridViewMode;
  filters: GridFilters;
  soldPlots: Map<string, LandPlot>;
  overviewMap: Map<string, PlotOverviewItem>;
  hoveredH3: string | null;
  selectedH3: string | null;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onZoomToCell: (h3Index: string, targetRadius: number) => void;
  onResolutionChange?: (resolution: 2 | 3 | 4 | 5) => void;
  onVisibleParentsChange?: (res3Parents: string[]) => void;
  onFilteredCountChange?: (count: number) => void;
}

interface MacroCellEntry {
  h3Index: string;
  normal: THREE.Vector3;
}

interface CellVertexRange {
  h3Index: string;
  startVertex: number;
  vertexCount: number;
  meta: PlotMetadata;
}

interface BuiltH3Grid {
  resolution: 2 | 3 | 4 | 5;
  fillGeometry: THREE.BufferGeometry;
  lineGeometry: THREE.BufferGeometry;
  faceToH3Index: string[];
  cellRanges: CellVertexRange[];
  cellMetas: Map<string, PlotMetadata>;
}

const MAX_RENDERED_CELLS = 3000;

const PALETTE = {
  ocean: new THREE.Color('#071d3b'),
  plains: new THREE.Color('#10b981'),
  forest: new THREE.Color('#059669'),
  desert: new THREE.Color('#d97706'),
  mountain: new THREE.Color('#94a3b8'),
  lockedPhase2: new THREE.Color('#334155'),
  lockedPhase3: new THREE.Color('#1e293b'),
  phase1Open: new THREE.Color('#14b8a6'),
  common: new THREE.Color('#0ea5e9'),
  rare: new THREE.Color('#22d3ee'),
  epic: new THREE.Color('#f59e0b'),
  sold: new THREE.Color('#f59e0b'),
  marketListed: new THREE.Color('#22c55e'),
  marketSoldMuted: new THREE.Color('#6b21a8'),
  filteredOut: new THREE.Color('#0b1222'),
  highlightBoost: new THREE.Color('#ffffff'),
};

function getTargetResolution(distance: number): 2 | 3 | 4 | 5 {
  if (distance >= 4.2) return 2;
  if (distance >= 3.25) return 3;
  if (distance >= 2.65) return 4;
  return PLOT_RESOLUTION;
}

function getNextZoomRadius(currentRes: 2 | 3 | 4 | 5): number {
  if (currentRes === 2) return 3.55;
  if (currentRes === 3) return 2.95;
  return 2.42;
}

function matchesFilters(
  meta: PlotMetadata,
  soldPlot: LandPlot | undefined,
  overview: PlotOverviewItem | undefined,
  filters: GridFilters,
): boolean {
  if (meta.biome === 'OCEAN') return false;

  const isSold = Boolean(soldPlot) || Boolean(overview && overview.soldCount > 0);
  const isListed =
    Boolean(soldPlot?.listing) || Boolean(overview?.hasActiveListing);

  if (filters.status === 'AVAILABLE' && (isSold || meta.locked)) {
    return false;
  }
  if (filters.status === 'SOLD' && !isSold) {
    return false;
  }
  if (filters.status === 'LISTED' && !isListed) {
    return false;
  }

  if (filters.phase === 'PHASE_1' && meta.releasePhase !== 1) {
    return false;
  }
  if (filters.phase === 'PHASE_2_3' && meta.releasePhase === 1) {
    return false;
  }

  if (filters.rarity !== 'ALL' && meta.rarity !== filters.rarity) {
    return false;
  }

  return true;
}

function getCellColorAndAlpha(
  meta: PlotMetadata,
  soldPlot: LandPlot | undefined,
  overview: PlotOverviewItem | undefined,
  viewMode: GridViewMode,
  customColorCache: Map<string, THREE.Color>,
): { color: THREE.Color; alpha: number } {
  if (viewMode === 'market') {
    if (meta.biome === 'OCEAN') return { color: PALETTE.ocean, alpha: 0.02 };
    if (soldPlot?.listing || overview?.hasActiveListing) {
      return { color: PALETTE.marketListed, alpha: 0.72 };
    }
    if (soldPlot || (overview && overview.soldCount > 0)) {
      return { color: PALETTE.marketSoldMuted, alpha: 0.45 };
    }
    if (meta.locked) return { color: PALETTE.lockedPhase3, alpha: 0.45 };
    return { color: PALETTE.lockedPhase2, alpha: 0.16 };
  }

  if (soldPlot) {
    if (soldPlot.customColor && /^#[0-9A-Fa-f]{6}$/.test(soldPlot.customColor)) {
      let cached = customColorCache.get(soldPlot.customColor);
      if (!cached) {
        cached = new THREE.Color(soldPlot.customColor);
        customColorCache.set(soldPlot.customColor, cached);
      }
      return { color: cached, alpha: 0.68 };
    }
    return { color: PALETTE.sold, alpha: 0.68 };
  }

  if (overview) {
    if (overview.hasActiveListing) {
      return { color: PALETTE.marketListed, alpha: 0.68 };
    }
    if (overview.soldCount > 0) {
      return { color: PALETTE.sold, alpha: 0.62 };
    }
  }

  if (meta.biome === 'OCEAN') {
    return { color: PALETTE.ocean, alpha: 0.02 };
  }

  // Na camada Biomas: disponíveis quase transparentes para revelar a Terra real;
  // Fases 2 e 3 em cinza-ardósia semitransparente escurecendo continentes fechados.
  if (viewMode === 'biomes') {
    if (meta.locked) {
      return {
        color:
          meta.releasePhase === 2
            ? PALETTE.lockedPhase2
            : PALETTE.lockedPhase3,
        alpha: 0.48,
      };
    }
    return { color: PALETTE.phase1Open, alpha: 0.05 };
  }

  if (viewMode === 'phases') {
    if (meta.releasePhase === 1) {
      return { color: PALETTE.phase1Open, alpha: 0.45 };
    }
    if (meta.releasePhase === 2) {
      return { color: PALETTE.lockedPhase2, alpha: 0.5 };
    }
    return { color: PALETTE.lockedPhase3, alpha: 0.56 };
  }

  // Modo 'rarity'
  if (meta.locked) return { color: PALETTE.lockedPhase3, alpha: 0.46 };
  if (meta.rarity === 'EPIC') return { color: PALETTE.epic, alpha: 0.58 };
  if (meta.rarity === 'RARE') return { color: PALETTE.rare, alpha: 0.46 };
  return { color: PALETTE.common, alpha: 0.28 };
}

function appendCellGeometry(
  h3Index: string,
  radius: number,
  color: THREE.Color,
  alpha: number,
  fillPositions: number[],
  fillNormals: number[],
  fillColors: number[],
  linePositions?: number[],
  faceMap?: string[],
): number {
  const [centerLat, centerLng] = cellToLatLng(h3Index);
  const center = latLngToVector3(centerLat, centerLng, radius);
  const boundary = cellToBoundary(h3Index);
  const vertices = boundary.map(([lat, lng]) =>
    latLngToVector3(lat, lng, radius),
  );

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const count = vertices.length;

  for (let i = 0; i < count; i++) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % count];

    if (linePositions) {
      linePositions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }

    vA.subVectors(p1, center);
    vB.subVectors(p2, center);
    cross.crossVectors(vA, vB);

    const first = cross.dot(center) >= 0 ? p1 : p2;
    const second = cross.dot(center) >= 0 ? p2 : p1;

    fillPositions.push(
      center.x,
      center.y,
      center.z,
      first.x,
      first.y,
      first.z,
      second.x,
      second.y,
      second.z,
    );

    const nCenter = center.clone().normalize();
    const nFirst = first.clone().normalize();
    const nSecond = second.clone().normalize();

    fillNormals.push(
      nCenter.x,
      nCenter.y,
      nCenter.z,
      nFirst.x,
      nFirst.y,
      nFirst.z,
      nSecond.x,
      nSecond.y,
      nSecond.z,
    );

    fillColors.push(
      color.r,
      color.g,
      color.b,
      alpha,
      color.r,
      color.g,
      color.b,
      alpha,
      color.r,
      color.g,
      color.b,
      alpha,
    );

    if (faceMap) {
      faceMap.push(h3Index);
    }
  }

  return count * 3;
}

interface CellHighlightProps {
  h3Index: string | null;
  radius: number;
  fillColor: string;
  fillOpacity: number;
  borderColor: string;
  borderOpacity: number;
  showReticle?: boolean;
}

function CellHighlight({
  h3Index,
  radius,
  fillColor,
  fillOpacity,
  borderColor,
  borderOpacity,
  showReticle = false,
}: CellHighlightProps) {
  const geometries = useMemo(() => {
    if (!h3Index) return null;

    const fillPositions: number[] = [];
    const fillNormals: number[] = [];
    const fillColors: number[] = [];
    const linePositions: number[] = [];
    const color = new THREE.Color(fillColor);

    appendCellGeometry(
      h3Index,
      radius,
      color,
      fillOpacity,
      fillPositions,
      fillNormals,
      fillColors,
      linePositions,
    );

    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(fillPositions, 3),
    );
    fillGeo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(fillNormals, 3),
    );

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );

    let reticlePos: THREE.Vector3 | null = null;
    let reticleQuat: THREE.Quaternion | null = null;
    if (showReticle) {
      const [lat, lng] = cellToLatLng(h3Index);
      reticlePos = latLngToVector3(lat, lng, radius + 0.002);
      const normal = reticlePos.clone().normalize();
      reticleQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        normal,
      );
    }

    return { fillGeo, lineGeo, reticlePos, reticleQuat };
  }, [h3Index, radius, fillColor, fillOpacity, showReticle]);

  useEffect(() => {
    return () => {
      geometries?.fillGeo.dispose();
      geometries?.lineGeo.dispose();
    };
  }, [geometries]);

  if (!geometries) return null;

  return (
    <group>
      <mesh geometry={geometries.fillGeo} raycast={() => null}>
        <meshBasicMaterial
          color={fillColor}
          transparent
          opacity={fillOpacity}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>
      <lineSegments geometry={geometries.lineGeo} raycast={() => null}>
        <lineBasicMaterial
          color={borderColor}
          transparent
          opacity={borderOpacity}
          depthWrite={false}
        />
      </lineSegments>
      {showReticle && geometries.reticlePos && geometries.reticleQuat && (
        <mesh
          position={geometries.reticlePos}
          quaternion={geometries.reticleQuat}
          raycast={() => null}
        >
          <ringGeometry args={[0.011, 0.014, 24]} />
          <meshBasicMaterial
            color={borderColor}
            transparent
            opacity={0.95}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

export function H3PlanetGrid({
  radius = 2.008,
  viewMode,
  filters,
  soldPlots,
  overviewMap,
  hoveredH3,
  selectedH3,
  onHoverChange,
  onSelectPlot,
  onZoomToCell,
  onResolutionChange,
  onVisibleParentsChange,
  onFilteredCountChange,
}: H3PlanetGridProps) {
  const { camera } = useThree();
  const pointerDownPos = useRef<{
    x: number;
    y: number;
    pointerType: string;
  } | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const hadMultiTouchRef = useRef<boolean>(false);

  const [lodSnapshot, setLodSnapshot] = useState<{
    res: 2 | 3 | 4 | 5;
    dir: THREE.Vector3;
  }>(() => ({
    res: 2,
    dir: new THREE.Vector3(0, 0.22, 1).normalize(),
  }));

  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScheduledRef = useRef<{
    res: 2 | 3 | 4 | 5;
    dir: THREE.Vector3;
  }>({
    res: 2,
    dir: new THREE.Vector3(0, 0.22, 1).normalize(),
  });

  // Índice estático das 5.882 macro-células Res 2 calculado uma única vez
  const macroCells = useMemo<MacroCellEntry[]>(() => {
    const entries: MacroCellEntry[] = [];
    for (const rootCell of getRes0Cells()) {
      for (const h3Index of cellToChildren(rootCell, MACRO_RESOLUTION)) {
        const [lat, lng] = cellToLatLng(h3Index);
        entries.push({
          h3Index,
          normal: latLngToVector3(lat, lng, 1).normalize(),
        });
      }
    }
    return entries;
  }, []);

  useFrame(() => {
    if (typeof document !== 'undefined' && document.hidden) return;

    const dist = camera.position.length();
    const nextRes = getTargetResolution(dist);
    const camDir = camera.position.clone().normalize();

    const last = lastScheduledRef.current;
    const angleDelta = camDir.angleTo(last.dir);
    const resChanged = nextRes !== last.res;

    if (resChanged || angleDelta > 0.14) {
      lastScheduledRef.current = { res: nextRes, dir: camDir.clone() };
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
      pendingTimerRef.current = setTimeout(() => {
        setLodSnapshot({ res: nextRes, dir: camDir.clone() });
      }, 90);
    }
  });

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
    };
  }, []);

  const { builtGrid, visibleRes3Parents } = useMemo<{
    builtGrid: BuiltH3Grid;
    visibleRes3Parents: string[];
  }>(() => {
    const { res, dir } = lodSnapshot;
    const visibleCells: string[] = [];
    const res3Parents: string[] = [];

    if (res === 2) {
      const candidates = macroCells
        .map((m) => ({ h3Index: m.h3Index, dot: m.normal.dot(dir) }))
        .filter((m) => m.dot > -0.15)
        .sort((a, b) => b.dot - a.dot)
        .slice(0, MAX_RENDERED_CELLS);

      for (const item of candidates) {
        visibleCells.push(item.h3Index);
      }
    } else if (res === 3) {
      const parents = macroCells
        .map((m) => ({ h3Index: m.h3Index, dot: m.normal.dot(dir) }))
        .filter((m) => m.dot > 0.22)
        .sort((a, b) => b.dot - a.dot);

      for (const p of parents) {
        const children = cellToChildren(p.h3Index, 3);
        for (const child of children) {
          if (visibleCells.length >= MAX_RENDERED_CELLS) break;
          visibleCells.push(child);
        }
        if (visibleCells.length >= MAX_RENDERED_CELLS) break;
      }
    } else if (res === 4) {
      const parents = macroCells
        .map((m) => ({ h3Index: m.h3Index, dot: m.normal.dot(dir) }))
        .filter((m) => m.dot > 0.56)
        .sort((a, b) => b.dot - a.dot);

      for (const p of parents) {
        const children = cellToChildren(p.h3Index, 4);
        for (const child of children) {
          if (visibleCells.length >= MAX_RENDERED_CELLS) break;
          visibleCells.push(child);
        }
        if (visibleCells.length >= MAX_RENDERED_CELLS) break;
      }
    } else {
      const res2Candidates = macroCells
        .map((m) => ({ h3Index: m.h3Index, dot: m.normal.dot(dir) }))
        .filter((m) => m.dot > 0.62)
        .sort((a, b) => b.dot - a.dot);

      const res3Candidates: Array<{ h3Index: string; dot: number }> = [];
      for (const r2 of res2Candidates) {
        for (const r3 of cellToChildren(r2.h3Index, 3)) {
          const [lat, lng] = cellToLatLng(r3);
          const normal = latLngToVector3(lat, lng, 1).normalize();
          const dot = normal.dot(dir);
          if (dot > 0.81) {
            res3Candidates.push({ h3Index: r3, dot });
          }
        }
      }

      res3Candidates.sort((a, b) => b.dot - a.dot);

      for (const r3 of res3Candidates) {
        if (visibleCells.length >= MAX_RENDERED_CELLS) break;
        res3Parents.push(r3.h3Index);
        const children = cellToChildren(r3.h3Index, PLOT_RESOLUTION);
        for (const child of children) {
          if (visibleCells.length >= MAX_RENDERED_CELLS) break;
          visibleCells.push(child);
        }
      }
    }

    const fillPositions: number[] = [];
    const fillNormals: number[] = [];
    const fillColors: number[] = [];
    const linePositions: number[] = [];
    const faceMap: string[] = [];
    const ranges: CellVertexRange[] = [];
    const metas = new Map<string, PlotMetadata>();

    let currentVertex = 0;

    for (const h3Index of visibleCells) {
      const [lat, lng] = cellToLatLng(h3Index);
      const meta = computePlotMetadata({
        lat,
        lng,
        h3Index,
        isPentagon: isPentagon(h3Index),
      });
      metas.set(h3Index, meta);

      const vertexCount = appendCellGeometry(
        h3Index,
        radius,
        PALETTE.ocean,
        0.02,
        fillPositions,
        fillNormals,
        fillColors,
        linePositions,
        faceMap,
      );

      ranges.push({
        h3Index,
        startVertex: currentVertex,
        vertexCount,
        meta,
      });

      currentVertex += vertexCount;
    }

    const mergedFill = new THREE.BufferGeometry();
    mergedFill.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(fillPositions, 3),
    );
    mergedFill.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(fillNormals, 3),
    );
    mergedFill.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(fillColors, 4),
    );
    mergedFill.computeBoundingSphere();

    const mergedLines = new THREE.BufferGeometry();
    mergedLines.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );
    mergedLines.computeBoundingSphere();

    return {
      builtGrid: {
        resolution: res,
        fillGeometry: mergedFill,
        lineGeometry: mergedLines,
        faceToH3Index: faceMap,
        cellRanges: ranges,
        cellMetas: metas,
      },
      visibleRes3Parents: res3Parents,
    };
  }, [lodSnapshot, macroCells, radius]);

  useEffect(() => {
    onResolutionChange?.(builtGrid.resolution);
  }, [builtGrid.resolution, onResolutionChange]);

  useEffect(() => {
    onVisibleParentsChange?.(visibleRes3Parents);
  }, [visibleRes3Parents, onVisibleParentsChange]);

  useEffect(() => {
    return () => {
      builtGrid.fillGeometry.dispose();
      builtGrid.lineGeometry.dispose();
    };
  }, [builtGrid]);

  // Atualiza apenas o BufferAttribute RGBA de cores sem recriar a geometria
  useEffect(() => {
    const colorAttr = builtGrid.fillGeometry.getAttribute(
      'color',
    ) as THREE.BufferAttribute;
    const array = colorAttr.array as Float32Array;
    const customColorCache = new Map<string, THREE.Color>();
    const boostedColor = new THREE.Color();

    const hasActiveFilter =
      filters.status !== 'ALL' ||
      filters.phase !== 'ALL' ||
      filters.rarity !== 'ALL';

    let matchedCount = 0;

    for (const range of builtGrid.cellRanges) {
      const soldPlot =
        builtGrid.resolution === PLOT_RESOLUTION
          ? soldPlots.get(range.h3Index)
          : undefined;
      const overview =
        builtGrid.resolution <= 3
          ? overviewMap.get(range.h3Index)
          : undefined;

      let color: THREE.Color;
      let alpha: number;

      if (hasActiveFilter) {
        if (range.meta.biome === 'OCEAN') {
          color = PALETTE.ocean;
          alpha = 0.02;
        } else if (matchesFilters(range.meta, soldPlot, overview, filters)) {
          matchedCount++;
          const base = getCellColorAndAlpha(
            range.meta,
            soldPlot,
            overview,
            viewMode,
            customColorCache,
          );
          boostedColor.copy(base.color).lerp(PALETTE.highlightBoost, 0.16);
          color = boostedColor;
          alpha = Math.max(base.alpha, 0.52);
        } else {
          color = PALETTE.filteredOut;
          alpha = 0.35;
        }
      } else {
        if (range.meta.biome !== 'OCEAN') {
          matchedCount++;
        }
        const res = getCellColorAndAlpha(
          range.meta,
          soldPlot,
          overview,
          viewMode,
          customColorCache,
        );
        color = res.color;
        alpha = res.alpha;
      }

      for (let v = 0; v < range.vertexCount; v++) {
        const idx = (range.startVertex + v) * 4;
        array[idx] = color.r;
        array[idx + 1] = color.g;
        array[idx + 2] = color.b;
        array[idx + 3] = alpha;
      }
    }

    colorAttr.needsUpdate = true;
    onFilteredCountChange?.(matchedCount);
  }, [
    builtGrid,
    soldPlots,
    overviewMap,
    viewMode,
    filters,
    onFilteredCountChange,
  ]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    activePointersRef.current.add(event.pointerId);
    if (activePointersRef.current.size > 1) {
      hadMultiTouchRef.current = true;
    }
    pointerDownPos.current = {
      x: event.clientX,
      y: event.clientY,
      pointerType: event.pointerType,
    };
  };

  const handlePointerUpOrCancel = (event: ThreeEvent<PointerEvent>) => {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size === 0) {
      setTimeout(() => {
        hadMultiTouchRef.current = false;
      }, 0);
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (activePointersRef.current.size > 1) return;
    event.stopPropagation();
    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = builtGrid.faceToH3Index[faceIndex];
    if (!h3Index) return;

    const meta = builtGrid.cellMetas.get(h3Index);
    document.body.style.cursor =
      meta?.biome === 'OCEAN' ? 'default' : 'pointer';

    if (h3Index !== hoveredH3) {
      onHoverChange(h3Index);
    }
  };

  const handlePointerOut = () => {
    document.body.style.cursor = 'auto';
    if (hoveredH3 !== null) {
      onHoverChange(null);
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();

    if (hadMultiTouchRef.current || activePointersRef.current.size > 1) {
      return;
    }

    if (pointerDownPos.current) {
      const dx = event.clientX - pointerDownPos.current.x;
      const dy = event.clientY - pointerDownPos.current.y;
      const threshold = pointerDownPos.current.pointerType === 'touch' ? 8 : 5;
      if (Math.hypot(dx, dy) >= threshold) {
        return;
      }
    }

    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = builtGrid.faceToH3Index[faceIndex];
    if (!h3Index) return;

    if (getResolution(h3Index) < PLOT_RESOLUTION) {
      onZoomToCell(h3Index, getNextZoomRadius(builtGrid.resolution));
      return;
    }

    onSelectPlot(h3Index);
  };

  const hoveredMeta = hoveredH3 ? builtGrid.cellMetas.get(hoveredH3) : undefined;
  const isHoveredOcean = hoveredMeta?.biome === 'OCEAN';
  const showSelectedHighlight =
    selectedH3 && builtGrid.resolution === PLOT_RESOLUTION;

  return (
    <group userData={{ faceToH3Index: builtGrid.faceToH3Index }}>
      {/* Malha principal interativa (RGBA por vértice, 1 draw call) */}
      <mesh
        geometry={builtGrid.fillGeometry}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <meshBasicMaterial
          vertexColors
          transparent
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Contornos finos translúcidos em ciano/branco suave */}
      <lineSegments geometry={builtGrid.lineGeometry} raycast={() => null}>
        <lineBasicMaterial
          color="#7dd3fc"
          transparent
          opacity={builtGrid.resolution >= 4 ? 0.28 : 0.18}
          depthWrite={false}
        />
      </lineSegments>

      {/* Overlay de Hover */}
      <CellHighlight
        h3Index={hoveredH3 && hoveredH3 !== selectedH3 ? hoveredH3 : null}
        radius={radius + 0.004}
        fillColor={isHoveredOcean ? '#1e3a8a' : '#7dd3fc'}
        fillOpacity={isHoveredOcean ? 0.06 : 0.26}
        borderColor={isHoveredOcean ? '#3b82f6' : '#e0f2fe'}
        borderOpacity={isHoveredOcean ? 0.18 : 0.9}
      />

      {/* Overlay de Lote Selecionado (borda ciano brilhante + mira fina) */}
      <CellHighlight
        h3Index={showSelectedHighlight ? selectedH3 : null}
        radius={radius + 0.007}
        fillColor="#22d3ee"
        fillOpacity={0.28}
        borderColor="#22d3ee"
        borderOpacity={1}
        showReticle
      />
    </group>
  );
}
