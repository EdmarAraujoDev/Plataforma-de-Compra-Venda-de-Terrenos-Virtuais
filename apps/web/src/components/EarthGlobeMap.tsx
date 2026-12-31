import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import maplibregl, { type ExpressionSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { cellToBoundary, cellToLatLng, getResolution } from 'h3-js';
import {
  PLOT_RESOLUTION,
  type LandPlot,
  type PlotOverviewItem,
} from '@virtual-planet/shared';
import type { GridFilters, GridViewMode } from '../types/grid';
import type {
  BuildGridWorkerRequest,
  BuildGridWorkerResponse,
} from '../workers/h3Grid.worker';

export interface MapFlyTarget {
  h3Index: string | null;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  seq: number;
}

export interface MapPulseTarget {
  h3Index: string;
  seq: number;
}

export interface EarthGlobeMapProps {
  viewMode: GridViewMode;
  filters: GridFilters;
  soldPlots: Map<string, LandPlot>;
  overviewMap: Map<string, PlotOverviewItem>;
  selectedH3: string | null;
  flyTarget: MapFlyTarget | null;
  pulseTarget?: MapPulseTarget | null;
  onHoverChange: (h3Index: string | null) => void;
  onSelectPlot: (h3Index: string) => void;
  onResolutionChange?: (resolution: 2 | 3 | 4 | 5) => void;
  onZoomChange?: (zoom: number) => void;
  onBboxPlotsRequest?: (bbox: [number, number, number, number]) => void;
  onFilteredCountChange?: (count: number) => void;
  onConnectedCountsChange?: (counts: Record<string, number>) => void;
}

const SATELLITE_TILES_URL =
  import.meta.env.VITE_SATELLITE_TILES_URL ||
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const LABELS_TILES_URL =
  import.meta.env.VITE_LABELS_TILES_URL ||
  'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

const TERRAIN_TILES_URL =
  import.meta.env.VITE_TERRAIN_TILES_URL ||
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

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

function buildFilterExpression(
  filters: GridFilters,
): ExpressionSpecification | null {
  const conditions: ExpressionSpecification[] = [];

  if (filters.status === 'AVAILABLE') {
    conditions.push(['==', ['get', 'isSold'], false]);
    conditions.push(['==', ['get', 'locked'], false]);
  } else if (filters.status === 'SOLD') {
    conditions.push(['==', ['get', 'isSold'], true]);
  } else if (filters.status === 'LISTED') {
    conditions.push(['==', ['get', 'hasActiveListing'], true]);
  }

  if (filters.phase === 'PHASE_1') {
    conditions.push(['==', ['get', 'releasePhase'], 1]);
  } else if (filters.phase === 'PHASE_2_3') {
    conditions.push(['>', ['get', 'releasePhase'], 1]);
  }

  if (filters.rarity !== 'ALL') {
    conditions.push(['==', ['get', 'rarity'], filters.rarity]);
  }

  if (conditions.length === 0) return null;
  return ['all', ...conditions] as ExpressionSpecification;
}

function buildFillColorExpression(
  viewMode: GridViewMode,
): ExpressionSpecification {
  if (viewMode === 'market') {
    return [
      'case',
      ['==', ['get', 'hasActiveListing'], true],
      '#10B981',
      ['==', ['get', 'isSold'], true],
      '#7e22ce',
      ['==', ['get', 'locked'], true],
      '#0f172a',
      '#1e293b',
    ];
  }

  if (viewMode === 'phases') {
    return [
      'case',
      ['==', ['get', 'isSold'], true],
      '#f59e0b',
      ['==', ['get', 'releasePhase'], 1],
      '#14b8a6',
      ['==', ['get', 'releasePhase'], 2],
      '#334155',
      '#0f172a',
    ];
  }

  if (viewMode === 'rarity') {
    return [
      'case',
      ['==', ['get', 'isSold'], true],
      '#f59e0b',
      ['==', ['get', 'locked'], true],
      '#0f172a',
      ['==', ['get', 'rarity'], 'EPIC'],
      '#d946ef',
      ['==', ['get', 'rarity'], 'RARE'],
      '#22d3ee',
      '#0ea5e9',
    ];
  }

  if (viewMode === 'heat') {
    return [
      'case',
      ['==', ['get', 'hasActiveListing'], true],
      '#10B981',
      ['==', ['get', 'isSold'], true],
      '#f97316',
      ['>', ['coalesce', ['get', 'overviewCount'], 0], 5],
      '#ef4444',
      ['>', ['coalesce', ['get', 'overviewCount'], 0], 0],
      '#f59e0b',
      ['==', ['get', 'locked'], true],
      '#0f172a',
      '#1e293b',
    ];
  }

  // Modo padrão (Satélite / Biomas)
  return [
    'case',
    ['==', ['get', 'hasActiveListing'], true],
    '#10B981',
    ['!=', ['get', 'customColor'], ''],
    ['get', 'customColor'],
    ['==', ['get', 'isSold'], true],
    '#f59e0b',
    ['==', ['get', 'locked'], true],
    '#0f172a',
    '#22d3ee',
  ];
}

function buildFillOpacityExpression(
  viewMode: GridViewMode,
): ExpressionSpecification {
  if (viewMode === 'biomes') {
    return [
      'case',
      ['==', ['get', 'hasActiveListing'], true],
      0.52,
      ['==', ['get', 'isSold'], true],
      0.45,
      ['==', ['get', 'locked'], true],
      0.58,
      0.04,
    ];
  }

  if (viewMode === 'heat') {
    return [
      'case',
      ['==', ['get', 'hasActiveListing'], true],
      0.62,
      ['==', ['get', 'isSold'], true],
      0.56,
      ['>', ['coalesce', ['get', 'overviewCount'], 0], 0],
      0.52,
      ['==', ['get', 'locked'], true],
      0.55,
      0.16,
    ];
  }

  return [
    'case',
    ['==', ['get', 'hasActiveListing'], true],
    0.58,
    ['==', ['get', 'isSold'], true],
    0.5,
    ['==', ['get', 'locked'], true],
    0.52,
    0.34,
  ];
}

class MapErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#050816] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-slate-400/20 bg-[#0b1120] p-6 shadow-xl">
            <h2 className="text-base font-semibold text-white">
              Falha ao iniciar o globo 3D
            </h2>
            <p className="mt-2 text-xs text-slate-400">
              O contexto gráfico WebGL encontrou um problema neste dispositivo.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-[44px] w-full rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] hover:bg-cyan-300"
            >
              Recarregar Planeta
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function EarthGlobeMap({
  viewMode,
  filters,
  soldPlots,
  overviewMap,
  selectedH3,
  flyTarget,
  pulseTarget,
  onHoverChange,
  onSelectPlot,
  onResolutionChange,
  onZoomChange,
  onBboxPlotsRequest,
  onFilteredCountChange,
  onConnectedCountsChange,
}: EarthGlobeMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const isMapReadyRef = useRef(false);
  const [contextLost, setContextLost] = useState(false);

  const soldPlotsRef = useRef(soldPlots);
  const overviewMapRef = useRef(overviewMap);
  const callbacksRef = useRef({
    onHoverChange,
    onSelectPlot,
    onResolutionChange,
    onZoomChange,
    onBboxPlotsRequest,
    onFilteredCountChange,
    onConnectedCountsChange,
  });

  soldPlotsRef.current = soldPlots;
  overviewMapRef.current = overviewMap;
  callbacksRef.current = {
    onHoverChange,
    onSelectPlot,
    onResolutionChange,
    onZoomChange,
    onBboxPlotsRequest,
    onFilteredCountChange,
    onConnectedCountsChange,
  };

  const requestGridBuild = useCallback(() => {
    const map = mapRef.current;
    const worker = workerRef.current;
    if (!map || !worker || !isMapReadyRef.current) return;

    const zoom = map.getZoom();
    const center = map.getCenter();
    requestIdRef.current += 1;

    const payload: BuildGridWorkerRequest = {
      type: 'BUILD_GRID',
      requestId: requestIdRef.current,
      zoom,
      center: [center.lng, center.lat],
      soldPlots: Array.from(soldPlotsRef.current.entries()),
      overviewItems: Array.from(overviewMapRef.current.values()),
    };

    worker.postMessage(payload);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isLowMemMobile =
      typeof window !== 'undefined' && window.innerWidth < 768;

    const worker = new Worker(
      new URL('../workers/h3Grid.worker.ts', import.meta.url),
      { type: 'module' },
    );
    workerRef.current = worker;

    const map = new maplibregl.Map({
      container,
      center: [-46.6, -15.8],
      zoom: 1.9,
      pitch: 12,
      bearing: 0,
      minZoom: 1.3,
      maxZoom: 14,
      maxPitch: 70,
      attributionControl: false,
      style: {
        version: 8,
        projection: { type: 'globe' },
        sky: {
          'sky-color': '#050816',
          'sky-horizon-blend': 0.5,
          'horizon-color': '#0c4a6e',
          'horizon-fog-blend': 0.6,
          'fog-color': '#071b2e',
          'fog-ground-blend': 0.12,
          'atmosphere-blend': [
            'interpolate',
            ['linear'],
            ['zoom'],
            0,
            1,
            10,
            1,
            12,
            0,
          ],
        },
        sources: {
          satellite: {
            type: 'raster',
            tiles: [SATELLITE_TILES_URL],
            tileSize: 256,
            maxzoom: 18,
            attribution: 'Tiles © Esri',
          },
          labels: {
            type: 'raster',
            tiles: [LABELS_TILES_URL],
            tileSize: 256,
            maxzoom: 18,
          },
          terrain: {
            type: 'raster-dem',
            tiles: [TERRAIN_TILES_URL],
            tileSize: 256,
            encoding: 'terrarium',
            maxzoom: 15,
          },
          'h3-grid': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
          'h3-hover': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
          'h3-selected': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
          empires: {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
          'empire-labels': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
          'h3-purchase-pulse': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          },
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#050816' },
          },
          {
            id: 'satellite-layer',
            type: 'raster',
            source: 'satellite',
          },
          {
            id: 'labels-layer',
            type: 'raster',
            source: 'labels',
            paint: {
              'raster-opacity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                3.5,
                0,
                5.5,
                0.85,
              ],
            },
          },
          {
            id: 'h3-fill',
            type: 'fill',
            source: 'h3-grid',
            paint: {
              'fill-color': buildFillColorExpression('biomes'),
              'fill-opacity': buildFillOpacityExpression('biomes'),
            },
          },
          {
            id: 'h3-line',
            type: 'line',
            source: 'h3-grid',
            paint: {
              'line-color': '#7dd3fc',
              'line-width': [
                'interpolate',
                ['linear'],
                ['zoom'],
                2,
                0.6,
                8,
                1.0,
              ],
              'line-opacity': [
                'case',
                ['>=', ['coalesce', ['get', 'connectedCount'], 0], 2],
                0.05,
                0.28,
              ],
            },
          },
          {
            id: 'empires-outline-glow',
            type: 'line',
            source: 'empires',
            paint: {
              'line-color': ['coalesce', ['get', 'color'], '#F59E0B'],
              'line-width': 6,
              'line-blur': 3,
              'line-opacity': 0.42,
            },
          },
          {
            id: 'empires-outline',
            type: 'line',
            source: 'empires',
            paint: {
              'line-color': ['coalesce', ['get', 'color'], '#F59E0B'],
              'line-width': 2.2,
              'line-opacity': 0.95,
            },
          },
          {
            id: 'empires-labels',
            type: 'symbol',
            source: 'empire-labels',
            minzoom: 7.8,
            layout: {
              'text-field': ['get', 'title'],
              'text-size': 12,
              'text-anchor': 'center',
              'text-allow-overlap': false,
            },
            paint: {
              'text-color': '#F8FAFC',
              'text-halo-color': '#050816',
              'text-halo-width': 1.8,
            },
          },
          {
            id: 'h3-purchase-pulse-ring',
            type: 'circle',
            source: 'h3-purchase-pulse',
            paint: {
              'circle-radius': 8,
              'circle-color': 'rgba(34, 211, 238, 0.15)',
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#22D3EE',
              'circle-opacity': 0,
              'circle-stroke-opacity': 0,
            },
          },
          {
            id: 'h3-hover-line',
            type: 'line',
            source: 'h3-hover',
            paint: {
              'line-color': '#67e8f9',
              'line-width': 2,
              'line-opacity': 0.95,
            },
          },
          {
            id: 'h3-selected-extrusion',
            type: 'fill-extrusion',
            source: 'h3-selected',
            paint: {
              'fill-extrusion-color': '#22D3EE',
              'fill-extrusion-height': 450,
              'fill-extrusion-base': 0,
              'fill-extrusion-opacity': 0.28,
            },
          },
          {
            id: 'h3-selected-glow',
            type: 'line',
            source: 'h3-selected',
            paint: {
              'line-color': '#22D3EE',
              'line-width': 6,
              'line-blur': 3,
              'line-opacity': 0.45,
            },
          },
          {
            id: 'h3-selected-line',
            type: 'line',
            source: 'h3-selected',
            paint: {
              'line-color': '#67e8f9',
              'line-width': 2,
              'line-opacity': 1,
            },
          },
        ],
      },
    });

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      'bottom-right',
    );
    mapRef.current = map;

    let orbitRafId: number | null = null;
    let orbitPausedByUser = false;

    const pauseOrbit = () => {
      orbitPausedByUser = true;
      if (orbitRafId !== null) {
        cancelAnimationFrame(orbitRafId);
        orbitRafId = null;
      }
    };

    const runOrbitStep = () => {
      if (orbitPausedByUser || !isMapReadyRef.current) return;
      if (typeof document === 'undefined' || !document.hidden) {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.04, c.lat]);
      }
      orbitRafId = requestAnimationFrame(runOrbitStep);
    };

    worker.onmessage = (event: MessageEvent<BuildGridWorkerResponse>) => {
      const data = event.data;
      if (!data || data.type !== 'GRID_READY') return;
      if (data.requestId !== requestIdRef.current) return;

      const source = map.getSource('h3-grid') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (source) {
        source.setData(
          data.featureCollection as unknown as Parameters<
            maplibregl.GeoJSONSource['setData']
          >[0],
        );
      }

      const empiresSrc = map.getSource('empires') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (empiresSrc) {
        empiresSrc.setData(
          data.empiresGeoJson as unknown as Parameters<
            maplibregl.GeoJSONSource['setData']
          >[0],
        );
      }

      const empireLabelsSrc = map.getSource('empire-labels') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (empireLabelsSrc) {
        empireLabelsSrc.setData(
          data.empireLabelsGeoJson as unknown as Parameters<
            maplibregl.GeoJSONSource['setData']
          >[0],
        );
      }

      callbacksRef.current.onResolutionChange?.(data.resolution);
      callbacksRef.current.onFilteredCountChange?.(data.landCount);
      callbacksRef.current.onConnectedCountsChange?.(data.connectedCountsByH3);
    };

    let moveEndTimer: ReturnType<typeof setTimeout> | null = null;

    map.on('style.load', () => {
      map.setProjection({ type: 'globe' });
      if (!isLowMemMobile) {
        try {
          map.setTerrain({ source: 'terrain', exaggeration: 1.35 });
        } catch {
          // Fallback silencioso caso terrain não seja suportado
        }
      }
    });

    map.on('error', (err) => {
      if ((err as { sourceId?: string })?.sourceId === 'terrain') {
        try {
          map.setTerrain(null);
        } catch {
          // Ignora
        }
      }
    });

    map.on('load', () => {
      isMapReadyRef.current = true;
      requestGridBuild();
      callbacksRef.current.onZoomChange?.(map.getZoom());
      orbitRafId = requestAnimationFrame(runOrbitStep);
    });

    const handleMoveEnd = () => {
      const zoom = map.getZoom();
      callbacksRef.current.onZoomChange?.(zoom);

      if (moveEndTimer) clearTimeout(moveEndTimer);
      moveEndTimer = setTimeout(() => {
        requestGridBuild();

        if (zoom >= 7.4) {
          const bounds = map.getBounds();
          callbacksRef.current.onBboxPlotsRequest?.([
            bounds.getWest(),
            bounds.getSouth(),
            bounds.getEast(),
            bounds.getNorth(),
          ]);
        }
      }, 180);
    };

    map.on('moveend', handleMoveEnd);

    map.on('mousemove', 'h3-fill', (e) => {
      const feature = e.features?.[0];
      const h3Index = feature?.properties?.h3Index as string | undefined;
      if (!h3Index) return;

      map.getCanvas().style.cursor = 'pointer';
      const hoverSrc = map.getSource('h3-hover') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (hoverSrc && feature?.geometry) {
        hoverSrc.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { h3Index },
              geometry: feature.geometry as unknown as {
                type: 'Polygon';
                coordinates: number[][][];
              },
            },
          ],
        } as Parameters<maplibregl.GeoJSONSource['setData']>[0]);
      }
      callbacksRef.current.onHoverChange(h3Index);
    });

    map.on('mouseleave', 'h3-fill', () => {
      map.getCanvas().style.cursor = '';
      const hoverSrc = map.getSource('h3-hover') as
        | maplibregl.GeoJSONSource
        | undefined;
      hoverSrc?.setData({ type: 'FeatureCollection', features: [] });
      callbacksRef.current.onHoverChange(null);
    });

    let lastPinchTime = 0;
    const handleTouchStartPinch = (ev: TouchEvent) => {
      pauseOrbit();
      if (ev.touches.length > 1) {
        lastPinchTime = Date.now();
      }
    };

    map.on('click', 'h3-fill', (e) => {
      if (Date.now() - lastPinchTime < 450) return;
      pauseOrbit();
      const feature = e.features?.[0];
      const h3Index = feature?.properties?.h3Index as string | undefined;
      if (!h3Index) return;

      const res = getResolution(h3Index);
      if (res < PLOT_RESOLUTION) {
        const [lat, lng] = cellToLatLng(h3Index);
        const nextZoom = res === 2 ? 4.6 : res === 3 ? 6.4 : 8.2;
        map.flyTo({
          center: [lng, lat],
          zoom: nextZoom,
          speed: 1.35,
          curve: 1.4,
          essential: true,
        });
        return;
      }

      callbacksRef.current.onSelectPlot(h3Index);
      const [lat, lng] = cellToLatLng(h3Index);
      map.flyTo({
        center: [lng, lat],
        zoom: Math.max(map.getZoom(), 9.8),
        pitch: 54,
        bearing: 18,
        speed: 1.25,
        curve: 1.45,
        essential: true,
      });
    });

    const canvas = map.getCanvas();
    const handleLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };

    canvas.addEventListener('webglcontextlost', handleLost, false);
    canvas.addEventListener('webglcontextrestored', handleRestored, false);
    container.addEventListener('pointerdown', pauseOrbit, { passive: true });
    container.addEventListener('touchstart', handleTouchStartPinch, {
      passive: true,
    });
    container.addEventListener('wheel', pauseOrbit, { passive: true });

    return () => {
      isMapReadyRef.current = false;
      if (orbitRafId !== null) cancelAnimationFrame(orbitRafId);
      if (moveEndTimer) clearTimeout(moveEndTimer);
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      container.removeEventListener('pointerdown', pauseOrbit);
      container.removeEventListener('touchstart', handleTouchStartPinch);
      container.removeEventListener('wheel', pauseOrbit);
      worker.terminate();
      workerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [requestGridBuild]);

  // Atualiza dados no worker quando soldPlots ou overviewMap mudam
  useEffect(() => {
    requestGridBuild();
  }, [soldPlots, overviewMap, requestGridBuild]);

  // Atualiza paint e filter nativos do MapLibre sem recriar geometria ou fazer fetch
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapReadyRef.current) return;

    if (map.getLayer('h3-fill')) {
      map.setPaintProperty(
        'h3-fill',
        'fill-color',
        buildFillColorExpression(viewMode),
      );
      map.setPaintProperty(
        'h3-fill',
        'fill-opacity',
        buildFillOpacityExpression(viewMode),
      );

      const filterExpr = buildFilterExpression(filters);
      map.setFilter('h3-fill', filterExpr);
      map.setFilter('h3-line', filterExpr);
    }
  }, [viewMode, filters]);

  // Destaca hexágono selecionado com borda dupla + fill-extrusion holográfica
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapReadyRef.current) return;

    const selectedSrc = map.getSource('h3-selected') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!selectedSrc) return;

    if (!selectedH3) {
      selectedSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const ring = normalizeAntimeridianRing(
      cellToBoundary(selectedH3, true) as Array<[number, number]>,
    );

    selectedSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { h3Index: selectedH3 },
          geometry: {
            type: 'Polygon',
            coordinates: [ring],
          },
        },
      ],
    });
  }, [selectedH3]);

  // Executa flyTo cinematográfico quando solicitado pelo HUD / Busca / Drawers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapReadyRef.current || !flyTarget) return;

    if (flyTarget.h3Index) {
      const [lat, lng] = cellToLatLng(flyTarget.h3Index);
      map.flyTo({
        center: [lng, lat],
        zoom: flyTarget.zoom ?? 9.8,
        pitch: flyTarget.pitch ?? 54,
        bearing: flyTarget.bearing ?? 18,
        speed: 1.25,
        curve: 1.45,
        essential: true,
      });
    } else {
      map.flyTo({
        zoom: flyTarget.zoom ?? 2.1,
        pitch: flyTarget.pitch ?? 0,
        bearing: flyTarget.bearing ?? 0,
        speed: 1.25,
        curve: 1.4,
        essential: true,
      });
    }
  }, [flyTarget]);

  // Pulso luminoso pós-compra (~1.4s)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapReadyRef.current || !pulseTarget) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const pulseSrc = map.getSource('h3-purchase-pulse') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!pulseSrc || !map.getLayer('h3-purchase-pulse-ring')) return;

    const [lat, lng] = cellToLatLng(pulseTarget.h3Index);
    pulseSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Point',
            coordinates: [lng, lat],
          },
        },
      ],
    });

    let rafId = 0;
    const duration = 1400;
    const start = performance.now();

    const tick = (now: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        pulseSrc.setData({ type: 'FeatureCollection', features: [] });
        return;
      }
      const progress = Math.min(1, (now - start) / duration);
      const radius = 10 + progress * 62;
      const opacity = (1 - progress) * 0.9;

      if (map.getLayer('h3-purchase-pulse-ring')) {
        map.setPaintProperty('h3-purchase-pulse-ring', 'circle-radius', radius);
        map.setPaintProperty(
          'h3-purchase-pulse-ring',
          'circle-stroke-opacity',
          opacity,
        );
        map.setPaintProperty(
          'h3-purchase-pulse-ring',
          'circle-opacity',
          opacity * 0.35,
        );
      }

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        pulseSrc.setData({ type: 'FeatureCollection', features: [] });
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pulseTarget]);

  return (
    <MapErrorBoundary>
      <div
        className="relative h-screen w-screen touch-none bg-[#050816]"
        style={{ touchAction: 'none' }}
      >
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050816]/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-slate-400/20 bg-[#0b1120] p-6 shadow-xl">
              <h2 className="text-base font-semibold text-white">
                Contexto WebGL perdido
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                A GPU liberou a memória gráfica temporariamente.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 min-h-[44px] w-full rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] hover:bg-cyan-300"
              >
                Recarregar Planeta
              </button>
            </div>
          </div>
        )}

        <div ref={containerRef} className="h-full w-full" />
      </div>
    </MapErrorBoundary>
  );
}
