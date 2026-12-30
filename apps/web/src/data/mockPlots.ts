import { cellToChildren, getRes0Cells } from 'h3-js';
import type { LandPlot } from '@virtual-planet/shared';

const MOCK_OWNERS = [
  '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE',
  '0x95222290DD7278Aa3Ddd389Cc1E1d165CC4BAfe5',
  '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8',
  '0xDA9dfA130Df4dE4673b89022EE50ff26f6EA73Cf',
];

export const DEFAULT_PLOT_PRICE = '0.05';

export function createMockSoldPlots(resolution = 2): Map<string, LandPlot> {
  const res0 = getRes0Cells();
  const allCells: string[] = [];

  for (const root of res0) {
    allCells.push(...cellToChildren(root, resolution));
  }

  const soldMap = new Map<string, LandPlot>();
  const targetCount = 14;
  const step = Math.floor(allCells.length / targetCount);

  for (let i = 0; i < targetCount; i++) {
    const index = (i * step + 137) % allCells.length;
    const h3Index = allCells[index];
    soldMap.set(h3Index, {
      h3Index,
      ownerAddress: MOCK_OWNERS[i % MOCK_OWNERS.length],
      status: 'SOLD',
      price: DEFAULT_PLOT_PRICE,
    });
  }

  return soldMap;
}

export function getLandPlotInfo(
  h3Index: string,
  soldPlots: Map<string, LandPlot>,
): LandPlot {
  return (
    soldPlots.get(h3Index) ?? {
      h3Index,
      ownerAddress: null,
      status: 'AVAILABLE',
      price: DEFAULT_PLOT_PRICE,
    }
  );
}
