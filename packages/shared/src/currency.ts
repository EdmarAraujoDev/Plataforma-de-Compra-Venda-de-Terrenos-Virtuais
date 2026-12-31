export type SupportedCurrency = 'BRL' | 'USD' | 'EUR' | 'GBP' | 'USDC' | 'ETH';

export type PaymentMethod = 'BALANCE' | 'PIX' | 'CARD' | 'CRYPTO';

export const ANCHOR_CURRENCY = 'USD' as const;

export const SUPPORTED_CURRENCIES: SupportedCurrency[] = [
  'BRL',
  'USD',
  'EUR',
  'GBP',
  'USDC',
  'ETH',
];

export interface CurrencyMeta {
  code: SupportedCurrency;
  symbol: string;
  decimals: number;
  locale: string;
  name: string;
  shortLabel: string;
  isCrypto: boolean;
}

export const CURRENCY_META: Record<SupportedCurrency, CurrencyMeta> = {
  BRL: {
    code: 'BRL',
    symbol: 'R$',
    decimals: 2,
    locale: 'pt-BR',
    name: 'Real Brasileiro',
    shortLabel: 'R$ BRL',
    isCrypto: false,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    decimals: 2,
    locale: 'en-US',
    name: 'Dólar Americano',
    shortLabel: '$ USD',
    isCrypto: false,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    decimals: 2,
    locale: 'de-DE',
    name: 'Euro',
    shortLabel: '€ EUR',
    isCrypto: false,
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    decimals: 2,
    locale: 'en-GB',
    name: 'Libra Esterlina',
    shortLabel: '£ GBP',
    isCrypto: false,
  },
  USDC: {
    code: 'USDC',
    symbol: 'USDC',
    decimals: 2,
    locale: 'en-US',
    name: 'USD Coin',
    shortLabel: 'USDC',
    isCrypto: true,
  },
  ETH: {
    code: 'ETH',
    symbol: 'ETH',
    decimals: 5,
    locale: 'en-US',
    name: 'Ethereum',
    shortLabel: 'ETH',
    isCrypto: true,
  },
};

export const FALLBACK_USD_RATES: Record<SupportedCurrency, number> = {
  USD: 1,
  USDC: 1,
  BRL: 5.75,
  EUR: 0.92,
  GBP: 0.79,
  ETH: 0.00032,
};

export interface ExchangeRatesSnapshot {
  baseCurrency: 'USD';
  rates: Record<SupportedCurrency, number>;
  updatedAt: string;
  isFallback: boolean;
}

export interface CheckoutQuote {
  quoteId: string;
  h3Index: string;
  purchaseType: 'PRIMARY_CLAIM' | 'SECONDARY_SALE';
  paymentMethod: PaymentMethod;
  anchorAmountUsd: string;
  payCurrency: SupportedCurrency;
  payAmount: string;
  fxRate: number;
  platformFeeUsd: string;
  expiresAt: string;
}

export function convertFromUsd(
  usdAmount: string | number,
  currency: SupportedCurrency,
  rates: Record<SupportedCurrency, number>,
): number {
  const num = Number(usdAmount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const rate = rates[currency] ?? FALLBACK_USD_RATES[currency] ?? 1;
  return num * rate;
}

export function convertToUsd(
  amount: string | number,
  currency: SupportedCurrency,
  rates: Record<SupportedCurrency, number>,
): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const rate = rates[currency] ?? FALLBACK_USD_RATES[currency] ?? 1;
  if (rate <= 0) return 0;
  return num / rate;
}

export function formatRawCurrencyAmount(
  amount: string | number,
  currency: SupportedCurrency,
): string {
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? num : 0;
  const meta = CURRENCY_META[currency];

  if (meta.isCrypto) {
    return `${safeNum.toFixed(meta.decimals)} ${currency}`;
  }

  return new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(safeNum);
}

export function formatCurrency(
  usdAmount: string | number,
  currency: SupportedCurrency,
  rates: Record<SupportedCurrency, number>,
): string {
  const converted = convertFromUsd(usdAmount, currency, rates);
  return formatRawCurrencyAmount(converted, currency);
}
