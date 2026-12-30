import { getRainfallProduct } from '../rainfallProducts';
import { API_BASE } from '../../../net/apiBase';

export type MrmsRadarFrame = {
  iso: string;
  template: string;
  maxZ: number;
  label: string;
  tileDelivery: string | null;
  source: 'weatherpower' | 'owned' | 'unknown';
  attribution: string | null;
};

const DEFAULT_MRMS_STALE_AFTER_MS = 90 * 60_000;

type MrmsTimelineResponse = {
  ok?: boolean;
  product?: string;
  validTime?: string | null;
  time?: string | null;
  frame?: string;
  minZoom?: number;
  maxZoom?: number;
  source?: string | null;
  attribution?: string | null;
    tileCount?: number;
    totalBytes?: number;
    maxFrameAgeMinutes?: number;
    tileDelivery?: string | null;
    frames?: Array<{
      frame?: string;
      validTime?: string | null;
      time?: string | null;
      maxZoom?: number;
      tileTemplate?: string | null;
      tileDelivery?: string | null;
    }>;
};

const historyCache = new Map<string, { frames: MrmsRadarFrame[]; expiresAt: number }>();
const pendingHistory = new Map<string, Promise<MrmsRadarFrame[]>>();
type HistoryArgs = { product?: string; minutes?: number; ttlMs?: number; staleAfterMs?: number };

export async function fetchMrmsFrames(args?: HistoryArgs): Promise<MrmsRadarFrame[]> {
  const product = (args?.product || 'MergedReflectivityQCComposite').trim();
  const minutes = getRainfallProduct(product) ? 180 : [60, 120, 180].includes(args?.minutes ?? 60) ? (args?.minutes ?? 60) : 60;
  const ttlMs = Math.max(10_000, args?.ttlMs ?? 60_000);
  const staleAfterMs = Math.max(5 * 60_000, args?.staleAfterMs ?? (getRainfallProduct(product) ? 180 * 60_000 : DEFAULT_MRMS_STALE_AFTER_MS));
  const key = [product, minutes, ttlMs, staleAfterMs].join(':');
  const cached = historyCache.get(key);
  if (cached && Date.now() < cached.expiresAt && Date.now() - Date.parse(cached.frames[cached.frames.length - 1].iso) <= staleAfterMs) return cached.frames;
  const existing = pendingHistory.get(key);
  if (existing) return existing;
  const request = loadMrmsFrames({ product, minutes, staleAfterMs }).then(frames => {
    historyCache.delete(key);
    historyCache.set(key, { frames, expiresAt: Date.now() + ttlMs });
    while (historyCache.size > 12) historyCache.delete(historyCache.keys().next().value!);
    return frames;
  }).finally(() => pendingHistory.delete(key));
  pendingHistory.set(key, request);
  return request;
}

function buildMrmsTileTemplate(product: string, frame?: string | null) {
  const params = new URLSearchParams();
  params.set('product', product);
  if (frame) params.set('frame', frame);

  // URL.toString() percent-encodes the MapLibre placeholders, which prevents
  // native tile substitution. Keep the path literal and only encode the query.
  return `${API_BASE.replace(/\/+$/, '')}/v1/radar/mrms/tiles/{z}/{x}/{y}.png?${params.toString()}`;
}

function safeMaxZoom(value: unknown) {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 4;
  return Math.max(3, Math.min(14, n));
}

function sourceFromTimeline(value: unknown): MrmsRadarFrame['source'] {
  if (value === 'weatherpower') return 'weatherpower';
  if (value === 'owned') return 'owned';
  return 'unknown';
}

function normalizeMrmsUtcIso(value: unknown) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;

  // MRMS GRIB timestamps are UTC. Some decoded values arrive without a zone
  // suffix, and JavaScript would otherwise interpret them as device-local time.
  const utcRaw = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}Z`;
  const ms = Date.parse(utcRaw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

async function loadMrmsFrames(args?: HistoryArgs): Promise<MrmsRadarFrame[]> {
  const product = (args?.product || 'MergedReflectivityQCComposite').trim();
  const minutes = [60, 120, 180].includes(args?.minutes ?? 60) ? (args?.minutes ?? 60) : 60;

  const staleAfterMs = Math.max(5 * 60_000, args?.staleAfterMs ?? DEFAULT_MRMS_STALE_AFTER_MS);
  const now = Date.now();


  const u = new URL(`${API_BASE}/v1/radar/mrms/timeline`);
  u.searchParams.set('product', product);
  u.searchParams.set('minutes', String(minutes));

  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 20_000);
  let res: Response;
  let text: string;
  try {
    res = await fetch(u.toString(), { signal: abort.signal });
    text = await res.text();
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    throw new Error(`MRMS timeline failed: ${res.status}${text ? ` ${text.slice(0, 180)}` : ''}`);
  }

  const json = JSON.parse(text) as MrmsTimelineResponse;
  if (!json.ok) {
    throw new Error('MRMS timeline missing a valid frame');
  }

  const sourceFrames = Array.isArray(json.frames) && json.frames.length
    ? json.frames
    : [{ frame: json.frame, validTime: json.validTime, time: json.time, maxZoom: json.maxZoom }];
  const mappedFrames = sourceFrames
    .map((frame) => {
      const iso = normalizeMrmsUtcIso(frame.validTime || frame.time);
      if (!iso) return null;
      return {
        iso,
        // The Worker owns the provider request and emits a frame-specific URL.
        template: buildMrmsTileTemplate(product, frame.frame),
        maxZ: safeMaxZoom(frame.maxZoom ?? json.maxZoom),
        label: `MRMS ${frame.frame || iso}`,
        tileDelivery: frame.tileDelivery ?? json.tileDelivery ?? null,
        source: sourceFromTimeline(json.source),
        attribution: typeof json.attribution === 'string' ? json.attribution : null,
      };
    })
    .filter((frame): frame is MrmsRadarFrame => !!frame)
    .sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
  const newestMs = mappedFrames.reduce((best, frame) => {
    const ms = new Date(frame.iso).getTime();
    return Number.isFinite(ms) ? Math.max(best, ms) : best;
  }, Number.NEGATIVE_INFINITY);
  if (!Number.isFinite(newestMs) || now - newestMs > staleAfterMs) {
    const ageMinutes = Number.isFinite(newestMs) ? Math.round((now - newestMs) / 60_000) : null;
    throw new Error(`MRMS timeline is stale${ageMinutes == null ? '' : ` (${ageMinutes} minutes old)`}`);
  }
  const maxAgeMs = Math.max(5, Math.min(360, json.maxFrameAgeMinutes ?? 360)) * 60_000;
  const frames = Number.isFinite(newestMs)
    ? mappedFrames.filter((frame) => {
      const ms = new Date(frame.iso).getTime();
      return Number.isFinite(ms) && newestMs - ms <= maxAgeMs;
    })
    : mappedFrames;
  const highestMaxZ = frames.reduce((best, frame) => Math.max(best, frame.maxZ), 0);
  const bestQualityFrames = highestMaxZ > 0
    ? frames.filter((frame) => frame.maxZ >= highestMaxZ)
    : frames;
  if (!bestQualityFrames.length) {
    throw new Error('MRMS timeline missing a valid frame');
  }

  return bestQualityFrames.slice(-45);
}
