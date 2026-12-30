import { useCallback, useEffect, useState } from 'react';
import type {
  LandBiome,
  LandRarity,
  PlanetEconomyStats,
  PlotActivityItem,
} from '@virtual-planet/shared';
import {
  fetchPlanetActivity,
  fetchPlanetEconomy,
} from '../services/plotsApi';

export interface EconomyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPlot: (h3Index: string) => void;
}

const BIOME_LABELS: Record<Exclude<LandBiome, 'OCEAN'>, string> = {
  PLAINS: 'Planícies',
  FOREST: 'Floresta',
  DESERT: 'Deserto',
  MOUNTAIN: 'Montanha',
};

const BIOME_BAR_COLORS: Record<Exclude<LandBiome, 'OCEAN'>, string> = {
  PLAINS: 'bg-emerald-400',
  FOREST: 'bg-green-500',
  DESERT: 'bg-amber-500',
  MOUNTAIN: 'bg-slate-400',
};

const RARITY_LABELS: Record<LandRarity, string> = {
  COMMON: 'Comum',
  RARE: 'Raro',
  EPIC: 'Épico',
};

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  if (diffSec < 60) return 'agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `há ${diffDays} d`;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function shortenH3(h3Index: string): string {
  if (h3Index.length <= 12) return h3Index;
  return `${h3Index.slice(0, 6)}...${h3Index.slice(-4)}`;
}

export function EconomyModal({
  isOpen,
  onClose,
  onSelectPlot,
}: EconomyModalProps) {
  const [economy, setEconomy] = useState<PlanetEconomyStats | null>(null);
  const [activity, setActivity] = useState<PlotActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [econData, actData] = await Promise.all([
        fetchPlanetEconomy(),
        fetchPlanetActivity(20),
      ]);
      setEconomy(econData);
      setActivity(actData);
    } catch {
      // Silencioso caso API esteja indisponível
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadData();
    }
  }, [isOpen, loadData]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="economy-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-400/20 bg-[#0b1120] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
              Telemetria On-Planet
            </span>
            <h2
              id="economy-modal-title"
              className="mt-0.5 text-lg font-semibold text-white"
            >
              Painel Econômico do Planeta
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void loadData()}
              className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              {isLoading ? 'Atualizando...' : 'Atualizar'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Painel Econômico"
              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:text-white"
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
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <span className="text-[11px] text-slate-400">Volume Total</span>
              <p className="mt-1 font-mono text-base font-semibold text-white">
                {economy ? `${Number(economy.totalVolume).toFixed(2)} ETH` : '...'}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                Prim: {economy ? Number(economy.primaryVolume).toFixed(2) : '0.00'} • Sec:{' '}
                {economy ? Number(economy.secondaryVolume).toFixed(2) : '0.00'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <span className="text-[11px] text-slate-400">
                Tesouraria Simulada
              </span>
              <p className="mt-1 font-mono text-base font-semibold text-emerald-300">
                {economy
                  ? `${Number(economy.simulatedTreasury).toFixed(4)} ETH`
                  : '...'}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                Taxas de 5% ({economy?.secondarySalesCount ?? 0} revendas)
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <span className="text-[11px] text-slate-400">
                Preço Piso (Floor)
              </span>
              <p className="mt-1 font-mono text-base font-semibold text-sky-300">
                {economy?.floorPrice
                  ? `${Number(economy.floorPrice).toFixed(2)} ETH`
                  : 'Sem anúncios'}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                Média sec.:{' '}
                {economy?.averageSecondaryPrice
                  ? `${Number(economy.averageSecondaryPrice).toFixed(2)} ETH`
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Escassez Fase 1</span>
                <span className="font-mono text-emerald-300">
                  {economy ? `${economy.scarcityPercent.toFixed(2)}%` : '...'}
                </span>
              </div>
              <p className="mt-1 font-mono text-sm font-semibold text-white">
                {economy
                  ? `${economy.soldPhase1Count} / ${economy.totalPhase1LandPlots.toLocaleString('pt-BR')}`
                  : '...'}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{
                    width: `${Math.min(100, Math.max(economy?.scarcityPercent ?? 0, 1))}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <span className="text-[11px] text-slate-400">
                Mercado & Exploradores
              </span>
              <p className="mt-1 font-mono text-base font-semibold text-white">
                {economy?.activeListingsCount ?? 0}{' '}
                <span className="text-xs font-normal text-slate-400">
                  anúncios
                </span>
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                {economy?.totalUsers ?? 0} usuários Beta ativos
              </p>
            </div>
          </div>

          {/* Raridade & Bioma */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Por Raridade (Fase 1)
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="pb-2 font-medium">Raridade</th>
                      <th className="pb-2 font-medium">Vendidos</th>
                      <th className="pb-2 font-medium">Anúncios</th>
                      <th className="pb-2 text-right font-medium">Floor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {(economy?.byRarity ?? []).map((row) => (
                      <tr key={row.rarity}>
                        <td className="py-2.5 font-medium text-white">
                          {RARITY_LABELS[row.rarity]}
                        </td>
                        <td className="py-2.5 font-mono text-slate-300">
                          {row.soldCount} / {row.totalPhase1}
                        </td>
                        <td className="py-2.5 font-mono text-emerald-300">
                          {row.activeListings}
                        </td>
                        <td className="py-2.5 text-right font-mono text-sky-300">
                          {row.floorPrice
                            ? `${Number(row.floorPrice).toFixed(2)} ETH`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Ocupação por Bioma (Fase 1)
              </h3>
              <div className="mt-3 space-y-3">
                {(economy?.byBiome ?? []).map((row) => {
                  const pct =
                    row.totalPhase1 > 0
                      ? (row.soldCount / row.totalPhase1) * 100
                      : 0;
                  return (
                    <div key={row.biome}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">
                          {BIOME_LABELS[row.biome]}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {row.soldCount} / {row.totalPhase1} ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${BIOME_BAR_COLORS[row.biome]}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Feed de Atividade Global */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Atividade Global Recente
            </h3>
            {activity.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Nenhuma transação registrada no planeta ainda.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-800/70">
                {activity.map((item) => {
                  const isSecondary = item.type === 'SECONDARY_SALE';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectPlot(item.h3Index);
                      }}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-xs transition hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isSecondary
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {isSecondary ? 'Revenda' : 'Aquisição Primária'}
                          </span>
                          <span className="font-medium text-white">
                            {item.label || shortenH3(item.h3Index)}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>

                        <p className="mt-1 truncate text-[11px] text-slate-400">
                          {item.sellerAddress
                            ? `${item.sellerName || shortenAddress(item.sellerAddress)} → `
                            : 'Gênesis → '}
                          <span className="text-slate-200">
                            {item.buyerName || shortenAddress(item.buyerAddress)}
                          </span>
                          {isSecondary && (
                            <span className="ml-2 text-emerald-400/80">
                              (taxa: {Number(item.platformFee).toFixed(4)} ETH)
                            </span>
                          )}
                        </p>
                      </div>

                      <span className="shrink-0 font-mono text-xs font-semibold text-white">
                        {Number(item.grossPrice).toFixed(2)} ETH
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800/80 bg-slate-950 px-5 py-3 text-center text-[11px] text-slate-500">
          Métricas simuladas em ambiente Beta off-chain (sem valor monetário
          real).
        </div>
      </div>
    </div>
  );
}
