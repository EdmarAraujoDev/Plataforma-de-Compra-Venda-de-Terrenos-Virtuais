import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  convertFromUsd,
  convertToUsd,
  FALLBACK_USD_RATES,
  formatCurrency,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from '@virtual-planet/shared';
import { useExperienceMode } from './ExperienceModeContext';
import { fetchExchangeRates } from '../services/plotsApi';

const STORAGE_KEY = 'vp_currency_v1';

interface CurrencyContextValue {
  currency: SupportedCurrency;
  setCurrency: (next: SupportedCurrency) => void;
  rates: Record<SupportedCurrency, number>;
  isFallback: boolean;
  updatedAt: string | null;
  convertUsd: (usdAmount: string | number) => number;
  toUsd: (amount: string | number, fromCurrency?: SupportedCurrency) => number;
  formatPrice: (
    usdAmount: string | number,
    overrideCurrency?: SupportedCurrency,
  ) => string;
  formatWithAnchor: (usdAmount: string | number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

function getInitialCurrency(): SupportedCurrency {
  if (typeof window === 'undefined') return 'USD';

  try {
    const stored = localStorage.getItem(STORAGE_KEY) as SupportedCurrency | null;
    if (stored && SUPPORTED_CURRENCIES.includes(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage failures
  }

  const lang = (navigator.language || '').toLowerCase();
  return lang.startsWith('pt') ? 'BRL' : 'USD';
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { isPro } = useExperienceMode();
  const [currency, setCurrencyState] =
    useState<SupportedCurrency>(getInitialCurrency);

  const ratesQuery = useQuery({
    queryKey: ['exchange-rates'],
    queryFn: fetchExchangeRates,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });

  const rates = ratesQuery.data?.rates ?? FALLBACK_USD_RATES;

  const setCurrency = useCallback((next: SupportedCurrency) => {
    setCurrencyState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const convertUsd = useCallback(
    (usdAmount: string | number) => convertFromUsd(usdAmount, currency, rates),
    [currency, rates],
  );

  const toUsd = useCallback(
    (amount: string | number, fromCurrency?: SupportedCurrency) =>
      convertToUsd(amount, fromCurrency ?? currency, rates),
    [currency, rates],
  );

  const formatPrice = useCallback(
    (usdAmount: string | number, overrideCurrency?: SupportedCurrency) =>
      formatCurrency(usdAmount, overrideCurrency ?? currency, rates),
    [currency, rates],
  );

  const formatWithAnchor = useCallback(
    (usdAmount: string | number) => {
      const converted = formatCurrency(usdAmount, currency, rates);
      if (!isPro || currency === 'USD') {
        return converted;
      }
      const anchor = formatCurrency(usdAmount, 'USD', rates);
      return `${converted} · ${anchor}`;
    },
    [currency, rates, isPro],
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      setCurrency,
      rates,
      isFallback: ratesQuery.data?.isFallback ?? true,
      updatedAt: ratesQuery.data?.updatedAt ?? null,
      convertUsd,
      toUsd,
      formatPrice,
      formatWithAnchor,
    }),
    [
      currency,
      setCurrency,
      rates,
      ratesQuery.data?.isFallback,
      ratesQuery.data?.updatedAt,
      convertUsd,
      toUsd,
      formatPrice,
      formatWithAnchor,
    ],
  );

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error('useCurrency must be used inside CurrencyProvider');
  }
  return ctx;
}
