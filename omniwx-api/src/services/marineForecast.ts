import type { OmniwxEnv } from "../types/env";

export const OPEN_METEO_MARINE_HOURLY_FIELDS = [
  "wave_height", "wave_period", "wave_direction",
  "wind_wave_height", "wind_wave_period", "wind_wave_direction",
  "swell_wave_height", "swell_wave_period", "swell_wave_direction",
  "secondary_swell_wave_height", "secondary_swell_wave_period", "secondary_swell_wave_direction",
  "wind_speed_10m", "wind_gusts_10m", "wind_direction_10m",
  "ocean_current_velocity", "ocean_current_direction", "sea_surface_temperature",
] as const;

const OPEN_METEO_CUSTOMER_MARINE_URL = "https://customer-api.open-meteo.com/v1/marine";
const OPEN_METEO_MARINE_TIMEOUT_MS = 8500;

export type MarineForecastProvider = "open-meteo";

export function configuredMarineForecastProvider(env: OmniwxEnv): MarineForecastProvider | null {
  return env.MARINE_FORECAST_PROVIDER === "open-meteo" && env.OPEN_METEO_MARINE_API_KEY ? "open-meteo" : null;
}

/** Builds the paid-provider request entirely inside the Worker. Never expose this URL to clients. */
export function buildOpenMeteoMarineForecastUrl(
  point: { lat: number; lon: number },
  apiKey: string,
  baseUrl = OPEN_METEO_CUSTOMER_MARINE_URL,
) {
  const url = new URL(baseUrl);
  url.searchParams.set("latitude", String(point.lat));
  url.searchParams.set("longitude", String(point.lon));
  url.searchParams.set("hourly", OPEN_METEO_MARINE_HOURLY_FIELDS.join(","));
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("wind_speed_unit", "ms");
  url.searchParams.set("apikey", apiKey);
  return url;
}

export async function fetchOpenMeteoMarineForecast(
  env: OmniwxEnv,
  point: { lat: number; lon: number },
  fetchImpl: typeof fetch = fetch,
) {
  const key = env.OPEN_METEO_MARINE_API_KEY;
  if (!key) throw new Error("Open-Meteo Marine API key is not configured");

  const upstream = buildOpenMeteoMarineForecastUrl(point, key, env.OPEN_METEO_MARINE_BASE_URL);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPEN_METEO_MARINE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(upstream, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "User-Agent": "omniwx-worker/1.0 (marine forecast)",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) return response;

  const payload = await response.json();
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
