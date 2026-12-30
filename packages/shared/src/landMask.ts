import { feature } from 'topojson-client';
import landAtlas from 'world-atlas/land-110m.json' with { type: 'json' };

type Ring = number[][];

interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

interface GeoJsonMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

interface GeoJsonFeature {
  type: 'Feature';
  geometry: GeoJsonPolygon | GeoJsonMultiPolygon | null;
}

interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

interface IndexedPolygon {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  outer: Ring;
  holes: Ring[];
}

let indexedPolygons: IndexedPolygon[] | null = null;

function computeRingBBox(ring: Ring) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const pt of ring) {
    const lng = pt[0];
    const lat = pt[1];
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  return { minLng, maxLng, minLat, maxLat };
}

function ensureIndexedPolygons(): IndexedPolygon[] {
  if (indexedPolygons) return indexedPolygons;

  const atlas = landAtlas as unknown as {
    objects: { land: unknown };
  };
  const geo = feature(
    atlas as unknown as Parameters<typeof feature>[0],
    atlas.objects.land as unknown as Parameters<typeof feature>[1],
  ) as unknown as GeoJsonFeatureCollection | GeoJsonFeature;

  const polygons: IndexedPolygon[] = [];

  const pushPolygonCoords = (rings: number[][][]) => {
    if (rings.length === 0) return;
    const outer = rings[0];
    const holes = rings.slice(1);
    const bbox = computeRingBBox(outer);
    polygons.push({ ...bbox, outer, holes });
  };

  if (geo.type === 'FeatureCollection') {
    for (const feat of geo.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type === 'Polygon') {
        pushPolygonCoords(feat.geometry.coordinates);
      } else if (feat.geometry.type === 'MultiPolygon') {
        for (const poly of feat.geometry.coordinates) {
          pushPolygonCoords(poly);
        }
      }
    }
  } else if (geo.type === 'Feature' && geo.geometry) {
    if (geo.geometry.type === 'Polygon') {
      pushPolygonCoords(geo.geometry.coordinates);
    } else if (geo.geometry.type === 'MultiPolygon') {
      for (const poly of geo.geometry.coordinates) {
        pushPolygonCoords(poly);
      }
    }
  }

  indexedPolygons = polygons;
  return polygons;
}

function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Checa se (lat, lng) cai em terra firme usando o dataset Natural Earth 110m (world-atlas)
 * com bounding boxes pré-indexadas por polígono.
 */
export function isLandLatLng(lat: number, lng: number): boolean {
  const polygons = ensureIndexedPolygons();
  for (const poly of polygons) {
    if (
      lng < poly.minLng ||
      lng > poly.maxLng ||
      lat < poly.minLat ||
      lat > poly.maxLat
    ) {
      continue;
    }

    if (!pointInRing(lng, lat, poly.outer)) {
      continue;
    }

    let inHole = false;
    for (const hole of poly.holes) {
      if (pointInRing(lng, lat, hole)) {
        inHole = true;
        break;
      }
    }

    if (!inHole) return true;
  }

  return false;
}
