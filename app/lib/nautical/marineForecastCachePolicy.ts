import type { MarineForecastContract } from './marineForecastContract';

export const MARINE_FORECAST_FRESH_TTL_MS = 60 * 60 * 1000;
export const MARINE_FORECAST_STALE_TTL_MS = 12 * 60 * 60 * 1000;

export type MarineForecastCacheIdentity = {
  provider: string;
  model: string | null;
  latitude: number;
  longitude: number;
  timezone: string | null;
};

/** Round only the cache identity; never replace the requested point in provenance. */
export function marineForecastCacheKey(identity: MarineForecastCacheIdentity) {
  const latitude = identity.latitude.toFixed(2);
  const longitude = identity.longitude.toFixed(2);
  return [
    'marine-forecast-v1',
    identity.provider.toLowerCase(),
    identity.model ?? 'best-match',
    latitude,
    longitude,
    identity.timezone ?? 'utc',
  ].join(':');
}

export function marineForecastAgeState(contract: MarineForecastContract, now = Date.now()) {
  const fetchedAt = Date.parse(contract.fetchedAt);
  if (!Number.isFinite(fetchedAt)) return 'unavailable' as const;
  const age = now - fetchedAt;
  if (age <= MARINE_FORECAST_FRESH_TTL_MS) return 'fresh' as const;
  if (age <= MARINE_FORECAST_STALE_TTL_MS) return 'stale' as const;
  return 'expired' as const;
}

export type MarineCallEstimate = {
  mau: number;
  forecastViews: number;
  cacheHitRate: number;
  weightedRequestMultiplier: number;
  weightedCalls: number;
  noCacheWeightedCalls: number;
};

/**
 * Planning estimate only. Open-Meteo determines final weighted-call accounting
 * from the approved plan and requested variable set.
 */
export function estimateMarineForecastCalls({
  mau,
  viewsPerMau = 8,
  cacheHitRate,
  weightedRequestMultiplier = 1,
}: {
  mau: number;
  viewsPerMau?: number;
  cacheHitRate: number;
  weightedRequestMultiplier?: number;
}): MarineCallEstimate {
  const forecastViews = Math.max(0, Math.round(mau * viewsPerMau));
  const hitRate = Math.max(0, Math.min(1, cacheHitRate));
  const multiplier = Math.max(1, weightedRequestMultiplier);
  // Keep binary floating-point noise from turning an exact 40-call estimate
  // into 41 before applying the conservative ceiling.
  const ceiling = (value: number) => Math.ceil(Number(value.toFixed(8)));
  return {
    mau,
    forecastViews,
    cacheHitRate: hitRate,
    weightedRequestMultiplier: multiplier,
    weightedCalls: ceiling(forecastViews * (1 - hitRate) * multiplier),
    noCacheWeightedCalls: ceiling(forecastViews * multiplier),
  };
}
