// app/lib/nautical/api.ts


import type { NauticalStation } from './stations';
import type {
  MarineConditions,
  NauticalSummary,
  TidePrediction,
  TideSeriesPoint,
} from './types';
import { apiUrl } from '../net/apiBase';

const MS_TO_KTS = 1.94384;

// --- 1. TIDES --------------------------------------------------------------

const NOAA_TIDES_BASE =
  'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const TIDE_CACHE_TTL_MS = 15 * 60 * 1000;
type TidePayload = {
  stationName: string;
  predictions: TidePrediction[];
  tideSeries: TideSeriesPoint[];
  latitude?: number;
  longitude?: number;
};
const tideCache = new Map<string, { expiresAt: number; value: TidePayload }>();

async function fetchTidePredictions(
  station: NauticalStation,
): Promise<TidePayload> {
  // Real station id (NOAA tide station) – we keep station.id as that
  const stationId = station.id;
  const cached = tideCache.get(stationId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const now = new Date();
  const end = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const dateToken = (value: Date) => `${value.getUTCFullYear()}${String(value.getUTCMonth() + 1).padStart(2, '0')}${String(value.getUTCDate()).padStart(2, '0')}`;
  const parseNoaaUtc = (value: unknown) => {
    if (typeof value !== 'string') return null;
    const parsed = Date.parse(`${value.replace(' ', 'T')}Z`);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  };

  try {
    const base = {
      station: stationId,
      product: 'predictions',
      datum: 'MLLW',
      units: 'english',
      format: 'json',
      begin_date: dateToken(now),
      end_date: dateToken(end),
      time_zone: 'gmt',
    };
    const [eventsResponse, seriesResponse] = await Promise.all([
      fetch(`${NOAA_TIDES_BASE}?${new URLSearchParams({ ...base, interval: 'hilo' }).toString()}`),
      fetch(`${NOAA_TIDES_BASE}?${new URLSearchParams({ ...base, interval: '15' }).toString()}`),
    ]);
    if (!eventsResponse.ok) throw new Error('NOAA tide events unavailable');

    const json: unknown = await eventsResponse.json();
    const rawPreds: unknown[] = Array.isArray((json as { predictions?: unknown })?.predictions)
      ? (json as { predictions: unknown[] }).predictions
      : [];

    const predictions = rawPreds.reduce((items: TidePrediction[], raw) => {
      const p = raw as { t?: unknown; v?: unknown; type?: unknown };
      const time = parseNoaaUtc(p.t);
      const height = parseFloat(typeof p.v === 'string' || typeof p.v === 'number' ? String(p.v) : '');
      if (time && Number.isFinite(height)) items.push({ time, type: p.type === 'H' ? 'H' : 'L', height });
      return items;
    }, []);
    const seriesJson: unknown = seriesResponse.ok ? await seriesResponse.json() : null;
    const rawSeries: unknown[] = Array.isArray((seriesJson as { predictions?: unknown })?.predictions)
      ? (seriesJson as { predictions: unknown[] }).predictions
      : [];
    const tideSeries = rawSeries
      .reduce((items: TideSeriesPoint[], raw) => {
        const p = raw as { t?: unknown; v?: unknown };
        const time = parseNoaaUtc(p.t);
        const height = parseFloat(typeof p.v === 'string' || typeof p.v === 'number' ? String(p.v) : '');
        if (time && Number.isFinite(height) && Date.parse(time) >= now.getTime() && Date.parse(time) <= end.getTime()) {
          items.push({ time, height });
        }
        return items;
      }, []);

    const value: TidePayload = {
      stationName: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      predictions,
      tideSeries,
    };
    tideCache.set(stationId, { expiresAt: Date.now() + TIDE_CACHE_TTL_MS, value });
    return value;
  } catch {
    // A plausible-looking tide curve is worse than an unavailable state. The
    // caller already renders an empty prediction set without claiming a tide.
    return {
      stationName: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      predictions: [],
      tideSeries: [],
    };
  }
}


// --- 2. MARINE CONDITIONS (waves + SST, maybe wind) ------------------------

async function fetchMarineConditions(
  latitude: number,
  longitude: number,
): Promise<MarineConditions | null> {
  try {
    const res = await fetch(apiUrl(`/api/marine/conditions?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`));
    if (res.ok) {
      const json = await res.json();
      if (json?.conditions) return json.conditions as MarineConditions;
    }
  } catch {
    // Keep nautical summaries on the worker-controlled path; wind-only fallback
    // is handled later through the worker-backed current endpoint.
    return null;
  }

  return null;
}

// --- 2b. FALLBACK WIND FROM GLOBAL MODEL -----------------------------------

type WindFallback = {
  windSpeedKts: number | null;
  windGustKts: number | null;
  windDirectionDeg: number | null;
  observedAt: string | null;
  source: string;
};

async function fetchFallbackWindConditions(
  latitude: number,
  longitude: number,
): Promise<WindFallback | null> {
  try {
    const url = apiUrl(
      `/api/current?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&units=metric`,
    );
    const res = await fetch(url);

    if (!res.ok) return null;

    const json = await res.json();
    const toKts = (valueKph: unknown): number | null => {
      const value = typeof valueKph === 'number' ? valueKph : null;
      return value != null ? value / 1.852 : null;
    };

    return {
      windSpeedKts: toKts(json?.wind),
      windGustKts: toKts(json?.windGust),
      windDirectionDeg:
        typeof json?.windDir === 'number' ? json.windDir : null,
      observedAt: typeof json?.time === 'string' ? json.time : null,
      source: 'Worker current proxy',
    };
  } catch {
    return null;
  }
}

// --- 3. COMBINED SUMMARY ---------------------------------------------------

export async function fetchNauticalSummary(
  station: NauticalStation,
): Promise<NauticalSummary> {

  const stationId = station.id;
  // Do not invent marine conditions when the selected station has no coordinates.
  const hasCoords =
    typeof station.latitude === 'number' &&
    Number.isFinite(station.latitude) &&
    typeof station.longitude === 'number' &&
    Number.isFinite(station.longitude);

  const lat = hasCoords ? (station.latitude as number) : null;
  const lon = hasCoords ? (station.longitude as number) : null;

  const tidePromise = fetchTidePredictions(station);
  const marinePromise = hasCoords && lat != null && lon != null
    ? fetchMarineConditions(lat, lon)
    : Promise.resolve(null);

  const [tides, marineConditionsRaw] = await Promise.all([
    tidePromise,
    marinePromise,
  ]);

  let conditions = marineConditionsRaw ?? null;

  // If we don't have wind from marine endpoint, try global forecast as fallback (only if coords exist)
  if (hasCoords && ( !conditions || conditions.windSpeedKts == null)) {
    const fallbackWind = await fetchFallbackWindConditions(
      (tides.latitude ?? lat)!,
      (tides.longitude ?? lon)!,
    );

    if (fallbackWind) {
      if (!conditions) {
        conditions = {
          significantWaveHeightM: null,
          primarySwellHeightM: null,
          primarySwellPeriodS: null,
          primarySwellDirectionDeg: null,

          windSpeedKts: fallbackWind.windSpeedKts,
          windGustKts: fallbackWind.windGustKts,
          windDirectionDeg: fallbackWind.windDirectionDeg,

          seaSurfaceTempC: null,
          visibilityNm: null,
          pressureHpa: null,

          validAt: fallbackWind.observedAt,
          modelSource: fallbackWind.source,
        };
      } else {
        if (conditions.windSpeedKts == null) conditions.windSpeedKts = fallbackWind.windSpeedKts;
        if (conditions.windGustKts == null) conditions.windGustKts = fallbackWind.windGustKts;
        if (conditions.windDirectionDeg == null) conditions.windDirectionDeg = fallbackWind.windDirectionDeg;
        if (!conditions.validAt) conditions.validAt = fallbackWind.observedAt;

        conditions.modelSource =
          conditions.modelSource && conditions.modelSource !== fallbackWind.source
            ? `${conditions.modelSource} + ${fallbackWind.source}`
            : fallbackWind.source;
      }
    }
  }

  return {
    stationId,
    stationName: tides.stationName,
    latitude: tides.latitude ?? (lat ?? undefined),
    longitude: tides.longitude ?? (lon ?? undefined),
    predictions: tides.predictions ?? [],
    tideSeries: tides.tideSeries ?? [],
    conditions,
    generatedAt: new Date().toISOString(),
  };
}
