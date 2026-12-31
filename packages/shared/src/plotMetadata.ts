import {
  cellToChildren,
  cellToLatLng,
  cellToParent,
  getRes0Cells,
  getResolution,
  isPentagon,
  isValidCell,
} from 'h3-js';
import type { LandBiome, LandRarity, ReleasePhase } from './land.js';
import { isLandLatLng } from './landMask.js';

export const PLOT_RESOLUTION = 5;
export const MACRO_RESOLUTION = 2;
export const ACTIVE_RELEASE_PHASE: ReleasePhase = 1;

export const RARITY_BASE_PRICES: Record<LandRarity, string> = {
  COMMON: '15.000000',
  RARE: '39.000000',
  EPIC: '89.000000',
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

export function getParentCell(h3Index: string, targetRes: number): string {
  const res = getResolution(h3Index);
  if (res <= targetRes) return h3Index;
  return cellToParent(h3Index, targetRes);
}

export function isPlotResolution(h3Index: string): boolean {
  return isValidCell(h3Index) && getResolution(h3Index) === PLOT_RESOLUTION;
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

function computeTerrainTraits(lat: number, lng: number, h3Index: string) {
  const isLand = isLandLatLng(lat, lng);
  const { x, y, z } = latLngToUnitSphere(lat, lng);
  const jitter = (hashH3Jitter(h3Index) - 0.5) * 0.04;

  const relief =
    0.5 *
      (Math.sin(4.7 * x + 1.3 * z) * Math.cos(4.3 * y + 0.9) +
        Math.cos(4.1 * z - 2.2 * x)) +
    0.25 * Math.sin(9.1 * x + 7.3 * y - 8.4 * z) +
    jitter;

  const absLat = Math.abs(lat);
  const moisture =
    0.5 +
    0.35 * Math.sin(3.5 * z - 2.1 * y + 0.5) +
    0.15 * Math.cos(6.1 * x + 4.3 * y);

  let biome: LandBiome;
  if (!isLand) {
    biome = 'OCEAN';
  } else if (relief > 0.52) {
    biome = 'MOUNTAIN';
  } else if (absLat > 15 && absLat < 38 && moisture < 0.44) {
    biome = 'DESERT';
  } else if (absLat < 28 && moisture > 0.48) {
    biome = 'FOREST';
  } else {
    biome = 'PLAINS';
  }

  const regionWave =
    Math.sin(1.4 * x + 0.9 * y - 1.1 * z) +
    0.45 * Math.cos(2.1 * z + 1.3 * x);

  return { biome, relief, regionWave };
}

// Seleciona deterministicamente 18 macro-células terrestres reais na América do Sul / costa do Brasil (~5.000–6.200 lotes Res 5)
const PHASE_1_TARGET_MACRO_CELLS = 18;
const GENESIS_ANCHOR = { lat: -15.5, lng: -48.0 };

let phase1MacroSet: Set<string> | null = null;
let phase1MacroList: string[] | null = null;

function ensurePhase1MacroCells(): Set<string> {
  if (phase1MacroSet) return phase1MacroSet;

  const candidates: Array<{ h3Index: string; distSq: number }> = [];

  for (const rootCell of getRes0Cells()) {
    for (const macroCell of cellToChildren(rootCell, MACRO_RESOLUTION)) {
      const [lat, lng] = cellToLatLng(macroCell);
      if (isLandLatLng(lat, lng)) {
        const dLat = lat - GENESIS_ANCHOR.lat;
        const dLng = lng - GENESIS_ANCHOR.lng;
        candidates.push({
          h3Index: macroCell,
          distSq: dLat * dLat + dLng * dLng,
        });
      }
    }
  }

  candidates.sort((a, b) => a.distSq - b.distSq);
  const selected = candidates
    .slice(0, PHASE_1_TARGET_MACRO_CELLS)
    .map((c) => c.h3Index);

  phase1MacroList = selected;
  phase1MacroSet = new Set(selected);
  return phase1MacroSet;
}

export function getPhase1MacroCells(): string[] {
  ensurePhase1MacroCells();
  return phase1MacroList!;
}

export function isPhase1MacroCell(h3Index: string): boolean {
  const set = ensurePhase1MacroCells();
  const macro = getParentCell(h3Index, MACRO_RESOLUTION);
  return set.has(macro);
}

/**
 * Calcula deterministicamente bioma real (Natural Earth), raridade, fase e preço base
 * para qualquer célula H3.
 */
export function computePlotMetadata({
  lat,
  lng,
  h3Index,
  isPentagon: isPentagonOverride,
  activeReleasePhase = ACTIVE_RELEASE_PHASE,
}: ComputePlotMetadataInput): PlotMetadata {
  const { biome, relief, regionWave } = computeTerrainTraits(lat, lng, h3Index);

  const pentagon =
    isPentagonOverride !== undefined
      ? isPentagonOverride
      : isValidCell(h3Index)
        ? isPentagon(h3Index)
        : false;

  let rarity: LandRarity = 'COMMON';
  if (biome !== 'OCEAN') {
    if (pentagon || biome === 'MOUNTAIN' || relief > 0.45) {
      rarity = 'EPIC';
    } else if (relief > 0.2 || biome === 'FOREST') {
      rarity = 'RARE';
    } else {
      rarity = 'COMMON';
    }
  }

  let releasePhase: ReleasePhase;
  if (isValidCell(h3Index) && isPhase1MacroCell(h3Index)) {
    releasePhase = 1;
  } else if (regionWave > -0.25) {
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
