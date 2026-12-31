import { useEffect, useRef, useState } from 'react';
import {
  CURRENCY_META,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';

export function CurrencySelector() {
  const { currency, setCurrency, isFallback } = useCurrency();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const currentMeta = CURRENCY_META[currency];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={
          isFallback
            ? 'Moeda de exibição (usando taxa de referência)'
            : 'Moeda de exibição (cotações ao vivo)'
        }
        className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1 font-mono text-[11px] font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:text-white"
      >
        <span>{currentMeta.shortLabel}</span>
        <svg
          className={`h-3 w-3 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Selecionar moeda"
          className="absolute right-0 top-9 z-40 w-44 rounded-xl border border-slate-400/20 bg-[#0b1120] p-1.5 shadow-2xl"
        >
          {SUPPORTED_CURRENCIES.map((code: SupportedCurrency) => {
            const meta = CURRENCY_META[code];
            const active = code === currency;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setCurrency(code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                  active
                    ? 'bg-[#22D3EE]/15 font-semibold text-[#22D3EE]'
                    : 'text-slate-200 hover:bg-slate-800/80'
                }`}
              >
                <span className="font-mono font-semibold">
                  {meta.shortLabel}
                </span>
                <span className="truncate text-[10px] text-slate-400">
                  {meta.name}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
