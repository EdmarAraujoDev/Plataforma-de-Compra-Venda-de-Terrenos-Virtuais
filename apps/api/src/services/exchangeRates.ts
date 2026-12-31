import {
  FALLBACK_USD_RATES,
  type ExchangeRatesSnapshot,
  type SupportedCurrency,
} from '@virtual-planet/shared';
import {
  getCachedExchangeRates,
  setCachedExchangeRates,
} from '../db/redis.js';

const FIAT_RATES_URL = 'https://open.er-api.com/v6/latest/USD';
const CRYPTO_RATES_URL =
  'https://api.coinbase.com/v2/exchange-rates?currency=USD';
const FETCH_TIMEOUT_MS = 4000;

let lastValidSnapshot: ExchangeRatesSnapshot | null = null;

async function fetchJsonWithTimeout<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getExchangeRatesSnapshot(): Promise<ExchangeRatesSnapshot> {
  const cached = await getCachedExchangeRates();
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as ExchangeRatesSnapshot;
      if (parsed && parsed.rates && parsed.rates.USD === 1) {
        lastValidSnapshot = parsed;
        return parsed;
      }
    } catch {
      // Ignore malformed cache
    }
  }

  const [fiatPayload, cryptoPayload] = await Promise.all([
    fetchJsonWithTimeout<{
      result?: string;
      rates?: Record<string, number>;
    }>(FIAT_RATES_URL),
    fetchJsonWithTimeout<{
      data?: { rates?: Record<string, string> };
    }>(CRYPTO_RATES_URL),
  ]);

  const baseRates: Record<SupportedCurrency, number> = {
    ...(lastValidSnapshot?.rates ?? FALLBACK_USD_RATES),
    USD: 1,
    USDC: 1,
  };

  let gotLiveFiat = false;
  if (fiatPayload?.rates) {
    for (const code of ['BRL', 'EUR', 'GBP'] as const) {
      const val = Number(fiatPayload.rates[code]);
      if (Number.isFinite(val) && val > 0) {
        baseRates[code] = val;
        gotLiveFiat = true;
      }
    }
  }

  let gotLiveEth = false;
  const rawEth = cryptoPayload?.data?.rates?.ETH;
  if (rawEth !== undefined) {
    const ethVal = Number(rawEth);
    if (Number.isFinite(ethVal) && ethVal > 0) {
      baseRates.ETH = ethVal;
      gotLiveEth = true;
    }
  }

  const isFallback = !(gotLiveFiat && gotLiveEth);

  const snapshot: ExchangeRatesSnapshot = {
    baseCurrency: 'USD',
    rates: baseRates,
    updatedAt: new Date().toISOString(),
    isFallback,
  };

  if (!isFallback || !lastValidSnapshot) {
    lastValidSnapshot = snapshot;
    await setCachedExchangeRates(JSON.stringify(snapshot));
  }

  return snapshot;
}
