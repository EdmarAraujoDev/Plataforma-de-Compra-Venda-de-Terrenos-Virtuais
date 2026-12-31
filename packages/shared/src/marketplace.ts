import type { PaymentMethod, SupportedCurrency } from './currency.js';
import type { LandBiome, LandPlot, LandRarity, ReleasePhase } from './land.js';

export const PLATFORM_FEE_BPS = 500;
export const DEFAULT_BETA_BALANCE = '500.000000';

export interface PlotListingSummary {
  id: string;
  price: string;
  sellerAddress: string;
  sellerName?: string;
  createdAt: string;
}

export interface MarketplaceListing extends PlotListingSummary {
  h3Index: string;
  label?: string;
  customColor?: string;
  biome?: LandBiome;
  rarity?: LandRarity;
  releasePhase?: ReleasePhase;
}

export type PlotTransactionType = 'PRIMARY_CLAIM' | 'SECONDARY_SALE';

export interface PlotTransaction {
  id: string;
  h3Index: string;
  type: PlotTransactionType;
  sellerAddress?: string;
  sellerName?: string;
  buyerAddress: string;
  buyerName?: string;
  grossPrice: string;
  platformFee: string;
  netToSeller: string;
  paymentMethod?: PaymentMethod;
  paidCurrency?: SupportedCurrency;
  paidAmount?: string;
  fxRate?: number;
  createdAt: string;
}

export interface BuyListingResponse {
  plot: LandPlot;
  transaction: PlotTransaction;
  buyerBalance: string;
}

export interface PlotOverviewItem {
  macroCell: string;
  soldCount: number;
  listedCount: number;
  hasActiveListing: boolean;
}
