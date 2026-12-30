import { cellToBoundary, cellToLatLng } from 'h3-js';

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
