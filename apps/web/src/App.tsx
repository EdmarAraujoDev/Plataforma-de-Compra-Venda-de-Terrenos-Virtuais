import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LandPlot } from '@virtual-planet/shared';
import { PlanetCanvas } from './components/PlanetCanvas';
import { PlotInspector } from './components/PlotInspector';
import { createMockSoldPlots, getLandPlotInfo } from './data/mockPlots';

export default function App() {
  const [totalPlots, setTotalPlots] = useState<number>(0);
  const [hoveredH3, setHoveredH3] = useState<string | null>(null);
  const [selectedH3, setSelectedH3] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const soldPlots = useMemo(() => createMockSoldPlots(2), []);

  const hoveredPlot = useMemo(
    () => (hoveredH3 ? getLandPlotInfo(hoveredH3, soldPlots) : null),
    [hoveredH3, soldPlots],
  );

  const selectedPlot = useMemo(
    () => (selectedH3 ? getLandPlotInfo(selectedH3, soldPlots) : null),
    [selectedH3, soldPlots],
  );

  const handleGridReady = useCallback((count: number) => {
    setTotalPlots(count);
  }, []);

  const handleBuyAttempt = useCallback((plot: LandPlot) => {
    setToastMessage(
      `Lote ${plot.h3Index} selecionado. A compra on-chain será ativada nos próximos passos.`,
    );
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
        soldPlots={soldPlots}
        hoveredH3={hoveredH3}
        selectedH3={selectedH3}
        onHoverChange={setHoveredH3}
        onSelectPlot={setSelectedH3}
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
            {soldPlots.size}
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
        onClose={() => setSelectedH3(null)}
        onBuyAttempt={handleBuyAttempt}
      />

      {/* Toast / Aviso de compra on-chain */}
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
