import {
  cellToBoundary,
  cellToChildren,
  cellToLatLng,
  cellsToMultiPolygon,
  getRes0Cells,
  gridDisk,
  isPentagon,
  latLngToCell,
} from 'h3-js';
import {
  computePlotMetadata,
  isLandLatLng,
  MACRO_RESOLUTION,
  PLOT_RESOLUTION,
  type LandPlot,
  type PlotOverviewItem,
} from '@virtual-planet/shared';

export interface BuildGridWorkerRequest {
  type: 'BUILD_GRID';
  requestId: number;
  zoom: number;
  center: [number, number]; // [lng, lat]
  soldPlots: Array<[string, LandPlot]>;
  overviewItems: PlotOverviewItem[];
}

export interface BuildGridWorkerResponse {
  type: 'GRID_READY';
  requestId: number;
  resolution: 2 | 3 | 4 | 5;
  featureCollection: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      id: number;
      geometry: {
        type: 'Polygon';
        coordinates: [number, number][][];
      };
      properties: {
        h3Index: string;
        res: number;
        biome: string;
        rarity: string;
        releasePhase: number;
        locked: boolean;
        isOcean: boolean;
        isSold: boolean;
        hasActiveListing: boolean;
        customColor: string;
        label: string;
        ownerName: string;
        price: string;
        overviewSoldCount: number;
        overviewHasListing: boolean;
        connectedCount: number;
      };
    }>;
  };
  empiresGeoJson: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      geometry: {
        type: 'Polygon' | 'MultiPolygon';
        coordinates: unknown;
      };
      properties: {
        ownerAddress: string;
        ownerName: string;
        territoryLabel: string;
        color: string;
        plotCount: number;
      };
    }>;
  };
  empireLabelsGeoJson: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      geometry: {
        type: 'Point';
        coordinates: [number, number];
      };
      properties: {
        title: string;
        color: string;
        plotCount: number;
      };
    }>;
  };
  connectedCountsByH3: Record<string, number>;
  landCount: number;
}

const MAX_FEATURES = 2000;

let terrestrialMacroCells: string[] | null = null;

function getTerrestrialMacroCells(): string[] {
  if (terrestrialMacroCells) return terrestrialMacroCells;

  const list: string[] = [];
  for (const root of getRes0Cells()) {
    for (const cell of cellToChildren(root, MACRO_RESOLUTION)) {
      const [lat, lng] = cellToLatLng(cell);
      if (isLandLatLng(lat, lng)) {
        list.push(cell);
      }
    }
  }
  terrestrialMacroCells = list.slice(0, MAX_FEATURES);
  return terrestrialMacroCells;
}

function getResolutionForZoom(zoom: number): 2 | 3 | 4 | 5 {
  if (zoom < 4.0) return 2;
  if (zoom < 5.8) return 3;
  if (zoom < 7.4) return 4;
  return PLOT_RESOLUTION;
}

function normalizeAntimeridianRing(
  boundary: Array<[number, number]>,
): [number, number][] {
  if (boundary.length === 0) return [];
  const ring: [number, number][] = [[boundary[0][0], boundary[0][1]]];

  for (let i = 1; i < boundary.length; i++) {
    let lng = boundary[i][0];
    const lat = boundary[i][1];
    const prevLng = ring[i - 1][0];

    if (lng - prevLng > 180) lng -= 360;
    else if (prevLng - lng > 180) lng += 360;

    ring.push([lng, lat]);
  }

  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

self.onmessage = (event: MessageEvent<BuildGridWorkerRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'BUILD_GRID') return;

  const resolution = getResolutionForZoom(msg.zoom);
  const [centerLng, centerLat] = msg.center;

  const soldMap = new Map<string, LandPlot>(msg.soldPlots);
  const overviewMap = new Map<string, PlotOverviewItem>(
    msg.overviewItems.map((item) => [item.macroCell, item]),
  );

  let cells: string[];
  if (resolution === 2) {
    cells = getTerrestrialMacroCells();
  } else {
    const k = resolution === 3 ? 16 : resolution === 4 ? 20 : 24;
    const centerCell = latLngToCell(centerLat, centerLng, resolution);
    cells = gridDisk(centerCell, k).slice(0, MAX_FEATURES);
  }

  const features: BuildGridWorkerResponse['featureCollection']['features'] = [];
  const connectedCountsByH3: Record<string, number> = {};
  const empireFeatures: BuildGridWorkerResponse['empiresGeoJson']['features'] = [];
  const empireLabelFeatures: BuildGridWorkerResponse['empireLabelsGeoJson']['features'] = [];

  const viewportSoldPlots: LandPlot[] = [];
  let landCount = 0;

  for (let i = 0; i < cells.length; i++) {
    const h3Index = cells[i];
    const [lat, lng] = cellToLatLng(h3Index);
    const meta = computePlotMetadata({
      lat,
      lng,
      h3Index,
      isPentagon: isPentagon(h3Index),
    });

    const isOcean = meta.biome === 'OCEAN';
    if (resolution > 2 && isOcean) {
      continue;
    }

    landCount++;

    const soldPlot = resolution === PLOT_RESOLUTION ? soldMap.get(h3Index) : undefined;
    if (soldPlot && soldPlot.ownerAddress) {
      viewportSoldPlots.push(soldPlot);
    }
    const overview = resolution <= 3 ? overviewMap.get(h3Index) : undefined;

    const ring = normalizeAntimeridianRing(
      cellToBoundary(h3Index, true) as Array<[number, number]>,
    );

    features.push({
      type: 'Feature',
      id: i + 1,
      geometry: {
        type: 'Polygon',
        coordinates: [ring],
      },
      properties: {
        h3Index,
        res: resolution,
        biome: meta.biome,
        rarity: meta.rarity,
        releasePhase: meta.releasePhase,
        locked: meta.locked,
        isOcean,
        isSold: Boolean(soldPlot) || Boolean(overview && overview.soldCount > 0),
        hasActiveListing:
          Boolean(soldPlot?.listing) || Boolean(overview?.hasActiveListing),
        customColor: soldPlot?.customColor ?? '',
        label: soldPlot?.label ?? '',
        ownerName: soldPlot?.ownerName ?? '',
        price: soldPlot?.listing?.price ?? soldPlot?.price ?? meta.basePrice,
        overviewSoldCount: overview?.soldCount ?? 0,
        overviewHasListing: overview?.hasActiveListing ?? false,
        connectedCount: 0,
      },
    });
  }

  // Efeito Império: agrupa lotes conectados por dono em Res 5
  if (resolution === PLOT_RESOLUTION && viewportSoldPlots.length > 0) {
    const byOwner = new Map<string, LandPlot[]>();
    for (const plot of viewportSoldPlots) {
      if (!plot.ownerAddress) continue;
      const key = plot.ownerAddress.toLowerCase();
      const arr = byOwner.get(key) ?? [];
      arr.push(plot);
      byOwner.set(key, arr);
    }

    for (const [, ownerPlots] of byOwner) {
      if (ownerPlots.length < 2) continue;
      const ownerSet = new Set(ownerPlots.map((p) => p.h3Index));
      const plotByH3 = new Map(ownerPlots.map((p) => [p.h3Index, p]));
      const visited = new Set<string>();

      for (const startPlot of ownerPlots) {
        if (visited.has(startPlot.h3Index)) continue;
        const component: string[] = [];
        const queue: string[] = [startPlot.h3Index];
        visited.add(startPlot.h3Index);

        while (queue.length > 0) {
          const cur = queue.shift()!;
          component.push(cur);
          for (const neighbor of gridDisk(cur, 1)) {
            if (ownerSet.has(neighbor) && !visited.has(neighbor)) {
              visited.add(neighbor);
              queue.push(neighbor);
            }
          }
        }

        if (component.length < 2) continue;

        for (const h3Id of component) {
          connectedCountsByH3[h3Id] = component.length;
        }

        const componentPlots = component
          .map((id) => plotByH3.get(id))
          .filter((p): p is LandPlot => Boolean(p));

        const ownerName =
          componentPlots.find((p) => p.ownerName)?.ownerName ||
          `${startPlot.ownerAddress!.slice(0, 6)}...${startPlot.ownerAddress!.slice(-4)}`;
        const territoryLabel =
          componentPlots.find((p) => p.label)?.label || ownerName;

        const colorCounts = new Map<string, number>();
        for (const p of componentPlots) {
          if (p.customColor) {
            colorCounts.set(p.customColor, (colorCounts.get(p.customColor) ?? 0) + 1);
          }
        }
        let dominantColor = '#F59E0B';
        let maxColorVotes = 0;
        for (const [col, count] of colorCounts) {
          if (count > maxColorVotes) {
            maxColorVotes = count;
            dominantColor = col;
          }
        }

        try {
          const rawMulti = cellsToMultiPolygon(component, true) as Array<
            Array<Array<[number, number]>>
          >;
          const normalizedMulti = rawMulti.map((poly) =>
            poly.map((ring) => normalizeAntimeridianRing(ring)),
          );

          if (normalizedMulti.length === 1) {
            empireFeatures.push({
              type: 'Feature',
              geometry: {
                type: 'Polygon',
                coordinates: normalizedMulti[0],
              },
              properties: {
                ownerAddress: startPlot.ownerAddress!,
                ownerName,
                territoryLabel,
                color: dominantColor,
                plotCount: component.length,
              },
            });
          } else if (normalizedMulti.length > 1) {
            empireFeatures.push({
              type: 'Feature',
              geometry: {
                type: 'MultiPolygon',
                coordinates: normalizedMulti,
              },
              properties: {
                ownerAddress: startPlot.ownerAddress!,
                ownerName,
                territoryLabel,
                color: dominantColor,
                plotCount: component.length,
              },
            });
          }
        } catch {
          // Ignora falha pontual de fusão geométrica
        }

        let sumLat = 0;
        let sumLng = 0;
        for (const id of component) {
          const [cLat, cLng] = cellToLatLng(id);
          sumLat += cLat;
          sumLng += cLng;
        }
        empireLabelFeatures.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [sumLng / component.length, sumLat / component.length],
          },
          properties: {
            title: `Império de ${territoryLabel} · ${component.length} lotes`,
            color: dominantColor,
            plotCount: component.length,
          },
        });
      }
    }

    for (const feat of features) {
      const count = connectedCountsByH3[feat.properties.h3Index];
      if (count) {
        feat.properties.connectedCount = count;
      }
    }
  }

  const response: BuildGridWorkerResponse = {
    type: 'GRID_READY',
    requestId: msg.requestId,
    resolution,
    featureCollection: {
      type: 'FeatureCollection',
      features,
    },
    empiresGeoJson: {
      type: 'FeatureCollection',
      features: empireFeatures,
    },
    empireLabelsGeoJson: {
      type: 'FeatureCollection',
      features: empireLabelFeatures,
    },
    connectedCountsByH3,
    landCount,
  };

  self.postMessage(response);
};
