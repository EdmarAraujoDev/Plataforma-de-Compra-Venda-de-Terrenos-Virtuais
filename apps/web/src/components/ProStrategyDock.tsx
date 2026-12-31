import { useMemo, useState } from 'react';
import type {
  PlanetEconomyStats,
  ProStrategyOverview,
} from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';

interface ProStrategyDockProps {
  strategy: ProStrategyOverview | null;
  economy: PlanetEconomyStats | null;
  isLoading: boolean;
  onSelectPlot: (h3Index: string) => void;
  onSelectSector: (macroCell: string) => void;
}

type ProTab = 'trend' | 'sectors' | 'opportunities';

function PriceTrendSvgChart({
  points,
  formatPrice,
}: {
  points: ProStrategyOverview['priceTimeline'];
  formatPrice: (usd: string | number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (points.length === 0) return null;
    const width = 292;
    const height = 108;
    const padX = 8;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const values = points.map((p) => Number(p.avgPrice));
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const range = maxVal - minVal || Math.max(maxVal * 0.2, 0.01);

    const coords = points.map((p, idx) => {
      const x =
        points.length === 1
          ? width / 2
          : padX + (idx / (points.length - 1)) * innerW;
      const y =
        padY + innerH - ((Number(p.avgPrice) - minVal) / range) * innerH;
      return { x, y, point: p };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const areaPath =
      coords.length === 1
        ? `M ${padX} ${height - padY} L ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} L ${width - padX} ${height - padY} Z`
        : `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

    return { width, height, coords, linePath, areaPath };
  }, [points]);

  if (!chart || points.length === 0) {
    return (
      <div className="flex h-[108px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900/50 px-3 text-center text-[11px] text-slate-500">
        Sem histórico suficiente de transações para plotar tendência.
      </div>
    );
  }

  const activePoint =
    hoverIdx !== null ? chart.coords[hoverIdx] : chart.coords[chart.coords.length - 1];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[10px]">
        <span className="font-medium text-slate-400">
          Preço médio por período
        </span>
        {activePoint && (
          <span className="font-mono tabular-nums text-cyan-300">
            {activePoint.point.bucket} · {formatPrice(activePoint.point.avgPrice)} ({activePoint.point.salesCount})
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="h-[108px] w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="proTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <path d={chart.areaPath} fill="url(#proTrendGrad)" />
        <path
          d={chart.linePath}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {chart.coords.map((c, idx) => (
          <g key={c.point.bucket}>
            <circle
              cx={c.x}
              cy={c.y}
              r={hoverIdx === idx ? 4.5 : 2.5}
              fill={hoverIdx === idx ? '#67e8f9' : '#22D3EE'}
              stroke="#050816"
              strokeWidth="1.2"
            />
            <rect
              x={c.x - 10}
              y={0}
              width={20}
              height={chart.height}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ProStrategyDock({
  strategy,
  economy,
  isLoading,
  onSelectPlot,
  onSelectSector,
}: ProStrategyDockProps) {
  const { formatPrice } = useCurrency();
  const [isOpen, setIsOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<ProTab>('trend');

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="pointer-events-auto flex min-h-[38px] items-center gap-2 rounded-xl border border-cyan-500/30 bg-[#0b1120]/90 px-3 py-1.5 text-xs font-semibold text-cyan-300 shadow-lg hover:bg-slate-800"
      >
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
        <span>Terminal Pro</span>
      </button>
    );
  }

  return (
    <aside className="pointer-events-auto flex max-h-[46vh] w-full flex-col overflow-hidden rounded-xl border border-slate-400/20 bg-[#0b1120]/92 shadow-2xl md:max-h-[68vh] md:w-[330px]">
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-cyan-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Terminal Estratégico
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white"
          title="Recolher painel"
        >
          Recolher
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-800/80 p-1.5">
        {(
          [
            { id: 'trend', label: 'Tendência' },
            { id: 'sectors', label: 'Setores' },
            { id: 'opportunities', label: 'Oportunidades' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[30px] rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[#22D3EE] text-[#050816]'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {isLoading && !strategy ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Carregando telemetria espacial...
          </p>
        ) : activeTab === 'trend' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <p className="text-[10px] text-slate-400">Piso Geral</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-300">
                  {economy?.floorPrice
                    ? formatPrice(economy.floorPrice)
                    : 'Sem ofertas'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <p className="text-[10px] text-slate-400">Volume Total</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                  {economy
                    ? formatPrice(economy.totalVolume)
                    : formatPrice(0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <p className="text-[10px] text-slate-400">Tesouraria (5%)</p>
                <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-cyan-300">
                  {economy
                    ? formatPrice(economy.simulatedTreasury)
                    : formatPrice(0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5">
                <p className="text-[10px] text-slate-400">Fase 1 Ocupada</p>
                <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-amber-300">
                  {economy ? `${economy.scarcityPercent.toFixed(1)}%` : '0.0%'}
                </p>
              </div>
            </div>

            <PriceTrendSvgChart
              points={strategy?.priceTimeline ?? []}
              formatPrice={formatPrice}
            />
          </div>
        ) : activeTab === 'sectors' ? (
          <div className="space-y-2">
            {(strategy?.hotSectors ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Nenhum setor ativo encontrado.
              </p>
            ) : (
              strategy!.hotSectors.map((sector) => (
                <button
                  key={sector.macroCell}
                  type="button"
                  onClick={() => onSelectSector(sector.macroCell)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-left transition-colors hover:border-cyan-500/40 hover:bg-slate-800/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-white">
                      {sector.locationName}
                    </span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-cyan-300">
                      {sector.occupationPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-cyan-400"
                      style={{
                        width: `${Math.min(100, Math.max(2, sector.occupationPercent))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-mono tabular-nums">
                      {sector.soldCount}/{sector.totalPhase1} lotes
                    </span>
                    <span>
                      {sector.listedCount > 0 && sector.floorPrice
                        ? `${sector.listedCount} à venda · piso ${formatPrice(sector.floorPrice)}`
                        : 'Sem anúncios'}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {(strategy?.opportunities ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Nenhum lote anunciado no mercado secundário agora.
              </p>
            ) : (
              strategy!.opportunities.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => onSelectPlot(opp.h3Index)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-left transition-colors hover:border-emerald-500/40 hover:bg-slate-800/80"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {opp.label || opp.locationName}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {opp.rarity} · {opp.ring1Sold}/{opp.ring1Total} vizinhos ocupados
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-bold tabular-nums text-emerald-300">
                        {formatPrice(opp.price)}
                      </p>
                      {opp.spreadVsFloorPercent !== null && (
                        <p
                          className={`font-mono text-[10px] tabular-nums ${
                            opp.spreadVsFloorPercent <= 0
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {opp.spreadVsFloorPercent > 0 ? '+' : ''}
                          {opp.spreadVsFloorPercent.toFixed(1)}% vs piso
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="border-t border-slate-800/80 px-3 py-1.5 text-[10px] text-slate-500">
        Dados factuais de ocupação, vizinhança e histórico Beta.
      </div>
    </aside>
  );
}
