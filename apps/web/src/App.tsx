import { useCallback, useEffect, useMemo, useState } from 'react';
import { cellToLatLng, isPentagon } from 'h3-js';
import {
  computePlotMetadata,
  type LandPlot,
  type PlanetStats,
} from '@virtual-planet/shared';
import { BetaAuthModal } from './components/BetaAuthModal';
import { BetaProfileButton } from './components/BetaProfileButton';
import type { GridViewMode } from './components/H3PlanetGrid';
import { MyPlotsDrawer } from './components/MyPlotsDrawer';
import { PlanetCanvas } from './components/PlanetCanvas';
import { PlotInspector } from './components/PlotInspector';
import { useBetaSession } from './contexts/BetaSessionContext';
import {
  fetchMyPlots,
  fetchPlanetStats,
  fetchPlotDetails,
  fetchPlots,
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
    center: { lat, lng },
  };
}

const VIEW_MODES: Array<{ id: GridViewMode; label: string }> = [
  { id: 'biomes', label: 'Biomas' },
  { id: 'phases', label: 'Fases' },
  { id: 'rarity', label: 'Raridade' },
];

export default function App() {
  const { token } = useBetaSession();

  const [totalPlots, setTotalPlots] = useState<number>(0);
  const [viewMode, setViewMode] = useState<GridViewMode>('biomes');
  const [occupiedPlots, setOccupiedPlots] = useState<Map<string, LandPlot>>(
    () => new Map(),
  );
  const [myPlots, setMyPlots] = useState<LandPlot[]>([]);
  const [isMyPlotsOpen, setIsMyPlotsOpen] = useState<boolean>(false);
  const [planetStats, setPlanetStats] = useState<PlanetStats | null>(null);
  const [hoveredH3, setHoveredH3] = useState<string | null>(null);
  const [selectedH3, setSelectedH3] = useState<string | null>(null);
  const [focusH3Index, setFocusH3Index] = useState<string | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<LandPlot | null>(null);
  const [isLoadingPlot, setIsLoadingPlot] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const refreshStats = useCallback(() => {
    fetchPlanetStats()
      .then((stats) => setPlanetStats(stats))
      .catch(() => {
        // Ignora erro silenciosamente caso API esteja offline
      });
  }, []);

  useEffect(() => {
    let active = true;

    fetchPlots()
      .then((plots) => {
        if (!active) return;
        const map = new Map<string, LandPlot>();
        for (const plot of plots) {
          if (plot.status !== 'AVAILABLE' && plot.status !== 'available') {
            map.set(plot.h3Index, plot);
          }
        }
        setOccupiedPlots(map);
      })
      .catch(() => {
        if (!active) return;
        setToastMessage(
          'Não foi possível conectar à API espacial (usando visualização base).',
        );
      });

    refreshStats();

    return () => {
      active = false;
    };
  }, [refreshStats]);

  useEffect(() => {
    if (!token) {
      setMyPlots([]);
      setIsMyPlotsOpen(false);
      return;
    }

    let active = true;
    fetchMyPlots(token)
      .then((plots) => {
        if (active) setMyPlots(plots);
      })
      .catch(() => {
        if (active) setMyPlots([]);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const hoveredPlot = useMemo(() => {
    if (!hoveredH3) return null;
    return occupiedPlots.get(hoveredH3) ?? buildDefaultPlot(hoveredH3);
  }, [hoveredH3, occupiedPlots]);

  const handleGridReady = useCallback((count: number) => {
    setTotalPlots(count);
  }, []);

  const handleSelectPlot = useCallback(
    async (h3Index: string, shouldFlyTo = false) => {
      setSelectedH3(h3Index);
      if (shouldFlyTo) {
        setFocusH3Index(h3Index);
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
    [occupiedPlots],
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
    },
    [refreshStats],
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
    setToastMessage('Personalização salva no planeta!');
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const isHoveredOcean = hoveredPlot?.biome === 'OCEAN';
  const isHoveredAvailable =
    !isHoveredOcean &&
    !hoveredPlot?.locked &&
    (hoveredPlot?.status === 'AVAILABLE' || hoveredPlot?.status === 'available');

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050816] text-slate-100">
      <PlanetCanvas
        viewMode={viewMode}
        soldPlots={occupiedPlots}
        hoveredH3={hoveredH3}
        selectedH3={selectedH3}
        focusH3Index={focusH3Index}
        onFocusComplete={() => setFocusH3Index(null)}
        onHoverChange={setHoveredH3}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, false)}
        onGridReady={handleGridReady}
      />

      {/* HUD Superior Esquerdo: Título + Indicador de Escassez */}
      <div className="pointer-events-none fixed left-5 top-5 z-10 flex flex-col gap-2.5">
        <header className="rounded-xl border border-sky-500/20 bg-slate-950/70 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
            <h1 className="text-sm font-semibold tracking-wide text-slate-100">
              Planeta Virtual — Beta
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Lotes geodésicos (H3 Res. 2):{' '}
            <span className="font-mono font-medium text-sky-300">
              {totalPlots > 0 ? totalPlots.toLocaleString('pt-BR') : '...'}
            </span>
            <span className="mx-2 text-slate-600">•</span>
            Ocupados:{' '}
            <span className="font-mono font-medium text-purple-300">
              {occupiedPlots.size}
            </span>
          </p>
        </header>

        {/* Card de Escassez */}
        <section className="w-72 rounded-xl border border-sky-500/20 bg-slate-950/75 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300">
              Fase 1 — Gênesis
            </span>
            <span className="font-mono text-slate-300">
              {planetStats
                ? `${planetStats.scarcityPercentage.toFixed(2)}%`
                : '...'}
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.max(planetStats?.scarcityPercentage ?? 0, 1))}%`,
              }}
            />
          </div>

          <p className="mt-1.5 font-mono text-[11px] text-slate-400">
            {planetStats
              ? `${planetStats.phase1Sold} / ${planetStats.phase1Total.toLocaleString('pt-BR')} lotes vendidos`
              : 'Carregando métricas...'}
          </p>

          <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
            <span>Fase 2: Bloqueada</span>
            <span>Fase 3: Bloqueada</span>
          </div>
        </section>
      </div>

      {/* Camadas rápidas no HUD (Centro Superior) */}
      <nav
        aria-label="Camadas do planeta"
        className="fixed left-1/2 top-5 z-10 hidden -translate-x-1/2 items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-950/80 p-1 shadow-lg backdrop-blur-md md:flex"
      >
        {VIEW_MODES.map((mode) => {
          const active = viewMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => setViewMode(mode.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-sky-500/20 text-sky-300 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.35)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </nav>

      {/* HUD Superior Direito (Perfil Beta) */}
      <BetaProfileButton
        myPlotsCount={myPlots.length}
        isMyPlotsOpen={isMyPlotsOpen}
        onToggleMyPlots={() => setIsMyPlotsOpen((prev) => !prev)}
      />

      {/* Gaveta Meus Terrenos */}
      <MyPlotsDrawer
        isOpen={isMyPlotsOpen}
        plots={myPlots}
        selectedH3={selectedH3}
        onClose={() => setIsMyPlotsOpen(false)}
        onSelectPlot={(h3Index) => void handleSelectPlot(h3Index, true)}
      />

      {/* HUD Inferior Esquerdo (Feedback de Hover em tempo real) */}
      {hoveredPlot && !isMyPlotsOpen && (
        <div className="pointer-events-none fixed bottom-5 left-5 z-10 hidden items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-950/80 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md sm:flex">
          <span className="text-slate-400">Lote:</span>
          <span className="font-mono text-sky-300">{hoveredPlot.h3Index}</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isHoveredOcean
                ? 'bg-blue-500/15 text-blue-300'
                : isHoveredAvailable
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : hoveredPlot.status === 'SOLD'
                    ? 'bg-purple-500/15 text-purple-300'
                    : 'bg-slate-700/40 text-slate-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isHoveredOcean
                  ? 'bg-blue-400'
                  : isHoveredAvailable
                    ? 'bg-emerald-400'
                    : hoveredPlot.status === 'SOLD'
                      ? 'bg-purple-400'
                      : 'bg-slate-400'
              }`}
            />
            {isHoveredOcean
              ? 'Oceano'
              : hoveredPlot.status === 'SOLD'
                ? hoveredPlot.label || 'Ocupado'
                : hoveredPlot.locked
                  ? `Fase ${hoveredPlot.releasePhase} (Bloqueada)`
                  : 'Disponível'}
          </span>
        </div>
      )}

      {/* Painel Lateral de Inspeção */}
      <PlotInspector
        plot={selectedPlot}
        isLoading={isLoadingPlot}
        onClose={() => {
          setSelectedH3(null);
          setSelectedPlot(null);
        }}
        onPlotClaimed={handlePlotClaimed}
        onPlotUpdated={handlePlotUpdated}
      />

      {/* Modal de Sessão Beta */}
      <BetaAuthModal />

      {/* Toast / Aviso */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-sky-400/30 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-sky-100 shadow-2xl backdrop-blur-md"
        >
          {toastMessage}
        </div>
      )}
    </main>
  );
}
