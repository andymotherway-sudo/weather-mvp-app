import { protectedWeatherPowerFetch, type WeatherPowerGatewayEnv } from './weatherPowerGatewayClient';
const WEATHERPOWER_SOUNDING_URL = "https://weatherpower.app/wpcc-api/v1/sounding";
const WEATHERPOWER_TIMEOUT_MS = 12_000;

export type WeatherPowerEnv = WeatherPowerGatewayEnv;

export type WeatherPowerSoundingProbe = {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  contentType: string | null;
  responseShape: {
    kind: "array" | "object" | "other" | "unavailable";
    topLevelKeys: string[];
  };
  error: "not-configured" | "authentication" | "payment-required" | "rate-limited" | "upstream-error" | "timeout" | null;
};

export type WeatherPowerSoundingRequest = {
  lat: number;
  lon: number;
  model?: "hrrr" | "gfs";
};

function safeCoordinate(value: number, min: number, max: number, name: string) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`invalid ${name}`);
  }
  return value;
}

function classifyError(status: number | null): WeatherPowerSoundingProbe["error"] {
  if (status === 401 || status === 403) return "authentication";
  if (status === 402) return "payment-required";
  if (status === 429) return "rate-limited";
  return "upstream-error";
}

function responseShape(value: unknown): WeatherPowerSoundingProbe["responseShape"] {
  if (Array.isArray(value)) return { kind: "array", topLevelKeys: [] };
  if (value && typeof value === "object") {
    return { kind: "object", topLevelKeys: Object.keys(value as Record<string, unknown>).sort().slice(0, 40) };
  }
  return { kind: "other", topLevelKeys: [] };
}

// This is intentionally a diagnostic contract. It exposes no source payload or key.
export async function probeWeatherPowerSounding(
  env: WeatherPowerEnv,
  request: WeatherPowerSoundingRequest,
  fetchImpl: typeof fetch = protectedWeatherPowerFetch(env),
): Promise<WeatherPowerSoundingProbe> {
  const apiKey = String(env.WEATHERPOWER_API_KEY ?? "").trim();
  if (!apiKey) {
    return {
      ok: false,
      status: null,
      latencyMs: 0,
      contentType: null,
      responseShape: { kind: "unavailable", topLevelKeys: [] },
      error: "not-configured",
    };
  }

  const lat = safeCoordinate(request.lat, -90, 90, "latitude");
  const lon = safeCoordinate(request.lon, -180, 180, "longitude");
  const model = request.model === "gfs" ? "gfs" : "hrrr";
  const url = new URL(WEATHERPOWER_SOUNDING_URL);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("model", model);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WEATHERPOWER_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(url.toString(), {
      headers: {
        accept: "application/json",
        "X-API-Key": apiKey,
      },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const contentType = response.headers.get("content-type");
    let parsed: unknown = null;
    try {
      parsed = await response.clone().json();
    } catch {
      // A malformed response must not cause the diagnostic to disclose its body.
    }

    return {
      ok: response.ok,
      status: response.status,
      latencyMs,
      contentType,
      responseShape: response.ok ? responseShape(parsed) : { kind: "unavailable", topLevelKeys: [] },
      error: response.ok ? null : classifyError(response.status),
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      latencyMs: Date.now() - startedAt,
      contentType: null,
      responseShape: { kind: "unavailable", topLevelKeys: [] },
      error: error instanceof DOMException && error.name === "AbortError" ? "timeout" : "upstream-error",
    };
  } finally {
    clearTimeout(timeout);
  }
}
