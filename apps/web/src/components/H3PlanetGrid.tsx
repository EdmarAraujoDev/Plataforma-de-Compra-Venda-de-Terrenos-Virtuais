import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  getRes0Cells,
  isPentagon,
} from 'h3-js';
import {
  computePlotMetadata,
  type LandPlot,
  type PlotMetadata,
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
  resolution?: number;
  viewMode: GridViewMode;
  filters: GridFilters;
  soldPlots: Map<string, LandPlot>;
  hoveredH3: string | null;
  selectedH3: string | null;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onGridReady?: (totalCells: number) => void;
  onFilteredCountChange?: (count: number) => void;
}

interface CellVertexRange {
  h3Index: string;
  startVertex: number;
  vertexCount: number;
  meta: PlotMetadata;
}

interface BuiltH3Grid {
  fillGeometry: THREE.BufferGeometry;
  lineGeometry: THREE.BufferGeometry;
  faceToH3Index: string[];
  cellRanges: CellVertexRange[];
  cellMetas: Map<string, PlotMetadata>;
  totalCells: number;
}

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
  sold: new THREE.Color('#c084fc'),
  marketListed: new THREE.Color('#22c55e'),
  marketSoldMuted: new THREE.Color('#6b21a8'),
  filteredOut: new THREE.Color('#0b1222'),
  highlightBoost: new THREE.Color('#ffffff'),
};

function matchesFilters(
  meta: PlotMetadata,
  soldPlot: LandPlot | undefined,
  filters: GridFilters,
): boolean {
  if (meta.biome === 'OCEAN') return false;

  if (filters.status === 'AVAILABLE' && (soldPlot || meta.locked)) {
    return false;
  }
  if (filters.status === 'SOLD' && !soldPlot) {
    return false;
  }
  if (filters.status === 'LISTED' && !soldPlot?.listing) {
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

function getCellColor(
  meta: PlotMetadata,
  soldPlot: LandPlot | undefined,
  viewMode: GridViewMode,
  customColorCache: Map<string, THREE.Color>,
): THREE.Color {
  if (viewMode === 'market') {
    if (meta.biome === 'OCEAN') return PALETTE.ocean;
    if (soldPlot?.listing) return PALETTE.marketListed;
    if (soldPlot) return PALETTE.marketSoldMuted;
    if (meta.locked) return PALETTE.lockedPhase3;
    return PALETTE.lockedPhase2;
  }

  if (soldPlot) {
    if (soldPlot.customColor && /^#[0-9A-Fa-f]{6}$/.test(soldPlot.customColor)) {
      let cached = customColorCache.get(soldPlot.customColor);
      if (!cached) {
        cached = new THREE.Color(soldPlot.customColor);
        customColorCache.set(soldPlot.customColor, cached);
      }
      return cached;
    }
    return PALETTE.sold;
  }

  if (meta.biome === 'OCEAN') {
    return PALETTE.ocean;
  }

  if (viewMode === 'phases') {
    if (meta.releasePhase === 1) return PALETTE.phase1Open;
    if (meta.releasePhase === 2) return PALETTE.lockedPhase2;
    return PALETTE.lockedPhase3;
  }

  if (viewMode === 'rarity') {
    if (meta.locked) return PALETTE.lockedPhase3;
    if (meta.rarity === 'EPIC') return PALETTE.epic;
    if (meta.rarity === 'RARE') return PALETTE.rare;
    return PALETTE.common;
  }

  // Modo 'biomes'
  if (meta.locked) {
    return meta.releasePhase === 2
      ? PALETTE.lockedPhase2
      : PALETTE.lockedPhase3;
  }

  switch (meta.biome) {
    case 'FOREST':
      return PALETTE.forest;
    case 'DESERT':
      return PALETTE.desert;
    case 'MOUNTAIN':
      return PALETTE.mountain;
    case 'PLAINS':
    default:
      return PALETTE.plains;
  }
}

function appendCellGeometry(
  h3Index: string,
  radius: number,
  color: THREE.Color,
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
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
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
}

function CellHighlight({
  h3Index,
  radius,
  fillColor,
  fillOpacity,
  borderColor,
  borderOpacity,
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

    return { fillGeo, lineGeo };
  }, [h3Index, radius, fillColor]);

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
    </group>
  );
}

export function H3PlanetGrid({
  radius = 2.01,
  resolution = 2,
  viewMode,
  filters,
  soldPlots,
  hoveredH3,
  selectedH3,
  onHoverChange,
  onSelectPlot,
  onGridReady,
  onFilteredCountChange,
}: H3PlanetGridProps) {
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);

  const {
    fillGeometry,
    lineGeometry,
    faceToH3Index,
    cellRanges,
    cellMetas,
    totalCells,
  } = useMemo<BuiltH3Grid>(() => {
    const res0Cells = getRes0Cells();
    const cells: string[] = [];

    for (const rootCell of res0Cells) {
      cells.push(...cellToChildren(rootCell, resolution));
    }

    const fillPositions: number[] = [];
    const fillNormals: number[] = [];
    const fillColors: number[] = [];
    const linePositions: number[] = [];
    const faceMap: string[] = [];
    const ranges: CellVertexRange[] = [];
    const metas = new Map<string, PlotMetadata>();

    let currentVertex = 0;

    for (const h3Index of cells) {
      const [lat, lng] = cellToLatLng(h3Index);
      const meta = computePlotMetadata({
        lat,
        lng,
        h3Index,
        isPentagon: isPentagon(h3Index),
      });
      metas.set(h3Index, meta);

      const initialColor = getCellColor(meta, undefined, 'biomes', new Map());
      const vertexCount = appendCellGeometry(
        h3Index,
        radius,
        initialColor,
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
      new THREE.Float32BufferAttribute(fillColors, 3),
    );
    mergedFill.computeBoundingSphere();

    const mergedLines = new THREE.BufferGeometry();
    mergedLines.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(linePositions, 3),
    );
    mergedLines.computeBoundingSphere();

    return {
      fillGeometry: mergedFill,
      lineGeometry: mergedLines,
      faceToH3Index: faceMap,
      cellRanges: ranges,
      cellMetas: metas,
      totalCells: cells.length,
    };
  }, [radius, resolution]);

  // Atualiza apenas o buffer de cores por vértice sem recriar a malha
  useEffect(() => {
    const colorAttr = fillGeometry.getAttribute(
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

    for (const range of cellRanges) {
      const soldPlot = soldPlots.get(range.h3Index);
      let color: THREE.Color;

      if (hasActiveFilter) {
        if (range.meta.biome === 'OCEAN') {
          color = PALETTE.ocean;
        } else if (matchesFilters(range.meta, soldPlot, filters)) {
          matchedCount++;
          const base = getCellColor(
            range.meta,
            soldPlot,
            viewMode,
            customColorCache,
          );
          boostedColor.copy(base).lerp(PALETTE.highlightBoost, 0.14);
          color = boostedColor;
        } else {
          color = PALETTE.filteredOut;
        }
      } else {
        if (range.meta.biome !== 'OCEAN') {
          matchedCount++;
        }
        color = getCellColor(range.meta, soldPlot, viewMode, customColorCache);
      }

      for (let v = 0; v < range.vertexCount; v++) {
        const idx = (range.startVertex + v) * 3;
        array[idx] = color.r;
        array[idx + 1] = color.g;
        array[idx + 2] = color.b;
      }
    }

    colorAttr.needsUpdate = true;
    onFilteredCountChange?.(matchedCount);
  }, [
    fillGeometry,
    cellRanges,
    soldPlots,
    viewMode,
    filters,
    onFilteredCountChange,
  ]);

  useEffect(() => {
    onGridReady?.(totalCells);
  }, [onGridReady, totalCells]);

  useEffect(() => {
    return () => {
      fillGeometry.dispose();
      lineGeometry.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [fillGeometry, lineGeometry]);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    pointerDownPos.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = faceToH3Index[faceIndex];
    if (!h3Index) return;

    const meta = cellMetas.get(h3Index);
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

    if (pointerDownPos.current) {
      const dx = event.clientX - pointerDownPos.current.x;
      const dy = event.clientY - pointerDownPos.current.y;
      if (Math.hypot(dx, dy) >= 5) {
        return;
      }
    }

    const faceIndex = event.faceIndex;
    if (faceIndex === undefined || faceIndex === null) return;

    const h3Index = faceToH3Index[faceIndex];
    if (h3Index) {
      onSelectPlot(h3Index);
    }
  };

  const hoveredMeta = hoveredH3 ? cellMetas.get(hoveredH3) : undefined;
  const isHoveredOcean = hoveredMeta?.biome === 'OCEAN';

  return (
    <group userData={{ faceToH3Index }}>
      {/* Malha principal interativa */}
      <mesh
        geometry={fillGeometry}
        userData={{ faceToH3Index }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.48}
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Contornos dos hexágonos */}
      <lineSegments geometry={lineGeometry} raycast={() => null}>
        <lineBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.28}
          depthWrite={false}
        />
      </lineSegments>

      {/* Overlay de Hover (discreto em oceanos) */}
      <CellHighlight
        h3Index={hoveredH3 && hoveredH3 !== selectedH3 ? hoveredH3 : null}
        radius={radius + 0.005}
        fillColor={isHoveredOcean ? '#1e3a8a' : '#7dd3fc'}
        fillOpacity={isHoveredOcean ? 0.1 : 0.35}
        borderColor={isHoveredOcean ? '#3b82f6' : '#e0f2fe'}
        borderOpacity={isHoveredOcean ? 0.25 : 0.95}
      />

      {/* Overlay de Lote Selecionado */}
      <CellHighlight
        h3Index={selectedH3}
        radius={radius + 0.008}
        fillColor="#fbbf24"
        fillOpacity={0.45}
        borderColor="#fef08a"
        borderOpacity={1}
      />
    </group>
  );
}
