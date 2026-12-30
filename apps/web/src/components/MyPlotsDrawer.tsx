import type { LandBiome, LandPlot, LandRarity } from '@virtual-planet/shared';

export interface MyPlotsDrawerProps {
  isOpen: boolean;
  plots: LandPlot[];
  selectedH3: string | null;
  onClose: () => void;
  onSelectPlot: (h3Index: string) => void;
  onExplorePhase1?: () => void;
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

function shortenH3(h3Index: string): string {
  if (h3Index.length <= 12) return h3Index;
  return `${h3Index.slice(0, 6)}...${h3Index.slice(-4)}`;
}

export function MyPlotsDrawer({
  isOpen,
  plots,
  selectedH3,
  onClose,
  onSelectPlot,
  onExplorePhase1,
}: MyPlotsDrawerProps) {
  if (!isOpen) return null;

  const handleItemClick = (h3Index: string) => {
    onSelectPlot(h3Index);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onClose();
    }
  };

  return (
    <aside
      aria-label="Meus Terrenos"
      className="fixed bottom-0 left-0 right-0 z-20 flex max-h-[72vh] flex-col overflow-x-hidden rounded-t-xl border border-slate-400/20 bg-[#0b1120]/[0.95] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-sm md:bottom-24 md:left-4 md:right-auto md:top-36 md:max-h-none md:w-72 md:rounded-xl md:pb-4"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Meus Terrenos</h2>
          <p className="text-[11px] text-slate-400">
            {plots.length} {plots.length === 1 ? 'lote conquistado' : 'lotes conquistados'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar Meus Terrenos"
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

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
        {plots.length === 0 ? (
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
            <p>Você ainda não possui terrenos.</p>
            {onExplorePhase1 && (
              <button
                type="button"
                onClick={() => {
                  onExplorePhase1();
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    onClose();
                  }
                }}
                className="mt-3 min-h-[40px] w-full rounded-lg bg-[#22D3EE] px-3 py-2 text-xs font-semibold text-[#050816] transition hover:bg-cyan-300"
              >
                Explorar Fase 1
              </button>
            )}
          </div>
        ) : (
          plots.map((plot) => {
            const isSelected = plot.h3Index === selectedH3;
            const dotColor = plot.customColor || '#c084fc';
            const biome = plot.biome ?? 'PLAINS';
            const rarity = plot.rarity ?? 'COMMON';

            return (
              <button
                key={plot.h3Index}
                type="button"
                onClick={() => handleItemClick(plot.h3Index)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-sky-400/50 bg-sky-500/15'
                    : 'border-slate-800/80 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <span
                  className="mt-1 h-3 w-3 shrink-0 rounded-full border border-white/25"
                  style={{ backgroundColor: dotColor }}
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs font-semibold tabular-nums text-white">
                    {plot.label || shortenH3(plot.h3Index)}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                    <span>{BIOME_LABELS[biome]}</span>
                    <span>•</span>
                    <span className="text-sky-300">{RARITY_LABELS[rarity]}</span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
