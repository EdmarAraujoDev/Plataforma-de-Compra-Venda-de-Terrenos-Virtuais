import Redis from 'ioredis';
import { env } from '../config/env.js';

export const PLOTS_CACHE_KEY = 'plots:all';
export const PLOTS_CACHE_TTL_SECONDS = 30;

export const PLANET_STATS_CACHE_KEY = 'planet:stats';
export const PLANET_STATS_CACHE_TTL_SECONDS = 15;

export const ECONOMY_CACHE_KEY = 'planet:economy';
export const ECONOMY_CACHE_TTL_SECONDS = 15;

export const OVERVIEW_CACHE_TTL_SECONDS = 15;
export const ACTIVITY_CACHE_TTL_SECONDS = 10;

export const CURATED_CACHE_KEY = 'planet:curated';
export const CURATED_CACHE_TTL_SECONDS = 20;

export const PRO_STRATEGY_CACHE_KEY = 'planet:pro-strategy';
export const PRO_STRATEGY_CACHE_TTL_SECONDS = 20;

export const PLOT_ANALYTICS_CACHE_TTL_SECONDS = 15;

export const EXCHANGE_RATES_CACHE_KEY = 'planet:exchange_rates:usd';
export const EXCHANGE_RATES_CACHE_TTL_SECONDS = 600;

export function getPlotAnalyticsCacheKey(h3Index: string): string {
  return `plot:analytics:${h3Index}`;
}

export const LISTINGS_CACHE_TTL_SECONDS = 15;
const LISTINGS_SORTS = ['recent', 'price_asc', 'price_desc'] as const;
export type ListingsSort = (typeof LISTINGS_SORTS)[number];

export function getListingsCacheKey(sort: ListingsSort): string {
  return `marketplace:listings:${sort}`;
}

export function getActivityCacheKey(limit: number): string {
  return `planet:activity:${limit}`;
}

export function getOverviewCacheKey(macroRes: 2 | 3): string {
  return `plots:overview:${macroRes}`;
}

export const redis = new Redis(env.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy(times) {
    if (times > 3) return null;
    return Math.min(times * 200, 1000);
  },
});

redis.on('error', (error) => {
  console.warn('[Redis] Connection warning:', error.message);
});

async function safeGet(key: string): Promise<string | null> {
  try {
    return await redis.get(key);
  } catch {
    return null;
  }
}

async function safeSet(
  key: string,
  payload: string,
  ttlSeconds: number,
): Promise<void> {
  try {
    await redis.set(key, payload, 'EX', ttlSeconds);
  } catch {
    // Cache fail-open
  }
}

export const getCachedPlots = () => safeGet(PLOTS_CACHE_KEY);
export const setCachedPlots = (payload: string) =>
  safeSet(PLOTS_CACHE_KEY, payload, PLOTS_CACHE_TTL_SECONDS);

export const getCachedPlanetStats = () => safeGet(PLANET_STATS_CACHE_KEY);
export const setCachedPlanetStats = (payload: string) =>
  safeSet(PLANET_STATS_CACHE_KEY, payload, PLANET_STATS_CACHE_TTL_SECONDS);

export const getCachedEconomy = () => safeGet(ECONOMY_CACHE_KEY);
export const setCachedEconomy = (payload: string) =>
  safeSet(ECONOMY_CACHE_KEY, payload, ECONOMY_CACHE_TTL_SECONDS);

export const getCachedOverview = (macroRes: 2 | 3) =>
  safeGet(getOverviewCacheKey(macroRes));
export const setCachedOverview = (macroRes: 2 | 3, payload: string) =>
  safeSet(getOverviewCacheKey(macroRes), payload, OVERVIEW_CACHE_TTL_SECONDS);

export const getCachedActivity = (limit: number) =>
  safeGet(getActivityCacheKey(limit));
export const setCachedActivity = (limit: number, payload: string) =>
  safeSet(getActivityCacheKey(limit), payload, ACTIVITY_CACHE_TTL_SECONDS);

export const getCachedListings = (sort: ListingsSort) =>
  safeGet(getListingsCacheKey(sort));
export const setCachedListings = (sort: ListingsSort, payload: string) =>
  safeSet(getListingsCacheKey(sort), payload, LISTINGS_CACHE_TTL_SECONDS);

export const getCachedCurated = () => safeGet(CURATED_CACHE_KEY);
export const setCachedCurated = (payload: string) =>
  safeSet(CURATED_CACHE_KEY, payload, CURATED_CACHE_TTL_SECONDS);

export const getCachedProStrategy = () => safeGet(PRO_STRATEGY_CACHE_KEY);
export const setCachedProStrategy = (payload: string) =>
  safeSet(PRO_STRATEGY_CACHE_KEY, payload, PRO_STRATEGY_CACHE_TTL_SECONDS);

export const getCachedPlotAnalytics = (h3Index: string) =>
  safeGet(getPlotAnalyticsCacheKey(h3Index));
export const setCachedPlotAnalytics = (h3Index: string, payload: string) =>
  safeSet(
    getPlotAnalyticsCacheKey(h3Index),
    payload,
    PLOT_ANALYTICS_CACHE_TTL_SECONDS,
  );

export const getCachedExchangeRates = () =>
  safeGet(EXCHANGE_RATES_CACHE_KEY);
export const setCachedExchangeRates = (payload: string) =>
  safeSet(
    EXCHANGE_RATES_CACHE_KEY,
    payload,
    EXCHANGE_RATES_CACHE_TTL_SECONDS,
  );

export async function invalidatePlanetCaches(): Promise<void> {
  try {
    const [activityKeys, analyticsKeys] = await Promise.all([
      redis.keys('planet:activity:*'),
      redis.keys('plot:analytics:*'),
    ]);
    const keys = [
      PLOTS_CACHE_KEY,
      PLANET_STATS_CACHE_KEY,
      ECONOMY_CACHE_KEY,
      CURATED_CACHE_KEY,
      PRO_STRATEGY_CACHE_KEY,
      getOverviewCacheKey(2),
      getOverviewCacheKey(3),
      ...LISTINGS_SORTS.map(getListingsCacheKey),
      ...activityKeys,
      ...analyticsKeys,
    ];
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch {
    // Cache fail-open
  }
}

export const invalidatePlotsCache = invalidatePlanetCaches;
