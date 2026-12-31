import { protectedWeatherPowerFetch, type WeatherPowerGatewayEnv } from './weatherPowerGatewayClient';
const WEATHERPOWER_RENDER_BASE_URL = "https://weatherpower.app/wpcc-render";
const WEATHERPOWER_TIMEOUT_MS = 12_000;

export function weatherPowerRainWindow(product: string): string | null {
  return /^MultiSensor_QPE_(01|03|06|12|24|48|72)H_Pass2$/.exec(product)?.[1] ?? null;
}

export function weatherPowerMrmsFramePrefix(product: string): string {
  if (product === "rotation" || product === "RotationTrack30min") return "RotationTrack30min_";
  if (product === "rotation_mid" || product === "RotationTrackML30min") return "RotationTrackML30min_";
  return `${product}_`;
}

export function validWeatherPowerMrmsFrame(frame: string, product: string, now = Date.now()): boolean {
  const prefix = weatherPowerMrmsFramePrefix(product);
  if (!frame.startsWith(prefix)) return false;
  const match = /^(\d{2})\.(\d{2})__(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(frame.slice(prefix.length));
  if (!match || match.index !== 0) return false;
  const iso = `${match[3]}-${match[4]}-${match[5]}T${match[6]}:${match[7]}:${match[8]}Z`;
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString() === iso.replace('Z','.000Z') && time <= now + 60_000 && time >= now - 24 * 3600_000;
}

export type WeatherPowerMrmsEnv = WeatherPowerGatewayEnv;
export type WeatherPowerMrmsFrame = { key: string; validTime: string };
type WeatherPowerHistoryResult =
  | { ok: true; frames: WeatherPowerMrmsFrame[] }
  | { ok: false; status: number; retryAfter?: string; error: "not-configured" | "upstream-error" | "invalid-response" | "timeout" };

export type WeatherPowerMrmsHistoryProbe = {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  topLevelKeys: string[];
  arrayLengths: Record<string, number>;
  firstItemKeys: Record<string, string[]>;
  error: "not-configured" | "upstream-error" | "timeout" | null;
};

export type WeatherPowerMrmsProductsProbe = {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  topLevelKeys: string[];
  productCount: number | null;
  productFields: string[];
  productIdentifiers: string[];
  products: Array<{ code: string; label: string | null; units: string | null; windows: string[] }>;
  error: "not-configured" | "upstream-error" | "timeout" | null;
};

function normalizeTime(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const milliseconds = value < 100_000_000_000 ? value * 1000 : value;
    return new Date(milliseconds).toISOString();
  }
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const ms = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}Z`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function extractFrames(payload: unknown): WeatherPowerMrmsFrame[] {
  const object = payload && typeof payload === "object" ? payload as Record<string, unknown> : null;
  const candidates = Array.isArray(payload) ? payload : ["frames", "history", "data", "mosaics", "items", "results"].flatMap((field) => Array.isArray(object?.[field]) ? object![field] as unknown[] : []);
  const seen = new Set<string>();
  return candidates.flatMap((candidate) => {
    const item = candidate && typeof candidate === "object" ? candidate as Record<string, unknown> : {};
    const key = String(item.key ?? item.frame ?? item.id ?? "").trim();
    const validTime = normalizeTime(item.validTime ?? item.valid ?? item.time ?? item.scanTime ?? item.scan_time ?? item.timestamp ?? item.date);
    // Frame keys are opaque provider identifiers. They only become a URL path
    // segment after encodeURIComponent, so reject controls and separators but
    // do not impose an undocumented character format.
    if (!key || key.length > 512 || /[\u0000-\u001F/]/.test(key) || !validTime || seen.has(key)) return [];
    seen.add(key);
    return [{ key, validTime }];
  }).sort((a, b) => Date.parse(a.validTime) - Date.parse(b.validTime));
}

// MRMS frame keys are immutable. The caller supplies only a provider product
// code that was mapped and validated by the Worker route.
const historyInFlight = new Map<string, Promise<WeatherPowerHistoryResult>>();

// Coalesce concurrent misses inside this isolate only. Edge caches and other
// isolates remain independent; this is not a global upstream request limit.
export function fetchWeatherPowerMrmsHistory(env: WeatherPowerMrmsEnv, product = "composite", fetchImpl: typeof fetch = protectedWeatherPowerFetch(env), minutes = 60, accumulationWindow?: string): Promise<WeatherPowerHistoryResult> {
  if (!env.WEATHERPOWER_API_KEY?.trim()) return Promise.resolve({ ok: false, status: 503, error: "not-configured" });
  const historyMinutes = [60, 120, 180].includes(minutes) ? minutes : 60;
  if (product === "rain" && !["01", "03", "06", "12", "24", "48", "72"].includes(accumulationWindow ?? "")) return Promise.resolve({ ok: false, status: 400, error: "invalid-response" });
  const identity = `${product}:${accumulationWindow ?? ''}:${historyMinutes}`;
  const pending = historyInFlight.get(identity);
  if (pending) return pending;
  const task = requestWeatherPowerMrmsHistory(env, product, fetchImpl, historyMinutes, accumulationWindow)
    .finally(() => historyInFlight.delete(identity));
  historyInFlight.set(identity, task);
  return task;
}

async function requestWeatherPowerMrmsHistory(env: WeatherPowerMrmsEnv, product: string, fetchImpl: typeof fetch, minutes: number, accumulationWindow?: string): Promise<WeatherPowerHistoryResult> {
  const apiKey = String(env.WEATHERPOWER_API_KEY ?? "").trim();
  if (!apiKey) return { ok: false, status: 503, error: "not-configured" };
  const url = new URL(`${WEATHERPOWER_RENDER_BASE_URL}/v1/mrms/history`);
  url.searchParams.set("product", product);
  // Hail defaults to a 24-hour maximum upstream; pin the advertised 30-minute product.
  if (product === "hail" || product === "rotation" || product === "rotation_mid") url.searchParams.set("window", "30");
  if (product === "rain") url.searchParams.set("window", accumulationWindow!);
  const historyMinutes = [60, 120, 180].includes(minutes) ? minutes : 60;
  url.searchParams.set("minutes", String(historyMinutes));
  url.searchParams.set("step", "4");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WEATHERPOWER_TIMEOUT_MS);
  const startedAt = Date.now();
  let upstreamStatus: number | null = null;
  let frameCount = 0;
  try {
    const response = await fetchImpl(url.toString(), { headers: { accept: "application/json", "X-API-Key": apiKey }, signal: controller.signal });
    upstreamStatus = response.status;
    if (!response.ok) return { ok: false, status: response.status, retryAfter: response.headers.get("Retry-After") ?? "30", error: "upstream-error" };
    const ordered = extractFrames(await response.json());
    if (product === "hail" && ordered.some(frame => !frame.key.startsWith("MESH_Max_30min_"))) {
      return { ok: false, status: 502, error: "invalid-response" };
    }
    if (product === "rain" && ordered.some(frame => !frame.key.startsWith(`MultiSensor_QPE_${accumulationWindow}H_Pass2_`))) {
      return { ok: false, status: 502, error: "invalid-response" };
    }
    if ((product === "rotation" || product === "rotation_mid") && ordered.some(frame => !frame.key.startsWith(weatherPowerMrmsFramePrefix(product)))) {
      return { ok: false, status: 502, error: "invalid-response" };
    }
    const newest = ordered.length ? Date.parse(ordered[ordered.length - 1].validTime) : 0;
    const window = ordered.filter((frame) => newest - Date.parse(frame.validTime) <= historyMinutes * 60_000);
    const limit = Math.min(45, historyMinutes / 4);
    // Unexpectedly dense upstream histories must retain the whole requested
    // time span, including both endpoints, rather than only the newest tail.
    const frames = window.length <= limit ? window : Array.from({ length: limit }, (_, i) => window[Math.round(i * (window.length - 1) / (limit - 1))]);
    frameCount = frames.length;
    return frames.length ? { ok: true, frames } : { ok: false, status: 502, error: "invalid-response" };
  } catch (error) {
    return { ok: false, status: 502, error: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "upstream-error" };
  } finally {
    clearTimeout(timeout);
    console.info(JSON.stringify({ event: "weatherpower-mrms-history", product, minutes: historyMinutes, status: upstreamStatus, frames: frameCount, durationMs: Date.now() - startedAt }));
  }
}

// Diagnostic only: expose response structure, never provider payload or credentials.
export async function probeWeatherPowerMrmsHistory(env: WeatherPowerMrmsEnv, fetchImpl: typeof fetch = protectedWeatherPowerFetch(env)): Promise<WeatherPowerMrmsHistoryProbe> {
  const apiKey = String(env.WEATHERPOWER_API_KEY ?? "").trim();
  if (!apiKey) return { ok: false, status: null, latencyMs: 0, topLevelKeys: [], arrayLengths: {}, firstItemKeys: {}, error: "not-configured" };
  const url = new URL(`${WEATHERPOWER_RENDER_BASE_URL}/v1/mrms/history?product=reflectivity&minutes=60&step=4`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WEATHERPOWER_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(url.toString(), { headers: { accept: "application/json", "X-API-Key": apiKey }, signal: controller.signal });
    const payload = await response.clone().json().catch(() => null) as Record<string, unknown> | unknown[] | null;
    const object = payload && !Array.isArray(payload) && typeof payload === "object" ? payload as Record<string, unknown> : null;
    const fields: Array<[string, unknown[]]> = object
      ? Object.entries(object).flatMap(([key, value]) => Array.isArray(value) ? [[key, value]] : [])
      : [];
    return {
      ok: response.ok,
      status: response.status,
      latencyMs: Date.now() - startedAt,
      topLevelKeys: object ? Object.keys(object).sort().slice(0, 40) : Array.isArray(payload) ? ["<array>"] : [],
      arrayLengths: Object.fromEntries(fields.map(([key, value]) => [key, value.length])),
      firstItemKeys: Object.fromEntries(fields.map(([key, value]) => [key, value.length && value[0] && typeof value[0] === "object" ? Object.keys(value[0] as Record<string, unknown>).sort().slice(0, 40) : []])),
      error: response.ok ? null : "upstream-error",
    };
  } catch (error) {
    return { ok: false, status: null, latencyMs: Date.now() - startedAt, topLevelKeys: [], arrayLengths: {}, firstItemKeys: {}, error: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "upstream-error" };
  } finally { clearTimeout(timeout); }
}

// Catalog discovery is diagnostic-only. It validates provider identifiers
// before a new radar product can be exposed in OMNIwx.
export async function probeWeatherPowerMrmsProducts(env: WeatherPowerMrmsEnv, fetchImpl: typeof fetch = protectedWeatherPowerFetch(env)): Promise<WeatherPowerMrmsProductsProbe> {
  const apiKey = String(env.WEATHERPOWER_API_KEY ?? "").trim();
  if (!apiKey) return { ok: false, status: null, latencyMs: 0, topLevelKeys: [], productCount: null, productFields: [], productIdentifiers: [], products: [], error: "not-configured" };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WEATHERPOWER_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(`${WEATHERPOWER_RENDER_BASE_URL}/v1/mrms/products`, {
      headers: { accept: "application/json", "X-API-Key": apiKey },
      signal: controller.signal,
    });
    const payload = await response.clone().json().catch(() => null) as Record<string, unknown> | unknown[] | null;
    const object = payload && !Array.isArray(payload) && typeof payload === "object" ? payload as Record<string, unknown> : null;
    const products = Array.isArray(payload)
      ? payload
      : ["products", "data", "items", "results"].flatMap((field) => Array.isArray(object?.[field]) ? object![field] as unknown[] : []);
    const productFields = products.length && products[0] && typeof products[0] === "object"
      ? Object.keys(products[0] as Record<string, unknown>).sort().slice(0, 40)
      : [];
    const productIdentifiers = products.flatMap((product) => {
      const item = product && typeof product === "object" ? product as Record<string, unknown> : null;
      const identifier = item && [item.code, item.id, item.product, item.key, item.name].find((value) => typeof value === "string" && value.trim());
      return typeof identifier === "string" ? [identifier.trim().slice(0, 120)] : [];
    }).slice(0, 80);
    const summaries = products.flatMap((product) => {
      const item = product && typeof product === "object" ? product as Record<string, unknown> : null;
      const code = String(item?.code ?? "").trim();
      if (!code) return [];
      const windows = Array.isArray(item?.windows)
        ? item.windows.flatMap((window) => typeof window === "string" || typeof window === "number" ? [String(window).slice(0, 40)] : []).slice(0, 16)
        : [];
      return [{
        code: code.slice(0, 120),
        label: typeof item?.label === "string" ? item.label.slice(0, 160) : null,
        units: typeof item?.units === "string" ? item.units.slice(0, 80) : null,
        windows,
      }];
    }).slice(0, 80);
    return {
      ok: response.ok,
      status: response.status,
      latencyMs: Date.now() - startedAt,
      topLevelKeys: object ? Object.keys(object).sort().slice(0, 40) : Array.isArray(payload) ? ["<array>"] : [],
      productCount: products.length || null,
      productFields,
      productIdentifiers,
      products: summaries,
      error: response.ok ? null : "upstream-error",
    };
  } catch (error) {
    return { ok: false, status: null, latencyMs: Date.now() - startedAt, topLevelKeys: [], productCount: null, productFields: [], productIdentifiers: [], products: [], error: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "upstream-error" };
  } finally { clearTimeout(timeout); }
}

export async function fetchWeatherPowerMrmsTile(env: WeatherPowerMrmsEnv, args: { key: string; z: string; x: string; y: string }, fetchImpl: typeof fetch = protectedWeatherPowerFetch(env)): Promise<Response> {
  const apiKey = String(env.WEATHERPOWER_API_KEY ?? "").trim();
  if (!apiKey) return new Response(null, { status: 503 });
  const url = new URL(`${WEATHERPOWER_RENDER_BASE_URL}/v1/mrms/tile/${encodeURIComponent(args.key)}/${args.z}/${args.x}/${args.y}.png`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WEATHERPOWER_TIMEOUT_MS);
  try { return await fetchImpl(url.toString(), { headers: { accept: "image/png", "X-API-Key": apiKey }, signal: controller.signal }); }
  finally { clearTimeout(timeout); }
}
