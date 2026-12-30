import type {
  LandBiome,
  LandPlotStatus,
  LandRarity,
  ReleasePhase,
} from './land.js';
import type { PlotTransaction } from './marketplace.js';

export interface EconomyRarityBreakdown {
  rarity: LandRarity;
  totalPhase1: number;
  soldCount: number;
  activeListings: number;
  floorPrice: string | null;
}

export interface EconomyBiomeBreakdown {
  biome: Exclude<LandBiome, 'OCEAN'>;
  totalPhase1: number;
  soldCount: number;
}

export interface PlanetEconomyStats {
  activePhase: ReleasePhase;
  totalPhase1LandPlots: number;
  soldPhase1Count: number;
  scarcityPercent: number;
  totalUsers: number;
  activeListingsCount: number;
  floorPrice: string | null;
  averageSecondaryPrice: string | null;
  primarySalesCount: number;
  secondarySalesCount: number;
  primaryVolume: string;
  secondaryVolume: string;
  totalVolume: string;
  simulatedTreasury: string;
  byRarity: EconomyRarityBreakdown[];
  byBiome: EconomyBiomeBreakdown[];
  updatedAt: string;
}

export interface PlotActivityItem extends PlotTransaction {
  label?: string;
  biome?: LandBiome;
  rarity?: LandRarity;
  releasePhase?: ReleasePhase;
}

export interface PlotSearchResult {
  h3Index: string;
  status: LandPlotStatus;
  label?: string;
  ownerName?: string;
  ownerAddress?: string | null;
  customColor?: string;
  biome?: LandBiome;
  rarity?: LandRarity;
  releasePhase?: ReleasePhase;
  locked?: boolean;
  price: string;
  hasActiveListing: boolean;
  listingPrice?: string;
}
