import type { LandBiome, LandRarity, ReleasePhase } from './land.js';

export const ACTIVE_RELEASE_PHASE: ReleasePhase = 1;

export const RARITY_BASE_PRICES: Record<LandRarity, string> = {
  COMMON: '0.05',
  RARE: '0.12',
  EPIC: '0.25',
};

export interface PlotMetadata {
  biome: LandBiome;
  rarity: LandRarity;
  releasePhase: ReleasePhase;
  locked: boolean;
  basePrice: string;
}

export interface ComputePlotMetadataInput {
  lat: number;
  lng: number;
  h3Index: string;
  isPentagon?: boolean;
  activeReleasePhase?: ReleasePhase;
}

function latLngToUnitSphere(lat: number, lng: number) {
  const phi = (lat * Math.PI) / 180;
  const theta = (lng * Math.PI) / 180;
  const cosPhi = Math.cos(phi);

  return {
    x: cosPhi * Math.cos(theta),
    y: Math.sin(phi),
    z: cosPhi * Math.sin(theta),
  };
}

function hashH3Jitter(h3Index: string): number {
  let hash = 2166136261;
  for (let i = 0; i < h3Index.length; i++) {
    hash ^= h3Index.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
}

/**
 * Calcula deterministicamente bioma, raridade, fase de liberação e preço base
 * para qualquer célula H3 a partir de suas coordenadas esféricas.
 */
export function computePlotMetadata({
  lat,
  lng,
  h3Index,
  isPentagon = false,
  activeReleasePhase = ACTIVE_RELEASE_PHASE,
}: ComputePlotMetadataInput): PlotMetadata {
  const { x, y, z } = latLngToUnitSphere(lat, lng);
  const jitter = (hashH3Jitter(h3Index) - 0.5) * 0.04;

  // Ondas trigonométricas 3D sobre a esfera unitária para continentes orgânicos
  const continental =
    Math.sin(2.1 * x + 0.7) * Math.cos(2.3 * y - 0.4) +
    Math.sin(2.4 * z + 1.1) * Math.cos(1.9 * x - 0.8);
  const detail =
    0.45 *
    (Math.sin(4.7 * x + 1.3 * z) * Math.cos(4.3 * y + 0.9) +
      Math.cos(4.1 * z - 2.2 * x));
  const micro = 0.2 * Math.sin(9.1 * x + 7.3 * y - 8.4 * z);

  const elevation = (continental + detail + micro) / 2.2 + jitter;

  // Temperatura (maior no equador) e umidade
  const temp = 1 - Math.abs(y) + 0.22 * Math.sin(3.2 * x + 2.7 * z);
  const moisture =
    0.5 +
    0.35 * Math.sin(3.5 * z - 2.1 * y + 0.5) +
    0.15 * Math.cos(6.1 * x + 4.3 * y);

  // ~45% oceanos, ~55% continentes/ilhas
  const oceanThreshold = 0.02;
  let biome: LandBiome;

  if (elevation < oceanThreshold) {
    biome = 'OCEAN';
  } else if (elevation > 0.52) {
    biome = 'MOUNTAIN';
  } else if (temp > 0.62 && moisture < 0.45) {
    biome = 'DESERT';
  } else if (moisture > 0.5) {
    biome = 'FOREST';
  } else {
    biome = 'PLAINS';
  }

  // Raridade: pentágonos e picos altos -> EPIC; costas/ilhas -> RARE; interior -> COMMON
  let rarity: LandRarity = 'COMMON';
  if (biome !== 'OCEAN') {
    if (isPentagon || biome === 'MOUNTAIN' || elevation > 0.5) {
      rarity = 'EPIC';
    } else if (elevation < oceanThreshold + 0.14) {
      rarity = 'RARE';
    } else {
      rarity = 'COMMON';
    }
  }

  // Fases de liberação agrupadas por macro-regiões (~30% F1, ~35% F2, ~35% F3)
  const regionWave =
    Math.sin(1.4 * x + 0.9 * y - 1.1 * z) +
    0.45 * Math.cos(2.1 * z + 1.3 * x);

  let releasePhase: ReleasePhase;
  if (regionWave > 0.26) {
    releasePhase = 1;
  } else if (regionWave > -0.34) {
    releasePhase = 2;
  } else {
    releasePhase = 3;
  }

  const locked = biome === 'OCEAN' || releasePhase > activeReleasePhase;
  const basePrice = RARITY_BASE_PRICES[rarity];

  return {
    biome,
    rarity,
    releasePhase,
    locked,
    basePrice,
  };
}
