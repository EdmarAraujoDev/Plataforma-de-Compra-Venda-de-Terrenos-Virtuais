import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cellToLatLng, gridDisk, isPentagon, isValidCell } from 'h3-js';
import {
  computePlotMetadata,
  getPhase1MacroCells,
  isPlotResolution,
  type LandPlot,
  type MarketplaceListing,
  type PlanetStats,
  type PlotOverviewItem,
  type PlotTransaction,
} from '@virtual-planet/shared';
import { BetaAuthModal } from './components/BetaAuthModal';
import { BetaProfileButton } from './components/BetaProfileButton';
import { BuyerGuideModal, type GuideTab } from './components/BuyerGuideModal';
import { CheckoutModal } from './components/CheckoutModal';
import { DeedShareModal } from './components/DeedShareModal';
import {
  EarthGlobeMap,
  type MapFlyTarget,
  type MapPulseTarget,
} from './components/EarthGlobeMap';
import { EconomyModal } from './components/EconomyModal';
import { GuidedDiscoveryBar } from './components/GuidedDiscoveryBar';
import { LandingPage } from './components/LandingPage';
import { MarketplaceDrawer } from './components/MarketplaceDrawer';
import { MyPlotsDrawer } from './components/MyPlotsDrawer';
import { PlotInspector } from './components/PlotInspector';
import { PlotSearchBar } from './components/PlotSearchBar';
import { ProStrategyDock } from './components/ProStrategyDock';
import { useBetaSession } from './contexts/BetaSessionContext';
import { useExperienceMode } from './contexts/ExperienceModeContext';
import {
  fetchCuratedPlots,
  fetchMarketplaceListings,
  fetchMyPlots,
  fetchPlanetEconomy,
  fetchPlanetStats,
  fetchPlotDetails,
  fetchPlotsByBbox,
  fetchPlotsOverview,
  fetchProStrategyOverview,
  type MarketplaceSort,
} from './services/plotsApi';
import {
  DEFAULT_GRID_FILTERS,
  type GridFilters,
  type GridViewMode,
} from './types/grid';

function buildDefaultPlot(h3Index: string): LandPlot {
  const [lat, lng] = cellToLatLng(h3Index);
  const meta = computePlotMetadata({
    lat,
    lng,
    h3Index,
    isPentagon: isPentagon(h3Index),
  });

  return {
    h3Index,
    ownerAddress: null,
    status: 'AVAILABLE',
    price: meta.basePrice,
    biome: meta.biome,
    rarity: meta.rarity,
    releasePhase: meta.releasePhase,
    locked: meta.locked,
    listing: null,
    center: { lat, lng },
  };
}

const VIEW_MODES: Array<{ id: GridViewMode; label: string }> = [
  { id: 'biomes', label: 'Biomas' },
  { id: 'phases', label: 'Fases' },
  { id: 'rarity', label: 'Raridade' },
  { id: 'market', label: 'Mercado' },
  { id: 'heat', label: 'Calor' },
];

const RESOLUTION_LABELS: Record<2 | 3 | 4 | 5, string> = {
  2: 'Resolução 2 · Visão orbital',
  3: 'Resolução 3 · Visão continental',
  4: 'Resolução 4 · Visão regional',
  5: 'Resolução 5 · Escala de cidade',
};

const LANDING_ENTERED_KEY = 'vp_entered_globe_v1';
const BUYER_GUIDE_SEEN_KEY = 'vp_buyer_guide_seen';

function hasSeenBuyerGuide(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(BUYER_GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function hasEnteredGlobePreviously(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(LANDING_ENTERED_KEY) === '1';
  } catch {
    return false;
  }
}

function getInitialDeepLinkPlot(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('plot');
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (isValidCell(normalized) && isPlotResolution(normalized)) {
    return normalized;
  }
  return null;
}

export default function App() {
  const { token } = useBetaSession();
  const { isPro, setMode } = useExperienceMode();
  const queryClient = useQueryClient();

  const initialDeepLinkPlot = useMemo(() => getInitialDeepLinkPlot(), []);

  const [showLanding, setShowLanding] = useState<boolean>(
    () => !initialDeepLinkPlot && !hasEnteredGlobePreviously(),
  );
  const [isLandingExiting, setIsLandingExiting] = useState<boolean>(false);

  const [activeResolution, setActiveResolution] = useState<2 | 3 | 4 | 5>(2);
  const [currentZoom, setCurrentZoom] = useState<number>(1.9);
  const [is3DTilt, setIs3DTilt] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<GridViewMode>('biomes');
  const [filters, setFilters] = useState<GridFilters>(DEFAULT_GRID_FILTERS);
  const [isFiltersOpen, setIsFiltersOpen] = useState<boolean>(false);
  const [filteredCount, setFilteredCount] = useState<number>(0);

  const [occupiedPlots, setOccupiedPlots] = useState<Map<string, LandPlot>>(
    () => new Map(),
  );
  const [overviewMap, setOverviewMap] = useState<Map<string, PlotOverviewItem>>(
    () => new Map(),
  );

  const [myPlots, setMyPlots] = useState<LandPlot[]>([]);
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [marketplaceSort, setMarketplaceSort] =
    useState<MarketplaceSort>('recent');
  const [isMyPlotsOpen, setIsMyPlotsOpen] = useState<boolean>(false);
  const [isMarketplaceOpen, setIsMarketplaceOpen] = useState<boolean>(false);
  const [isEconomyOpen, setIsEconomyOpen] = useState<boolean>(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [isBuyerGuideOpen, setIsBuyerGuideOpen] = useState<boolean>(false);
  const [buyerGuideInitialTab, setBuyerGuideInitialTab] =
    useState<GuideTab>('value');
  const [hasSeenGuide, setHasSeenGuide] = useState<boolean>(hasSeenBuyerGuide);
  const [connectedCountsByH3, setConnectedCountsByH3] = useState<
    Record<string, number>
  >({});
  const [pulseTarget, setPulseTarget] = useState<MapPulseTarget | null>(null);
  const [deedModalState, setDeedModalState] = useState<{
    isOpen: boolean;
    plot: LandPlot | null;
    transaction: PlotTransaction | null;
  }>({ isOpen: false, plot: null, transaction: null });
  const [planetStats, setPlanetStats] = useState<PlanetStats | null>(null);
  const [hoveredH3, setHoveredH3] = useState<string | null>(null);
  const [selectedH3, setSelectedH3] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<LandPlot | null>(null);
  const [isLoadingPlot, setIsLoadingPlot] = useState<boolean>(false);
  const [isApiOffline, setIsApiOffline] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const flySeqRef = useRef(0);
  const pulseSeqRef = useRef(0);
  const bboxAbortRef = useRef<AbortController | null>(null);

  const curatedQuery = useQuery({
    queryKey: ['plots-curated'],
    queryFn: fetchCuratedPlots,
    enabled: !isPro,
    staleTime: 20_000,
  });

  const proStrategyQuery = useQuery({
    queryKey: ['planet-pro-strategy'],
    queryFn: fetchProStrategyOverview,
    enabled: isPro,
    staleTime: 20_000,
  });

  const proEconomyQuery = useQuery({
    queryKey: ['planet-economy-dock'],
    queryFn: fetchPlanetEconomy,
    enabled: isPro,
    staleTime: 20_000,
  });

  const invalidateAnalyticsQueries = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['plots-curated'] });
    void queryClient.invalidateQueries({ queryKey: ['planet-pro-strategy'] });
    void queryClient.invalidateQueries({ queryKey: ['planet-economy-dock'] });
    void queryClient.invalidateQueries({ queryKey: ['plot-analytics'] });
  }, [queryClient]);

  const triggerFlyTo = useCallback(
    (
      h3Index: string | null,
      options?: { zoom?: number; pitch?: number; bearing?: number },
    ) => {
      flySeqRef.current += 1;
      setFlyTarget({
        h3Index,
        zoom: options?.zoom,
        pitch: options?.pitch,
        bearing: options?.bearing,
        seq: flySeqRef.current,
      });
    },
    [],
  );

  const hasActiveFilter =
    filters.status !== 'ALL' ||
    filters.phase !== 'ALL' ||
    filters.rarity !== 'ALL';

  const refreshStats = useCallback(() => {
    fetchPlanetStats()
      .then((stats) => {
        setPlanetStats(stats);
        setIsApiOffline(false);
      })
      .catch(() => {
        setIsApiOffline(true);
      });
  }, []);

  const refreshOverview = useCallback(() => {
    fetchPlotsOverview(2)
      .then((items) => {
        const map = new Map<string, PlotOverviewItem>();
        for (const item of items) {
          map.set(item.macroCell, item);
        }
        setOverviewMap(map);
        setIsApiOffline(false);
      })
      .catch(() => {
        setIsApiOffline(true);
      });
  }, []);

  const refreshListings = useCallback(
    (sortOverride?: MarketplaceSort) => {
      fetchMarketplaceListings(sortOverride ?? marketplaceSort)
        .then((items) => setListings(items))
        .catch(() => {
          // Silencioso
        });
    },
    [marketplaceSort],
  );

  const refreshMyPlots = useCallback(() => {
    if (!token) {
      setMyPlots([]);
      return;
    }
    fetchMyPlots(token)
      .then((plots) => setMyPlots(plots))
      .catch(() => setMyPlots([]));
  }, [token]);

  useEffect(() => {
    refreshOverview();
    refreshStats();
  }, [refreshOverview, refreshStats]);

  useEffect(() => {
    refreshListings(marketplaceSort);
  }, [marketplaceSort, refreshListings]);

  useEffect(() => {
    if (!token) {
      setMyPlots([]);
      setIsMyPlotsOpen(false);
      return;
    }
    refreshMyPlots();
  }, [token, refreshMyPlots]);

  useEffect(() => {
    return () => {
      bboxAbortRef.current?.abort();
    };
  }, []);

  const handleBboxPlotsRequest = useCallback(
    (bbox: [number, number, number, number]) => {
      bboxAbortRef.current?.abort();
      const controller = new AbortController();
      bboxAbortRef.current = controller;

      fetchPlotsByBbox(bbox, controller.signal)
        .then((plots) => {
          setOccupiedPlots((prev) => {
            const next = new Map(prev);
            for (const plot of plots) {
              if (plot.status !== 'AVAILABLE' && plot.status !== 'available') {
                next.set(plot.h3Index, plot);
              }
            }
            return next;
          });
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        });
    },
    [],
  );

  const hoveredPlot = useMemo(() => {
    if (!hoveredH3) return null;
    return occupiedPlots.get(hoveredH3) ?? buildDefaultPlot(hoveredH3);
  }, [hoveredH3, occupiedPlots]);

  const handleSelectPlot = useCallback(
    async (h3Index: string, shouldFlyTo = false) => {
      setSelectedH3(h3Index);
      if (shouldFlyTo) {
        triggerFlyTo(h3Index, {
          zoom: 9.8,
          pitch: is3DTilt ? 54 : 0,
          bearing: is3DTilt ? 18 : 0,
        });
      }
      setSelectedPlot(occupiedPlots.get(h3Index) ?? buildDefaultPlot(h3Index));
      setIsLoadingPlot(true);

      try {
        const freshPlot = await fetchPlotDetails(h3Index);
        setSelectedPlot(freshPlot);
        if (freshPlot.status !== 'AVAILABLE' && freshPlot.status !== 'available') {
          setOccupiedPlots((prev) => {
            const next = new Map(prev);
            next.set(h3Index, freshPlot);
            return next;
          });
        }
      } catch {
        setToastMessage('Erro ao consultar detalhes atualizados do lote.');
      } finally {
        setIsLoadingPlot(false);
      }
    },
    [occupiedPlots, triggerFlyTo, is3DTilt],
  );

  const handlePlotClaimed = useCallback(
    (updatedPlot: LandPlot) => {
      setOccupiedPlots((prev) => {
        const next = new Map(prev);
        next.set(updatedPlot.h3Index, updatedPlot);
        return next;
      });
      setMyPlots((prev) => [
        updatedPlot,
        ...prev.filter((p) => p.h3Index !== updatedPlot.h3Index),
      ]);
      setSelectedPlot(updatedPlot);
      setToastMessage(
        `Lote ${updatedPlot.h3Index} adquirido com sucesso (Fase 1 — Beta)!`,
      );
      refreshStats();
      refreshOverview();
      invalidateAnalyticsQueries();
    },
    [refreshStats, refreshOverview, invalidateAnalyticsQueries],
  );

  const handlePlotUpdated = useCallback((updatedPlot: LandPlot) => {
    setOccupiedPlots((prev) => {
      const next = new Map(prev);
      next.set(updatedPlot.h3Index, updatedPlot);
      return next;
    });
    setMyPlots((prev) =>
      prev.map((p) => (p.h3Index === updatedPlot.h3Index ? updatedPlot : p)),
    );
    setSelectedPlot(updatedPlot);
    setToastMessage('Terreno atualizado com sucesso!');
  }, []);

  const handleSecondaryPurchase = useCallback(
    (updatedPlot: LandPlot) => {
      setOccupiedPlots((prev) => {
        const next = new Map(prev);
        next.set(updatedPlot.h3Index, updatedPlot);
        return next;
      });
      setSelectedPlot(updatedPlot);
      setToastMessage(
        `Compra secundária concluída! Lote ${updatedPlot.h3Index} agora é seu.`,
      );
      refreshMyPlots();
      refreshListings();
      refreshOverview();
      invalidateAnalyticsQueries();
    },
    [refreshMyPlots, refreshListings, refreshOverview, invalidateAnalyticsQueries],
  );

  const handleToggle2D3D = useCallback(() => {
    const next3D = !is3DTilt;
    setIs3DTilt(next3D);
    triggerFlyTo(selectedH3, {
      zoom: currentZoom,
      pitch: next3D ? 54 : 0,
      bearing: next3D ? 18 : 0,
    });
  }, [is3DTilt, selectedH3, currentZoom, triggerFlyTo]);

  const handleBackToOrbit = useCallback(() => {
    triggerFlyTo(null, { zoom: 2.1, pitch: 0, bearing: 0 });
  }, [triggerFlyTo]);

  const handleEnterFromLanding = useCallback(() => {
    if (isLandingExiting) return;
    try {
      sessionStorage.setItem(LANDING_ENTERED_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    setMode('explore');
    setIsLandingExiting(true);

    const firstPhase1Macro = getPhase1MacroCells()[0] ?? null;
    if (firstPhase1Macro) {
      triggerFlyTo(firstPhase1Macro, { zoom: 4.8, pitch: 38, bearing: 12 });
    }

    window.setTimeout(() => {
      setShowLanding(false);
      setIsLandingExiting(false);
    }, 320);
  }, [isLandingExiting, setMode, triggerFlyTo]);

  const handleReopenLanding = useCallback(() => {
    setIsLandingExiting(false);
    setShowLanding(true);
  }, []);

  const openBuyerGuide = useCallback((tab: GuideTab = 'value') => {
    setBuyerGuideInitialTab(tab);
    setIsBuyerGuideOpen(true);
    setHasSeenGuide(true);
    try {
      localStorage.setItem(BUYER_GUIDE_SEEN_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  }, []);

  const triggerPurchasePulse = useCallback((h3Index: string) => {
    pulseSeqRef.current += 1;
    setPulseTarget({ h3Index, seq: pulseSeqRef.current });
  }, []);

  const handleExpandTerritory = useCallback(
    (sourceH3: string) => {
      const neighbors = gridDisk(sourceH3, 1).filter((id) => id !== sourceH3);
      for (const candidate of neighbors) {
        if (occupiedPlots.has(candidate)) continue;
        const [lat, lng] = cellToLatLng(candidate);
        const meta = computePlotMetadata({
          lat,
          lng,
          h3Index: candidate,
          isPentagon: isPentagon(candidate),
        });
        if (meta.biome !== 'OCEAN' && !meta.locked) {
          void handleSelectPlot(candidate, true);
          setToastMessage('Vizinho disponível selecionado para expansão!');
          return;
        }
      }
      setToastMessage('Todos os vizinhos imediatos já estão ocupados.');
    },
    [occupiedPlots, handleSelectPlot],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (showLanding || event.key !== '?') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      openBuyerGuide();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLanding, openBuyerGuide]);

  // Deep-link ?plot=<h3Index>
  useEffect(() => {
    if (!initialDeepLinkPlot) return;
    const timer = window.setTimeout(() => {
      void handleSelectPlot(initialDeepLinkPlot, true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [initialDeepLinkPlot, handleSelectPlot]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const isHoveredOcean = hoveredPlot?.biome === 'OCEAN';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050816] text-slate-100">
      <EarthGlobeMap
        viewMode={viewMode}
        filters={filters}
        soldPlots={occupiedPlots}
        overviewMap={overviewMap}
        selectedH3={selectedH3}
        flyTarget={flyTarget}
        pulseTarget={pulseTarget}
        onHoverChange={setHoveredH3}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, false)}
        onResolutionChange={setActiveResolution}
        onZoomChange={setCurrentZoom}
        onBboxPlotsRequest={handleBboxPlotsRequest}
        onFilteredCountChange={setFilteredCount}
        onConnectedCountsChange={setConnectedCountsByH3}
      />

      {/* Landing Page em overlay sobre o globo 3D sem remontar o mapa */}
      <LandingPage
        isVisible={showLanding}
        isExiting={isLandingExiting}
        planetStats={planetStats}
        onEnterGlobe={handleEnterFromLanding}
      />

      {/* Topo Esquerdo: Compacto no Explorar, detalhado no Pro */}
      {!showLanding && (
      <div className="pointer-events-none fixed left-4 top-4 z-10 flex flex-col gap-2">
        <header className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-3.5 py-2 shadow-sm">
          <button
            type="button"
            onClick={handleReopenLanding}
            title="Voltar à página inicial"
            className="flex items-center gap-3 text-left transition hover:opacity-85"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-4 w-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 2.5 20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5Z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8.2 15.6 10.3v4.1L12 16.5l-3.6-2.1v-4.1L12 8.2Z"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight tracking-wide text-white">
                Planeta Virtual
              </h1>
              <p className="text-[10px] text-slate-400">
                {isPro ? 'Beta Core · Pro' : 'Página inicial'}
              </p>
            </div>
          </button>
        </header>

        <section
          className={`rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-3.5 py-2 shadow-sm ${
            isPro ? 'w-64 sm:w-72' : 'w-56 sm:w-64'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-200">
              {isPro ? 'Fase 1 — Gênesis' : 'Fase 1'}
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {planetStats
                ? isPro
                  ? `${planetStats.phase1Sold.toLocaleString('pt-BR')} / ${planetStats.phase1Total.toLocaleString('pt-BR')} lotes (${planetStats.scarcityPercentage.toFixed(0)}%)`
                  : `${planetStats.scarcityPercentage.toFixed(0)}% ocupada`
                : '...'}
            </span>
          </div>

          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-[#22D3EE] transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.max(planetStats?.scarcityPercentage ?? 0, 1))}%`,
              }}
            />
          </div>
        </section>

        {isPro && (
          <div className="pointer-events-auto mt-1 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => openBuyerGuide('value')}
              title="Abrir Guia Estratégico (atalho: ?)"
              className="relative inline-flex min-h-[36px] w-fit items-center gap-2 rounded-xl border border-slate-400/20 bg-[#0b1120]/90 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-sm transition hover:border-[#22D3EE]/50 hover:text-cyan-300"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.8"
                stroke="currentColor"
                className="h-3.5 w-3.5 text-[#22D3EE]"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18"
                />
              </svg>
              <span className="hidden sm:inline">Dicas de Compra</span>
              <span className="sm:hidden">Dicas</span>
              {!hasSeenGuide && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#22D3EE]" />
              )}
            </button>
            <div className="hidden md:block">
            <ProStrategyDock
              strategy={proStrategyQuery.data ?? null}
              economy={proEconomyQuery.data ?? null}
              isLoading={proStrategyQuery.isLoading}
              onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
              onSelectSector={(macroCell) =>
                triggerFlyTo(macroCell, {
                  zoom: 6.2,
                  pitch: is3DTilt ? 45 : 0,
                })
              }
            />
            </div>
          </div>
        )}
      </div>
      )}

      {/* Topo Central: Barra de Busca (Ctrl+K) */}
      {!showLanding && (
      <div className="fixed left-1/2 top-4 z-10 hidden -translate-x-1/2 lg:flex">
        <PlotSearchBar
          onSelectResult={(h3Index) => void handleSelectPlot(h3Index, true)}
        />
      </div>
      )}

      {/* Topo Direito: Barra única unificada */}
      {!showLanding && (
      <BetaProfileButton
        myPlotsCount={myPlots.length}
        listingsCount={listings.length}
        isMyPlotsOpen={isMyPlotsOpen}
        isMarketplaceOpen={isMarketplaceOpen}
        onToggleMyPlots={() => {
          setIsMyPlotsOpen((prev) => !prev);
          setIsMarketplaceOpen(false);
        }}
        onToggleMarketplace={() => {
          setIsMarketplaceOpen((prev) => !prev);
          setIsMyPlotsOpen(false);
        }}
        onOpenEconomy={() => setIsEconomyOpen(true)}
        onNotify={(msg) => setToastMessage(msg)}
      />
      )}

      {/* Banner de API Offline */}
      {isApiOffline && (
        <div
          role="alert"
          className="fixed left-1/2 top-16 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/40 bg-[#0b1120]/95 px-4 py-2 text-xs text-amber-200 shadow-lg"
        >
          <span>Sem conexão com a API — verifique o servidor</span>
          <button
            type="button"
            onClick={() => {
              refreshOverview();
              refreshStats();
              refreshListings();
            }}
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-[#050816] hover:bg-amber-300"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Gaveta Meus Terrenos */}
      <MyPlotsDrawer
        isOpen={isMyPlotsOpen}
        plots={myPlots}
        selectedH3={selectedH3}
        onClose={() => setIsMyPlotsOpen(false)}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
        onExplorePhase1={() => {
          const firstMacro = getPhase1MacroCells()[0];
          if (firstMacro) triggerFlyTo(firstMacro, { zoom: 4.8, pitch: 25 });
        }}
      />

      {/* Gaveta Mercado Secundário */}
      <MarketplaceDrawer
        isOpen={isMarketplaceOpen}
        listings={listings}
        sort={marketplaceSort}
        selectedH3={selectedH3}
        onSortChange={setMarketplaceSort}
        onClose={() => setIsMarketplaceOpen(false)}
        onSelectListing={(h3Index) => void handleSelectPlot(h3Index, true)}
      />

      {/* Rodapé Esquerdo: Dock de camadas no Pro, ou botão Voltar à Órbita no Explorar */}
      {!showLanding && (isPro ? (
        <div className="fixed bottom-4 left-4 z-10 flex flex-col gap-2 pb-[env(safe-area-inset-bottom)]">
        {isFiltersOpen && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.94] px-3 py-2 text-[11px] shadow-sm">
            <select
              aria-label="Filtrar por status"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as GridFilters['status'],
                }))
              }
              className="rounded-lg border border-slate-400/20 bg-slate-900 px-2 py-1 text-slate-200 outline-none"
            >
              <option value="ALL">Status: Todos</option>
              <option value="AVAILABLE">Disponíveis</option>
              <option value="SOLD">Ocupados</option>
              <option value="LISTED">À venda</option>
            </select>

            <select
              aria-label="Filtrar por fase"
              value={filters.phase}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  phase: e.target.value as GridFilters['phase'],
                }))
              }
              className="rounded-lg border border-slate-400/20 bg-slate-900 px-2 py-1 text-slate-200 outline-none"
            >
              <option value="ALL">Fase: Todas</option>
              <option value="PHASE_1">Fase 1</option>
              <option value="PHASE_2_3">Fases 2-3</option>
            </select>

            <select
              aria-label="Filtrar por raridade"
              value={filters.rarity}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  rarity: e.target.value as GridFilters['rarity'],
                }))
              }
              className="rounded-lg border border-slate-400/20 bg-slate-900 px-2 py-1 text-slate-200 outline-none"
            >
              <option value="ALL">Raridade: Todas</option>
              <option value="COMMON">COMMON</option>
              <option value="RARE">RARE</option>
              <option value="EPIC">EPIC</option>
            </select>

            <span className="font-mono tabular-nums text-slate-400">
              {filteredCount.toLocaleString('pt-BR')} visíveis
            </span>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_GRID_FILTERS)}
                className="rounded-lg border border-slate-400/20 bg-slate-800 px-2 py-1 font-medium text-slate-200 hover:text-white"
              >
                Limpar
              </button>
            )}
          </div>
        )}

        <div className="rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] p-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <nav
              aria-label="Camadas do planeta"
              className="flex items-center gap-1"
            >
              {VIEW_MODES.map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-[#22D3EE] font-semibold text-[#050816]'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </nav>

            <span className="h-4 w-px bg-slate-400/20" />

            <button
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                isFiltersOpen || hasActiveFilter
                  ? 'bg-[#22D3EE]/20 text-[#22D3EE]'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-3.5 w-3.5"
              >
                <path
                  fillRule="evenodd"
                  d="M2.628 1.601C5.028 1.206 7.49 1 10 1s4.973.206 7.372.601a.75.75 0 0 1 .628.74v2.288a2.25 2.25 0 0 1-.659 1.59l-4.682 4.683a2.25 2.25 0 0 0-.659 1.59v3.037c0 .684-.31 1.33-.844 1.757l-1.937 1.55A.75.75 0 0 1 8 18.25v-5.757a2.25 2.25 0 0 0-.659-1.591L2.659 6.22A2.25 2.25 0 0 1 2 4.629V2.34a.75.75 0 0 1 .628-.74Z"
                  clipRule="evenodd"
                />
              </svg>
              Filtros{hasActiveFilter ? ` (${filteredCount})` : ''}
            </button>

            <span className="h-4 w-px bg-slate-400/20" />

            <button
              type="button"
              onClick={handleToggle2D3D}
              title="Alternar inclinação 2D / 3D"
              className="rounded-lg border border-slate-400/20 bg-slate-900/80 px-2 py-1 font-mono text-[11px] font-medium text-slate-200 transition hover:border-[#22D3EE]/40"
            >
              {is3DTilt ? '3D' : '2D'}
            </button>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
            <span>{RESOLUTION_LABELS[activeResolution]}</span>
            {currentZoom >= 5 && (
              <button
                type="button"
                onClick={handleBackToOrbit}
                className="font-medium text-[#22D3EE] hover:underline"
              >
                Voltar à Órbita
              </button>
            )}
          </div>
        </div>
      </div>
      ) : (
        currentZoom >= 5 && (
          <div className="fixed bottom-20 left-4 z-10 md:bottom-4">
            <button
              type="button"
              onClick={handleBackToOrbit}
              className="rounded-xl border border-slate-400/20 bg-[#0b1120]/90 px-3 py-2 text-xs font-medium text-[#22D3EE] shadow-lg hover:bg-slate-800"
            >
              Voltar à Órbita
            </button>
          </div>
        )
      ))}

      {/* Barra de Descoberta Guiada (Modo Explorar) */}
      {!showLanding && !isPro && !selectedPlot && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 flex -translate-x-1/2 pb-[env(safe-area-inset-bottom)]">
          <GuidedDiscoveryBar
            items={curatedQuery.data ?? []}
            isLoading={curatedQuery.isLoading}
            selectedH3Index={selectedH3}
            onSelectItem={(item) => void handleSelectPlot(item.h3Index, true)}
          />
        </div>
      )}

      {/* Botão flutuante Dicas de Compra (Modo Explorar) */}
      {!showLanding && !isPro && !selectedPlot && (
        <div className="fixed bottom-20 right-4 z-10 pb-[env(safe-area-inset-bottom)] md:bottom-4">
          <button
            type="button"
            onClick={() => openBuyerGuide('value')}
            title="Abrir Guia Estratégico (atalho: ?)"
            className="relative inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#22D3EE]/35 bg-[#0b1120]/92 px-3.5 py-2 text-xs font-semibold text-white shadow-xl transition hover:border-[#22D3EE] hover:text-cyan-300"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.8"
              stroke="currentColor"
              className="h-4 w-4 text-[#22D3EE]"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18"
              />
            </svg>
            <span className="hidden sm:inline">Dicas de Compra</span>
            <span className="sm:hidden">Dicas</span>
            {!hasSeenGuide && (
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#22D3EE]" />
            )}
          </button>
        </div>
      )}

      {/* Terminal Estratégico no Mobile (Modo Pro) */}
      {isPro && !selectedPlot && (
        <div className="pointer-events-none fixed bottom-20 left-3 right-3 z-10 md:hidden">
          <ProStrategyDock
            strategy={proStrategyQuery.data ?? null}
            economy={proEconomyQuery.data ?? null}
            isLoading={proStrategyQuery.isLoading}
            onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
            onSelectSector={(macroCell) =>
              triggerFlyTo(macroCell, {
                zoom: 6.2,
                pitch: is3DTilt ? 45 : 0,
              })
            }
          />
        </div>
      )}

      {/* Rodapé Central: Dica de navegação (Modo Pro desktop) */}
      {isPro && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden -translate-x-1/2 text-[11px] text-slate-400/90 md:block">
          Arraste para girar · Scroll para zoom · 60 FPS
          {hoveredPlot && !isHoveredOcean && (
            <span className="ml-2 font-mono tabular-nums text-sky-300">
              · {hoveredPlot.h3Index}
            </span>
          )}
        </div>
      )}

      {/* Painel Lateral de Inspeção */}
      <PlotInspector
        plot={selectedPlot}
        isLoading={isLoadingPlot}
        connectedCount={
          selectedPlot ? (connectedCountsByH3[selectedPlot.h3Index] ?? 0) : 0
        }
        onClose={() => {
          setSelectedH3(null);
          setSelectedPlot(null);
        }}
        onGlobalView={handleBackToOrbit}
        onNotify={(msg) => setToastMessage(msg)}
        onOpenCheckout={() => setIsCheckoutOpen(true)}
        onOpenGuide={(tab) => openBuyerGuide(tab ?? 'choose')}
        onExpandTerritory={handleExpandTerritory}
        onOpenDeed={() => {
          if (selectedPlot) {
            setDeedModalState({
              isOpen: true,
              plot: selectedPlot,
              transaction: null,
            });
          }
        }}
        onPlotClaimed={handlePlotClaimed}
        onPlotUpdated={handlePlotUpdated}
        onMarketplaceChanged={() => {
          refreshListings();
          refreshOverview();
          invalidateAnalyticsQueries();
        }}
        onSecondaryPurchase={handleSecondaryPurchase}
      />

      {/* Modal Econômico */}
      <EconomyModal
        isOpen={isEconomyOpen}
        onClose={() => setIsEconomyOpen(false)}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
      />

      {/* Checkout Universal Multi-Moeda */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        plot={selectedPlot}
        onClose={() => setIsCheckoutOpen(false)}
        onNotify={(msg) => setToastMessage(msg)}
        onSuccess={(updatedPlot, transaction) => {
          setIsCheckoutOpen(false);
          if (transaction.type === 'SECONDARY_SALE') {
            handleSecondaryPurchase(updatedPlot);
          } else {
            handlePlotClaimed(updatedPlot);
          }
          triggerPurchasePulse(updatedPlot.h3Index);
          setDeedModalState({
            isOpen: true,
            plot: updatedPlot,
            transaction,
          });
        }}
      />

      {/* Escritura Digital Compartilhável */}
      <DeedShareModal
        isOpen={deedModalState.isOpen}
        plot={deedModalState.plot}
        transaction={deedModalState.transaction}
        onClose={() =>
          setDeedModalState({ isOpen: false, plot: null, transaction: null })
        }
        onNotify={(msg) => setToastMessage(msg)}
      />

      {/* Modal de Sessão Beta */}
      <BetaAuthModal />

      {/* Guia Estratégico e Dicas de Compra */}
      <BuyerGuideModal
        isOpen={isBuyerGuideOpen}
        initialTab={buyerGuideInitialTab}
        planetStats={planetStats}
        onClose={() => setIsBuyerGuideOpen(false)}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
        onSelectSector={(macroCell) =>
          triggerFlyTo(macroCell, {
            zoom: 6.2,
            pitch: is3DTilt ? 45 : 0,
          })
        }
      />

      {/* Toast / Aviso */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-12 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-[#22D3EE]/30 bg-[#0b1120]/95 px-4 py-2 text-xs font-medium text-sky-100 shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </main>
  );
}
