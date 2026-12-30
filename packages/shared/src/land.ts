import type { PlotListingSummary } from './marketplace.js';

export type LandPlotStatus =
  | 'AVAILABLE'
  | 'SOLD'
  | 'RESERVED'
  | 'available'
  | 'for_sale'
  | 'owned'
  | 'reserved';

export type LandBiome = 'OCEAN' | 'PLAINS' | 'FOREST' | 'DESERT' | 'MOUNTAIN';

export type LandRarity = 'COMMON' | 'RARE' | 'EPIC';

export type ReleasePhase = 1 | 2 | 3;

export interface LandPlot {
  h3Index: string;
  ownerAddress: string | null;
  ownerName?: string;
  status: LandPlotStatus;
  price: string;
  biome?: LandBiome;
  rarity?: LandRarity;
  releasePhase?: ReleasePhase;
  locked?: boolean;
  label?: string;
  description?: string;
  customColor?: string;
  listing?: PlotListingSummary | null;
  tokenId?: string;
  txHash?: string;
  chainId?: number;
  center?: {
    lat: number;
    lng: number;
  };
  updatedAt?: string;
}

export interface UpdatePlotCustomizationInput {
  label?: string | null;
  description?: string | null;
  customColor?: string | null;
}

export interface PlanetStats {
  activeReleasePhase: ReleasePhase;
  phase1Total: number;
  phase1Sold: number;
  totalSold: number;
  scarcityPercentage: number;
  phase2Locked: number;
  phase3Locked: number;
  soldByRarity: Record<LandRarity, number>;
}
