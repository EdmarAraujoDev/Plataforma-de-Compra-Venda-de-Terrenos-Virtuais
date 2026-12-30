import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LandPlot } from '@virtual-planet/shared';
import { PlanetCanvas } from './components/PlanetCanvas';
import { PlotInspector } from './components/PlotInspector';
import {
  ApiError,
  claimBetaPlot,
  fetchPlotDetails,
  fetchPlots,
} from './services/plotsApi';

const BETA_TEST_OWNER_ADDRESS = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';

function buildDefaultPlot(h3Index: string): LandPlot {
  return {
    h3Index,
    ownerAddress: null,
    status: 'AVAILABLE',
    price: '0.05',
  };
}

export default function App() {
  const [totalPlots, setTotalPlots] = useState<number>(0);
  const [occupiedPlots, setOccupiedPlots] = useState<Map<string, LandPlot>>(
    () => new Map(),
  );
  const [hoveredH3, setHoveredH3] = useState<string | null>(null);
  const [selectedH3, setSelectedH3] = useState<string | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<LandPlot | null>(null);
  const [isLoadingPlot, setIsLoadingPlot] = useState<boolean>(false);
  const [isClaimingPlot, setIsClaimingPlot] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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

    return () => {
      active = false;
    };
  }, []);

  const hoveredPlot = useMemo(() => {
    if (!hoveredH3) return null;
    return occupiedPlots.get(hoveredH3) ?? buildDefaultPlot(hoveredH3);
  }, [hoveredH3, occupiedPlots]);

  const handleGridReady = useCallback((count: number) => {
    setTotalPlots(count);
  }, []);

  const handleSelectPlot = useCallback(
    async (h3Index: string) => {
      setSelectedH3(h3Index);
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

  const handleBuyAttempt = useCallback(async (plot: LandPlot) => {
    setIsClaimingPlot(true);

    try {
      const claimedPlot = await claimBetaPlot(
        plot.h3Index,
        BETA_TEST_OWNER_ADDRESS,
      );

      setOccupiedPlots((prev) => {
        const next = new Map(prev);
        next.set(claimedPlot.h3Index, claimedPlot);
        return next;
      });
      setSelectedPlot(claimedPlot);
      setToastMessage(
        `Lote ${claimedPlot.h3Index} adquirido com sucesso (modo Beta)!`,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setToastMessage('Este lote já foi adquirido por outro explorador.');
      } else {
        setToastMessage('Falha ao registrar a compra do lote na API.');
      }
    } finally {
      setIsClaimingPlot(false);
    }
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const isHoveredAvailable =
    hoveredPlot?.status === 'AVAILABLE' || hoveredPlot?.status === 'available';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050816] text-slate-100">
      <PlanetCanvas
        soldPlots={occupiedPlots}
        hoveredH3={hoveredH3}
        selectedH3={selectedH3}
        onHoverChange={setHoveredH3}
        onSelectPlot={handleSelectPlot}
        onGridReady={handleGridReady}
      />

      {/* HUD Superior Esquerdo */}
      <header className="pointer-events-none fixed left-5 top-5 z-10 rounded-xl border border-sky-500/20 bg-slate-950/70 px-4 py-3 backdrop-blur-md">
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

      {/* HUD Inferior Esquerdo (Feedback de Hover em tempo real) */}
      {hoveredPlot && (
        <div className="pointer-events-none fixed bottom-5 left-5 z-10 hidden items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-950/80 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md sm:flex">
          <span className="text-slate-400">Lote:</span>
          <span className="font-mono text-sky-300">{hoveredPlot.h3Index}</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isHoveredAvailable
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-purple-500/15 text-purple-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isHoveredAvailable ? 'bg-emerald-400' : 'bg-purple-400'
              }`}
            />
            {isHoveredAvailable ? 'Disponível' : 'Ocupado'}
          </span>
        </div>
      )}

      {/* Painel Lateral de Inspeção */}
      <PlotInspector
        plot={selectedPlot}
        isLoading={isLoadingPlot}
        isClaiming={isClaimingPlot}
        onClose={() => {
          setSelectedH3(null);
          setSelectedPlot(null);
        }}
        onBuyAttempt={handleBuyAttempt}
      />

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
