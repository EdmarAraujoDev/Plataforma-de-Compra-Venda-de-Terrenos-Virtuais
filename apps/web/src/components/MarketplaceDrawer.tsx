import type {
  LandBiome,
  LandRarity,
  MarketplaceListing,
} from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';
import type { MarketplaceSort } from '../services/plotsApi';

export interface MarketplaceDrawerProps {
  isOpen: boolean;
  listings: MarketplaceListing[];
  sort: MarketplaceSort;
  selectedH3: string | null;
  onSortChange: (sort: MarketplaceSort) => void;
  onClose: () => void;
  onSelectListing: (h3Index: string) => void;
}

const BIOME_LABELS: Record<LandBiome, string> = {
  OCEAN: 'Oceano',
  PLAINS: 'Planícies',
  FOREST: 'Floresta',
  DESERT: 'Deserto',
  MOUNTAIN: 'Montanha',
};

const RARITY_LABELS: Record<LandRarity, string> = {
  COMMON: 'Comum',
  RARE: 'Raro',
  EPIC: 'Épico',
};

const SORT_OPTIONS: Array<{ id: MarketplaceSort; label: string }> = [
  { id: 'recent', label: 'Recentes' },
  { id: 'price_asc', label: 'Menor preço' },
  { id: 'price_desc', label: 'Maior preço' },
];

function shortenH3(h3Index: string): string {
  if (h3Index.length <= 12) return h3Index;
  return `${h3Index.slice(0, 6)}...${h3Index.slice(-4)}`;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function MarketplaceDrawer({
  isOpen,
  listings,
  sort,
  selectedH3,
  onSortChange,
  onClose,
  onSelectListing,
}: MarketplaceDrawerProps) {
  const { formatPrice } = useCurrency();

  if (!isOpen) return null;

  const handleItemClick = (h3Index: string) => {
    onSelectListing(h3Index);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onClose();
    }
  };

  return (
    <aside
      aria-label="Mercado Secundário"
      className="fixed bottom-0 left-0 right-0 z-20 flex max-h-[75vh] flex-col overflow-x-hidden rounded-t-xl border border-slate-400/20 bg-[#0b1120]/[0.95] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-sm md:bottom-24 md:left-4 md:right-auto md:top-36 md:max-h-none md:w-80 md:rounded-xl md:pb-4"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Mercado Secundário
          </h2>
          <p className="text-[11px] text-slate-400">
            {listings.length}{' '}
            {listings.length === 1 ? 'terreno à venda' : 'terrenos à venda'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar Mercado"
          className="rounded-lg border border-slate-800 bg-slate-900/80 p-1 text-slate-400 transition hover:text-white"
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

      {/* Ordenação */}
      <div className="mt-3 flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/70 p-1">
        {SORT_OPTIONS.map((opt) => {
          const active = sort === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSortChange(opt.id)}
              className={`flex-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
        {listings.length === 0 ? (
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
            Nenhum lote à venda agora.
          </div>
        ) : (
          listings.map((item) => {
            const isSelected = item.h3Index === selectedH3;
            const biome = item.biome ?? 'PLAINS';
            const rarity = item.rarity ?? 'COMMON';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleItemClick(item.h3Index)}
                className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-emerald-400/50 bg-emerald-500/15'
                    : 'border-slate-800/80 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/25"
                      style={{
                        backgroundColor: item.customColor || '#22c55e',
                      }}
                    />
                    <p className="truncate text-xs font-semibold text-white">
                      {item.label || shortenH3(item.h3Index)}
                    </p>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                    <span>{BIOME_LABELS[biome]}</span>
                    <span>•</span>
                    <span className="text-sky-300">{RARITY_LABELS[rarity]}</span>
                  </div>

                  <p className="mt-1 truncate text-[10px] text-slate-400">
                    Vendedor:{' '}
                    <span className="text-slate-300">
                      {item.sellerName || shortenAddress(item.sellerAddress)}
                    </span>
                  </p>
                </div>

                <span className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                  {formatPrice(item.price)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
