import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchWithTimeout } from '../net/fetchWithTimeout';
import { astroForecastIsCurrent } from './freshness';

import type { AstroInputs } from './openMeteoAstro';
import { computeSkyScorePoint, skyScoreLabel, skyScoreSummary } from './skyScore';
import { API_BASE } from '../net/apiBase';

function parseLocalDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseWallClockParts(value?: string | null) {
  if (!value || typeof value !== 'string') return null;

  const s = value.trim();
  const m = s.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/
  );
  if (!m) return null;

  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: Number(m[4]),
    minute: Number(m[5]),
    second: Number(m[6] ?? '0'),
  };
}

function wallClockToSortableMs(parts: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
}) {
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second ?? 0,
    0
  );
}

function hasExplicitTimezone(value?: string | null) {
  return typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value.trim());
}

function formatWallTime(hour: number, minute: number, options?: { shortHour?: boolean }) {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  if (options?.shortHour) return `${h12} ${suffix}`;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function toLocalLabel(iso?: string | null, timeZone?: string | null) {
  const wall = parseWallClockParts(iso);
  if (wall && !hasExplicitTimezone(iso)) {
    return formatWallTime(wall.hour, wall.minute);
  }

  const d = parseLocalDate(iso);
  if (!d) return '—';
  try {
    return d.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timeZone || undefined,
    });
  } catch {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

function toShortHourLabel(iso?: string | null, timeZone?: string | null) {
  const wall = parseWallClockParts(iso);
  if (wall && !hasExplicitTimezone(iso)) {
    return formatWallTime(wall.hour, wall.minute, { shortHour: true });
  }

  const d = parseLocalDate(iso);
  if (!d) return '—';
  try {
    return d.toLocaleTimeString([], { hour: 'numeric', timeZone: timeZone || undefined });
  } catch {
    return d.toLocaleTimeString([], { hour: 'numeric' });
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function moonIsUpAt(
  hourIso: string,
  moonriseIso?: string | null,
  moonsetIso?: string | null
) {
  const t = parseLocalDate(hourIso);
  if (!t) return false;

  const rise = parseLocalDate(moonriseIso);
  const set = parseLocalDate(moonsetIso);

  if (!rise && !set) return false;
  if (rise && !set) return t >= rise;
  if (!rise && set) return t <= set;
  if (!rise || !set) return false;

  if (rise <= set) {
    return t >= rise && t <= set;
  }

  return t >= rise || t <= set;
}

function errorToMessage(error: unknown) {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message || String(error);
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as any).message === 'string'
  ) {
    return (error as any).message;
  }
  try {
    const s = JSON.stringify(error);
    return s === '{}' ? 'Unknown astro error object' : s;
  } catch {
    return 'Unknown astro error';
  }
}

function isBetween(
  timeIso: string,
  startIso?: string | null,
  endIso?: string | null
) {
  const tWall = parseWallClockParts(timeIso);
  const sWall = parseWallClockParts(startIso);
  const eWall = parseWallClockParts(endIso);

  if (tWall && sWall && eWall) {
    const t = wallClockToSortableMs(tWall);
    const s = wallClockToSortableMs(sWall);
    const e = wallClockToSortableMs(eWall);
    return t >= s && t <= e;
  }

  const t = parseLocalDate(timeIso);
  const s = parseLocalDate(startIso);
  const e = parseLocalDate(endIso);

  if (!t || !s || !e) return false;
  return t >= s && t <= e;
}

function alignSolarEventToDate(value: string | null | undefined, date: string) {
  if (!value || !date) return value ?? null;
  return value.replace(/^\d{4}-\d{2}-\d{2}(?=[T\s])/, date);
}

function normalizeSunDay<T extends {
  date: string;
  sunrise?: string | null;
  sunset?: string | null;
  civilDawn?: string | null;
  civilDusk?: string | null;
  nauticalDawn?: string | null;
  nauticalDusk?: string | null;
  astronomicalDawn?: string | null;
  astronomicalDusk?: string | null;
}>(day: T): T {
  return {
    ...day,
    sunrise: alignSolarEventToDate(day.sunrise, day.date),
    sunset: alignSolarEventToDate(day.sunset, day.date),
    civilDawn: alignSolarEventToDate(day.civilDawn, day.date),
    civilDusk: alignSolarEventToDate(day.civilDusk, day.date),
    nauticalDawn: alignSolarEventToDate(day.nauticalDawn, day.date),
    nauticalDusk: alignSolarEventToDate(day.nauticalDusk, day.date),
    astronomicalDawn: alignSolarEventToDate(day.astronomicalDawn, day.date),
    astronomicalDusk: alignSolarEventToDate(day.astronomicalDusk, day.date),
  };
}

function darknessScoreForHour(args: {
  isTrueDark: boolean;
  isAstronomicalTwilight: boolean;
  isNauticalTwilight: boolean;
  isCivilTwilight: boolean;
  isNight: boolean;
}) {
  if (args.isTrueDark) return 1.0;
  if (args.isAstronomicalTwilight) return 0.78;
  if (args.isNauticalTwilight) return 0.52;
  if (args.isCivilTwilight) return 0.28;
  if (args.isNight) return 0.85;
  return 0.18;
}

function addHoursLocalIso(iso?: string | null, hours = 1) {
  const d = parseLocalDate(iso);
  if (!d) return undefined;

  const next = new Date(d);
  next.setHours(next.getHours() + hours);

  const yyyy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, '0');
  const dd = String(next.getDate()).padStart(2, '0');
  const hh = String(next.getHours()).padStart(2, '0');
  const mi = String(next.getMinutes()).padStart(2, '0');
  const ss = String(next.getSeconds()).padStart(2, '0');

  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}`;
}

function isoDayKey(iso?: string | null) {
  if (!iso) return undefined;
  return iso.slice(0, 10);
}

function pickRelevantMoonDay(args: {
  moonDays?: Array<{
    date: string;
    moonrise?: string | null;
    moonset?: string | null;
    moonPhaseDegrees?: number | null;
    moonIlluminationPct?: number | null;
    moonPhaseLabel?: string | null;
  }>;
  nightStartIso?: string;
  nightEndIso?: string;
}) {
  const { moonDays = [], nightStartIso, nightEndIso } = args;
  if (!moonDays.length) return undefined;

  const startKey = isoDayKey(nightStartIso);
  const endKey = isoDayKey(nightEndIso);

  const exact =
    moonDays.find((m) => m.date === startKey) ??
    moonDays.find((m) => m.date === endKey);

  if (exact) return exact;

  const withUsefulMoonData =
    moonDays.find((m) => m.moonrise || m.moonset) ??
    moonDays.find(
      (m) =>
        m.moonIlluminationPct != null ||
        m.moonPhaseDegrees != null ||
        !!m.moonPhaseLabel
    );

  return withUsefulMoonData ?? moonDays[0];
}

function pickMoonEventInWindow(args: {
  moonDays?: Array<{
    date: string;
    moonrise?: string | null;
    moonset?: string | null;
  }>;
  field: 'moonrise' | 'moonset';
  startIso?: string;
  endIso?: string;
}) {
  const start = parseLocalDate(args.startIso);
  const end = parseLocalDate(args.endIso);
  if (!start || !end || end <= start) return undefined;

  return args.moonDays
    ?.map((day) => day[args.field])
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .find((value) => {
      const eventDate = parseLocalDate(value);
      return !!eventDate && eventDate >= start && eventDate <= end;
    });
}

function fallbackMoonPhaseLabel(
  phaseDegrees?: number | null,
  providedLabel?: string | null
) {
  if (providedLabel && providedLabel.trim()) return providedLabel;

  if (phaseDegrees == null || !Number.isFinite(phaseDegrees)) {
    return 'Moon data pending';
  }

  const d = ((phaseDegrees % 360) + 360) % 360;

  if (d < 22.5) return 'New Moon';
  if (d < 67.5) return 'Waxing Crescent';
  if (d < 112.5) return 'First Quarter';
  if (d < 157.5) return 'Waxing Gibbous';
  if (d < 202.5) return 'Full Moon';
  if (d < 247.5) return 'Waning Gibbous';
  if (d < 292.5) return 'Last Quarter';
  if (d < 337.5) return 'Waning Crescent';
  return 'New Moon';
}

function getTonightWindow(args: {
  now: Date;
  sunset?: string | null;
  sunrise?: string | null;
  nextSunrise?: string | null;
}) {
  const now = args.now;
  const sunset = parseLocalDate(args.sunset);
  const sunrise = parseLocalDate(args.sunrise);
  const nextSunrise = parseLocalDate(args.nextSunrise);

  if (sunrise && now < sunrise) {
    const start = new Date(sunrise);
    start.setDate(start.getDate() - 1);
    start.setHours(18, 0, 0, 0);
    return { start, end: sunrise };
  }

  if (sunset && nextSunrise && now >= sunset) {
    return { start: sunset, end: nextSunrise };
  }

  if (sunset && nextSunrise) {
    return { start: sunset, end: nextSunrise };
  }

  return { start: null as Date | null, end: null as Date | null };
}

function pickBestWindow(hours: AstroHourRow[]) {
  if (!hours.some(h => h.score != null)) {
    return {
      bestHour: null as AstroHourRow | null,
      bestStartTime: undefined as string | undefined,
      bestEndTime: undefined as string | undefined,
      bestSummary: undefined as string | undefined,
    };
  }

  const bestHour = hours.filter((h): h is AstroHourRow & { score: number } => h.score != null).sort((a, b) => b.score - a.score)[0];
  const threshold = Math.max(55, bestHour.score - 12);

  const idx = hours.findIndex((h) => h.time === bestHour.time);
  let start = idx;
  let end = idx;

  while (start - 1 >= 0 && hours[start - 1].score != null && hours[start - 1].score! >= threshold) start--;
  while (end + 1 < hours.length && hours[end + 1].score != null && hours[end + 1].score! >= threshold) end++;

  return {
    bestHour,
    bestStartTime: hours[start]?.time,
    bestEndTime: addHoursLocalIso(hours[end]?.time, 1),
    bestSummary: bestHour.summary,
  };
}

// Forecast rows use the selected site's wall-clock timezone. Keeping window
// selection in that wall clock prevents a device in another zone from showing
// a later forecast night as "tonight".
function wallMs(iso?: string | null) {
  const parts = parseWallClockParts(iso);
  return parts ? wallClockToSortableMs(parts) : NaN;
}

function siteClock(now: Date, zone: string) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
  }
  const part = (name: string) => parts.find(p => p.type === name)?.value;
  return wallMs(`${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`);
}

export function tonightRows(rows: AstroHourRow[], nowMs: number, sun: {
  todaySunrise?: string | null;
  todaySunset?: string | null;
  tomorrowSunrise?: string | null;
}) {
  const sunrise = wallMs(sun.todaySunrise);
  const sunset = wallMs(sun.todaySunset);
  const tomorrowSunrise = wallMs(sun.tomorrowSunrise);
  if (![nowMs, sunrise, sunset, tomorrowSunrise].every(Number.isFinite)) return [];
  const beforeDawn = nowMs < sunrise;
  const start = beforeDawn ? nowMs : Math.max(nowMs, sunset);
  const end = beforeDawn ? sunrise : tomorrowSunrise;
  if (!(end > start)) return [];
  return rows.filter(row => {
    const t = wallMs(row.time);
    return row.isNight && Number.isFinite(t) && t + 3600000 > start && t < end;
  });
}

function pickDarkestWindowPrecise(args: {
  trueDarkStartTime?: string;
  trueDarkEndTime?: string;
  moonrise?: string;
  moonset?: string;
}) {
  const { trueDarkStartTime, trueDarkEndTime, moonrise, moonset } = args;

  const tdStart = parseLocalDate(trueDarkStartTime);
  const tdEnd = parseLocalDate(trueDarkEndTime);
  const rise = parseLocalDate(moonrise);
  const set = parseLocalDate(moonset);

  if (!tdStart || !tdEnd || tdEnd <= tdStart) {
    return {
      darkestStartTime: undefined as string | undefined,
      darkestEndTime: undefined as string | undefined,
    };
  }

  const riseInWindow = rise && rise > tdStart && rise < tdEnd ? moonrise : undefined;
  const setInWindow = set && set > tdStart && set < tdEnd ? moonset : undefined;

  const moonUpAtStart = trueDarkStartTime
    ? moonIsUpAt(trueDarkStartTime, moonrise, moonset)
    : false;

  if (!moonUpAtStart) {
    if (riseInWindow) {
      return {
        darkestStartTime: trueDarkStartTime,
        darkestEndTime: riseInWindow,
      };
    }

    return {
      darkestStartTime: trueDarkStartTime,
      darkestEndTime: trueDarkEndTime,
    };
  }

  if (setInWindow) {
    return {
      darkestStartTime: setInWindow,
      darkestEndTime: trueDarkEndTime,
    };
  }

  return {
    darkestStartTime: undefined as string | undefined,
    darkestEndTime: undefined as string | undefined,
  };
}

export type AstroHourRow = {
  time: string;
  timeLabel: string;
  score: number | null;
  label: string;
  summary: string;
  isNight: boolean;

  isCivilTwilight: boolean;
  isNauticalTwilight: boolean;
  isAstronomicalTwilight: boolean;
  isTrueDark: boolean;

  cloudTotal: number | null;
  cloudLow: number | null;
  cloudMid: number | null;
  cloudHigh: number | null;
  visibilityM: number | null;
  windMps: number | null;
  gustMps: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  temperatureC: number | null;
  dewPointC: number | null;
  apparentTemperatureC: number | null;
  humidityPct: number | null;
  windDirectionDeg: number | null;

  moonIsUp: boolean;
  moonIlluminationPct: number | null;
};

export type LocationAstroForecast = {
  placeName?: string;
  lat: number;
  lon: number;
  timezone: string;
  generatedAt: string;
  currentCloudTotal: number | null;
  currentPrecipitationMm: number | null;
  currentWeatherCode: number | null;

  sunset?: string;
  sunrise?: string;
  moonrise?: string;
  moonset?: string;

  civilDusk?: string;
  nauticalDusk?: string;
  astronomicalDusk?: string;
  civilDawn?: string;
  nauticalDawn?: string;
  astronomicalDawn?: string;

  moonPhase?: number | null;
  moonPhaseLabel?: string;
  moonIlluminationPct?: number | null;

  nightStartTime?: string;
  nightEndTime?: string;

  trueDarkStartTime?: string;
  trueDarkEndTime?: string;

  bestStartTime?: string;
  bestEndTime?: string;
  bestSummary?: string;

  darkestStartTime?: string;
  darkestEndTime?: string;

  peakScore: number | null;
  peakLabel: string;

  site?: {
    elevationM?: number | null;
    elevationSource?: string | null;
    bortleClass?: number | null;
    bortleLabel?: string | null;
    skyBrightness?: number | null;
  };

  aerosols?: {
    index?: number | null;
    label?: string | null;
    source?: string | null;
    basis?: string | null;
    observedAt?: string | null;
    airQualityIndex?: number | null;
    airQualityLabel?: string | null;
  };

  diagnostics?: {
    moonSource?: string | null;
    siteSource?: string | null;
    aerosolSource?: string | null;
  };

  sunDays?: Array<{
    date: string;
    sunrise?: string | null;
    sunset?: string | null;
    civilDawn?: string | null;
    civilDusk?: string | null;
    nauticalDawn?: string | null;
    nauticalDusk?: string | null;
    astronomicalDawn?: string | null;
    astronomicalDusk?: string | null;
  }>;
  moonDays?: Array<{
    date: string;
    moonrise?: string | null;
    moonset?: string | null;
    moonPhaseDegrees?: number | null;
    moonIlluminationPct?: number | null;
    moonPhaseLabel?: string | null;
  }>;

  hours: AstroHourRow[];
  tonightHours: AstroHourRow[];
};

type HookState = {
  data: LocationAstroForecast | null;
  loading: boolean;
  refreshing: boolean;
  error: unknown;
};

type WorkerAstroPayload = {
  ok: boolean;
  lat: number;
  lon: number;
  placeName?: string;
  timezone: string;
  fetchedAt: string;
  sun: {
    todaySunrise?: string | null;
    todaySunset?: string | null;
    tomorrowSunrise?: string | null;
    tomorrowSunset?: string | null;
  };
  twilight: {
    todayCivilDusk?: string | null;
    todayNauticalDusk?: string | null;
    todayAstronomicalDusk?: string | null;
    tomorrowCivilDawn?: string | null;
    tomorrowNauticalDawn?: string | null;
    tomorrowAstronomicalDawn?: string | null;
  };
  moonDays: Array<{
    date: string;
    moonrise?: string | null;
    moonset?: string | null;
    moonPhaseDegrees?: number | null;
    moonIlluminationPct?: number | null;
    moonPhaseLabel?: string | null;
  }>;
  sunDays?: Array<{
    date: string;
    sunrise?: string | null;
    sunset?: string | null;
    civilDawn?: string | null;
    civilDusk?: string | null;
    nauticalDawn?: string | null;
    nauticalDusk?: string | null;
    astronomicalDawn?: string | null;
    astronomicalDusk?: string | null;
  }>;
  hourly: {
    time: string[];
    temperatureC?: Array<number | null>;
    dewPointC?: Array<number | null>;
    apparentTemperatureC?: Array<number | null>;
    humidityPct?: Array<number | null>;
    cloudTotal?: Array<number | null>;
    cloudLow?: Array<number | null>;
    cloudMid?: Array<number | null>;
    cloudHigh?: Array<number | null>;
    visibilityM?: Array<number | null>;
    windMps?: Array<number | null>;
    gustMps?: Array<number | null>;
    windDirectionDeg?: Array<number | null>;
    precipitationMm?: Array<number | null>;
    weatherCode?: Array<number | null>;
    [key: string]: unknown;
  };
  current?: {
    time?: string | null;
    cloudTotal?: number | null;
    precipitationMm?: number | null;
    weatherCode?: number | null;
  };
  site?: {
    elevationM?: number | null;
    elevationSource?: string | null;
    bortleClass?: number | null;
    bortleLabel?: string | null;
    skyBrightness?: number | null;
  };
  aerosols?: {
    index?: number | null;
    label?: string | null;
    source?: string | null;
    basis?: string | null;
    observedAt?: string | null;
    airQualityIndex?: number | null;
    airQualityLabel?: string | null;
  };
  diagnostics?: {
    moonSource?: string | null;
    siteSource?: string | null;
    aerosolSource?: string | null;
  };
};

function readHourlyNumber(
  hourly: WorkerAstroPayload['hourly'],
  idx: number,
  keys: string[],
): number | null {
  for (const key of keys) {
    const values = hourly[key];
    if (!Array.isArray(values)) continue;
    const value = values[idx];
    if (isFiniteNumber(value)) return value;
  }
  return null;
}

async function fetchLocationAstroForecast(args: {
  lat: number;
  lon: number;
  placeName?: string;
  signal?: AbortSignal;
}): Promise<LocationAstroForecast> {
  const { lat, lon, placeName } = args;

  const url =
    `${API_BASE}/api/astro/location` +
    `?lat=${encodeURIComponent(String(lat))}` +
    `&lon=${encodeURIComponent(String(lon))}` +
    `&placeName=${encodeURIComponent(placeName ?? '')}`;

  let res: Response;
  try {
    res = await fetchWithTimeout(url, 15000, { signal: args.signal });
  } catch (error) {
    throw new Error(`Astro fetch network failure: ${errorToMessage(error)}`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Astro worker failed: ${res.status}${text ? ` ${text}` : ''}`);
  }

  let payload: WorkerAstroPayload;
  try {
    payload = (await res.json()) as WorkerAstroPayload;
  } catch (error) {
    throw new Error(`Astro JSON parse failure: ${errorToMessage(error)}`);
  }

  if (!payload?.ok) {
    throw new Error('Astro worker returned invalid payload');
  }
  if (!astroForecastIsCurrent(payload.fetchedAt)) throw new Error('Astro forecast stale or unavailable');

  const now = new Date();
  const nightWindow = getTonightWindow({
    now,
    sunset: payload.sun?.todaySunset,
    sunrise: payload.sun?.todaySunrise,
    nextSunrise: payload.sun?.tomorrowSunrise,
  });

  const nightStartIso = payload.sun?.todaySunset ?? undefined;
  const nightEndIso =
    payload.sun?.tomorrowSunrise ?? payload.sun?.todaySunrise ?? undefined;

  const relevantMoonDay = pickRelevantMoonDay({
    moonDays: payload.moonDays,
    nightStartIso,
    nightEndIso,
  });
  const nightMoonrise =
    pickMoonEventInWindow({
      moonDays: payload.moonDays,
      field: 'moonrise',
      startIso: nightStartIso,
      endIso: nightEndIso,
    }) ?? relevantMoonDay?.moonrise ?? undefined;
  const nightMoonset =
    pickMoonEventInWindow({
      moonDays: payload.moonDays,
      field: 'moonset',
      startIso: nightStartIso,
      endIso: nightEndIso,
    }) ?? relevantMoonDay?.moonset ?? undefined;

  const moonByDate = new Map(
    (payload.moonDays ?? []).map((m) => [m.date, m] as const)
  );
  const sunDays = (payload.sunDays ?? []).map(normalizeSunDay);
  const sunByDate = new Map(sunDays.map((s) => [s.date, s] as const));

  const hourTimes = Array.isArray(payload.hourly?.time) ? payload.hourly.time : [];
  if (!hourTimes.length) {
    throw new Error('Astro worker payload missing hourly.time');
  }

  const rows: AstroHourRow[] = hourTimes.map((time, idx) => {
    const dayKey = typeof time === 'string' ? time.slice(0, 10) : '';
    const moonForDay =
      moonByDate.get(dayKey) ?? relevantMoonDay ?? payload.moonDays?.[0];
    const sunForDay =
      sunByDate.get(dayKey) ??
      payload.sunDays?.[0] ?? {
        sunrise: undefined,
        sunset: undefined,
        civilDawn: undefined,
        civilDusk: undefined,
        nauticalDawn: undefined,
        nauticalDusk: undefined,
        astronomicalDawn: undefined,
        astronomicalDusk: undefined,
      };
    const sunIndex = sunDays.findIndex((s) => s.date === dayKey);
    const prevSunForDay =
      (sunIndex > 0 ? sunDays[sunIndex - 1] : undefined) ?? sunForDay;
    const nextSunForDay =
      (sunIndex >= 0 && sunIndex + 1 < sunDays.length ? sunDays[sunIndex + 1] : undefined) ?? sunForDay;

    const moonrise = moonForDay?.moonrise ?? undefined;
    const moonset = moonForDay?.moonset ?? undefined;
    const moonIlluminationPct = moonForDay?.moonIlluminationPct ?? null;

    const hourDate = parseLocalDate(time);
    const isNight =
      !!(
        time &&
        (
          isBetween(time, prevSunForDay?.sunset, sunForDay?.sunrise) ||
          isBetween(time, sunForDay?.sunset, nextSunForDay?.sunrise) ||
          (
            nightWindow.start != null &&
            nightWindow.end != null &&
            hourDate != null &&
            hourDate >= nightWindow.start &&
            hourDate <= nightWindow.end
          )
        )
      );

    const isCivilTwilight =
      isBetween(time, sunForDay?.sunset, sunForDay?.civilDusk) ||
      isBetween(time, sunForDay?.civilDawn, sunForDay?.sunrise);

    const isNauticalTwilight =
      isBetween(time, sunForDay?.civilDusk, sunForDay?.nauticalDusk) ||
      isBetween(time, sunForDay?.nauticalDawn, sunForDay?.civilDawn);

    const isAstronomicalTwilight =
      isBetween(time, sunForDay?.nauticalDusk, sunForDay?.astronomicalDusk) ||
      isBetween(time, sunForDay?.astronomicalDawn, sunForDay?.nauticalDawn);

    const isTrueDark =
      isNight &&
      !isCivilTwilight &&
      !isNauticalTwilight &&
      !isAstronomicalTwilight &&
      (
        isBetween(time, prevSunForDay?.astronomicalDusk, sunForDay?.astronomicalDawn) ||
        isBetween(time, sunForDay?.astronomicalDusk, nextSunForDay?.astronomicalDawn)
      );

    const darknessScore = darknessScoreForHour({
      isTrueDark,
      isAstronomicalTwilight,
      isNauticalTwilight,
      isCivilTwilight,
      isNight,
    });

    const cloudLow = readHourlyNumber(payload.hourly, idx, ['cloudLow', 'cloud_cover_low', 'cloudCoverLow']);
    const cloudMid = readHourlyNumber(payload.hourly, idx, ['cloudMid', 'cloud_cover_mid', 'cloudCoverMid']);
    const cloudHigh = readHourlyNumber(payload.hourly, idx, ['cloudHigh', 'cloud_cover_high', 'cloudCoverHigh']);
    const cloudTotal = readHourlyNumber(payload.hourly, idx, ['cloudTotal', 'cloud_cover', 'cloudCover', 'cloudCoverTotal']);
    const visibilityM = readHourlyNumber(payload.hourly, idx, ['visibilityM', 'visibility', 'visibility_m']);
    const windMps = readHourlyNumber(payload.hourly, idx, ['windMps', 'wind_speed_10m', 'windSpeedMps']);
    const gustMps = readHourlyNumber(payload.hourly, idx, ['gustMps', 'wind_gusts_10m', 'windGustMps']);
    const windDirectionDeg = readHourlyNumber(payload.hourly, idx, ['windDirectionDeg', 'wind_direction_10m']);
    const dewPointC = readHourlyNumber(payload.hourly, idx, ['dewPointC', 'dew_point_2m']);
    const apparentTemperatureC = readHourlyNumber(payload.hourly, idx, ['apparentTemperatureC', 'apparent_temperature']);
    const humidityPct = readHourlyNumber(payload.hourly, idx, ['humidityPct', 'relative_humidity_2m', 'humidity']);
    const precipitationMm = readHourlyNumber(payload.hourly, idx, ['precipitationMm', 'precipitation']);
    const weatherCode = readHourlyNumber(payload.hourly, idx, ['weatherCode', 'weather_code']);

    const input: AstroInputs = {
      lat: payload.lat,
      lon: payload.lon,
      cloudLow,
      cloudMid,
      cloudHigh,
      cloudTotal,
      visibilityM,
      windMps,
      gustMps,
      humidityPct,
      precipitationMm,
      weatherCode,
      elevationM: payload.site?.elevationM ?? null,
      aerosolIndex: payload.aerosols?.index ?? null,
      bortleClass: payload.site?.bortleClass ?? null,
    };

    const moonIsUp = moonIsUpAt(time, moonrise, moonset);

    const scoreResult = computeSkyScorePoint({
      input,
      darknessScore,
      moonIsUp: moonrise || moonset ? moonIsUp : undefined,
      moonIlluminationPct,
    });
    const finalScore = scoreResult.score;

    const label = skyScoreLabel(finalScore);
    const summary = skyScoreSummary({
      score: finalScore,
      cloudTotal: input.cloudTotal,
      cloudHigh: input.cloudHigh,
      visibilityM: input.visibilityM,
      gustMps: input.gustMps,
      humidityPct: input.humidityPct,
      elevationM: input.elevationM,
      moonIsUp,
      moonIlluminationPct,
      aerosolIndex: input.aerosolIndex,
      precipitationMm: input.precipitationMm ?? null,
      weatherCode: input.weatherCode ?? null,
      bortleClass: input.bortleClass,
      dataQuality: scoreResult.quality,
    });

    return {
      time,
      timeLabel: toShortHourLabel(time, payload.timezone),
      score: finalScore,
      label,
      summary,
      isNight,
      isCivilTwilight,
      isNauticalTwilight,
      isAstronomicalTwilight,
      isTrueDark,

      cloudTotal: input.cloudTotal,
      cloudLow: input.cloudLow,
      cloudMid: input.cloudMid,
      cloudHigh: input.cloudHigh,
      visibilityM: input.visibilityM,
      windMps: input.windMps,
      gustMps: input.gustMps,
      precipitationMm: input.precipitationMm ?? null,
      weatherCode: input.weatherCode ?? null,
      temperatureC: isFiniteNumber(payload.hourly.temperatureC?.[idx])
        ? payload.hourly.temperatureC![idx]!
        : null,
      dewPointC,
      apparentTemperatureC,
      humidityPct,
      windDirectionDeg,

      moonIsUp,
      moonIlluminationPct,
    };
  });

  const currentCloudTotal = isFiniteNumber(payload.current?.cloudTotal)
    ? payload.current.cloudTotal
    : null;
  const currentPrecipitationMm = isFiniteNumber(payload.current?.precipitationMm)
    ? payload.current.precipitationMm
    : null;
  const currentWeatherCode = isFiniteNumber(payload.current?.weatherCode)
    ? payload.current.weatherCode
    : null;
  const currentHasPrecipitation =
    (currentPrecipitationMm ?? 0) > 0.05 || (currentWeatherCode != null && currentWeatherCode >= 51);
  const currentCloudBlocksObserving = (currentCloudTotal ?? 0) >= 85;

  if ((currentHasPrecipitation || currentCloudBlocksObserving) && rows.length) {
    const currentMs = parseLocalDate(payload.current?.time)?.getTime() ?? Date.now();
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    rows.forEach((row, index) => {
      const distance = Math.abs((parseLocalDate(row.time)?.getTime() ?? Number.POSITIVE_INFINITY) - currentMs);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });

    if (closestDistance <= 90 * 60 * 1000) {
      const row = rows[closestIndex];
      rows[closestIndex] = {
        ...row,
        score: row.score == null ? null : 0,
        label: row.score == null ? 'Insufficient data' : 'Poor',
        summary: currentHasPrecipitation
          ? 'Rain or other precipitation limits observing'
          : 'Overcast skies block observing',
        cloudTotal: currentCloudTotal ?? row.cloudTotal,
        precipitationMm: currentPrecipitationMm ?? row.precipitationMm,
        weatherCode: currentWeatherCode ?? row.weatherCode,
      };
    }
  }

  const tonightHours = tonightRows(rows, siteClock(new Date(), payload.timezone || 'UTC'), {
    todaySunrise: sunDays[0]?.sunrise ?? payload.sun?.todaySunrise,
    todaySunset: sunDays[0]?.sunset ?? payload.sun?.todaySunset,
    tomorrowSunrise: sunDays[1]?.sunrise ?? payload.sun?.tomorrowSunrise,
  });
  const best = pickBestWindow(tonightHours);

  const todaySunDay = sunDays[0];
  const tomorrowSunDay = sunDays[1];
  const trueDarkStartTime =
    todaySunDay?.astronomicalDusk ??
    alignSolarEventToDate(
      payload.twilight?.todayAstronomicalDusk,
      todaySunDay?.date ?? payload.sun?.todaySunset?.slice(0, 10) ?? '',
    ) ??
    undefined;
  const trueDarkEndTime =
    tomorrowSunDay?.astronomicalDawn ??
    alignSolarEventToDate(
      payload.twilight?.tomorrowAstronomicalDawn,
      tomorrowSunDay?.date ?? payload.sun?.tomorrowSunrise?.slice(0, 10) ?? '',
    ) ??
    undefined;

  const darkest = pickDarkestWindowPrecise({
    trueDarkStartTime,
    trueDarkEndTime,
    moonrise: nightMoonrise,
    moonset: nightMoonset,
  });

  const peakScore = best.bestHour?.score ?? null;
  const peakLabel = skyScoreLabel(peakScore);

  return {
    placeName: payload.placeName ?? placeName,
    lat: payload.lat,
    lon: payload.lon,
    timezone: payload.timezone,
    generatedAt: payload.fetchedAt,
    currentCloudTotal,
    currentPrecipitationMm,
    currentWeatherCode,

    sunset: payload.sun?.todaySunset ?? undefined,
    sunrise: payload.sun?.tomorrowSunrise ?? payload.sun?.todaySunrise ?? undefined,
    moonrise: nightMoonrise,
    moonset: nightMoonset,

    civilDusk: todaySunDay?.civilDusk ?? undefined,
    nauticalDusk: todaySunDay?.nauticalDusk ?? undefined,
    astronomicalDusk: trueDarkStartTime,
    civilDawn: tomorrowSunDay?.civilDawn ?? undefined,
    nauticalDawn: tomorrowSunDay?.nauticalDawn ?? undefined,
    astronomicalDawn: trueDarkEndTime,

    moonPhase: relevantMoonDay?.moonPhaseDegrees ?? null,
    moonPhaseLabel: fallbackMoonPhaseLabel(
      relevantMoonDay?.moonPhaseDegrees ?? null,
      relevantMoonDay?.moonPhaseLabel ?? null
    ),
    moonIlluminationPct: relevantMoonDay?.moonIlluminationPct ?? null,

    nightStartTime: nightStartIso,
    nightEndTime: nightEndIso,

    trueDarkStartTime,
    trueDarkEndTime,

    bestStartTime: best.bestStartTime,
    bestEndTime: best.bestEndTime,
    bestSummary: best.bestSummary,

    darkestStartTime: darkest.darkestStartTime,
    darkestEndTime: darkest.darkestEndTime,

    peakScore,
    peakLabel,

    site: payload.site
      ? {
          elevationM: payload.site.elevationM ?? null,
          elevationSource: payload.site.elevationSource ?? null,
          bortleClass: payload.site.bortleClass ?? null,
          bortleLabel: payload.site.bortleLabel ?? null,
          skyBrightness: payload.site.skyBrightness ?? null,
        }
      : undefined,

    aerosols: payload.aerosols
      ? {
          index: payload.aerosols.index ?? null,
          label: payload.aerosols.label ?? null,
          source: payload.aerosols.source ?? null,
          basis: payload.aerosols.basis ?? null,
          observedAt: payload.aerosols.observedAt ?? null,
          airQualityIndex: payload.aerosols.airQualityIndex ?? null,
          airQualityLabel: payload.aerosols.airQualityLabel ?? null,
        }
      : undefined,

    diagnostics: payload.diagnostics
      ? {
          moonSource: payload.diagnostics.moonSource ?? null,
          siteSource: payload.diagnostics.siteSource ?? null,
          aerosolSource: payload.diagnostics.aerosolSource ?? null,
        }
      : undefined,

    sunDays: sunDays.length
      ? sunDays.map((day) => ({
          date: day.date,
          sunrise: day.sunrise ?? null,
          sunset: day.sunset ?? null,
          civilDawn: day.civilDawn ?? null,
          civilDusk: day.civilDusk ?? null,
          nauticalDawn: day.nauticalDawn ?? null,
          nauticalDusk: day.nauticalDusk ?? null,
          astronomicalDawn: day.astronomicalDawn ?? null,
          astronomicalDusk: day.astronomicalDusk ?? null,
        }))
      : undefined,
    moonDays: Array.isArray(payload.moonDays)
      ? payload.moonDays.map((day) => ({
          date: day.date,
          moonrise: day.moonrise ?? null,
          moonset: day.moonset ?? null,
          moonPhaseDegrees: day.moonPhaseDegrees ?? null,
          moonIlluminationPct: day.moonIlluminationPct ?? null,
          moonPhaseLabel: day.moonPhaseLabel ?? null,
        }))
      : undefined,

    hours: rows,
    tonightHours,
  };
}

export function useLocationAstroForecast(args: {
  lat?: number | null;
  lon?: number | null;
  placeName?: string;
  enabled?: boolean;
}) {
  const { lat, lon, placeName, enabled = true } = args;
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const [state, setState] = useState<HookState>({
    data: null,
    loading: false,
    refreshing: false,
    error: null,
  });

  const canLoad = enabled && isFiniteNumber(lat) && isFiniteNumber(lon);

  const load = async (mode: 'initial' | 'refresh' = 'initial') => {
    if (!canLoad || lat == null || lon == null) {
      return;
    }

    const requestId = ++requestIdRef.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState((prev) => ({
      ...prev,
      data: mode === 'initial' ? null : prev.data,
      loading: mode === 'initial',
      refreshing: mode === 'refresh',
      error: null,
    }));

    try {
      const data = await fetchLocationAstroForecast({
        lat,
        lon,
        placeName,
        signal: controller.signal,
      });

      if (requestId !== requestIdRef.current) return;

      setState({
        data,
        loading: false,
        refreshing: false,
        error: null,
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;

      setState((prev) => ({
        ...prev,
        loading: false,
        refreshing: false,
        error: errorToMessage(error),
      }));
    }
  };

  useEffect(() => {
    load('initial');
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') load('refresh');
      else { requestIdRef.current++; controllerRef.current?.abort(); }
    });
    const timer = setInterval(() => { if (AppState.currentState === 'active') load('refresh'); }, 15 * 60_000);
    return () => { requestIdRef.current++; controllerRef.current?.abort(); subscription.remove(); clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, placeName, enabled]);

  return useMemo(
    () => ({
      data: canLoad && state.data?.lat === lat && state.data?.lon === lon && astroForecastIsCurrent(state.data.generatedAt) ? state.data : null,
      loading: state.loading,
      refreshing: state.refreshing,
      error: state.error,
      refresh: () => load('refresh'),
    }),
    [state.data, state.loading, state.refreshing, state.error, canLoad, lat, lon]
  );
}

export { toLocalLabel };
