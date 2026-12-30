import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cellToLatLng, isPentagon } from 'h3-js';
import {
  computePlotMetadata,
  getPhase1MacroCells,
  PLOT_RESOLUTION,
  type LandPlot,
  type MarketplaceListing,
  type PlanetStats,
  type PlotOverviewItem,
} from '@virtual-planet/shared';
import { BetaAuthModal } from './components/BetaAuthModal';
import { BetaProfileButton } from './components/BetaProfileButton';
import { EconomyModal } from './components/EconomyModal';
import {
  DEFAULT_GRID_FILTERS,
  type GridFilters,
  type GridViewMode,
} from './components/H3PlanetGrid';
import { MarketplaceDrawer } from './components/MarketplaceDrawer';
import { MyPlotsDrawer } from './components/MyPlotsDrawer';
import { PlanetCanvas, type CameraFlyTarget } from './components/PlanetCanvas';
import { PlotInspector } from './components/PlotInspector';
import { PlotSearchBar } from './components/PlotSearchBar';
import { useBetaSession } from './contexts/BetaSessionContext';
import {
  fetchMarketplaceListings,
  fetchMyPlots,
  fetchPlanetStats,
  fetchPlotDetails,
  fetchPlotsByParents,
  fetchPlotsOverview,
  type MarketplaceSort,
} from './services/plotsApi';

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
];

const RESOLUTION_LABELS: Record<2 | 3 | 4 | 5, string> = {
  2: 'Resolução 2 · Visão orbital',
  3: 'Resolução 3 · Visão continental',
  4: 'Resolução 4 · Visão regional',
  5: 'Resolução 5 · Escala de cidade',
};

export default function App() {
  const { token } = useBetaSession();

  const [activeResolution, setActiveResolution] = useState<2 | 3 | 4 | 5>(2);
  const [visibleRes3Parents, setVisibleRes3Parents] = useState<string[]>([]);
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
  const [planetStats, setPlanetStats] = useState<PlanetStats | null>(null);
  const [hoveredH3, setHoveredH3] = useState<string | null>(null);
  const [selectedH3, setSelectedH3] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<CameraFlyTarget | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<LandPlot | null>(null);
  const [isLoadingPlot, setIsLoadingPlot] = useState<boolean>(false);
  const [isApiOffline, setIsApiOffline] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const flySeqRef = useRef(0);
  const triggerFlyTo = useCallback((h3Index: string | null, radius: number) => {
    flySeqRef.current += 1;
    setFlyTarget({ h3Index, radius, seq: flySeqRef.current });
  }, []);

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
    if (
      activeResolution !== PLOT_RESOLUTION ||
      visibleRes3Parents.length === 0
    ) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchPlotsByParents(visibleRes3Parents, controller.signal)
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
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeResolution, visibleRes3Parents]);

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

  const hoveredPlot = useMemo(() => {
    if (!hoveredH3) return null;
    return occupiedPlots.get(hoveredH3) ?? buildDefaultPlot(hoveredH3);
  }, [hoveredH3, occupiedPlots]);

  const handleSelectPlot = useCallback(
    async (h3Index: string, shouldFlyTo = false) => {
      setSelectedH3(h3Index);
      if (shouldFlyTo) {
        triggerFlyTo(h3Index, 2.42);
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
    [occupiedPlots, triggerFlyTo],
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
    },
    [refreshStats, refreshOverview],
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
    },
    [refreshMyPlots, refreshListings, refreshOverview],
  );

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const isHoveredOcean = hoveredPlot?.biome === 'OCEAN';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050816] text-slate-100">
      <PlanetCanvas
        viewMode={viewMode}
        filters={filters}
        soldPlots={occupiedPlots}
        overviewMap={overviewMap}
        hoveredH3={hoveredH3}
        selectedH3={selectedH3}
        flyTarget={flyTarget}
        activeResolution={activeResolution}
        onFocusComplete={() => setFlyTarget(null)}
        onHoverChange={setHoveredH3}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, false)}
        onZoomToCell={(h3Index, targetRadius) =>
          triggerFlyTo(h3Index, targetRadius)
        }
        onResolutionChange={setActiveResolution}
        onVisibleParentsChange={setVisibleRes3Parents}
        onFilteredCountChange={setFilteredCount}
      />

      {/* Topo Esquerdo: 2 cards empilhados (gap-2) */}
      <div className="pointer-events-none fixed left-4 top-4 z-10 flex flex-col gap-2">
        <header className="flex items-center gap-3 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-3.5 py-2.5 shadow-sm">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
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
            <p className="text-[11px] text-slate-400">Beta Core</p>
          </div>
        </header>

        <section className="w-64 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-3.5 py-2.5 shadow-sm sm:w-72">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-200">
              Fase 1 — Gênesis
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {planetStats
                ? `${planetStats.phase1Sold.toLocaleString('pt-BR')} / ${planetStats.phase1Total.toLocaleString('pt-BR')} lotes (${planetStats.scarcityPercentage.toFixed(0)}%)`
                : '...'}
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-[#22D3EE] transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.max(planetStats?.scarcityPercentage ?? 0, 1))}%`,
              }}
            />
          </div>
        </section>
      </div>

      {/* Topo Central: Barra de Busca (Ctrl+K) */}
      <div className="fixed left-1/2 top-4 z-10 hidden -translate-x-1/2 lg:flex">
        <PlotSearchBar
          onSelectResult={(h3Index) => void handleSelectPlot(h3Index, true)}
        />
      </div>

      {/* Topo Direito: Barra única unificada */}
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
          if (firstMacro) triggerFlyTo(firstMacro, 3.4);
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

      {/* Rodapé Esquerdo: Dock de camadas + Filtros + Escala ativa */}
      <div className="fixed bottom-4 left-4 z-10 flex flex-col gap-2">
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
              {filteredCount.toLocaleString('pt-BR')} destacados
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
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
            <span>{RESOLUTION_LABELS[activeResolution]}</span>
            {activeResolution >= 4 && (
              <button
                type="button"
                onClick={() => triggerFlyTo(null, 5.2)}
                className="font-medium text-[#22D3EE] hover:underline"
              >
                Visão global
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Rodapé Central: Dica de navegação */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 hidden -translate-x-1/2 text-[11px] text-slate-400/90 md:block">
        Arraste para girar · Scroll para zoom · 60 FPS
        {hoveredPlot && !isHoveredOcean && (
          <span className="ml-2 font-mono tabular-nums text-sky-300">
            · {hoveredPlot.h3Index}
          </span>
        )}
      </div>
      <div className="pointer-events-none fixed bottom-20 left-1/2 z-10 -translate-x-1/2 text-[10px] text-slate-400/90 md:hidden">
        Arraste para girar · Pinça para zoom
      </div>

      {/* Painel Lateral de Inspeção (Direita Central no Desktop / Bottom Sheet no Mobile) */}
      <PlotInspector
        plot={selectedPlot}
        isLoading={isLoadingPlot}
        onClose={() => {
          setSelectedH3(null);
          setSelectedPlot(null);
        }}
        onGlobalView={() => triggerFlyTo(null, 5.2)}
        onNotify={(msg) => setToastMessage(msg)}
        onPlotClaimed={handlePlotClaimed}
        onPlotUpdated={handlePlotUpdated}
        onMarketplaceChanged={() => {
          refreshListings();
          refreshOverview();
        }}
        onSecondaryPurchase={handleSecondaryPurchase}
      />

      {/* Modal Econômico */}
      <EconomyModal
        isOpen={isEconomyOpen}
        onClose={() => setIsEconomyOpen(false)}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
      />

      {/* Modal de Sessão Beta */}
      <BetaAuthModal />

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
