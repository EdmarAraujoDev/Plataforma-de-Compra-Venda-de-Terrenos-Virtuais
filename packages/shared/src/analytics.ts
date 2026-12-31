import type { LandBiome, LandRarity } from './land.js';
import type { MarketplaceListing, PlotTransactionType } from './marketplace.js';

export type ExperienceMode = 'explore' | 'pro';

export interface CuratedPlotItem {
  category: 'destaque' | 'maisAcessivel' | 'raroDisponivel' | 'aVendaAgora';
  label: string;
  h3Index: string;
  lat: number;
  lng: number;
  locationName: string;
  rarity: LandRarity;
  biome: LandBiome;
  price: string;
  reason: string;
}

export interface NeighborCellStatus {
  h3Index: string;
  status: 'AVAILABLE' | 'SOLD' | 'LISTED' | 'OCEAN';
}

export interface PlotNeighborhoodAnalytics {
  ring1Total: number;
  ring1Sold: number;
  ring1Listed: number;
  ring1Available: number;
  ring1Neighbors: NeighborCellStatus[];
  ring2Total: number;
  ring2Sold: number;
  occupationScore: number;
  rarityFloorPrice: string | null;
  primaryBasePrice: string;
  spreadVsFloorPercent: number | null;
  sectorOccupationPercent: number;
  recentPricePoints: Array<{
    date: string;
    price: string;
    type: PlotTransactionType;
  }>;
}

export interface ProOpportunityItem extends MarketplaceListing {
  locationName: string;
  rarityFloorPrice: string | null;
  spreadVsFloorPercent: number | null;
  ring1Sold: number;
  ring1Total: number;
}

export interface ProStrategyOverview {
  priceTimeline: Array<{
    bucket: string;
    avgPrice: string;
    volume: string;
    salesCount: number;
  }>;
  hotSectors: Array<{
    macroCell: string;
    locationName: string;
    centerLat: number;
    centerLng: number;
    soldCount: number;
    totalPhase1: number;
    occupationPercent: number;
    listedCount: number;
    floorPrice: string | null;
  }>;
  opportunities: ProOpportunityItem[];
  updatedAt: string;
}
