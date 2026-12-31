import type { CuratedPlotItem } from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';

interface GuidedDiscoveryBarProps {
  items: CuratedPlotItem[];
  isLoading: boolean;
  selectedH3Index: string | null;
  onSelectItem: (item: CuratedPlotItem) => void;
}

const BADGE_DOT_COLORS: Record<string, string> = {
  destaque: 'bg-amber-400',
  maisAcessivel: 'bg-cyan-400',
  raroDisponivel: 'bg-fuchsia-400',
  aVendaAgora: 'bg-emerald-400',
};

export function GuidedDiscoveryBar({
  items,
  isLoading,
  selectedH3Index,
  onSelectItem,
}: GuidedDiscoveryBarProps) {
  const { formatPrice } = useCurrency();

  if (!isLoading && items.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-auto flex max-w-[calc(100vw-24px)] flex-col items-center gap-1.5">
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-400/20 bg-[#0b1120]/90 p-1.5 shadow-xl">
        <span className="hidden shrink-0 pl-2 pr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:inline">
          Explorar
        </span>

        {isLoading && items.length === 0 ? (
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-slate-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
            <span>Buscando destaques da Fase 1...</span>
          </div>
        ) : (
          items.map((item) => {
            const isSelected = selectedH3Index === item.h3Index;
            const dotClass =
              BADGE_DOT_COLORS[item.category] ?? 'bg-cyan-400';

            return (
              <button
                key={`${item.category}-${item.h3Index}`}
                type="button"
                onClick={() => onSelectItem(item)}
                title={`${item.locationName} — ${item.reason}`}
                className={`group flex min-h-[36px] shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors ${
                  isSelected
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-200 hover:border-cyan-400/40 hover:bg-slate-800/90'
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
                <div className="flex flex-col leading-tight">
                  <span className="text-[11px] font-semibold">
                    {item.label}
                  </span>
                  <span className="max-w-[125px] truncate text-[10px] text-slate-400 group-hover:text-slate-300">
                    {item.locationName}
                  </span>
                </div>
                <span className="ml-0.5 font-mono text-[10px] font-semibold tabular-nums text-cyan-300">
                  {formatPrice(item.price)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
