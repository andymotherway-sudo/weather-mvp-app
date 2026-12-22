import type { MarineForecastContract, MarineForecastHour } from '../nautical/marineForecastContract';

export type MarineForecastPoint = { lat: number; lon: number };

export type MarinePointForecastSelection = {
  point: MarineForecastPoint;
  gridPoint: MarineForecastPoint | null;
  gridDistanceKm: number | null;
  status: 'available' | 'unavailable' | 'stale';
  reason: string | null;
};

export type MarineBuoyObservation = {
  id: string;
  observedAt: string;
  lat: number;
  lon: number;
  significantWaveHeightM: number | null;
  windSpeedKts: number | null;
};

export type MarineObservationComparison = {
  buoyId: string;
  buoyDistanceFromGridKm: number;
  observedAt: string;
  forecastValidAt: string;
  waveDifferenceM: number | null;
  windDifferenceKts: number | null;
} | null;

export type MarineModelForecast = {
  id: string;
  providerId: string;
  label: string;
  forecast: MarineForecastContract;
};

export type MarineModelDifference = {
  validAt: string;
  firstModel: string;
  secondModel: string;
  windDifferenceKts: number | null;
  totalWaveDifferenceM: number | null;
  primarySwellDifferenceM: number | null;
  currentDifferenceKts: number | null;
} | null;

const EARTH_RADIUS_KM = 6371.0088;

export function marineDistanceKm(a: MarineForecastPoint, b: MarineForecastPoint) {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const latA = a.lat * radians;
  const latB = b.lat * radians;
  const arc = Math.sin(dLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

/**
 * A fixture has intentionally narrow declared coverage. Real provider adapters
 * replace this with the provider's coverage and returned grid coordinates.
 */
export function resolveMarinePointForecast(
  point: MarineForecastPoint,
  forecast: MarineForecastContract,
  options?: { coverageRadiusKm?: number; nowMs?: number },
): MarinePointForecastSelection {
  const gridPoint = forecast.gridPoint;
  if (!gridPoint) {
    return { point, gridPoint: null, gridDistanceKm: null, status: 'unavailable', reason: 'The forecast provider did not return a grid point.' };
  }

  const gridDistanceKm = marineDistanceKm(point, gridPoint);
  const coverageRadiusKm = options?.coverageRadiusKm ?? 240;
  const validUntilMs = forecast.freshness.validUntil ? Date.parse(forecast.freshness.validUntil) : Number.NaN;
  const nowMs = options?.nowMs ?? Date.now();
  if (!Number.isFinite(validUntilMs) || validUntilMs < nowMs) {
    return { point, gridPoint, gridDistanceKm, status: 'stale', reason: 'This forecast is outside its valid time range.' };
  }
  if (forecast.availability !== 'available' && forecast.availability !== 'partial') {
    return { point, gridPoint, gridDistanceKm, status: 'unavailable', reason: 'No marine forecast is available for this point.' };
  }
  if (gridDistanceKm > coverageRadiusKm) {
    return { point, gridPoint, gridDistanceKm, status: 'unavailable', reason: 'No fixture forecast covers this selected point.' };
  }
  return { point, gridPoint, gridDistanceKm, status: 'available', reason: null };
}

/** Keeps a buoy comparison honest by requiring aligned times and compatible variables. */
export function compareMarineForecastWithBuoy(
  forecastHour: MarineForecastHour | null,
  gridPoint: MarineForecastPoint | null,
  buoy: MarineBuoyObservation | null,
  maxTimeDifferenceMinutes = 30,
): MarineObservationComparison {
  if (!forecastHour || !gridPoint || !buoy) return null;
  const forecastTime = Date.parse(forecastHour.validAt);
  const observedTime = Date.parse(buoy.observedAt);
  if (!Number.isFinite(forecastTime) || !Number.isFinite(observedTime)) return null;
  if (Math.abs(forecastTime - observedTime) > maxTimeDifferenceMinutes * 60_000) return null;

  const waveDifferenceM =
    forecastHour.totalWave.heightM != null && buoy.significantWaveHeightM != null
      ? buoy.significantWaveHeightM - forecastHour.totalWave.heightM
      : null;
  const windDifferenceKts =
    forecastHour.wind.speedKts != null && buoy.windSpeedKts != null
      ? buoy.windSpeedKts - forecastHour.wind.speedKts
      : null;
  if (waveDifferenceM == null && windDifferenceKts == null) return null;

  return {
    buoyId: buoy.id,
    buoyDistanceFromGridKm: marineDistanceKm(gridPoint, buoy),
    observedAt: buoy.observedAt,
    forecastValidAt: forecastHour.validAt,
    waveDifferenceM,
    windDifferenceKts,
  };
}

/** Only independently identified sources with the same valid time may be compared. */
export function compareIndependentMarineModels(
  first: MarineModelForecast | null,
  second: MarineModelForecast | null,
  validAt: string,
): MarineModelDifference {
  if (!first || !second || first.providerId === second.providerId) return null;
  const firstHour = first.forecast.hours.find((hour) => hour.validAt === validAt);
  const secondHour = second.forecast.hours.find((hour) => hour.validAt === validAt);
  if (!firstHour || !secondHour) return null;

  const difference = (a: number | null, b: number | null) => (a != null && b != null ? b - a : null);
  return {
    validAt,
    firstModel: first.label,
    secondModel: second.label,
    windDifferenceKts: difference(firstHour.wind.speedKts, secondHour.wind.speedKts),
    totalWaveDifferenceM: difference(firstHour.totalWave.heightM, secondHour.totalWave.heightM),
    primarySwellDifferenceM: difference(firstHour.primarySwell.heightM, secondHour.primarySwell.heightM),
    currentDifferenceKts: difference(firstHour.oceanCurrent?.speedKts ?? null, secondHour.oceanCurrent?.speedKts ?? null),
  };
}
