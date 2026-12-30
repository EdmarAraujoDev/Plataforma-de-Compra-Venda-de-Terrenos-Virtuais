import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  getRes0Cells,
  isPentagon,
} from 'h3-js';
import {
  computePlotMetadata,
  getPhase1MacroCells,
  isPhase1MacroCell,
  MACRO_RESOLUTION,
  PLOT_RESOLUTION,
  type LandBiome,
  type LandRarity,
  type PlotMetadata,
  type ReleasePhase,
} from '@virtual-planet/shared';

export function h3ToGeoJsonPolygon(h3Index: string): string {
  const boundary = cellToBoundary(h3Index, true);
  const ring = boundary.map(([lng, lat]) => [lng, lat]);

  if (ring.length > 0) {
    ring.push([ring[0][0], ring[0][1]]);
  }

  return JSON.stringify({
    type: 'Polygon',
    coordinates: [ring],
  });
}

export function getH3Center(h3Index: string): { lat: number; lng: number } {
  const [lat, lng] = cellToLatLng(h3Index);
  return { lat, lng };
}

export function getPlotMetadata(
  h3Index: string,
  activeReleasePhase: ReleasePhase,
): PlotMetadata {
  const { lat, lng } = getH3Center(h3Index);
  return computePlotMetadata({
    lat,
    lng,
    h3Index,
    isPentagon: isPentagon(h3Index),
    activeReleasePhase,
  });
}

export interface StaticPlanetCounts {
  phase1Total: number;
  phase2Total: number;
  phase3Total: number;
  phase1ByRarity: Record<LandRarity, number>;
  phase1ByBiome: Record<Exclude<LandBiome, 'OCEAN'>, number>;
}

let cachedCounts: StaticPlanetCounts | null = null;

/**
 * Expande apenas as macro-células da Fase 1 (~18 células Res 2 -> ~6.174 lotes Res 5)
 * uma única vez no startup/primeira chamada, evitando iterar sobre 2M de células globais.
 */
export function getStaticPlanetCounts(
  activeReleasePhase: ReleasePhase,
): StaticPlanetCounts {
  if (cachedCounts) return cachedCounts;

  let phase1Total = 0;
  let phase2MacroCount = 0;
  let phase3MacroCount = 0;

  const phase1ByRarity: Record<LandRarity, number> = {
    COMMON: 0,
    RARE: 0,
    EPIC: 0,
  };

  const phase1ByBiome: Record<Exclude<LandBiome, 'OCEAN'>, number> = {
    PLAINS: 0,
    FOREST: 0,
    DESERT: 0,
    MOUNTAIN: 0,
  };

  for (const macroCell of getPhase1MacroCells()) {
    for (const plotCell of cellToChildren(macroCell, PLOT_RESOLUTION)) {
      const meta = getPlotMetadata(plotCell, activeReleasePhase);
      if (meta.biome !== 'OCEAN') {
        phase1Total++;
        phase1ByRarity[meta.rarity]++;
        phase1ByBiome[meta.biome]++;
      }
    }
  }

  for (const rootCell of getRes0Cells()) {
    for (const macroCell of cellToChildren(rootCell, MACRO_RESOLUTION)) {
      if (isPhase1MacroCell(macroCell)) continue;
      const meta = getPlotMetadata(macroCell, activeReleasePhase);
      if (meta.biome === 'OCEAN') continue;
      if (meta.releasePhase === 2) {
        phase2MacroCount++;
      } else {
        phase3MacroCount++;
      }
    }
  }

  // Cada macro-célula Res 2 contém 343 células Res 5
  const CELLS_PER_MACRO = 343;
  cachedCounts = {
    phase1Total,
    phase2Total: phase2MacroCount * CELLS_PER_MACRO,
    phase3Total: phase3MacroCount * CELLS_PER_MACRO,
    phase1ByRarity,
    phase1ByBiome,
  };
  return cachedCounts;
}
