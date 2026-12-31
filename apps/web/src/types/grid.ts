export type GridViewMode = 'biomes' | 'phases' | 'rarity' | 'market' | 'heat';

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
