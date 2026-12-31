import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { LandRarity, PlotSearchResult } from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';
import { searchPlots } from '../services/plotsApi';

export interface PlotSearchBarProps {
  onSelectResult: (h3Index: string) => void;
}

const RARITY_COLORS: Record<LandRarity, string> = {
  COMMON: '#0ea5e9',
  RARE: '#22d3ee',
  EPIC: '#f59e0b',
};

function shortenH3(h3Index: string): string {
  if (h3Index.length <= 12) return h3Index;
  return `${h3Index.slice(0, 6)}...${h3Index.slice(-4)}`;
}

function getStatusBadge(item: PlotSearchResult): {
  label: string;
  className: string;
} {
  if (item.biome === 'OCEAN') {
    return {
      label: 'Oceano',
      className: 'bg-blue-500/15 text-blue-300',
    };
  }
  if (item.hasActiveListing) {
    return {
      label: 'À venda',
      className: 'bg-emerald-500/20 text-emerald-300',
    };
  }
  if (item.status === 'SOLD') {
    return {
      label: 'Ocupado',
      className: 'bg-amber-500/20 text-amber-300',
    };
  }
  if (item.locked && item.releasePhase) {
    return {
      label: `Fase ${item.releasePhase}`,
      className: 'bg-slate-700/60 text-slate-300',
    };
  }
  return {
    label: 'Livre',
    className: 'bg-emerald-500/15 text-emerald-300',
  };
}

export function PlotSearchBar({ onSelectResult }: PlotSearchBarProps) {
  const { formatPrice } = useCurrency();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlotSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsOpen(false);
      setIsSearching(false);
      return;
    }

    let active = true;
    setIsSearching(true);
    const timer = setTimeout(() => {
      searchPlots(trimmed)
        .then((items) => {
          if (!active) return;
          setResults(items);
          setIsOpen(true);
        })
        .catch(() => {
          if (!active) return;
          setResults([]);
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePick = (h3Index: string) => {
    setIsOpen(false);
    onSelectResult(h3Index);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    } else if (event.key === 'Enter' && results.length > 0) {
      event.preventDefault();
      handlePick(results[0].h3Index);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md md:w-80 lg:w-96">
      <div className="flex items-center gap-2 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-3 py-2 text-xs shadow-sm focus-within:border-[#22D3EE]/50">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-3.5 w-3.5 shrink-0 text-slate-400"
        >
          <path
            fillRule="evenodd"
            d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
            clipRule="evenodd"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Buscar h3Index, nome ou dono..."
          className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-400 outline-none"
        />
        {isSearching ? (
          <span className="text-[10px] text-[#22D3EE]">...</span>
        ) : (
          <kbd className="hidden shrink-0 rounded border border-slate-400/20 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
            Ctrl+K
          </kbd>
        )}
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.96] p-1.5 shadow-xl">
          {results.length === 0 ? (
            <p className="px-3 py-2.5 text-center text-xs text-slate-400">
              Nenhum lote encontrado.
            </p>
          ) : (
            results.map((item) => {
              const badge = getStatusBadge(item);
              const dotColor =
                item.customColor ||
                (item.rarity ? RARITY_COLORS[item.rarity] : '#0ea5e9');

              return (
                <button
                  key={item.h3Index}
                  type="button"
                  onClick={() => handlePick(item.h3Index)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-slate-800/60"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                      style={{ backgroundColor: dotColor }}
                    />
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium tabular-nums text-white">
                        {item.label || shortenH3(item.h3Index)}
                      </p>
                      {item.ownerName && (
                        <p className="truncate text-[10px] text-slate-400">
                          Dono: {item.ownerName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-300">
                      {item.biome === 'OCEAN'
                        ? '—'
                        : formatPrice(item.listingPrice ?? item.price)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
