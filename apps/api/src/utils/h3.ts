import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  getRes0Cells,
  isPentagon,
} from 'h3-js';
import {
  computePlotMetadata,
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
  oceanTotal: number;
  phase1ByRarity: Record<LandRarity, number>;
  phase1ByBiome: Record<Exclude<LandBiome, 'OCEAN'>, number>;
}

let cachedCounts: StaticPlanetCounts | null = null;

export function getStaticPlanetCounts(
  activeReleasePhase: ReleasePhase,
): StaticPlanetCounts {
  if (cachedCounts) return cachedCounts;

  let phase1Total = 0;
  let phase2Total = 0;
  let phase3Total = 0;
  let oceanTotal = 0;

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

  for (const rootCell of getRes0Cells()) {
    for (const h3Index of cellToChildren(rootCell, 2)) {
      const meta = getPlotMetadata(h3Index, activeReleasePhase);
      if (meta.biome === 'OCEAN') {
        oceanTotal++;
      } else if (meta.releasePhase === 1) {
        phase1Total++;
        phase1ByRarity[meta.rarity]++;
        phase1ByBiome[meta.biome]++;
      } else if (meta.releasePhase === 2) {
        phase2Total++;
      } else {
        phase3Total++;
      }
    }
  }

  cachedCounts = {
    phase1Total,
    phase2Total,
    phase3Total,
    oceanTotal,
    phase1ByRarity,
    phase1ByBiome,
  };
  return cachedCounts;
}
