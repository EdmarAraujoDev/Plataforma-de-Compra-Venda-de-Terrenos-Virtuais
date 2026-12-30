import { useEffect, useState } from 'react';
import { cellToLatLng, isPentagon } from 'h3-js';
import type { LandPlot } from '@virtual-planet/shared';

export interface PlotInspectorProps {
  plot: LandPlot | null;
  isLoading?: boolean;
  isClaiming?: boolean;
  onClose: () => void;
  onBuyAttempt: (plot: LandPlot) => void;
}

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function PlotInspector({
  plot,
  isLoading = false,
  isClaiming = false,
  onClose,
  onBuyAttempt,
}: PlotInspectorProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [plot?.h3Index]);

  useEffect(() => {
    if (!plot) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [plot, onClose]);

  if (!plot) return null;

  const isAvailable =
    plot.status === 'AVAILABLE' || plot.status === 'available';
  const [lat, lng] = cellToLatLng(plot.h3Index);
  const pentagon = isPentagon(plot.h3Index);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plot.h3Index);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard indisponível
    }
  };

  return (
    <aside
      aria-label="Inspetor de Lote"
      className="fixed bottom-0 left-0 right-0 z-20 flex max-h-[82vh] flex-col rounded-t-2xl border border-sky-500/25 bg-slate-950/85 p-5 shadow-2xl backdrop-blur-xl transition-all duration-200 md:bottom-auto md:left-auto md:right-5 md:top-5 md:w-96 md:rounded-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <span className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
            {pentagon ? 'Setor Geodésico • Pentágono' : 'Setor Geodésico • Hexágono'}
          </span>
          <h2 className="mt-1 text-base font-semibold text-white">
            Inspeção de Lote
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel"
          className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-white"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
          >
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </button>
      </div>

      <div className="mt-4 space-y-4 overflow-y-auto pr-1 text-sm">
        {/* ID do Lote */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">ID do Lote (H3)</span>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/20"
            >
              {copied ? 'Copiado!' : 'Copiar'}
            </button>
          </div>
          <p className="mt-1 break-all font-mono text-xs text-slate-100">
            {plot.h3Index}
          </p>
        </div>

        {/* Status e Preço */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <span className="block text-xs text-slate-400">Status</span>
            <span
              className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isAvailable
                  ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border border-purple-500/30 bg-purple-500/15 text-purple-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isAvailable ? 'bg-emerald-400' : 'bg-purple-400'
                }`}
              />
              {isAvailable ? 'Disponível' : 'Ocupado'}
            </span>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <span className="block text-xs text-slate-400">Preço Base</span>
            <p className="mt-1.5 font-mono text-sm font-semibold text-white">
              {plot.price} ETH
            </p>
          </div>
        </div>

        {/* Coordenadas Centrais */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <span className="block text-xs text-slate-400">
            Coordenadas Centrais
          </span>
          <div className="mt-1.5 flex items-center justify-between font-mono text-xs text-slate-200">
            <span>Lat: {lat.toFixed(4)}°</span>
            <span>Lng: {lng.toFixed(4)}°</span>
          </div>
        </div>

        {/* Proprietário */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <span className="block text-xs text-slate-400">Proprietário</span>
          <p className="mt-1 font-mono text-xs text-slate-200">
            {plot.ownerAddress
              ? shortenAddress(plot.ownerAddress)
              : 'Disponível para aquisição'}
          </p>
        </div>
      </div>

      {/* Botão de ação principal */}
      <div className="mt-5 border-t border-slate-800/80 pt-4">
        <button
          type="button"
          disabled={!isAvailable || isLoading || isClaiming}
          onClick={() => onBuyAttempt(plot)}
          className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            isAvailable && !isLoading && !isClaiming
              ? 'bg-sky-500 text-slate-950 shadow-[0_0_20px_rgba(14,165,233,0.35)] hover:bg-sky-400'
              : 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-500'
          }`}
        >
          {isLoading
            ? 'Sincronizando lote...'
            : isClaiming
              ? 'Registrando no PostGIS...'
              : isAvailable
                ? 'Comprar Terreno'
                : 'Terreno Ocupado'}
        </button>
      </div>
    </aside>
  );
}
