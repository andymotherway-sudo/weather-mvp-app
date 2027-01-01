import { finiteNumber } from '../../../shared/scientificValues';
// app/lib/astro/openMeteoAstro.ts
import { apiUrl } from '../net/apiBase';
import { fetchWithTimeout } from '../net/fetchWithTimeout';

export type AstroInputs = {
  lat: number;
  lon: number;

  cloudLow: number | null;   // %
  cloudMid: number | null;   // %
  cloudHigh: number | null;  // %
  cloudTotal: number | null; // %

  visibilityM: number | null;
  windMps: number | null;
  gustMps: number | null;

  humidityPct: number | null;
  precipitationMm?: number | null;
  weatherCode?: number | null;

  // Site / environment enrichments
  elevationM: number | null;
  aerosolIndex: number | null; // 0..1 where higher = worse
  bortleClass: number | null;  // 1..9 where higher = brighter sky
};

type CacheEntry = { fetchedAt: number; inputs: AstroInputs[] };
const CACHE = new Map<string, CacheEntry>();

function keyFor(
  bounds: { north: number; south: number; east: number; west: number },
  hourIso: string,
  stepDeg: number
) {
  // round bounds so tiny pans don’t refetch
  const r = (x: number) => Math.round(x * 20) / 20; // 0.05°
  return `astro:${r(bounds.north)}:${r(bounds.south)}:${r(bounds.east)}:${r(bounds.west)}:${hourIso}:${stepDeg}`;
}

export function buildGrid(
  bounds: { north: number; south: number; east: number; west: number },
  stepDeg: number
) {
  const pts: Array<{ lat: number; lon: number }> = [];
  const latMin = Math.min(bounds.south, bounds.north);
  const latMax = Math.max(bounds.south, bounds.north);
  const lonMin = Math.min(bounds.west, bounds.east);
  const lonMax = Math.max(bounds.west, bounds.east);

  for (let lat = latMin; lat <= latMax + stepDeg * 0.25; lat += stepDeg) {
    for (let lon = lonMin; lon <= lonMax + stepDeg * 0.25; lon += stepDeg) {
      pts.push({
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6)),
      });
    }
  }

  return pts;
}

function findBestHourIndex(times: unknown, targetIso: string) {
  if (!Array.isArray(times) || !times.length) return -1;

  const target = new Date(targetIso).getTime();
  if (!Number.isFinite(target)) return 0;

  let bestIdx = -1;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < times.length; i++) {
    const t = new Date(String(times[i]).match(/(?:Z|[+-]\d{2}:\d{2})$/) ? String(times[i]) : String(times[i]) + 'Z').getTime();
    if (!Number.isFinite(t)) continue;

    const diff = Math.abs(t - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  return bestDiff <= 30 * 60_000 ? bestIdx : -1;
}

export async function fetchAstroInputsGrid(args: {
  bounds: { north: number; south: number; east: number; west: number };
  hourIso: string;
  stepDeg?: number;
  ttlMs?: number;
}): Promise<AstroInputs[]> {
  const stepDeg = args.stepDeg ?? 0.5;
  const ttlMs = args.ttlMs ?? 10 * 60_000;

  const k = keyFor(args.bounds, args.hourIso, stepDeg);
  const now = Date.now();
  const cached = CACHE.get(k);
  if (cached && now - cached.fetchedAt < ttlMs) return cached.inputs;

  const pts = buildGrid(args.bounds, stepDeg);

  const lats = pts.map((p) => p.lat.toFixed(3)).join(',');
  const lons = pts.map((p) => p.lon.toFixed(3)).join(',');

  const hourly = [
    'cloud_cover',
    'cloud_cover_low',
    'cloud_cover_mid',
    'cloud_cover_high',
    'visibility',
    'wind_speed_10m',
    'wind_gusts_10m',
    'relative_humidity_2m',
    'precipitation',
    'weather_code',
  ].join(',');

  const url = apiUrl(
    `/api/openmeteo/hourly?lat=${encodeURIComponent(lats)}&lon=${encodeURIComponent(lons)}` +
      `&hourly=${encodeURIComponent(hourly)}&timezone=UTC&units=metric`
  );

  const res = await fetchWithTimeout(url, 12000);
  if (!res.ok) {
    throw new Error(`Open-Meteo astro grid failed: ${res.status}`);
  }

  const data = await res.json();

  // Multi-location response is usually an array; keep parser permissive
  const rows: any[] = Array.isArray(data) ? data : [data];

  const out: AstroInputs[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const h = r?.hourly ?? {};
    const idx = findBestHourIndex(h?.time, args.hourIso);

    const pick = (name: string) => {
      const arr = h?.[name];
      const v = Array.isArray(arr) ? arr[idx] : null;
      return finiteNumber(v);
    };

    out.push({
      lat: pts[i]?.lat ?? Number(r?.latitude),
      lon: pts[i]?.lon ?? Number(r?.longitude),

      cloudTotal: pick('cloud_cover'),
      cloudLow: pick('cloud_cover_low'),
      cloudMid: pick('cloud_cover_mid'),
      cloudHigh: pick('cloud_cover_high'),

      visibilityM: pick('visibility'),
      windMps: (() => {
        const kmh = pick('wind_speed_10m');
        return kmh == null ? null : kmh / 3.6;
      })(),
      gustMps: (() => {
        const kmh = pick('wind_gusts_10m');
        return kmh == null ? null : kmh / 3.6;
      })(),

      humidityPct: pick('relative_humidity_2m'),
      precipitationMm: pick('precipitation'),
      weatherCode: pick('weather_code'),

      // Open-Meteo returns model-grid terrain elevation per location.
      // Preserve null when unavailable; never substitute sea level.
      elevationM: finiteNumber(r?.elevation),
      aerosolIndex: null,
      bortleClass: null,
    });
  }

  CACHE.set(k, { fetchedAt: now, inputs: out });
  return out;
}
