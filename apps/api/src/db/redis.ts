import Redis from 'ioredis';
import { env } from '../config/env.js';

export const PLOTS_CACHE_KEY = 'plots:all';
export const PLOTS_CACHE_TTL_SECONDS = 30;

export const PLANET_STATS_CACHE_KEY = 'planet:stats';
export const PLANET_STATS_CACHE_TTL_SECONDS = 15;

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

export async function getCachedPlots(): Promise<string | null> {
  try {
    return await redis.get(PLOTS_CACHE_KEY);
  } catch {
    return null;
  }
}

export async function setCachedPlots(payload: string): Promise<void> {
  try {
    await redis.set(PLOTS_CACHE_KEY, payload, 'EX', PLOTS_CACHE_TTL_SECONDS);
  } catch {
    // Cache fail-open
  }
}

export async function getCachedPlanetStats(): Promise<string | null> {
  try {
    return await redis.get(PLANET_STATS_CACHE_KEY);
  } catch {
    return null;
  }
}

export async function setCachedPlanetStats(payload: string): Promise<void> {
  try {
    await redis.set(
      PLANET_STATS_CACHE_KEY,
      payload,
      'EX',
      PLANET_STATS_CACHE_TTL_SECONDS,
    );
  } catch {
    // Cache fail-open
  }
}

export async function invalidatePlotsCache(): Promise<void> {
  try {
    await redis.del(PLOTS_CACHE_KEY, PLANET_STATS_CACHE_KEY);
  } catch {
    // Cache fail-open
  }
}
