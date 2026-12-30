export type LandPlotStatus =
  | 'AVAILABLE'
  | 'SOLD'
  | 'RESERVED'
  | 'available'
  | 'for_sale'
  | 'owned'
  | 'reserved';

export interface LandPlot {
  h3Index: string;
  ownerAddress: string | null;
  status: LandPlotStatus;
  price: string;
  center?: {
    lat: number;
    lng: number;
  };
  updatedAt?: string;
}
