import { finiteNumber, skyMissingInputs, nwsWindMps } from '../../shared/scientificValues';
import { protectLegacySkyGrid } from './services/astroCompatibility';
export { WeatherPowerGateway } from './services/weatherPowerGateway';
import { handleWeatherPowerLevel3 } from './services/weatherPowerLevel3';
// omniwx-api/src/index.ts
// Cloudflare Worker entrypoint for cached and normalized OMNIwx data sources.

import { lookupBortle } from "./bortleLookup";
import { BOM_MARINE_ZONES } from "./bomMarineZones.generated";
import { LAND_POINTS, LAND_POINTS_VERSION } from "./landPoints.generated";
import { estimateOwnedRadarLocalSiteTilesPerFrame, getOwnedRadarLocalSiteBBox } from "./radarSites";
import { UK_SHIPPING_FORECAST_ZONES } from "./ukShippingForecastZones.generated";
import { pruneRadarManifests, readLatestRadarManifest, upsertRadarManifest } from "./services/radarManifest";
import { readRadarPipelineRun, recordRadarPipelineRun } from "./services/radarPipelineStatus";
import { readRecentRadarSiteActivity, recordRadarSiteActivity } from "./services/radarSiteActivity";
import { probeWeatherPowerSounding } from "./services/weatherPower";
import { validWeatherPowerMrmsFrame, weatherPowerRainWindow, fetchWeatherPowerMrmsHistory, fetchWeatherPowerMrmsTile, probeWeatherPowerMrmsHistory, probeWeatherPowerMrmsProducts } from "./services/weatherPowerMrms";
import { configuredMarineForecastProvider, fetchOpenMeteoMarineForecast } from "./services/marineForecast";
import { openMeteoAwareFetch as fetch, withOpenMeteoContext, fetchOpenMeteo, validateOpenMeteoRequest, openMeteoCacheKey, fetchOpenMeteoCollection, fetchOpenMeteoPointBatch } from './services/openMeteoProvider';
import { withErrorBoundary } from "./middleware/errorHandler";
import { checkRateLimit, requestRateLimitSubject } from "./middleware/rateLimit";
import { createRequestContext } from "./middleware/requestId";
import { handleHealthRoute } from "./routes/health";
import { handleUserRoute } from "./routes/user";
import { publicCorsHeaders } from "./security/cors";
import { Buffer } from "node:buffer";
import { JpxImage } from "jpeg2000";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { RequestContext } from "./types/api";
import type { OmniwxEnv } from "./types/env";

const LAND_EXTREMES_POINTS_VERSION = `${LAND_POINTS_VERSION}-global-scan-curated-v2-2026-06-09` as const;
const OWNED_LOCAL_RADAR_PUBLISH_PIPELINE_KEY = "owned-local-publish" as const;

export interface Env extends OmniwxEnv {}

const CLOUDFLARE_ACCESS_JWKS = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
let goesRendererIdToken: { token: string; expiresAt: number } | null = null;
const GOES_GEOCOLOR_RENDER_VERSION = "5";
const GEOCOLOR_RENDER_RETRY_AFTER_SECONDS = 60;

function cloudflareAccessJwks(teamDomain: string) {
  const existing = CLOUDFLARE_ACCESS_JWKS.get(teamDomain);
  if (existing) return existing;
  const jwks = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
  CLOUDFLARE_ACCESS_JWKS.set(teamDomain, jwks);
  return jwks;
}

type Unit = "F" | "C";
type Units = "imperial" | "metric";
type LandExtremeKind = "hot" | "cold" | "wind" | "rain";
type SkyGridMode = "hero" | "regional";
type SkyGridDensity = "auto" | "low" | "medium" | "high";

type LandPoint = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  badge?: "US" | "Global";
  group?: "airport" | "notable" | "capital" | "city" | "scan";
};

const EXTRA_LAND_EXTREME_POINTS: LandPoint[] = [
  { id: "us-extreme-death-valley", name: "Death Valley, CA", lat: 36.4623, lon: -116.8666, badge: "US", group: "notable" },
  { id: "us-extreme-lake-havasu-city", name: "Lake Havasu City, AZ", lat: 34.4839, lon: -114.3225, badge: "US", group: "notable" },
  { id: "us-extreme-yuma", name: "Yuma, AZ", lat: 32.6927, lon: -114.6277, badge: "US", group: "notable" },
  { id: "us-extreme-palm-springs", name: "Palm Springs, CA", lat: 33.8303, lon: -116.5453, badge: "US", group: "notable" },
  { id: "us-extreme-imperial", name: "Imperial, CA", lat: 32.8476, lon: -115.5694, badge: "US", group: "notable" },
  { id: "us-extreme-las-vegas", name: "Las Vegas, NV", lat: 36.1716, lon: -115.1391, badge: "US", group: "notable" },
  { id: "us-extreme-laredo", name: "Laredo, TX", lat: 27.5036, lon: -99.5076, badge: "US", group: "notable" },
  { id: "us-extreme-del-rio", name: "Del Rio, TX", lat: 29.3709, lon: -100.8959, badge: "US", group: "notable" },
  { id: "us-extreme-key-west", name: "Key West, FL", lat: 24.5551, lon: -81.78, badge: "US", group: "notable" },
  { id: "us-extreme-international-falls", name: "International Falls, MN", lat: 48.601, lon: -93.4107, badge: "US", group: "notable" },
  { id: "us-extreme-embarrass", name: "Embarrass, MN", lat: 47.6594, lon: -92.2007, badge: "US", group: "notable" },
  { id: "us-extreme-saranac-lake", name: "Saranac Lake, NY", lat: 44.3295, lon: -74.1313, badge: "US", group: "notable" },
  { id: "us-extreme-mount-washington", name: "Mount Washington, NH", lat: 44.2706, lon: -71.3033, badge: "US", group: "notable" },
  { id: "us-extreme-blue-hill", name: "Blue Hill Observatory, MA", lat: 42.2126, lon: -71.1137, badge: "US", group: "notable" },
  { id: "us-extreme-alpine", name: "Alpine, TX", lat: 30.3585, lon: -103.661, badge: "US", group: "notable" },
  { id: "us-extreme-dodge-city", name: "Dodge City, KS", lat: 37.7528, lon: -100.0171, badge: "US", group: "notable" },
  { id: "us-extreme-amarillo", name: "Amarillo, TX", lat: 35.222, lon: -101.8313, badge: "US", group: "notable" },
  { id: "us-extreme-cheyenne", name: "Cheyenne, WY", lat: 41.14, lon: -104.8202, badge: "US", group: "notable" },
  { id: "us-extreme-casper", name: "Casper, WY", lat: 42.8501, lon: -106.3252, badge: "US", group: "notable" },
  { id: "us-extreme-livingston", name: "Livingston, MT", lat: 45.6624, lon: -110.561, badge: "US", group: "notable" },
  { id: "us-extreme-cut-bank", name: "Cut Bank, MT", lat: 48.633, lon: -112.326, badge: "US", group: "notable" },
  { id: "us-extreme-bar-row", name: "Utqiagvik, AK", lat: 71.2906, lon: -156.7886, badge: "US", group: "notable" },
  { id: "us-extreme-deadhorse", name: "Deadhorse, AK", lat: 70.2002, lon: -148.4597, badge: "US", group: "notable" },
  { id: "us-extreme-bethel", name: "Bethel, AK", lat: 60.7922, lon: -161.7558, badge: "US", group: "notable" },
  { id: "us-extreme-adak", name: "Adak, AK", lat: 51.8836, lon: -176.6428, badge: "US", group: "notable" },
  { id: "us-extreme-hilo", name: "Hilo, HI", lat: 19.7074, lon: -155.0885, badge: "US", group: "notable" },
  { id: "us-extreme-mauna-kea", name: "Mauna Kea, HI", lat: 19.8207, lon: -155.4681, badge: "US", group: "notable" },

  { id: "gl-extreme-el-azizia", name: "El Azizia, Libya", lat: 32.531, lon: 13.017, badge: "Global", group: "notable" },
  { id: "gl-extreme-wadi-halfa", name: "Wadi Halfa, Sudan", lat: 21.8, lon: 31.35, badge: "Global", group: "notable" },
  { id: "gl-extreme-bilma", name: "Bilma, Niger", lat: 18.685, lon: 12.916, badge: "Global", group: "notable" },
  { id: "gl-extreme-timbuktu", name: "Timbuktu, Mali", lat: 16.7666, lon: -3.0026, badge: "Global", group: "notable" },
  { id: "gl-extreme-mecca", name: "Mecca, Saudi Arabia", lat: 21.3891, lon: 39.8579, badge: "Global", group: "notable" },
  { id: "gl-extreme-doha", name: "Doha, Qatar", lat: 25.2854, lon: 51.531, badge: "Global", group: "notable" },
  { id: "gl-extreme-abu-dhabi", name: "Abu Dhabi, United Arab Emirates", lat: 24.4539, lon: 54.3773, badge: "Global", group: "notable" },
  { id: "gl-extreme-muscat", name: "Muscat, Oman", lat: 23.588, lon: 58.3829, badge: "Global", group: "notable" },
  { id: "gl-extreme-jaisalmer", name: "Jaisalmer, India", lat: 26.9157, lon: 70.9083, badge: "Global", group: "notable" },
  { id: "gl-extreme-marble-bar", name: "Marble Bar, Australia", lat: -21.172, lon: 119.744, badge: "Global", group: "notable" },
  { id: "gl-extreme-oodnadatta", name: "Oodnadatta, Australia", lat: -27.546, lon: 135.446, badge: "Global", group: "notable" },
  { id: "gl-extreme-birdsville", name: "Birdsville, Australia", lat: -25.8975, lon: 139.351, badge: "Global", group: "notable" },
  { id: "gl-extreme-coober-pedy", name: "Coober Pedy, Australia", lat: -29.013, lon: 134.754, badge: "Global", group: "notable" },
  { id: "gl-extreme-alice-springs", name: "Alice Springs, Australia", lat: -23.698, lon: 133.881, badge: "Global", group: "notable" },
  { id: "gl-extreme-wyndham", name: "Wyndham, Australia", lat: -15.4825, lon: 128.123, badge: "Global", group: "notable" },
  { id: "gl-extreme-furnace-creek-global", name: "Furnace Creek, California", lat: 36.4623, lon: -116.8666, badge: "Global", group: "notable" },

  { id: "gl-extreme-yakutsk", name: "Yakutsk, Russia", lat: 62.0355, lon: 129.6755, badge: "Global", group: "notable" },
  { id: "gl-extreme-dikson", name: "Dikson, Russia", lat: 73.5069, lon: 80.5464, badge: "Global", group: "notable" },
  { id: "gl-extreme-tiksi", name: "Tiksi, Russia", lat: 71.6872, lon: 128.8694, badge: "Global", group: "notable" },
  { id: "gl-extreme-ust-nera", name: "Ust-Nera, Russia", lat: 64.5667, lon: 143.2, badge: "Global", group: "notable" },
  { id: "gl-extreme-grise-fiord", name: "Grise Fiord, Nunavut, Canada", lat: 76.4186, lon: -82.8958, badge: "Global", group: "notable" },
  { id: "gl-extreme-pond-inlet", name: "Pond Inlet, Nunavut, Canada", lat: 72.6992, lon: -77.9596, badge: "Global", group: "notable" },
  { id: "gl-extreme-thule", name: "Pituffik Space Base, Greenland", lat: 76.5312, lon: -68.7032, badge: "Global", group: "notable" },
  { id: "gl-extreme-summit-camp", name: "Summit Camp, Greenland", lat: 72.5796, lon: -38.4592, badge: "Global", group: "notable" },
  { id: "gl-extreme-mcmurdo", name: "McMurdo Station, Antarctica", lat: -77.8419, lon: 166.6863, badge: "Global", group: "notable" },
  { id: "gl-extreme-halley", name: "Halley Research Station, Antarctica", lat: -75.605, lon: -26.209, badge: "Global", group: "notable" },
  { id: "gl-extreme-rothera", name: "Rothera Research Station, Antarctica", lat: -67.568, lon: -68.126, badge: "Global", group: "notable" },

  { id: "gl-extreme-mount-wellington", name: "Mount Wellington, Tasmania", lat: -42.895, lon: 147.236, badge: "Global", group: "notable" },
  { id: "gl-extreme-stanley-falklands", name: "Stanley, Falkland Islands", lat: -51.6977, lon: -57.8517, badge: "Global", group: "notable" },
  { id: "gl-extreme-south-georgia", name: "King Edward Point, South Georgia", lat: -54.283, lon: -36.5, badge: "Global", group: "notable" },
  { id: "gl-extreme-crozet", name: "Crozet Islands", lat: -46.433, lon: 51.85, badge: "Global", group: "notable" },
  { id: "gl-extreme-kerguelen", name: "Kerguelen Islands", lat: -49.35, lon: 70.217, badge: "Global", group: "notable" },
  { id: "gl-extreme-macquarie", name: "Macquarie Island", lat: -54.499, lon: 158.937, badge: "Global", group: "notable" },
  { id: "gl-extreme-cape-horn", name: "Cape Horn, Chile", lat: -55.983, lon: -67.267, badge: "Global", group: "notable" },
  { id: "gl-extreme-faroe", name: "Torshavn, Faroe Islands", lat: 62.0079, lon: -6.7909, badge: "Global", group: "notable" },
  { id: "gl-extreme-st-johns", name: "St. John's, Newfoundland", lat: 47.5615, lon: -52.7126, badge: "Global", group: "notable" },
  { id: "gl-extreme-fortaleza", name: "Fortaleza, Brazil", lat: -3.7319, lon: -38.5267, badge: "Global", group: "notable" },
  { id: "gl-extreme-djibouti", name: "Djibouti City, Djibouti", lat: 11.5721, lon: 43.1456, badge: "Global", group: "notable" },
  { id: "gl-extreme-socotra", name: "Socotra, Yemen", lat: 12.4634, lon: 53.8237, badge: "Global", group: "notable" },
];

type LandScanBox = {
  id: string;
  label: string;
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
  latStep: number;
  lonStep: number;
};

const GLOBAL_LAND_SCAN_BOXES: LandScanBox[] = [
  { id: "sahara", label: "Sahara scan", latMin: 15, latMax: 32, lonMin: -16, lonMax: 35, latStep: 4, lonStep: 6 },
  { id: "sahel-horn", label: "Sahel and Horn scan", latMin: 8, latMax: 18, lonMin: -15, lonMax: 50, latStep: 4, lonStep: 7 },
  { id: "arabia", label: "Arabian Peninsula scan", latMin: 16, latMax: 30, lonMin: 36, lonMax: 58, latStep: 3.5, lonStep: 5 },
  { id: "iran-pakistan", label: "Iran and Pakistan scan", latMin: 24, latMax: 36, lonMin: 52, lonMax: 72, latStep: 3, lonStep: 5 },
  { id: "thar-india", label: "Thar and north India scan", latMin: 20, latMax: 31, lonMin: 68, lonMax: 84, latStep: 3, lonStep: 4 },
  { id: "australia-interior", label: "Australia interior scan", latMin: -33, latMax: -16, lonMin: 116, lonMax: 144, latStep: 4, lonStep: 6 },
  { id: "southwest-north-america", label: "Southwest North America scan", latMin: 25, latMax: 39, lonMin: -124, lonMax: -100, latStep: 3.5, lonStep: 5 },
  { id: "mexico-central-america", label: "Mexico and Central America scan", latMin: 8, latMax: 25, lonMin: -116, lonMax: -84, latStep: 4, lonStep: 6 },
  { id: "atacama-andes", label: "Atacama and Andes scan", latMin: -34, latMax: -15, lonMin: -76, lonMax: -64, latStep: 4, lonStep: 4 },
  { id: "patagonia", label: "Patagonia scan", latMin: -55, latMax: -40, lonMin: -75, lonMax: -62, latStep: 3, lonStep: 4 },
  { id: "southern-africa", label: "Southern Africa scan", latMin: -32, latMax: -16, lonMin: 12, lonMax: 34, latStep: 4, lonStep: 5 },
  { id: "east-africa-highlands", label: "East Africa highlands scan", latMin: -8, latMax: 12, lonMin: 28, lonMax: 44, latStep: 4, lonStep: 4 },
  { id: "europe-asia-midlat", label: "Eurasian mid-latitude scan", latMin: 35, latMax: 58, lonMin: -10, lonMax: 120, latStep: 7, lonStep: 12 },
  { id: "siberia", label: "Siberia scan", latMin: 56, latMax: 74, lonMin: 45, lonMax: 160, latStep: 4, lonStep: 10 },
  { id: "arctic-north-america", label: "Arctic North America scan", latMin: 58, latMax: 76, lonMin: -165, lonMax: -55, latStep: 4, lonStep: 10 },
  { id: "greenland", label: "Greenland scan", latMin: 62, latMax: 78, lonMin: -55, lonMax: -20, latStep: 4, lonStep: 7 },
  { id: "antarctica-interior", label: "Antarctica interior scan", latMin: -86, latMax: -70, lonMin: -180, lonMax: 180, latStep: 4, lonStep: 18 },
  { id: "antarctic-coast", label: "Antarctic coast scan", latMin: -72, latMax: -62, lonMin: -180, lonMax: 180, latStep: 4, lonStep: 24 },
  { id: "southern-ocean-islands", label: "Southern island wind scan", latMin: -55, latMax: -44, lonMin: -75, lonMax: 170, latStep: 4, lonStep: 18 },
];

function coordLabel(lat: number, lon: number) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lon).toFixed(1)}° ${ew}`;
}

function roundScanCoord(value: number) {
  return Math.round(value * 10) / 10;
}

function makeGlobalLandScanPoints() {
  const points: LandPoint[] = [];
  const seen = new Set<string>();
  for (const box of GLOBAL_LAND_SCAN_BOXES) {
    for (let lat = box.latMin; lat <= box.latMax + 0.001; lat += box.latStep) {
      for (let lon = box.lonMin; lon <= box.lonMax + 0.001; lon += box.lonStep) {
        const la = roundScanCoord(lat);
        const lo = roundScanCoord(lon);
        const key = `${la.toFixed(1)},${lo.toFixed(1)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        points.push({
          id: `global-scan-${box.id}-${la.toFixed(1)}-${lo.toFixed(1)}`.replace(/[^a-z0-9.-]+/gi, "-"),
          name: `${box.label} (${coordLabel(la, lo)})`,
          lat: la,
          lon: lo,
          badge: "Global",
          group: "scan",
        });
      }
    }
  }
  return points;
}

function landExtremePoints() {
  const byId = new Map<string, LandPoint>();
  for (const point of [
    ...((LAND_POINTS as unknown as LandPoint[]) ?? []),
    ...EXTRA_LAND_EXTREME_POINTS,
    ...makeGlobalLandScanPoints(),
  ]) {
    byId.set(point.id, point);
  }
  return Array.from(byId.values());
}

type LandExtreme = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  updatedAt?: string | null;
  valueText: string;
  subtitle: string;
  badge?: string;
  kind?: LandExtremeKind;
};

type LandGroup = { title: string; subtitle: string; items: LandExtreme[] };

type LandExtremesResponse = {
  ok: boolean;
  unit: Unit;
  updatedAt: string | null;
  heroes: Partial<Record<LandExtremeKind, LandExtreme | null>>;
  groups: LandGroup[];
  meta: {
    pointsTotal: number;
    pointsUs: number;
    pointsGlobal: number;
    pointsScan: number;
    pointsCurated: number;
    fetchedAtIso: string;
    source: "open-meteo";
    ttlSeconds: number;
    pointsVersion: string;
  };
};

type MarsInsightWeather = {
  ok: boolean;
  source: "NASA InSight Weather API";
  archived: true;
  sol: string;
  terrestrialDate: string | null;
  season: string | null;
  tempC: { avg: number | null; min: number | null; max: number | null };
  pressurePa: { avg: number | null; min: number | null; max: number | null };
  windMps: { avg: number | null; min: number | null; max: number | null };
  fetchedAtIso: string;
  note: string;
};

type OpenMeteoCurrent = {
  time?: string;
  temperature_2m?: number | null;
  precipitation?: number | null;
  wind_speed_10m?: number | null;
  wind_gusts_10m?: number | null;
};

type OpenMeteoBatchItem = { current?: OpenMeteoCurrent };
type OpenMeteoBatchResponse =
  | OpenMeteoBatchItem[]
  | { results: OpenMeteoBatchItem[] }
  | unknown;

type OpenMeteoCurrentSingle = {
  time?: string;
  temperature_2m?: number;
  apparent_temperature?: number;
  dew_point_2m?: number;
  relative_humidity_2m?: number;
  weather_code?: number;
  is_day?: number;
  cloud_cover?: number;
  wind_speed_10m?: number;
  wind_gusts_10m?: number;
  wind_direction_10m?: number;
  pressure_msl?: number;
};

type OpenMeteoCurrentSingleResponse = {
  current?: OpenMeteoCurrentSingle;
  daily?: {
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    visibility?: Array<number | null>;
  };
};

type GlobalAlert = {
  id: string;
  event: string;
  headline?: string;
  severity?: string;
  urgency?: string;
  certainty?: string;
  effective?: string | null;
  onset?: string | null;
  ends?: string | null;
  expires?: string | null;
  areaDesc?: string;
  description?: string;
  instruction?: string;
  note?: string;
  fullText?: string;
  sent?: string | null;
  senderName?: string;
  status?: string;
  messageType?: string;
  references?: Array<{ id: string | null; sent: string | null }>;
  source?: "weather.gov" | "open-meteo";
  derived?: boolean;
};

type GlobalAlertsResponse = {
  ok: true;
  lat: number;
  lon: number;
  alerts: GlobalAlert[];
  primary: GlobalAlert | null;
  officialCount: number;
  derivedCount: number;
  updatedAt: string;
  source: "weather.gov" | "open-meteo" | "mixed";
};

type MarineConditionsResponse = {
  ok: true;
  lat: number;
  lon: number;
  conditions: {
    significantWaveHeightM: number | null;
    primarySwellHeightM: number | null;
    primarySwellPeriodS: number | null;
    primarySwellDirectionDeg: number | null;
    windSpeedKts: number | null;
    windGustKts: number | null;
    windDirectionDeg: number | null;
    seaSurfaceTempC: number | null;
    visibilityNm: number | null;
    pressureHpa: number | null;
    oceanCurrentKts?: number | null;
    oceanCurrentDirectionDeg?: number | null;
    seaLevelHeightMslM?: number | null;
    validAt: string | null;
    modelSource: string | null;
  } | null;
  generatedAt: string;
};

type MarineAreaKind = "coastal" | "offshore" | "high-seas" | "lake" | "model";

type MarineAreaGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

type MarineAreaSummary = {
  id: string;
  name: string;
  region: string;
  kind: MarineAreaKind;
  center: { lat: number; lon: number };
  bounds: { west: number; south: number; east: number; north: number };
  geometry?: MarineAreaGeometry;
  sourceLabel: string;
  sourceUrl?: string;
  boundarySource?: "official-nws" | "official-eccc" | "official-bom" | "official-metoffice" | "curated" | "metarea-context";
  precision?: "official" | "curated" | "context";
  officialForecastId?: string;
  parentId?: string;
  priority: number;
};

type MarineAreasResponse = {
  ok: true;
  updatedAt: string;
  source: "curated-worker-manifest";
  meta: {
    count: number;
    limit: number;
    zoom: number;
    viewport: { west: number; south: number; east: number; north: number };
    ttlSeconds: number;
    includeContext?: boolean;
  };
  areas: Omit<MarineAreaSummary, "priority">[];
};

type MarineOfficialForecastHazard = {
  key: string;
  label: string;
  severity: "info" | "watch" | "warning" | "storm";
};

type MarineOfficialForecastSection = {
  key: string;
  title: string;
  kind: "warning" | "synopsis" | "forecast" | "notice";
  summary: string;
  text: string;
  areaHint: string | null;
};

type MarineOfficialForecastResponse = {
  ok: true;
  id: string;
  name: string;
  region: string;
  sourceLabel: string;
  sourceUrl: string | null;
  issuedAt: string | null;
  fetchedAt: string;
  headline: string;
  summary: string | null;
  text: string | null;
  hazards: MarineOfficialForecastHazard[];
  sections: MarineOfficialForecastSection[];
  status: "ok" | "not_available";
};

type MarineExtremeKind = "wave" | "wind" | "warm" | "cold" | "current" | "seaLevel";

type MarineExtremePoint = {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
};

type MarineExtreme = MarineExtremePoint & {
  kind: MarineExtremeKind;
  value: number;
  units: string;
  updatedAt: string | null;
  source: string;
  waveHeightM: number | null;
  windSpeedKts: number | null;
  seaSurfaceTempC: number | null;
  oceanCurrentKts: number | null;
  seaLevelHeightMslM: number | null;
};

type MarineExtremeGroup = {
  title: string;
  subtitle: string;
  items: MarineExtreme[];
};

type MarineExtremesResponse = {
  ok: true;
  updatedAt: string | null;
  generatedAt: string;
  source: "open-meteo-marine";
  meta: {
    pointsTotal: number;
    fetchedAtIso: string;
    ttlSeconds: number;
  };
  heroes: Partial<Record<MarineExtremeKind, MarineExtreme | null>>;
  groups: MarineExtremeGroup[];
};

type MarineBoundarySource = {
  id: string;
  label: string;
  countryOrRegion: string;
  agency: string;
  status: "active" | "candidate" | "model-only" | "context-only";
  boundarySource?: NonNullable<MarineAreaSummary["boundarySource"]>;
  endpoint?: string;
  notes: string[];
};

type MarineSourcesResponse = {
  ok: true;
  version: string;
  generatedAt: string;
  sources: MarineBoundarySource[];
};

type GlobalCapabilityCoverage = "global" | "regional" | "us-only" | "curated-global" | "mixed";

type GlobalCapability = {
  id:
    | "land-forecast"
    | "current-weather"
    | "air-quality"
    | "almanac"
    | "nautical"
    | "marine-extremes"
    | "maps-radar"
    | "maps-satellite"
    | "aviation"
    | "alerts"
    | "nws-desk"
    | "nws-storm-reports"
    | "space-weather"
    | "water-stations";
  label: string;
  coverage: GlobalCapabilityCoverage;
  source: string;
  endpoint: string;
  ttlSeconds: number;
  staleSeconds: number;
  notes?: string[];
};

type GlobalCapabilitiesResponse = {
  ok: true;
  version: string;
  generatedAt: string;
  products: GlobalCapability[];
};

type AviationOverlayRegion = "north-america";

type AviationOverlaysResponse = {
  ok: true;
  version: string;
  region: AviationOverlayRegion;
  source: "aviationweather.gov";
  updatedAt: string;
  bbox: { south: number; west: number; north: number; east: number };
  products: Record<"gairmet" | "airsigmet" | "cwa" | "pirep" | "metar", any>;
  errors: string[];
  meta: {
    ttlSeconds: number;
    staleSeconds: number;
  };
};

type FireHotspotsResponse = {
  ok: true;
  enabled: boolean;
  source: "NASA FIRMS VIIRS_SNPP_NRT";
  west: number;
  south: number;
  east: number;
  north: number;
  dayRange: number;
  features: any[];
  generatedAt: string;
};

type CurrentResponse = {
  ok: true;
  source: "open-meteo" | "nws" | "met-norway";
  time: string | null;
  units: Units;
  temp: number | null;
  feels: number | null;
  dewPoint: number | null;
  humidityPct: number | null;
  cloudCoverPct: number | null;
  wind: number | null;
  windGust: number | null;
  windDir: number | null;
  pressureMb: number | null;
  weatherCode: number | null;
  isDay?: boolean | null;
  visibilityMeters?: number | null;
  dailyHigh?: number | null;
  dailyLow?: number | null;
  hourlyTemperatures?: Array<number | null>;
  hourlyTimes?: Array<string | null>;
};

type CurrentBatchItem = {
  lat: number;
  lon: number;
  current: CurrentResponse;
};

type CurrentBatchResponse = {
  ok: true;
  units: Units;
  items: CurrentBatchItem[];
};

type FavoritePreviewBatchItem = {
  lat: number;
  lon: number;
  hourlyTime: string[];
  hourlyWeatherCode: Array<number | null>;
  dailyWeatherCode: number | null;
  hi: number | null;
  lo: number | null;
};

type FavoritePreviewBatchResponse = {
  ok: true;
  units: Units;
  items: FavoritePreviewBatchItem[];
};

type HomeSummaryBundleResponse = {
  ok: true;
  current: any;
  forecast: any;
  airQuality: any;
};

type FireContextPayload = {
  ok: true;
  lat: number;
  lon: number;
  fetchedAtIso: string;
  forest: {
    name: string | null;
    region: string | null;
    slug: string | null;
  } | null;
  fireDanger: {
    classValue: number | null;
    classLabel: string | null;
    summary: string | null;
    source: string;
  };
  fireWeather: {
    redFlagWarning: boolean;
    fireWeatherWatch: boolean;
    alertCount: number;
    headlines: string[];
    summary: string | null;
    source: string;
  };
  restrictions: {
    supported: boolean;
    inEffect: boolean | null;
    summary: string | null;
    source: string | null;
    cards?: Array<{
      title: string;
      url: string | null;
      body: string | null;
      startDate: string | null;
      forestOrder: string | null;
    }>;
  };
  diagnostics?: {
    hazardRaw?: string | null;
    alertEvents?: string[];
  };
};

type FireRestrictionStatus = "restrictions" | "closure" | "none" | "unknown";

type FireRestrictionCardRecord = {
  title: string;
  url: string | null;
  body: string | null;
  startDate: string | null;
  forestOrder: string | null;
};

type FireRestrictionAgency = "USFS" | "BLM" | "MN DNR";

type FireRestrictionRecord = {
  id: string;
  agency: FireRestrictionAgency;
  forestName: string;
  region: string | null;
  slug: string;
  forestOrgCode?: string | null;
  forestNumber?: string | null;
  status: FireRestrictionStatus;
  summary: string | null;
  sourceUrl: string | null;
  checkedAt: string;
  cards: FireRestrictionCardRecord[];
};

type AstroLocationPayload = {
  ok: true;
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
  sunDays: Array<{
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
    temperatureC: Array<number | null>;
    dewPointC: Array<number | null>;
    apparentTemperatureC: Array<number | null>;
    humidityPct: Array<number | null>;
    cloudTotal: Array<number | null>;
    cloudLow: Array<number | null>;
    cloudMid: Array<number | null>;
    cloudHigh: Array<number | null>;
    visibilityM: Array<number | null>;
    windMps: Array<number | null>;
    gustMps: Array<number | null>;
    windDirectionDeg: Array<number | null>;
    precipitationMm: Array<number | null>;
    weatherCode: Array<number | null>;
  };
  current?: {
    time?: string | null;
    cloudTotal?: number | null;
    precipitationMm?: number | null;
    weatherCode?: number | null;
  };
  site: {
    elevationM?: number | null;
    elevationSource?: string | null;
    bortleClass?: number | null;
    bortleLabel?: string | null;
    skyBrightness?: number | null;
  };
  aerosols: {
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

type SkyGridPoint = {
  lat: number;
  lon: number;
  score: number | null;
  weather01: number;
  darkness01: number;
  transparency01?: number;
  surfaceStability01?: number;
  /** @deprecated Compatibility alias for surfaceStability01. */
  seeing01?: number;
  moon01?: number;
  aerosols01?: number;
  siteScore01?: number;
  humidityPct?: number | null;
  cloudTotal: number | null;
  cloudLow: number | null;
  cloudMid: number | null;
  cloudHigh: number | null;
  visibilityM: number | null;
  windMps: number | null;
  gustMps: number | null;
  bortleClass?: number | null;
  bortleLabel?: string | null;
  elevationM?: number | null;
  skyBrightness?: number | null;
};

type SkyScoreGridPayload = {
  ok: true;
  integrityVersion: 1;
  bounds: {
    west: number;
    south: number;
    east: number;
    north: number;
  };
  zoom: number;
  hourOffset: number;
  sourceStepDeg: number;
  denseStepDeg: number;
  width: number;
  height: number;
  scores: Array<number | null>;
  points?: SkyGridPoint[];
  fetchedAt: string;
  diagnostics: {
    source: string;
    mode?: SkyGridMode;
    density?: SkyGridDensity;
    sourcePoints?: number;
    heroCenterLat?: number | null;
    heroCenterLon?: number | null;
  };
};

type AstroInspectPayload = {
  ok: true;
  integrityVersion: 1;
  scoreDomain: '0-100';
  quality: { status: 'complete' | 'insufficient'; missing: string[] };
  precipitationMm: number | null;
  weatherCode: number | null;
  lat: number;
  lon: number;
  hourOffset: number;
  skyScore: number | null;
  weather01: number;
  darkness01: number;
  transparency01: number;
  surfaceStability01: number;
  /** @deprecated Compatibility alias for surfaceStability01. */
  seeing01: number;
  moon01: number;
  aerosols01: number;
  siteScore01: number;
  humidityPct?: number | null;
  cloudTotal: number | null;
  cloudLow: number | null;
  cloudMid: number | null;
  cloudHigh: number | null;
  visibilityM: number | null;
  windMps: number | null;
  gustMps: number | null;
  site: {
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
  };
  fetchedAt: string;
};

/* =============================================================================
 * CORS helpers
 * ============================================================================= */

function corsHeaders() {
  return publicCorsHeaders();
}

function withCors(headers: Record<string, string>) {
  return { ...headers, ...corsHeaders() };
}

const NCEI_ALLOWED_CDO_PATHS = new Set([
  "/data",
  "/stations",
]);

const NCEI_ALLOWED_QUERY_PARAMS = new Set([
  "datasetid",
  "stationid",
  "datatypeid",
  "locationid",
  "extent",
  "startdate",
  "enddate",
  "limit",
  "offset",
  "sortfield",
  "sortorder",
  "units",
]);

function sanitizeNceiCdoParams(input: URLSearchParams) {
  const output = new URLSearchParams();
  input.forEach((value, key) => {
    const cleanKey = key.toLowerCase();
    if (!NCEI_ALLOWED_QUERY_PARAMS.has(cleanKey)) return;
    if (value.length > 240) return;
    // NCEI accepts several datatypeid filters. Preserve those repeated values
    // rather than silently forwarding only the final one.
    if (cleanKey === "datatypeid") output.append(cleanKey, value);
    else output.set(cleanKey, value);
  });

  const limit = Number(output.get("limit") || "1000");
  output.set("limit", String(Math.max(1, Math.min(1000, Number.isFinite(limit) ? Math.floor(limit) : 1000))));

  const offset = Number(output.get("offset") || "1");
  output.set("offset", String(Math.max(1, Math.min(100000, Number.isFinite(offset) ? Math.floor(offset) : 1))));

  return output;
}

/* =============================================================================
 * SWR + stale-if-error cache helpers
 * ============================================================================= */

type SwrMeta = {
  hit: boolean;
  stale?: boolean;
  fallback?: boolean;
  ageSeconds?: number;
  ttlSeconds: number;
  staleSeconds: number;
};

function cloneWithCors(resp: Response) {
  return new Response(resp.body, {
    status: resp.status,
    headers: withCors(Object.fromEntries(resp.headers.entries())),
  });
}

function addOmniCacheHeaders(resp: Response, meta: SwrMeta) {
  const out = new Response(resp.body, resp);
  out.headers.set("X-Omni-Cache-Hit", meta.hit ? "1" : "0");
  out.headers.set("X-Omni-Cache-Stale", meta.stale ? "1" : "0");
  out.headers.set("X-Omni-Cache-Fallback", meta.fallback ? "1" : "0");
  if (typeof meta.ageSeconds === "number") {
    out.headers.set("X-Omni-Cache-Age", String(meta.ageSeconds));
  }
  out.headers.set(
    "Cache-Control",
    `public, max-age=${meta.ttlSeconds}, stale-while-revalidate=${meta.staleSeconds}, stale-if-error=${meta.staleSeconds}`,
  );
  return out;
}

function nowMs() {
  return Date.now();
}

async function storeInCache(
  cache: Cache,
  cacheKey: Request,
  resp: Response,
  ttlSeconds: number,
  staleSeconds: number,
) {
  const body = await resp.clone().arrayBuffer();
  const out = new Response(body, resp);
  out.headers.set("X-Omni-Cached-At", String(nowMs()));
  out.headers.set("Cache-Control", `public, max-age=${ttlSeconds + staleSeconds}`);
  await cache.put(cacheKey, out.clone());
  return out;
}

async function swrFetchJson(
  request: Request,
  ctx: ExecutionContext,
  opts: {
    cacheKey: Request;
    ttlSeconds: number;
    staleSeconds: number;
    fetchUpstream: () => Promise<Response>;
    tag?: string;
    allowExpiredFallback?: boolean;
  },
): Promise<Response> {
  const cache = (caches as any).default as Cache;
  opts.cacheKey = openMeteoCacheKey(opts.cacheKey);
  const cached = await cache.match(opts.cacheKey);

  if (cached) {
    const cachedAt = Number(cached.headers.get("X-Omni-Cached-At") || "0");
    const ageSeconds = cachedAt ? Math.floor((nowMs() - cachedAt) / 1000) : undefined;

    if (ageSeconds != null && ageSeconds <= opts.ttlSeconds) {
      const out = addOmniCacheHeaders(cached, {
        hit: true,
        ageSeconds,
        ttlSeconds: opts.ttlSeconds,
        staleSeconds: opts.staleSeconds,
      });
      return cloneWithCors(out);
    }

    if (ageSeconds != null && ageSeconds <= opts.ttlSeconds + opts.staleSeconds) {
      ctx.waitUntil(
        (async () => {
          try {
            const fresh = await opts.fetchUpstream();
            if (fresh.ok) {
              await storeInCache(cache, opts.cacheKey, fresh, opts.ttlSeconds, opts.staleSeconds);
            }
          } catch {
            // ignore background failure
          }
        })(),
      );

      const out = addOmniCacheHeaders(cached, {
        hit: true,
        stale: true,
        ageSeconds,
        ttlSeconds: opts.ttlSeconds,
        staleSeconds: opts.staleSeconds,
      });
      return cloneWithCors(out);
    }
  }

  let fresh: Response;
  try {
    fresh = await opts.fetchUpstream();
  } catch {
    if (cached && opts.allowExpiredFallback !== false) {
      const out = addOmniCacheHeaders(cached, {
        hit: true,
        fallback: true,
        ttlSeconds: opts.ttlSeconds,
        staleSeconds: opts.staleSeconds,
      });
      return cloneWithCors(out);
    }

    return new Response(JSON.stringify({ ok: false, error: "Upstream fetch failed" }), {
      status: 502,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  if (!fresh.ok && cached && opts.allowExpiredFallback !== false && (fresh.status === 429 || fresh.status >= 500)) {
    const out = addOmniCacheHeaders(cached, {
      hit: true,
      fallback: true,
      ttlSeconds: opts.ttlSeconds,
      staleSeconds: opts.staleSeconds,
    });
    return cloneWithCors(out);
  }

  if (fresh.ok) {
    const stored = await storeInCache(cache, opts.cacheKey, fresh, opts.ttlSeconds, opts.staleSeconds);
    const out = addOmniCacheHeaders(stored, {
      hit: false,
      ttlSeconds: opts.ttlSeconds,
      staleSeconds: opts.staleSeconds,
      ageSeconds: 0,
    });
    return cloneWithCors(out);
  }

  const txt = await fresh.text().catch(() => "");
  const headers: Record<string, string> = { "content-type": "application/json; charset=utf-8" };
  const retryAfter = fresh.headers.get("retry-after");
  if (retryAfter) headers["retry-after"] = retryAfter;

  const upstreamPayload = JSON.stringify({
    ok: false,
    error: fresh.status === 429 ? "Upstream rate limit exceeded" : "Upstream error",
    status: fresh.status,
    body: txt.slice(0, 200),
  });

  return new Response(upstreamPayload, {
    status: fresh.status === 429 ? 429 : 502,
    headers: withCors(headers),
  });
}

function buildDonkiCacheKey(reqUrl: URL, donkiPath: string) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = `/__cache__/nasa/donki/${donkiPath}`;
  keyUrl.searchParams.sort();
  return new Request(keyUrl.toString(), { method: "GET" });
}

async function fetchDonkiUpstream(upstream: URL) {
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), DONKI_TIMEOUT_MS);
    try {
      const res = await fetch(upstream.toString(), {
        signal: ctrl.signal,
        headers: {
          accept: "application/json",
          "user-agent": "OMNIwx/1.1.383 (DONKI client)",
        },
      });

      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        lastErr = new Error(`DONKI upstream ${res.status}`);
        continue;
      }

      const bodyText = await res.text();
      return new Response(bodyText, {
        status: res.status,
        headers: {
          "content-type": "application/json; charset=utf-8",
        },
      });
    } catch (err) {
      lastErr = err;
      if (attempt === 1) break;
    } finally {
      clearTimeout(t);
    }
  }

  throw lastErr ?? new Error("DONKI upstream fetch failed");
}

/* =============================================================================
 * Knobs
 * ============================================================================= */

const LAND_MAX_ROWS = 10;

const LAND_TTL_SECONDS = 15 * 60;
const LAND_STALE_SECONDS = 6 * 3600;

const CURRENT_TTL_SECONDS = 180;
const CURRENT_STALE_SECONDS = 30 * 60;

const OM_HOURLY_TTL_SECONDS = 600;
const OM_HOURLY_STALE_SECONDS = 6 * 3600;
const OM_GEOCODE_TTL_SECONDS = 24 * 3600;
const OM_GEOCODE_STALE_SECONDS = 7 * 24 * 3600;
const AIR_QUALITY_TTL_SECONDS = 15 * 60;
const AIR_QUALITY_STALE_SECONDS = 6 * 3600;
const AIR_QUALITY_CACHE_VERSION = "aqi-hourly-v1";
const USGS_IV_TTL_SECONDS = 15 * 60;
const USGS_IV_STALE_SECONDS = 6 * 3600;
const USGS_IV_CACHE_VERSION = "usgs-ogc-iv-v1";
const USGS_WATER_STATIONS_TTL_SECONDS = 15 * 60;
const USGS_WATER_STATIONS_STALE_SECONDS = 6 * 3600;
const USGS_WATER_STATIONS_CACHE_VERSION = "usgs-water-stations-v6";
const USGS_WATER_STATION_MAX_OBS_AGE_MS = 72 * 3600 * 1000;

// Astronomy scores are only useful when their weather inputs agree with the
// Hourly forecast. Keep this separate enrichment response short-lived rather
// than allowing a prior model run to survive for hours.
const ASTRO_TTL_SECONDS = 120;
const ASTRO_STALE_SECONDS = 10 * 60;

const RADAR_TILE_TTL_SECONDS = 900;
const RADAR_TILE_STALE_SECONDS = 24 * 3600;
const WEATHERPOWER_MRMS_HISTORY_TTL_SECONDS = 60;
const WEATHERPOWER_MRMS_HISTORY_STALE_SECONDS = 120;
const WEATHERPOWER_MRMS_TILE_TTL_SECONDS = 365 * 24 * 3600;
const WMS_TTL_SECONDS = 300;
const WMS_STALE_SECONDS = 24 * 3600;
const ALMANAC_TTL_SECONDS = 24 * 3600;
const ALMANAC_STALE_SECONDS = 7 * 24 * 3600;
const DONKI_TTL_SECONDS = 15 * 60;
const DONKI_STALE_SECONDS = 24 * 3600;
// NASA migrated the public DONKI API from api.nasa.gov to the CCMC gateway
// effective 2026-09-30.  CCMC preserves the DONKI paths, parameters and JSON
// schemas and does not require the NASA API key for this public catalog.
const DONKI_API_BASE = "https://ccmc.gsfc.nasa.gov/DONKI-API/get";
const SPACE_WEATHER_TTL_SECONDS = 5 * 60;
const SPACE_WEATHER_STALE_SECONDS = 6 * 3600;
const SPACE_WEATHER_CACHE_VERSION = "swpc-summary-v3";
const SPACE_WEATHER_TIMEOUT_MS = 9000;
const NWS_DESK_TTL_SECONDS = 20 * 60;
const NWS_DESK_STALE_SECONDS = 6 * 3600;
const NWS_DESK_CACHE_VERSION = "nws-desk-v11";
const NWS_FORECAST_TTL_SECONDS = 20 * 60;
const NWS_FORECAST_STALE_SECONDS = 6 * 3600;
const NWS_FORECAST_CACHE_VERSION = "nws-forecast-periods-v2";
const ATMOSPHERIC_ANALYSIS_TTL_SECONDS = 10 * 60;
const ATMOSPHERIC_ANALYSIS_STALE_SECONDS = 2 * 3600;
const ATMOSPHERIC_ANALYSIS_CACHE_VERSION = "atmospheric-analysis-v2";
const NWS_STORM_REPORTS_TTL_SECONDS = 15 * 60;
const NWS_STORM_REPORTS_STALE_SECONDS = 6 * 3600;
const NWS_STORM_REPORTS_CACHE_VERSION = "nws-lsr-v1";
const FIRE_CONTEXT_TTL_SECONDS = 30 * 60;
const FIRE_CONTEXT_STALE_SECONDS = 12 * 3600;
const GLOBAL_ALERTS_TTL_SECONDS = 5 * 60;
const GLOBAL_ALERTS_STALE_SECONDS = 6 * 3600;
const MARINE_CONDITIONS_TTL_SECONDS = 15 * 60;
const MARINE_CONDITIONS_STALE_SECONDS = 12 * 3600;
const MARINE_FORECAST_TTL_SECONDS = 60 * 60;
const MARINE_FORECAST_STALE_SECONDS = 12 * 3600;
const MARINE_FORECAST_CACHE_VERSION = "marine-forecast-v2-utc";
const FIRE_HOTSPOTS_TTL_SECONDS = 20 * 60;
const FIRE_HOTSPOTS_STALE_SECONDS = 12 * 3600;
const FIRE_HOTSPOTS_CACHE_VERSION = "firms-v3";
const FIRE_HOTSPOTS_MAX_FEATURES = 5000;

const OPEN_METEO_TIMEOUT_MS = 8500;
const DONKI_TIMEOUT_MS = 9000;
const FIRE_CONTEXT_TIMEOUT_MS = 9000;
const OPEN_METEO_BATCH_SIZE = 75;
const LAND_OPEN_METEO_CONCURRENCY = 2;
const WEATHER_FALLBACK_USER_AGENT = "omniwx-worker/1.0 (weather fallback; contact: omniwx)";
const MS_TO_KTS = 1.94384;
const MARINE_EXTREMES_TTL_SECONDS = 15 * 60;
const MARINE_EXTREMES_STALE_SECONDS = 6 * 3600;
const MARINE_AREAS_TTL_SECONDS = 15 * 60;
const MARINE_AREAS_STALE_SECONDS = 24 * 3600;
const MARINE_AREAS_VERSION = "official-curated-marine-areas-v5";
const MARINE_SOURCES_VERSION = "marine-sources-v1";
const MARINE_OFFICIAL_FORECAST_TTL_SECONDS = 30 * 60;
const MARINE_OFFICIAL_FORECAST_STALE_SECONDS = 12 * 3600;
const MARINE_OFFICIAL_FORECAST_VERSION = "official-bulletins-v3";
const AVIATION_OVERLAYS_TTL_SECONDS = 5 * 60;
const AVIATION_OVERLAYS_STALE_SECONDS = 30 * 60;
const AVIATION_OVERLAYS_VERSION = "aviation-overlays-na-caribbean-v2";
const GLOBAL_CAPABILITIES_VERSION = "global-capabilities-v2";
const LIGHTNING_OPC_TTL_SECONDS = 10 * 60;
const LIGHTNING_OPC_STALE_SECONDS = 6 * 3600;
const LIGHTNING_OPC_VERSION = "opc-lightning-density-v1";
const OPC_LIGHTNING_DENSITY_BASE = "https://ftp.opc.ncep.noaa.gov/grids/operational/lightning_density";

function buildGlobalCapabilitiesPayload(): GlobalCapabilitiesResponse {
  return {
    ok: true,
    version: GLOBAL_CAPABILITIES_VERSION,
    generatedAt: new Date().toISOString(),
    products: [
      {
        id: "land-forecast",
        label: "Land forecast",
        coverage: "global",
        source: "Open-Meteo",
        endpoint: "/api/openmeteo/hourly",
        ttlSeconds: OM_HOURLY_TTL_SECONDS,
        staleSeconds: OM_HOURLY_STALE_SECONDS,
      },
      {
        id: "current-weather",
        label: "Current weather",
        coverage: "global",
        source: "Open-Meteo, NWS, MET Norway",
        endpoint: "/api/current",
        ttlSeconds: CURRENT_TTL_SECONDS,
        staleSeconds: CURRENT_STALE_SECONDS,
        notes: ["Provider fallback is selected by location and upstream health."],
      },
      {
        id: "air-quality",
        label: "Air quality",
        coverage: "global",
        source: "Open-Meteo Air Quality",
        endpoint: "/api/air-quality/hourly",
        ttlSeconds: AIR_QUALITY_TTL_SECONDS,
        staleSeconds: AIR_QUALITY_STALE_SECONDS,
      },
      {
        id: "almanac",
        label: "Almanac",
        coverage: "mixed",
        source: "NOAA normals with model/nearest-station fallbacks",
        endpoint: "/api/almanac/climo",
        ttlSeconds: ALMANAC_TTL_SECONDS,
        staleSeconds: ALMANAC_STALE_SECONDS,
        notes: ["US station normals are strongest; global normalization remains incremental."],
      },
      {
        id: "nautical",
        label: "Nautical forecast areas",
        coverage: "mixed",
        source: "NOAA/NWS, WMO/IMO, curated OMNIwx marine context, Open-Meteo Marine",
        endpoint: "/api/marine/areas",
        ttlSeconds: MARINE_AREAS_TTL_SECONDS,
        staleSeconds: MARINE_AREAS_STALE_SECONDS,
        notes: ["Official boundaries are preferred where available; curated/context areas fill global gaps."],
      },
      {
        id: "marine-extremes",
        label: "Marine extremes",
        coverage: "curated-global",
        source: "Open-Meteo Marine",
        endpoint: "/api/marine/extremes",
        ttlSeconds: MARINE_EXTREMES_TTL_SECONDS,
        staleSeconds: MARINE_EXTREMES_STALE_SECONDS,
      },
      {
        id: "maps-radar",
        label: "Radar maps",
        coverage: "mixed",
        source: "IEM/NEXRAD and RainViewer",
        endpoint: "/v1/radar/info",
        ttlSeconds: RADAR_TILE_TTL_SECONDS,
        staleSeconds: RADAR_TILE_STALE_SECONDS,
        notes: ["NEXRAD is regional; RainViewer provides broader precipitation context."],
      },
      {
        id: "maps-satellite",
        label: "Satellite maps",
        coverage: "global",
        source: "NOAA/NASA satellite products",
        endpoint: "/api/astro/location",
        ttlSeconds: ASTRO_TTL_SECONDS,
        staleSeconds: ASTRO_STALE_SECONDS,
      },
      {
        id: "aviation",
        label: "Aviation weather",
        coverage: "regional",
        source: "NOAA Aviation Weather Center",
        endpoint: "/api/aviation/overlays",
        ttlSeconds: AVIATION_OVERLAYS_TTL_SECONDS,
        staleSeconds: AVIATION_OVERLAYS_STALE_SECONDS,
        notes: ["North America is prioritized first: US, Canada, Mexico, and nearby oceanic routes."],
      },
      {
        id: "alerts",
        label: "Weather alerts",
        coverage: "mixed",
        source: "NWS and OMNIwx global forecast outlooks",
        endpoint: "/api/alerts/global",
        ttlSeconds: GLOBAL_ALERTS_TTL_SECONDS,
        staleSeconds: GLOBAL_ALERTS_STALE_SECONDS,
      },
      {
        id: "nws-desk",
        label: "NWS Desk",
        coverage: "us-only",
        source: "NOAA/NWS AFD and HWO text products",
        endpoint: "/api/nws/desk",
        ttlSeconds: NWS_DESK_TTL_SECONDS,
        staleSeconds: NWS_DESK_STALE_SECONDS,
      },
      {
        id: "nws-storm-reports",
        label: "Local storm reports",
        coverage: "us-only",
        source: "NOAA/NWS LSR text products",
        endpoint: "/api/nws/storm-reports",
        ttlSeconds: NWS_STORM_REPORTS_TTL_SECONDS,
        staleSeconds: NWS_STORM_REPORTS_STALE_SECONDS,
      },
      {
        id: "space-weather",
        label: "Space weather",
        coverage: "global",
        source: "NOAA SWPC and NASA DONKI",
        endpoint: "/api/space-weather/summary",
        ttlSeconds: SPACE_WEATHER_TTL_SECONDS,
        staleSeconds: SPACE_WEATHER_STALE_SECONDS,
      },
      {
        id: "water-stations",
        label: "Water stations",
        coverage: "us-only",
        source: "USGS OGC/IV",
        endpoint: "/api/usgs/water-stations",
        ttlSeconds: USGS_WATER_STATIONS_TTL_SECONDS,
        staleSeconds: USGS_WATER_STATIONS_STALE_SECONDS,
      },
    ],
  };
}

function buildMarineSourcesPayload(): MarineSourcesResponse {
  return {
    ok: true,
    version: MARINE_SOURCES_VERSION,
    generatedAt: new Date().toISOString(),
    sources: [
      {
        id: "official-nws",
        label: "NOAA/NWS marine forecast zones",
        countryOrRegion: "United States and adjacent waters",
        agency: "NOAA / National Weather Service",
        status: "active",
        boundarySource: "official-nws",
        endpoint: "/api/marine/areas",
        notes: ["Coastal, offshore, and high-seas GIS polygons are preferred where the NWS reference service returns geometry."],
      },
      {
        id: "official-eccc",
        label: "ECCC/MSC marine forecast zones",
        countryOrRegion: "Canada",
        agency: "Environment and Climate Change Canada / Meteorological Service of Canada",
        status: "active",
        boundarySource: "official-eccc",
        endpoint: "/api/marine/areas",
        notes: ["Marine Standard Forecast Zones are queried from the official GeoMet OGC API."],
      },
      {
        id: "official-bom",
        label: "BoM marine forecast zones",
        countryOrRegion: "Australia",
        agency: "Australian Bureau of Meteorology",
        status: "active",
        boundarySource: "official-bom",
        endpoint: "/api/marine/areas",
        notes: ["Generated from BoM public spatial dataset IDM00003 and served as official map geometry."],
      },
      {
        id: "official-metoffice",
        label: "UK shipping forecast sea areas",
        countryOrRegion: "United Kingdom and nearby waters",
        agency: "Met Office",
        status: "active",
        boundarySource: "official-metoffice",
        endpoint: "/api/marine/areas",
        notes: ["Shipping forecast polygons are derived from the official Met Office Fact Sheet 8 coordinate table and simplified for mobile map display."],
      },
      {
        id: "candidate-smn-semar",
        label: "Mexico marine forecast areas",
        countryOrRegion: "Mexico",
        agency: "SMN / SEMAR",
        status: "candidate",
        notes: ["Prioritize official coastal/offshore geometry if available; otherwise use model points and official bulletin links without drawn forecast zones."],
      },
      {
        id: "open-meteo-marine",
        label: "Open-Meteo Marine model grid",
        countryOrRegion: "Global ocean",
        agency: "Open-Meteo",
        status: "model-only",
        notes: ["Use for sampled wave, wind, sea temperature, current, and sea-level conditions. Do not present model points as official forecast zones."],
      },
      {
        id: "wmo-metarea",
        label: "WMO/IMO METAREA bulletins",
        countryOrRegion: "Global high seas",
        agency: "WMO / IMO national issuing services",
        status: "context-only",
        boundarySource: "metarea-context",
        notes: ["Use for high-seas bulletin context only. METAREA polygons are intentionally excluded from the default marine map."],
      },
    ],
  };
}

// Sky grid specific knobs
const OPEN_METEO_SKYGRID_TIMEOUT_MS = 6500;
const SKYGRID_PRIMARY_BATCH_SIZE = 16;
const SKYGRID_FALLBACK_BATCH_SIZE = 8;
const SKYGRID_MIN_USABLE_POINTS = 1;

/* =============================================================================
 * Generic helpers
 * ============================================================================= */

function toOpenMeteoUrlCurrentFallback(lat: number, lon: number, units: Units) {
  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";

  const hourly = [
    "temperature_2m",
    "apparent_temperature",
    "dew_point_2m",
    "relative_humidity_2m",
    "weather_code",
    "is_day",
    "cloud_cover",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
    "pressure_msl",
    "visibility",
  ].join(",");

  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_days=2` +
    `&temperature_unit=${encodeURIComponent(temperatureUnit)}` +
    `&wind_speed_unit=${encodeURIComponent(windUnit)}` +
    `&timezone=auto`
  );
}

type OpenMeteoHourlyFallbackResponse = {
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    apparent_temperature?: Array<number | null>;
    dew_point_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    weather_code?: Array<number | null>;
    cloud_cover?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
    pressure_msl?: Array<number | null>;
    visibility?: Array<number | null>;
  };
};

function pickClosestHourlyIndex(times: string[] | undefined) {
  if (!times?.length) return -1;

  const now = Date.now();
  let bestIdx = 0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < times.length; i++) {
    const ms = new Date(times[i]).getTime();
    if (!Number.isFinite(ms)) continue;
    const diff = Math.abs(ms - now);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  return bestIdx;
}

function currentJsonResponse(payload: CurrentResponse, provider: CurrentResponse["source"]) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "X-Omni-Weather-Provider": provider,
    },
  });
}

function currentFromHourlyPayload(
  hourly: OpenMeteoHourlyFallbackResponse["hourly"] | undefined,
  units: Units,
): CurrentResponse | null {
  const h = hourly ?? {};
  const idx = pickClosestHourlyIndex(h.time);
  if (idx < 0) return null;

  const at = <T,>(arr: Array<T | null> | undefined, i: number): T | null =>
    Array.isArray(arr) && i >= 0 && i < arr.length ? (arr[i] ?? null) : null;

  return {
    ok: true,
    source: "open-meteo",
    time: Array.isArray(h.time) ? h.time[idx] ?? null : null,
    units,
    temp: at(h.temperature_2m, idx),
    feels: at(h.apparent_temperature, idx),
    dewPoint: at(h.dew_point_2m, idx),
    humidityPct: at(h.relative_humidity_2m, idx),
    cloudCoverPct: at(h.cloud_cover, idx),
    wind: at(h.wind_speed_10m, idx),
    windGust: at(h.wind_gusts_10m, idx),
    windDir: at(h.wind_direction_10m, idx),
    pressureMb: at(h.pressure_msl, idx),
    weatherCode: at(h.weather_code, idx),
  };
}

function hasUsableCurrentPayload(payload: CurrentResponse) {
  return (
    payload.temp != null ||
    payload.feels != null ||
    payload.dewPoint != null ||
    payload.humidityPct != null ||
    payload.cloudCoverPct != null ||
    payload.wind != null ||
    payload.windGust != null ||
    payload.pressureMb != null ||
    payload.weatherCode != null
  );
}

function isLikelyNwsCoveredPoint(lat: number, lon: number) {
  return lat >= 14 && lat <= 72 && lon >= -180 && lon <= -64;
}

function nwsValueUnit(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  return safeNum((value as { value?: unknown }).value);
}

async function fetchNwsCurrentPayload(lat: number, lon: number, units: Units): Promise<CurrentResponse> {
  if (!isLikelyNwsCoveredPoint(lat, lon)) {
    throw new Error("NWS fallback skipped outside likely coverage");
  }

  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const pointsUrl = `https://api.weather.gov/points/${encodeURIComponent(String(lat))},${encodeURIComponent(String(lon))}`;
  const points = await fetchJsonWithTimeout(pointsUrl, OPEN_METEO_TIMEOUT_MS, headers);
  const stationsUrl = typeof points?.properties?.observationStations === "string" ? points.properties.observationStations : null;
  if (!stationsUrl) throw new Error("NWS points response missing observation stations");

  const stations = await fetchJsonWithTimeout(stationsUrl, OPEN_METEO_TIMEOUT_MS, headers);
  const stationUrl =
    (Array.isArray(stations?.features) && typeof stations.features[0]?.id === "string" ? stations.features[0].id : null) ??
    (Array.isArray(stations?.observationStations) && typeof stations.observationStations[0] === "string"
      ? stations.observationStations[0]
      : null);
  if (!stationUrl) throw new Error("NWS station list was empty");

  const latest = await fetchJsonWithTimeout(`${stationUrl.replace(/\/+$/, "")}/observations/latest`, OPEN_METEO_TIMEOUT_MS, headers);
  const props = latest?.properties ?? {};

  const tempC = nwsValueUnit(props.temperature);
  const heatIndexC = nwsValueUnit(props.heatIndex);
  const windChillC = nwsValueUnit(props.windChill);
  const dewPointC = nwsValueUnit(props.dewpoint);
  const pressurePa = nwsValueUnit(props.barometricPressure);
  const payload: CurrentResponse = {
    ok: true,
    source: "nws",
    time: typeof props.timestamp === "string" ? props.timestamp : null,
    units,
    temp: tempForUnits(tempC, units),
    feels: tempForUnits(heatIndexC ?? windChillC ?? tempC, units),
    dewPoint: tempForUnits(dewPointC, units),
    humidityPct: roundWeatherValue(nwsValueUnit(props.relativeHumidity)),
    cloudCoverPct: null,
    wind: windForUnits(nwsWindMps(props.windSpeed), units),
    windGust: windForUnits(nwsWindMps(props.windGust), units),
    windDir: roundWeatherValue(nwsValueUnit(props.windDirection), 0),
    pressureMb: pressurePa == null ? null : roundWeatherValue(pressurePa / 100),
    weatherCode: null,
  };

  if (!hasUsableCurrentPayload(payload)) throw new Error("NWS returned no usable current weather");
  return payload;
}

function metNorwaySymbolToWmo(symbol: unknown): number | null {
  const s = String(symbol ?? "").toLowerCase();
  if (!s) return null;
  if (s.includes("thunder")) return 95;
  if (s.includes("fog")) return 45;
  if (s.includes("heavysnow")) return 75;
  if (s.includes("lightsnow")) return 71;
  if (s.includes("snow")) return 73;
  if (s.includes("heavysleet")) return 67;
  if (s.includes("sleet")) return 66;
  if (s.includes("heavyrainshowers")) return 82;
  if (s.includes("lightrainshowers")) return 80;
  if (s.includes("rainshowers")) return 81;
  if (s.includes("heavyrain")) return 65;
  if (s.includes("lightrain")) return 61;
  if (s.includes("rain")) return 63;
  if (s.includes("cloudy")) return 3;
  if (s.includes("partlycloudy")) return 2;
  if (s.includes("fair")) return 1;
  if (s.includes("clearsky")) return 0;
  return null;
}

async function fetchMetNorwayCurrentPayload(lat: number, lon: number, units: Units): Promise<CurrentResponse> {
  const url =
    `https://api.met.no/weatherapi/locationforecast/2.0/compact` +
    `?lat=${encodeURIComponent(String(lat))}` +
    `&lon=${encodeURIComponent(String(lon))}`;
  const json = await fetchJsonWithTimeout(url, OPEN_METEO_TIMEOUT_MS, { "User-Agent": WEATHER_FALLBACK_USER_AGENT });
  const series = Array.isArray(json?.properties?.timeseries) ? json.properties.timeseries : [];
  if (!series.length) throw new Error("MET Norway returned no timeseries");

  const now = Date.now();
  let best = series[0];
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const item of series) {
    const t = new Date(String(item?.time ?? "")).getTime();
    if (!Number.isFinite(t)) continue;
    const diff = Math.abs(t - now);
    if (diff < bestDiff) {
      best = item;
      bestDiff = diff;
    }
  }

  const details = best?.data?.instant?.details ?? {};
  const summary =
    best?.data?.next_1_hours?.summary?.symbol_code ??
    best?.data?.next_6_hours?.summary?.symbol_code ??
    best?.data?.next_12_hours?.summary?.symbol_code;
  const tempC = safeNum(details.air_temperature);
  const payload: CurrentResponse = {
    ok: true,
    source: "met-norway",
    time: typeof best?.time === "string" ? best.time : null,
    units,
    temp: tempForUnits(tempC, units),
    feels: tempForUnits(tempC, units),
    dewPoint: tempForUnits(safeNum(details.dew_point_temperature), units),
    humidityPct: roundWeatherValue(safeNum(details.relative_humidity)),
    cloudCoverPct: roundWeatherValue(safeNum(details.cloud_area_fraction)),
    wind: windForUnits(safeNum(details.wind_speed), units),
    windGust: windForUnits(safeNum(details.wind_speed_of_gust), units),
    windDir: roundWeatherValue(safeNum(details.wind_from_direction), 0),
    pressureMb: roundWeatherValue(safeNum(details.air_pressure_at_sea_level)),
    weatherCode: metNorwaySymbolToWmo(summary),
  };

  if (!hasUsableCurrentPayload(payload)) throw new Error("MET Norway returned no usable current weather");
  return payload;
}

function isWeatherGovAlertLikelySupportedPoint(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  const inBox = (minLat: number, maxLat: number, minLon: number, maxLon: number) =>
    lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon;
  return (
    inBox(24, 50, -125, -66) ||
    inBox(51, 72, -170, -129) ||
    inBox(18, 23, -161, -154) ||
    inBox(17, 19, -68, -64) ||
    inBox(13, 21, 144, 146) ||
    inBox(-15, -13, -171, -168)
  );
}

function cleanAlertText(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s || undefined;
}

function safeIsoString(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function buildAlertFullText(parts: Array<string | undefined>) {
  const clean = parts.map(cleanAlertText).filter(Boolean) as string[];
  return clean.length ? clean.join("\n\n") : undefined;
}

function alertSeverityScore(a: GlobalAlert) {
  const sev = String(a.severity ?? "").toLowerCase();
  const event = String(a.event ?? "").toLowerCase();
  if (sev === "extreme" || event.includes("extreme")) return 5;
  if (sev === "severe" || event.includes("warning")) return 4;
  if (sev === "moderate" || event.includes("watch")) return 3;
  if (sev === "minor" || event.includes("advisory")) return 2;
  return 1;
}

function pickPrimaryGlobalAlert(alerts: GlobalAlert[]): GlobalAlert | null {
  if (!alerts.length) return null;
  return [...alerts].sort((a, b) => {
    const s = alertSeverityScore(b) - alertSeverityScore(a);
    if (s !== 0) return s;
    const aEnd = new Date(a.ends ?? a.expires ?? "").getTime();
    const bEnd = new Date(b.ends ?? b.expires ?? "").getTime();
    return (Number.isFinite(aEnd) ? aEnd : Number.POSITIVE_INFINITY) - (Number.isFinite(bEnd) ? bEnd : Number.POSITIVE_INFINITY);
  })[0] ?? null;
}

async function fetchWeatherGovPointAlerts(lat: number, lon: number): Promise<GlobalAlert[]> {
  if (!isWeatherGovAlertLikelySupportedPoint(lat, lon)) return [];
  const u = new URL("https://api.weather.gov/alerts/active");
  u.searchParams.set("point", `${lat},${lon}`);
  const json = await fetchJsonWithTimeout(u.toString(), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/geo+json",
  });
  const features = Array.isArray(json?.features) ? json.features : [];
  return features
    .map((f: any, idx: number): GlobalAlert | null => {
      const p = f?.properties ?? {};
      const event = cleanAlertText(p.event) ?? "Weather Alert";
      const headline = cleanAlertText(p.headline);
      const description = cleanAlertText(p.description);
      const instruction = cleanAlertText(p.instruction);
      const note = cleanAlertText(p.note);
      return {
        id: String(f?.id ?? p?.id ?? `weather-gov-${event}-${p?.sent ?? idx}`),
        event,
        headline,
        severity: cleanAlertText(p.severity),
        urgency: cleanAlertText(p.urgency),
        certainty: cleanAlertText(p.certainty),
        effective: safeIsoString(p.effective),
        onset: safeIsoString(p.onset),
        ends: safeIsoString(p.ends),
        expires: safeIsoString(p.expires),
        areaDesc: cleanAlertText(p.areaDesc),
        description,
        instruction,
        note,
        fullText: buildAlertFullText([headline, description, instruction ? `Instructions: ${instruction}` : undefined, note ? `Note: ${note}` : undefined]),
        sent: safeIsoString(p.sent),
        senderName: cleanAlertText(p.senderName) ?? "National Weather Service",
        status: cleanAlertText(p.status),
        messageType: cleanAlertText(p.messageType),
        references: Array.isArray(p.references)
          ? p.references.map((reference: any) => ({
              id: typeof reference?.identifier === "string" ? reference.identifier : typeof reference?.["@id"] === "string" ? reference["@id"] : null,
              sent: safeIsoString(reference?.sent),
            }))
          : [],
        source: "weather.gov",
        derived: false,
      };
    })
    .filter(Boolean) as GlobalAlert[];
}

type OpenMeteoHazardHourlyResponse = {
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    apparent_temperature?: Array<number | null>;
    precipitation?: Array<number | null>;
    rain?: Array<number | null>;
    showers?: Array<number | null>;
    snowfall?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
};

function toOpenMeteoHazardsUrl(lat: number, lon: number, units: Units) {
  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";
  const precipUnit = units === "imperial" ? "inch" : "mm";
  const hourly = [
    "temperature_2m",
    "apparent_temperature",
    "precipitation",
    "rain",
    "showers",
    "snowfall",
    "precipitation_probability",
    "wind_speed_10m",
    "wind_gusts_10m",
    "weather_code",
  ].join(",");
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_days=2` +
    `&temperature_unit=${encodeURIComponent(temperatureUnit)}` +
    `&wind_speed_unit=${encodeURIComponent(windUnit)}` +
    `&precipitation_unit=${encodeURIComponent(precipUnit)}` +
    `&timezone=auto`
  );
}

function toOpenMeteoUrlCurrentFallbackMulti(lats: string[], lons: string[], units: Units) {
  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";

  const hourly = [
    "temperature_2m",
    "apparent_temperature",
    "dew_point_2m",
    "relative_humidity_2m",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
    "pressure_msl",
  ].join(",");

  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lats.join(","))}` +
    `&longitude=${encodeURIComponent(lons.join(","))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_days=1` +
    `&temperature_unit=${encodeURIComponent(temperatureUnit)}` +
    `&wind_speed_unit=${encodeURIComponent(windUnit)}` +
    `&timezone=auto`
  );
}

function formatHazardValue(value: number, unitText: string, digits = 0) {
  return `${value.toFixed(digits)} ${unitText}`;
}

function maxHourly(values: Array<number | null> | undefined) {
  const nums = (values ?? []).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return nums.length ? Math.max(...nums) : null;
}

function minHourly(values: Array<number | null> | undefined) {
  const nums = (values ?? []).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return nums.length ? Math.min(...nums) : null;
}

function sumHourly(values: Array<number | null> | undefined): number {
  return (values ?? []).reduce<number>((sum, v) => sum + (typeof v === "number" && Number.isFinite(v) ? v : 0), 0);
}

function hasThunderCode(values: Array<number | null> | undefined) {
  return (values ?? []).some((v) => typeof v === "number" && v >= 95 && v <= 99);
}

async function fetchOpenMeteoDerivedAlerts(lat: number, lon: number, units: Units): Promise<GlobalAlert[]> {
  const json = (await fetchJsonWithTimeout(toOpenMeteoHazardsUrl(lat, lon, units), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  })) as OpenMeteoHazardHourlyResponse;
  const h = json?.hourly ?? {};
  const times = Array.isArray(h.time) ? h.time : [];
  const starts = times[0] ? safeIsoString(times[0]) : new Date().toISOString();
  const ends = times.length ? safeIsoString(times[times.length - 1]) : null;
  const tempUnit = units === "imperial" ? "F" : "C";
  const windUnit = units === "imperial" ? "mph" : "km/h";
  const precipUnit = units === "imperial" ? "in" : "mm";
  const alerts: GlobalAlert[] = [];
  const push = (id: string, event: string, severity: string, headline: string, description: string) => {
    alerts.push({
      id: `open-meteo-${id}-${lat.toFixed(3)}-${lon.toFixed(3)}`,
      event,
      headline,
      severity,
      urgency: "Expected",
      certainty: "Likely",
      effective: starts,
      onset: starts,
      ends,
      expires: ends,
      areaDesc: "Selected location",
      description,
      fullText: description,
      sent: new Date().toISOString(),
      senderName: "OMNIwx global forecast outlook",
      source: "open-meteo",
      derived: true,
    });
  };

  const maxFeels = maxHourly(h.apparent_temperature ?? h.temperature_2m);
  const minTemp = minHourly(h.temperature_2m);
  const maxGust = maxHourly(h.wind_gusts_10m ?? h.wind_speed_10m);
  const precipTotal = sumHourly(h.precipitation);
  const snowTotal = sumHourly(h.snowfall);
  const maxPrecipProb = maxHourly(h.precipitation_probability);
  const thunder = hasThunderCode(h.weather_code);

  if (maxFeels != null && maxFeels >= (units === "imperial" ? 105 : 40.5)) {
    push(
      "heat",
      "Extreme Heat Outlook",
      maxFeels >= (units === "imperial" ? 115 : 46) ? "Severe" : "Moderate",
      `Forecast heat index near ${formatHazardValue(maxFeels, `°${tempUnit}`)}.`,
      "Global forecast guidance shows potentially dangerous heat near this location over the next 48 hours.",
    );
  }

  if (minTemp != null && minTemp <= (units === "imperial" ? 0 : -18)) {
    push(
      "cold",
      "Extreme Cold Outlook",
      minTemp <= (units === "imperial" ? -20 : -29) ? "Severe" : "Moderate",
      `Forecast temperature near ${formatHazardValue(minTemp, `°${tempUnit}`)}.`,
      "Global forecast guidance shows potentially dangerous cold near this location over the next 48 hours.",
    );
  }

  if (maxGust != null && maxGust >= (units === "imperial" ? 45 : 72)) {
    push(
      "wind",
      "High Wind Outlook",
      maxGust >= (units === "imperial" ? 58 : 93) ? "Severe" : "Moderate",
      `Forecast gusts near ${formatHazardValue(maxGust, windUnit)}.`,
      "Global forecast guidance shows strong wind gust potential near this location over the next 48 hours.",
    );
  }

  if (precipTotal >= (units === "imperial" ? 2 : 50) || (maxPrecipProb ?? 0) >= 85 && precipTotal >= (units === "imperial" ? 1 : 25)) {
    push(
      "rain",
      "Heavy Rain Outlook",
      precipTotal >= (units === "imperial" ? 4 : 100) ? "Severe" : "Moderate",
      `Forecast precipitation near ${formatHazardValue(precipTotal, precipUnit, units === "imperial" ? 2 : 0)}.`,
      "Global forecast guidance shows heavy precipitation potential near this location over the next 48 hours.",
    );
  }

  if (snowTotal >= (units === "imperial" ? 4 : 10)) {
    push(
      "snow",
      "Heavy Snow Outlook",
      snowTotal >= (units === "imperial" ? 10 : 25) ? "Severe" : "Moderate",
      `Forecast snowfall near ${formatHazardValue(snowTotal, precipUnit, units === "imperial" ? 1 : 0)}.`,
      "Global forecast guidance shows accumulating snow potential near this location over the next 48 hours.",
    );
  }

  if (thunder) {
    push(
      "thunder",
      "Thunderstorm Outlook",
      "Minor",
      "Thunderstorms appear in the global forecast.",
      "Global forecast guidance shows thunderstorm potential near this location over the next 48 hours.",
    );
  }

  return alerts;
}

async function buildGlobalAlertsPayload(lat: number, lon: number, units: Units): Promise<GlobalAlertsResponse> {
  const [officialResult, derivedResult] = await Promise.allSettled([
    fetchWeatherGovPointAlerts(lat, lon),
    fetchOpenMeteoDerivedAlerts(lat, lon, units),
  ]);
  const official = officialResult.status === "fulfilled" ? officialResult.value : [];
  const derived = derivedResult.status === "fulfilled" ? derivedResult.value : [];
  const alerts = [...official, ...derived].sort((a, b) => alertSeverityScore(b) - alertSeverityScore(a));
  const officialCount = official.length;
  const derivedCount = derived.length;
  return {
    ok: true,
    lat,
    lon,
    alerts,
    primary: pickPrimaryGlobalAlert(alerts),
    officialCount,
    derivedCount,
    updatedAt: new Date().toISOString(),
    source: officialCount && derivedCount ? "mixed" : officialCount ? "weather.gov" : "open-meteo",
  };
}

function toOpenMeteoMarineUrl(lat: number, lon: number) {
  const hourly = [
    "wave_height",
    "wave_direction",
    "wave_period",
    "sea_surface_temperature",
    "ocean_current_velocity",
    "ocean_current_direction",
    "sea_level_height_msl",
  ].join(",");
  return (
    `https://marine-api.open-meteo.com/v1/marine` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_days=1` +
    `&wind_speed_unit=ms` +
    `&timezone=GMT`
  );
}

function toOpenMeteoMarineWindFallbackUrl(lat: number, lon: number) {
  const hourly = ["wind_speed_10m", "wind_gusts_10m", "wind_direction_10m"].join(",");
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_days=1` +
    `&wind_speed_unit=ms` +
    `&timezone=GMT`
  );
}

function pickClosestMarineHourlyIndex(times: unknown): number {
  if (!Array.isArray(times) || !times.length) return -1;
  const now = Date.now();
  let bestIdx = -1;
  let bestDelta = Number.POSITIVE_INFINITY;
  times.forEach((time, idx) => {
    if (typeof time !== "string") return;
    const t = new Date(time).getTime();
    if (!Number.isFinite(t)) return;
    const delta = Math.abs(t - now);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

async function buildMarineConditionsPayload(lat: number, lon: number): Promise<MarineConditionsResponse> {
  const json = await fetchJsonWithTimeout(toOpenMeteoMarineUrl(lat, lon), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const hourly = json?.hourly ?? {};
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  const idx = pickClosestMarineHourlyIndex(times);
  const get = (arr: unknown): number | null => {
    if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return null;
    if (arr[idx] == null) return null;
    const n = Number(arr[idx]);
    return Number.isFinite(n) ? n : null;
  };
  const waveHeightM = get(hourly.wave_height);
  const wavePeriodS = get(hourly.wave_period);
  const waveDirectionDeg = get(hourly.wave_direction);
  let windSpeedMs = get(hourly.wind_speed_10m);
  let windGustMs = get(hourly.wind_gusts_10m);
  let windDirectionDeg = get(hourly.wind_direction_10m);
  const seaSurfaceTempC = get(hourly.sea_surface_temperature);
  const oceanCurrentMs = get(hourly.ocean_current_velocity);
  const oceanCurrentDirectionDeg = get(hourly.ocean_current_direction);
  const seaLevelHeightMslM = get(hourly.sea_level_height_msl);

  if (windSpeedMs == null) {
    try {
      const windJson = await fetchJsonWithTimeout(toOpenMeteoMarineWindFallbackUrl(lat, lon), OPEN_METEO_TIMEOUT_MS, {
        "User-Agent": WEATHER_FALLBACK_USER_AGENT,
      });
      const windHourly = windJson?.hourly ?? {};
      const windTimes = Array.isArray(windHourly?.time) ? windHourly.time : [];
      const windIdx = windTimes.indexOf(times[idx]);
      const getWind = (arr: unknown): number | null => {
        if (!Array.isArray(arr) || windIdx < 0 || windIdx >= arr.length) return null;
        if (arr[windIdx] == null) return null;
        const n = Number(arr[windIdx]);
        return Number.isFinite(n) ? n : null;
      };
      windSpeedMs = getWind(windHourly.wind_speed_10m);
      windGustMs = getWind(windHourly.wind_gusts_10m);
      windDirectionDeg = getWind(windHourly.wind_direction_10m);
    } catch {
      // Wave/SST/current data is still useful if the atmospheric fallback is unavailable.
    }
  }
  const validAt = idx >= 0 && typeof times[idx] === "string" ? safeIsoString(times[idx]) : null;
  const hasAny =
    waveHeightM != null ||
    wavePeriodS != null ||
    waveDirectionDeg != null ||
    windSpeedMs != null ||
    windGustMs != null ||
    windDirectionDeg != null ||
    seaSurfaceTempC != null ||
    oceanCurrentMs != null ||
    oceanCurrentDirectionDeg != null ||
    seaLevelHeightMslM != null;

  return {
    ok: true,
    lat,
    lon,
    conditions: hasAny
      ? {
          significantWaveHeightM: waveHeightM,
          // `wave_height` is total significant wave height, not primary swell.
          // Keep swell unavailable until the upstream request supplies its own
          // `swell_wave_*` component fields.
          primarySwellHeightM: null,
          primarySwellPeriodS: null,
          primarySwellDirectionDeg: null,
          windSpeedKts: windSpeedMs != null ? windSpeedMs * MS_TO_KTS : null,
          windGustKts: windGustMs != null ? windGustMs * MS_TO_KTS : null,
          windDirectionDeg,
          seaSurfaceTempC,
          visibilityNm: null,
          pressureHpa: null,
          oceanCurrentKts: oceanCurrentMs != null ? oceanCurrentMs * MS_TO_KTS : null,
          oceanCurrentDirectionDeg,
          seaLevelHeightMslM,
          validAt,
          modelSource: "Open-Meteo Marine",
        }
      : null,
    generatedAt: new Date().toISOString(),
  };
}

const MARINE_EXTREME_POINTS: MarineExtremePoint[] = [
  { id: "north-atlantic", name: "North Atlantic Open Waters", region: "North Atlantic", lat: 45, lon: -35 },
  { id: "north-sea", name: "North Sea", region: "Northern Europe", lat: 56.8, lon: 2.5 },
  { id: "mediterranean", name: "Mediterranean Sea", region: "Mediterranean", lat: 38, lon: 15 },
  { id: "caribbean", name: "Caribbean Sea", region: "Caribbean", lat: 16.5, lon: -73 },
  { id: "gulf-of-mexico", name: "Gulf of Mexico", region: "Gulf of Mexico", lat: 26.5, lon: -90 },
  { id: "nw-pacific", name: "Northwest Pacific Open Waters", region: "North Pacific", lat: 35, lon: 160 },
  { id: "ne-pacific", name: "Northeast Pacific Open Waters", region: "North Pacific", lat: 42, lon: -150 },
  { id: "coral-tasman", name: "Coral and Tasman Seas", region: "Australia / New Zealand", lat: -28, lon: 160 },
  { id: "south-pacific", name: "South Pacific Open Waters", region: "South Pacific", lat: -30, lon: -125 },
  { id: "south-atlantic", name: "South Atlantic Open Waters", region: "South Atlantic", lat: -30, lon: -25 },
  { id: "indian-ocean", name: "Indian Ocean Open Waters", region: "Indian Ocean", lat: -20, lon: 80 },
  { id: "arabian-sea", name: "Arabian Sea", region: "Indian Ocean", lat: 15, lon: 64 },
  { id: "bay-of-bengal", name: "Bay of Bengal", region: "Indian Ocean", lat: 13, lon: 88 },
  { id: "southern-ocean-atlantic", name: "Southern Ocean Atlantic Sector", region: "Southern Ocean", lat: -58, lon: -20 },
  { id: "southern-ocean-indian", name: "Southern Ocean Indian Sector", region: "Southern Ocean", lat: -58, lon: 80 },
  { id: "southern-ocean-pacific", name: "Southern Ocean Pacific Sector", region: "Southern Ocean", lat: -58, lon: -140 },
];

function metareaPolygon(points: Array<[number, number]>): MarineAreaGeometry {
  const ring = points.length && (points[0][0] !== points[points.length - 1][0] || points[0][1] !== points[points.length - 1][1])
    ? [...points, points[0]]
    : points;
  return { type: "Polygon", coordinates: [ring] };
}

function metareaDatelinePolygon(west: number, south: number, east: number, north: number): MarineAreaGeometry {
  return {
    type: "MultiPolygon",
    coordinates: [
      [[[west, south], [180, south], [180, north], [west, north], [west, south]]],
      [[[-180, south], [east, south], [east, north], [-180, north], [-180, south]]],
    ],
  };
}

function metareaMultiPolygon(polygons: Array<Array<[number, number]>>): MarineAreaGeometry {
  return {
    type: "MultiPolygon",
    coordinates: polygons.map((points) => {
      const ring = points.length && (points[0][0] !== points[points.length - 1][0] || points[0][1] !== points[points.length - 1][1])
        ? [...points, points[0]]
        : points;
      return [ring];
    }),
  };
}

const GLOBAL_MARINE_AREAS: MarineAreaSummary[] = [
  {
    id: "metarea-i",
    name: "METAREA I",
    region: "North Atlantic / Northwest Europe",
    kind: "high-seas",
    center: { lat: 56, lon: -18 },
    bounds: { west: -35, south: 48, east: 20, north: 75 },
    geometry: metareaPolygon([[-35, 48.45], [20, 48.45], [20, 75], [-35, 75]]),
    sourceLabel: "Official WMO/IMO high seas forecast area · UK Met Office",
    sourceUrl: "https://weather.metoffice.gov.uk/specialist-forecasts/coast-and-sea/high-seas-forecast",
    priority: 90,
  },
  {
    id: "metarea-ii",
    name: "METAREA II",
    region: "Eastern Atlantic",
    kind: "high-seas",
    center: { lat: 23, lon: -18 },
    bounds: { west: -35, south: -6, east: 8, north: 48.45 },
    geometry: metareaPolygon([[-35, 7], [-20, 7], [-20, -6], [8, -6], [8, 48.45], [-35, 48.45]]),
    sourceLabel: "Official WMO/IMO high seas forecast area · Meteo-France",
    sourceUrl: "https://wwmiws.wmo.int/index.php/metareas/affiche/2",
    priority: 85,
  },
  {
    id: "metarea-iii",
    name: "METAREA III",
    region: "Mediterranean and Black Sea",
    kind: "high-seas",
    center: { lat: 38, lon: 18 },
    bounds: { west: -6, south: 30, east: 42, north: 47 },
    geometry: metareaPolygon([[-6, 35.8], [5, 30], [20, 30], [42, 36], [42, 47], [-6, 47]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 85,
  },
  {
    id: "metarea-iv",
    name: "METAREA IV",
    region: "Western North Atlantic",
    kind: "high-seas",
    center: { lat: 35, lon: -60 },
    bounds: { west: -98, south: 7, east: -35, north: 67 },
    geometry: metareaPolygon([[-98, 7], [-35, 7], [-35, 67], [-78, 67], [-98, 31]]),
    sourceLabel: "Official WMO/IMO high seas forecast area · United States",
    sourceUrl: "https://www.weather.gov/marine/hsmz",
    priority: 90,
  },
  {
    id: "metarea-v",
    name: "METAREA V",
    region: "Brazil / Western South Atlantic",
    kind: "high-seas",
    center: { lat: -18, lon: -32 },
    bounds: { west: -55, south: -36, east: 20, north: 7 },
    geometry: metareaPolygon([[-52, 7], [-20, 7], [-20, -35.84], [-53.75, -33.75], [-55, 4.5]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 70,
  },
  {
    id: "metarea-vi",
    name: "METAREA VI",
    region: "Southern South Atlantic",
    kind: "high-seas",
    center: { lat: -52, lon: -42 },
    bounds: { west: -70, south: -70, east: 20, north: -36 },
    geometry: metareaPolygon([[-70, -36], [20, -36], [20, -70], [-70, -70]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 65,
  },
  {
    id: "metarea-vii",
    name: "METAREA VII",
    region: "South Africa / Southeast Atlantic",
    kind: "high-seas",
    center: { lat: -35, lon: 28 },
    bounds: { west: 0, south: -55, east: 55, north: -6 },
    geometry: metareaPolygon([[0, -6], [55, -6], [55, -55], [0, -55]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 70,
  },
  {
    id: "metarea-viii-n",
    name: "METAREA VIII North",
    region: "North Indian Ocean",
    kind: "high-seas",
    center: { lat: 12, lon: 82 },
    bounds: { west: 55, south: 0, east: 100, north: 30 },
    geometry: metareaPolygon([[55, 0], [100, 0], [100, 30], [55, 30]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 80,
  },
  {
    id: "metarea-viii-s",
    name: "METAREA VIII South",
    region: "South Indian Ocean",
    kind: "high-seas",
    center: { lat: -28, lon: 80 },
    bounds: { west: 55, south: -55, east: 100, north: 0 },
    geometry: metareaPolygon([[55, -55], [100, -55], [100, 0], [55, 0]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 70,
  },
  {
    id: "metarea-ix",
    name: "METAREA IX",
    region: "Arabian Sea / Persian Gulf",
    kind: "high-seas",
    center: { lat: 18, lon: 58 },
    bounds: { west: 40, south: 5, east: 75, north: 31 },
    geometry: metareaPolygon([[40, 5], [75, 5], [75, 31], [40, 31]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 78,
  },
  {
    id: "metarea-x",
    name: "METAREA X",
    region: "Australia",
    kind: "high-seas",
    center: { lat: -24, lon: 135 },
    bounds: { west: 90, south: -55, east: 170, north: 0 },
    geometry: metareaPolygon([[80, -30], [95, -30], [95, -12], [127, -12], [127, -10], [141, -10], [141, 0], [170, 0], [170, -29], [160, -45], [160, -60], [80, -60]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 80,
  },
  {
    id: "metarea-xi",
    name: "METAREA XI",
    region: "Western North Pacific",
    kind: "high-seas",
    center: { lat: 25, lon: 140 },
    bounds: { west: 100, south: 0, east: 180, north: 60 },
    geometry: metareaPolygon([[100, 0], [180, 0], [180, 45], [138.33, 45], [135, 42.5], [130, 42.5], [120, 25], [100, 0]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 80,
  },
  {
    id: "metarea-xii",
    name: "METAREA XII",
    region: "Eastern North Pacific",
    kind: "high-seas",
    center: { lat: 28, lon: -140 },
    bounds: { west: 180, south: 0, east: -95, north: 67 },
    geometry: metareaMultiPolygon([
      [[-180, 0], [-120, 0], [-120, -3.4], [-95, -3.4], [-95, 67], [-168.97, 67], [-180, 67]],
      [[172, 53], [180, 50], [180, 67], [172, 67]],
    ]),
    sourceLabel: "Official WMO/IMO high seas forecast area · United States",
    sourceUrl: "https://wwmiws.wmo.int/index.php/metareas/display/12",
    priority: 90,
  },
  {
    id: "metarea-xiii",
    name: "METAREA XIII",
    region: "Russian Arctic / Northwest Pacific",
    kind: "high-seas",
    center: { lat: 62, lon: 150 },
    bounds: { west: 120, south: 45, east: 180, north: 82 },
    geometry: metareaPolygon([[130, 42.5], [135, 42.5], [138.33, 45], [180, 45], [180, 50], [172, 53], [180, 67], [130, 67]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 62,
  },
  {
    id: "metarea-xiv",
    name: "METAREA XIV",
    region: "New Zealand / South Pacific",
    kind: "high-seas",
    center: { lat: -35, lon: -175 },
    bounds: { west: 160, south: -60, east: -120, north: 0 },
    geometry: metareaMultiPolygon([
      [[160, -60], [180, -60], [180, 0], [170, 0], [170, -29], [160, -45]],
      [[-180, -60], [-120, -60], [-120, 0], [-180, 0]],
    ]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 70,
  },
  {
    id: "metarea-xv",
    name: "METAREA XV",
    region: "Southeast Pacific / Chile",
    kind: "high-seas",
    center: { lat: -38, lon: -90 },
    bounds: { west: -120, south: -60, east: -70, north: 0 },
    geometry: metareaPolygon([[-120, -60], [-67.27, -60], [-67.27, -55.98], [-70, -18.35], [-120, -18.35]]),
    sourceLabel: "Official WMO/IMO high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 70,
  },
  {
    id: "metarea-xvi",
    name: "METAREA XVI",
    region: "Southeast Pacific / Peru",
    kind: "high-seas",
    center: { lat: -18, lon: -95 },
    bounds: { west: -120, south: -30, east: -75, north: 5 },
    geometry: metareaPolygon([[-120, -18.35], [-70, -18.35], [-78, -3.4], [-120, -3.4]]),
    sourceLabel: "Official WMO/IMO high seas forecast area · United States",
    sourceUrl: "https://www.weather.gov/marine/hsmz",
    priority: 75,
  },
  {
    id: "metarea-xvii",
    name: "METAREA XVII",
    region: "Canadian Arctic West",
    kind: "high-seas",
    center: { lat: 74, lon: -145 },
    bounds: { west: -180, south: 60, east: -120, north: 90 },
    geometry: metareaPolygon([[-168.97, 67], [-120, 67], [-120, 90], [-168.97, 90]]),
    sourceLabel: "Official WMO/IMO Arctic high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 55,
  },
  {
    id: "metarea-xviii",
    name: "METAREA XVIII",
    region: "Canadian Arctic East",
    kind: "high-seas",
    center: { lat: 74, lon: -75 },
    bounds: { west: -120, south: 60, east: -35, north: 90 },
    geometry: metareaPolygon([[-120, 67], [-35, 67], [-35, 90], [-120, 90]]),
    sourceLabel: "Official WMO/IMO Arctic high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 55,
  },
  {
    id: "metarea-xix",
    name: "METAREA XIX",
    region: "Norwegian Arctic",
    kind: "high-seas",
    center: { lat: 74, lon: 10 },
    bounds: { west: -35, south: 60, east: 35, north: 90 },
    geometry: metareaPolygon([[-35, 65], [30, 65], [30, 90], [-35, 90]]),
    sourceLabel: "Official WMO/IMO Arctic high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 55,
  },
  {
    id: "metarea-xx",
    name: "METAREA XX",
    region: "Russian Arctic West",
    kind: "high-seas",
    center: { lat: 76, lon: 70 },
    bounds: { west: 35, south: 60, east: 125, north: 90 },
    geometry: metareaPolygon([[30, 71], [125, 71], [125, 90], [30, 90]]),
    sourceLabel: "Official WMO/IMO Arctic high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 50,
  },
  {
    id: "metarea-xxi",
    name: "METAREA XXI",
    region: "Russian Arctic East",
    kind: "high-seas",
    center: { lat: 76, lon: 155 },
    bounds: { west: 125, south: 60, east: 180, north: 90 },
    geometry: metareaPolygon([[125, 67], [180, 67], [180, 90], [125, 90]]),
    sourceLabel: "Official WMO/IMO Arctic high seas forecast area",
    sourceUrl: "https://wwmiws.wmo.int/",
    priority: 50,
  },
];

const CURATED_MARINE_FORECAST_AREAS: MarineAreaSummary[] = [
  {
    id: "curated-metarea-xii-us-canada-border-pt-st-george",
    name: "US/Canada Border to Pt St George",
    region: "METAREA XII NAVTEX coastal forecast area",
    kind: "offshore",
    center: { lat: 44.5, lon: -125.2 },
    bounds: { west: -127.8, south: 41.6, east: -123.5, north: 49.1 },
    geometry: metareaPolygon([[-127.8, 49.1], [-124.2, 49.1], [-123.5, 41.8], [-125.7, 41.6], [-127.8, 49.1]]),
    sourceLabel: "Curated from official WWMIWS / USCG NAVTEX area description",
    sourceUrl: "https://wwmiws.wmo.int/index.php/metareas/display/12",
    boundarySource: "curated",
    precision: "curated",
    officialForecastId: "metarea-xii",
    parentId: "metarea-xii",
    priority: 118,
  },
  {
    id: "curated-metarea-xii-pt-st-george-pt-piedras",
    name: "Pt St George to Pt Piedras Blancas",
    region: "METAREA XII NAVTEX coastal forecast area",
    kind: "offshore",
    center: { lat: 37.5, lon: -124.0 },
    bounds: { west: -126.6, south: 35.5, east: -121.6, north: 42.1 },
    geometry: metareaPolygon([[-126.6, 42.1], [-123.6, 41.8], [-121.6, 35.7], [-123.8, 35.5], [-126.6, 42.1]]),
    sourceLabel: "Curated from official WWMIWS / USCG NAVTEX area description",
    sourceUrl: "https://wwmiws.wmo.int/index.php/metareas/display/12",
    boundarySource: "curated",
    precision: "curated",
    officialForecastId: "metarea-xii",
    parentId: "metarea-xii",
    priority: 118,
  },
  {
    id: "curated-metarea-xii-pt-piedras-mexican-border",
    name: "Pt Piedras Blancas to Mexican Border",
    region: "METAREA XII NAVTEX coastal forecast area",
    kind: "offshore",
    center: { lat: 33.2, lon: -120.2 },
    bounds: { west: -122.9, south: 32.4, east: -117.0, north: 35.8 },
    geometry: metareaPolygon([[-122.9, 35.8], [-120.6, 35.8], [-117.0, 32.4], [-119.2, 32.4], [-122.9, 35.8]]),
    sourceLabel: "Curated from official WWMIWS / USCG NAVTEX area description",
    sourceUrl: "https://wwmiws.wmo.int/index.php/metareas/display/12",
    boundarySource: "curated",
    precision: "curated",
    officialForecastId: "metarea-xii",
    parentId: "metarea-xii",
    priority: 118,
  },
  {
    id: "curated-metarea-xii-socal-outer-waters",
    name: "Southern California Outer Waters",
    region: "METAREA XII curated offshore forecast area",
    kind: "offshore",
    center: { lat: 33.2, lon: -122.2 },
    bounds: { west: -125.2, south: 30.0, east: -118.4, north: 35.8 },
    geometry: metareaPolygon([[-125.2, 35.8], [-122.9, 35.8], [-119.2, 32.4], [-118.4, 30.0], [-124.2, 30.0], [-125.2, 35.8]]),
    sourceLabel: "Curated from official NOAA high-seas coordinate language",
    sourceUrl: "https://tgftp.nws.noaa.gov/data/forecasts/marine/high_seas/north_pacific.txt",
    boundarySource: "curated",
    precision: "curated",
    officialForecastId: "metarea-xii",
    parentId: "metarea-xii",
    priority: 114,
  },
];

function longitudeRanges(west: number, east: number): Array<[number, number]> {
  if (west <= east) return [[west, east]];
  return [
    [west, 180],
    [-180, east],
  ];
}

function marineAreaIntersects(area: MarineAreaSummary, viewport: { west: number; south: number; east: number; north: number }) {
  if (area.bounds.north < viewport.south || area.bounds.south > viewport.north) return false;
  const areaRanges = longitudeRanges(area.bounds.west, area.bounds.east);
  const viewportRanges = longitudeRanges(viewport.west, viewport.east);
  return areaRanges.some(([aw, ae]) => viewportRanges.some(([vw, ve]) => aw <= ve && ae >= vw));
}

function marineAreaDistanceScore(area: MarineAreaSummary, viewport: { west: number; south: number; east: number; north: number }) {
  const centerLat = (viewport.south + viewport.north) / 2;
  const rawCenterLon = viewport.west <= viewport.east ? (viewport.west + viewport.east) / 2 : (viewport.west + viewport.east + 360) / 2;
  const centerLon = rawCenterLon > 180 ? rawCenterLon - 360 : rawCenterLon;
  const dLat = Math.abs(area.center.lat - centerLat);
  const dLon = Math.min(Math.abs(area.center.lon - centerLon), 360 - Math.abs(area.center.lon - centerLon));
  return dLat + dLon * 0.6;
}

function geometryBounds(geometry: MarineAreaGeometry): { west: number; south: number; east: number; north: number } | null {
  const points: Array<[number, number]> = [];
  if (geometry.type === "Polygon") {
    for (const ring of geometry.coordinates) points.push(...(ring as Array<[number, number]>));
  } else {
    for (const polygon of geometry.coordinates) {
      for (const ring of polygon) points.push(...(ring as Array<[number, number]>));
    }
  }
  const usable = points.filter((point) => Number.isFinite(point?.[0]) && Number.isFinite(point?.[1]));
  if (!usable.length) return null;
  const lons = usable.map((point) => point[0]);
  const lats = usable.map((point) => point[1]);
  return {
    west: Math.min(...lons),
    south: Math.min(...lats),
    east: Math.max(...lons),
    north: Math.max(...lats),
  };
}

function marineAttrString(attrs: Record<string, any>, keys: string[]) {
  for (const key of keys) {
    const value = attrs[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function officialForecastIdForNwsMarineZone(kind: MarineAreaKind, center: { lat: number; lon: number }) {
  if (kind !== "high-seas") return undefined;
  if (center.lon <= -95 && center.lon >= -180 && center.lat >= -3.5 && center.lat <= 67.5) return "metarea-xii";
  if (center.lon <= -35 && center.lon > -98 && center.lat >= 7 && center.lat <= 67.5) return "metarea-iv";
  if (center.lon <= -70 && center.lon >= -120 && center.lat >= -30 && center.lat <= 7) return "metarea-xvi";
  return undefined;
}

function officialForecastIdForCanadianMarineZone(center: { lat: number; lon: number }) {
  if (center.lat >= 60 && center.lon <= -100) return "metarea-xvii";
  if (center.lat >= 60) return "metarea-xviii";
  if (center.lon <= -123) return "metarea-xii";
  if (center.lon >= -72) return "metarea-iv";
  return undefined;
}

async function fetchOfficialNwsMarineAreas(
  viewport: { west: number; south: number; east: number; north: number },
  zoom: number,
): Promise<MarineAreaSummary[]> {
  if (zoom < 2.6 || viewport.north < -5 || viewport.south > 75) return [];

  const layerConfigs: Array<{ id: number; kind: MarineAreaKind; label: string; priority: number; minZoom: number }> = [
    { id: 10, kind: "high-seas", label: "Official NOAA / NWS high seas polygon", priority: 132, minZoom: 2.6 },
    { id: 6, kind: "offshore", label: "Official NOAA / NWS offshore polygon", priority: 136, minZoom: 4.2 },
  ];
  const ranges = longitudeRanges(viewport.west, viewport.east);
  const offset = zoom < 4 ? 0.22 : zoom < 6 ? 0.08 : 0.035;
  const limitPerLayer = zoom < 4 ? 12 : zoom < 6 ? 28 : 48;

  const results: MarineAreaSummary[] = [];
  for (const layer of layerConfigs) {
    if (zoom < layer.minZoom) continue;
    for (const [west, east] of ranges) {
      const service = `https://mapservices.weather.noaa.gov/static/rest/services/nws_reference_maps/nws_reference_map/MapServer/${layer.id}/query`;
      const params = new URLSearchParams({
        f: "pjson",
        where: "1=1",
        geometry: `${west},${viewport.south},${east},${viewport.north}`,
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        outSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields: "objectid,id,wfo,name,location,lat,lon,url",
        returnGeometry: "true",
        maxAllowableOffset: String(offset),
        resultRecordCount: String(limitPerLayer),
      });

      try {
        const json = await fetchJsonWithTimeout(`${service}?${params.toString()}`, 8500, {
          "User-Agent": WEATHER_FALLBACK_USER_AGENT,
        });
        const features = Array.isArray(json?.features) ? json.features : [];
        for (const feature of features) {
          const attrs = (feature?.attributes ?? {}) as Record<string, any>;
          const geometry = arcGisGeometryToSimpleGeoJson(feature?.geometry) as MarineAreaGeometry | null;
          if (!geometry) continue;

          const id = marineAttrString(attrs, ["id", "ID", "zone", "ZONE"]);
          const name = marineAttrString(attrs, ["name", "NAME", "location", "LOCATION"]) ?? "NWS marine forecast zone";
          const lon = Number(attrs.lon ?? attrs.LON);
          const lat = Number(attrs.lat ?? attrs.LAT);
          const bounds = geometryBounds(geometry);
          if (!id || !bounds) continue;
          const center = {
            lat: Number.isFinite(lat) ? lat : (bounds.south + bounds.north) / 2,
            lon: Number.isFinite(lon) ? lon : (bounds.west + bounds.east) / 2,
          };
          const sourceUrl = marineAttrString(attrs, ["zoneurl", "url", "URL"]) ?? undefined;
          const officialForecastId = officialForecastIdForNwsMarineZone(layer.kind, center);

          results.push({
            id: `nws-${layer.kind}-${id}`.toLowerCase(),
            name,
            region: id,
            kind: layer.kind,
            center,
            bounds,
            geometry,
            sourceLabel: layer.label,
            sourceUrl,
            boundarySource: "official-nws",
            precision: "official",
            officialForecastId,
            parentId: officialForecastId,
            priority: layer.priority,
          });
        }
      } catch {
        // Keep curated METAREA context available if the NOAA reference service is slow.
      }
    }
  }

  return [...new Map(results.map((area) => [area.id, area] as const)).values()];
}

async function fetchOfficialEcccMarineAreas(
  viewport: { west: number; south: number; east: number; north: number },
  zoom: number,
): Promise<MarineAreaSummary[]> {
  if (zoom < 3.2 || viewport.north < 39 || viewport.south > 84) return [];

  const ranges = longitudeRanges(viewport.west, viewport.east);
  const limitPerRange = zoom < 5 ? 35 : zoom < 7 ? 80 : 140;
  const results: MarineAreaSummary[] = [];

  for (const [west, east] of ranges) {
    if (east < -142 || west > -40) continue;

    const params = new URLSearchParams({
      f: "json",
      lang: "en",
      limit: String(limitPerRange),
      bbox: `${west},${viewport.south},${east},${viewport.north}`,
    });
    const requestUrl = `https://api.weather.gc.ca/collections/marine-standard-forecast-zones/items?${params.toString()}`;

    try {
      const json = await fetchJsonWithTimeout(requestUrl, 8500, {
        accept: "application/geo+json, application/json",
        "User-Agent": WEATHER_FALLBACK_USER_AGENT,
      });
      const features = Array.isArray(json?.features) ? json.features : [];

      for (const feature of features) {
        const props = (feature?.properties ?? {}) as Record<string, any>;
        const geometry = feature?.geometry as MarineAreaGeometry | undefined;
        if (!geometry || (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")) continue;

        const bounds = geometryBounds(geometry);
        if (!bounds) continue;

        const featureId = marineAttrString(props, ["FEATURE_ID", "feature_id", "id"]) ?? marineAttrString(props, ["CLC"]);
        const clc = marineAttrString(props, ["CLC"]);
        const name = marineAttrString(props, ["NAME", "name"]) ?? "ECCC marine forecast zone";
        const waterKind = marineAttrString(props, ["KIND"]);
        if (waterKind && waterKind.toLowerCase() !== "water") continue;

        const lat = Number(props.LAT_DD ?? props.lat);
        const lon = Number(props.LON_DD ?? props.lon);
        const center = {
          lat: Number.isFinite(lat) ? lat : (bounds.south + bounds.north) / 2,
          lon: Number.isFinite(lon) ? lon : (bounds.west + bounds.east) / 2,
        };
        const officialForecastId = officialForecastIdForCanadianMarineZone(center);
        const stableId = String(featureId ?? clc ?? name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

        if (!stableId) continue;

        results.push({
          id: `eccc-marine-${stableId}`,
          name,
          region: clc ? `ECCC ${clc}` : "ECCC marine forecast zone",
          kind: center.lat >= 60 ? "offshore" : "coastal",
          center,
          bounds,
          geometry,
          sourceLabel: "Official ECCC / MSC marine forecast zone",
          sourceUrl: "https://api.weather.gc.ca/collections/marine-standard-forecast-zones",
          boundarySource: "official-eccc",
          precision: "official",
          officialForecastId,
          parentId: officialForecastId,
          priority: 134,
        });
      }
    } catch {
      // Keep the global METAREA layer available if the Canadian OGC API is slow.
    }
  }

  return [...new Map(results.map((area) => [area.id, area] as const)).values()];
}

function fetchOfficialBomMarineAreas(
  viewport: { west: number; south: number; east: number; north: number },
  zoom: number,
): MarineAreaSummary[] {
  if (zoom < 3.2 || viewport.north < -45 || viewport.south > -5) return [];

  return BOM_MARINE_ZONES.map((zone) => {
    const zoneType = String(zone.zoneType ?? "").toLowerCase();
    const kind: MarineAreaKind = zoneType.includes("offshore") ? "offshore" : "coastal";
    const regionParts = [zone.state, zone.zoneType, zone.pointA && zone.pointB ? `${zone.pointA} to ${zone.pointB}` : null].filter(Boolean);
    return {
      id: zone.id,
      name: zone.name,
      region: regionParts.join(" - ") || "Australian marine forecast zone",
      kind,
      center: zone.center,
      bounds: zone.bounds,
      geometry: zone.geometry as unknown as MarineAreaGeometry,
      sourceLabel: "Official Bureau of Meteorology marine forecast zone",
      sourceUrl: "ftp://ftp.bom.gov.au/anon/home/adfd/spatial/IDM00003.*",
      boundarySource: "official-bom",
      precision: "official",
      officialForecastId: "metarea-x",
      parentId: "metarea-x",
      priority: 134,
    } satisfies MarineAreaSummary;
  }).filter((area) => marineAreaIntersects(area, viewport));
}

function formatMetOfficeShippingAreaName(name: string) {
  return name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function fetchOfficialMetOfficeMarineAreas(
  viewport: { west: number; south: number; east: number; north: number },
  zoom: number,
): MarineAreaSummary[] {
  if (zoom < 3.2 || viewport.north < 42 || viewport.south > 66) return [];

  return UK_SHIPPING_FORECAST_ZONES.map((zone) => ({
    id: zone.id,
    name: formatMetOfficeShippingAreaName(zone.name),
    region: "UK Shipping Forecast sea area",
    kind: "offshore" as MarineAreaKind,
    center: zone.center,
    bounds: zone.bounds,
    geometry: zone.geometry as unknown as MarineAreaGeometry,
    sourceLabel: "Met Office Shipping Forecast sea area (Fact Sheet 8 coordinates)",
    sourceUrl: "https://www.metoffice.gov.uk/binaries/content/assets/metofficegovuk/pdf/research/library-and-archive/library/publications/factsheets/factsheet_8_shipping_forecast_2025.pdf",
    boundarySource: "official-metoffice" as const,
    precision: "official" as const,
    officialForecastId: zone.id,
    parentId: "metarea-i",
    priority: 133,
  })).filter((area) => marineAreaIntersects(area, viewport));
}

async function buildMarineAreasPayload(
  viewport: { west: number; south: number; east: number; north: number },
  zoom: number,
  includeContext = false,
): Promise<MarineAreasResponse> {
  const limit = zoom < 3 ? 10 : zoom < 5 ? 28 : zoom < 7 ? 64 : 96;
  const [officialNwsAreas, officialEcccAreas] = await Promise.all([
    fetchOfficialNwsMarineAreas(viewport, zoom),
    fetchOfficialEcccMarineAreas(viewport, zoom),
  ]);
  const officialBomAreas = fetchOfficialBomMarineAreas(viewport, zoom);
  const officialMetOfficeAreas = fetchOfficialMetOfficeMarineAreas(viewport, zoom);
  const candidateAreas = includeContext
    ? [
        ...officialNwsAreas,
        ...officialEcccAreas,
        ...officialBomAreas,
        ...officialMetOfficeAreas,
        ...CURATED_MARINE_FORECAST_AREAS,
        ...GLOBAL_MARINE_AREAS,
      ]
    : [...officialNwsAreas, ...officialEcccAreas, ...officialBomAreas, ...officialMetOfficeAreas];
  const areas = candidateAreas
    .map((area) => ({
      ...area,
      boundarySource: area.boundarySource ?? "metarea-context",
      precision: area.precision ?? "context",
    }))
    .filter((area) => marineAreaIntersects(area, viewport))
    .sort((a, b) => {
      const priorityDelta = b.priority - a.priority;
      if (Math.abs(priorityDelta) > 20) return priorityDelta;
      return marineAreaDistanceScore(a, viewport) - marineAreaDistanceScore(b, viewport);
    })
    .slice(0, limit)
    .map(({ priority: _priority, ...area }) => area);

  return {
    ok: true,
    updatedAt: new Date().toISOString(),
    source: "curated-worker-manifest",
    meta: {
      count: areas.length,
      limit,
      zoom,
      viewport,
      ttlSeconds: MARINE_AREAS_TTL_SECONDS,
      includeContext,
    },
    areas,
  };
}

const DIRECT_MARINE_BULLETIN_SOURCES: Record<string, { url: string; sourceLabel: string; headline: string }> = {
  "metarea-iv": {
    url: "https://tgftp.nws.noaa.gov/data/forecasts/marine/high_seas/north_atlantic.txt",
    sourceLabel: "NOAA / NWS High Seas Forecast",
    headline: "North Atlantic High Seas Forecast",
  },
  "metarea-xii": {
    url: "https://tgftp.nws.noaa.gov/data/forecasts/marine/high_seas/north_pacific.txt",
    sourceLabel: "NOAA / NWS High Seas Forecast",
    headline: "North Pacific High Seas Forecast",
  },
};

const METAREA_NUMBERS: Record<string, string> = {
  "metarea-i": "1",
  "metarea-ii": "2",
  "metarea-iii": "3",
  "metarea-iv": "4",
  "metarea-v": "5",
  "metarea-vi": "6",
  "metarea-vii": "7",
  "metarea-viii-n": "8",
  "metarea-viii-s": "8",
  "metarea-ix": "9",
  "metarea-x": "10",
  "metarea-xi": "11",
  "metarea-xii": "12",
  "metarea-xiii": "13",
  "metarea-xiv": "14",
  "metarea-xv": "15",
  "metarea-xvi": "16",
  "metarea-xvii": "17",
  "metarea-xviii": "18",
  "metarea-xix": "19",
  "metarea-xx": "20",
  "metarea-xxi": "21",
};

function findGlobalMarineArea(id: string): MarineAreaSummary | null {
  const normalized = id.trim().toLowerCase();
  const globalArea = GLOBAL_MARINE_AREAS.find((area) => area.id.toLowerCase() === normalized);
  if (globalArea) return globalArea;

  const curatedArea = CURATED_MARINE_FORECAST_AREAS.find((area) => area.id.toLowerCase() === normalized);
  if (curatedArea) return curatedArea;

  const bomZone = BOM_MARINE_ZONES.find((zone) => zone.id.toLowerCase() === normalized);
  if (bomZone) {
    return {
      id: bomZone.id,
      name: bomZone.name,
      region: [bomZone.state, bomZone.zoneType].filter(Boolean).join(" - ") || "Australian marine forecast zone",
      kind: String(bomZone.zoneType ?? "").toLowerCase().includes("offshore") ? "offshore" : "coastal",
      center: bomZone.center,
      bounds: bomZone.bounds,
      geometry: bomZone.geometry as unknown as MarineAreaGeometry,
      sourceLabel: "Official Bureau of Meteorology marine forecast zone",
      sourceUrl: "ftp://ftp.bom.gov.au/anon/home/adfd/spatial/IDM00003.*",
      boundarySource: "official-bom",
      precision: "official",
      officialForecastId: "metarea-x",
      parentId: "metarea-x",
      priority: 134,
    };
  }

  const ukZone = UK_SHIPPING_FORECAST_ZONES.find((zone) => zone.id.toLowerCase() === normalized);
  if (ukZone) {
    return {
      id: ukZone.id,
      name: formatMetOfficeShippingAreaName(ukZone.name),
      region: "UK Shipping Forecast sea area",
      kind: "offshore",
      center: ukZone.center,
      bounds: ukZone.bounds,
      geometry: ukZone.geometry as unknown as MarineAreaGeometry,
      sourceLabel: "Met Office Shipping Forecast sea area (Fact Sheet 8 coordinates)",
      sourceUrl: "https://weather.metoffice.gov.uk/specialist-forecasts/coast-and-sea/shipping-forecast",
      boundarySource: "official-metoffice",
      precision: "official",
      officialForecastId: ukZone.id,
      parentId: "metarea-i",
      priority: 133,
    };
  }

  return null;
}

function officialMarineSourceForArea(area: MarineAreaSummary) {
  const direct = DIRECT_MARINE_BULLETIN_SOURCES[area.id];
  if (direct) return direct;

  const sourceUrl = area.sourceUrl?.trim();
  if (sourceUrl && sourceUrl !== "https://wwmiws.wmo.int/") {
    return {
      url: sourceUrl,
      sourceLabel: area.sourceLabel,
      headline: `${area.name} official forecast`,
    };
  }

  const metareaNumber = METAREA_NUMBERS[area.id];
  if (metareaNumber) {
    return {
      url: `https://wwmiws.wmo.int/index.php/metareas/display/${metareaNumber}`,
      sourceLabel: area.sourceLabel || "WMO / IMO WWMIWS",
      headline: `${area.name} official forecast`,
    };
  }

  return null;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeMarineHeading(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function extractMetOfficeShippingCard(html: string, areaName: string) {
  const h2Pattern = /<h2[^>]*class="[^"]*\bcard-name\b[^"]*"[^>]*>([\s\S]*?)<\/h2>/gi;
  const headings: Array<{ name: string; start: number; end: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = h2Pattern.exec(html))) {
    headings.push({
      name: stripHtml(match[1]),
      start: match.index,
      end: h2Pattern.lastIndex,
    });
  }

  const requested = normalizeMarineHeading(areaName);
  const idx = headings.findIndex((heading) => normalizeMarineHeading(heading.name) === requested);
  if (idx < 0) return null;

  const start = headings[idx].start;
  const end = idx + 1 < headings.length ? headings[idx + 1].start : html.length;
  return html.slice(start, end);
}

function metOfficeForecastLine(text: string, label: string) {
  const rx = new RegExp(`(?:^|\\n)${escapeRegExp(label)}\\n([^\\n]+(?:\\n(?!Wind\\n|Sea state\\n|Weather\\n|Visibility\\n|Gale warning\\n|Forecast issue time\\n)[^\\n]+)*)`, "i");
  const raw = text.match(rx)?.[1]?.trim();
  return raw ? raw.replace(/\n+/g, " ").replace(/\s+/g, " ").slice(0, 500) : null;
}

function buildMetOfficeShippingSections(areaName: string, text: string): MarineOfficialForecastSection[] {
  const fields = [
    ["wind", "Wind"],
    ["sea-state", "Sea state"],
    ["weather", "Weather"],
    ["visibility", "Visibility"],
    ["gale-warning", "Gale warning"],
  ] as const;

  const sections: MarineOfficialForecastSection[] = [];
  for (const [key, label] of fields) {
    const value = metOfficeForecastLine(text, label);
    if (!value || /^no gale warning$/i.test(value)) continue;
    sections.push({
      key: `${key}-1`,
      title: label,
      kind: key === "gale-warning" ? "warning" : "forecast",
      summary: value.slice(0, 240),
      text: value,
      areaHint: areaName,
    });
  }
  return sections;
}

async function buildMetOfficeShippingForecastPayload(area: MarineAreaSummary): Promise<MarineOfficialForecastResponse> {
  const url = "https://weather.metoffice.gov.uk/specialist-forecasts/coast-and-sea/shipping-forecast";
  const raw = await fetchTextWithTimeout(url, 9000, {
    Accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const card = extractMetOfficeShippingCard(raw, area.name);
  const text = card ? cleanMarineBulletinText(card) : "";
  const useful = text.length >= 40;
  const sections = useful ? buildMetOfficeShippingSections(area.name, text) : [];

  return {
    ok: true,
    id: area.id,
    name: area.name,
    region: area.region,
    sourceLabel: "Met Office Shipping Forecast",
    sourceUrl: url,
    issuedAt: useful ? extractMarineIssuedAt(text) : null,
    fetchedAt: new Date().toISOString(),
    headline: `${area.name} Shipping Forecast`,
    summary: useful ? summarizeMarineBulletin(text) : null,
    text: useful ? text : null,
    hazards: useful ? extractMarineHazards(text) : [],
    sections,
    status: useful ? "ok" : "not_available",
  };
}

function cleanMarineBulletinText(value: string) {
  const base = value.includes("<") ? stripHtmlWithLineBreaks(value) : value;
  const lines = base
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .filter((line) => !/^(skip to|home|search|menu|language|copyright|privacy|terms)$/i.test(line));

  const start = lines.findIndex((line) =>
    /\b(HIGH SEAS FORECAST|METAREA|MARINE WEATHER BULLETIN|GALE WARNING|STORM WARNING|HURRICANE FORCE|NAVAREA)\b/i.test(line),
  );
  const selected = (start >= 0 ? lines.slice(start) : lines).join("\n");
  return selected.replace(/\n{3,}/g, "\n\n").trim().slice(0, 8000);
}

function extractMarineIssuedAt(text: string): string | null {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const line =
    lines.find((candidate) => /\b(UTC|GMT|PDT|PST|EDT|EST|CDT|CST|MDT|MST|AKDT|AKST|HST|Z)\b/i.test(candidate) && /\d/.test(candidate)) ??
    lines.find((candidate) => /\b\d{4}\s*UTC\b/i.test(candidate)) ??
    null;
  if (!line) return null;

  const parsed = safeIsoString(line);
  return parsed ?? line.slice(0, 96);
}

function summarizeMarineBulletin(text: string): string | null {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 12)
    .filter((line) => !/^(FORECASTER|WARNINGS\.|SYNOPSIS AND FORECAST\.|$)/i.test(line));

  const priority =
    lines.find((line) => /\b(HURRICANE FORCE|STORM WARNING|GALE WARNING|TROPICAL CYCLONE|DENSE FOG|HEAVY FREEZING SPRAY)\b/i.test(line)) ??
    lines.find((line) => /\b(SEAS|WINDS|GALE|STORM|WARNING)\b/i.test(line)) ??
    lines[0] ??
    null;
  if (!priority) return null;
  return priority.replace(/\s+/g, " ").slice(0, 420);
}

function extractMarineHazards(text: string): MarineOfficialForecastHazard[] {
  const checks: Array<{ key: string; label: string; severity: MarineOfficialForecastHazard["severity"]; rx: RegExp }> = [
    { key: "hurricane-force", label: "Hurricane-force winds", severity: "storm", rx: /\bHURRICANE FORCE\b/i },
    { key: "storm", label: "Storm conditions", severity: "storm", rx: /\b(STORM WARNING|STORM FORCE|VIOLENT STORM)\b/i },
    { key: "gale", label: "Gale conditions", severity: "warning", rx: /\b(GALE WARNING|GALE FORCE|GALE)\b/i },
    { key: "tropical-cyclone", label: "Tropical cyclone", severity: "storm", rx: /\b(TROPICAL CYCLONE|HURRICANE|TYPHOON)\b/i },
    { key: "freezing-spray", label: "Freezing spray", severity: "warning", rx: /\b(FREEZING SPRAY|ICE ACCRETION)\b/i },
    { key: "dense-fog", label: "Dense fog", severity: "watch", rx: /\bDENSE FOG\b/i },
    { key: "rough-seas", label: "Rough seas", severity: "watch", rx: /\b(VERY ROUGH|HIGH SEAS|SEAS (?:TO|UP TO|BUILDING TO) \d{2,})\b/i },
  ];

  return checks
    .filter((check) => check.rx.test(text))
    .map(({ key, label, severity }) => ({ key, label, severity }));
}

function marineSectionKey(title: string, index: number) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${slug || "section"}-${index + 1}`;
}

function marineSectionKind(title: string): MarineOfficialForecastSection["kind"] {
  if (/\b(WARNING|GALE|STORM|HURRICANE|TROPICAL CYCLONE|FREEZING SPRAY|DENSE FOG)\b/i.test(title)) return "warning";
  if (/\bSYNOPSIS\b/i.test(title)) return "synopsis";
  if (/\bFORECAST\b/i.test(title)) return "forecast";
  return "notice";
}

function marineSectionSummary(lines: string[]) {
  const joined = lines
    .map((line) => line.replace(/^\.+/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
  return joined.slice(0, 240);
}

function marineSectionAreaHint(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  const patterns = [
    /\bFROM\s+\d{1,2}[NS]\s+TO\s+\d{1,2}[NS]\s+BETWEEN\s+\d{1,3}[EW]\s+AND\s+\d{1,3}[EW]\b/i,
    /\b(?:N|S|E|W)\s+OF\s+\d{1,2}[NS]\s+BETWEEN\s+\d{1,3}[EW]\s+AND\s+\d{1,3}[EW]\b/i,
    /\bWITHIN\s+\d+\s+NM\s+[^.]{0,120}\b/i,
    /\b(?:N|S|E|W)\s+OF\s+[^.]{0,80}\b/i,
  ];
  for (const pattern of patterns) {
    const match = normalized.match(pattern)?.[0]?.trim();
    if (match) return match.replace(/\s+/g, " ").slice(0, 160);
  }
  return null;
}

function pushMarineSection(
  sections: MarineOfficialForecastSection[],
  title: string | null,
  bodyLines: string[],
  maxSections: number,
) {
  const cleanTitle = title?.replace(/^\.+|\.+$/g, "").trim() || null;
  const cleanLines = bodyLines.map((line) => line.trim()).filter(Boolean);
  if (!cleanTitle || cleanLines.length === 0 || sections.length >= maxSections) return;
  const text = cleanLines.join("\n").slice(0, 1600);
  sections.push({
    key: marineSectionKey(cleanTitle, sections.length),
    title: cleanTitle,
    kind: marineSectionKind(cleanTitle),
    summary: marineSectionSummary(cleanLines),
    text,
    areaHint: marineSectionAreaHint(text),
  });
}

function extractMarineBulletinSections(text: string): MarineOfficialForecastSection[] {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const sections: MarineOfficialForecastSection[] = [];
  let currentTitle: string | null = null;
  let currentLines: string[] = [];
  let inForecastBlocks = false;
  const maxSections = 8;

  for (const line of lines) {
    if (/^\.(WARNINGS|SYNOPSIS AND FORECAST)\.$/i.test(line)) {
      pushMarineSection(sections, currentTitle, currentLines, maxSections);
      currentTitle = line.replace(/^\.+|\.+$/g, "");
      currentLines = [];
      inForecastBlocks = /SYNOPSIS AND FORECAST/i.test(line);
      continue;
    }

    const warningHeading = line.match(/^\.\.\.(.+?)\.\.\.$/);
    const forecastHeading = inForecastBlocks ? line.match(/^\.(?!24 HOUR|48 HOUR|06 HOUR|12 HOUR|18 HOUR|30 HOUR)([^.].*?)(?:\.)?$/i) : null;
    if (warningHeading || forecastHeading) {
      pushMarineSection(sections, currentTitle, currentLines, maxSections);
      currentTitle = warningHeading?.[1] ?? forecastHeading?.[1] ?? null;
      currentLines = [];
      continue;
    }

    if (currentTitle) currentLines.push(line);
  }

  pushMarineSection(sections, currentTitle, currentLines, maxSections);
  return sections.filter((section) => section.summary.length >= 16 || section.text.length >= 32);
}

async function buildMarineOfficialForecastPayload(id: string): Promise<MarineOfficialForecastResponse> {
  const area = findGlobalMarineArea(id);
  if (!area) throw new Error("Unknown marine area");

  if (area.boundarySource === "official-metoffice") {
    return buildMetOfficeShippingForecastPayload(area);
  }

  const source = officialMarineSourceForArea(area);
  if (!source) {
    return {
      ok: true,
      id: area.id,
      name: area.name,
      region: area.region,
      sourceLabel: area.sourceLabel,
      sourceUrl: area.sourceUrl ?? null,
      issuedAt: null,
      fetchedAt: new Date().toISOString(),
      headline: `${area.name} official forecast`,
      summary: null,
      text: null,
      hazards: [],
      sections: [],
      status: "not_available",
    };
  }

  const raw = await fetchTextWithTimeout(source.url, 9000, {
    Accept: "text/plain,text/html;q=0.9,*/*;q=0.5",
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const text = cleanMarineBulletinText(raw);
  const useful = text.length >= 80 && !/^404\b|not found/i.test(text);

  return {
    ok: true,
    id: area.id,
    name: area.name,
    region: area.region,
    sourceLabel: source.sourceLabel,
    sourceUrl: source.url,
    issuedAt: useful ? extractMarineIssuedAt(text) : null,
    fetchedAt: new Date().toISOString(),
    headline: source.headline,
    summary: useful ? summarizeMarineBulletin(text) : null,
    text: useful ? text : null,
    hazards: useful ? extractMarineHazards(text) : [],
    sections: useful ? extractMarineBulletinSections(text) : [],
    status: useful ? "ok" : "not_available",
  };
}

function marineExtremeValue(kind: MarineExtremeKind, item: MarineExtreme) {
  if (kind === "wave") return item.waveHeightM;
  if (kind === "wind") return item.windSpeedKts;
  if (kind === "warm" || kind === "cold") return item.seaSurfaceTempC;
  if (kind === "current") return item.oceanCurrentKts;
  return item.seaLevelHeightMslM != null ? Math.abs(item.seaLevelHeightMslM) : null;
}

function marineGroup(kind: MarineExtremeKind, title: string, subtitle: string, rows: MarineExtreme[]) {
  const sorted = rows
    .filter((item) => {
      const value = marineExtremeValue(kind, item);
      return value != null && Number.isFinite(value);
    })
    .sort((a, b) => {
      const av = marineExtremeValue(kind, a) ?? 0;
      const bv = marineExtremeValue(kind, b) ?? 0;
      return kind === "cold" ? av - bv : bv - av;
    })
    .slice(0, LAND_MAX_ROWS)
    .map((item) => ({
      ...item,
      kind,
      value: marineExtremeValue(kind, item) ?? item.value,
      units:
        kind === "wave"
          ? "m"
          : kind === "wind" || kind === "current"
            ? "kt"
            : kind === "warm" || kind === "cold"
              ? "C"
              : "m",
    }));
  return { title, subtitle, items: sorted };
}

async function buildMarineExtremesPayload(): Promise<MarineExtremesResponse> {
  const fetchedAtIso = new Date().toISOString();
  const rows = (
    await mapLimit(MARINE_EXTREME_POINTS, 4, async (point) => {
      try {
        const payload = await buildMarineConditionsPayload(point.lat, point.lon);
        const c = payload.conditions;
        if (!c) return null;
        return {
          ...point,
          kind: "wave" as MarineExtremeKind,
          value: c.significantWaveHeightM ?? 0,
          units: "m",
          updatedAt: c.validAt,
          source: c.modelSource ?? "Open-Meteo Marine",
          waveHeightM: c.significantWaveHeightM,
          windSpeedKts: c.windSpeedKts,
          seaSurfaceTempC: c.seaSurfaceTempC,
          oceanCurrentKts: c.oceanCurrentKts ?? null,
          seaLevelHeightMslM: c.seaLevelHeightMslM ?? null,
        } satisfies MarineExtreme;
      } catch {
        return null;
      }
    })
  ).filter(Boolean) as MarineExtreme[];

  const groups = [
    marineGroup("wave", "Highest Model Waves", "Curated global ocean sample · significant wave height", rows),
    marineGroup("wind", "Strongest Model Winds", "Global atmospheric fallback over ocean points", rows),
    marineGroup("warm", "Warmest Model SST", "Sea surface temperature", rows),
    marineGroup("cold", "Coldest Model SST", "Sea surface temperature", rows),
    marineGroup("current", "Fastest Model Currents", "Ocean current velocity", rows),
    marineGroup("seaLevel", "Largest Sea-Level Signal", "Absolute sea level height vs mean sea level", rows),
  ];

  const heroes: Partial<Record<MarineExtremeKind, MarineExtreme | null>> = {};
  for (const group of groups) {
    const first = group.items[0] ?? null;
    if (group.title.includes("Waves")) heroes.wave = first;
    else if (group.title.includes("Winds")) heroes.wind = first;
    else if (group.title.includes("Warmest")) heroes.warm = first;
    else if (group.title.includes("Coldest")) heroes.cold = first;
    else if (group.title.includes("Currents")) heroes.current = first;
    else heroes.seaLevel = first;
  }

  const updatedAt = rows.map((row) => row.updatedAt).filter(Boolean).sort().slice(-1)[0] ?? null;

  return {
    ok: true,
    updatedAt,
    generatedAt: fetchedAtIso,
    source: "open-meteo-marine",
    meta: {
      pointsTotal: rows.length,
      fetchedAtIso,
      ttlSeconds: MARINE_EXTREMES_TTL_SECONDS,
    },
    heroes,
    groups,
  };
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    return row;
  });
}

function hotspotMarkerMeta(confidence: number | null, frp: number | null) {
  const high = (confidence != null && confidence >= 80) || (frp != null && frp >= 100);
  const moderate = (confidence != null && confidence >= 50) || (frp != null && frp >= 25);
  if (high) {
    return {
      markerRadius: 10,
      markerHaloRadius: 18,
      markerColor: "#ef4444",
      markerHaloColor: "rgba(239,68,68,0.30)",
      markerStrokeColor: "rgba(255,245,245,0.95)",
      markerStrokeWidth: 1.8,
      markerCenterRadius: 3.5,
    };
  }
  if (moderate) {
    return {
      markerRadius: 8,
      markerHaloRadius: 15,
      markerColor: "#f97316",
      markerHaloColor: "rgba(249,115,22,0.26)",
      markerStrokeColor: "rgba(255,247,237,0.92)",
      markerStrokeWidth: 1.6,
      markerCenterRadius: 3,
    };
  }
  return {
    markerRadius: 6,
    markerHaloRadius: 12,
    markerColor: "#fbbf24",
    markerHaloColor: "rgba(251,191,36,0.22)",
    markerStrokeColor: "rgba(255,251,235,0.90)",
    markerStrokeWidth: 1.4,
    markerCenterRadius: 2.6,
  };
}

async function buildFireHotspotsPayload(args: {
  env: Env;
  west: number;
  south: number;
  east: number;
  north: number;
  dayRange: number;
}): Promise<FireHotspotsResponse> {
  const { env, west, south, east, north, dayRange } = args;
  const key = String(env.NASA_FIRMS_MAP_KEY ?? "").trim();
  const source = "NASA FIRMS VIIRS_SNPP_NRT" as const;
  if (!key) {
    return { ok: true, enabled: false, source, west, south, east, north, dayRange, features: [], generatedAt: new Date().toISOString() };
  }

  const bbox = `${west},${south},${east},${north}`;
  const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(key)}/VIIRS_SNPP_NRT/${bbox}/${dayRange}`;
  const res = await fetch(url, {
    headers: { "User-Agent": WEATHER_FALLBACK_USER_AGENT, Accept: "text/csv" },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`NASA FIRMS hotspots failed (${res.status}): ${body.slice(0, 160)}`);
  }
  const csv = await res.text();
  const rows = parseCsv(csv);
  const features = rows
    .map((row, idx) => {
      const lat = safeNum(row.latitude);
      const lon = safeNum(row.longitude);
      if (lat == null || lon == null) return null;
      const confidence = safeNum(row.confidence);
      const frp = safeNum(row.frp);
      const brightTi4 = safeNum(row.bright_ti4);
      const brightTi5 = safeNum(row.bright_ti5);
      const acqDate = row.acq_date || null;
      const acqTime = row.acq_time || null;
      const hhmm = acqTime && /^\d{1,4}$/.test(acqTime) ? acqTime.padStart(4, "0") : null;
      const updatedAt = acqDate && hhmm ? `${acqDate}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z` : null;
      return {
        type: "Feature",
        id: row.id || `firms-${row.latitude}-${row.longitude}-${row.acq_date}-${row.acq_time}-${idx}`,
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: {
          incidentName: "Thermal hotspot",
          source,
          geometrySource: source,
          confidence,
          frp,
          brightTi4,
          brightTi5,
          satellite: row.satellite || null,
          instrument: row.instrument || "VIIRS",
          updatedAt,
          acres: null,
          percentContained: null,
          isHotspot: true,
          ...hotspotMarkerMeta(confidence, frp),
        },
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => {
      const aFrp = safeNum(a?.properties?.frp) ?? 0;
      const bFrp = safeNum(b?.properties?.frp) ?? 0;
      return bFrp - aFrp;
    })
    .slice(0, FIRE_HOTSPOTS_MAX_FEATURES);

  return { ok: true, enabled: true, source, west, south, east, north, dayRange, features, generatedAt: new Date().toISOString() };
}

function fmtTemp(v: number | null | undefined, unit: Unit) {
  if (v == null || !Number.isFinite(v)) return "—";
  return unit === "F" ? `${v.toFixed(1)} °F` : `${v.toFixed(1)} °C`;
}

function fmtWind(v: number | null | undefined, unit: Unit) {
  if (v == null || !Number.isFinite(v)) return "—";
  return unit === "F" ? `${v.toFixed(0)} mph` : `${v.toFixed(0)} km/h`;
}

function clampInt(v: number, min: number, max: number) {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.floor(v)));
}

function clampFloat(v: number, min: number, max: number, fallback: number) {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function chunk<T>(arr: T[], size: number): T[][] {
  const s = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += s) out.push(arr.slice(i, i + s));
  return out;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>) {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

function parseUnits(s: string | null): Units {
  const v = (s ?? "").toLowerCase();
  return v === "metric" ? "metric" : "imperial";
}

function normalizeCommaList(s: string | null, max = 40) {
  const raw = String(s ?? "").trim();
  if (!raw) return [];
  const parts = raw.split(",").map((x) => x.trim()).filter(Boolean);
  return parts.slice(0, max);
}

function roundCoordKey(v: number, step = 0.02) {
  return Math.round(v / step) * step;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}

function pct01Sky(p: number | null | undefined) {
  if (p == null || !Number.isFinite(p)) return null;
  return clamp01(p / 100);
}

function safeNum(v: unknown): number | null { return finiteNumber(v); }

function cToF(v: number | null) {
  return v == null ? null : (v * 9) / 5 + 32;
}

function msToMph(v: number | null) {
  return v == null ? null : v * 2.2369362921;
}

function msToKmh(v: number | null) {
  return v == null ? null : v * 3.6;
}

function roundWeatherValue(v: number | null, digits = 1) {
  if (v == null || !Number.isFinite(v)) return null;
  const scale = 10 ** digits;
  return Math.round(v * scale) / scale;
}

function tempForUnits(c: number | null, units: Units) {
  return roundWeatherValue(units === "imperial" ? cToF(c) : c);
}

function windForUnits(ms: number | null, units: Units) {
  return roundWeatherValue(units === "imperial" ? msToMph(ms) : msToKmh(ms));
}

type AerosolSnapshot = {
  index: number | null;
  label: string | null;
  source: string | null;
  basis?: string | null;
  observedAt?: string | null;
  airQualityIndex?: number | null;
  airQualityLabel?: string | null;
};

export function normalizeAerosolIndex(args: {
  aerosolOpticalDepth?: number | null;
  pm25?: number | null;
  pm10?: number | null;
  dust?: number | null;
  usAqi?: number | null;
}) {
  const aod01 =
    args.aerosolOpticalDepth == null ? null : clamp01((args.aerosolOpticalDepth - 0.04) / 0.42);
  const pm2501 = args.pm25 == null ? null : clamp01(args.pm25 / 35);
  const pm1001 = args.pm10 == null ? null : clamp01(args.pm10 / 80);
  const dust01 = args.dust == null ? null : clamp01(args.dust / 120);
  const aqi01 = args.usAqi == null ? null : clamp01((args.usAqi - 20) / 130);

  const components = [[aod01, 0.5], [pm2501, 0.2], [pm1001, 0.08], [dust01, 0.12], [aqi01, 0.1]] as Array<[number | null, number]>;
  if (!components.some(([value]) => value != null)) return null;
  // Fixed source weights preserve the meaning of the composite when a sensor
  // component is absent. An unknown partial component is conservatively treated
  // as maximum loading; it can never improve a recommendation by disappearing.
  return clamp01(components.reduce((sum, [value, weight]) => sum + (value ?? 1) * weight, 0));
}

function aerosolLabelForIndex(index: number | null) {
  if (index == null) return null;
  if (index <= 0.16) return "Excellent transparency";
  if (index <= 0.3) return "Clean sky";
  if (index <= 0.48) return "Light haze";
  if (index <= 0.66) return "Hazy";
  if (index <= 0.82) return "Heavy haze or smoke";
  return "Opaque aerosols";
}

function airQualityLabelForUsAqi(aqi: number | null) {
  if (aqi == null || !Number.isFinite(aqi)) return null;
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for sensitive groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very unhealthy";
  return "Hazardous";
}

async function fetchAirNowCurrentAqi(lat: number, lon: number, apiKey: string): Promise<AerosolSnapshot | null> {
  const key = apiKey.trim();
  if (!key) return null;

  const params = new URLSearchParams({
    format: "application/json",
    latitude: String(lat),
    longitude: String(lon),
    distance: "50",
    API_KEY: key,
  });
  const url = `https://www.airnowapi.org/aq/observation/latLong/current/?${params.toString()}`;

  try {
    const json: any = await fetchJsonWithHeaders(url, { accept: "application/json" });
    const rows = Array.isArray(json) ? json : [];
    if (!rows.length) return null;

    const best = rows.reduce((winner: any | null, row: any) => {
      const aqi = safeNum(row?.AQI);
      if (aqi == null) return winner;
      if (!winner) return row;
      const winnerAqi = safeNum(winner?.AQI);
      return winnerAqi == null || aqi > winnerAqi ? row : winner;
    }, null);
    const usAqi = safeNum(best?.AQI);
    if (usAqi == null) return null;

    return {
      index: normalizeAerosolIndex({ usAqi }),
      label: airQualityLabelForUsAqi(usAqi),
      source: "AirNow current observations",
      basis: "surface AQI proxy; not a column aerosol measurement",
      observedAt: null,
      airQualityIndex: usAqi,
      airQualityLabel:
        typeof best?.Category?.Name === "string" && best.Category.Name.trim()
          ? best.Category.Name.trim()
          : airQualityLabelForUsAqi(usAqi),
    };
  } catch {
    return null;
  }
}

async function fetchAerosolSnapshot(lat: number, lon: number, timezone: string, env?: Env): Promise<AerosolSnapshot> {
  const airNowKey = typeof env?.AIRNOW_API_KEY === "string" ? env.AIRNOW_API_KEY.trim() : "";
  if (airNowKey) {
    const airNowSnapshot = await fetchAirNowCurrentAqi(lat, lon, airNowKey);
    if (airNowSnapshot) return airNowSnapshot;
  }

  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&current=us_aqi,pm2_5,pm10,ozone,aerosol_optical_depth,dust` +
    `&hourly=aerosol_optical_depth,pm2_5,pm10,dust,us_aqi,ozone` +
    `&forecast_hours=24` +
    `&past_hours=3` +
    `&timezone=${encodeURIComponent(timezone || "auto")}`;

  try {
    const json: any = await fetchJsonWithHeaders(url);
    const current = json?.current ?? {};
    const currentTime = typeof current?.time === "string" ? current.time : null;
    const hourly = json?.hourly ?? {};
    const times: string[] = Array.isArray(hourly?.time) ? hourly.time : [];
    if (
      currentTime == null &&
      !times.length
    ) {
      return { index: null, label: null, source: "Open-Meteo air quality", basis: "AOD plus surface PM/dust/AQI proxy", observedAt: currentTime, airQualityIndex: null, airQualityLabel: null };
    }

    let bestIdx = currentTime != null ? times.indexOf(currentTime) : -1;
    if (bestIdx < 0 && times.length) {
      bestIdx = Math.max(0, Math.min(times.length - 1, Math.floor(times.length / 2)));
    }

    const pickHourly = (name: string) => {
      const arr = hourly?.[name];
      return bestIdx >= 0 && Array.isArray(arr) ? safeNum(arr[bestIdx]) : null;
    };
    const pickCurrent = (name: string) => safeNum(current?.[name]);
    const pick = (name: string) => {
      const currentValue = pickCurrent(name);
      return currentValue != null ? currentValue : pickHourly(name);
    };

    const usAqi = pick("us_aqi");
    const index = normalizeAerosolIndex({
      aerosolOpticalDepth: pick("aerosol_optical_depth"),
      pm25: pick("pm2_5"),
      pm10: pick("pm10"),
      dust: pick("dust"),
      usAqi,
    });

    return {
      index,
      label: aerosolLabelForIndex(index),
      source: "Open-Meteo air quality",
      basis: "AOD plus surface PM/dust/AQI proxy",
      observedAt: currentTime,
      airQualityIndex: usAqi,
      airQualityLabel: airQualityLabelForUsAqi(usAqi),
    };
  } catch {
    return { index: null, label: null, source: "Open-Meteo air quality", basis: "AOD plus surface PM/dust/AQI proxy", observedAt: null, airQualityIndex: null, airQualityLabel: null };
  }
}

function buildAirQualityHourlyCacheKey(url: URL, lat: number, lon: number) {
  const keyUrl = new URL(url.toString());
  keyUrl.pathname = "/__cache__/air-quality/hourly";
  keyUrl.searchParams.set("lat", String(Number(lat.toFixed(3))));
  keyUrl.searchParams.set("lon", String(Number(lon.toFixed(3))));
  keyUrl.searchParams.set("timezone", url.searchParams.get("timezone") || "auto");
  keyUrl.searchParams.set("forecast_hours", url.searchParams.get("forecast_hours") || "96");
  keyUrl.searchParams.set("past_hours", url.searchParams.get("past_hours") || "0");
  keyUrl.searchParams.set("v", AIR_QUALITY_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildOpenMeteoGeocodeRequest(url: URL) {
  const query = (url.searchParams.get("q") ?? url.searchParams.get("name") ?? "").trim();
  if (!query) return { ok: false as const, error: "q is required" };

  const countRaw = Number(url.searchParams.get("count") || "20");
  const count = Math.max(1, Math.min(20, Number.isFinite(countRaw) ? Math.round(countRaw) : 20));
  const language = (url.searchParams.get("language") || "en").trim() || "en";

  const upstream = new URL("https://geocoding-api.open-meteo.com/v1/search");
  upstream.searchParams.set("name", query);
  upstream.searchParams.set("count", String(count));
  upstream.searchParams.set("language", language);
  upstream.searchParams.set("format", "json");

  return { ok: true as const, query, count, language, upstreamUrl: upstream.toString() };
}

function buildOpenMeteoGeocodeCacheKey(
  url: URL,
  built: ReturnType<typeof buildOpenMeteoGeocodeRequest> & { ok: true },
) {
  const keyUrl = new URL(url.toString());
  keyUrl.pathname = "/__cache__/openmeteo/geocode";
  keyUrl.search = "";
  keyUrl.searchParams.set("q", built.query.toLowerCase());
  keyUrl.searchParams.set("count", String(built.count));
  keyUrl.searchParams.set("language", built.language.toLowerCase());
  keyUrl.searchParams.set("v", "geocode-v1");
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildAirQualityHourlyUpstream(url: URL) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { ok: false as const, error: "lat and lon are required numbers" };
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { ok: false as const, error: "lat/lon out of range" };
  }

  const timezone = url.searchParams.get("timezone") || "auto";
  const forecastHoursRaw = Number(url.searchParams.get("forecast_hours") || "96");
  const pastHoursRaw = Number(url.searchParams.get("past_hours") || "0");
  const forecastHours = Math.max(1, Math.min(168, Number.isFinite(forecastHoursRaw) ? Math.round(forecastHoursRaw) : 96));
  const pastHours = Math.max(0, Math.min(24, Number.isFinite(pastHoursRaw) ? Math.round(pastHoursRaw) : 0));
  const hourly = [
    "us_aqi",
    "pm2_5",
    "pm10",
    "ozone",
    "nitrogen_dioxide",
    "carbon_monoxide",
    "sulphur_dioxide",
  ].join(",");

  const upstreamUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&forecast_hours=${forecastHours}` +
    `&past_hours=${pastHours}` +
    `&timezone=${encodeURIComponent(timezone)}`;

  return { ok: true as const, lat, lon, timezone, forecastHours, pastHours, upstreamUrl };
}

async function fetchAirQualityHourlyResponse(built: ReturnType<typeof buildAirQualityHourlyUpstream> & { ok: true }) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
  try {
    const res = await fetch(built.upstreamUrl, {
      signal: ctrl.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return new Response(
        JSON.stringify({ ok: false, error: "Air quality upstream error", status: res.status, detail: txt.slice(0, 240) }),
        { status: res.status, headers: { "content-type": "application/json; charset=utf-8" } },
      );
    }

    const json: any = await res.json();
    const hourly = json?.hourly ?? {};
    const times: string[] = Array.isArray(hourly?.time) ? hourly.time : [];
    const pick = (name: string, idx: number) => {
      const arr = hourly?.[name];
      return Array.isArray(arr) ? safeNum(arr[idx]) : null;
    };

    const rows = times.map((time, idx) => {
      const usAqi = pick("us_aqi", idx);
      return {
        time,
        usAqi,
        airQualityIndex: usAqi,
        airQualityLabel: airQualityLabelForUsAqi(usAqi),
        pm25: pick("pm2_5", idx),
        pm10: pick("pm10", idx),
        ozone: pick("ozone", idx),
        nitrogenDioxide: pick("nitrogen_dioxide", idx),
        carbonMonoxide: pick("carbon_monoxide", idx),
        sulphurDioxide: pick("sulphur_dioxide", idx),
      };
    });

    return new Response(
      JSON.stringify({
        ok: true,
        source: "Open-Meteo air quality",
        updatedAt: new Date().toISOString(),
        timezone: json?.timezone ?? built.timezone,
        timezoneAbbreviation: json?.timezone_abbreviation ?? null,
        utcOffsetSeconds: safeNum(json?.utc_offset_seconds),
        hourly: rows,
      }),
      { status: 200, headers: { "content-type": "application/json; charset=utf-8" } },
    );
  } finally {
    clearTimeout(t);
  }
}

const SWPC_PLASMA_PRIMARY = "https://services.swpc.noaa.gov/products/solar-wind/plasma-5-minute.json";
const SWPC_PLASMA_FALLBACKS = [
  "https://services.swpc.noaa.gov/products/solar-wind/plasma-2-hour.json",
  "https://services.swpc.noaa.gov/products/solar-wind/plasma-1-day.json",
];
const SWPC_RTSW_PLASMA = "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json";
const SWPC_MAG_PRIMARY = "https://services.swpc.noaa.gov/products/solar-wind/mag-5-minute.json";
const SWPC_MAG_FALLBACKS = [
  "https://services.swpc.noaa.gov/products/solar-wind/mag-2-hour.json",
  "https://services.swpc.noaa.gov/products/solar-wind/mag-1-day.json",
];
const SWPC_RTSW_MAG = "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json";
const SWPC_KP_PRIMARY = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json";
const SWPC_KP_FORECAST = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json";
const SWPC_NOAA_SCALES = "https://services.swpc.noaa.gov/products/noaa-scales.json";
const SWPC_XRAY_6H = "https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json";
const SWPC_PROTONS_6H = "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-6-hour.json";
const SWPC_ALERTS = "https://services.swpc.noaa.gov/products/alerts.json";

function buildSpaceWeatherCacheKey(url: URL) {
  const keyUrl = new URL(url.toString());
  keyUrl.pathname = "/__cache__/space-weather/summary";
  keyUrl.searchParams.set("v", SPACE_WEATHER_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function noaaTableTimeToIso(timeRaw: any) {
  const value = String(timeRaw ?? "").trim();
  if (!value) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function ageMinutes(iso?: string | null) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 60000));
}

function freshnessForAge(minutes: number | null, freshMax: number, staleMax: number) {
  if (minutes == null) return "unknown";
  if (minutes <= freshMax) return "fresh";
  if (minutes <= staleMax) return "lagging";
  return "stale";
}

function swpcSource(id: string, label: string, observedAt?: string | null, productUrl?: string) {
  const ageMin = ageMinutes(observedAt);
  return {
    id,
    label,
    provider: "NOAA SWPC",
    observedAt: observedAt ?? null,
    ageMinutes: ageMin,
    freshness: freshnessForAge(ageMin, 20, 120),
    productUrl,
  };
}

async function fetchSwpcJson<T>(url: string, label: string): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), SPACE_WEATHER_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`${label} ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

async function fetchSwpcTable(url: string, label: string): Promise<any[]> {
  const json = await fetchSwpcJson<any>(url, label);
  if (!Array.isArray(json) || json.length < 2) throw new Error(`${label} malformed`);
  return json;
}

async function loadSwpcPlasma() {
  let lastErr: unknown = null;
  for (const url of [SWPC_PLASMA_PRIMARY, ...SWPC_PLASMA_FALLBACKS]) {
    try {
      const table = await fetchSwpcTable(url, "SWPC plasma");
      const rows = table.slice(1);
      const last = rows[rows.length - 1] as any[];
      const observedAt = noaaTableTimeToIso(last?.[0]);
      const density = safeNum(last?.[1]);
      const speed = safeNum(last?.[2]);
      const temperature = safeNum(last?.[3]);
      if (!observedAt || density == null || speed == null || temperature == null) throw new Error("bad plasma row");
      const history = rows.slice(Math.max(0, rows.length - 12)).map((row: any[]) => {
        const t = noaaTableTimeToIso(row?.[0]);
        const s = safeNum(row?.[2]);
        return t && s != null ? { time: t, speed: s } : null;
      }).filter(Boolean);
      return {
        speed,
        density,
        temperature,
        observedAt,
        history: history.length ? history : [{ time: observedAt, speed }],
        source: swpcSource("solar-wind-plasma", "L1 solar wind plasma", observedAt, url),
      };
    } catch (err) {
      lastErr = err;
    }
  }
  try {
    const rows = await fetchSwpcJson<any[]>(SWPC_RTSW_PLASMA, "SWPC RTSW plasma");
    if (!Array.isArray(rows) || !rows.length) throw new Error("RTSW plasma malformed");
    const row = rows.find((item) => item?.active === true) ?? rows[0];
    const observedAt = noaaTableTimeToIso(row?.time_tag);
    const density = safeNum(row?.proton_density);
    const speed = safeNum(row?.proton_speed);
    const temperature = safeNum(row?.proton_temperature);
    if (!observedAt || density == null || speed == null || temperature == null) throw new Error("bad RTSW plasma row");
    const sourceName = row?.source;
    const history = rows
      .filter((item) => item?.active === true || (sourceName && item?.source === sourceName))
      .slice(0, 12)
      .reverse()
      .map((item) => {
        const t = noaaTableTimeToIso(item?.time_tag);
        const s = safeNum(item?.proton_speed);
        return t && s != null ? { time: t, speed: s } : null;
      })
      .filter(Boolean);
    return {
      speed,
      density,
      temperature,
      observedAt,
      history: history.length ? history : [{ time: observedAt, speed }],
      source: swpcSource("solar-wind-plasma", "L1 solar wind plasma", observedAt, SWPC_RTSW_PLASMA),
    };
  } catch (err) {
    lastErr = err;
  }
  throw lastErr ?? new Error("SWPC plasma unavailable");
}

async function loadSwpcMag() {
  let lastErr: unknown = null;
  for (const url of [SWPC_MAG_PRIMARY, ...SWPC_MAG_FALLBACKS]) {
    try {
      const table = await fetchSwpcTable(url, "SWPC magnetic field");
      const rows = table.slice(1);
      const last = rows[rows.length - 1] as any[];
      const observedAt = noaaTableTimeToIso(last?.[0]);
      const bz = safeNum(last?.[3]);
      const bt = safeNum(last?.[6]);
      if (!observedAt || bz == null || bt == null) throw new Error("bad magnetic field row");
      return {
        observedAt,
        bzGsmNt: bz,
        btNt: bt,
        source: swpcSource("solar-wind-mag", "L1 magnetic field", observedAt, url),
      };
    } catch (err) {
      lastErr = err;
    }
  }
  try {
    const rows = await fetchSwpcJson<any[]>(SWPC_RTSW_MAG, "SWPC RTSW magnetic field");
    if (!Array.isArray(rows) || !rows.length) throw new Error("RTSW magnetic field malformed");
    const row = rows.find((item) => item?.active === true) ?? rows[0];
    const observedAt = noaaTableTimeToIso(row?.time_tag);
    const bz = safeNum(row?.bz_gsm);
    const bt = safeNum(row?.bt);
    if (!observedAt || bz == null || bt == null) throw new Error("bad RTSW magnetic field row");
    return {
      observedAt,
      bzGsmNt: bz,
      btNt: bt,
      source: swpcSource("solar-wind-mag", "L1 magnetic field", observedAt, SWPC_RTSW_MAG),
    };
  } catch (err) {
    lastErr = err;
  }
  throw lastErr ?? new Error("SWPC magnetic field unavailable");
}

function parseSwpcKpRows(rows: any[]) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row && typeof row === "object" && !Array.isArray(row)) {
      const observedAt = noaaTableTimeToIso(row.time_tag ?? row.time);
      const kp = safeNum(row.Kp ?? row.kp ?? row.planetary_k_index);
      if (observedAt && kp != null) return { observedAt, kp };
    }
    if (Array.isArray(row)) {
      const observedAt = noaaTableTimeToIso(row[0]);
      let kp = safeNum(row[1]);
      if (kp == null) {
        for (let j = 2; j < row.length; j++) {
          kp = safeNum(row[j]);
          if (kp != null) break;
        }
      }
      if (observedAt && kp != null) return { observedAt, kp };
    }
  }
  return null;
}

async function loadSwpcKp() {
  try {
    const rows = await fetchSwpcJson<any[]>(SWPC_KP_PRIMARY, "SWPC Kp");
    const parsed = parseSwpcKpRows(rows);
    if (parsed) return { ...parsed, source: swpcSource("kp", "Planetary Kp index", parsed.observedAt, SWPC_KP_PRIMARY) };
  } catch {
    // fall through to forecast
  }
  const rows = await fetchSwpcTable(SWPC_KP_FORECAST, "SWPC Kp forecast");
  const parsed = parseSwpcKpRows(rows);
  if (!parsed) throw new Error("SWPC Kp unavailable");
  return { ...parsed, source: swpcSource("kp", "Planetary Kp forecast", parsed.observedAt, SWPC_KP_FORECAST) };
}

async function loadSwpcKpForecast() {
  const rows = await fetchSwpcJson<any[]>(SWPC_KP_FORECAST, "SWPC Kp forecast");
  if (!Array.isArray(rows)) return [];

  return rows
    .map((row: any) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return null;
      const time = noaaTableTimeToIso(row.time_tag ?? row.time);
      const kp = safeNum(row.kp ?? row.Kp ?? row.planetary_k_index);
      const statusRaw = String(row.observed ?? "predicted").toLowerCase();
      const status =
        statusRaw === "observed" || statusRaw === "estimated" || statusRaw === "predicted"
          ? statusRaw
          : "predicted";
      if (!time || kp == null) return null;
      return {
        time,
        kp,
        status,
        noaaScale: typeof row.noaa_scale === "string" && row.noaa_scale.trim() ? row.noaa_scale.trim() : null,
      };
    })
    .filter(Boolean)
    .slice(-96);
}

function parseNoaaScaleItem(x: any) {
  if (!x || typeof x !== "object") return null;
  const scale = safeNum(x.Scale);
  const text = typeof x.Text === "string" && x.Text.trim() ? x.Text.trim() : undefined;
  if (scale == null && !text) return null;
  return { scale, text };
}

async function loadSwpcScales() {
  const raw: any = await fetchSwpcJson(SWPC_NOAA_SCALES, "SWPC NOAA scales");
  const row = raw?.["0"];
  if (!row) return null;
  const observedAt = row.DateStamp && row.TimeStamp ? noaaTableTimeToIso(`${row.DateStamp} ${row.TimeStamp}`) : null;
  return {
    dateStamp: row.DateStamp ?? undefined,
    timeStamp: row.TimeStamp ?? undefined,
    G: parseNoaaScaleItem(row.G),
    R: parseNoaaScaleItem(row.R),
    S: parseNoaaScaleItem(row.S),
    observedAt,
    source: swpcSource("noaa-scales", "NOAA space weather scales", observedAt, SWPC_NOAA_SCALES),
  };
}

function xrayClassLabelWorker(flux: number | null) {
  if (flux == null || !Number.isFinite(flux) || flux <= 0) return "—";
  const bands = [
    { letter: "X", base: 1e-4 },
    { letter: "M", base: 1e-5 },
    { letter: "C", base: 1e-6 },
    { letter: "B", base: 1e-7 },
    { letter: "A", base: 1e-8 },
  ];
  const band = bands.find((b) => flux >= b.base) ?? bands[bands.length - 1];
  return `${band.letter}${Math.max(0.1, Math.round((flux / band.base) * 10) / 10).toFixed(1)}`;
}

async function loadSwpcXray() {
  const rows: any[] = await fetchSwpcJson(SWPC_XRAY_6H, "SWPC GOES X-ray");
  const channel = rows
    .filter((r) => r?.energy === "0.1-0.8nm" && safeNum(r?.observed_flux) != null)
    .sort((a, b) => String(a.time_tag ?? "").localeCompare(String(b.time_tag ?? "")));
  const last = channel[channel.length - 1];
  const flux = safeNum(last?.observed_flux);
  const observedAt = noaaTableTimeToIso(last?.time_tag);
  return {
    timeTag: observedAt ?? undefined,
    fluxWm2: flux,
    classLabel: xrayClassLabelWorker(flux),
    source: swpcSource("goes-xray", "GOES X-ray flux", observedAt, SWPC_XRAY_6H),
  };
}

function pfuToSScaleWorker(pfu: number | null) {
  if (pfu == null || !Number.isFinite(pfu) || pfu < 10) return undefined;
  if (pfu < 100) return "S1";
  if (pfu < 1000) return "S2";
  if (pfu < 10000) return "S3";
  if (pfu < 100000) return "S4";
  return "S5";
}

async function loadSwpcProtons() {
  const rows: any[] = await fetchSwpcJson(SWPC_PROTONS_6H, "SWPC GOES protons");
  const channel = rows
    .filter((r) => r?.energy === ">=10 MeV" && safeNum(r?.flux) != null)
    .sort((a, b) => String(a.time_tag ?? "").localeCompare(String(b.time_tag ?? "")));
  const last = channel[channel.length - 1];
  const pfu = safeNum(last?.flux);
  const observedAt = noaaTableTimeToIso(last?.time_tag);
  return {
    timeTag: observedAt ?? undefined,
    pfu10MeV: pfu,
    sScale: pfuToSScaleWorker(pfu),
    source: swpcSource("goes-protons", "GOES proton flux", observedAt, SWPC_PROTONS_6H),
  };
}

function swpcAlertSeverity(message: string) {
  const upper = message.toUpperCase();
  if (upper.includes("ALERT:")) return "alert";
  if (upper.includes("WARNING:")) return "warning";
  if (upper.includes("WATCH:")) return "watch";
  return "statement";
}

async function loadSwpcAlerts() {
  const rows: any[] = await fetchSwpcJson(SWPC_ALERTS, "SWPC alerts");
  return rows.slice(0, 8).map((row) => {
    const message = String(row?.message ?? "");
    const firstMeaningful = message.split(/\r?\n/).map((x) => x.trim()).find((x) => /^(ALERT|WARNING|WATCH|SUMMARY|EXTENDED)/i.test(x));
    const observedAt = noaaTableTimeToIso(row?.issue_datetime);
    return {
      id: String(row?.product_id ?? `${observedAt ?? "swpc"}-${message.slice(0, 24)}`),
      productId: row?.product_id ?? null,
      issuedAt: observedAt,
      severity: swpcAlertSeverity(message),
      title: firstMeaningful ?? String(row?.product_id ?? "SWPC alert"),
      message,
      source: "NOAA SWPC alerts",
    };
  });
}

function classifyIncomingStorm(args: { kp?: number | null; speed?: number | null; bz?: number | null; alerts?: any[] }) {
  const kp = args.kp ?? 0;
  const speed = args.speed ?? 0;
  const bz = args.bz ?? 0;
  const hasWatch = (args.alerts ?? []).some((a) => a.severity === "watch" || a.severity === "warning" || a.severity === "alert");
  let score = 0;
  if (kp >= 5) score += 3;
  else if (kp >= 4) score += 2;
  else if (kp >= 3) score += 1;
  if (speed >= 650) score += 2;
  else if (speed >= 500) score += 1;
  if (bz <= -8) score += 2;
  else if (bz <= -4) score += 1;
  if (hasWatch) score += 2;
  const level = score >= 6 ? "storm-underway" : score >= 4 ? "storm-likely" : score >= 2 ? "watch" : "quiet";
  const label =
    level === "storm-underway" ? "Strong geomagnetic indicators" :
    level === "storm-likely" ? "Elevated geomagnetic indicators" :
    level === "watch" ? "Increasing geomagnetic activity" :
    "Limited storm indicators";
  return {
    level,
    label,
    score,
    summary:
      level === "quiet"
        ? "No strong near-term space-weather signal in the current SWPC feeds."
        : `Observed signals: Kp ${kp.toFixed(1)}, solar wind ${Math.round(speed)} km/s, and Bz ${bz.toFixed(1)} nT. This is an OMNIwx assessment, not an official NOAA watch or warning.`,
  };
}

async function fetchSpaceWeatherSummaryResponse() {
  const [plasma, kp] = await Promise.all([loadSwpcPlasma(), loadSwpcKp()]);
  const [scales, xray, mag, protons, alerts, kpForecast] = await Promise.all([
    loadSwpcScales().catch(() => null),
    loadSwpcXray().catch(() => null),
    loadSwpcMag().catch(() => null),
    loadSwpcProtons().catch(() => null),
    loadSwpcAlerts().catch(() => []),
    loadSwpcKpForecast().catch(() => []),
  ]);
  const observedCandidates = [plasma.observedAt, kp.observedAt, mag?.observedAt, xray?.timeTag, protons?.timeTag].filter(Boolean) as string[];
  const newest = observedCandidates.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? new Date().toISOString();
  const sources = [plasma.source, kp.source, scales?.source, xray?.source, mag?.source, protons?.source].filter(Boolean);
  const incomingStorm = classifyIncomingStorm({ kp: kp.kp, speed: plasma.speed, bz: mag?.bzGsmNt, alerts });

  return new Response(
    JSON.stringify({
      ok: true,
      source: "NOAA SWPC public products",
      updatedAt: newest,
      generatedAt: new Date().toISOString(),
      solarWindSpeed: plasma.speed,
      solarWindDensity: plasma.density,
      solarWindTemp: plasma.temperature,
      windHistory: plasma.history,
      kp: kp.kp,
      kpObservedAt: kp.observedAt,
      kpForecast,
      noaaScales: scales ? { dateStamp: scales.dateStamp, timeStamp: scales.timeStamp, G: scales.G, R: scales.R, S: scales.S } : undefined,
      noaaScalesUpdatedAt: scales?.observedAt ?? undefined,
      goesXray: xray ? { timeTag: xray.timeTag, fluxWm2: xray.fluxWm2, classLabel: xray.classLabel } : undefined,
      imf: mag ? { timeTag: mag.observedAt, bzGsmNt: mag.bzGsmNt, btNt: mag.btNt } : undefined,
      protons: protons ? { timeTag: protons.timeTag, pfu10MeV: protons.pfu10MeV, sScale: protons.sScale } : undefined,
      sources,
      swpcAlerts: alerts,
      incomingStorm,
    }),
    { status: 200, headers: { "content-type": "application/json; charset=utf-8" } },
  );
}

function buildUsgsInstantaneousCacheKey(url: URL) {
  const keyUrl = new URL(url.toString());
  keyUrl.pathname = "/__cache__/usgs/instantaneous";
  keyUrl.searchParams.set("site", url.searchParams.get("site") || url.searchParams.get("sites") || "");
  keyUrl.searchParams.set("parameterCd", url.searchParams.get("parameterCd") || "00010");
  keyUrl.searchParams.set("period", url.searchParams.get("period") || "PT24H");
  keyUrl.searchParams.set("v", USGS_IV_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function usgsParameterLabel(code: any) {
  switch (String(code ?? "")) {
    case "00010":
      return "Water temperature";
    case "00060":
      return "Discharge";
    case "00065":
      return "Gage height";
    case "00045":
      return "Precipitation";
    case "00300":
      return "Dissolved oxygen";
    case "00400":
      return "pH";
    case "63680":
      return "Turbidity";
    default:
      return String(code ?? "") || null;
  }
}

function normalizeUsgsSiteId(site: string) {
  const trimmed = site.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("USGS-") ? trimmed : `USGS-${trimmed}`;
}

function buildUsgsInstantaneousUpstream(url: URL) {
  const site = (url.searchParams.get("site") || url.searchParams.get("sites") || "").trim();
  const parameterCd = (url.searchParams.get("parameterCd") || "00010").trim();
  const period = (url.searchParams.get("period") || "PT24H").trim();

  if (!/^[A-Za-z0-9:,\-]+$/.test(site)) {
    return { ok: false as const, error: "site is required and must be a USGS site id" };
  }
  if (!/^\d{5}(,\d{5})*$/.test(parameterCd)) {
    return { ok: false as const, error: "parameterCd must be one or more USGS five-digit parameter codes" };
  }
  if (!/^P(T\d+[HMS]|\d+D)$/.test(period)) {
    return { ok: false as const, error: "period must be an ISO-8601 duration such as PT24H or P7D" };
  }

  const siteId = normalizeUsgsSiteId(site);
  const upstreamUrl =
    `https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items` +
    `?f=json` +
    `&monitoring_location_id=${encodeURIComponent(siteId)}` +
    `&parameter_code=${encodeURIComponent(parameterCd)}` +
    `&limit=100`;

  return { ok: true as const, site, siteId, parameterCd, period, upstreamUrl };
}

async function fetchUsgsInstantaneousResponse(built: ReturnType<typeof buildUsgsInstantaneousUpstream> & { ok: true }) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
  try {
    const res = await fetch(built.upstreamUrl, {
      signal: ctrl.signal,
      headers: { accept: "application/json", "user-agent": WEATHER_FALLBACK_USER_AGENT },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return new Response(
        JSON.stringify({ ok: false, error: "USGS upstream error", status: res.status, detail: txt.slice(0, 240) }),
        { status: res.status, headers: { "content-type": "application/json; charset=utf-8" } },
      );
    }

    const json: any = await res.json();
    const features = Array.isArray(json?.features) ? json.features : [];
    const observations = features.map((feature: any) => {
      const props = feature?.properties ?? {};
      const coords = feature?.geometry?.coordinates;
      const value = safeNum(props?.value);
      return {
        siteCode: String(props?.monitoring_location_id ?? built.siteId).replace(/^USGS-/, ""),
        siteId: props?.monitoring_location_id ?? built.siteId,
        siteName: null,
        latitude: Array.isArray(coords) ? safeNum(coords[1]) : null,
        longitude: Array.isArray(coords) ? safeNum(coords[0]) : null,
        parameterCode: props?.parameter_code ?? null,
        parameterName: usgsParameterLabel(props?.parameter_code),
        unit: props?.unit_of_measure ?? null,
        latest: {
          value,
          rawValue: props?.value ?? null,
          dateTime: props?.time ?? null,
          qualifiers: props?.qualifier ? [props.qualifier] : [],
          approvalStatus: props?.approval_status ?? null,
        },
        values: [],
      };
    });

    return new Response(
      JSON.stringify({
        ok: true,
        source: "USGS OGC latest-continuous",
        updatedAt: new Date().toISOString(),
        site: built.site,
        parameterCd: built.parameterCd,
        period: built.period,
        observations,
      }),
      { status: 200, headers: { "content-type": "application/json; charset=utf-8" } },
    );
  } finally {
    clearTimeout(t);
  }
}

function parseBboxFromUrl(url: URL) {
  const west = Number(url.searchParams.get("west"));
  const south = Number(url.searchParams.get("south"));
  const east = Number(url.searchParams.get("east"));
  const north = Number(url.searchParams.get("north"));
  if (![west, south, east, north].every(Number.isFinite)) return null;
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) return null;
  const area = Math.abs(east - west) * Math.abs(north - south);
  if (area > 2500) return null;
  return { west, south, east, north };
}

function buildUsgsWaterStationsCacheKey(url: URL, bbox: { west: number; south: number; east: number; north: number }) {
  const keyUrl = new URL(url.toString());
  keyUrl.pathname = "/__cache__/usgs/water-stations";
  keyUrl.searchParams.set("bbox", [bbox.west, bbox.south, bbox.east, bbox.north].map((v) => v.toFixed(3)).join(","));
  keyUrl.searchParams.set("parameters", url.searchParams.get("parameters") || url.searchParams.get("parameterCd") || "00010");
  keyUrl.searchParams.set("limit", url.searchParams.get("limit") || "250");
  keyUrl.searchParams.set("v", USGS_WATER_STATIONS_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function parseUsgsParameterList(url: URL) {
  const raw = url.searchParams.get("parameters") || url.searchParams.get("parameterCd") || "00010";
  const codes = raw
    .split(",")
    .map((x) => x.trim())
    .filter((x) => /^\d{5}$/.test(x));
  return Array.from(new Set(codes)).slice(0, 8);
}

async function fetchUsgsWaterStationsResponse(
  url: URL,
  bbox: { west: number; south: number; east: number; north: number },
) {
  const parameters = parseUsgsParameterList(url);
  const limitRaw = Number(url.searchParams.get("limit") || "250");
  const limit = Math.max(10, Math.min(500, Number.isFinite(limitRaw) ? Math.round(limitRaw) : 250));

  const latestUrl =
    `https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items` +
    `?f=json` +
    `&bbox=${encodeURIComponent([bbox.west, bbox.south, bbox.east, bbox.north].join(","))}` +
    `&parameter_code=${encodeURIComponent(parameters.join(","))}` +
    `&limit=${limit}`;

  const latestJson: any = await fetchJsonWithHeaders(latestUrl);
  const features = Array.isArray(latestJson?.features) ? latestJson.features : [];
  const bySite = new Map<string, any>();

  for (const feature of features) {
    const props = feature?.properties ?? {};
    const siteId = String(props?.monitoring_location_id ?? "");
    const coords = feature?.geometry?.coordinates;
    if (!siteId || !Array.isArray(coords)) continue;
    const lon = safeNum(coords[0]);
    const lat = safeNum(coords[1]);
    if (lat == null || lon == null) continue;
    const observedMs = Date.parse(String(props?.time ?? ""));
    if (!Number.isFinite(observedMs) || Date.now() - observedMs > USGS_WATER_STATION_MAX_OBS_AGE_MS) continue;

    const reading = {
      parameterCode: props?.parameter_code ?? null,
      label: usgsParameterLabel(props?.parameter_code),
      value: safeNum(props?.value),
      rawValue: props?.value ?? null,
      unit: props?.unit_of_measure ?? null,
      time: props?.time ?? null,
      approvalStatus: props?.approval_status ?? null,
      qualifier: props?.qualifier ?? null,
    };

    const existing =
      bySite.get(siteId) ??
      {
        siteId,
        siteNumber: siteId.replace(/^USGS-/, ""),
        name: siteId,
        lat,
        lon,
        readings: [] as any[],
      };
    existing.readings.push(reading);
    bySite.set(siteId, existing);
  }

  const stations = Array.from(bySite.values()).slice(0, limit);
  const geojson = {
    type: "FeatureCollection" as const,
    features: stations.map((station) => {
      station.readings.sort((a: any, b: any) => {
        const at = Date.parse(String(a?.time ?? ""));
        const bt = Date.parse(String(b?.time ?? ""));
        return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0);
      });
      const primary = station.readings.find((r: any) => r.parameterCode === "00010") ?? station.readings[0] ?? null;
      const valueText =
        primary?.value == null
          ? null
          : `${Math.round(primary.value * 10) / 10}${primary.unit ? ` ${primary.unit}` : ""}`;
      return {
        type: "Feature" as const,
        id: station.siteId,
        geometry: { type: "Point" as const, coordinates: [station.lon, station.lat] },
        properties: {
          id: station.siteId,
          siteId: station.siteId,
          siteNumber: station.siteNumber,
          name: station.name,
          label: valueText ?? station.siteNumber,
          primaryParameter: primary?.parameterCode ?? null,
          primaryLabel: primary?.label ?? null,
          primaryValue: primary?.value ?? null,
          primaryUnit: primary?.unit ?? null,
          observedAt: primary?.time ?? null,
          readings: station.readings,
        },
      };
    }),
  };

  return new Response(
    JSON.stringify({
      ok: true,
      source: "USGS OGC latest-continuous",
      updatedAt: new Date().toISOString(),
      parameters,
      bbox,
      maxObservationAgeHours: Math.round(USGS_WATER_STATION_MAX_OBS_AGE_MS / 3600000),
      count: stations.length,
      geojson,
    }),
    { status: 200, headers: { "content-type": "application/json; charset=utf-8" } },
  );
}

function midpoint(a: number, b: number) {
  return (a + b) / 2;
}

function parseSkyGridMode(v: string | null): SkyGridMode {
  return v === "hero" ? "hero" : "regional";
}

function parseSkyGridDensity(v: string | null): SkyGridDensity {
  const s = String(v ?? "").toLowerCase();
  if (s === "low" || s === "medium" || s === "high") return s;
  return "auto";
}

function resolveEffectiveSkyGridDensity(args: {
  zoom: number;
  mode: SkyGridMode;
  density: SkyGridDensity;
}): Exclude<SkyGridDensity, "auto"> {
  const { zoom, mode, density } = args;
  if (density !== "auto") return density;

  if (mode === "regional") {
    if (zoom <= 5) return "low";
    if (zoom <= 7) return "medium";
    return "medium";
  }

  if (zoom <= 6) return "low";
  if (zoom <= 8) return "medium";
  return "medium";
}

/* =============================================================================
 * Land extremes helpers
 * ============================================================================= */

function toOpenMeteoUrlBatch(lats: number[], lons: number[], unit: Unit) {
  const temperatureUnit = unit === "F" ? "fahrenheit" : "celsius";
  const windUnit = unit === "F" ? "mph" : "kmh";
  const precipUnit = unit === "F" ? "inch" : "mm";

  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lats.join(","))}` +
    `&longitude=${encodeURIComponent(lons.join(","))}` +
    `&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m` +
    `&temperature_unit=${encodeURIComponent(temperatureUnit)}` +
    `&wind_speed_unit=${encodeURIComponent(windUnit)}` +
    `&precipitation_unit=${encodeURIComponent(precipUnit)}` +
    `&timezone=auto`
  );
}

function normalizeBatchList(json: OpenMeteoBatchResponse): OpenMeteoBatchItem[] {
  if (Array.isArray(json)) return json as OpenMeteoBatchItem[];
  if (json && typeof json === "object" && Array.isArray((json as any).results)) {
    return (json as any).results as OpenMeteoBatchItem[];
  }
  return [];
}

async function fetchOpenMeteoCurrentBatch(
  points: LandPoint[],
  unit: Unit,
): Promise<Array<{ current: OpenMeteoCurrent | null; updatedAtIso: string | null }>> {
  if (!points.length) return [];

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const url = toOpenMeteoUrlBatch(lats, lons, "C");

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);

  try {
    const res = await fetchOpenMeteoCollection(url, ctrl.signal, LAND_TTL_SECONDS);
    if (!res.ok) return points.map(() => ({ current: null, updatedAtIso: null }));

    const json = (await res.json()) as OpenMeteoBatchResponse;
    const list = normalizeBatchList(json);

    return points.map((_, i) => {
      const cur: OpenMeteoCurrent | null = (list?.[i]?.current ?? null) as any;
      const updatedAtIso: string | null = cur?.time ? String(cur.time) : null;
      const convert = (value: unknown, scale: number, offset = 0) => {
        const n = safeNum(value); return n == null ? null : n * scale + offset;
      };
      const current = cur && unit === "F" ? { ...cur,
        temperature_2m: convert(cur.temperature_2m, 9 / 5, 32),
        wind_speed_10m: convert(cur.wind_speed_10m, 1 / 1.609344),
        wind_gusts_10m: convert(cur.wind_gusts_10m, 1 / 1.609344),
        precipitation: convert(cur.precipitation, 1 / 25.4),
      } : cur;
      return { current, updatedAtIso };
    });
  } catch {
    return points.map(() => ({ current: null, updatedAtIso: null }));
  } finally {
    clearTimeout(t);
  }
}

function baseNameKey(name: string) {
  let s = String(name ?? "").trim().toLowerCase();
  s = s.replace(/\s*\(capital\)\s*$/i, "");
  s = s.replace(/\s*\([a-z0-9]{3}\)\s*$/i, "");
  s = s.replace(/[’']/g, "'");
  s = s.replace(/[^a-z0-9]+/g, " ").trim();
  return s;
}

function dedupeByBaseName<T extends { name: string }>(items: T[]) {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    const key = baseNameKey(it.name);
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

function buildLandExtremes(
  unit: Unit,
  rows: Array<
    LandPoint & {
      t: number | null;
      wind: number | null;
      gust: number | null;
      precip: number | null;
      time: string | null;
    }
  >,
) {
  const sortDesc = <T>(arr: T[], get: (x: T) => number) => arr.slice().sort((a, b) => get(b) - get(a));
  const sortAsc = <T>(arr: T[], get: (x: T) => number) => arr.slice().sort((a, b) => get(a) - get(b));

  const hotSorted = dedupeByBaseName(
    sortDesc(rows.filter((r) => r.t != null && Number.isFinite(r.t)), (r) => r.t as number),
  ).slice(0, LAND_MAX_ROWS);

  const coldSorted = dedupeByBaseName(
    sortAsc(rows.filter((r) => r.t != null && Number.isFinite(r.t)), (r) => r.t as number),
  ).slice(0, LAND_MAX_ROWS);

  const windSorted = dedupeByBaseName(
    sortDesc(
      rows.filter((r) => (r.gust ?? r.wind) != null && Number.isFinite((r.gust ?? r.wind) as number)),
      (r) => (r.gust ?? r.wind) as number,
    ),
  ).slice(0, LAND_MAX_ROWS);

  const toExtreme = (kind: LandExtremeKind, r: (typeof rows)[number], valueText: string, subtitle: string): LandExtreme => ({
    id: `${kind}:${r.id}`,
    name: r.name,
    lat: r.lat,
    lon: r.lon,
    updatedAt: r.time ?? null,
    valueText,
    subtitle,
    badge: r.badge,
    kind,
  });

  const gHot: LandGroup = {
    title: "Top 10 Hottest Places",
    subtitle: "Curated global sample of current land temperatures",
    items: hotSorted.map((r) => toExtreme("hot", r, fmtTemp(r.t, unit), "Curated global hot spot")),
  };

  const gCold: LandGroup = {
    title: "Top 10 Coldest Places",
    subtitle: "Curated global sample of current land temperatures",
    items: coldSorted.map((r) => toExtreme("cold", r, fmtTemp(r.t, unit), "Curated global cold spot")),
  };

  const gWind: LandGroup = {
    title: "Top 10 Windiest Places",
    subtitle: "Curated global sample of current land winds and gusts",
    items: windSorted.map((r) =>
      toExtreme(
        "wind",
        r,
        fmtWind((r.gust ?? r.wind) ?? null, unit),
        r.gust != null ? "Curated global gust spot" : "Curated global wind spot",
      ),
    ),
  };

  const heroes: Partial<Record<LandExtremeKind, LandExtreme | null>> = {
    hot: gHot.items[0] ?? null,
    cold: gCold.items[0] ?? null,
    wind: gWind.items[0] ?? null,
  };

  const updatedAt = rows.map((r) => r.time).filter(Boolean).sort().slice(-1)[0] ?? null;

  return { heroes, groups: [gHot, gCold, gWind], updatedAt };
}

function numOrNull(value: unknown) {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function marsStat(block: any) {
  return {
    avg: numOrNull(block?.av),
    min: numOrNull(block?.mn),
    max: numOrNull(block?.mx),
  };
}

function archivedMarsFallback(fetchedAtIso: string): MarsInsightWeather {
  return {
    ok: true,
    source: "NASA InSight Weather API",
    archived: true,
    sol: "archived",
    terrestrialDate: "2022-12-15",
    season: "northern winter",
    tempC: { avg: -62, min: -96, max: -15 },
    pressurePa: { avg: 735, min: 707, max: 760 },
    windMps: { avg: 7.2, min: null, max: 20 },
    fetchedAtIso,
    note:
      "Archived/stale Mars surface weather. InSight stopped returning weather after the mission ended in December 2022, so this card is intentionally not live.",
  };
}

async function fetchMarsInsightWeather(env: Env): Promise<MarsInsightWeather> {
  const fetchedAtIso = new Date().toISOString();
  const apiKey = env.NASA_API_KEY || "DEMO_KEY";
  const url =
    `https://api.nasa.gov/insight_weather/` +
    `?api_key=${encodeURIComponent(apiKey)}` +
    `&feedtype=json&ver=1.0`;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6500);

  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return archivedMarsFallback(fetchedAtIso);
    const json = (await res.json()) as any;
    const sols = Array.isArray(json?.sol_keys) ? json.sol_keys : [];
    const sol = String(sols[sols.length - 1] ?? "");
    const row = sol ? json?.[sol] : null;
    if (!sol || !row) return archivedMarsFallback(fetchedAtIso);

    return {
      ok: true,
      source: "NASA InSight Weather API",
      archived: true,
      sol,
      terrestrialDate: typeof row?.First_UTC === "string" ? row.First_UTC.slice(0, 10) : null,
      season: typeof row?.Season === "string" ? row.Season : null,
      tempC: marsStat(row?.AT),
      pressurePa: marsStat(row?.PRE),
      windMps: marsStat(row?.HWS),
      fetchedAtIso,
      note:
        "Archived/stale Mars surface weather. InSight stopped returning weather after the mission ended in December 2022, so this card is intentionally not live.",
    };
  } catch {
    return archivedMarsFallback(fetchedAtIso);
  } finally {
    clearTimeout(t);
  }
}

/* =============================================================================
 * Current + hourly proxy helpers
 * ============================================================================= */

function toOpenMeteoUrlCurrentSingle(lat: number, lon: number, units: Units) {
  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";

  const current = [
    "temperature_2m",
    "apparent_temperature",
    "dew_point_2m",
    "relative_humidity_2m",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
    "pressure_msl",
  ].join(",");

  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&current=${encodeURIComponent(current)}` +
    `&daily=temperature_2m_max,temperature_2m_min` +
    `&hourly=temperature_2m,visibility` +
    `&forecast_days=2` +
    `&temperature_unit=${encodeURIComponent(temperatureUnit)}` +
    `&wind_speed_unit=${encodeURIComponent(windUnit)}` +
    `&timezone=auto`
  );
}

function buildOmHourlyUpstream(url: URL) {
  const latQ = url.searchParams.get("lat") ?? url.searchParams.get("latitude");
  const lonQ = url.searchParams.get("lon") ?? url.searchParams.get("longitude");

  const lats = normalizeCommaList(latQ, 60);
  const lons = normalizeCommaList(lonQ, 60);

  if (!lats.length || !lons.length || lats.length !== lons.length) {
    return { ok: false as const, error: "latitude and longitude lists must be provided and have equal length" };
  }

  const hourly = url.searchParams.get("hourly") ?? url.searchParams.get("h") ?? "";
  const daily = url.searchParams.get("daily") ?? url.searchParams.get("d") ?? "";
  if (!hourly && !daily) return { ok: false as const, error: "hourly or daily is required" };

  const tz = url.searchParams.get("timezone") ?? url.searchParams.get("tz") ?? "auto";
  const units = parseUnits(url.searchParams.get("units"));
  const requestedModel = (url.searchParams.get("model") ?? "best_match").trim().toLowerCase();

  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";
  const precipUnit = units === "imperial" ? "inch" : "mm";

  const endpointPath =
    requestedModel === "gfs"
      ? "/v1/gfs"
      : requestedModel === "ecmwf"
        ? "/v1/ecmwf"
        : requestedModel === "dwd_icon"
          ? "/v1/dwd-icon"
          : "/v1/forecast";

  const upstream = new URL(`https://api.open-meteo.com${endpointPath}`);
  upstream.searchParams.set("latitude", lats.join(","));
  upstream.searchParams.set("longitude", lons.join(","));
  if (hourly) upstream.searchParams.set("hourly", hourly);
  if (daily) upstream.searchParams.set("daily", daily);
  upstream.searchParams.set("timezone", tz);
  upstream.searchParams.set("temperature_unit", temperatureUnit);
  upstream.searchParams.set("wind_speed_unit", windUnit);
  upstream.searchParams.set("precipitation_unit", precipUnit);

  const forecastDays = url.searchParams.get("forecast_days");
  if (forecastDays) upstream.searchParams.set("forecast_days", forecastDays);
  const pastDays = url.searchParams.get("past_days");
  if (pastDays) upstream.searchParams.set("past_days", pastDays);

  return { ok: true as const, upstreamUrl: upstream.toString(), lats, lons, units, model: requestedModel };
}

function buildOmHourlyCacheKey(reqUrl: URL, lats: string[], lons: string[], units: Units) {
  const latKeys = lats.map((s) => {
    const n = Number(s);
    return Number.isFinite(n) ? roundCoordKey(n, 0.02).toFixed(2) : "0.00";
  });

  const lonKeys = lons.map((s) => {
    const n = Number(s);
    return Number.isFinite(n) ? roundCoordKey(n, 0.02).toFixed(2) : "0.00";
  });

  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/openmeteo/hourly";
  keyUrl.searchParams.set("latitude", latKeys.join(","));
  keyUrl.searchParams.set("longitude", lonKeys.join(","));
  keyUrl.searchParams.set("units", units);

  if (keyUrl.searchParams.get("lat")) keyUrl.searchParams.delete("lat");
  if (keyUrl.searchParams.get("lon")) keyUrl.searchParams.delete("lon");
  if (keyUrl.searchParams.get("h")) { keyUrl.searchParams.set("hourly", keyUrl.searchParams.get("hourly") ?? keyUrl.searchParams.get("h")!); keyUrl.searchParams.delete("h"); }
  if (keyUrl.searchParams.get("tz")) { keyUrl.searchParams.set("timezone", keyUrl.searchParams.get("timezone") ?? keyUrl.searchParams.get("tz")!); keyUrl.searchParams.delete("tz"); }

  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildFavoritePreviewBatchUpstream(lats: string[], lons: string[], units: Units) {
  const temperatureUnit = units === "imperial" ? "fahrenheit" : "celsius";
  const windUnit = units === "imperial" ? "mph" : "kmh";
  const precipUnit = units === "imperial" ? "inch" : "mm";

  const upstream = new URL("https://api.open-meteo.com/v1/forecast");
  upstream.searchParams.set("latitude", lats.join(","));
  upstream.searchParams.set("longitude", lons.join(","));
  upstream.searchParams.set("hourly", "weather_code");
  upstream.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min");
  upstream.searchParams.set("forecast_days", "1");
  upstream.searchParams.set("timezone", "auto");
  upstream.searchParams.set("temperature_unit", temperatureUnit);
  upstream.searchParams.set("wind_speed_unit", windUnit);
  upstream.searchParams.set("precipitation_unit", precipUnit);
  return upstream.toString();
}

function buildFavoritePreviewBatchCacheKey(reqUrl: URL, lats: string[], lons: string[], units: Units) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/home/favorites-preview";
  keyUrl.search = "";
  keyUrl.searchParams.set(
    "lat",
    lats
      .map((raw) => {
        const n = Number(raw);
        return Number.isFinite(n) ? String(roundCoordKey(n, 0.05)) : "0";
      })
      .join(","),
  );
  keyUrl.searchParams.set(
    "lon",
    lons
      .map((raw) => {
        const n = Number(raw);
        return Number.isFinite(n) ? String(roundCoordKey(n, 0.05)) : "0";
      })
      .join(","),
  );
  keyUrl.searchParams.set("units", units);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildHomeSummaryCacheKey(reqUrl: URL, lat: number, lon: number, units: Units, days: number, model: string) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/home/summary";
  keyUrl.search = "";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.02)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.02)));
  keyUrl.searchParams.set("units", units);
  keyUrl.searchParams.set("days", String(days));
  keyUrl.searchParams.set("model", model);
  return new Request(keyUrl.toString(), { method: "GET" });
}

const WIND_VECTOR_TTL_SECONDS = 10 * 60;
const WIND_VECTOR_STALE_SECONDS = 30 * 60;
const WIND_VECTOR_VERSION = "wind-vectors-v2";

type WindVectorBbox = { west: number; south: number; east: number; north: number };

function parseWindVectorRequest(url: URL) {
  const readNumber = (key: string) => {
    const raw = url.searchParams.get(key);
    if (raw == null || raw.trim() === "") return NaN;
    return Number(raw);
  };
  const west = clampFloat(readNumber("west"), -180, 180, NaN);
  const south = clampFloat(readNumber("south"), -80, 80, NaN);
  const east = clampFloat(readNumber("east"), -180, 180, NaN);
  const north = clampFloat(readNumber("north"), -80, 80, NaN);
  const zoom = clampFloat(Number(url.searchParams.get("zoom")), 1, 14, 4);
  const units = parseUnits(url.searchParams.get("units"));

  if (![west, south, east, north].every(Number.isFinite)) {
    return { ok: false as const, error: "west, south, east, and north are required" };
  }
  if (west >= east || south >= north) {
    return { ok: false as const, error: "invalid bbox" };
  }

  return { ok: true as const, bbox: { west, south, east, north }, zoom, units };
}

function buildWindVectorPoints(bbox: WindVectorBbox, zoom: number) {
  const lonSpan = Math.max(0.01, bbox.east - bbox.west);
  const latSpan = Math.max(0.01, bbox.north - bbox.south);
  const aspect = Math.max(0.65, Math.min(2.4, lonSpan / latSpan));
  const base = zoom < 4 ? 7 : zoom < 6 ? 9 : zoom < 8 ? 12 : 15;
  const nx = Math.max(7, Math.min(22, Math.round(base * aspect)));
  const ny = Math.max(6, Math.min(17, Math.round(base / Math.sqrt(aspect))));
  const points: Array<{ lat: number; lon: number }> = [];

  for (let y = 0; y < ny; y += 1) {
    const ty = ny === 1 ? 0.5 : (y + 0.5) / ny;
    for (let x = 0; x < nx; x += 1) {
      const tx = nx === 1 ? 0.5 : (x + 0.5) / nx;
      points.push({
        lat: bbox.south + latSpan * ty,
        lon: bbox.west + lonSpan * tx,
      });
    }
  }

  return points.slice(0, 220);
}

function buildWindVectorCacheKey(reqUrl: URL, bbox: WindVectorBbox, zoom: number, units: Units) {
  const keyUrl = new URL(reqUrl.toString());
  const step = zoom < 5 ? 0.5 : zoom < 8 ? 0.25 : 0.12;
  keyUrl.pathname = "/__cache__/wind/vectors";
  keyUrl.search = "";
  keyUrl.searchParams.set(
    "bbox",
    [bbox.west, bbox.south, bbox.east, bbox.north].map((v) => roundCoordKey(v, step).toFixed(2)).join(","),
  );
  keyUrl.searchParams.set("zoom", String(Math.round(zoom * 2) / 2));
  keyUrl.searchParams.set("units", units);
  keyUrl.searchParams.set("v", WIND_VECTOR_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

async function fetchWindVectorsResponse(parsed: {
  bbox: WindVectorBbox;
  zoom: number;
  units: Units;
}) {
  const points = buildWindVectorPoints(parsed.bbox, parsed.zoom);
  const upstream = new URL("https://api.open-meteo.com/v1/forecast");
  upstream.searchParams.set("latitude", points.map((p) => p.lat.toFixed(4)).join(","));
  upstream.searchParams.set("longitude", points.map((p) => p.lon.toFixed(4)).join(","));
  upstream.searchParams.set("current", "wind_speed_10m,wind_direction_10m");
  upstream.searchParams.set("wind_speed_unit", "ms");
  upstream.searchParams.set("timezone", "UTC");

  const json: any = await fetchJsonWithTimeout(upstream.toString(), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const rows = Array.isArray(json) ? json : [json];
  const fetchedAt = new Date().toISOString();

  const features = rows
    .map((row: any, index: number) => {
      const point = points[index];
      if (!point) return null;
      const speedMps = safeNum(row?.current?.wind_speed_10m);
      const directionDeg = safeNum(row?.current?.wind_direction_10m);
      if (speedMps == null || directionDeg == null) return null;
      const speedMph = speedMps * 2.2369362921;
      const speedKmh = speedMps * 3.6;
      const labelValue = parsed.units === "metric" ? Math.round(speedKmh) : Math.round(speedMph);
      const labelUnit = parsed.units === "metric" ? "km/h" : "mph";
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [point.lon, point.lat] },
        properties: {
          id: `wind-${index}`,
          speedMps,
          speedMph,
          speedKmh,
          directionDeg,
          rotationDeg: (directionDeg + 180) % 360,
          label: `${labelValue} ${labelUnit}`,
          updatedAt: row?.current?.time ?? fetchedAt,
          source: "Open-Meteo",
        },
      };
    })
    .filter(Boolean);

  return new Response(
    JSON.stringify({
      ok: true,
      source: "Open-Meteo Forecast API",
      units: parsed.units,
      fetchedAt,
      pointCount: features.length,
      geojson: {
        type: "FeatureCollection",
        features,
      },
    }),
    { status: 200, headers: { "content-type": "application/json; charset=utf-8" } },
  );
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function buildAlmanacCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/almanac/climo/v14";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildFireContextCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/fire/context/v2";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
  return new Request(keyUrl.toString(), { method: "GET" });
}

async function fetchNceiJson(
  env: Env,
  path: "/stations" | "/data",
  params: Record<string, string | number>,
) {
  const u = new URL(`https://www.ncei.noaa.gov/cdo-web/api/v2${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    u.searchParams.append(k, String(v));
  }
  const res = await fetch(u.toString(), {
    headers: {
      token: env.NOAA_NCEI_TOKEN,
      accept: "application/json",
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`NOAA ${path} failed (${res.status})${txt ? ` ${txt.slice(0, 200)}` : ""}`);
  }
  return res.json<any>();
}

async function fetchNceiDataPages(
  env: Env,
  baseParams: Record<string, string | number>,
) {
  const limit = 250;
  let offset = 1;
  const results: any[] = [];
  while (true) {
    const json = await fetchNceiJson(env, "/data", { ...baseParams, limit, offset });
    const rows = Array.isArray(json?.results) ? json.results : [];
    results.push(...rows);
    if (rows.length < limit) break;
    offset += limit;
  }
  return results;
}

async function fetchNceiDailyChunk(
  env: Env,
  args: {
    stationId: string;
    startdate: string;
    enddate: string;
  },
) {
  const u = new URL("https://www.ncei.noaa.gov/cdo-web/api/v2/data");
  u.searchParams.set("datasetid", "GHCND");
  u.searchParams.set("stationid", args.stationId);
  u.searchParams.set("startdate", args.startdate);
  u.searchParams.set("enddate", args.enddate);
  u.searchParams.append("datatypeid", "TMAX");
  u.searchParams.append("datatypeid", "TMIN");
  u.searchParams.append("datatypeid", "PRCP");
  u.searchParams.set("limit", "1000");

  const res = await fetch(u.toString(), {
    headers: {
      token: env.NOAA_NCEI_TOKEN,
      accept: "application/json",
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`NOAA daily chunk failed (${res.status})${txt ? ` ${txt.slice(0, 200)}` : ""}`);
  }
  const json = await res.json<any>();
  return Array.isArray(json?.results) ? json.results : [];
}

function parseMonthFromIso(dateStr: string) {
  const m = Number(String(dateStr ?? "").slice(5, 7));
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
}

function normalizeTempToF(valueRaw: number, unitsHint: string) {
  const u = String(unitsHint ?? "").trim().toLowerCase();
  let v = valueRaw;
  if (u.includes("tenth") || u.includes("tenths")) v = v / 10;
  if (u.includes("c")) return (v * 9) / 5 + 32;
  if (u.includes("f")) return v;
  if (Math.abs(valueRaw) > 150) return valueRaw / 10;
  return valueRaw;
}

function normalizeMonthlyNormalPrecipToIn(valueRaw: number, unitsHint: string) {
  const u = String(unitsHint ?? "").trim().toLowerCase();
  let v = valueRaw;
  if (u.includes("tenth") || u.includes("tenths")) v = v / 10;
  if (u.includes("mm") || u.includes("millimeter")) return v / 25.4;
  return v;
}

async function findNearestNormalsStationForWorker(env: Env, lat: number, lon: number) {
  const rings = [1.5, 2.5, 4.0, 6.0];
  for (const d of rings) {
    const extent = `${lat - d},${lon - d},${lat + d},${lon + d}`;
    const json = await fetchNceiJson(env, "/stations", {
      datasetid: "NORMAL_MLY",
      extent,
      limit: 1000,
    });
    const results = Array.isArray(json?.results) ? json.results : [];
    const candidates = results
      .map((r: any) => {
        const la = Number(r?.latitude);
        const lo = Number(r?.longitude);
        if (!Number.isFinite(la) || !Number.isFinite(lo) || typeof r?.id !== "string") return null;
        return {
          id: r.id as string,
          name: typeof r?.name === "string" ? r.name : undefined,
          latitude: la,
          longitude: lo,
          elevation: Number.isFinite(Number(r?.elevation)) ? Number(r.elevation) : undefined,
          km: haversineKm(lat, lon, la, lo),
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => a.km - b.km);

    for (const c of candidates.slice(0, 5) as any[]) {
      try {
        const probe = await fetchNceiJson(env, "/data", {
          datasetid: "NORMAL_MLY",
          stationid: c.id,
          startdate: "2010-01-01",
          enddate: "2010-12-31",
          datatypeid: "MLY-TAVG-NORMAL",
          limit: 5,
        });
        if (Array.isArray(probe?.results) && probe.results.length) return c;
      } catch {
        continue;
      }
    }

    if (candidates.length) return candidates[0] as any;
  }
  throw new Error("No usable normals station found");
}


async function fetchMonthlyNormalsForWorker(env: Env, stationId: string) {
  const [tavg, tmin, tmax, prcp] = await Promise.all([
    fetchNceiJson(env, "/data", {
      datasetid: "NORMAL_MLY",
      stationid: stationId,
      startdate: "2010-01-01",
      enddate: "2010-12-31",
      datatypeid: "MLY-TAVG-NORMAL",
      units: "standard",
      limit: 1000,
    }),
    fetchNceiJson(env, "/data", {
      datasetid: "NORMAL_MLY",
      stationid: stationId,
      startdate: "2010-01-01",
      enddate: "2010-12-31",
      datatypeid: "MLY-TMIN-NORMAL",
      units: "standard",
      limit: 1000,
    }),
    fetchNceiJson(env, "/data", {
      datasetid: "NORMAL_MLY",
      stationid: stationId,
      startdate: "2010-01-01",
      enddate: "2010-12-31",
      datatypeid: "MLY-TMAX-NORMAL",
      units: "standard",
      limit: 1000,
    }),
    fetchNceiJson(env, "/data", {
      datasetid: "NORMAL_MLY",
      stationid: stationId,
      startdate: "2010-01-01",
      enddate: "2010-12-31",
      datatypeid: "MLY-PRCP-NORMAL",
      units: "standard",
      limit: 1000,
    }).catch(() => ({ results: [] })),
  ]);

  const normals = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    tavgF: null as number | null,
    tminF: null as number | null,
    tmaxF: null as number | null,
  }));
  const precipMonthlyIn = Array.from({ length: 12 }, () => null as number | null);

  const ingestTemp = (payload: any, kind: "tavgF" | "tminF" | "tmaxF") => {
    const rows = Array.isArray(payload?.results) ? payload.results : [];
    for (const row of rows) {
      const month = parseMonthFromIso(String(row?.date ?? ""));
      const value = Number(row?.value);
      if (!month || !Number.isFinite(value)) continue;
      normals[month - 1][kind] = normalizeTempToF(value, String(row?.units ?? payload?.metadata?.units ?? payload?.units ?? ""));
    }
  };

  ingestTemp(tavg, "tavgF");
  ingestTemp(tmin, "tminF");
  ingestTemp(tmax, "tmaxF");

  const precipRows = Array.isArray(prcp?.results) ? prcp.results : [];
  for (const row of precipRows) {
    const month = parseMonthFromIso(String(row?.date ?? ""));
    const value = Number(row?.value);
    if (!month || !Number.isFinite(value)) continue;
    precipMonthlyIn[month - 1] = normalizeMonthlyNormalPrecipToIn(
      value,
      String(row?.units ?? prcp?.metadata?.units ?? prcp?.units ?? "")
    );
  }

  return { normals, precipMonthlyIn };
}

function hasUsableMonthlyNormalsForWorker(normals: Array<{ tminF: number | null; tmaxF: number | null }>) {
  return normals.filter((m) => Number.isFinite(m.tminF) && Number.isFinite(m.tmaxF)).length >= 10;
}

function openMeteoArchiveValue(value: any) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchMonthlyNormalsFromOpenMeteoArchive(lat: number, lon: number) {
  const currentYear = new Date().getUTCFullYear();
  const endYear = currentYear - 2;
  const startYear = endYear - 9;

  const upstream = new URL("https://archive-api.open-meteo.com/v1/archive");
  upstream.searchParams.set("latitude", String(lat));
  upstream.searchParams.set("longitude", String(lon));
  upstream.searchParams.set("start_date", `${startYear}-01-01`);
  upstream.searchParams.set("end_date", `${endYear}-12-31`);
  upstream.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_sum");
  upstream.searchParams.set("temperature_unit", "fahrenheit");
  upstream.searchParams.set("precipitation_unit", "inch");
  upstream.searchParams.set("timezone", "auto");

  const res = await fetch(upstream.toString());
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Open-Meteo archive normals failed (${res.status})${txt ? ` ${txt.slice(0, 200)}` : ""}`);
  }

  const json = await res.json<any>();
  const daily = json?.daily ?? {};
  const time = Array.isArray(daily?.time) ? daily.time : [];
  const tmax = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : [];
  const tmin = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : [];
  const prcp = Array.isArray(daily?.precipitation_sum) ? daily.precipitation_sum : [];

  const minSum = new Array<number>(12).fill(0);
  const maxSum = new Array<number>(12).fill(0);
  const avgSum = new Array<number>(12).fill(0);
  const tempCount = new Array<number>(12).fill(0);
  const precipSum = new Array<number>(12).fill(0);
  const precipYearMonths = Array.from({ length: 12 }, () => new Set<string>());

  for (let i = 0; i < time.length; i++) {
    const dateStr = String(time[i] ?? "").slice(0, 10);
    if (!dateStr) continue;
    const month = Number(dateStr.slice(5, 7));
    if (!Number.isFinite(month) || month < 1 || month > 12) continue;
    const monthIdx = month - 1;
    const minVal = openMeteoArchiveValue(tmin[i]);
    const maxVal = openMeteoArchiveValue(tmax[i]);
    const precipVal = openMeteoArchiveValue(prcp[i]);

    if (minVal != null && maxVal != null) {
      minSum[monthIdx] += minVal;
      maxSum[monthIdx] += maxVal;
      avgSum[monthIdx] += (minVal + maxVal) / 2;
      tempCount[monthIdx] += 1;
    }

    if (precipVal != null) {
      precipSum[monthIdx] += precipVal;
      precipYearMonths[monthIdx].add(dateStr.slice(0, 7));
    }
  }

  const normals = Array.from({ length: 12 }, (_, idx) => {
    const count = tempCount[idx];
    return {
      month: idx + 1,
      tavgF: count ? avgSum[idx] / count : null,
      tminF: count ? minSum[idx] / count : null,
      tmaxF: count ? maxSum[idx] / count : null,
    };
  });
  const precipMonthlyIn = precipSum.map((sum, idx) => {
    const count = precipYearMonths[idx].size;
    return count ? sum / count : null;
  });

  if (!hasUsableMonthlyNormalsForWorker(normals)) {
    throw new Error("Open-Meteo archive normals did not return enough temperature coverage");
  }

  return {
    station: {
      id: `OPEN-METEO:${roundCoordKey(lat, 0.05)},${roundCoordKey(lon, 0.05)}`,
      name: "Open-Meteo Archive Grid",
      latitude: lat,
      longitude: lon,
      elevation: Number.isFinite(Number(json?.elevation)) ? Number(json.elevation) : undefined,
    },
    normals,
    precipMonthlyIn,
    diagnostics: {
      baselineStartYear: startYear,
      baselineEndYear: endYear,
    },
  };
}

async function resolveRecentGhcndStationForWorker(env: Env, lat: number, lon: number) {
  const today = new Date();
  const recentCutoff = new Date(today.getTime() - 365 * 2 * 86400000).toISOString().slice(0, 10);
  const enddate = today.toISOString().slice(0, 10);
  const extents = [0.75, 1.5, 3.0];

  for (const extentDeg of extents) {
    const south = lat - extentDeg;
    const west = lon - extentDeg;
    const north = lat + extentDeg;
    const east = lon + extentDeg;
    const json = await fetchNceiJson(env, "/stations", {
      datasetid: "GHCND",
      datatypeid: "TMAX",
      extent: `${south},${west},${north},${east}`,
      startdate: "1950-01-01",
      enddate,
      limit: 1000,
      sortfield: "datacoverage",
      sortorder: "desc",
    });
    const rows = Array.isArray(json?.results) ? json.results : [];
    const scored = rows
      .map((r: any) => {
        const la = Number(r?.latitude);
        const lo = Number(r?.longitude);
        if (!Number.isFinite(la) || !Number.isFinite(lo) || typeof r?.id !== "string") return null;
        const maxdate = String(r?.maxdate ?? "").slice(0, 10);
        if (!maxdate || maxdate < recentCutoff) return null;
        const mindate = String(r?.mindate ?? "").slice(0, 10);
        const minY = Number(mindate.slice(0, 4));
        const dc = Number(r?.datacoverage);
        const longRecordBonus = minY <= 1950 ? 1 : minY <= 1970 ? 0.7 : minY <= 1990 ? 0.4 : 0;
        const distPenalty = Math.min(1, haversineKm(lat, lon, la, lo) / 60);
        const score = (Number.isFinite(dc) ? dc : 0) * 3 + longRecordBonus * 1.5 - distPenalty * 0.75;
        return { id: r.id as string, score };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.score - a.score);
    if (scored.length) return scored[0].id as string;
  }
  throw new Error("No recent GHCND station found");
}

async function fetchPriorYearSeriesForWorker(env: Env, stationId: string, year: number) {
  const monthChunks = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const startdate = `${year}-${String(month).padStart(2, "0")}-01`;
    const enddate = new Date(year, month, 0).toISOString().slice(0, 10);
    return { startdate, enddate };
  });

  const monthResults = await Promise.allSettled(
    monthChunks.map((chunk) =>
      fetchNceiDailyChunk(env, {
        stationId,
        startdate: chunk.startdate,
        enddate: chunk.enddate,
      }),
    ),
  );

  const all = monthResults.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

  const tminF = new Array<number>(365).fill(NaN);
  const tmaxF = new Array<number>(365).fill(NaN);
  const precipDailyIn = new Array<number | null>(365).fill(null);
  const precipMonthlyIn = new Array<number | null>(12).fill(0);

  for (const row of all) {
    const dateStr = String(row?.date ?? "").slice(0, 10);
    if (!dateStr) continue;
    const date = new Date(`${dateStr}T12:00:00`);
    if (!Number.isFinite(date.getTime())) continue;
    const month = date.getMonth();
    if (month === 1 && date.getDate() === 29) continue;
    const doy = Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000);
    const idx = doy > 59 && new Date(date.getFullYear(), 1, 29).getDate() === 29 ? doy - 2 : doy - 1;
    const value = Number(row?.value);
    if (!Number.isFinite(value) || idx < 0 || idx >= 365) continue;
    const datatype = String(row?.datatype ?? "");
    if (datatype === "TMIN") tminF[idx] = (value / 10) * 9 / 5 + 32;
    if (datatype === "TMAX") tmaxF[idx] = (value / 10) * 9 / 5 + 32;
    if (datatype === "PRCP") {
      const inches = (value / 10) / 25.4;
      precipDailyIn[idx] = inches;
      precipMonthlyIn[month] = (precipMonthlyIn[month] ?? 0) + inches;
    }
  }

  return { tminF, tmaxF, precipDailyIn, precipMonthlyIn };
}

async function fetchPriorYearSeriesFromOpenMeteo(lat: number, lon: number, year: number) {
  const upstream = new URL("https://archive-api.open-meteo.com/v1/archive");
  upstream.searchParams.set("latitude", String(lat));
  upstream.searchParams.set("longitude", String(lon));
  upstream.searchParams.set("start_date", `${year}-01-01`);
  upstream.searchParams.set("end_date", `${year}-12-31`);
  upstream.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_sum");
  upstream.searchParams.set("temperature_unit", "fahrenheit");
  upstream.searchParams.set("precipitation_unit", "inch");
  upstream.searchParams.set("timezone", "auto");

  const res = await fetch(upstream.toString());
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Open-Meteo archive failed (${res.status})${txt ? ` ${txt.slice(0, 200)}` : ""}`);
  }

  const json = await res.json<any>();
  const daily = json?.daily ?? {};
  const time = Array.isArray(daily?.time) ? daily.time : [];
  const tmax = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : [];
  const tmin = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : [];
  const prcp = Array.isArray(daily?.precipitation_sum) ? daily.precipitation_sum : [];

  const tminF = new Array<number>(365).fill(NaN);
  const tmaxF = new Array<number>(365).fill(NaN);
  const precipDailyIn = new Array<number | null>(365).fill(null);
  const precipMonthlyIn = new Array<number | null>(12).fill(0);

  for (let i = 0; i < time.length; i++) {
    const dateStr = String(time[i] ?? "").slice(0, 10);
    if (!dateStr) continue;
    const date = new Date(`${dateStr}T12:00:00`);
    if (!Number.isFinite(date.getTime())) continue;
    const month = date.getMonth();
    if (month === 1 && date.getDate() === 29) continue;
    const doy = Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000);
    const idx = doy > 59 && new Date(date.getFullYear(), 1, 29).getDate() === 29 ? doy - 2 : doy - 1;
    if (idx < 0 || idx >= 365) continue;

    const minVal = Number(tmin[i]);
    const maxVal = Number(tmax[i]);
    const precipVal = Number(prcp[i]);
    if (Number.isFinite(minVal)) tminF[idx] = minVal;
    if (Number.isFinite(maxVal)) tmaxF[idx] = maxVal;
    if (Number.isFinite(precipVal)) {
      precipDailyIn[idx] = precipVal;
      precipMonthlyIn[month] = (precipMonthlyIn[month] ?? 0) + precipVal;
    }
  }

  return { tminF, tmaxF, precipDailyIn, precipMonthlyIn };
}

/* =============================================================================
 * Astro helpers
 * ============================================================================= */

function utcOffsetSecondsToIsoOffset(seconds: number) {
  const sign = seconds >= 0 ? "+" : "-";
  const abs = Math.abs(seconds);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  return `${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function moonPhaseDegreesToIlluminationPct(deg: number | null) {
  if (deg == null || !Number.isFinite(deg)) return null;
  const rad = (deg * Math.PI) / 180;
  const illumination01 = (1 - Math.cos(rad)) / 2;
  return Math.round(Math.max(0, Math.min(1, illumination01)) * 100);
}

function moonPhaseLabelFromDegrees(deg: number | null) {
  if (deg == null || !Number.isFinite(deg)) return "—";
  const p = ((deg % 360) + 360) % 360;
  if (p < 22.5) return "New Moon";
  if (p < 67.5) return "Waxing Crescent";
  if (p < 112.5) return "First Quarter";
  if (p < 157.5) return "Waxing Gibbous";
  if (p < 202.5) return "Full Moon";
  if (p < 247.5) return "Waning Gibbous";
  if (p < 292.5) return "Last Quarter";
  if (p < 337.5) return "Waning Crescent";
  return "New Moon";
}

function extractMoonPhaseDegrees(props: any): number | null {
  const candidates = [
    props?.moonphase?.value,
    props?.moonphase,
    props?.moonposition?.phase,
    props?.moonposition?.value,
    props?.phase?.value,
    props?.phase,
  ];

  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c)) return c;
    if (typeof c === "string") {
      const n = Number(c);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function buildAstroLocationCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/astro/location/v11";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.02)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.02)));
  const placeName = reqUrl.searchParams.get("placeName");
  if (placeName) keyUrl.searchParams.set("placeName", placeName);
  return new Request(keyUrl.toString(), { method: "GET" });
}

async function fetchJsonWithHeaders(url: string, headers?: Record<string, string>) {
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      ...headers,
    },
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${txt ? ` ${txt.slice(0, 300)}` : ""}`);
  }

  return res.json();
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number, headers?: Record<string, string>) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        accept: "application/json",
        ...headers,
      },
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}${txt ? ` ${txt.slice(0, 300)}` : ""}`);
    }

    return res.json<any>();
  } finally {
    clearTimeout(t);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs: number, headers?: Record<string, string>) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}${txt ? ` ${txt.slice(0, 300)}` : ""}`);
    }

    return res.text();
  } finally {
    clearTimeout(t);
  }
}

type OpcLightningFile = {
  name: string;
  url: string;
  validTime: string | null;
  modified: string | null;
  size: string | null;
};

function opcLightningValidTimeFromName(name: string) {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\.\d+\.(?:grb2|gem|gz)$/i.exec(name);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  return `${y}-${mo}-${d}T${h}:${mi}:00Z`;
}

function parseOpcLightningDirectory(html: string, minutes: 15 | 30): OpcLightningFile[] {
  const files: OpcLightningFile[] = [];
  const rowPattern =
    /<tr><td><a href="([^"]+)">([^<]+\.(?:grb2|gem|gz))<\/a><\/td><td[^>]*>([^<]*)<\/td><td[^>]*>([^<]*)<\/td><\/tr>/gi;

  let match: RegExpExecArray | null;
  while ((match = rowPattern.exec(html))) {
    const href = match[1];
    const name = match[2];
    if (/^latest\./i.test(name)) continue;
    const modified = match[3]?.replace(/\s+/g, " ").trim() || null;
    const size = match[4]?.replace(/\s+/g, " ").trim() || null;
    const folder = minutes === 15 ? "ltng_15" : "ltng_30";
    files.push({
      name,
      url: `${OPC_LIGHTNING_DENSITY_BASE}/${folder}/${href}`,
      validTime: opcLightningValidTimeFromName(name),
      modified,
      size,
    });
  }

  return files.sort((a, b) => String(a.validTime || a.name).localeCompare(String(b.validTime || b.name)));
}

async function fetchOpcLightningWindow(minutes: 15 | 30) {
  const folder = minutes === 15 ? "ltng_15" : "ltng_30";
  const url = `${OPC_LIGHTNING_DENSITY_BASE}/${folder}/`;
  const html = await fetchTextWithTimeout(url, 9000, {
    accept: "text/html",
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const files = parseOpcLightningDirectory(html, minutes);
  const latest = files.at(-1) ?? null;
  return {
    minutes,
    sourceUrl: url,
    latest,
    recent: files.slice(-8).reverse(),
  };
}

async function buildOpcLightningPayload() {
  const windows = await Promise.all([fetchOpcLightningWindow(15), fetchOpcLightningWindow(30)]);
  return {
    ok: true,
    version: LIGHTNING_OPC_VERSION,
    provider: "NOAA/NWS/NCEP Ocean Prediction Center",
    product: "Lightning Strike Density",
    updatedAt: new Date().toISOString(),
    sourceUrl: OPC_LIGHTNING_DENSITY_BASE,
    windows,
    mapLayerReady: true,
    normalization:
      "OMNIwx decodes the official GRIB2 JPEG2000 grids in the worker and exposes a compact GeoJSON density-cell layer for Maps.",
    safety:
      "Use lightning density for storm awareness only. It is not an exact ground-strike alert or an all-clear signal.",
    nextStep:
      "Future refinement can convert the same decoded grid into smoother raster tiles or contour polygons, but the current layer is already georeferenced and source-backed.",
    meta: {
      ttlSeconds: LIGHTNING_OPC_TTL_SECONDS,
      staleSeconds: LIGHTNING_OPC_STALE_SECONDS,
    },
  };
}

function readGribSignedMicroDegrees(buf: Uint8Array, offset: number) {
  const raw =
    ((buf[offset] ?? 0) * 0x1000000) +
    ((buf[offset + 1] ?? 0) << 16) +
    ((buf[offset + 2] ?? 0) << 8) +
    (buf[offset + 3] ?? 0);
  if (raw === 0xffffffff) return null;
  const sign = raw & 0x80000000 ? -1 : 1;
  const magnitude = raw & 0x7fffffff;
  return (sign * magnitude) / 1_000_000;
}

function readUInt32BE(buf: Uint8Array, offset: number) {
  return (
    ((buf[offset] ?? 0) * 0x1000000) +
    ((buf[offset + 1] ?? 0) << 16) +
    ((buf[offset + 2] ?? 0) << 8) +
    (buf[offset + 3] ?? 0)
  );
}

function readUInt16BE(buf: Uint8Array, offset: number) {
  return ((buf[offset] ?? 0) << 8) + (buf[offset + 1] ?? 0);
}

function normalizeLon(lon: number) {
  let next = lon;
  while (next > 180) next -= 360;
  while (next < -180) next += 360;
  return next;
}

function opcLightningColor(value: number) {
  if (value >= 40) return "#f43f5e";
  if (value >= 20) return "#fb923c";
  if (value >= 10) return "#facc15";
  if (value >= 5) return "#22c55e";
  if (value >= 2) return "#38bdf8";
  return "#67e8f9";
}

function parseOpcLightningGrib(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 32 || String.fromCharCode(...bytes.slice(0, 4)) !== "GRIB" || bytes[7] !== 2) {
    throw new Error("Unsupported OPC lightning GRIB payload");
  }

  const messageLength = Number((BigInt(readUInt32BE(bytes, 8)) << 32n) + BigInt(readUInt32BE(bytes, 12)));
  let offset = 16;
  let section3: Uint8Array | null = null;
  let section5: Uint8Array | null = null;
  let jpeg2000Payload: Uint8Array | null = null;

  while (offset < Math.min(bytes.length, messageLength) - 4) {
    const sectionLength = readUInt32BE(bytes, offset);
    const section = bytes[offset + 4];
    if (!sectionLength || offset + sectionLength > bytes.length) break;
    const slice = bytes.slice(offset, offset + sectionLength);
    if (section === 3) section3 = slice;
    if (section === 5) section5 = slice;
    if (section === 7) jpeg2000Payload = bytes.slice(offset + 5, offset + sectionLength);
    offset += sectionLength;
  }

  if (!section3 || !section5 || !jpeg2000Payload) {
    throw new Error("OPC lightning GRIB is missing grid, data representation, or JPEG2000 sections");
  }

  const template3 = readUInt16BE(section3, 12);
  const template5 = readUInt16BE(section5, 9);
  if (template3 !== 0 || template5 !== 40) {
    throw new Error(`Unsupported OPC lightning GRIB templates grid=${template3} data=${template5}`);
  }

  const ni = readUInt32BE(section3, 30);
  const nj = readUInt32BE(section3, 34);
  const lat1 = readGribSignedMicroDegrees(section3, 46);
  const lon1 = readGribSignedMicroDegrees(section3, 50);
  const lat2 = readGribSignedMicroDegrees(section3, 55);
  const lon2 = readGribSignedMicroDegrees(section3, 59);
  const di = readUInt32BE(section3, 63) / 1_000_000;
  const dj = readUInt32BE(section3, 67) / 1_000_000;

  if (!ni || !nj || lat1 == null || lon1 == null || lat2 == null || lon2 == null) {
    throw new Error("OPC lightning GRIB has incomplete grid metadata");
  }

  const image = new JpxImage();
  image.parse(Buffer.from(jpeg2000Payload));
  const tile = image.tiles?.[0];
  if (!tile?.items || image.width !== ni || image.height !== nj) {
    throw new Error(`OPC lightning JPEG2000 dimensions ${image.width}x${image.height} do not match grid ${ni}x${nj}`);
  }

  return {
    values: tile.items,
    width: ni,
    height: nj,
    lat1,
    lon1,
    lat2,
    lon2,
    di: di || Math.abs(lon2 - lon1) / Math.max(1, ni - 1),
    dj: dj || Math.abs(lat2 - lat1) / Math.max(1, nj - 1),
  };
}

function buildOpcLightningGeoJsonFromGrid(
  grid: ReturnType<typeof parseOpcLightningGrib>,
  opts?: { binDegrees?: number; maxFeatures?: number; threshold?: number },
) {
  const binDegrees = Math.max(0.1, Math.min(1.5, opts?.binDegrees ?? 0.35));
  const maxFeatures = Math.max(100, Math.min(3000, opts?.maxFeatures ?? 1400));
  const threshold = Math.max(1, Math.min(255, opts?.threshold ?? 1));
  const cells = new Map<
    string,
    { lonBin: number; latBin: number; max: number; sum: number; count: number }
  >();

  for (let idx = 0; idx < grid.values.length; idx++) {
    const value = grid.values[idx] ?? 0;
    if (value < threshold) continue;
    const x = idx % grid.width;
    const y = Math.floor(idx / grid.width);
    const lonRaw = grid.lon1 + x * grid.di;
    const lon = normalizeLon(lonRaw);
    const lat = grid.lat1 + y * grid.dj;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const lonBin = Math.floor(lon / binDegrees);
    const latBin = Math.floor(lat / binDegrees);
    const key = `${lonBin}:${latBin}`;
    const current = cells.get(key);
    if (current) {
      current.max = Math.max(current.max, value);
      current.sum += value;
      current.count += 1;
    } else {
      cells.set(key, { lonBin, latBin, max: value, sum: value, count: 1 });
    }
  }

  const ranked = [...cells.values()]
    .sort((a, b) => b.max - a.max || b.sum - a.sum)
    .slice(0, maxFeatures)
    .sort((a, b) => a.latBin - b.latBin || a.lonBin - b.lonBin);

  const features = ranked.map((cell) => {
    const west = cell.lonBin * binDegrees;
    const east = west + binDegrees;
    const south = cell.latBin * binDegrees;
    const north = south + binDegrees;
    const avg = cell.sum / Math.max(1, cell.count);
    return {
      type: "Feature",
      properties: {
        kind: "lightning-density",
        maxDensity: cell.max,
        avgDensity: Number(avg.toFixed(1)),
        sampleCount: cell.count,
        fillColor: opcLightningColor(cell.max),
        strokeColor: opcLightningColor(cell.max),
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
          ],
        ],
      },
    };
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

function parseOpcLightningGeoJsonParams(url: URL) {
  const windowRaw = Number(url.searchParams.get("window") || "15");
  const minutes: 15 | 30 = windowRaw === 30 ? 30 : 15;
  const binDegrees = Number(url.searchParams.get("binDegrees") || "0.35");
  const threshold = Number(url.searchParams.get("threshold") || "1");
  const maxFeatures = Number(url.searchParams.get("maxFeatures") || "1400");
  return {
    minutes,
    binDegrees: Number.isFinite(binDegrees) ? binDegrees : 0.35,
    threshold: Number.isFinite(threshold) ? threshold : 1,
    maxFeatures: Number.isFinite(maxFeatures) ? maxFeatures : 1400,
  };
}

async function buildOpcLightningGeoJsonPayload(url: URL) {
  const params = parseOpcLightningGeoJsonParams(url);
  const window = await fetchOpcLightningWindow(params.minutes);
  const latest = window.latest;
  if (!latest?.url) {
    throw new Error(`No OPC lightning ${params.minutes}-minute GRIB2 file is available`);
  }

  const res = await fetch(latest.url, {
    headers: {
      accept: "application/octet-stream,*/*",
      "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    },
  });
  if (!res.ok) {
    throw new Error(`OPC lightning GRIB fetch failed: HTTP ${res.status}`);
  }
  const grid = parseOpcLightningGrib(await res.arrayBuffer());
  const geojson = buildOpcLightningGeoJsonFromGrid(grid, params);
  return {
    ...geojson,
    properties: {
      provider: "NOAA/NWS/NCEP Ocean Prediction Center",
      product: "Lightning Strike Density",
      sourceUrl: latest.url,
      validTime: latest.validTime,
      modified: latest.modified,
      windowMinutes: params.minutes,
      binDegrees: Math.max(0.1, Math.min(1.5, params.binDegrees)),
      threshold: Math.max(1, Math.min(255, params.threshold)),
      mapLayerReady: true,
      safety: "Storm awareness only. This is not a strike-by-strike lightning safety alert.",
      grid: {
        width: grid.width,
        height: grid.height,
        lat1: grid.lat1,
        lon1: normalizeLon(grid.lon1),
        lat2: grid.lat2,
        lon2: normalizeLon(grid.lon2),
      },
    },
  };
}

const AVIATION_NORTH_AMERICA_BBOX = { south: 5, west: -170, north: 84, east: -45 } as const;

function emptyFeatureCollection() {
  return { type: "FeatureCollection", features: [] as any[] };
}

function asWorkerFeatureCollection(value: any) {
  if (value?.type === "FeatureCollection" && Array.isArray(value.features)) {
    return { type: "FeatureCollection", features: value.features.filter(Boolean) };
  }
  return emptyFeatureCollection();
}

async function fetchAwcFeatureCollection(path: string) {
  const url = `https://aviationweather.gov/api/data${path}`;
  const json = await fetchJsonWithTimeout(url, 12000, {
    accept: "application/geo+json, application/json",
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  return asWorkerFeatureCollection(json);
}

type NwsDeskProduct = {
  id: string | null;
  type: string;
  title: string | null;
  issuedAt: string | null;
  url: string | null;
  text: string | null;
};

type NwsDeskPayload = {
  ok: boolean;
  version: string;
  source: string;
  generatedAt: string;
  updatedAt: string | null;
  office: {
    id: string | null;
    forecastOffice: string | null;
    radarStation: string | null;
  };
  headline: string;
  summary: string;
  hazards: string[];
  timing: string | null;
  confidence: "Low" | "Moderate" | "High" | null;
  products: {
    afd: NwsDeskProduct | null;
    hwo: NwsDeskProduct | null;
  };
  verification: {
    station: {
      id: string | null;
      name: string | null;
      distanceMiles: number | null;
      observedAt: string | null;
    } | null;
    observed: {
      temperatureF: number | null;
      dewPointF: number | null;
      windMph: number | null;
      gustMph: number | null;
    } | null;
    nwsForecast: {
      name: string | null;
      startTime: string | null;
      endTime: string | null;
      comparisonTime: string | null;
      alignedToObservation: boolean;
      temperatureF: number | null;
      windMph: number | null;
      precipChancePct: number | null;
      shortForecast: string | null;
    } | null;
  };
  severeSetup: {
    day: 1;
    categorical: {
      code: number | null;
      officialCode: string | null;
      label: string;
      valid: string | null;
      expires: string | null;
      issuedAt: string | null;
    };
    probabilities: {
      tornadoPct: number | null;
      hailPct: number | null;
      windPct: number | null;
    };
    primaryHazard: "Tornado" | "Hail" | "Wind" | "General thunderstorms" | "No organized severe risk";
    activeWatch: {
      event: string;
      headline: string | null;
      ends: string | null;
    } | null;
    summary: string;
    source: string;
  } | null;
  alertChanges: Array<{
    id: string;
    event: string;
    changeType: "Issued" | "Updated" | "Extended" | "Upgraded" | "Replaced" | "Cancelled";
    sent: string | null;
    ends: string | null;
    headline: string | null;
    previousSent: string | null;
  }>;
  errors: string[];
};

type NwsStormReport = {
  id: string | null;
  issuedAt: string | null;
  event: string;
  location: string | null;
  countyState: string | null;
  magnitude: string | null;
  source: string | null;
  remarks: string | null;
  lat: number | null;
  lon: number | null;
  distanceMiles: number | null;
};

type NwsStormReportsPayload = {
  ok: boolean;
  version: string;
  source: string;
  generatedAt: string;
  updatedAt: string | null;
  office: {
    id: string | null;
    forecastOffice: string | null;
  };
  hours: number;
  summary: {
    count: number;
    closest: NwsStormReport | null;
    strongestWind: NwsStormReport | null;
    largestHail: NwsStormReport | null;
    latest: NwsStormReport | null;
  };
  reports: NwsStormReport[];
  errors: string[];
};

type NwsForecastPeriod = {
  name: string | null;
  startTime: string | null;
  endTime: string | null;
  isDaytime: boolean | null;
  temperature: number | null;
  temperatureUnit: string | null;
  windSpeed: string | null;
  windDirection: string | null;
  precipitationChancePct: number | null;
  shortForecast: string | null;
  detailedForecast: string | null;
};

type NwsForecastPeriodsPayload = {
  ok: true;
  version: string;
  source: "NOAA / NWS";
  generatedAt: string;
  updatedAt: string | null;
  sourceUrl: string | null;
  coverage: "available" | "unavailable";
  periods: NwsForecastPeriod[];
};

type AtmosphericAnalysisProductId =
  | "wpc-surface-analysis"
  | "spc-precipitable-water"
  | "spc-surface-cape"
  | "spc-pressure-tendency"
  | "spc-mid-level-lapse-rates";

type AtmosphericAnalysisProduct = {
  id: AtmosphericAnalysisProductId;
  name: string;
  shortName: string;
  group: "surface" | "diagnostic";
  source: string;
  sourceUrl: string;
  imageUrl: string;
  validAt: string | null;
  fetchedAt: string;
  stale: boolean;
  coverage: "north-america" | "continental-us" | "regional-sector";
  availability: "available" | "unavailable";
  unavailableReason: string | null;
  learnTopicId: string;
  afdKeywords: string[];
};

type AtmosphericAnalysisPayload = {
  ok: true;
  version: string;
  generatedAt: string;
  products: AtmosphericAnalysisProduct[];
};

function buildNwsDeskCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/api/nws/desk";
  keyUrl.search = "";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
  keyUrl.searchParams.set("v", NWS_DESK_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildNwsStormReportsCacheKey(reqUrl: URL, lat: number, lon: number, hours: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/api/nws/storm-reports";
  keyUrl.search = "";
  keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
  keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
  keyUrl.searchParams.set("hours", String(hours));
  keyUrl.searchParams.set("v", NWS_STORM_REPORTS_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildNwsForecastCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/api/nws/forecast";
  keyUrl.search = "";
  keyUrl.searchParams.set("lat", lat.toFixed(4));
  keyUrl.searchParams.set("lon", lon.toFixed(4));
  keyUrl.searchParams.set("v", NWS_FORECAST_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

const ATMOSPHERIC_ANALYSIS_PRODUCTS: Array<Omit<AtmosphericAnalysisProduct, "validAt" | "fetchedAt" | "stale" | "availability" | "unavailableReason" | "imageUrl"> & { upstreamUrl: string }> = [
  {
    id: "wpc-surface-analysis",
    name: "Surface Analysis",
    shortName: "Surface",
    group: "surface",
    source: "NOAA WPC",
    sourceUrl: "https://www.wpc.ncep.noaa.gov/html/sfc2.shtml",
    upstreamUrl: "https://www.wpc.ncep.noaa.gov/sfc/90fwbg.gif",
    coverage: "north-america",
    learnTopicId: "front-types",
    afdKeywords: ["front", "boundary", "surface high", "surface low", "pressure gradient"],
  },
  {
    id: "spc-precipitable-water",
    name: "Precipitable Water",
    shortName: "PWAT",
    group: "diagnostic",
    source: "NOAA SPC RAP Mesoanalysis",
    sourceUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/",
    upstreamUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/s15/pwtr/pwtr_sf.gif",
    // SPC's s15 feed is a fixed regional sector, not a CONUS product.
    coverage: "regional-sector",
    learnTopicId: "precipitable-water",
    afdKeywords: ["moisture", "precipitable water", "pw", "monsoon"],
  },
  {
    id: "spc-surface-cape",
    name: "Surface-Based CAPE",
    shortName: "SBCAPE",
    group: "diagnostic",
    source: "NOAA SPC RAP Mesoanalysis",
    sourceUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/",
    upstreamUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/s15/sbcp/sbcp_sf.gif",
    coverage: "regional-sector",
    learnTopicId: "surface-based-cape",
    afdKeywords: ["instability", "cape", "thunderstorm", "convection"],
  },
  {
    id: "spc-pressure-tendency",
    name: "Pressure Tendency",
    shortName: "3-h pressure change",
    group: "diagnostic",
    source: "NOAA SPC RAP Mesoanalysis",
    sourceUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/",
    upstreamUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/s15/pchg/pchg.gif",
    coverage: "regional-sector",
    learnTopicId: "pressure-tendency",
    afdKeywords: ["pressure", "gradient", "high pressure", "low pressure"],
  },
  {
    id: "spc-mid-level-lapse-rates",
    name: "700–500 hPa Lapse Rates",
    shortName: "Mid-level lapse rates",
    group: "diagnostic",
    source: "NOAA SPC RAP Mesoanalysis",
    sourceUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/",
    upstreamUrl: "https://www.spc.noaa.gov/exper/mesoanalysis/s15/laps/laps_sf.gif",
    coverage: "regional-sector",
    learnTopicId: "mid-level-lapse-rates",
    afdKeywords: ["lapse rate", "instability", "cooling aloft", "steep lapse"],
  },
];

function atmosphericAnalysisProduct(id: string | null) {
  return ATMOSPHERIC_ANALYSIS_PRODUCTS.find((product) => product.id === id) ?? null;
}

function withinConus(lat: number, lon: number) {
  return lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66;
}

function buildAtmosphericAnalysisCacheKey(reqUrl: URL, lat: number, lon: number) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/api/nws/atmospheric-analysis";
  keyUrl.search = "";
  keyUrl.searchParams.set("conus", withinConus(lat, lon) ? "1" : "0");
  keyUrl.searchParams.set("v", ATMOSPHERIC_ANALYSIS_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

function buildAtmosphericAnalysisImageCacheKey(reqUrl: URL, id: AtmosphericAnalysisProductId) {
  const keyUrl = new URL(reqUrl.toString());
  keyUrl.pathname = "/__cache__/api/nws/atmospheric-analysis/image";
  keyUrl.search = "";
  keyUrl.searchParams.set("id", id);
  keyUrl.searchParams.set("v", ATMOSPHERIC_ANALYSIS_CACHE_VERSION);
  return new Request(keyUrl.toString(), { method: "GET" });
}

async function inspectAtmosphericProduct(product: (typeof ATMOSPHERIC_ANALYSIS_PRODUCTS)[number]) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(product.upstreamUrl, {
      method: "HEAD",
      signal: controller.signal,
      headers: { "User-Agent": WEATHER_FALLBACK_USER_AGENT },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const lastModified = response.headers.get("last-modified");
    const validAt = lastModified && Number.isFinite(Date.parse(lastModified)) ? new Date(lastModified).toISOString() : null;
    return { validAt, available: true as const, unavailableReason: null };
  } catch {
    return { validAt: null, available: false as const, unavailableReason: "Current product unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}

async function buildAtmosphericAnalysisPayload(reqUrl: URL, lat: number, lon: number): Promise<AtmosphericAnalysisPayload> {
  const generatedAt = new Date().toISOString();
  const conus = withinConus(lat, lon);
  const inspections = await Promise.all(ATMOSPHERIC_ANALYSIS_PRODUCTS.map((product) => inspectAtmosphericProduct(product)));
  const products = ATMOSPHERIC_ANALYSIS_PRODUCTS.map((product, index) => {
    const inspection = inspections[index];
    const coverageUnavailable = (product.coverage === "continental-us" && !conus) || product.coverage === "regional-sector";
    return {
      id: product.id,
      name: product.name,
      shortName: product.shortName,
      group: product.group,
      source: product.source,
      sourceUrl: product.sourceUrl,
      imageUrl: `${reqUrl.origin}/api/nws/atmospheric-analysis/image?id=${encodeURIComponent(product.id)}`,
      validAt: inspection.validAt,
      fetchedAt: generatedAt,
      stale: false,
      coverage: product.coverage,
      availability: coverageUnavailable || !inspection.available ? "unavailable" : "available",
      unavailableReason: product.coverage === "regional-sector"
        ? "This regional SPC sector is not verified for your location"
        : coverageUnavailable ? "Available over the continental United States" : inspection.unavailableReason,
      learnTopicId: product.learnTopicId,
      afdKeywords: product.afdKeywords,
    } satisfies AtmosphericAnalysisProduct;
  });
  return { ok: true, version: ATMOSPHERIC_ANALYSIS_CACHE_VERSION, generatedAt, products };
}

function normalizeNwsProductText(text: unknown) {
  return String(text ?? "")
    .replace(/\r/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function firstNonEmptyLine(text: string | null) {
  if (!text) return null;
  return text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !/^\$\$/.test(line)) ?? null;
}

function productIssuedAt(product: any): string | null {
  const raw = product?.issuanceTime ?? product?.issueTime ?? product?.updateTime ?? product?.validTime ?? product?.creationTime ?? null;
  return typeof raw === "string" && raw.trim() ? raw : null;
}

function normalizeNwsProduct(product: any, type: string): NwsDeskProduct | null {
  if (!product || typeof product !== "object") return null;
  const text = normalizeNwsProductText(product.productText ?? product.text ?? product.properties?.productText ?? "");
  const id = product.id ?? product["@id"] ?? product.properties?.id ?? null;
  const title = product.productName ?? product.title ?? product.properties?.productName ?? product.properties?.title ?? firstNonEmptyLine(text);
  const issuedAt = productIssuedAt(product);
  return {
    id: typeof id === "string" ? id : null,
    type,
    title: typeof title === "string" ? title.trim() : null,
    issuedAt,
    url: typeof id === "string" && id.startsWith("http") ? id : null,
    text: text || null,
  };
}

async function fetchLatestNwsTextProduct(type: "AFD" | "HWO", office: string): Promise<NwsDeskProduct | null> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const latestUrl = `https://api.weather.gov/products/types/${encodeURIComponent(type)}/locations/${encodeURIComponent(office)}/latest`;
  try {
    const latest = await fetchJsonWithTimeout(latestUrl, 9000, headers);
    return normalizeNwsProduct(latest, type);
  } catch {
    const listUrl = `https://api.weather.gov/products/types/${encodeURIComponent(type)}/locations/${encodeURIComponent(office)}`;
    const list = await fetchJsonWithTimeout(listUrl, 9000, headers);
    const first =
      Array.isArray(list?.["@graph"]) ? list["@graph"][0] :
      Array.isArray(list?.features) ? list.features[0]?.properties :
      Array.isArray(list?.products) ? list.products[0] :
      null;
    const productUrl = first?.["@id"] ?? first?.id ?? null;
    if (typeof productUrl !== "string" || !productUrl) return null;
    const product = await fetchJsonWithTimeout(productUrl, 9000, headers);
    return normalizeNwsProduct(product, type);
  }
}

function parseNwsWindMph(value: unknown) {
  const match = String(value ?? "").match(/(\d+(?:\.\d+)?)(?:\s*to\s*(\d+(?:\.\d+)?))?\s*mph/i);
  if (!match) return null;
  const low = Number(match[1]);
  const high = match[2] ? Number(match[2]) : low;
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
  return Math.round(((low + high) / 2) * 10) / 10;
}

function normalizeNwsForecastPeriod(period: any): NwsForecastPeriod {
  return {
    name: typeof period?.name === "string" ? period.name : null,
    startTime: typeof period?.startTime === "string" ? period.startTime : null,
    endTime: typeof period?.endTime === "string" ? period.endTime : null,
    isDaytime: typeof period?.isDaytime === "boolean" ? period.isDaytime : null,
    temperature: safeNum(period?.temperature),
    temperatureUnit: typeof period?.temperatureUnit === "string" ? period.temperatureUnit : null,
    windSpeed: typeof period?.windSpeed === "string" ? period.windSpeed : null,
    windDirection: typeof period?.windDirection === "string" ? period.windDirection : null,
    precipitationChancePct: nwsValueUnit(period?.probabilityOfPrecipitation),
    shortForecast: typeof period?.shortForecast === "string" ? period.shortForecast : null,
    detailedForecast: typeof period?.detailedForecast === "string" ? period.detailedForecast : null,
  };
}

async function buildNwsForecastPeriodsPayload(lat: number, lon: number): Promise<NwsForecastPeriodsPayload> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const generatedAt = new Date().toISOString();
  try {
    const pointsUrl = `https://api.weather.gov/points/${encodeURIComponent(lat.toFixed(4))},${encodeURIComponent(lon.toFixed(4))}`;
    const points = await fetchJsonWithTimeout(pointsUrl, 9000, headers);
    const forecastUrl = typeof points?.properties?.forecast === "string" ? points.properties.forecast : null;
    if (!forecastUrl) {
      return {
        ok: true,
        version: NWS_FORECAST_CACHE_VERSION,
        source: "NOAA / NWS",
        generatedAt,
        updatedAt: null,
        sourceUrl: null,
        coverage: "unavailable",
        periods: [],
      };
    }
    const forecast = await fetchJsonWithTimeout(forecastUrl, 9000, headers);
    const periods = Array.isArray(forecast?.properties?.periods)
      ? forecast.properties.periods.map(normalizeNwsForecastPeriod)
      : [];
    return {
      ok: true,
      version: NWS_FORECAST_CACHE_VERSION,
      source: "NOAA / NWS",
      generatedAt,
      updatedAt: typeof forecast?.properties?.updated === "string" ? forecast.properties.updated : null,
      sourceUrl: forecastUrl,
      coverage: periods.length ? "available" : "unavailable",
      periods,
    };
  } catch {
    // NWS point forecasts are only available within its supported geographic coverage.
    return {
      ok: true,
      version: NWS_FORECAST_CACHE_VERSION,
      source: "NOAA / NWS",
      generatedAt,
      updatedAt: null,
      sourceUrl: null,
      coverage: "unavailable",
      periods: [],
    };
  }
}

async function fetchNwsDeskVerification(
  lat: number,
  lon: number,
  pointProps: any,
): Promise<NwsDeskPayload["verification"]> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const stationsUrl = typeof pointProps?.observationStations === "string" ? pointProps.observationStations : null;
  const forecastUrl = typeof pointProps?.forecast === "string" ? pointProps.forecast : null;

  const [stationsResult, forecastResult] = await Promise.allSettled([
    stationsUrl ? fetchJsonWithTimeout(stationsUrl, 9000, headers) : Promise.resolve(null),
    forecastUrl ? fetchJsonWithTimeout(forecastUrl, 9000, headers) : Promise.resolve(null),
  ]);

  const stations = stationsResult.status === "fulfilled" ? stationsResult.value : null;
  const stationFeature = Array.isArray(stations?.features) ? stations.features[0] : null;
  const stationUrl =
    (typeof stationFeature?.id === "string" ? stationFeature.id : null) ??
    (Array.isArray(stations?.observationStations) && typeof stations.observationStations[0] === "string"
      ? stations.observationStations[0]
      : null);

  let station: NwsDeskPayload["verification"]["station"] = null;
  let observed: NwsDeskPayload["verification"]["observed"] = null;
  if (stationUrl) {
    try {
      const latest = await fetchJsonWithTimeout(`${stationUrl.replace(/\/+$/, "")}/observations/latest`, 9000, headers);
      const obs = latest?.properties ?? {};
      const coords = Array.isArray(stationFeature?.geometry?.coordinates) ? stationFeature.geometry.coordinates : [];
      const stationLon = safeNum(coords[0]);
      const stationLat = safeNum(coords[1]);
      const stationId =
        typeof stationFeature?.properties?.stationIdentifier === "string"
          ? stationFeature.properties.stationIdentifier
          : stationUrl.split("/").filter(Boolean).pop() ?? null;
      station = {
        id: stationId,
        name: typeof stationFeature?.properties?.name === "string" ? stationFeature.properties.name : null,
        distanceMiles:
          stationLat != null && stationLon != null
            ? Math.round(distanceMiles(lat, lon, stationLat, stationLon) * 10) / 10
            : null,
        observedAt: typeof obs.timestamp === "string" ? obs.timestamp : null,
      };
      observed = {
        temperatureF: tempForUnits(nwsValueUnit(obs.temperature), "imperial"),
        dewPointF: tempForUnits(nwsValueUnit(obs.dewpoint), "imperial"),
        windMph: windForUnits(nwsWindMps(obs.windSpeed), "imperial"),
        gustMph: windForUnits(nwsWindMps(obs.windGust), "imperial"),
      };
    } catch {
      station = null;
      observed = null;
    }
  }

  const forecast = forecastResult.status === "fulfilled" ? forecastResult.value : null;
  const periods = Array.isArray(forecast?.properties?.periods) ? forecast.properties.periods : [];
  const now = Date.now();
  const observationTimeMs = Date.parse(station?.observedAt ?? "");
  const hasObservationTime = Number.isFinite(observationTimeMs);
  const comparisonTimeMs = hasObservationTime ? observationTimeMs : now;
  const period =
    periods.find((candidate: any) => {
      const start = Date.parse(String(candidate?.startTime ?? ""));
      const end = Date.parse(String(candidate?.endTime ?? ""));
      return Number.isFinite(start) && Number.isFinite(end) && start <= comparisonTimeMs && comparisonTimeMs < end;
    }) ?? periods[0] ?? null;
  const periodStartMs = Date.parse(String(period?.startTime ?? ""));
  const periodEndMs = Date.parse(String(period?.endTime ?? ""));
  const alignedToObservation =
    hasObservationTime &&
    Number.isFinite(periodStartMs) &&
    Number.isFinite(periodEndMs) &&
    periodStartMs <= observationTimeMs &&
    observationTimeMs < periodEndMs;
  const nwsForecast = period
    ? {
        name: typeof period.name === "string" ? period.name : null,
        startTime: typeof period.startTime === "string" ? period.startTime : null,
        endTime: typeof period.endTime === "string" ? period.endTime : null,
        comparisonTime: hasObservationTime ? new Date(observationTimeMs).toISOString() : null,
        alignedToObservation,
        temperatureF:
          safeNum(period.temperature) == null
            ? null
            : String(period.temperatureUnit ?? "F").toUpperCase() === "C"
              ? tempForUnits(safeNum(period.temperature), "imperial")
              : safeNum(period.temperature),
        windMph: parseNwsWindMph(period.windSpeed),
        precipChancePct: nwsValueUnit(period.probabilityOfPrecipitation),
        shortForecast: typeof period.shortForecast === "string" ? period.shortForecast : null,
      }
    : null;

  return { station, observed, nwsForecast };
}

const SPC_OUTLOOK_SERVICE =
  "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/SPC_wx_outlks/MapServer";

function spcCategoryLabel(code: number | null, rawLabel: unknown) {
  const label = String(rawLabel ?? "").trim();
  const normalized = label.toUpperCase();
  const officialLabels: Record<string, string> = {
    TSTM: "General thunderstorms",
    MRGL: "Marginal risk",
    SLGT: "Slight risk",
    ENH: "Enhanced risk",
    MDT: "Moderate risk",
    HIGH: "High risk",
  };
  if (officialLabels[normalized]) return officialLabels[normalized];
  if (label) return label;
  switch (code) {
    case 2:
      return "General thunderstorms";
    case 3:
      return "Marginal risk";
    case 4:
      return "Slight risk";
    case 5:
      return "Enhanced risk";
    case 6:
      return "Moderate risk";
    case 8:
      return "High risk";
    default:
      return "No organized severe risk";
  }
}

function spcOfficialCode(code: number | null, rawLabel: unknown) {
  const label = String(rawLabel ?? "").trim().toUpperCase();
  if (/^(?:TSTM|MRGL|SLGT|ENH|MDT|HIGH)$/.test(label)) return label;
  return ({ 2: "TSTM", 3: "MRGL", 4: "SLGT", 5: "ENH", 6: "MDT", 8: "HIGH" } as Record<number, string>)[code ?? -1] ?? null;
}

function parseSpcTimestamp(value: unknown) {
  if (typeof value !== "string") return null;
  const compact = value.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (compact) {
    const [, year, month, day, hour, minute] = compact;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)));
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function querySpcPointLayer(layerId: number, lat: number, lon: number) {
  const url = new URL(`${SPC_OUTLOOK_SERVICE}/${layerId}/query`);
  url.searchParams.set("f", "json");
  url.searchParams.set("geometry", `${lon},${lat}`);
  url.searchParams.set("geometryType", "esriGeometryPoint");
  url.searchParams.set("inSR", "4326");
  url.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  url.searchParams.set("outFields", "*");
  url.searchParams.set("returnGeometry", "false");
  const json = await fetchJsonWithTimeout(url.toString(), 9000, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
  });
  const features = Array.isArray(json?.features) ? json.features : [];
  return features
    .map((feature: any) => feature?.attributes ?? null)
    .filter(Boolean)
    .sort((a: any, b: any) => (safeNum(b?.dn) ?? -1) - (safeNum(a?.dn) ?? -1))[0] ?? null;
}

function classifyAlertChange(alert: GlobalAlert): NwsDeskPayload["alertChanges"][number]["changeType"] {
  const text = `${alert.headline ?? ""} ${alert.description ?? ""} ${alert.note ?? ""}`.toLowerCase();
  if (/\bcancell?ed\b|\bcancellation\b/.test(text)) return "Cancelled";
  if (/\bupgraded\b|\breplaced by\b/.test(text)) return "Upgraded";
  if (/\breplaces\b|\breplaced\b/.test(text)) return "Replaced";
  if (/\bextended\b|\bextension\b/.test(text)) return "Extended";
  const messageType = String(alert.messageType ?? "").toLowerCase();
  if (messageType === "cancel") return "Cancelled";
  if (messageType === "update" || (alert.references?.length ?? 0) > 0) return "Updated";
  return "Issued";
}

async function fetchSpcSevereSetup(
  lat: number,
  lon: number,
  activeAlerts: GlobalAlert[],
): Promise<NwsDeskPayload["severeSetup"]> {
  const [categoryResult, tornadoResult, hailResult, windResult] = await Promise.allSettled([
    querySpcPointLayer(1, lat, lon),
    querySpcPointLayer(3, lat, lon),
    querySpcPointLayer(5, lat, lon),
    querySpcPointLayer(7, lat, lon),
  ]);
  const category = categoryResult.status === "fulfilled" ? categoryResult.value : null;
  const tornado = tornadoResult.status === "fulfilled" ? tornadoResult.value : null;
  const hail = hailResult.status === "fulfilled" ? hailResult.value : null;
  const wind = windResult.status === "fulfilled" ? windResult.value : null;
  if (!category && !tornado && !hail && !wind) return null;

  const categoryCode = safeNum(category?.dn);
  const rawCategoryLabel = category?.label ?? category?.label2;
  const categoricalLabel = spcCategoryLabel(categoryCode, rawCategoryLabel);
  const tornadoPct = safeNum(tornado?.dn);
  const hailPct = safeNum(hail?.dn);
  const windPct = safeNum(wind?.dn);
  const hazards = [
    { label: "Tornado" as const, value: tornadoPct },
    { label: "Hail" as const, value: hailPct },
    { label: "Wind" as const, value: windPct },
  ].filter((item) => item.value != null);
  hazards.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const primaryHazard =
    hazards[0]?.label ??
    (categoryCode != null && categoryCode >= 2 ? "General thunderstorms" : "No organized severe risk");
  const watchAlert =
    activeAlerts.find((alert) => /tornado watch|severe thunderstorm watch/i.test(alert.event)) ?? null;
  const probabilityBits = [
    tornadoPct != null ? `tornado ${tornadoPct}%` : null,
    hailPct != null ? `hail ${hailPct}%` : null,
    windPct != null ? `wind ${windPct}%` : null,
  ].filter(Boolean);
  const summary = [
    `${categoricalLabel} today.`,
    probabilityBits.length ? `Point probabilities: ${probabilityBits.join(", ")}.` : null,
    watchAlert ? `${watchAlert.event} is active.` : null,
  ].filter(Boolean).join(" ");

  return {
    day: 1,
    categorical: {
      code: categoryCode == null ? null : Math.round(categoryCode),
      officialCode: spcOfficialCode(categoryCode, rawCategoryLabel),
      label: categoricalLabel,
      valid: parseSpcTimestamp(category?.valid),
      expires: parseSpcTimestamp(category?.expire),
      issuedAt: parseSpcTimestamp(category?.issued ?? category?.issue),
    },
    probabilities: { tornadoPct, hailPct, windPct },
    primaryHazard,
    activeWatch: watchAlert
      ? {
          event: watchAlert.event,
          headline: watchAlert.headline ?? null,
          ends: watchAlert.ends ?? watchAlert.expires ?? null,
        }
      : null,
    summary,
    source: "NOAA Storm Prediction Center Day 1 Outlook",
  };
}

function buildAlertChanges(alerts: GlobalAlert[]): NwsDeskPayload["alertChanges"] {
  const now = Date.now();
  return alerts
    .filter((alert) => alert.source === "weather.gov" && !alert.derived)
    // The active point feed normally excludes expired alerts, but preserve the
    // contract if a cached or delayed upstream item outlives its end time.
    .filter((alert) => {
      const ends = Date.parse(alert.ends ?? alert.expires ?? "");
      return !Number.isFinite(ends) || ends > now;
    })
    .sort((a, b) => Date.parse(b.sent ?? "") - Date.parse(a.sent ?? ""))
    .slice(0, 5)
    .map((alert) => ({
      id: alert.id,
      event: alert.event,
      changeType: classifyAlertChange(alert),
      sent: alert.sent ?? null,
      ends: alert.ends ?? alert.expires ?? null,
      headline: alert.headline ?? null,
      previousSent: alert.references?.[0]?.sent ?? null,
    }));
}

function cleanNwsBriefSentence(sentence: string) {
  return sentence
    .replace(/^\s*[-•*]+\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .trim();
}

function nwsSentenceKey(sentence: string) {
  return cleanNwsBriefSentence(sentence)
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

function uniqueNwsSentences(sentences: string[], max = sentences.length) {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const sentence of sentences) {
    const cleaned = cleanNwsBriefSentence(sentence);
    if (cleaned.length < 35) continue;
    const key = nwsSentenceKey(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(cleaned);
    if (output.length >= max) break;
  }
  return output;
}

function meaningfulSentences(text: string | null, max = 4) {
  if (!text) return [];
  const cleaned = text
    .replace(/\n/g, " ")
    .replace(/&&/g, " ")
    .replace(/\.[A-Z][A-Z0-9 /-]+?\.\.\./g, ". ")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 35 && !/^(FXUS|FLUS|000|National Weather Service|Area Forecast Discussion|Hazardous Weather Outlook)/i.test(s));
  return uniqueNwsSentences(sentences, max);
}

function extractHazards(...texts: Array<string | null>) {
  const hazardRules: Array<[string, RegExp]> = [
    ["Thunderstorms", /thunderstorm|lightning|convection|convective/i],
    ["Severe storms", /severe|tornado|hail|damaging wind/i],
    ["Heavy rain", /heavy rain|excessive rainfall|flash flood|flooding/i],
    ["Winter weather", /snow|sleet|freezing rain|ice|blizzard|winter/i],
    ["Heat", /heat risk|heat index|excessive heat|heat advisory|dangerous heat/i],
    ["Wind", /strong wind|gusty wind|high wind|wind advisory/i],
    ["Fire weather", /fire weather|red flag|critical fire/i],
    ["Fog / low visibility", /fog|dense fog|low visibility/i],
    ["Marine/coastal", /marine|coastal|surf|rip current|small craft|gale/i],
  ];
  const lines = texts
    .flatMap((text) => meaningfulSentences(text, 40))
    .filter((line) => !/^\.(aviation|fire weather|marine|hydrology|synopsis|short term|long term)\b/i.test(line))
    .filter((line) => !/\b(no|none|not|without|little to no|minimal)\b.{0,50}\b(thunderstorm|severe|tornado|hail|flood|snow|ice|heat|wind|fire weather|fog|marine|coastal|surf|gale)\b/i.test(line));
  return hazardRules.filter(([, re]) => lines.some((line) => re.test(line))).map(([label]) => label);
}

function extractTiming(...texts: Array<string | null>) {
  const timingRe = /\b(today|tonight|this morning|this afternoon|this evening|overnight|late tonight|early|after midnight|before sunrise|after sunrise|after sunset|through [^.]+|into [^.]+|by [^.]+|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i;
  for (const text of texts) {
    for (const sentence of meaningfulSentences(text, 18)) {
      if (timingRe.test(sentence)) return cleanNwsBriefSentence(sentence).slice(0, 240);
    }
  }
  return null;
}

function extractConfidence(...texts: Array<string | null>): "Low" | "Moderate" | "High" | null {
  const all = texts
    .flatMap((text) => meaningfulSentences(text, 18))
    .filter((sentence) => /confidence|uncertain|uncertainty/i.test(sentence))
    .join(" ")
    .toLowerCase();
  if (!all) return null;
  if (/high confidence|confidence is high|good confidence/.test(all)) return "High";
  if (/low confidence|uncertain|uncertainty|confidence is low/.test(all)) return "Low";
  if (/moderate confidence|some confidence|confidence/.test(all)) return "Moderate";
  return null;
}

function summarizeNwsDesk(afd: NwsDeskProduct | null, hwo: NwsDeskProduct | null) {
  const hwoSentences = meaningfulSentences(hwo?.text ?? null, 5);
  const afdSentences = meaningfulSentences(afd?.text ?? null, 6);
  const briefingSentences = uniqueNwsSentences([...hwoSentences, ...afdSentences], 3);
  const primary = briefingSentences[0] ?? "No recent NWS discussion text was available for this office.";
  const supporting = briefingSentences.slice(1, 3);
  const hwoHazards = extractHazards(hwo?.text ?? null);
  const summaryText = [primary, ...supporting].join(" ");
  const hazards = hwoHazards.length ? hwoHazards : extractHazards(summaryText);
  const headline =
    hazards.length > 0
      ? `${hazards.slice(0, 2).join(" and ")} highlighted by local forecasters`
      : "Local forecaster briefing";
  return {
    headline,
    summary: summaryText.slice(0, 520),
    hazards,
    timing: extractTiming(hwo?.text ?? null, afd?.text ?? null),
    confidence: extractConfidence(afd?.text ?? null, hwo?.text ?? null),
  };
}

function distanceMiles(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = 3958.7613;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

function parseLatLonPair(value: string) {
  const match = value.match(/(-?\d{1,2}\.\d{2})N\s+(\d{1,3}\.\d{2})W/i);
  if (match) return { lat: Number(match[1]), lon: -Number(match[2]) };
  const signed = value.match(/(-?\d{1,2}\.\d{2})\s*,?\s*(-?\d{1,3}\.\d{2})/);
  if (signed) return { lat: Number(signed[1]), lon: Number(signed[2]) };
  return { lat: null, lon: null };
}

function parseLsrReport(product: NwsDeskProduct, centerLat: number, centerLon: number): NwsStormReport | null {
  const text = product.text ?? "";
  const lines = text.split("\n");
  const eventLineIndex = lines.findIndex((line) => /^\d{4}\s+[AP]M\s+/i.test(line.trim()));
  if (eventLineIndex < 0) return null;
  const eventLine = lines[eventLineIndex].trim().replace(/\s+/g, " ");
  const eventMatch = eventLine.match(/^(\d{4}\s+[AP]M)\s+(.+?)\s{2,}(.+?)\s{2,}(.+)$/i);
  const event = eventMatch?.[2]?.trim() || "Storm report";
  const location = eventMatch?.[3]?.trim() || null;
  const latLonText = eventMatch?.[4]?.trim() || "";
  const parsed = parseLatLonPair(latLonText);

  const detailLine = lines[eventLineIndex + 1]?.trim().replace(/\s+/g, " ") ?? "";
  const countyStateSourceMatch = detailLine.match(/^\d{2}\/\d{2}\/\d{4}\s+(.*?)\s{2,}(.+?)\s{2,}([A-Z]{2})\s+(.+)$/);
  const magnitude = countyStateSourceMatch?.[1]?.trim() || null;
  const countyState =
    countyStateSourceMatch?.[2] && countyStateSourceMatch?.[3]
      ? `${countyStateSourceMatch[2].trim()}, ${countyStateSourceMatch[3].trim()}`
      : null;
  const source = countyStateSourceMatch?.[4]?.trim() || null;

  const remarkLines: string[] = [];
  for (let i = eventLineIndex + 2; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line === "&&" || line === "$$") {
      if (remarkLines.length) break;
      continue;
    }
    if (/^\d{4}\s+[AP]M\s+/i.test(line)) break;
    if (/^\.\./.test(line)) continue;
    remarkLines.push(line);
  }
  const remarks = remarkLines.join(" ").replace(/\s+/g, " ").trim() || null;
  const lat = parsed.lat;
  const lon = parsed.lon;

  return {
    id: product.id,
    issuedAt: product.issuedAt,
    event,
    location,
    countyState,
    magnitude,
    source,
    remarks,
    lat,
    lon,
    distanceMiles: lat != null && lon != null ? distanceMiles(centerLat, centerLon, lat, lon) : null,
  };
}

function magnitudeNumber(report: NwsStormReport | null) {
  if (!report?.magnitude) return null;
  const n = Number(String(report.magnitude).match(/-?\d+(?:\.\d+)?/)?.[0] ?? NaN);
  return Number.isFinite(n) ? n : null;
}

async function fetchRecentLsrProducts(office: string, hours: number): Promise<NwsDeskProduct[]> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const listUrl = `https://api.weather.gov/products/types/LSR/locations/${encodeURIComponent(office)}`;
  const list = await fetchJsonWithTimeout(listUrl, 9000, headers);
  const cutoff = Date.now() - hours * 3600 * 1000;
  const entries: any[] =
    Array.isArray(list?.["@graph"]) ? list["@graph"] :
    Array.isArray(list?.features) ? list.features.map((f: any) => f?.properties).filter(Boolean) :
    Array.isArray(list?.products) ? list.products :
    [];
  const recent = entries
    .filter((entry) => {
      const issued = productIssuedAt(entry);
      const ms = issued ? Date.parse(issued) : NaN;
      return Number.isFinite(ms) && ms >= cutoff;
    })
    .slice(0, 18);

  const settled = await Promise.allSettled(
    recent.map(async (entry) => {
      const productUrl = entry?.["@id"] ?? entry?.id;
      if (typeof productUrl !== "string" || !productUrl) return null;
      const product = await fetchJsonWithTimeout(productUrl, 9000, headers);
      return normalizeNwsProduct(product, "LSR");
    }),
  );

  return settled
    .map((result) => (result.status === "fulfilled" ? result.value : null))
    .filter((product): product is NwsDeskProduct => Boolean(product?.text));
}

async function buildNwsDeskPayload(lat: number, lon: number): Promise<NwsDeskPayload> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const generatedAt = new Date().toISOString();
  const pointsUrl = `https://api.weather.gov/points/${encodeURIComponent(lat.toFixed(4))},${encodeURIComponent(lon.toFixed(4))}`;
  const points = await fetchJsonWithTimeout(pointsUrl, 9000, headers);
  const props = points?.properties ?? {};
  const office = typeof props.cwa === "string" ? props.cwa : null;
  const errors: string[] = [];
  if (!office) {
    return {
      ok: false,
      version: NWS_DESK_CACHE_VERSION,
      source: "NOAA / NWS",
      generatedAt,
      updatedAt: null,
      office: {
        id: null,
        forecastOffice: typeof props.forecastOffice === "string" ? props.forecastOffice : null,
        radarStation: typeof props.radarStation === "string" ? props.radarStation : null,
      },
      headline: "NWS office unavailable",
      summary: "The NWS points service did not return a local Weather Forecast Office for this location.",
      hazards: [],
      timing: null,
      confidence: null,
      products: { afd: null, hwo: null },
      verification: { station: null, observed: null, nwsForecast: null },
      severeSetup: null,
      alertChanges: [],
      errors: ["Missing CWA from NWS points response"],
    };
  }

  const [afdResult, hwoResult, verificationResult, alertsResult] = await Promise.allSettled([
    fetchLatestNwsTextProduct("AFD", office),
    fetchLatestNwsTextProduct("HWO", office),
    fetchNwsDeskVerification(lat, lon, props),
    fetchWeatherGovPointAlerts(lat, lon),
  ]);
  const afd = afdResult.status === "fulfilled" ? afdResult.value : null;
  const hwo = hwoResult.status === "fulfilled" ? hwoResult.value : null;
  const verification =
    verificationResult.status === "fulfilled"
      ? verificationResult.value
      : { station: null, observed: null, nwsForecast: null };
  const activeAlerts = alertsResult.status === "fulfilled" ? alertsResult.value : [];
  let severeSetup: NwsDeskPayload["severeSetup"] = null;
  try {
    severeSetup = await fetchSpcSevereSetup(lat, lon, activeAlerts);
  } catch (err: any) {
    errors.push(`SPC: ${String(err?.message ?? err ?? "failed")}`);
  }
  if (afdResult.status === "rejected") errors.push(`AFD: ${String(afdResult.reason?.message ?? afdResult.reason ?? "failed")}`);
  if (hwoResult.status === "rejected") errors.push(`HWO: ${String(hwoResult.reason?.message ?? hwoResult.reason ?? "failed")}`);
  if (verificationResult.status === "rejected") {
    errors.push(`Verification: ${String(verificationResult.reason?.message ?? verificationResult.reason ?? "failed")}`);
  }
  if (alertsResult.status === "rejected") {
    errors.push(`Alerts: ${String(alertsResult.reason?.message ?? alertsResult.reason ?? "failed")}`);
  }

  const summary = summarizeNwsDesk(afd, hwo);
  const issuedTimes = [afd?.issuedAt, hwo?.issuedAt]
    .filter((v): v is string => typeof v === "string")
    .sort();
  const updatedAt = issuedTimes.length ? issuedTimes[issuedTimes.length - 1] : generatedAt;

  return {
    ok: true,
    version: NWS_DESK_CACHE_VERSION,
    source: "NOAA / NWS",
    generatedAt,
    updatedAt,
    office: {
      id: office,
      forecastOffice: typeof props.forecastOffice === "string" ? props.forecastOffice : null,
      radarStation: typeof props.radarStation === "string" ? props.radarStation : null,
    },
    ...summary,
    products: { afd, hwo },
    verification,
    severeSetup,
    alertChanges: buildAlertChanges(activeAlerts),
    errors,
  };
}

async function buildNwsStormReportsPayload(lat: number, lon: number, hours: number): Promise<NwsStormReportsPayload> {
  const headers = { "User-Agent": WEATHER_FALLBACK_USER_AGENT };
  const generatedAt = new Date().toISOString();
  const pointsUrl = `https://api.weather.gov/points/${encodeURIComponent(lat.toFixed(4))},${encodeURIComponent(lon.toFixed(4))}`;
  const points = await fetchJsonWithTimeout(pointsUrl, 9000, headers);
  const props = points?.properties ?? {};
  const office = typeof props.cwa === "string" ? props.cwa : null;
  const errors: string[] = [];
  if (!office) {
    return {
      ok: false,
      version: NWS_STORM_REPORTS_CACHE_VERSION,
      source: "NOAA / NWS Local Storm Reports",
      generatedAt,
      updatedAt: null,
      office: { id: null, forecastOffice: typeof props.forecastOffice === "string" ? props.forecastOffice : null },
      hours,
      summary: { count: 0, closest: null, strongestWind: null, largestHail: null, latest: null },
      reports: [],
      errors: ["Missing CWA from NWS points response"],
    };
  }

  let products: NwsDeskProduct[] = [];
  try {
    products = await fetchRecentLsrProducts(office, hours);
  } catch (err: any) {
    errors.push(String(err?.message ?? err ?? "LSR fetch failed"));
  }

  const reports = products
    .map((product) => parseLsrReport(product, lat, lon))
    .filter((report): report is NwsStormReport => Boolean(report))
    .sort((a, b) => {
      const aMs = a.issuedAt ? Date.parse(a.issuedAt) : 0;
      const bMs = b.issuedAt ? Date.parse(b.issuedAt) : 0;
      return bMs - aMs;
    });

  const closest = reports
    .filter((report) => report.distanceMiles != null)
    .sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity))[0] ?? null;
  const strongestWind = reports
    .filter((report) => /wind|gust/i.test(report.event))
    .sort((a, b) => (magnitudeNumber(b) ?? -Infinity) - (magnitudeNumber(a) ?? -Infinity))[0] ?? null;
  const largestHail = reports
    .filter((report) => /hail/i.test(report.event))
    .sort((a, b) => (magnitudeNumber(b) ?? -Infinity) - (magnitudeNumber(a) ?? -Infinity))[0] ?? null;
  const latest = reports[0] ?? null;

  return {
    ok: true,
    version: NWS_STORM_REPORTS_CACHE_VERSION,
    source: "NOAA / NWS Local Storm Reports",
    generatedAt,
    updatedAt: latest?.issuedAt ?? generatedAt,
    office: { id: office, forecastOffice: typeof props.forecastOffice === "string" ? props.forecastOffice : null },
    hours,
    summary: {
      count: reports.length,
      closest,
      strongestWind,
      largestHail,
      latest,
    },
    reports,
    errors,
  };
}

async function buildAviationOverlaysPayload(region: AviationOverlayRegion): Promise<AviationOverlaysResponse> {
  const bbox = AVIATION_NORTH_AMERICA_BBOX;
  const bboxParam = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const requests: Array<[keyof AviationOverlaysResponse["products"], string]> = [
    ["gairmet", "/gairmet?format=geojson"],
    ["airsigmet", "/airsigmet?format=geojson"],
    ["cwa", "/cwa?format=geojson"],
    ["pirep", `/pirep?format=geojson&bbox=${encodeURIComponent(bboxParam)}`],
    ["metar", `/metar?format=geojson&hours=2&bbox=${encodeURIComponent(bboxParam)}`],
  ];

  const settled = await Promise.allSettled(requests.map(([, path]) => fetchAwcFeatureCollection(path)));
  const products = {
    gairmet: emptyFeatureCollection(),
    airsigmet: emptyFeatureCollection(),
    cwa: emptyFeatureCollection(),
    pirep: emptyFeatureCollection(),
    metar: emptyFeatureCollection(),
  };
  const errors: string[] = [];

  settled.forEach((result, index) => {
    const [key] = requests[index];
    if (result.status === "fulfilled") {
      products[key] = result.value;
    } else {
      errors.push(`${key}: ${String(result.reason?.message ?? result.reason ?? "failed")}`);
    }
  });

  return {
    ok: true,
    version: AVIATION_OVERLAYS_VERSION,
    region,
    source: "aviationweather.gov",
    updatedAt: new Date().toISOString(),
    bbox,
    products,
    errors,
    meta: {
      ttlSeconds: AVIATION_OVERLAYS_TTL_SECONDS,
      staleSeconds: AVIATION_OVERLAYS_STALE_SECONDS,
    },
  };
}

async function swrFetchObject<T>(
  ctx: ExecutionContext,
  cacheKey: Request,
  ttlSeconds: number,
  staleSeconds: number,
  fetchUpstream: () => Promise<T>,
): Promise<T> {
  const cache = (caches as any).default as Cache;
  const cached = await cache.match(cacheKey);

  if (cached) {
    const cachedAt = Number(cached.headers.get("X-Omni-Cached-At") || "0");
    const ageSeconds = cachedAt ? Math.floor((nowMs() - cachedAt) / 1000) : undefined;
    if (ageSeconds != null && ageSeconds <= ttlSeconds + staleSeconds) {
      const parsed = (await cached.json().catch(() => null)) as T | null;
      if (parsed) {
        if (ageSeconds > ttlSeconds) {
          ctx.waitUntil(
            (async () => {
              try {
                const fresh = await fetchUpstream();
                const out = new Response(JSON.stringify(fresh), {
                  headers: {
                    "content-type": "application/json; charset=utf-8",
                    "X-Omni-Cached-At": String(nowMs()),
                    "Cache-Control": `public, max-age=${ttlSeconds + staleSeconds}`,
                  },
                });
                await cache.put(cacheKey, out);
              } catch {
                // ignore refresh errors
              }
            })(),
          );
        }
        return parsed;
      }
    }
  }

  const fresh = await fetchUpstream();
  const out = new Response(JSON.stringify(fresh), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "X-Omni-Cached-At": String(nowMs()),
      "Cache-Control": `public, max-age=${ttlSeconds + staleSeconds}`,
    },
  });
  await cache.put(cacheKey, out);
  return fresh;
}

function slugifyForestName(name: string) {
  return name
    .toLowerCase()
    .replace(/\b(national forests?|national grasslands?|national grassland|forests?|forest|grasslands?|grassland)\b/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

function titleCaseWords(name: string) {
  return String(name)
    .toLowerCase()
    .replace(/\b([a-z])/g, (match) => match.toUpperCase())
    .replace(/\bBlm\b/g, "BLM")
    .replace(/\bUsa\b/g, "USA")
    .replace(/\bNca\b/g, "NCA")
    .trim();
}

function stripHtml(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtmlWithLineBreaks(value: string) {
  return value
    .replace(/<(?:br|br\/)\s*>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|dd|dt|li|ul|ol|h1|h2|h3|h4|h5|h6)>/gi, "\n")
    .replace(/<(?:p|div|section|article|dd|dt|li|ul|ol|h1|h2|h3|h4|h5|h6)[^>]*>/gi, "\n")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function normalizeBlmUnitName(value: string) {
  return titleCaseWords(value)
    .replace(/\bDistrict Office\b/gi, "")
    .replace(/\bDistrict\b/gi, "")
    .replace(/\bField Office\b/gi, "")
    .replace(/\bOffice\b/gi, "")
    .replace(/\bNw Oregon\b/gi, "Northwest Oregon")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeMinnesotaCountyName(value: string) {
  return titleCaseWords(value)
    .replace(/\bCounty\b/gi, "")
    .replace(/\bSaint\b/gi, "St.")
    .replace(/\bSt\.?\s+Louis\b/gi, "St. Louis")
    .replace(/\bBeltrami\s+North\b/gi, "Beltrami")
    .replace(/\bBeltrami\s+South\b/gi, "Beltrami")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyFireRestrictionStatus(cards: FireRestrictionCardRecord[]): FireRestrictionStatus {
  if (!cards.length) return "none";

  const text = cards.map((card) => `${card.title} ${card.body ?? ""}`.toLowerCase()).join(" \n ");

  if (
    text.includes("no fire restrictions") ||
    text.includes("termination order") ||
    text.includes("rescinded") ||
    text.includes("rescission")
  ) {
    return "none";
  }

  if (
    text.includes("closure order") ||
    text.includes("area closure") ||
    text.includes("area closed") ||
    text.includes("forest closure") ||
    text.includes("temporary closure") ||
    text.includes("closed to entry")
  ) {
    return "closure";
  }

  return "restrictions";
}

function summarizeFireRestrictionStatus(status: FireRestrictionStatus, forestName: string) {
  switch (status) {
    case "closure":
      return `Closures are listed for ${forestName}.`;
    case "restrictions":
      return `Fire restrictions are listed for ${forestName}.`;
    case "none":
      return `No active fire restrictions are listed for ${forestName}.`;
    default:
      return `Restriction status is unavailable for ${forestName}.`;
  }
}

function summarizeMinnesotaRestrictionStatus(status: FireRestrictionStatus, countyName: string) {
  switch (status) {
    case "restrictions":
      return `Minnesota DNR burning restrictions are in effect for ${countyName}.`;
    case "closure":
      return `Closures are listed for ${countyName}.`;
    case "none":
      return `No active Minnesota DNR burning restrictions are listed for ${countyName}.`;
    default:
      return `Minnesota DNR restriction status is unavailable for ${countyName}.`;
  }
}

const BLM_AZ_RESTRICTIONS_URL =
  "https://www.blm.gov/programs/public-safety-and-fire/fire/regional-info/arizona/fire-restrictions";
const BLM_ORWA_RESTRICTIONS_URL =
  "https://www.blm.gov/programs/fire/regional-info/oregon-washington/fire-restrictions";
const MINNESOTA_DNR_RESTRICTIONS_URL =
  "https://www.dnr.state.mn.us/forestry/fire/firerating_restrictions.html";
const MINNESOTA_DNR_PLANNING_URL =
  "https://www.dnr.state.mn.us/forestry/fire/planning.html";

const BLM_AZ_DISTRICTS = [
  {
    anchor: "ASD",
    districtName: "Arizona Strip District",
    offices: ["AZA01000"],
  },
  {
    anchor: "CRD",
    districtName: "Colorado River District",
    offices: ["AZC01000", "AZC02000", "AZC03000"],
  },
  {
    anchor: "GID",
    districtName: "Gila District",
    offices: ["AZG01000", "AZG02000"],
  },
  {
    anchor: "PHD",
    districtName: "Phoenix District",
    offices: ["AZP01000", "AZP02000"],
  },
] as const;

const BLM_ORWA_DISTRICT_NAMES = [
  "Burns",
  "Coos Bay",
  "Lakeview",
  "Medford",
  "Northwest Oregon",
  "Prineville",
  "Roseburg",
  "Spokane",
  "Vale",
] as const;

const BLM_AZ_FIELD_OFFICE_META: Record<
  string,
  { name: string; parentName: string; anchor: (typeof BLM_AZ_DISTRICTS)[number]["anchor"] }
> = {
  AZA01000: {
    name: "Arizona Strip Field Office",
    parentName: "Arizona Strip District Office",
    anchor: "ASD",
  },
  AZC01000: {
    name: "Kingman Field Office",
    parentName: "Colorado River District Office",
    anchor: "CRD",
  },
  AZC02000: {
    name: "Yuma Field Office",
    parentName: "Colorado River District Office",
    anchor: "CRD",
  },
  AZC03000: {
    name: "Lake Havasu Field Office",
    parentName: "Colorado River District Office",
    anchor: "CRD",
  },
  AZG01000: {
    name: "Safford Field Office",
    parentName: "Gila District Office",
    anchor: "GID",
  },
  AZG02000: {
    name: "Tucson Field Office",
    parentName: "Gila District Office",
    anchor: "GID",
  },
  AZP01000: {
    name: "Hassayampa Field Office",
    parentName: "Phoenix District Office",
    anchor: "PHD",
  },
  AZP02000: {
    name: "Lower Sonoran Field Office",
    parentName: "Phoenix District Office",
    anchor: "PHD",
  },
};

type GeoJsonGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

function normalizeClosedRing(ring: number[][]) {
  if (ring.length < 3) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return ring;
  return [...ring, first];
}

function signedAreaLonLat(ring: number[][]) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function ringBounds(ring: number[][]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function pointOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
  if (Math.abs(cross) > 1e-9) return false;

  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  if (dot < 0) return false;

  const squaredLen = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
  return dot <= squaredLen;
}

function pointInRingInclusive(point: number[], ring: number[][]) {
  const [px, py] = point;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];

    if (pointOnSegment(px, py, xi, yi, xj, yj)) return true;

    const intersects =
      (yi > py) !== (yj > py) &&
      px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi;

    if (intersects) inside = !inside;
  }

  return inside;
}

function ringContainsRing(container: number[][], candidate: number[][]) {
  const containerBounds = ringBounds(container);
  const candidateBounds = ringBounds(candidate);
  if (
    candidateBounds.minX < containerBounds.minX ||
    candidateBounds.maxX > containerBounds.maxX ||
    candidateBounds.minY < containerBounds.minY ||
    candidateBounds.maxY > containerBounds.maxY
  ) {
    return false;
  }

  for (let i = 0; i < candidate.length - 1; i += 1) {
    if (pointInRingInclusive(candidate[i], container)) return true;
  }

  return pointInRingInclusive(candidate[0], container);
}

function ringsToGeoJsonGeometry(rings: number[][][]): GeoJsonGeometry | null {
  const cleaned = rings
    .map((ring) => normalizeClosedRing(ring))
    .filter((ring) => Array.isArray(ring) && ring.length >= 4);

  if (!cleaned.length) return null;

  const infos = cleaned.map((ring, index) => ({
    index,
    ring,
    absArea: Math.abs(signedAreaLonLat(ring)),
    parent: -1,
    depth: 0,
    isOuter: true,
  }));

  const sorted = [...infos].sort((a, b) => b.absArea - a.absArea);

  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    for (let j = i - 1; j >= 0; j -= 1) {
      const parent = sorted[j];
      if (ringContainsRing(parent.ring, current.ring)) {
        current.parent = parent.index;
        current.depth = parent.depth + 1;
        current.isOuter = current.depth % 2 === 0;
        break;
      }
    }
  }

  const infoByIndex = new Map(infos.map((info) => [info.index, info]));
  const polygonByOuterIndex = new Map<number, number[][][]>();
  const polygons: number[][][][] = [];

  for (const info of infos) {
    if (!info.isOuter) continue;
    const polygon: number[][][] = [info.ring];
    polygonByOuterIndex.set(info.index, polygon);
    polygons.push(polygon);
  }

  for (const info of infos) {
    if (info.isOuter) continue;

    let ownerIndex = info.parent;
    while (ownerIndex >= 0) {
      const owner = infoByIndex.get(ownerIndex);
      if (!owner) break;
      if (owner.isOuter) {
        polygonByOuterIndex.get(owner.index)?.push(info.ring);
        break;
      }
      ownerIndex = owner.parent;
    }
  }

  if (!polygons.length) {
    const [first, ...rest] = cleaned;
    return { type: "Polygon", coordinates: [first, ...rest] };
  }

  if (polygons.length === 1) {
    return { type: "Polygon", coordinates: polygons[0] };
  }

  return { type: "MultiPolygon", coordinates: polygons };
}

function arcGisGeometryToGeoJson(geometry: any): GeoJsonGeometry | null {
  if (!Array.isArray(geometry?.rings)) return null;
  return ringsToGeoJsonGeometry(geometry.rings);
}

function arcGisGeometryToSimpleGeoJson(geometry: any): GeoJsonGeometry | null {
  if (!Array.isArray(geometry?.rings)) return null;

  const cleaned = geometry.rings
    .map((ring: any) => normalizeClosedRing(Array.isArray(ring) ? ring : []))
    .filter((ring: number[][]) => Array.isArray(ring) && ring.length >= 4);

  if (!cleaned.length) return null;
  if (cleaned.length === 1) return { type: "Polygon", coordinates: [cleaned[0]] };
  return { type: "MultiPolygon", coordinates: cleaned.map((ring: number[][]) => [ring]) };
}

function normalizeFireDangerLabel(raw: string | null | undefined) {
  const s = String(raw ?? "").trim();
  if (!s) return { classValue: null, classLabel: null, summary: null };

  const lower = s.toLowerCase();
  const known: Array<{ match: string; value: number; label: string; summary: string }> = [
    { match: "very high", value: 4, label: "Very High", summary: "Fire danger is elevated nearby." },
    { match: "high", value: 3, label: "High", summary: "Dry and windy starts deserve extra caution." },
    { match: "moderate", value: 2, label: "Moderate", summary: "Basic campfire caution makes sense." },
    { match: "low", value: 1, label: "Low", summary: "Broader fire danger looks limited nearby." },
    { match: "very low", value: 0, label: "Very Low", summary: "Broader fire danger is low nearby." },
    { match: "non-burnable", value: 0, label: "Non-burnable", summary: "Fuel-driven fire danger is minimal here." },
  ];

  for (const item of known) {
    if (lower.includes(item.match)) {
      return { classValue: item.value, classLabel: item.label, summary: item.summary };
    }
  }

  return {
    classValue: null,
    classLabel: s,
    summary: `${s} fire danger nearby.`,
  };
}

async function fetchFireDangerPoint(lat: number, lon: number) {
  const identifyUrl =
    "https://imagery.geoplatform.gov/iipp/rest/services/Fire_Aviation/USFS_EDW_RMRS_WildfireHazardPotentialClassified/ImageServer/identify" +
    `?geometry=${encodeURIComponent(`${lon},${lat}`)}` +
    "&geometryType=esriGeometryPoint" +
    "&sr=4326" +
    "&returnGeometry=false" +
    "&returnCatalogItems=false" +
    "&f=pjson";

  const json = await fetchJsonWithTimeout(identifyUrl, FIRE_CONTEXT_TIMEOUT_MS, {
    "User-Agent": "omniwx-worker/1.0",
  });

  const rawLabel =
    (typeof json?.value === "string" ? json.value : null) ??
    (typeof json?.name === "string" ? json.name : null);

  const normalized = normalizeFireDangerLabel(rawLabel === "NoData" ? null : rawLabel);
  return {
    ...normalized,
    rawLabel: rawLabel ?? null,
  };
}

async function fetchFireDangerContext(lat: number, lon: number) {
  const candidates = [
    { lat, lon, distanceDeg: 0 },
    { lat: lat + 0.1, lon, distanceDeg: 0.1 },
    { lat: lat - 0.1, lon, distanceDeg: 0.1 },
    { lat, lon: lon + 0.1, distanceDeg: 0.1 },
    { lat, lon: lon - 0.1, distanceDeg: 0.1 },
  ];

  const settled = await Promise.allSettled(
    candidates.map(async (candidate) => ({
      ...candidate,
      result: await fetchFireDangerPoint(candidate.lat, candidate.lon),
    }))
  );

  const usable = settled
    .filter((item) => item.status === "fulfilled")
    .map((item) => (item as PromiseFulfilledResult<{ lat: number; lon: number; distanceDeg: number; result: { classValue: number | null; classLabel: string | null; summary: string | null; rawLabel: string | null } }>).value)
    .filter((item) => item.result.classLabel);

  const best = usable.sort((a, b) => a.distanceDeg - b.distanceDeg)[0];
  const normalized = best?.result ?? { classValue: null, classLabel: null, summary: null, rawLabel: null };

  return {
    classValue: normalized.classValue,
    classLabel: normalized.classLabel,
    summary: normalized.summary,
    rawLabel: normalized.rawLabel,
    source: "USDA Forest Service Wildfire Hazard Potential",
  };
}

async function fetchFireWeatherContext(lat: number, lon: number) {
  const alertsUrl =
    "https://api.weather.gov/alerts/active" +
    `?point=${encodeURIComponent(`${lat},${lon}`)}`;

  const json = await fetchJsonWithTimeout(alertsUrl, FIRE_CONTEXT_TIMEOUT_MS, {
    "User-Agent": "omniwx-worker/1.0",
  });
  const features = Array.isArray(json?.features) ? json.features : [];
  const relevant = features
    .map((feature: any) => feature?.properties ?? null)
    .filter(Boolean)
    .filter((props: any) => {
      const event = String(props?.event ?? "").toLowerCase();
      return event.includes("red flag") || event.includes("fire weather");
    });

  const redFlagWarning = relevant.some((props: any) =>
    String(props?.event ?? "").toLowerCase().includes("red flag warning")
  );
  const fireWeatherWatch = relevant.some((props: any) =>
    String(props?.event ?? "").toLowerCase().includes("fire weather watch")
  );
  const headlines = relevant
    .map((props: any) => {
      const event = typeof props?.event === "string" ? props.event.trim() : "";
      const area = typeof props?.areaDesc === "string" ? props.areaDesc.trim() : "";
      return [event, area].filter(Boolean).join(" • ");
    })
    .filter((line: string) => !!line)
    .slice(0, 3);

  const summary = redFlagWarning
    ? "Red Flag Warning is active nearby."
    : fireWeatherWatch
      ? "Fire Weather Watch is active nearby."
      : relevant.length
        ? "Fire-weather alerts are active nearby."
        : "No active fire-weather alerts nearby.";

  return {
    redFlagWarning,
    fireWeatherWatch,
    alertCount: relevant.length,
    headlines,
    summary,
    source: "NOAA / NWS Alerts API",
    alertEvents: relevant
      .map((props: any) => (typeof props?.event === "string" ? props.event : null))
      .filter(Boolean) as string[],
  };
}

async function resolveNearbyForest(lat: number, lon: number) {
  const radii = [0, 0.45, 0.9, 1.25];

  const geometryCenter = (geometry: any) => {
    const rings = Array.isArray(geometry?.rings) ? geometry.rings : [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const ring of rings) {
      for (const point of ring ?? []) {
        const x = Array.isArray(point) ? Number(point[0]) : NaN;
        const y = Array.isArray(point) ? Number(point[1]) : NaN;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;
    return {
      lon: (minX + maxX) / 2,
      lat: (minY + maxY) / 2,
    };
  };

  for (const radius of radii) {
    const geometry =
      radius <= 0
        ? `${lon},${lat}`
        : `${lon - radius},${lat - radius},${lon + radius},${lat + radius}`;
    const geometryType = radius <= 0 ? "esriGeometryPoint" : "esriGeometryEnvelope";
    const url =
      "https://apps.fs.usda.gov/fsgisx05/rest/services/wo_nfs_gtac/EDW_ForestSystemBoundaries_01/MapServer/0/query" +
      `?where=1%3D1&geometry=${encodeURIComponent(geometry)}` +
      `&geometryType=${geometryType}` +
      "&inSR=4326" +
      "&spatialRel=esriSpatialRelIntersects" +
      `&returnGeometry=${radius <= 0 ? "false" : "true"}` +
      "&outFields=FORESTNAME,FORESTORGCODE,REGION,FORESTNUMBER" +
      "&f=pjson";

    const json = await fetchJsonWithTimeout(url, FIRE_CONTEXT_TIMEOUT_MS, {
      "User-Agent": "omniwx-worker/1.0",
    });
    const features = Array.isArray(json?.features) ? json.features : [];
    if (!features.length) continue;

    const chosen =
      radius <= 0
        ? features[0]
        : features
            .map((feature: any) => {
              const center = geometryCenter(feature?.geometry);
              const distanceKm = center ? haversineKm(lat, lon, center.lat, center.lon) : Number.POSITIVE_INFINITY;
              return { feature, distanceKm };
            })
            .sort((a: any, b: any) => a.distanceKm - b.distanceKm)[0]?.feature;

    const attrs = chosen?.attributes ?? null;
    if (!attrs?.FORESTNAME) continue;

    return {
      name: String(attrs.FORESTNAME),
      region: typeof attrs.REGION === "string" ? attrs.REGION : null,
      forestOrgCode: typeof attrs.FORESTORGCODE === "string" ? attrs.FORESTORGCODE : null,
      forestNumber: typeof attrs.FORESTNUMBER === "string" ? attrs.FORESTNUMBER : null,
      slug: slugifyForestName(String(attrs.FORESTNAME)),
    };
  }

  return null;
}

async function fetchForestRestrictionRecordCached(
  ctx: ExecutionContext,
  forest: {
    name: string;
    region: string | null;
    slug: string;
    forestOrgCode?: string | null;
    forestNumber?: string | null;
  },
) {
  const regionCode = String(forest.region ?? "").padStart(2, "0");
  const keyUrl = new URL("https://omniwx-api-cache.local/__cache__/fire/restrictions/unit");
  keyUrl.searchParams.set("region", regionCode);
  keyUrl.searchParams.set("slug", forest.slug);
  const cacheKey = new Request(keyUrl.toString(), { method: "GET" });

  return swrFetchObject<FireRestrictionRecord>(
    ctx,
    cacheKey,
    FIRE_CONTEXT_TTL_SECONDS,
    FIRE_CONTEXT_STALE_SECONDS,
    async () => {
      const sourceUrl = `https://www.fs.usda.gov/r${regionCode}/${forest.slug}/alerts?field_alert_type_target_id=56&forest_order=1`;
      const html = await fetchTextWithTimeout(sourceUrl, FIRE_CONTEXT_TIMEOUT_MS, {
        "User-Agent": "omniwx-worker/1.0",
      });

      const cardMatches = [...html.matchAll(/<li class="usa-card usa-card--flag wfs-alert-flag fire-restriction">([\s\S]*?)<\/li>/gi)];
      const cards: FireRestrictionCardRecord[] = cardMatches
        .map((match) => {
          const block = match[1] ?? "";
          const hrefMatch = block.match(/<a[^>]+href="([^"]+)"/i);
          const titleMatch = block.match(/<span>([\s\S]*?)<\/span>/i);
          const bodyMatch = block.match(/<div class="usa-card__body">\s*([\s\S]*?)\s*<\/div>/i);
          const startMatch = block.match(/Alert Start Date:<\/strong>\s*([^<\n]+)/i);
          const orderMatch = block.match(/Forest Order:<\/strong>\s*([^<\n]+)/i);

          return {
            title: stripHtml(titleMatch?.[1] ?? ""),
            url: hrefMatch?.[1] ? `https://www.fs.usda.gov${hrefMatch[1]}` : null,
            body: bodyMatch?.[1] ? stripHtml(bodyMatch[1]) : null,
            startDate: startMatch?.[1] ? stripHtml(startMatch[1]) : null,
            forestOrder: orderMatch?.[1] ? stripHtml(orderMatch[1]) : null,
          };
        })
        .filter((card) => !!card.title)
        .slice(0, 5);

      const status = classifyFireRestrictionStatus(cards);

      return {
        id: `usfs:${regionCode}:${forest.slug}`,
        agency: "USFS",
        forestName: forest.name,
        region: forest.region,
        slug: forest.slug,
        forestOrgCode: forest.forestOrgCode ?? null,
        forestNumber: forest.forestNumber ?? null,
        status,
        summary: summarizeFireRestrictionStatus(status, forest.name),
        sourceUrl,
        checkedAt: new Date().toISOString(),
        cards,
      };
    },
  );
}

async function fetchForestRestrictionsCached(
  ctx: ExecutionContext,
  forest: {
    name: string;
    region: string | null;
    slug: string;
    forestOrgCode?: string | null;
    forestNumber?: string | null;
  },
) {
  const record = await fetchForestRestrictionRecordCached(ctx, forest);
  return {
    supported: true as const,
    inEffect: record.status === "restrictions" || record.status === "closure" ? true : record.status === "none" ? false : null,
    summary: record.summary,
    source: record.sourceUrl,
    cards: record.cards,
  };
}

async function fetchForestBoundaryFeaturesForBbox(
  west: number,
  south: number,
  east: number,
  north: number,
  simplifyDegrees: number,
) {
  const idUrl =
    "https://apps.fs.usda.gov/fsgisx05/rest/services/wo_nfs_gtac/EDW_ForestSystemBoundaries_01/MapServer/0/query" +
    "?where=1%3D1" +
    `&geometry=${encodeURIComponent(`${west},${south},${east},${north}`)}` +
    "&geometryType=esriGeometryEnvelope" +
    "&inSR=4326" +
    "&spatialRel=esriSpatialRelIntersects" +
    "&returnGeometry=false" +
    "&returnIdsOnly=true" +
    "&f=pjson";

  const idJson = await fetchJsonWithTimeout(idUrl, 15000, {
    "User-Agent": "omniwx-worker/1.0",
  });
  const objectIds = Array.isArray(idJson?.objectIds)
    ? idJson.objectIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
    : [];

  if (!objectIds.length) return [];

  const chunkSize = 40;
  const chunks = chunk(objectIds, chunkSize);
  const allFeatures: any[] = [];

  for (const ids of chunks) {
    const url =
      "https://apps.fs.usda.gov/fsgisx05/rest/services/wo_nfs_gtac/EDW_ForestSystemBoundaries_01/MapServer/0/query" +
      `?objectIds=${encodeURIComponent(ids.join(","))}` +
      "&inSR=4326" +
      "&returnGeometry=true" +
      "&outFields=OBJECTID,FORESTNAME,FORESTORGCODE,REGION,FORESTNUMBER" +
      "&outSR=4326" +
      `&maxAllowableOffset=${encodeURIComponent(String(simplifyDegrees))}` +
      "&f=pjson";

    const json = await fetchJsonWithTimeout(url, 15000, {
      "User-Agent": "omniwx-worker/1.0",
    });

    if (Array.isArray(json?.features)) {
      allFeatures.push(...json.features);
    }
  }

  return allFeatures;
}

function classifyBlmRestrictionStatus(text: string): FireRestrictionStatus {
  const lower = text.toLowerCase();

  if (
    lower.includes("closure") ||
    lower.includes("closed to entry") ||
    lower.includes("area closed")
  ) {
    return "closure";
  }

  if (
    lower.includes("year-round fire restrictions are in effect") ||
    lower.includes("seasonal fire restrictions are in effect")
  ) {
    return "restrictions";
  }

  if (lower.includes("fire restrictions are not in effect")) {
    return "none";
  }

  return "unknown";
}

function summarizeBlmRestrictionStatus(status: FireRestrictionStatus, unitName: string, rawText: string) {
  const lower = rawText.toLowerCase();

  if (
    status === "restrictions" &&
    lower.includes("seasonal fire restrictions are not in effect") &&
    lower.includes("year-round fire restrictions are in effect")
  ) {
    return `Year-round fire restrictions are in effect for ${unitName}; seasonal restrictions are not.`;
  }

  switch (status) {
    case "closure":
      return `Closures are listed for ${unitName}.`;
    case "restrictions":
      return `Fire restrictions are listed for ${unitName}.`;
    case "none":
      return `No active fire restrictions are listed for ${unitName}.`;
    default:
      return `Restriction status is unavailable for ${unitName}.`;
  }
}

async function fetchBlmArizonaRestrictionRecordsCached(ctx: ExecutionContext) {
  const cacheKey = new Request("https://omniwx-api-cache.local/__cache__/fire/restrictions/blm/az", {
    method: "GET",
  });

  return swrFetchObject<Record<string, FireRestrictionRecord>>(
    ctx,
    cacheKey,
    FIRE_CONTEXT_TTL_SECONDS,
    FIRE_CONTEXT_STALE_SECONDS,
    async () => {
      const html = await fetchTextWithTimeout(BLM_AZ_RESTRICTIONS_URL, FIRE_CONTEXT_TIMEOUT_MS, {
        "User-Agent": "omniwx-worker/1.0",
      });

      const orderBlockMatch = html.match(/<dt>Year-Round Statewide Fire Prevention Order<\/dt><dd>([\s\S]*?)<\/dd>/i);
      const statewideOrderText = stripHtml(orderBlockMatch?.[1] ?? "");
      const statewideOrderNumber =
        statewideOrderText.match(/Order No\.\s*([A-Z0-9-]+)/i)?.[1]?.trim() ?? "AZ910-2022-001";
      const statewideOrderStart =
        statewideOrderText.match(/on ([A-Za-z]+ \d{1,2}, \d{4}) through/i)?.[1]?.trim() ?? "May 8, 2022";

      const districtRecordByAnchor = new Map<string, FireRestrictionRecord>();
      const districtRegex =
        /<h2><a class="ck-anchor" id="(ASD|CRD|GID|PHD)"><\/a>([^<]+)<\/h2>([\s\S]*?)(?=<h2><a class="ck-anchor" id="(?:ASD|CRD|GID|PHD)\b|<h2>BLM Arizona Map<\/h2>)/gi;

      for (const match of html.matchAll(districtRegex)) {
        const anchor = String(match[1] ?? "").trim();
        const districtName = stripHtml(match[2] ?? "");
        const block = match[3] ?? "";
        const restrictionsMatch = block.match(/<dt>Fire Restrictions<\/dt><dd>([\s\S]*?)<\/dd>/i);
        const restrictionsHtml = restrictionsMatch?.[1] ?? "";
        const restrictionsText = stripHtml(restrictionsHtml);
        const status = classifyBlmRestrictionStatus(restrictionsText);
        const sourceUrl = `${BLM_AZ_RESTRICTIONS_URL}#${anchor}`;

        districtRecordByAnchor.set(anchor, {
          id: `blm:az:${slugifyForestName(districtName)}`,
          agency: "BLM",
          forestName: districtName,
          region: "AZ",
          slug: slugifyForestName(districtName),
          status,
          summary: summarizeBlmRestrictionStatus(status, districtName, restrictionsText),
          sourceUrl,
          checkedAt: new Date().toISOString(),
          cards: [
            {
              title: `${districtName} fire restrictions`,
              url: sourceUrl,
              body: restrictionsText || null,
              startDate: statewideOrderStart,
              forestOrder: statewideOrderNumber,
            },
          ],
        });
      }

      const out: Record<string, FireRestrictionRecord> = {};

      for (const [officeCode, meta] of Object.entries(BLM_AZ_FIELD_OFFICE_META)) {
        const districtRecord = districtRecordByAnchor.get(meta.anchor);

        out[officeCode] = districtRecord
          ? {
              ...districtRecord,
              id: `blm:az:${officeCode.toLowerCase()}`,
              forestName: meta.name,
              slug: slugifyForestName(meta.name),
            }
          : {
              id: `blm:az:${officeCode.toLowerCase()}`,
              agency: "BLM",
              forestName: meta.name,
              region: "AZ",
              slug: slugifyForestName(meta.name),
              status: "unknown",
              summary: `Restriction status is unavailable for ${meta.name}.`,
              sourceUrl: `${BLM_AZ_RESTRICTIONS_URL}#${meta.anchor}`,
              checkedAt: new Date().toISOString(),
              cards: [],
            };
      }

      return out;
    },
  );
}

async function fetchBlmArizonaFieldBoundaryFeaturesForBbox(
  west: number,
  south: number,
  east: number,
  north: number,
  simplifyDegrees: number,
) {
  const where = "ADMIN_ST='AZ' AND BLM_ORG_TYPE='Field'";
  const idUrl =
    "https://gis.blm.gov/arcgis/rest/services/admin_boundaries/BLM_Natl_AdminUnit/MapServer/3/query" +
    `?where=${encodeURIComponent(where)}` +
    `&geometry=${encodeURIComponent(`${west},${south},${east},${north}`)}` +
    "&geometryType=esriGeometryEnvelope" +
    "&inSR=4326" +
    "&spatialRel=esriSpatialRelIntersects" +
    "&returnGeometry=false" +
    "&returnIdsOnly=true" +
    "&f=pjson";

  const idJson = await fetchJsonWithTimeout(idUrl, 15000, {
    "User-Agent": "omniwx-worker/1.0",
  });
  const objectIds = Array.isArray(idJson?.objectIds)
    ? idJson.objectIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
    : [];

  if (!objectIds.length) return [];

  const chunks = chunk(objectIds, 40);
  const allFeatures: any[] = [];

  for (const ids of chunks) {
    const url =
      "https://gis.blm.gov/arcgis/rest/services/admin_boundaries/BLM_Natl_AdminUnit/MapServer/3/query" +
      `?objectIds=${encodeURIComponent(ids.join(","))}` +
      "&inSR=4326" +
      "&returnGeometry=true" +
      "&outFields=OBJECTID,ADM_UNIT_CD,ADMU_NAME,PARENT_NAME,ADMIN_ST,BLM_ORG_TYPE" +
      "&outSR=4326" +
      `&maxAllowableOffset=${encodeURIComponent(String(simplifyDegrees))}` +
      "&f=pjson";

    const json = await fetchJsonWithTimeout(url, 15000, {
      "User-Agent": "omniwx-worker/1.0",
    });

    if (Array.isArray(json?.features)) allFeatures.push(...json.features);
  }

  return allFeatures;
}

function classifyBlmOrWaDistrictBlock(unitName: string, blockLines: string[]) {
  let section: "general" | "closures" | "restrictions" = "general";
  let hasActiveClosure = false;
  let hasActiveRestriction = false;
  const cards: FireRestrictionCardRecord[] = [];

  const pushCard = (title: string, body: string | null, statusHint: "closure" | "restrictions") => {
    if (cards.length >= 5) return;
    cards.push({
      title,
      url: BLM_ORWA_RESTRICTIONS_URL,
      body,
      startDate: null,
      forestOrder: null,
    });
    if (statusHint === "closure") hasActiveClosure = true;
    if (statusHint === "restrictions") hasActiveRestriction = true;
  };

  for (const rawLine of blockLines) {
    const line = rawLine.trim().replace(/^[•*-]\s*/, "");
    if (!line) continue;

    const lower = line.toLowerCase();
    if (lower === unitName.toLowerCase()) continue;
    if (lower === "closures") {
      section = "closures";
      continue;
    }
    if (lower === "restrictions") {
      section = "restrictions";
      continue;
    }
    if (lower.includes("no current closures or restrictions")) {
      continue;
    }

    const isRescissionLike =
      lower.includes("rescission") ||
      lower.includes("recission") ||
      lower.includes("reopens") ||
      lower.includes("reopened") ||
      lower.includes("closure lifted") ||
      lower.includes("reducing fire restrictions");

    if (section === "closures") {
      if (!isRescissionLike) {
        pushCard(`${unitName} closure`, line, "closure");
      }
      continue;
    }

    if (section === "restrictions") {
      if (
        !isRescissionLike ||
        lower.includes("annual fire prevention order") ||
        lower.includes("amended fire prevention order") ||
        lower.includes("implements seasonal campfire restrictions") ||
        lower.includes("stage 2") ||
        lower.includes("high fire danger")
      ) {
        pushCard(`${unitName} fire restrictions`, line, "restrictions");
      }
      continue;
    }
  }

  const status: FireRestrictionStatus = hasActiveRestriction ? "restrictions" : hasActiveClosure ? "closure" : "none";
  return { status, cards };
}

async function fetchBlmOregonWashingtonRestrictionRecordsCached(ctx: ExecutionContext) {
  const cacheKey = new Request("https://omniwx-api-cache.local/__cache__/fire/restrictions/blm/orwa", {
    method: "GET",
  });

  return swrFetchObject<Record<string, FireRestrictionRecord>>(
    ctx,
    cacheKey,
    FIRE_CONTEXT_TTL_SECONDS,
    FIRE_CONTEXT_STALE_SECONDS,
    async () => {
      const html = await fetchTextWithTimeout(BLM_ORWA_RESTRICTIONS_URL, FIRE_CONTEXT_TIMEOUT_MS, {
        "User-Agent": "omniwx-worker/1.0",
      });

      const text = stripHtmlWithLineBreaks(html);
      const lines = text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const out: Record<string, FireRestrictionRecord> = {};

      for (let idx = 0; idx < BLM_ORWA_DISTRICT_NAMES.length; idx++) {
        const districtName = BLM_ORWA_DISTRICT_NAMES[idx];
        const nextName = BLM_ORWA_DISTRICT_NAMES[idx + 1] ?? null;
        const startIdx = lines.findIndex((line) => line === districtName);
        const endIdx = nextName ? lines.findIndex((line, lineIdx) => lineIdx > startIdx && line === nextName) : -1;
        const blockLines = startIdx >= 0 ? lines.slice(startIdx, endIdx >= 0 ? endIdx : undefined) : [];
        const parsed = classifyBlmOrWaDistrictBlock(districtName, blockLines);
        const status = startIdx >= 0 ? parsed.status : "unknown";
        const cards = startIdx >= 0 ? parsed.cards : [];
        const normalizedName = normalizeBlmUnitName(districtName);

        out[normalizedName] = {
          id: `blm:orwa:${slugifyForestName(normalizedName)}`,
          agency: "BLM",
          forestName: districtName,
          region: "ORWA",
          slug: slugifyForestName(districtName),
          status,
          summary: summarizeBlmRestrictionStatus(status, districtName, cards.map((card) => card.body ?? card.title).join(" ")),
          sourceUrl: BLM_ORWA_RESTRICTIONS_URL,
          checkedAt: new Date().toISOString(),
          cards,
        };
      }

      return out;
    },
  );
}

async function fetchBlmOregonWashingtonDistrictBoundaryFeaturesForBbox(
  west: number,
  south: number,
  east: number,
  north: number,
  simplifyDegrees: number,
) {
  const where = "(ADMIN_ST='OR' OR ADMIN_ST='WA') AND BLM_ORG_TYPE='Field'";
  const idUrl =
    "https://gis.blm.gov/arcgis/rest/services/admin_boundaries/BLM_Natl_AdminUnit/MapServer/3/query" +
    `?where=${encodeURIComponent(where)}` +
    `&geometry=${encodeURIComponent(`${west},${south},${east},${north}`)}` +
    "&geometryType=esriGeometryEnvelope" +
    "&inSR=4326" +
    "&spatialRel=esriSpatialRelIntersects" +
    "&returnGeometry=false" +
    "&returnIdsOnly=true" +
    "&f=pjson";

  const idJson = await fetchJsonWithTimeout(idUrl, 15000, {
    "User-Agent": "omniwx-worker/1.0",
  });
  const objectIds = Array.isArray(idJson?.objectIds)
    ? idJson.objectIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
    : [];

  if (!objectIds.length) return [];

  const chunks = chunk(objectIds, 40);
  const allFeatures: any[] = [];

  for (const ids of chunks) {
    const url =
      "https://gis.blm.gov/arcgis/rest/services/admin_boundaries/BLM_Natl_AdminUnit/MapServer/3/query" +
      `?objectIds=${encodeURIComponent(ids.join(","))}` +
      "&inSR=4326" +
      "&returnGeometry=true" +
      "&outFields=OBJECTID,ADM_UNIT_CD,ADMU_NAME,PARENT_NAME,ADMIN_ST,BLM_ORG_TYPE" +
      "&outSR=4326" +
      `&maxAllowableOffset=${encodeURIComponent(String(simplifyDegrees))}` +
      "&f=pjson";

    const json = await fetchJsonWithTimeout(url, 15000, {
      "User-Agent": "omniwx-worker/1.0",
    });

    if (Array.isArray(json?.features)) allFeatures.push(...json.features);
  }

  return allFeatures;
}

async function fetchMinnesotaDnrRestrictionRecordsCached(ctx: ExecutionContext) {
  const cacheKey = new Request("https://omniwx-api-cache.local/__cache__/fire/restrictions/mn/dnr", {
    method: "GET",
  });

  return swrFetchObject<Record<string, FireRestrictionRecord>>(
    ctx,
    cacheKey,
    FIRE_CONTEXT_TTL_SECONDS,
    FIRE_CONTEXT_STALE_SECONDS,
    async () => {
      const html = await fetchTextWithTimeout(MINNESOTA_DNR_PLANNING_URL, FIRE_CONTEXT_TIMEOUT_MS, {
        "User-Agent": "omniwx-worker/1.0",
      });

      const text = stripHtmlWithLineBreaks(html);
      const countyMatch =
        text.match(/Burning restrictions are in effect today for the following counties:\s*([^\n.]+)\./i) ??
        text.match(/Burning restrictions are in effect today for the following counties:\s*([^\n]+)/i);
      const lastModifiedMatch = text.match(/Last Modified\s+([0-9/:\sAPMapm]+)/i);
      const countyListRaw = countyMatch?.[1] ?? "";
      const countyNames = countyListRaw
        .replace(/\band\b/gi, ",")
        .split(",")
        .map((value) => normalizeMinnesotaCountyName(value))
        .filter(Boolean);
      const countySet = new Set(countyNames);
      const out: Record<string, FireRestrictionRecord> = {};
      const checkedAtIso = new Date().toISOString();
      const startDate = lastModifiedMatch?.[1]?.trim() ?? null;

      for (const countyName of countySet) {
        const displayName = countyName.endsWith("County") ? countyName : `${countyName} County`;

        out[countyName] = {
          id: `mndnr:${slugifyForestName(displayName)}`,
          agency: "MN DNR",
          forestName: displayName,
          region: "MN",
          slug: slugifyForestName(displayName),
          status: "restrictions",
          summary: summarizeMinnesotaRestrictionStatus("restrictions", displayName),
          sourceUrl: MINNESOTA_DNR_RESTRICTIONS_URL,
          checkedAt: checkedAtIso,
          cards: [
            {
              title: `${displayName} burning restrictions`,
              url: MINNESOTA_DNR_RESTRICTIONS_URL,
              body: `Minnesota DNR lists active county burning restrictions for ${displayName}.`,
              startDate,
              forestOrder: null,
            },
          ],
        };
      }

      return out;
    },
  );
}

async function fetchMinnesotaCountyBoundaryFeaturesForBbox(
  west: number,
  south: number,
  east: number,
  north: number,
  simplifyDegrees: number,
) {
  const where = "STATE='27'";
  const idUrl =
    "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/3/query" +
    `?where=${encodeURIComponent(where)}` +
    `&geometry=${encodeURIComponent(`${west},${south},${east},${north}`)}` +
    "&geometryType=esriGeometryEnvelope" +
    "&inSR=4326" +
    "&spatialRel=esriSpatialRelIntersects" +
    "&returnGeometry=false" +
    "&returnIdsOnly=true" +
    "&f=pjson";

  const idJson = await fetchJsonWithTimeout(idUrl, 15000, {
    "User-Agent": "omniwx-worker/1.0",
  });
  const objectIds = Array.isArray(idJson?.objectIds)
    ? idJson.objectIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
    : [];

  if (!objectIds.length) return [];

  const chunks = chunk(objectIds, 40);
  const allFeatures: any[] = [];

  for (const ids of chunks) {
    const url =
      "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/3/query" +
      `?objectIds=${encodeURIComponent(ids.join(","))}` +
      "&inSR=4326" +
      "&returnGeometry=true" +
      "&outFields=OBJECTID,GEOID,STATE,COUNTY,NAME,BASENAME" +
      "&outSR=4326" +
      `&maxAllowableOffset=${encodeURIComponent(String(simplifyDegrees))}` +
      "&f=pjson";

    const json = await fetchJsonWithTimeout(url, 15000, {
      "User-Agent": "omniwx-worker/1.0",
    });

    if (Array.isArray(json?.features)) allFeatures.push(...json.features);
  }

  return allFeatures;
}

function degToRad(deg: number) {
  return (deg * Math.PI) / 180;
}

function radToDeg(rad: number) {
  return (rad * 180) / Math.PI;
}

function normalizeDegrees(deg: number) {
  let x = deg % 360;
  if (x < 0) x += 360;
  return x;
}

function parseOffsetMinutes(offset: string) {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  return sign * (hh * 60 + mm);
}

function dayOfYearFromYmd(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  const start = new Date(Date.UTC(y, 0, 1));
  return Math.floor((dt.getTime() - start.getTime()) / 86400000) + 1;
}

function formatLocalIsoFromUtcMinutes(args: { date: string; utcMinutes: number; offset: string }) {
  const { date, utcMinutes, offset } = args;
  if (!Number.isFinite(utcMinutes)) return null;

  const [y, m, d] = date.split("-").map(Number);
  const baseUtcMs = Date.UTC(y, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0);
  const utcMs = baseUtcMs + Math.round(utcMinutes * 60_000);

  const offsetMinutes = parseOffsetMinutes(offset);
  const localMs = utcMs + offsetMinutes * 60_000;
  const local = new Date(localMs);

  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  const ss = String(local.getUTCSeconds()).padStart(2, "0");

  // `calcSolarEventUtcMinutes` returns a UTC clock time normalized to one
  // 24-hour day. Evening events west of Greenwich commonly occur after 00:00
  // UTC on the following day. Applying the offset directly can therefore
  // produce the previous local date even though the requested event belongs
  // to `date`. The API contract is explicitly a solar event for that local
  // calendar date, so preserve the requested date and use the calculated
  // local wall clock.
  return `${date}T${hh}:${mm}:${ss}${offset}`;
}

function calcSolarEventUtcMinutes(args: {
  date: string;
  lat: number;
  lon: number;
  zenithDeg: number;
  isSunrise: boolean;
}) {
  const { date, lat, lon, zenithDeg, isSunrise } = args;

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90) return null;

  const N = dayOfYearFromYmd(date);
  const lngHour = lon / 15;
  const t = isSunrise ? N + (6 - lngHour) / 24 : N + (18 - lngHour) / 24;
  const M = 0.9856 * t - 3.289;

  let L = M + 1.916 * Math.sin(degToRad(M)) + 0.02 * Math.sin(degToRad(2 * M)) + 282.634;
  L = normalizeDegrees(L);

  let RA = radToDeg(Math.atan(0.91764 * Math.tan(degToRad(L))));
  RA = normalizeDegrees(RA);

  const Lquadrant = Math.floor(L / 90) * 90;
  const RAquadrant = Math.floor(RA / 90) * 90;
  RA = (RA + (Lquadrant - RAquadrant)) / 15;

  const sinDec = 0.39782 * Math.sin(degToRad(L));
  const cosDec = Math.cos(Math.asin(sinDec));

  const cosH =
    (Math.cos(degToRad(zenithDeg)) - sinDec * Math.sin(degToRad(lat))) /
    (cosDec * Math.cos(degToRad(lat)));

  if (cosH > 1 || cosH < -1) return null;

  let H = isSunrise ? 360 - radToDeg(Math.acos(cosH)) : radToDeg(Math.acos(cosH));
  H = H / 15;

  const T = H + RA - 0.06571 * t - 6.622;
  let UT = T - lngHour;
  while (UT < 0) UT += 24;
  while (UT >= 24) UT -= 24;

  return UT * 60;
}

async function fetchMoonDay(lat: number, lon: number, date: string, offset: string) {
  const upstream =
    `https://api.met.no/weatherapi/sunrise/3.0/moon` +
    `?lat=${encodeURIComponent(String(lat))}` +
    `&lon=${encodeURIComponent(String(lon))}` +
    `&date=${encodeURIComponent(date)}` +
    `&offset=${encodeURIComponent(offset)}`;

  const json: any = await fetchJsonWithHeaders(upstream, { "User-Agent": "omniwx-worker/1.0" });
  const props = json?.properties ?? {};
  const phaseDeg = extractMoonPhaseDegrees(props);

  const illuminationPct =
    typeof props?.moonphase?.percent === "number" && Number.isFinite(props.moonphase.percent)
      ? Math.round(props.moonphase.percent)
      : moonPhaseDegreesToIlluminationPct(phaseDeg);

  const label =
    typeof props?.moonphase?.label === "string" && props.moonphase.label.trim()
      ? props.moonphase.label.trim()
      : moonPhaseLabelFromDegrees(phaseDeg);

  return {
    date,
    moonrise: typeof props?.moonrise?.time === "string" ? props.moonrise.time : null,
    moonset: typeof props?.moonset?.time === "string" ? props.moonset.time : null,
    moonPhaseDegrees: phaseDeg,
    moonIlluminationPct: illuminationPct,
    moonPhaseLabel: label,
  };
}

async function fetchSunDay(lat: number, lon: number, date: string, offset: string) {
  const upstream =
    `https://api.met.no/weatherapi/sunrise/3.0/sun` +
    `?lat=${encodeURIComponent(String(lat))}` +
    `&lon=${encodeURIComponent(String(lon))}` +
    `&date=${encodeURIComponent(date)}` +
    `&offset=${encodeURIComponent(offset)}`;

  const json: any = await fetchJsonWithHeaders(upstream, { "User-Agent": "omniwx-worker/1.0" });
  const props = json?.properties ?? {};

  const sunrise =
    typeof props?.sunrise?.time === "string"
      ? props.sunrise.time
      : formatLocalIsoFromUtcMinutes({
          date,
          utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 90.833, isSunrise: true }) ?? NaN,
          offset,
        });

  const sunset =
    typeof props?.sunset?.time === "string"
      ? props.sunset.time
      : formatLocalIsoFromUtcMinutes({
          date,
          utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 90.833, isSunrise: false }) ?? NaN,
          offset,
        });

  const civilDawn = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 96, isSunrise: true }) ?? NaN,
    offset,
  });

  const civilDusk = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 96, isSunrise: false }) ?? NaN,
    offset,
  });

  const nauticalDawn = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 102, isSunrise: true }) ?? NaN,
    offset,
  });

  const nauticalDusk = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 102, isSunrise: false }) ?? NaN,
    offset,
  });

  const astronomicalDawn = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 108, isSunrise: true }) ?? NaN,
    offset,
  });

  const astronomicalDusk = formatLocalIsoFromUtcMinutes({
    date,
    utcMinutes: calcSolarEventUtcMinutes({ date, lat, lon, zenithDeg: 108, isSunrise: false }) ?? NaN,
    offset,
  });

  return {
    date,
    sunrise: sunrise ?? null,
    sunset: sunset ?? null,
    civilDawn: civilDawn ?? null,
    civilDusk: civilDusk ?? null,
    nauticalDawn: nauticalDawn ?? null,
    nauticalDusk: nauticalDusk ?? null,
    astronomicalDawn: astronomicalDawn ?? null,
    astronomicalDusk: astronomicalDusk ?? null,
  };
}

/* =============================================================================
 * SkyScore grid helpers
 * ============================================================================= */

type SkyImagePoint = {
  lat: number;
  lon: number;
  cloudTotal: number | null;
  cloudLow: number | null;
  cloudMid: number | null;
  cloudHigh: number | null;
  visibilityM: number | null;
  windMps: number | null;
  gustMps: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  aerosolIndex?: number | null;

  bortleClass?: number | null;
  bortleLabel?: string | null;
  elevationM?: number | null;
  skyBrightness?: number | null;
};

type SkyScoredPoint = SkyImagePoint & {
  score: number | null;
  weather01: number;
  darkness01: number;
  transparency01: number;
  surfaceStability01: number;
  /** @deprecated Compatibility alias for surfaceStability01. */
  seeing01: number;
  moon01: number;
  aerosols01: number;
  siteScore01: number;
};

type SkySamplingPlan = {
  mode: SkyGridMode;
  density: SkyGridDensity;
  sourceStepDeg: number;
  heroStepDeg?: number;
  heroRadiusDeg?: number;
  maxRegionalPts: number;
  maxHeroPts: number;
};

function chooseSkySamplingPlan(args: {
  zoom: number;
  mode: SkyGridMode;
  density: SkyGridDensity;
}): SkySamplingPlan {
  const { zoom, mode, density } = args;
  const z = Math.max(2, Math.min(12, zoom));

  let regionalBase =
    z <= 3 ? 1.5 :
    z <= 4 ? 1.0 :
    z <= 5 ? 0.5 :
    z <= 6 ? 0.25 :
    z <= 7 ? 0.20 :
    z <= 8 ? 0.15 :
    0.10;

  if (density === "low") regionalBase *= 1.35;
  else if (density === "high") regionalBase *= 0.72;

  regionalBase = clampFloat(regionalBase, 0.04, 2.0, 0.2);

  const maxRegionalPts =
    density === "high" ? (mode === "hero" ? 360 : 260) :
    density === "low" ? (mode === "hero" ? 180 : 120) :
    mode === "hero" ? 260 : 180;

  if (mode === "regional") {
    return {
      mode,
      density,
      sourceStepDeg: regionalBase,
      maxRegionalPts,
      maxHeroPts: 0,
    };
  }

  let heroStepDeg = regionalBase * 0.45;
  if (density === "high") heroStepDeg *= 0.82;
  if (density === "low") heroStepDeg *= 1.18;
  heroStepDeg = clampFloat(heroStepDeg, 0.025, 0.5, 0.08);

  let heroRadiusDeg =
    z >= 9 ? 1.2 :
    z >= 8 ? 1.6 :
    z >= 7 ? 2.0 :
    z >= 6 ? 2.6 :
    3.5;

  if (density === "high") heroRadiusDeg *= 1.15;
  if (density === "low") heroRadiusDeg *= 0.90;

  const maxHeroPts =
    density === "high" ? 420 :
    density === "low" ? 180 :
    280;

  return {
    mode,
    density,
    sourceStepDeg: regionalBase,
    heroStepDeg,
    heroRadiusDeg,
    maxRegionalPts,
    maxHeroPts,
  };
}

function buildRegularGrid(
  bounds: { west: number; east: number; south: number; north: number },
  stepDeg: number,
  maxPts: number,
) {
  const pts: Array<{ lat: number; lon: number }> = [];

  const latMin = Math.min(bounds.south, bounds.north);
  const latMax = Math.max(bounds.south, bounds.north);
  const lonMin = Math.min(bounds.west, bounds.east);
  const lonMax = Math.max(bounds.west, bounds.east);

  const estCount = (step: number) => {
    const nLat = Math.max(1, Math.floor((latMax - latMin) / step) + 1);
    const nLon = Math.max(1, Math.floor((lonMax - lonMin) / step) + 1);
    return nLat * nLon;
  };

  let step = stepDeg;
  while (estCount(step) > maxPts && step < 6) step *= 1.35;

  const lat0 = Math.floor(latMin / step) * step;
  const lon0 = Math.floor(lonMin / step) * step;

  for (let lat = lat0; lat <= latMax + 1e-9; lat += step) {
    for (let lon = lon0; lon <= lonMax + 1e-9; lon += step) {
      pts.push({ lat, lon });
    }
  }

  return { pts, stepUsed: step };
}

function buildHeroGrid(
  bounds: { west: number; east: number; south: number; north: number },
  centerLat: number,
  centerLon: number,
  stepDeg: number,
  radiusDeg: number,
  maxPts: number,
) {
  const pts: Array<{ lat: number; lon: number }> = [];

  const latMin = Math.max(Math.min(bounds.south, bounds.north), centerLat - radiusDeg);
  const latMax = Math.min(Math.max(bounds.south, bounds.north), centerLat + radiusDeg);
  const lonMin = Math.max(Math.min(bounds.west, bounds.east), centerLon - radiusDeg);
  const lonMax = Math.min(Math.max(bounds.west, bounds.east), centerLon + radiusDeg);

  if (latMax < latMin || lonMax < lonMin) {
    return { pts: [], stepUsed: stepDeg };
  }

  const estCount = (step: number) => {
    const nLat = Math.max(1, Math.floor((latMax - latMin) / step) + 1);
    const nLon = Math.max(1, Math.floor((lonMax - lonMin) / step) + 1);
    return nLat * nLon;
  };

  let step = stepDeg;
  while (estCount(step) > maxPts && step < 3) step *= 1.25;

  const lat0 = Math.floor(latMin / step) * step;
  const lon0 = Math.floor(lonMin / step) * step;

  for (let lat = lat0; lat <= latMax + 1e-9; lat += step) {
    for (let lon = lon0; lon <= lonMax + 1e-9; lon += step) {
      const dLat = lat - centerLat;
      const dLon = lon - centerLon;
      const ellipse = (dLat * dLat) / (radiusDeg * radiusDeg) + (dLon * dLon) / (radiusDeg * radiusDeg);
      if (ellipse <= 1.05) pts.push({ lat, lon });
    }
  }

  return { pts, stepUsed: step };
}

function dedupeGridPoints(points: Array<{ lat: number; lon: number }>, keyStep = 0.0001) {
  const out: Array<{ lat: number; lon: number }> = [];
  const seen = new Set<string>();

  for (const p of points) {
    const key = `${roundCoordKey(p.lat, keyStep).toFixed(4)},${roundCoordKey(p.lon, keyStep).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }

  return out;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function computeCloudPenaltyCanonical(p: SkyImagePoint) {
  const hasCloudInput =
    p.cloudTotal != null ||
    p.cloudLow != null ||
    p.cloudMid != null ||
    p.cloudHigh != null;
  if (!hasCloudInput) return 0.5;

  const low = pct01Sky(p.cloudLow) ?? 0;
  const mid = pct01Sky(p.cloudMid) ?? 0;
  const high = pct01Sky(p.cloudHigh) ?? 0;
  const total = pct01Sky(p.cloudTotal);

  const cloudPenaltyFromLayers = clamp01(0.36 * low + 0.62 * mid + 0.96 * high);

  return Math.max(total ?? 0, cloudPenaltyFromLayers);
}

function computeTransparency01Canonical(p: SkyImagePoint) {
  const visKm = p.visibilityM != null ? p.visibilityM / 1000 : null;
  const visibilityPenalty =
    visKm == null
      ? 0.12
      : clamp01((22 - Math.max(0, Math.min(22, visKm))) / 22) * 0.40;

  const humidity = p.humidityPct ?? null;
  const humidityPenalty =
    humidity == null
      ? 0.05
      : clamp01((humidity - 68) / 32) * 0.24;

  // Cloud obstruction is applied once as the final clear-fraction gate.
  return clamp01(1 - (visibilityPenalty + humidityPenalty));
}

function computeSurfaceStability01Canonical(p: SkyImagePoint) {
  const penalties: number[] = [];

  if (p.windMps != null) {
    penalties.push(clamp01((p.windMps - 4) / 10) * 0.42);
  }
  if (p.gustMps != null) {
    penalties.push(clamp01((p.gustMps - 6) / 14) * 0.50);
  }
  if (p.humidityPct != null) {
    penalties.push(clamp01((p.humidityPct - 85) / 15) * 0.08);
  }

  if (!penalties.length) return 0.5;
  const observedScore = clamp01(1 - penalties.reduce((sum, value) => sum + value, 0));
  const coverage = penalties.length / 3;
  return clamp01(0.5 + (observedScore - 0.5) * coverage);
}

function computeMoonScore01Canonical(args: {
  moonIsUp: boolean;
  moonIlluminationPct: number | null;
  darknessScore: number;
}) {
  const { moonIsUp, moonIlluminationPct, darknessScore } = args;
  if (!moonIsUp) return 1;

  const illum01 = clamp01((moonIlluminationPct ?? 0) / 100);
  const dark01 = clamp01(darknessScore);
  const maxPenalty = 0.82 * dark01;

  return clamp01(1 - illum01 * maxPenalty);
}

function computeAerosolScore01Canonical(p: SkyImagePoint) {
  const aerosolIndex = p.aerosolIndex ?? null;
  if (aerosolIndex == null) return 0.5;
  return clamp01(1 - clamp01(aerosolIndex));
}

function bortleToScore01Canonical(bortle: number | null | undefined) {
  if (bortle == null) return 0.5;

  const b = Math.max(1, Math.min(9, bortle));
  const map: Record<number, number> = {
    1: 1.0,
    2: 0.96,
    3: 0.89,
    4: 0.80,
    5: 0.67,
    6: 0.54,
    7: 0.40,
    8: 0.26,
    9: 0.14,
  };

  return map[Math.round(b)] ?? 0.5;
}

function elevationBonus01Canonical(elevationM: number | null | undefined) {
  if (elevationM == null) return 0;
  return Math.max(0, Math.min(0.08, (elevationM / 2500) * 0.08));
}

function computeSiteScore01Canonical(lat: number, lon: number) {
  const site = lookupBortle(lat, lon);
  const bortle01 = bortleToScore01Canonical(site?.bortleClass ?? null);
  const elevationBonus = elevationBonus01Canonical(site?.elevationM ?? null);
  return clamp01(bortle01 + elevationBonus);
}

function computeDarknessScoreForHour(args: {
  hourOffset: number;
  pointDate0: string;
  pointDate1: string;
  lat: number;
  lon: number;
  offset: string;
}) {
  const { hourOffset, pointDate0, pointDate1, lat, lon, offset } = args;

  const todaySunset = formatLocalIsoFromUtcMinutes({
    date: pointDate0,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate0, lat, lon, zenithDeg: 90.833, isSunrise: false }) ?? NaN,
    offset,
  });

  const todayCivilDusk = formatLocalIsoFromUtcMinutes({
    date: pointDate0,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate0, lat, lon, zenithDeg: 96, isSunrise: false }) ?? NaN,
    offset,
  });

  const todayNauticalDusk = formatLocalIsoFromUtcMinutes({
    date: pointDate0,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate0, lat, lon, zenithDeg: 102, isSunrise: false }) ?? NaN,
    offset,
  });

  const todayAstronomicalDusk = formatLocalIsoFromUtcMinutes({
    date: pointDate0,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate0, lat, lon, zenithDeg: 108, isSunrise: false }) ?? NaN,
    offset,
  });

  const tomorrowSunrise = formatLocalIsoFromUtcMinutes({
    date: pointDate1,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate1, lat, lon, zenithDeg: 90.833, isSunrise: true }) ?? NaN,
    offset,
  });

  const tomorrowCivilDawn = formatLocalIsoFromUtcMinutes({
    date: pointDate1,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate1, lat, lon, zenithDeg: 96, isSunrise: true }) ?? NaN,
    offset,
  });

  const tomorrowNauticalDawn = formatLocalIsoFromUtcMinutes({
    date: pointDate1,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate1, lat, lon, zenithDeg: 102, isSunrise: true }) ?? NaN,
    offset,
  });

  const tomorrowAstronomicalDawn = formatLocalIsoFromUtcMinutes({
    date: pointDate1,
    utcMinutes: calcSolarEventUtcMinutes({ date: pointDate1, lat, lon, zenithDeg: 108, isSunrise: true }) ?? NaN,
    offset,
  });

  const base = new Date(`${pointDate0}T00:00:00${offset}`);
  if (Number.isNaN(base.getTime())) return 1;

  const t = new Date(base.getTime() + Math.max(0, Math.min(47, Math.floor(hourOffset))) * 3600_000);
  const timeMs = t.getTime();

  const isBetween = (start?: string | null, end?: string | null) => {
    if (!start || !end) return false;
    const ts = new Date(start).getTime();
    const te = new Date(end).getTime();
    if (!Number.isFinite(ts) || !Number.isFinite(te) || !Number.isFinite(timeMs)) return false;
    return timeMs >= ts && timeMs <= te;
  };

  const isTrueDark = isBetween(todayAstronomicalDusk, tomorrowAstronomicalDawn);
  const isAstronomicalTwilight =
    isBetween(todayNauticalDusk, todayAstronomicalDusk) ||
    isBetween(tomorrowAstronomicalDawn, tomorrowNauticalDawn);

  const isNauticalTwilight =
    isBetween(todayCivilDusk, todayNauticalDusk) ||
    isBetween(tomorrowNauticalDawn, tomorrowCivilDawn);

  const isCivilTwilight =
    isBetween(todaySunset, todayCivilDusk) ||
    isBetween(tomorrowCivilDawn, tomorrowSunrise);

  const isNight = isBetween(todayCivilDusk, tomorrowSunrise);

  if (isTrueDark) return 1.0;
  if (isAstronomicalTwilight) return 0.78;
  if (isNauticalTwilight) return 0.52;
  if (isCivilTwilight) return 0.28;
  if (isNight) return 0.85;
  return 0.18;
}

function computeMoonApproxForGrid(args: {
  hourOffset: number;
  pointDate0: string;
  offset: string;
  lat: number;
  lon: number;
}) {
  const { hourOffset, pointDate0, offset, lat, lon } = args;

  const base = new Date(`${pointDate0}T00:00:00${offset}`);
  if (Number.isNaN(base.getTime())) {
    return { moonIsUp: false, moonIlluminationPct: null as number | null };
  }

  const t = new Date(base.getTime() + Math.max(0, Math.min(47, Math.floor(hourOffset))) * 3600_000);
  const localHour = t.getUTCHours() + t.getUTCMinutes() / 60;

  const phaseLookup = lookupBortle(lat, lon);
  void phaseLookup;

  const synodicDays = 29.530588853;
  const refMs = Date.UTC(2000, 0, 6, 18, 14, 0, 0);
  const ageDays = ((t.getTime() - refMs) / 86400000) % synodicDays;
  const normalizedAge = ageDays < 0 ? ageDays + synodicDays : ageDays;
  const illumPct = Math.round(((1 - Math.cos((2 * Math.PI * normalizedAge) / synodicDays)) / 2) * 100);

  const riseApprox = (6 + (normalizedAge / synodicDays) * 24) % 24;
  const setApprox = (riseApprox + 12) % 24;

  const moonIsUp =
    riseApprox <= setApprox
      ? localHour >= riseApprox && localHour <= setApprox
      : localHour >= riseApprox || localHour <= setApprox;

  return { moonIsUp, moonIlluminationPct: illumPct };
}

function buildSkyPointLookup(points: SkyScoredPoint[], stepUsed: number) {
  const key = (lat: number, lon: number) => `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const m = new Map<string, SkyScoredPoint>();

  for (const p of points) {
    const la = Math.round(p.lat / stepUsed) * stepUsed;
    const lo = Math.round(p.lon / stepUsed) * stepUsed;
    m.set(key(la, lo), p);
  }

  return {
    get(lat: number, lon: number) {
      const la = Math.round(lat / stepUsed) * stepUsed;
      const lo = Math.round(lon / stepUsed) * stepUsed;
      return m.get(key(la, lo)) ?? null;
    },
  };
}

function sampleSkyScoreBilinear(
  lookup: ReturnType<typeof buildSkyPointLookup>,
  stepUsed: number,
  lat: number,
  lon: number,
) {
  const lat0 = Math.floor(lat / stepUsed) * stepUsed;
  const lat1 = lat0 + stepUsed;
  const lon0 = Math.floor(lon / stepUsed) * stepUsed;
  const lon1 = lon0 + stepUsed;

  const q11 = lookup.get(lat0, lon0);
  const q12 = lookup.get(lat0, lon1);
  const q21 = lookup.get(lat1, lon0);
  const q22 = lookup.get(lat1, lon1);

  if (q11?.score == null || q12?.score == null || q21?.score == null || q22?.score == null) return null;

  const t = Math.max(0, Math.min(1, (lon - lon0) / stepUsed));
  const u = Math.max(0, Math.min(1, (lat - lat0) / stepUsed));

  const s1 = lerp(q11.score, q12.score, t);
  const s2 = lerp(q21.score, q22.score, t);
  return lerp(s1, s2, u);
}

function buildSkyScoreGridCacheKey(reqUrl: URL) {
  const next = new URL(reqUrl.origin + "/__cache__/astro/skyscore-grid/v5");
  const keys = [
    "west",
    "south",
    "east",
    "north",
    "zoom",
    "hour",
    "w",
    "h",
    "includePoints",
    "mode",
    "density",
    "centerLat",
    "centerLon",
  ];
  for (const k of keys) {
    const v = reqUrl.searchParams.get(k);
    if (v != null) next.searchParams.set(k, v);
  }
  return new Request(next.toString(), { method: "GET" });
}

function buildAstroInspectCacheKey(reqUrl: URL, lat: number, lon: number, hourOffset: number) {
  const next = new URL(reqUrl.origin + "/__cache__/astro/inspect/v3");
  next.searchParams.set("lat", String(Math.round(lat * 1000) / 1000));
  next.searchParams.set("lon", String(Math.round(lon * 1000) / 1000));
  next.searchParams.set("hour", String(clampInt(hourOffset, 0, 47)));
  return new Request(next.toString(), { method: "GET" });
}

function buildUtcHourWindow(hourOffset: number, spanHours = 2) {
  const base = new Date();
  base.setUTCMinutes(0, 0, 0);

  const safeHourOffset = Math.max(0, Math.min(47, Math.floor(hourOffset)));
  const safeSpanHours = Math.max(1, Math.min(6, Math.floor(spanHours)));

  const start = new Date(base.getTime() + safeHourOffset * 3600_000);
  const end = new Date(start.getTime() + safeSpanHours * 3600_000);

  const toHourIso = (d: Date) => {
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const hh = String(d.getUTCHours()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}T${hh}:00`;
  };

  return {
    startHourIso: toHourIso(start),
    endHourIso: toHourIso(end),
  };
}

async function fetchSkyImageGridPointsPass(args: {
  bounds: { west: number; east: number; south: number; north: number };
  zoom: number;
  hourOffset: number;
  mode: SkyGridMode;
  density: Exclude<SkyGridDensity, "auto">;
  centerLat?: number | null;
  centerLon?: number | null;
  batchSize: number;
  coarsenMultiplier?: number;
}) {
  const plan = chooseSkySamplingPlan({
    zoom: args.zoom,
    mode: args.mode,
    density: args.density,
  });

  const coarsen = Math.max(1, args.coarsenMultiplier ?? 1);

  const regional = buildRegularGrid(
    args.bounds,
    plan.sourceStepDeg * coarsen,
    Math.max(16, Math.floor(plan.maxRegionalPts / coarsen))
  );

  let heroPts: Array<{ lat: number; lon: number }> = [];
  let heroStepUsed: number | undefined;

  const centerLat =
    args.centerLat != null && Number.isFinite(args.centerLat)
      ? args.centerLat
      : midpoint(args.bounds.south, args.bounds.north);

  const centerLon =
    args.centerLon != null && Number.isFinite(args.centerLon)
      ? args.centerLon
      : midpoint(args.bounds.west, args.bounds.east);

  if (args.mode === "hero" && plan.heroStepDeg && plan.heroRadiusDeg) {
    const hero = buildHeroGrid(
      args.bounds,
      centerLat,
      centerLon,
      plan.heroStepDeg * coarsen,
      plan.heroRadiusDeg,
      Math.max(16, Math.floor(plan.maxHeroPts / coarsen))
    );
    heroPts = hero.pts;
    heroStepUsed = hero.stepUsed;
  }

  const mergedPts = dedupeGridPoints([...regional.pts, ...heroPts], 0.0001);
  const chunks = chunkArray(mergedPts, Math.max(1, Math.floor(args.batchSize)));
  const out: SkyImagePoint[] = [];

  const hourly = [
    "cloud_cover",
    "cloud_cover_low",
    "cloud_cover_mid",
    "cloud_cover_high",
    "visibility",
    "wind_speed_10m",
    "wind_gusts_10m",
    "relative_humidity_2m",
    "precipitation",
    "weather_code",
  ].join(",");

  const { startHourIso } = buildUtcHourWindow(args.hourOffset, 2);
  // One UTC day of atmospheric inputs supports all selected hours that day.
  // Ten variables still cost one weighted call/location; selected-hour scoring is unchanged.
  const day = startHourIso.slice(0, 10);

  for (const block of chunks) {
    const lats = block.map((p) => p.lat.toFixed(4)).join(",");
    const lons = block.map((p) => p.lon.toFixed(4)).join(",");

    const upstream =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${encodeURIComponent(lats)}` +
      `&longitude=${encodeURIComponent(lons)}` +
      `&hourly=${encodeURIComponent(hourly)}` +
      `&wind_speed_unit=ms` +
      `&timezone=GMT` +
      `&start_hour=${encodeURIComponent(`${day}T00:00`)}` +
      `&end_hour=${encodeURIComponent(`${day}T23:00`)}`;

    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), OPEN_METEO_SKYGRID_TIMEOUT_MS);

    try {
      const res = await fetchOpenMeteoPointBatch(upstream, ctrl.signal);

      if (!res.ok) {
        continue;
      }

      const json: any = await res.json();
      const rows: any[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.results)
          ? json.results
          : [json];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const h = r?.hourly ?? {};
        const times: string[] = Array.isArray(h?.time) ? h.time : [];

        let hourIdx = times.findIndex((t: string) => String(t).slice(0, 13) === startHourIso.slice(0, 13));
        // Missing requested hour remains missing; never substitute another forecast period.

        const pick = (name: string) => {
          const arr = h?.[name];
          const v = Array.isArray(arr) ? arr[hourIdx] : null;
          return safeNum(v);
        };

        const latVal = block[i]?.lat ?? safeNum(r?.latitude) ?? null;
        const lonVal = block[i]?.lon ?? safeNum(r?.longitude) ?? null;

        if (latVal == null || lonVal == null) continue;

        out.push({
          lat: latVal,
          lon: lonVal,
          cloudTotal: pick("cloud_cover"),
          cloudLow: pick("cloud_cover_low"),
          cloudMid: pick("cloud_cover_mid"),
          cloudHigh: pick("cloud_cover_high"),
          visibilityM: pick("visibility"),
          windMps: pick("wind_speed_10m"),
          gustMps: pick("wind_gusts_10m"),
          humidityPct: pick("relative_humidity_2m"),
          precipitationMm: pick("precipitation"),
          weatherCode: pick("weather_code"),
          elevationM: safeNum(r?.elevation),
        });
      }
    } catch {
      continue;
    } finally {
      clearTimeout(t);
    }
  }

  return {
    points: out,
    stepUsed: Math.min(regional.stepUsed, heroStepUsed ?? regional.stepUsed),
    plan,
    heroCenterLat: args.mode === "hero" ? centerLat : null,
    heroCenterLon: args.mode === "hero" ? centerLon : null,
  };
}

async function fetchSkyImageGridPoints(args: {
  bounds: { west: number; east: number; south: number; north: number };
  zoom: number;
  hourOffset: number;
  mode: SkyGridMode;
  density: SkyGridDensity;
  centerLat?: number | null;
  centerLon?: number | null;
}) {
  const effectiveDensity = resolveEffectiveSkyGridDensity({
    zoom: args.zoom,
    mode: args.mode,
    density: args.density,
  });

  const primary = await fetchSkyImageGridPointsPass({
    bounds: args.bounds,
    zoom: args.zoom,
    hourOffset: args.hourOffset,
    mode: args.mode,
    density: effectiveDensity,
    centerLat: args.centerLat,
    centerLon: args.centerLon,
    batchSize: SKYGRID_PRIMARY_BATCH_SIZE,
    coarsenMultiplier: 1,
  });

  if (primary.points.length >= SKYGRID_MIN_USABLE_POINTS) {
    return {
      ...primary,
      plan: { ...primary.plan, density: effectiveDensity },
    };
  }

  const fallbackDensity: Exclude<SkyGridDensity, "auto"> =
    effectiveDensity === "high" ? "medium" : "low";

  const fallback = await fetchSkyImageGridPointsPass({
    bounds: args.bounds,
    zoom: args.zoom,
    hourOffset: args.hourOffset,
    mode: args.mode,
    density: fallbackDensity,
    centerLat: args.centerLat,
    centerLon: args.centerLon,
    batchSize: SKYGRID_FALLBACK_BATCH_SIZE,
    coarsenMultiplier: 2.0,
  });

  if (fallback.points.length >= SKYGRID_MIN_USABLE_POINTS) {
    return {
      ...fallback,
      plan: { ...fallback.plan, density: fallbackDensity },
    };
  }

  throw new Error("SkyScore upstream returned zero usable points");
}

async function buildSkyScoreGridPayload(args: {
  bounds: { west: number; south: number; east: number; north: number };
  zoom: number;
  hourOffset: number;
  width: number;
  height: number;
  includePoints?: boolean;
  mode: SkyGridMode;
  density: SkyGridDensity;
  centerLat?: number | null;
  centerLon?: number | null;
}): Promise<SkyScoreGridPayload> {
  const fetched = await fetchSkyImageGridPoints({
    bounds: args.bounds,
    zoom: args.zoom,
    hourOffset: args.hourOffset,
    mode: args.mode,
    density: args.density,
    centerLat: args.centerLat,
    centerLon: args.centerLon,
  });

  const { points, stepUsed, plan, heroCenterLat, heroCenterLon } = fetched;

  const now = new Date();
  const pointDate0 = now.toISOString().slice(0, 10);
  const pointDate1 = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);

  const offset = "+00:00";

  const scored: SkyScoredPoint[] = points.map((p) => {
    const transparency01 = computeTransparency01Canonical(p);
    const surfaceStability01 = computeSurfaceStability01Canonical(p);
    const darkness01 = computeDarknessScoreForHour({
      hourOffset: args.hourOffset,
      pointDate0,
      pointDate1,
      lat: p.lat,
      lon: p.lon,
      offset,
    });

    const moonApprox = computeMoonApproxForGrid({
      hourOffset: args.hourOffset,
      pointDate0,
      offset,
      lat: p.lat,
      lon: p.lon,
    });

    const moon01 = computeMoonScore01Canonical({
      moonIsUp: moonApprox.moonIsUp,
      moonIlluminationPct: moonApprox.moonIlluminationPct,
      darknessScore: darkness01,
    });

    const aerosols01 = computeAerosolScore01Canonical(p);
    const siteLookup = lookupBortle(p.lat, p.lon);
    const terrainElevation = safeNum((p as any).elevationM);
    const siteScore01 = clamp01(bortleToScore01Canonical(siteLookup?.bortleClass ?? null) + elevationBonus01Canonical(terrainElevation));

    let weather01 = clamp01(
      transparency01 * 0.40 +
      surfaceStability01 * 0.16 +
      darkness01 * 0.20 +
      moon01 * 0.12 +
      aerosols01 * 0.12
    );

    weather01 *= clamp01(1 - computeCloudPenaltyCanonical(p));
    if ((p.precipitationMm ?? 0) > 0.05 || (p.weatherCode ?? 0) >= 51) weather01 = Math.min(weather01, 0.08);
    const observer01 = clamp01(weather01 * (0.35 + 0.65 * siteScore01));
    const score = skyMissingInputs(p).length ? null : Math.round(observer01 * 100);

    return {
      ...p,
      score,
      weather01,
      darkness01,
      transparency01,
      surfaceStability01,
      seeing01: surfaceStability01,
      moon01,
      aerosols01,
      siteScore01,
      bortleClass: siteLookup?.bortleClass ?? null,
      bortleLabel: siteLookup?.bortleLabel ?? null,
      elevationM: terrainElevation,
      skyBrightness: siteLookup?.skyBrightness ?? null,
    };
  });

  const lookup = buildSkyPointLookup(scored, stepUsed);
  const scores: Array<number | null> = [];

  const lonSpan = args.bounds.east - args.bounds.west;
  const latSpan = args.bounds.north - args.bounds.south;

  for (let y = 0; y < args.height; y++) {
    const v = y / Math.max(1, args.height - 1);
    const lat = args.bounds.north - v * latSpan;

    for (let x = 0; x < args.width; x++) {
      const u = x / Math.max(1, args.width - 1);
      const lon = args.bounds.west + u * lonSpan;
      const score = sampleSkyScoreBilinear(lookup, stepUsed, lat, lon);
      scores.push(score == null ? null : Math.round(score));
    }
  }

  return {
    ok: true,
    bounds: args.bounds,
    zoom: args.zoom,
    hourOffset: args.hourOffset,
    sourceStepDeg: stepUsed,
    denseStepDeg: Math.max(
      lonSpan / Math.max(1, args.width - 1),
      latSpan / Math.max(1, args.height - 1),
    ),
    width: args.width,
    height: args.height,
    scores,
    integrityVersion: 1,
    points: args.includePoints
      ? scored.map((p) => ({
          lat: p.lat,
          lon: p.lon,
          score: p.score,
          weather01: p.weather01,
          darkness01: p.darkness01,
          transparency01: p.transparency01,
          surfaceStability01: p.surfaceStability01,
          seeing01: p.seeing01,
          moon01: p.moon01,
          aerosols01: p.aerosols01,
          siteScore01: p.siteScore01,
          humidityPct: p.humidityPct,
          bortleClass: p.bortleClass ?? null,
          bortleLabel: p.bortleLabel ?? null,
          elevationM: p.elevationM ?? null,
          skyBrightness: p.skyBrightness ?? null,
          cloudTotal: p.cloudTotal,
          cloudLow: p.cloudLow,
          cloudMid: p.cloudMid,
          cloudHigh: p.cloudHigh,
          visibilityM: p.visibilityM,
          windMps: p.windMps,
          gustMps: p.gustMps,
        }))
      : undefined,
    fetchedAt: new Date().toISOString(),
    diagnostics: {
      source: "canonical sky score grid v3 utc-stable",
      mode: plan.mode,
      density: plan.density,
      sourcePoints: scored.length,
      heroCenterLat,
      heroCenterLon,
    },
  };
}

async function buildAstroInspectPayload(args: {
  lat: number;
  lon: number;
  hourOffset: number;
}): Promise<AstroInspectPayload> {
  const { lat, lon, hourOffset } = args;
  const hourly = [
    "cloud_cover",
    "cloud_cover_low",
    "cloud_cover_mid",
    "cloud_cover_high",
    "visibility",
    "wind_speed_10m",
    "wind_gusts_10m",
    "relative_humidity_2m",
    "precipitation",
    "weather_code",
  ].join(",");

  const { startHourIso, endHourIso } = buildUtcHourWindow(hourOffset, 2);

  const upstream =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lon))}` +
    `&hourly=${encodeURIComponent(hourly)}` +
    `&wind_speed_unit=ms` +
    `&timezone=GMT` +
    `&start_hour=${encodeURIComponent(startHourIso)}` +
    `&end_hour=${encodeURIComponent(endHourIso)}`;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), OPEN_METEO_SKYGRID_TIMEOUT_MS);

  let json: any;
  try {
    const res = await fetch(upstream, {
      signal: ctrl.signal,
      headers: { accept: "application/json" },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(body ? `${res.status}: ${body}` : `${res.status}`);
    }

    json = await res.json();
  } finally {
    clearTimeout(t);
  }

  const row = Array.isArray(json) ? json[0] : Array.isArray(json?.results) ? json.results[0] : json;
  const h = row?.hourly ?? {};
  const times: string[] = Array.isArray(h?.time) ? h.time : [];
  let hourIdx = times.findIndex((t: string) => String(t).slice(0, 13) === startHourIso.slice(0, 13));
  // Missing requested hour remains missing; never substitute another forecast period.

  const pick = (name: string) => {
    const arr = h?.[name];
    const v = Array.isArray(arr) ? arr[hourIdx] : null;
    return safeNum(v);
  };

  const point: SkyImagePoint = {
    lat,
    lon,
    cloudTotal: pick("cloud_cover"),
    cloudLow: pick("cloud_cover_low"),
    cloudMid: pick("cloud_cover_mid"),
    cloudHigh: pick("cloud_cover_high"),
    visibilityM: pick("visibility"),
    windMps: pick("wind_speed_10m"),
    gustMps: pick("wind_gusts_10m"),
    humidityPct: pick("relative_humidity_2m"),
          precipitationMm: pick("precipitation"),
    weatherCode: pick("weather_code"),
    elevationM: safeNum(row?.elevation),
  };

  const aerosolSnapshot = await fetchAerosolSnapshot(lat, lon, "auto");
  point.aerosolIndex = aerosolSnapshot.index;

  const now = new Date();
  const pointDate0 = now.toISOString().slice(0, 10);
  const pointDate1 = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const offset = "+00:00";

  const transparency01 = computeTransparency01Canonical(point);
  const surfaceStability01 = computeSurfaceStability01Canonical(point);
  const darkness01 = computeDarknessScoreForHour({
    hourOffset,
    pointDate0,
    pointDate1,
    lat,
    lon,
    offset,
  });

  const moonApprox = computeMoonApproxForGrid({
    hourOffset,
    pointDate0,
    offset,
    lat,
    lon,
  });

  const moon01 = computeMoonScore01Canonical({
    moonIsUp: moonApprox.moonIsUp,
    moonIlluminationPct: moonApprox.moonIlluminationPct,
    darknessScore: darkness01,
  });

  const aerosols01 = computeAerosolScore01Canonical(point);
  const site = lookupBortle(lat, lon);
  const siteScore01 = computeSiteScore01Canonical(lat, lon);

  let weather01 = clamp01(
    transparency01 * 0.40 +
    surfaceStability01 * 0.16 +
    darkness01 * 0.20 +
    moon01 * 0.12 +
    aerosols01 * 0.12
  );

  weather01 *= clamp01(1 - computeCloudPenaltyCanonical(point));
  if ((point.precipitationMm ?? 0) > 0.05 || (point.weatherCode ?? 0) >= 51) weather01 = Math.min(weather01, 0.08);
  const observer01 = clamp01(weather01 * (0.35 + 0.65 * siteScore01));
  const skyScore = skyMissingInputs(point).length ? null : Math.round(observer01 * 100);

  return {
    ok: true,
    lat,
    lon,
    hourOffset,
    skyScore,
    integrityVersion: 1,
    scoreDomain: "0-100",
    quality: { status: skyScore == null ? "insufficient" : "complete", missing: skyMissingInputs(point) },
    weather01,
    darkness01,
    transparency01,
    surfaceStability01,
    seeing01: surfaceStability01,
    moon01,
    aerosols01,
    siteScore01,
    humidityPct: point.humidityPct,
    precipitationMm: point.precipitationMm,
    weatherCode: point.weatherCode,
    cloudTotal: point.cloudTotal,
    cloudLow: point.cloudLow,
    cloudMid: point.cloudMid,
    cloudHigh: point.cloudHigh,
    visibilityM: point.visibilityM,
    windMps: point.windMps,
    gustMps: point.gustMps,
    site: {
      elevationM: point.elevationM ?? null,
      elevationSource: point.elevationM != null ? "Open-Meteo forecast model grid elevation" : null,
      bortleClass: site?.bortleClass ?? null,
      bortleLabel: site?.bortleLabel ?? null,
      skyBrightness: site?.skyBrightness ?? null,
    },
    aerosols: aerosolSnapshot,
    fetchedAt: new Date().toISOString(),
  };
}

/* =============================================================================
 * Radar helpers
 * ============================================================================= */

function getIemWmsBase(env: Env) {
  return env.RADAR_IEM_WMS_BASE || "https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad";
}

type RadarBackendMode = "external-fallback" | "self-hosted-preferred";
type RadarSourceId = "rainviewer" | "iem-mosaic" | "iem-ridge" | "iem-wms" | "self-hosted-radar";

type RadarSourceDescriptor = {
  id: RadarSourceId;
  label: string;
  role: "mosaic" | "local" | "wms";
  coverage: string;
  route: string;
  source: string;
  notes?: string[];
};

type RainViewerFrameDescriptor = {
  time: number;
  iso: string;
  path: string;
};

type RadarManifestIngestResult =
  | { ok: true; manifestId: string; frameCount: number; generatedAt: string; source: string; includeNowcast: boolean }
  | { ok: false; skipped: true; reason: string };

type IemRadarScanListResponse = {
  ok: true;
  radarId3: string;
  product: string;
  lookbackMinutes: number;
  tsList: string[];
};

type NesdisFrameDescriptor = {
  index: number;
  iso: string;
  sourceName?: string;
  sourceId?: string;
  rasterId?: number;
};

type RadarBackendConfig = {
  mode: RadarBackendMode;
  baseUrl: string | null;
  manifestUrl: string | null;
  timelineUrl: string | null;
  mosaicTilesUrl: string | null;
  ridgeTilesUrl: string | null;
  wmsUrl: string | null;
  selfHostedReady: boolean;
};

type StoredRadarTimeline = {
  host: string | null;
  frames: RainViewerFrameDescriptor[];
  manifestId: string;
  generatedAt: string;
  source: string;
};

function normalizeOptionalUrl(value: string | null | undefined) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, "");
}

function getRadarBackendConfig(env: Env): RadarBackendConfig {
  const mode = String(env.RADAR_BACKEND_MODE ?? "").trim().toLowerCase() === "self-hosted-preferred"
    ? "self-hosted-preferred"
    : "external-fallback";
  const baseUrl = normalizeOptionalUrl(env.RADAR_BACKEND_BASE_URL);
  const manifestUrl = normalizeOptionalUrl(env.RADAR_BACKEND_MANIFEST_URL) ?? (baseUrl ? `${baseUrl}/manifest` : null);
  const timelineUrl = normalizeOptionalUrl(env.RADAR_BACKEND_TIMELINE_URL) ?? (baseUrl ? `${baseUrl}/timeline` : null);
  const mosaicTilesUrl = normalizeOptionalUrl(env.RADAR_BACKEND_MOSAIC_TILES_URL) ?? (baseUrl ? `${baseUrl}/tiles/mosaic` : null);
  const ridgeTilesUrl = normalizeOptionalUrl(env.RADAR_BACKEND_RIDGE_TILES_URL) ?? (baseUrl ? `${baseUrl}/tiles/ridge` : null);
  const wmsUrl = normalizeOptionalUrl(env.RADAR_BACKEND_WMS_URL) ?? (baseUrl ? `${baseUrl}/wms` : null);
  const selfHostedReady = !!(manifestUrl || timelineUrl || mosaicTilesUrl || ridgeTilesUrl || wmsUrl);

  return {
    mode,
    baseUrl,
    manifestUrl,
    timelineUrl,
    mosaicTilesUrl,
    ridgeTilesUrl,
    wmsUrl,
    selfHostedReady,
  };
}

async function readStoredRadarTimeline(env: Env, args: { product?: string; siteId?: string | null; maxFrames: number }) {
  if (!env.DB) return null;
  if (!isRadarD1ReadEnabled(env)) return null;
  const manifest = await readLatestRadarManifest(env.DB as any, {
    scope: args.siteId ? "single-site" : "national-mosaic",
    product: args.product ?? "precipitation",
    siteId: args.siteId ?? null,
  });
  if (!manifest || !manifest.frames.length) return null;

  const tail = manifest.frames.slice(Math.max(0, manifest.frames.length - args.maxFrames));
  const host =
    typeof manifest.metadata?.host === "string" && manifest.metadata.host.trim()
      ? String(manifest.metadata.host).trim()
      : null;

  return {
    host,
    manifestId: manifest.id,
    generatedAt: manifest.generatedAt,
    source: manifest.source,
    frames: tail.map((frame) => ({
      time: frame.frameTime,
      iso: frame.frameIso,
      path: frame.path ?? frame.tileUrl ?? "",
    })).filter((frame) => frame.path.length > 0),
  } satisfies StoredRadarTimeline;
}

function buildRadarSourceDescriptors(env: Env) {
  const backend = getRadarBackendConfig(env);
  const descriptors: RadarSourceDescriptor[] = [
    {
      id: "rainviewer",
      label: "RainViewer tiles",
      role: "mosaic",
      coverage: "broad precipitation mosaic",
      route: "/v1/radar/rainviewer/tiles/{z}/{x}/{y}.png",
      source: "RainViewer tile cache",
      notes: ["Used for broad radar context and animation-friendly mosaic playback."],
    },
    {
      id: "iem-mosaic",
      label: "IEM national mosaic tiles",
      role: "mosaic",
      coverage: "national NEXRAD mosaic",
      route: "/v1/radar/iem/mosaic/tiles/{z}/{x}/{y}.png",
      source: "IEM tile cache / NEXRAD mosaic",
      notes: ["Used for broad CONUS radar playback and national situational awareness."],
    },
    {
      id: "iem-ridge",
      label: "IEM RIDGE tiles",
      role: "local",
      coverage: "single-site NEXRAD products",
      route: "/v1/radar/iem/ridge/tiles/{z}/{x}/{y}.png",
      source: "IEM RIDGE / NEXRAD",
      notes: ["Preferred for sharper local radar products when a nearby site is selected."],
    },
    {
      id: "iem-wms",
      label: "IEM WMS",
      role: "wms",
      coverage: "regional render service",
      route: "/v2/radar/wms",
      source: "IEM WMS / NEXRAD",
      notes: ["Used for local storm rendering and image-export style fetches."],
    },
  ];

  if (backend.selfHostedReady) {
    descriptors.unshift({
      id: "self-hosted-radar",
      label: "OMNIwx self-hosted radar backend",
      role: "mosaic",
      coverage: "owned manifest and tile pipeline",
      route: backend.manifestUrl ?? "/v1/radar/info",
      source: "OMNIwx radar backend",
      notes: [
        backend.mode === "self-hosted-preferred"
          ? "Configured as the preferred radar backend for owned ingest and tile generation."
          : "Configured as a standby radar backend while external providers remain the active source.",
      ],
    });
  }

  return descriptors satisfies RadarSourceDescriptor[];
}

function buildRadarInfoPayload(env: Env) {
  const backend = getRadarBackendConfig(env);
  const ingestEnabled = isRadarManifestIngestEnabled(env);
  const timelinePublishEnabled = isRadarR2PublishEnabled(env);
  const imagePublishEnabled = isRadarR2ImagePublishEnabled(env);
  const settings = getRadarManifestIngestSettings(env);
  const localStorageEstimate = buildOwnedRadarLocalStorageEstimate(settings);
  return {
    ok: true,
    iemWmsBase: getIemWmsBase(env),
    backend: {
      mode: backend.mode,
      baseUrl: backend.baseUrl,
      manifestUrl: backend.manifestUrl,
      timelineUrl: backend.timelineUrl,
      mosaicTilesUrl: backend.mosaicTilesUrl,
      ridgeTilesUrl: backend.ridgeTilesUrl,
      wmsUrl: backend.wmsUrl,
      selfHostedReady: backend.selfHostedReady,
    },
    routes: {
      wms_v1: "/v1/radar/wms",
      wms_v2: "/v2/radar/wms",
      rainviewer_tiles: "/v1/radar/rainviewer/tiles/{z}/{x}/{y}.png",
      iem_mosaic_tiles: "/v1/radar/iem/mosaic/tiles/{z}/{x}/{y}.png",
      iem_ridge_tiles: "/v1/radar/iem/ridge/tiles/{z}/{x}/{y}.png",
      owned_status: "/v1/radar/backend/status",
      stored_manifest: "/v1/radar/backend/stored/manifest",
      stored_timeline: "/v1/radar/backend/stored/timeline",
    },
    ownedStorage: {
      d1: {
        enabled: !!env.DB,
        readEnabled: isRadarD1ReadEnabled(env),
        writeEnabled: isRadarD1WriteEnabled(env),
        ingestEnabled,
        ingestActive: ingestEnabled && isRadarD1WriteEnabled(env),
        retentionCount: settings.retentionCount,
      },
      r2: {
        enabled: !!env.RADAR_ASSETS,
        timelinePublishEnabled,
        timelineKey: settings.publishKey,
        imagePublishEnabled,
        imageHistoryFrames: settings.imageHistoryFrames,
        imageMaxZoom: settings.imageMaxZoom,
        localImagePublishEnabled: isRadarR2LocalImagePublishEnabled(env),
        localTileCacheEnabled: isRadarR2LocalTileCacheEnabled(env),
        localCronPublishEnabled: isRadarR2LocalCronPublishEnabled(env),
        localSiteIds: settings.localSiteIds,
        localSiteLimit: settings.localSiteLimit,
        localCoverageRadiusMi: settings.localCoverageRadiusMi,
        localImageHistoryFrames: settings.localImageHistoryFrames,
        localImageMinZoom: settings.localImageMinZoom,
        localImageMaxZoom: settings.localImageMaxZoom,
        localStorageEstimate,
      },
      mrms: {
        enabled: isMrmsEnabled(env),
        proofEnabled: isMrmsProofEnabled(env),
        maintenanceEnabled: isMrmsMaintenanceEnabled(env),
        latestPrefix: getMrmsLatestPrefix(env),
        proofPrefix: getMrmsProofPrefix(env),
        publicTileBaseUrl: getMrmsPublicTileBaseUrl(env),
        publicTileDeliveryEnabled: !!getMrmsPublicTileBaseUrl(env),
        timelineRoute: "/v1/radar/mrms/timeline",
        tileRoute: "/v1/radar/mrms/tiles/{z}/{x}/{y}.png",
      },
      level3: {
        enabled: isLevel3Enabled(env),
        latestPrefix: getLevel3LatestPrefix(env),
        proofPrefix: getLevel3ProofPrefix(env),
        timelineRoute: "/v1/radar/level3/timeline",
        tileRoute: "/v1/radar/level3/tiles/{z}/{x}/{y}.png",
        source: "NOAA NEXRAD Level III",
        initialSite: LEVEL3_INITIAL_SITE,
        phase1Sites: LEVEL3_PHASE1_SITES,
        initialProducts: LEVEL3_INITIAL_PRODUCTS,
      },
    },
    providers: {
      rainviewer: {
        maxZoom: 7,
        includeNowcast: false,
        tileSize: 512,
        color: "2",
        smooth: 1,
        snow: 1,
      },
      iem: {
        wmsBase: getIemWmsBase(env),
        supportsWmsV1: true,
        supportsWmsV2: true,
        supportsRidgeTiles: true,
      },
    },
    sources: buildRadarSourceDescriptors(env),
  };
}

async function buildOwnedRadarStatusPayload(env: Env) {
  const settings = getRadarManifestIngestSettings(env);
  const d1ReadEnabled = isRadarD1ReadEnabled(env);
  let stored: Awaited<ReturnType<typeof readStoredRadarTimeline>> = null;
  let recentLocalSiteActivity: Awaited<ReturnType<typeof readRecentRadarSiteActivity>> = [];
  let lastOwnedLocalPublish: Awaited<ReturnType<typeof readRadarPipelineRun>> = null;
  let effectiveLocalSiteIds = settings.localSiteIds;
  let statusError: string | null = null;
  let statusSkipped: string | null = d1ReadEnabled ? null : "d1-read-disabled-free-tier-protection";
  if (d1ReadEnabled) {
    try {
      stored = await readStoredRadarTimeline(env, {
        product: "precipitation",
        siteId: null,
        maxFrames: settings.maxFrames,
      });
      if (env.DB) {
        recentLocalSiteActivity = await readRecentRadarSiteActivity(env.DB as any, settings.localSiteLimit);
        lastOwnedLocalPublish = await readRadarPipelineRun(env.DB as any, OWNED_LOCAL_RADAR_PUBLISH_PIPELINE_KEY);
      }
      effectiveLocalSiteIds = await resolveEffectiveOwnedLocalSiteIds(env, settings, recentLocalSiteActivity);
    } catch (error: any) {
      statusError = String(error?.message ?? error ?? "owned-radar-status-read-failed");
    }
  }
  const localStorageEstimate = buildOwnedRadarLocalStorageEstimate({
    ...settings,
    localSiteIds: effectiveLocalSiteIds,
  });

  return {
    ok: true,
    ownedPipeline: {
      d1: {
        bound: !!env.DB,
        readEnabled: d1ReadEnabled,
        writeEnabled: isRadarD1WriteEnabled(env),
        ingestEnabled: isRadarManifestIngestEnabled(env),
        ingestActive: isRadarManifestIngestEnabled(env) && isRadarD1WriteEnabled(env),
        retentionCount: settings.retentionCount,
        latestManifestId: stored?.manifestId ?? null,
        latestGeneratedAt: stored?.generatedAt ?? null,
        latestFrameCount: stored?.frames.length ?? 0,
        statusSkipped,
        statusError,
      },
      r2: {
        bound: !!env.RADAR_ASSETS,
        timelinePublishEnabled: isRadarR2PublishEnabled(env),
        timelineKey: settings.publishKey,
        imagePublishEnabled: isRadarR2ImagePublishEnabled(env),
        imageHistoryFrames: settings.imageHistoryFrames,
        imageMaxZoom: settings.imageMaxZoom,
        localImagePublishEnabled: isRadarR2LocalImagePublishEnabled(env),
        localTileCacheEnabled: isRadarR2LocalTileCacheEnabled(env),
        localCronPublishEnabled: isRadarR2LocalCronPublishEnabled(env),
        configuredLocalSiteIds: settings.localSiteIds,
        localSiteIds: effectiveLocalSiteIds,
        localSiteLimit: settings.localSiteLimit,
        localCoverageRadiusMi: settings.localCoverageRadiusMi,
        localImageHistoryFrames: settings.localImageHistoryFrames,
        localImageMinZoom: settings.localImageMinZoom,
        localImageMaxZoom: settings.localImageMaxZoom,
        localStorageEstimate,
        recentLocalSiteActivity,
        lastOwnedLocalPublish,
      },
      mrms: {
        enabled: isMrmsEnabled(env),
        proofEnabled: isMrmsProofEnabled(env),
        maintenanceEnabled: isMrmsMaintenanceEnabled(env),
        latestPrefix: getMrmsLatestPrefix(env),
        proofPrefix: getMrmsProofPrefix(env),
        publicTileBaseUrl: getMrmsPublicTileBaseUrl(env),
        publicTileDeliveryEnabled: !!getMrmsPublicTileBaseUrl(env),
      },
      level3: {
        enabled: isLevel3Enabled(env),
        latestPrefix: getLevel3LatestPrefix(env),
        proofPrefix: getLevel3ProofPrefix(env),
        timelineRoute: "/v1/radar/level3/timeline",
        tileRoute: "/v1/radar/level3/tiles/{z}/{x}/{y}.png",
        source: "NOAA NEXRAD Level III",
        initialSite: LEVEL3_INITIAL_SITE,
        phase1Sites: LEVEL3_PHASE1_SITES,
        initialProducts: LEVEL3_INITIAL_PRODUCTS,
        health: await buildLevel3HealthStatus(env, LEVEL3_INITIAL_SITE, LEVEL3_INITIAL_PRODUCTS),
        phase1Health: await buildLevel3PhaseHealthStatus(env, LEVEL3_PHASE1_SITES, LEVEL3_INITIAL_PRODUCTS),
      },
    },
    currentSource: {
      timeline: isMrmsEnabled(env) ? "r2-mrms-when-available" : stored ? "d1-stored-manifest" : "external-fallback",
      images: isRadarR2ImagePublishEnabled(env)
        ? isRadarR2LocalTileCacheEnabled(env)
          ? "r2-owned-overview-and-local-when-available"
          : "r2-owned-overview-only-local-external"
        : "external-fallback",
    },
  };
}

async function fetchExternalRainViewerTimeline(includeNowcast: boolean, maxFrames: number) {
  const timelineRes = await fetch("https://api.rainviewer.com/public/weather-maps.json", {
    cf: { cacheEverything: true, cacheTtl: 60 },
    headers: { "User-Agent": "omniwx-worker/1.0" },
  } as any);
  if (!timelineRes.ok) {
    throw new Error(`RainViewer timeline failed: ${timelineRes.status}`);
  }

  const timeline = (await timelineRes.json()) as {
    host?: string;
    radar?: {
      past?: Array<{ time?: number; path?: string }>;
      nowcast?: Array<{ time?: number; path?: string }>;
    };
  };

  const past = timeline.radar?.past ?? [];
  const nowcast = includeNowcast ? (timeline.radar?.nowcast ?? []) : [];
  const combined = [...past, ...nowcast]
    .filter((frame) => typeof frame.time === "number" && isRainViewerPath(frame.path ?? null))
    .sort((a, b) => Number(a.time ?? 0) - Number(b.time ?? 0));
  const tail = combined.slice(Math.max(0, combined.length - maxFrames));

  return {
    host: timeline.host ?? null,
    frames: tail.map((frame) => ({
      time: Number(frame.time),
      iso: new Date(Number(frame.time) * 1000).toISOString(),
      path: String(frame.path),
    })) satisfies RainViewerFrameDescriptor[],
  };
}

async function fetchCurrentResponseForLocation(lat: number, lon: number, units: Units): Promise<Response> {
  const upstream = toOpenMeteoUrlCurrentSingle(lat, lon, units);
  const fallbackUpstream = toOpenMeteoUrlCurrentFallback(lat, lon, units);
  const failures: string[] = [];

  const fetchOpenMeteoCurrent = async () => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
    try {
      const res = await fetch(upstream, { signal: ctrl.signal });
      if (res.ok) {
        const json = (await res.json()) as OpenMeteoCurrentSingleResponse;
        const cur = json?.current ?? null;
        const hourlyStart = pickClosestHourlyIndex(json?.hourly?.time);
        const hourlyTemperatures = Array.isArray(json?.hourly?.temperature_2m)
          ? json.hourly.temperature_2m.slice(Math.max(0, hourlyStart), Math.max(0, hourlyStart) + 6)
          : [];
        const hourlyTimes = Array.isArray(json?.hourly?.time)
          ? json.hourly.time.slice(Math.max(0, hourlyStart), Math.max(0, hourlyStart) + 6)
          : [];

        const payload: CurrentResponse = {
          ok: true,
          source: "open-meteo",
          time: cur?.time ? String(cur.time) : null,
          units,
          temp: cur?.temperature_2m ?? null,
          feels: cur?.apparent_temperature ?? null,
          dewPoint: cur?.dew_point_2m ?? null,
          humidityPct: cur?.relative_humidity_2m ?? null,
          cloudCoverPct: cur?.cloud_cover ?? null,
          wind: cur?.wind_speed_10m ?? null,
          windGust: cur?.wind_gusts_10m ?? null,
          windDir: cur?.wind_direction_10m ?? null,
          pressureMb: cur?.pressure_msl ?? null,
          weatherCode: cur?.weather_code ?? null,
          isDay: typeof cur?.is_day === "number" ? cur.is_day === 1 : null,
          visibilityMeters: json?.hourly?.visibility?.[hourlyStart] ?? null,
          dailyHigh: json?.daily?.temperature_2m_max?.[0] ?? null,
          dailyLow: json?.daily?.temperature_2m_min?.[0] ?? null,
          hourlyTemperatures,
          hourlyTimes,
        };

        return currentJsonResponse(payload, "open-meteo");
      }

      const txt = await res.text().catch(() => "");
      failures.push(`open-meteo current HTTP ${res.status}${txt ? ` ${txt.slice(0, 120)}` : ""}`);
      return null;
    } finally {
      clearTimeout(t);
    }
  };

  const fetchOpenMeteoHourlyFallback = async () => {
    const fbCtrl = new AbortController();
    const fbTimer = setTimeout(() => fbCtrl.abort(), OPEN_METEO_TIMEOUT_MS);

    try {
      const fbRes = await fetch(fallbackUpstream, { signal: fbCtrl.signal });

      if (!fbRes.ok) {
        const fbTxt = await fbRes.text().catch(() => "");
        failures.push(`open-meteo hourly HTTP ${fbRes.status}${fbTxt ? ` ${fbTxt.slice(0, 120)}` : ""}`);
        return null;
      }

      const fbJson = (await fbRes.json()) as OpenMeteoHourlyFallbackResponse;
      const h = fbJson?.hourly ?? {};
      const idx = pickClosestHourlyIndex(h.time);

      if (idx < 0) {
        failures.push("open-meteo hourly missing data");
        return null;
      }

      const at = <T,>(arr: Array<T | null> | undefined, i: number): T | null =>
        Array.isArray(arr) && i >= 0 && i < arr.length ? (arr[i] ?? null) : null;

      const payload: CurrentResponse = {
        ok: true,
        source: "open-meteo",
        time: Array.isArray(h.time) ? h.time[idx] ?? null : null,
        units,
        temp: at(h.temperature_2m, idx),
        feels: at(h.apparent_temperature, idx),
        dewPoint: at(h.dew_point_2m, idx),
        humidityPct: at(h.relative_humidity_2m, idx),
        cloudCoverPct: at(h.cloud_cover, idx),
        wind: at(h.wind_speed_10m, idx),
        windGust: at(h.wind_gusts_10m, idx),
        windDir: at(h.wind_direction_10m, idx),
        pressureMb: at(h.pressure_msl, idx),
        weatherCode: at(h.weather_code, idx),
        visibilityMeters: at(h.visibility, idx),
      };

      const response = currentJsonResponse(payload, "open-meteo");
      response.headers.set("X-Omni-Current-Fallback", "open-meteo-hourly");
      return response;
    } finally {
      clearTimeout(fbTimer);
    }
  };

  try {
    const omCurrent = await fetchOpenMeteoCurrent();
    if (omCurrent) return omCurrent;
  } catch (err: any) {
    failures.push(`open-meteo current ${err?.message ?? String(err)}`);
  }

  try {
    const omHourly = await fetchOpenMeteoHourlyFallback();
    if (omHourly) return omHourly;
  } catch (err: any) {
    failures.push(`open-meteo hourly ${err?.message ?? String(err)}`);
  }

  try {
    const nwsPayload = await fetchNwsCurrentPayload(lat, lon, units);
    const response = currentJsonResponse(nwsPayload, "nws");
    response.headers.set("X-Omni-Current-Fallback", "nws");
    return response;
  } catch (err: any) {
    failures.push(`nws ${err?.message ?? String(err)}`);
  }

  try {
    const metPayload = await fetchMetNorwayCurrentPayload(lat, lon, units);
    const response = currentJsonResponse(metPayload, "met-norway");
    response.headers.set("X-Omni-Current-Fallback", "met-norway");
    return response;
  } catch (err: any) {
    failures.push(`met-norway ${err?.message ?? String(err)}`);
  }

  return new Response(JSON.stringify({ ok: false, error: "All weather providers failed", providers: failures }), {
    status: 502,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function isRadarManifestIngestEnabled(env: Env) {
  const raw = String(env.RADAR_MANIFEST_INGEST_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarD1ReadEnabled(env: Env) {
  const raw = String(env.RADAR_D1_READ_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarD1WriteEnabled(env: Env) {
  const raw = String(env.RADAR_D1_WRITE_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarSiteActivityTrackingEnabled(env: Env) {
  const raw = String(env.RADAR_SITE_ACTIVITY_TRACKING_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2PublishEnabled(env: Env) {
  const raw = String(env.RADAR_R2_PUBLISH_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2ImagePublishEnabled(env: Env) {
  const raw = String(env.RADAR_R2_IMAGE_PUBLISH_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2LocalImagePublishEnabled(env: Env) {
  const raw = String(env.RADAR_R2_LOCAL_IMAGE_PUBLISH_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2LocalTileCacheEnabled(env: Env) {
  const raw = String(env.RADAR_R2_LOCAL_TILE_CACHE_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function getRadarManifestIngestSettings(env: Env) {
  const requestedMaxFrames = Number(env.RADAR_MANIFEST_INGEST_MAX_FRAMES ?? "24");
  const maxFrames = clampInt(Number.isFinite(requestedMaxFrames) ? requestedMaxFrames : 24, 1, 96);
  const includeNowcastRaw = String(env.RADAR_MANIFEST_INGEST_INCLUDE_NOWCAST ?? "").trim().toLowerCase();
  const includeNowcast =
    includeNowcastRaw === "1" || includeNowcastRaw === "true" || includeNowcastRaw === "yes" || includeNowcastRaw === "on";
  const requestedRetention = Number(env.RADAR_MANIFEST_RETENTION_COUNT ?? "12");
  const retentionCount = clampInt(Number.isFinite(requestedRetention) ? requestedRetention : 12, 1, 288);
  const publishKeyRaw = String(env.RADAR_R2_PUBLISH_KEY ?? "").trim();
  const publishKey = publishKeyRaw || "radar/timeline/latest.json";
  const requestedImageHistoryFrames = Number(env.RADAR_R2_IMAGE_HISTORY_FRAMES ?? "1");
  const imageHistoryFrames = clampInt(Number.isFinite(requestedImageHistoryFrames) ? requestedImageHistoryFrames : 1, 1, 12);
  const requestedImageMaxZoom = Number(env.RADAR_R2_IMAGE_MAX_ZOOM ?? "1");
  const imageMaxZoom = clampInt(Number.isFinite(requestedImageMaxZoom) ? requestedImageMaxZoom : 1, 1, 4);
  const localSiteIds = String(env.RADAR_R2_LOCAL_SITE_IDS ?? "IWA")
    .split(",")
    .map((value) => normalizeIemRadarSiteId(value))
    .filter((value, index, list) => /^[A-Z0-9]{3}$/.test(value) && list.indexOf(value) === index);
  const requestedLocalSiteLimit = Number(env.RADAR_R2_LOCAL_SITE_LIMIT ?? "12");
  const localSiteLimit = clampInt(Number.isFinite(requestedLocalSiteLimit) ? requestedLocalSiteLimit : 12, 1, 48);
  const requestedLocalCoverageRadiusMi = Number(env.RADAR_R2_LOCAL_COVERAGE_RADIUS_MI ?? "90");
  const localCoverageRadiusMi = clampInt(
    Number.isFinite(requestedLocalCoverageRadiusMi) ? requestedLocalCoverageRadiusMi : 90,
    20,
    120,
  );
  const requestedLocalImageHistoryFrames = Number(env.RADAR_R2_LOCAL_IMAGE_HISTORY_FRAMES ?? "2");
  const localImageHistoryFrames = clampInt(
    Number.isFinite(requestedLocalImageHistoryFrames) ? requestedLocalImageHistoryFrames : 2,
    1,
    6,
  );
  const requestedLocalImageMinZoom = Number(env.RADAR_R2_LOCAL_IMAGE_MIN_ZOOM ?? "7");
  const localImageMinZoom = clampInt(Number.isFinite(requestedLocalImageMinZoom) ? requestedLocalImageMinZoom : 7, 5, 12);
  const requestedLocalImageMaxZoom = Number(env.RADAR_R2_LOCAL_IMAGE_MAX_ZOOM ?? "8");
  const localImageMaxZoom = clampInt(
    Number.isFinite(requestedLocalImageMaxZoom) ? requestedLocalImageMaxZoom : 8,
    localImageMinZoom,
    12,
  );

  return {
    maxFrames,
    includeNowcast,
    retentionCount,
    publishKey,
    imageHistoryFrames,
    imageMaxZoom,
    localSiteIds: localSiteIds.slice(0, localSiteLimit),
    localSiteLimit,
    localCoverageRadiusMi,
    localImageHistoryFrames,
    localImageMinZoom,
    localImageMaxZoom,
  };
}

const RADAR_OVERVIEW_BBOX = {
  west: -127,
  south: 22,
  east: -65,
  north: 51,
} as const;

function lonToTileX(lon: number, z: number) {
  return Math.floor(((lon + 180) / 360) * (2 ** z));
}

function latToTileY(lat: number, z: number) {
  const latRad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * (2 ** z));
}

function buildRadarOwnedTileObjectKey(args: {
  framePath: string;
  size: string;
  z: string;
  x: string;
  y: string;
  color: string;
  smooth: string;
  snow: string;
}) {
  const frameKey = args.framePath.replace(/^\/+/, "").replace(/\//g, "__");
  return `radar/images/rainviewer/${frameKey}/${args.size}/${args.z}/${args.x}/${args.y}/${args.color}/${args.smooth}_${args.snow}.png`;
}

function buildRadarOwnedRidgeTileObjectKey(args: {
  radar: string;
  product: string;
  ts: string;
  z: string;
  x: string;
  y: string;
}) {
  return `radar/images/ridge/${args.radar}/${args.product}/${args.ts}/${args.z}/${args.x}/${args.y}.png`;
}

async function listAllR2ObjectKeys(bucket: R2Bucket, prefix: string) {
  const keys: string[] = [];
  let cursor: string | undefined = undefined;

  do {
    const page = await bucket.list({ prefix, cursor });
    for (const object of page.objects) {
      if (object?.key) keys.push(object.key);
    }
    cursor = page.truncated ? (page as R2Objects & { cursor: string }).cursor : undefined;
  } while (cursor);

  return keys;
}

async function evictOwnedRadarLocalTilesFromR2(
  env: Env,
  args: {
    siteId: string;
    product: string;
    keepTs: string[];
    maxDeletes?: number;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, skipped: true, deletedCount: 0 };
  }

  const prefix = `radar/images/ridge/${args.siteId}/${args.product}/`;
  const keep = new Set(args.keepTs);
  const keys = await listAllR2ObjectKeys(env.RADAR_ASSETS, prefix);
  let deletedCount = 0;
  const deleteLimit = typeof args.maxDeletes === "number" ? Math.max(0, Math.floor(args.maxDeletes)) : Number.POSITIVE_INFINITY;

  for (const key of keys) {
    if (deletedCount >= deleteLimit) break;
    const suffix = key.slice(prefix.length);
    const ts = suffix.split("/")[0] ?? "";
    if (!ts || keep.has(ts)) continue;
    await env.RADAR_ASSETS.delete(key);
    deletedCount += 1;
  }

  return { ok: true as const, deletedCount };
}

const OWNED_LOCAL_RADAR_PRODUCTS = ["N0Q", "N0B"] as const;
type OwnedLocalRadarProduct = typeof OWNED_LOCAL_RADAR_PRODUCTS[number];
const LEVEL3_INITIAL_SITE = "IWA";
const LEVEL3_PHASE1_SITES = ["IWA", "MPX", "DLH"] as const;
const LEVEL3_INITIAL_PRODUCTS = ["N0B", "N0S", "EET", "N0C", "N0X", "DVL", "N0H"] as const;
const OWNED_LOCAL_RADAR_MAX_ACTIVE_SITES_PER_RUN = 1;
const OWNED_LOCAL_RADAR_MAX_TILE_PUBLISHES_PER_RUN = 300;
const OWNED_LOCAL_RADAR_MAX_EVICTIONS_PER_RUN = 60;
const RADAR_R2_MAINTENANCE_CONFIRM = "delete-radar-images-ridge";
const RADAR_R2_LEGACY_OVERVIEW_MAINTENANCE_CONFIRM = "delete-radar-images-rainviewer";
const MRMS_MAINTENANCE_CONFIRM = "cleanup-mrms-proof-dev";
const RADAR_R2_LEGACY_OVERVIEW_TILE_PREFIX = "radar/images/rainviewer/";
const RADAR_R2_LOCAL_TILE_PREFIX = "radar/images/ridge/";
const RADAR_R2_MAINTENANCE_CLEANUP_SOURCE_ENABLED = false;
const RADAR_R2_LEGACY_OVERVIEW_CLEANUP_SOURCE_ENABLED = true;

function isRadarR2LocalCronPublishEnabled(env: Env) {
  const raw = String((env as any).RADAR_R2_LOCAL_CRON_PUBLISH_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2MaintenanceCleanupEnabled(env: Env) {
  const raw = String(env.RADAR_R2_MAINTENANCE_CLEANUP_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isRadarR2LegacyOverviewCleanupEnabled(env: Env) {
  const raw = String(env.RADAR_R2_LEGACY_OVERVIEW_CLEANUP_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isMrmsProofEnabled(env: Env) {
  const raw = String(env.MRMS_PROOF_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isMrmsEnabled(env: Env) {
  const raw = String(env.MRMS_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function isMrmsMaintenanceEnabled(env: Env) {
  const raw = String(env.MRMS_MAINTENANCE_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function fixedTimeEquals(left: string, right: string) {
  const length = Math.max(left.length, right.length);
  let mismatch = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

function isRadarMaintenanceAuthorized(request: Request, env: Env) {
  const expected = String(env.RADAR_MAINTENANCE_TOKEN ?? "").trim();
  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.replace(/^Bearer\s+/i, "").trim();
  return Boolean(expected) && fixedTimeEquals(provided, expected);
}

function radarMaintenanceUnauthorizedResponse() {
  return new Response(JSON.stringify({ ok: false, error: "radar-maintenance-unauthorized" }), {
    status: 401,
    headers: withCors({ "content-type": "application/json; charset=utf-8" }),
  });
}

function isWeatherPowerProbeAuthorized(request: Request, env: Env) {
  const expected = String(env.WEATHERPOWER_PROBE_TOKEN ?? "").trim();
  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.replace(/^Bearer\s+/i, "").trim();
  return Boolean(expected) && fixedTimeEquals(provided, expected);
}

function weatherPowerProbeUnauthorizedResponse() {
  return new Response(JSON.stringify({ ok: false, error: "weatherpower-probe-unauthorized" }), {
    status: 401,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function isLevel3Enabled(env: Env) {
  const raw = String((env as any).LEVEL3_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function getMrmsProofPrefix(env: Env) {
  return String(env.MRMS_PROOF_PREFIX || "radar/mrms/proof").trim().replace(/^\/+|\/+$/g, "");
}

function getMrmsLatestPrefix(env: Env) {
  return String(env.MRMS_LATEST_PREFIX || "radar/mrms/latest").trim().replace(/^\/+|\/+$/g, "");
}

function getLevel3ProofPrefix(env: Env) {
  return String((env as any).LEVEL3_PROOF_PREFIX || "radar/level3/proof").trim().replace(/^\/+|\/+$/g, "");
}

function getLevel3LatestPrefix(env: Env) {
  return String((env as any).LEVEL3_LATEST_PREFIX || "radar/level3/latest").trim().replace(/^\/+|\/+$/g, "");
}

function getMrmsPublicTileBaseUrl(env: Env) {
  const raw = String(env.MRMS_PUBLIC_TILE_BASE_URL || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString().replace(/\/+$/g, "");
  } catch {
    return null;
  }
}

function normalizeMrmsProduct(url: URL) {
  const product = (url.searchParams.get("product") || "MergedReflectivityQCComposite").trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(product)) {
    return { ok: false as const, status: 400, error: "invalid product" };
  }
  return { ok: true as const, product };
}

function isWeatherPowerMrmsEnabled(env: Env) {
  return String(env.WEATHERPOWER_MRMS_ENABLED || "").trim() === "1";
}

// Explicit Maps products mapped to provider catalog codes. Hail is pinned
// to the 30-minute accumulation in the history service.
const WEATHERPOWER_MRMS_PRODUCT_CODES: Record<string, string> = {
  MergedReflectivityQCComposite: "composite",
  ReflectivityAtLowestAltitude: "reflectivity",
  EchoTop_18: "echotop",
  PrecipRate: "rainrate",
  MESH_Max_30min: "hail",
  RotationTrack30min: "rotation",
  RotationTrackML30min: "rotation_mid",
};

function weatherPowerMrmsProductCode(product: string) {
  return weatherPowerRainWindow(product) ? "rain" : WEATHERPOWER_MRMS_PRODUCT_CODES[product] ?? null;
}

function weatherPowerMrmsFrameKey(value: string | null) {
  const frame = String(value || "").trim();
  return frame && frame.length <= 512 && !/[\u0000-\u001F/]/.test(frame) ? frame : null;
}

function normalizeLevel3Site(url: URL) {
  const site = (url.searchParams.get("site") || "IWA").trim().toUpperCase().replace(/^K([A-Z0-9]{3})$/, "$1");
  if (!/^[A-Z0-9]{3}$/.test(site)) {
    return { ok: false as const, status: 400, error: "invalid site" };
  }
  return { ok: true as const, site };
}

function normalizeLevel3Product(url: URL) {
  const product = (url.searchParams.get("product") || "N0B").trim().toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(product)) {
    return { ok: false as const, status: 400, error: "invalid product" };
  }
  return { ok: true as const, product };
}

function parseMrmsProofObjectRequest(env: Env, url: URL) {
  if (!env.RADAR_ASSETS) return { ok: false as const, status: 503, error: "RADAR_ASSETS not bound" };
  if (!isMrmsProofEnabled(env)) return { ok: false as const, status: 404, error: "mrms-proof-disabled" };

  const parsedProduct = normalizeMrmsProduct(url);
  if (!parsedProduct.ok) return parsedProduct;
  const { product } = parsedProduct;
  const frame = (url.searchParams.get("frame") || "20260727T131600").trim();
  if (!/^[0-9T]{8,32}$/.test(frame)) {
    return { ok: false as const, status: 400, error: "invalid frame" };
  }

  const prefix = `${getMrmsProofPrefix(env)}/${product}/${frame}`;
  if (url.pathname === "/v1/radar/mrms/proof/manifest") {
    return { ok: true as const, key: `${prefix}/manifest.json`, contentType: "application/json; charset=utf-8" };
  }

  if (url.pathname.startsWith("/v1/radar/mrms/proof/tiles/")) {
    const parts = url.pathname.replace("/v1/radar/mrms/proof/tiles/", "").split("/");
    if (parts.length < 3) return { ok: false as const, status: 400, error: "bad tile path" };
    const z = parts[0];
    const x = parts[1];
    const y = parts[2].replace(".png", "");
    if (!/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}$/.test(y)) {
      return { ok: false as const, status: 400, error: "invalid tile coordinate" };
    }
    return { ok: true as const, key: `${prefix}/${z}/${x}/${y}.png`, contentType: "image/png" };
  }

  return { ok: false as const, status: 404, error: "not found" };
}

type MrmsLatestManifest = {
  ok?: boolean;
  source?: string;
  product?: string;
  validTime?: string | null;
  time?: string | null;
  frame?: string;
  tileBasePrefix?: string;
  tilePackKey?: string | null;
  packFormat?: string | null;
  tileIndex?: Record<string, { offset?: number; length?: number; contentType?: string }>;
  tileSize?: number;
  minZoom?: number;
  maxZoom?: number;
  bounds?: unknown;
  sourceShape?: unknown;
  tileCount?: number;
  totalBytes?: number;
  generatedAt?: string;
  tiles?: Array<{ z?: number; x?: number; y?: number; bytes?: number }>;
  frameCount?: number;
  retentionFrames?: number;
  maxFrameAgeMinutes?: number;
  frames?: Array<{
    frame?: string;
    validTime?: string | null;
    time?: string | null;
    generatedAt?: string | null;
    tileBasePrefix?: string;
    tilePackKey?: string | null;
    packFormat?: string | null;
    tileIndex?: Record<string, { offset?: number; length?: number; contentType?: string }>;
    tileSize?: number;
    minZoom?: number;
    maxZoom?: number;
    bounds?: unknown;
    tileCount?: number;
    totalBytes?: number;
    tiles?: Array<{ z?: number; x?: number; y?: number; bytes?: number }>;
  }>;
};

type MrmsTimelineFrame = NonNullable<MrmsLatestManifest["frames"]>[number] | MrmsLatestManifest;

type Level3LatestManifest = {
  ok?: boolean;
  source?: string;
  site?: string;
  product?: string;
  productName?: string | null;
  validTime?: string | null;
  productTime?: string | null;
  frame?: string;
  tileBasePrefix?: string;
  tilePackKey?: string | null;
  packFormat?: string | null;
  tileIndex?: Record<string, { offset?: number; length?: number; contentType?: string }>;
  tileSize?: number;
  minZoom?: number;
  maxZoom?: number;
  bounds?: unknown;
  lat?: number;
  lon?: number;
  maxRangeKm?: number;
  tileCount?: number;
  totalBytes?: number;
  generatedAt?: string;
  byZoom?: unknown;
  rendererCleanup?: unknown;
  frameCount?: number;
  retentionFrames?: number;
  maxFrameAgeMinutes?: number;
  frames?: Array<{
    frame?: string;
    site?: string;
    product?: string;
    productName?: string | null;
    validTime?: string | null;
    productTime?: string | null;
    generatedAt?: string | null;
    tileBasePrefix?: string;
    tilePackKey?: string | null;
    packFormat?: string | null;
    tileIndex?: Record<string, { offset?: number; length?: number; contentType?: string }>;
    tileSize?: number;
    minZoom?: number;
    maxZoom?: number;
    bounds?: unknown;
    lat?: number;
    lon?: number;
    maxRangeKm?: number;
    tileCount?: number;
    totalBytes?: number;
    byZoom?: unknown;
    rendererCleanup?: unknown;
  }>;
};

type Level3TimelineFrame = NonNullable<Level3LatestManifest["frames"]>[number] | Level3LatestManifest;

const TRANSPARENT_PNG_1X1 = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
  137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 96, 0, 0,
  0, 2, 0, 1, 226, 33, 188, 51, 0, 0, 0, 0, 73, 69, 78,
  68, 174, 66, 96, 130,
]);

function buildMrmsLatestKey(env: Env, product: string) {
  return `${getMrmsLatestPrefix(env)}/${product}.json`;
}

function buildLevel3LatestKey(env: Env, site: string, product: string) {
  return `${getLevel3LatestPrefix(env)}/${site}/${product}.json`;
}

function parseMrmsTilePath(pathname: string) {
  if (!/^\/v1\/radar\/mrms\/tiles\/\d{1,2}\/\d{1,6}\/\d{1,6}\.png$/.test(pathname)) return null;
  const parts = pathname.replace("/v1/radar/mrms/tiles/", "").split("/");
  if (parts.length < 3) return null;
  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}$/.test(y)) return null;
  return { z, x, y };
}

function parseLevel3TilePath(pathname: string) {
  const parts = pathname.replace("/v1/radar/level3/tiles/", "").split("/");
  if (parts.length < 3) return null;
  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}$/.test(y)) return null;
  return { z, x, y };
}

function tileIndexKey(tile: { z: string; x: string; y: string }) {
  return `${tile.z}/${tile.x}/${tile.y}`;
}

async function readPackedRadarTile(
  env: Env,
  frame: { tilePackKey?: string | null; tileIndex?: Record<string, { offset?: number; length?: number; contentType?: string }> | null },
  tile: { z: string; x: string; y: string },
) {
  if (!env.RADAR_ASSETS || !frame.tilePackKey || !frame.tileIndex) return null;
  const entry = frame.tileIndex[tileIndexKey(tile)];
  const offset = Number(entry?.offset);
  const length = Number(entry?.length);
  if (!Number.isFinite(offset) || !Number.isFinite(length) || offset < 0 || length <= 0) return null;
  const object = await env.RADAR_ASSETS.get(frame.tilePackKey, {
    range: { offset, length },
  });
  if (!object?.body) return null;
  return {
    body: object.body,
    contentType: entry?.contentType || object.httpMetadata?.contentType || "image/png",
    cacheControl: object.httpMetadata?.cacheControl || "public, max-age=300, stale-while-revalidate=1800",
  };
}

function selectLevel3Frame(manifest: Level3LatestManifest, requestedFrame: string | null) {
  if (!requestedFrame) return manifest;
  if (!/^[0-9A-Za-z]{8,32}$/.test(requestedFrame)) return null;
  return (manifest.frames ?? []).find((frame) => frame?.frame === requestedFrame) ?? null;
}

function slimLevel3FrameForTimeline(frame: Level3TimelineFrame) {
  return {
    frame: frame.frame,
    site: frame.site,
    product: frame.product,
    productName: frame.productName ?? null,
    validTime: frame.validTime ?? null,
    productTime: frame.productTime ?? null,
    generatedAt: frame.generatedAt ?? null,
    tileBasePrefix: frame.tileBasePrefix,
    tilePackKey: frame.tilePackKey ?? null,
    packFormat: frame.packFormat ?? null,
    tileTemplate: null,
    tileDelivery: frame.tilePackKey ? "worker-r2-pack" : "worker-r2",
    tileSize: frame.tileSize,
    minZoom: frame.minZoom,
    maxZoom: frame.maxZoom,
    bounds: frame.bounds,
    lat: frame.lat,
    lon: frame.lon,
    maxRangeKm: frame.maxRangeKm,
    tileCount: frame.tileCount,
    totalBytes: frame.totalBytes,
    byZoom: frame.byZoom,
    rendererCleanup: frame.rendererCleanup,
  };
}

function buildLevel3TimelineResponse(manifest: Level3LatestManifest) {
  const frames = Array.isArray(manifest.frames) && manifest.frames.length
    ? manifest.frames.map((frame) => slimLevel3FrameForTimeline(frame))
    : [slimLevel3FrameForTimeline(manifest)];
  const latestFrame = slimLevel3FrameForTimeline(manifest);
  return {
    ok: manifest.ok,
    source: manifest.source,
    ...latestFrame,
    frameCount: manifest.frameCount ?? frames.length,
    retentionFrames: manifest.retentionFrames,
    maxFrameAgeMinutes: manifest.maxFrameAgeMinutes,
    frames,
  };
}

async function readLevel3LatestManifest(env: Env, site: string, product: string) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, status: 503, error: "RADAR_ASSETS not bound" };
  }
  if (!isLevel3Enabled(env)) {
    return { ok: false as const, status: 404, error: "level3-disabled" };
  }

  const key = buildLevel3LatestKey(env, site, product);
  const object = await env.RADAR_ASSETS.get(key);
  if (!object?.body) {
    return { ok: false as const, status: 404, error: "level3-latest-not-found", key };
  }

  try {
    const manifest = (await object.json()) as Level3LatestManifest;
    if ((!manifest?.tileBasePrefix && !manifest?.tilePackKey) || !manifest?.site || !manifest?.product) {
      return { ok: false as const, status: 502, error: "level3-latest-invalid", key };
    }
    return { ok: true as const, key, manifest };
  } catch {
    return { ok: false as const, status: 502, error: "level3-latest-json-invalid", key };
  }
}

async function buildLevel3HealthStatus(env: Env, site: string, products: readonly string[]) {
  if (!isLevel3Enabled(env)) {
    return {
      site,
      ok: false,
      checkedAt: new Date().toISOString(),
      reason: "level3-disabled",
      products: products.map((product) => ({ product, ok: false, reason: "level3-disabled" })),
    };
  }

  if (!env.RADAR_ASSETS) {
    return {
      site,
      ok: false,
      checkedAt: new Date().toISOString(),
      reason: "RADAR_ASSETS not bound",
      products: products.map((product) => ({ product, ok: false, reason: "RADAR_ASSETS not bound" })),
    };
  }

  const now = Date.now();
  const statuses = [];
  for (const product of products) {
    const latest = await readLevel3LatestManifest(env, site, product);
    if (!latest.ok) {
      statuses.push({
        product,
        ok: false,
        reason: latest.error,
        key: latest.key ?? null,
      });
      continue;
    }

    const frame = Array.isArray(latest.manifest.frames) && latest.manifest.frames.length
      ? latest.manifest.frames[0]
      : latest.manifest;
    const validTime = frame.validTime ?? frame.productTime ?? null;
    const validTimeMs = Date.parse(String(validTime || ""));
    const ageMinutes = Number.isFinite(validTimeMs) ? Math.round((now - validTimeMs) / 60_000) : null;
    statuses.push({
      product,
      ok: true,
      key: latest.key,
      frame: frame.frame ?? null,
      validTime,
      ageMinutes,
      frameCount: Array.isArray(latest.manifest.frames) ? latest.manifest.frames.length : Number(latest.manifest.frameCount || 1),
      tileCount: frame.tileCount ?? null,
      totalBytes: frame.totalBytes ?? null,
      maxZoom: frame.maxZoom ?? latest.manifest.maxZoom ?? null,
      rendererCleanup: frame.rendererCleanup ?? null,
    });
  }

  return {
    site,
    ok: statuses.every((status) => status.ok),
    checkedAt: new Date(now).toISOString(),
    reason: statuses.every((status) => status.ok) ? "freshness-read" : "one-or-more-products-unhealthy",
    products: statuses,
  };
}

async function buildLevel3PhaseHealthStatus(env: Env, sites: readonly string[], products: readonly string[]) {
  const siteStatuses = await Promise.all(sites.map((site) => buildLevel3HealthStatus(env, site, products)));
  return {
    ok: siteStatuses.every((site) => site.ok),
    siteCount: siteStatuses.length,
    productCount: products.length,
    sites: siteStatuses,
  };
}

function selectMrmsFrame(manifest: MrmsLatestManifest, requestedFrame: string | null) {
  if (!requestedFrame) return manifest;
  if (!/^[0-9A-Za-z]{8,32}$/.test(requestedFrame)) return null;
  return (manifest.frames ?? []).find((frame) => frame?.frame === requestedFrame) ?? null;
}

function buildMrmsPublicTileTemplate(env: Env, frame: { tileBasePrefix?: string } | null | undefined) {
  const baseUrl = getMrmsPublicTileBaseUrl(env);
  const prefix = String(frame?.tileBasePrefix || "").replace(/^\/+|\/+$/g, "");
  if (!baseUrl || !prefix) return null;
  return `${baseUrl}/${prefix}/{z}/{x}/{y}.png`;
}

function slimMrmsFrameForTimeline(env: Env, frame: MrmsTimelineFrame) {
  const tileTemplate = buildMrmsPublicTileTemplate(env, frame);
  return {
    frame: frame.frame,
    validTime: frame.validTime ?? null,
    time: frame.time ?? null,
    generatedAt: frame.generatedAt ?? null,
    tileBasePrefix: frame.tileBasePrefix,
    tilePackKey: frame.tilePackKey ?? null,
    packFormat: frame.packFormat ?? null,
    tileTemplate,
    tileDelivery: frame.tilePackKey ? "worker-r2-pack" : tileTemplate ? "public-r2" : "worker-r2",
    tileSize: frame.tileSize,
    minZoom: frame.minZoom,
    maxZoom: frame.maxZoom,
    bounds: frame.bounds,
    tileCount: frame.tileCount,
    totalBytes: frame.totalBytes,
  };
}

function buildMrmsTimelineResponse(env: Env, manifest: MrmsLatestManifest) {
  const frames = Array.isArray(manifest.frames) && manifest.frames.length
    ? manifest.frames.map((frame) => slimMrmsFrameForTimeline(env, frame))
    : [slimMrmsFrameForTimeline(env, manifest)];
  const latestFrame = slimMrmsFrameForTimeline(env, manifest);
  return {
    ok: manifest.ok,
    source: manifest.source,
    product: manifest.product,
    ...latestFrame,
    sourceShape: manifest.sourceShape,
    frameCount: manifest.frameCount ?? frames.length,
    retentionFrames: manifest.retentionFrames,
    maxFrameAgeMinutes: manifest.maxFrameAgeMinutes,
    frames,
  };
}

async function readMrmsLatestManifest(env: Env, product: string) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, status: 503, error: "RADAR_ASSETS not bound" };
  }
  if (!isMrmsEnabled(env)) {
    return { ok: false as const, status: 404, error: "mrms-disabled" };
  }

  const key = buildMrmsLatestKey(env, product);
  const object = await env.RADAR_ASSETS.get(key);
  if (!object?.body) {
    return { ok: false as const, status: 404, error: "mrms-latest-not-found", key };
  }

  try {
    const manifest = (await object.json()) as MrmsLatestManifest;
    if ((!manifest?.tileBasePrefix && !manifest?.tilePackKey) || !manifest?.product) {
      return { ok: false as const, status: 502, error: "mrms-latest-invalid", key };
    }
    return { ok: true as const, key, manifest };
  } catch {
    return { ok: false as const, status: 502, error: "mrms-latest-json-invalid", key };
  }
}

async function cleanupMrmsProofFrames(
  env: Env,
  args: {
    product: string;
    keepFrames: number;
    keepFrameIds?: string[];
    dryRun: boolean;
    maxDeletes: number;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, error: "RADAR_ASSETS not bound" };
  }

  const prefix = `${getMrmsProofPrefix(env)}/${args.product}/`;
  const keys = await listAllR2ObjectKeys(env.RADAR_ASSETS, prefix);
  const frameMap = new Map<string, string[]>();
  for (const key of keys) {
    const rest = key.slice(prefix.length);
    const frame = rest.split("/")[0];
    if (!/^[0-9T]{8,32}$/.test(frame)) continue;
    const frameKeys = frameMap.get(frame) ?? [];
    frameKeys.push(key);
    frameMap.set(frame, frameKeys);
  }

  const frames = Array.from(frameMap.keys()).sort().reverse();
  const keepFromLatest = new Set((args.keepFrameIds ?? []).filter((frame) => /^[0-9T]{8,32}$/.test(frame)));
  const keep = keepFromLatest.size ? keepFromLatest : new Set(frames.slice(0, args.keepFrames));
  const deleteKeys = frames
    .filter((frame) => !keep.has(frame))
    .flatMap((frame) => frameMap.get(frame) ?? [])
    .slice(0, args.maxDeletes);

  if (!args.dryRun) {
    const deleteBatchSize = 25;
    for (let index = 0; index < deleteKeys.length; index += deleteBatchSize) {
      await Promise.all(deleteKeys.slice(index, index + deleteBatchSize).map((key) => env.RADAR_ASSETS!.delete(key)));
    }
  }

  return {
    ok: true as const,
    prefix,
    dryRun: args.dryRun,
    keepFrames: args.keepFrames,
    keepMode: keepFromLatest.size ? "latest-manifest" : "newest-count",
    frameCount: frames.length,
    keptFrames: Array.from(keep),
    deletedFrames: frames.filter((frame) => !keep.has(frame)),
    matchedObjectCount: keys.length,
    deleteCandidateCount: deleteKeys.length,
    deletedCount: args.dryRun ? 0 : deleteKeys.length,
    maxDeletes: args.maxDeletes,
    sampleDeletedKeys: deleteKeys.slice(0, 12),
  };
}

async function cleanupRadarR2Prefix(
  env: Env,
  args: {
    prefix: string;
    dryRun: boolean;
    limit: number;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, error: "RADAR_ASSETS not bound" };
  }

  const page = await env.RADAR_ASSETS.list({ prefix: args.prefix, limit: args.limit });
  const keys = page.objects.map((object) => object.key).filter(Boolean);
  if (!args.dryRun) {
    const deleteBatchSize = 25;
    for (let index = 0; index < keys.length; index += deleteBatchSize) {
      await Promise.all(keys.slice(index, index + deleteBatchSize).map((key) => env.RADAR_ASSETS!.delete(key)));
    }
  }

  return {
    ok: true as const,
    prefix: args.prefix,
    dryRun: args.dryRun,
    matchedCount: keys.length,
    deletedCount: args.dryRun ? 0 : keys.length,
    truncated: page.truncated,
    cursor: page.truncated ? (page as R2Objects & { cursor: string }).cursor : null,
    sampleKeys: keys.slice(0, 10),
  };
}

function buildOwnedRadarLocalStorageEstimate(settings: ReturnType<typeof getRadarManifestIngestSettings>) {
  const sites = settings.localSiteIds
    .map((siteId) => {
      const bbox = getOwnedRadarLocalSiteBBox(siteId, settings.localCoverageRadiusMi);
      if (!bbox) return null;
      const tileEstimate = estimateOwnedRadarLocalSiteTilesPerFrame(
        bbox,
        settings.localImageMinZoom,
        settings.localImageMaxZoom,
      );
      return {
        siteId,
        bbox,
        tilesPerFrame: tileEstimate.totalTiles,
        zoomBreakdown: tileEstimate.zoomBreakdown,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => !!entry);

  const framesPerSite = Math.max(1, settings.localImageHistoryFrames + 1);
  const estimatedObjects =
    sites.reduce((sum, site) => sum + (site.tilesPerFrame * framesPerSite), 0) * OWNED_LOCAL_RADAR_PRODUCTS.length;
  const estimatedBytes = estimatedObjects * 45 * 1024;

  return {
    products: [...OWNED_LOCAL_RADAR_PRODUCTS],
    productCount: OWNED_LOCAL_RADAR_PRODUCTS.length,
    siteCount: settings.localSiteIds.length,
    resolvedSiteCount: sites.length,
    siteLimit: settings.localSiteLimit,
    coverageRadiusMi: settings.localCoverageRadiusMi,
    framesPerSite,
    estimatedObjects,
    estimatedStorageMb: Number((estimatedBytes / (1024 * 1024)).toFixed(1)),
    sites,
  };
}

async function resolveEffectiveOwnedLocalSiteIds(
  env: Env,
  settings: ReturnType<typeof getRadarManifestIngestSettings>,
  recentActivity?: Awaited<ReturnType<typeof readRecentRadarSiteActivity>>,
) {
  const activity =
    recentActivity ??
    (env.DB ? await readRecentRadarSiteActivity(env.DB as any, Math.max(settings.localSiteLimit * 2, settings.localSiteLimit)) : []);

  const ordered: string[] = [];
  const pushUnique = (siteId: string | null | undefined) => {
    const normalized = normalizeIemRadarSiteId(siteId ?? "");
    if (!/^[A-Z0-9]{3}$/.test(normalized)) return;
    if (ordered.includes(normalized)) return;
    ordered.push(normalized);
  };

  activity.forEach((entry) => pushUnique(entry.siteId));
  settings.localSiteIds.forEach((siteId) => pushUnique(siteId));

  return ordered.slice(0, settings.localSiteLimit);
}

async function publishOwnedRadarOverviewTilesToR2(
  env: Env,
  args: {
    host: string | null;
    frames: Array<{ time: number; iso: string; path: string }>;
    imageHistoryFrames: number;
    imageMaxZoom: number;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, skipped: true, reason: "missing-r2-binding" };
  }
  if (!isRadarR2ImagePublishEnabled(env)) {
    return { ok: false as const, skipped: true, reason: "image-publish-disabled" };
  }

  const size = "256";
  const color = "2";
  const smooth = "1";
  const snow = "1";
  const selectedFrames = args.frames.slice(Math.max(0, args.frames.length - args.imageHistoryFrames));
  let publishedCount = 0;

  for (const frame of selectedFrames) {
    for (let zoom = 1; zoom <= args.imageMaxZoom; zoom += 1) {
      const maxIndex = (2 ** zoom) - 1;
      const minX = clampInt(lonToTileX(RADAR_OVERVIEW_BBOX.west, zoom), 0, maxIndex);
      const maxX = clampInt(lonToTileX(RADAR_OVERVIEW_BBOX.east, zoom), 0, maxIndex);
      const minY = clampInt(latToTileY(RADAR_OVERVIEW_BBOX.north, zoom), 0, maxIndex);
      const maxY = clampInt(latToTileY(RADAR_OVERVIEW_BBOX.south, zoom), 0, maxIndex);

      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          const objectKey = buildRadarOwnedTileObjectKey({
            framePath: frame.path,
            size,
            z: String(zoom),
            x: String(x),
            y: String(y),
            color,
            smooth,
            snow,
          });
          const upstreamUrl = `https://tilecache.rainviewer.com${frame.path}/${size}/${zoom}/${x}/${y}/${color}/${smooth}_${snow}.png`;
          const response = await fetch(upstreamUrl, {
            headers: { "User-Agent": "omniwx-worker/1.0" },
          } as any);
          if (!response.ok) continue;
          const contentType = response.headers.get("content-type") || "image/png";
          const body = await response.arrayBuffer();
          await env.RADAR_ASSETS.put(objectKey, body, {
            httpMetadata: {
              contentType,
              cacheControl: "public, max-age=120, stale-while-revalidate=600",
            },
            customMetadata: {
              frameTime: String(frame.time),
              frameIso: frame.iso,
              framePath: frame.path,
              host: args.host ?? "",
            },
          });
          publishedCount += 1;
        }
      }
    }
  }

  return { ok: true as const, publishedCount };
}

async function publishOwnedRadarLocalTilesToR2(
  env: Env,
  args: {
    siteIds: string[];
    coverageRadiusMi: number;
    historyFrames: number;
    minZoom: number;
    maxZoom: number;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, skipped: true, reason: "missing-r2-binding" };
  }
  if (!isRadarR2LocalImagePublishEnabled(env)) {
    return { ok: false as const, skipped: true, reason: "local-image-publish-disabled" };
  }
  if (!isRadarR2LocalCronPublishEnabled(env)) {
    return { ok: false as const, skipped: true, reason: "local-owned-publish-on-demand-only" };
  }

  let publishedCount = 0;
  let evictedCount = 0;
  let budgetReached = false;
  const publishedSiteIds = new Set<string>();
  const deferredSiteIds = new Set<string>();
  const prioritizedSiteIds = args.siteIds.slice(0, OWNED_LOCAL_RADAR_MAX_ACTIVE_SITES_PER_RUN);
  args.siteIds.slice(OWNED_LOCAL_RADAR_MAX_ACTIVE_SITES_PER_RUN).forEach((siteId) => deferredSiteIds.add(siteId));

  for (const siteId of prioritizedSiteIds) {
    const bbox = getOwnedRadarLocalSiteBBox(siteId, args.coverageRadiusMi);
    if (!bbox) continue;
    for (const product of OWNED_LOCAL_RADAR_PRODUCTS) {
      const scans = await fetchIemRadarScanList(siteId, product, 90);
      const tsListRaw = scans.tsList.slice(Math.max(0, scans.tsList.length - args.historyFrames)).reverse();
      const tsList = tsListRaw.length ? Array.from(new Set(["0", ...tsListRaw])) : ["0"];
      let keepTs = tsList.includes("0") ? ["0"] : [];
      for (const ts of tsList) {
        const zoomCounts: Array<{ zoom: number; minX: number; maxX: number; minY: number; maxY: number; tileCount: number }> = [];
        let tileCountForTs = 0;
        for (let zoom = args.minZoom; zoom <= args.maxZoom; zoom += 1) {
          const maxIndex = (2 ** zoom) - 1;
          const minX = clampInt(lonToTileX(bbox.west, zoom), 0, maxIndex);
          const maxX = clampInt(lonToTileX(bbox.east, zoom), 0, maxIndex);
          const minY = clampInt(latToTileY(bbox.north, zoom), 0, maxIndex);
          const maxY = clampInt(latToTileY(bbox.south, zoom), 0, maxIndex);
          const tileCount = (maxX - minX + 1) * (maxY - minY + 1);
          zoomCounts.push({ zoom, minX, maxX, minY, maxY, tileCount });
          tileCountForTs += tileCount;
        }

        if (publishedCount > 0 && publishedCount + tileCountForTs > OWNED_LOCAL_RADAR_MAX_TILE_PUBLISHES_PER_RUN) {
          budgetReached = true;
          deferredSiteIds.add(siteId);
          continue;
        }

        for (const zoomCount of zoomCounts) {
          for (let x = zoomCount.minX; x <= zoomCount.maxX; x += 1) {
            for (let y = zoomCount.minY; y <= zoomCount.maxY; y += 1) {
              const objectKey = buildRadarOwnedRidgeTileObjectKey({
                radar: siteId,
                product,
                ts,
                z: String(zoomCount.zoom),
                x: String(x),
                y: String(y),
              });
              const upstreamUrl = buildExternalIemRidgeTileUrl(String(zoomCount.zoom), String(x), String(y), siteId, product, ts);
              const response = await fetch(upstreamUrl, {
                headers: { "User-Agent": "omniwx-worker/1.0" },
              } as any);
              if (!response.ok) continue;
              const contentType = response.headers.get("content-type") || "image/png";
              const body = await response.arrayBuffer();
              await env.RADAR_ASSETS.put(objectKey, body, {
                httpMetadata: {
                  contentType,
                  cacheControl: "public, max-age=120, stale-while-revalidate=600",
                },
                customMetadata: {
                  radar: siteId,
                  product,
                  ts,
                },
              });
              publishedCount += 1;
            }
          }
        }
        keepTs.push(ts);
        publishedSiteIds.add(siteId);
      }

      const evicted = await evictOwnedRadarLocalTilesFromR2(env, {
        siteId,
        product,
        keepTs: Array.from(new Set(keepTs)),
        maxDeletes: Math.max(0, OWNED_LOCAL_RADAR_MAX_EVICTIONS_PER_RUN - evictedCount),
      });
      if (evicted.ok) evictedCount += evicted.deletedCount;
    }
  }

  return {
    ok: true as const,
    publishedCount,
    evictedCount,
    budgetReached,
    maxTilePublishesPerRun: OWNED_LOCAL_RADAR_MAX_TILE_PUBLISHES_PER_RUN,
    publishedSiteIds: Array.from(publishedSiteIds),
    deferredSiteIds: Array.from(deferredSiteIds),
  };
}

async function publishRadarTimelineToR2(
  env: Env,
  args: {
    manifestId: string;
    generatedAt: string;
    source: string;
    includeNowcast: boolean;
    host: string | null;
    frames: Array<{ time: number; iso: string; path: string }>;
    publishKey: string;
  },
) {
  if (!env.RADAR_ASSETS) {
    return { ok: false as const, skipped: true, reason: "missing-r2-binding" };
  }
  if (!isRadarR2PublishEnabled(env)) {
    return { ok: false as const, skipped: true, reason: "publish-disabled" };
  }

  const payload = {
    ok: true,
    manifestId: args.manifestId,
    generatedAt: args.generatedAt,
    source: args.source,
    includeNowcast: args.includeNowcast,
    host: args.host,
    frameCount: args.frames.length,
    frames: args.frames,
  };

  await env.RADAR_ASSETS.put(args.publishKey, JSON.stringify(payload), {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
      cacheControl: "public, max-age=60, stale-while-revalidate=300",
    },
    customMetadata: {
      manifestId: args.manifestId,
      source: args.source,
    },
  });

  return { ok: true as const, key: args.publishKey };
}

async function ingestNationalRadarManifest(env: Env): Promise<RadarManifestIngestResult> {
  if (!env.DB) return { ok: false, skipped: true, reason: "missing-d1-binding" };
  if (!isRadarManifestIngestEnabled(env)) return { ok: false, skipped: true, reason: "ingest-disabled" };
  if (!isRadarD1WriteEnabled(env)) return { ok: false, skipped: true, reason: "d1-write-disabled-free-tier-protection" };

  const settings = getRadarManifestIngestSettings(env);
  const timeline = await fetchExternalRainViewerTimeline(settings.includeNowcast, settings.maxFrames);
  if (!timeline.frames.length) return { ok: false, skipped: true, reason: "no-upstream-frames" };

  const generatedAt = new Date().toISOString();
  const manifestId = `radar-manifest-national-mosaic-precipitation-${crypto.randomUUID()}`;
  await upsertRadarManifest(env.DB as any, {
    id: manifestId,
    scope: "national-mosaic",
    product: "precipitation",
    source: "rainviewer",
    generatedAt,
    validFrom: timeline.frames[0]?.iso ?? null,
    validTo: timeline.frames[timeline.frames.length - 1]?.iso ?? null,
    metadata: {
      host: timeline.host,
      includeNowcast: settings.includeNowcast,
      maxFrames: settings.maxFrames,
      ingestedBy: "worker-scheduled",
    },
    frames: timeline.frames.map((frame, index) => ({
      id: `${manifestId}-frame-${index}`,
      frameTime: frame.time,
      frameIso: frame.iso,
      path: frame.path,
      tileUrl: timeline.host ? `${timeline.host}${frame.path}` : null,
      kind: "past",
      sortOrder: index,
      metadata: {
        host: timeline.host,
        originalPath: frame.path,
      },
    })),
  });
  await pruneRadarManifests(env.DB as any, {
    scope: "national-mosaic",
    product: "precipitation",
    source: "rainviewer",
    keepLatest: settings.retentionCount,
  });
  await publishRadarTimelineToR2(env, {
    manifestId,
    generatedAt,
    source: "rainviewer",
    includeNowcast: settings.includeNowcast,
    host: timeline.host,
    frames: timeline.frames,
    publishKey: settings.publishKey,
  });
  await publishOwnedRadarOverviewTilesToR2(env, {
    host: timeline.host,
    frames: timeline.frames,
    imageHistoryFrames: settings.imageHistoryFrames,
    imageMaxZoom: settings.imageMaxZoom,
  });
  const localPublishSiteIds = await resolveEffectiveOwnedLocalSiteIds(env, settings);
  const localPublishStartedAt = new Date().toISOString();
  try {
    const localPublish = await publishOwnedRadarLocalTilesToR2(env, {
      siteIds: localPublishSiteIds,
      coverageRadiusMi: settings.localCoverageRadiusMi,
      historyFrames: settings.localImageHistoryFrames,
      minZoom: settings.localImageMinZoom,
      maxZoom: settings.localImageMaxZoom,
    });
    if (isRadarD1WriteEnabled(env)) {
      await recordRadarPipelineRun(env.DB as any, OWNED_LOCAL_RADAR_PUBLISH_PIPELINE_KEY, localPublish.ok ? "success" : "skipped", {
        reason: localPublish.ok ? null : localPublish.reason,
        generatedAt,
        siteIds: localPublishSiteIds,
        coverageRadiusMi: settings.localCoverageRadiusMi,
        historyFrames: settings.localImageHistoryFrames,
        minZoom: settings.localImageMinZoom,
        maxZoom: settings.localImageMaxZoom,
        products: [...OWNED_LOCAL_RADAR_PRODUCTS],
        publishedCount: localPublish.ok ? localPublish.publishedCount : 0,
        evictedCount: localPublish.ok ? localPublish.evictedCount : 0,
        budgetReached: localPublish.ok ? localPublish.budgetReached : false,
        maxTilePublishesPerRun: localPublish.ok ? localPublish.maxTilePublishesPerRun : OWNED_LOCAL_RADAR_MAX_TILE_PUBLISHES_PER_RUN,
        publishedSiteIds: localPublish.ok ? localPublish.publishedSiteIds : [],
        deferredSiteIds: localPublish.ok ? localPublish.deferredSiteIds : [],
      }, localPublishStartedAt);
    }
  } catch (error: any) {
    if (isRadarD1WriteEnabled(env)) {
      await recordRadarPipelineRun(env.DB as any, OWNED_LOCAL_RADAR_PUBLISH_PIPELINE_KEY, "error", {
        generatedAt,
        siteIds: localPublishSiteIds,
        coverageRadiusMi: settings.localCoverageRadiusMi,
        historyFrames: settings.localImageHistoryFrames,
        minZoom: settings.localImageMinZoom,
        maxZoom: settings.localImageMaxZoom,
        products: [...OWNED_LOCAL_RADAR_PRODUCTS],
        error: String(error?.message ?? error ?? "owned-local-publish-failed"),
      }, localPublishStartedAt);
    }
    throw error;
  }

  return {
    ok: true,
    manifestId,
    frameCount: timeline.frames.length,
    generatedAt,
    source: "rainviewer",
    includeNowcast: settings.includeNowcast,
  };
}

async function fetchRainViewerTimeline(env: Env, includeNowcast: boolean, maxFrames: number) {
  const backend = getRadarBackendConfig(env);
  if (backend.mode === "self-hosted-preferred") {
    const stored = await readStoredRadarTimeline(env, { maxFrames });
    if (stored?.frames.length) {
      return {
        host: stored.host,
        frames: stored.frames,
      };
    }
  }
  if (backend.timelineUrl) {
    const upstream = new URL(backend.timelineUrl);
    upstream.searchParams.set("includeNowcast", includeNowcast ? "1" : "0");
    upstream.searchParams.set("maxFrames", String(maxFrames));
    const timeline = await fetchJsonWithTimeout(upstream.toString(), 9000, {
      "User-Agent": "omniwx-worker/1.0",
      Accept: "application/json",
    });

    const frames = Array.isArray(timeline?.frames) ? timeline.frames : [];
    const normalized = frames
      .map((frame: any) => ({
        time: Number(frame?.time),
        iso: typeof frame?.iso === "string" ? frame.iso : new Date(Number(frame?.time) * 1000).toISOString(),
        path: typeof frame?.path === "string" ? frame.path : "",
      }))
      .filter((frame: RainViewerFrameDescriptor) => Number.isFinite(frame.time) && frame.path.length > 0)
      .slice(Math.max(0, frames.length - maxFrames));

    if (normalized.length) {
      return {
        host: typeof timeline?.host === "string" ? timeline.host : null,
        frames: normalized satisfies RainViewerFrameDescriptor[],
      };
    }
  }

  return fetchExternalRainViewerTimeline(includeNowcast, maxFrames);
}

function parseRainViewerFramesRequest(url: URL) {
  const includeNowcastParam = url.searchParams.get("includeNowcast");
  const maxFramesParam = url.searchParams.get("maxFrames");
  const includeNowcast =
    includeNowcastParam === "1" ||
    includeNowcastParam === "true" ||
    includeNowcastParam === "yes";
  const requestedMaxFrames = Number(maxFramesParam ?? "12");
  const maxFrames = clampInt(Number.isFinite(requestedMaxFrames) ? requestedMaxFrames : 12, 1, 48);

  return { includeNowcast, maxFrames };
}

function normalizeIemRadarSiteId(siteId: string) {
  const s = (siteId || "").trim().toUpperCase();
  if (s.length === 4 && s.startsWith("K")) return s.slice(1);
  if (s.length === 3) return s;
  return s.slice(-3);
}

function toIemIsoParam(d: Date) {
  const iso = d.toISOString();
  return iso.slice(0, 16) + "Z";
}

function roundDownTo5MinUtc(d: Date) {
  const five = 5 * 60_000;
  return new Date(Math.floor(d.getTime() / five) * five);
}

function isoToIemTs(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${y}${mo}${da}${hh}${mm}`;
}

function parseIemRadarScanList(json: any) {
  const raw: unknown[] =
    (Array.isArray(json?.scans) && json.scans) ||
    (Array.isArray(json?.times) && json.times) ||
    (Array.isArray(json?.data) && json.data) ||
    (Array.isArray(json?.results) && json.results) ||
    [];

  function extractIsoOrTs(v: unknown): string | null {
    if (typeof v === "string") return v;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (v && typeof v === "object") {
      const o = v as any;
      return (
        (typeof o.ts === "string" && o.ts) ||
        (typeof o.time === "string" && o.time) ||
        (typeof o.stamp === "string" && o.stamp) ||
        (typeof o.valid === "string" && o.valid) ||
        null
      );
    }
    return null;
  }

  return raw
    .map(extractIsoOrTs)
    .map((s) => {
      if (!s) return null;
      const str = String(s).trim();
      if (/^\d{12}$/.test(str)) return str;
      const ts = isoToIemTs(str);
      return ts && /^\d{12}$/.test(ts) ? ts : null;
    })
    .filter((s): s is string => !!s && /^\d{12}$/.test(s))
    .sort();
}

async function fetchIemRadarScanList(radarId3: string, product: string, lookbackMinutes: number): Promise<IemRadarScanListResponse> {
  const endD = roundDownTo5MinUtc(new Date());
  const endParam = toIemIsoParam(endD);

  const fetchOnce = async (start: string, end: string) => {
    const upstream = new URL("https://mesonet.agron.iastate.edu/json/radar.py");
    upstream.searchParams.set("operation", "list");
    upstream.searchParams.set("radar", radarId3);
    upstream.searchParams.set("product", product);
    upstream.searchParams.set("start", start);
    upstream.searchParams.set("end", end);

    const json = await fetchJsonWithTimeout(upstream.toString(), 4500, { "User-Agent": "omniwx-worker/1.0" });
    return parseIemRadarScanList(json);
  };

  const startParam = toIemIsoParam(roundDownTo5MinUtc(new Date(Date.now() - lookbackMinutes * 60_000)));
  let tsList = await fetchOnce(startParam, endParam);

  if (!tsList.length && lookbackMinutes > 45) {
    const retryStartParam = toIemIsoParam(roundDownTo5MinUtc(new Date(Date.now() - 45 * 60_000)));
    tsList = await fetchOnce(retryStartParam, endParam);
  }

  return {
    ok: true,
    radarId3,
    product,
    lookbackMinutes,
    tsList,
  };
}

function parseIemRadarScansRequest(url: URL) {
  const radarId3 = normalizeIemRadarSiteId(url.searchParams.get("radar") ?? "");
  const product = (url.searchParams.get("product") ?? "N0Q").trim().toUpperCase();
  const requestedLookbackMinutes = Number(url.searchParams.get("lookbackMinutes") ?? "90");
  const lookbackMinutes = clampInt(Number.isFinite(requestedLookbackMinutes) ? requestedLookbackMinutes : 90, 15, 240);
  if (!/^[A-Z0-9]{3}$/.test(radarId3)) return { ok: false as const, error: "radar required (3-letter id)" };
  if (!/^[A-Z0-9]{3}$/.test(product)) return { ok: false as const, error: "product required" };
  return { ok: true as const, radarId3, product, lookbackMinutes };
}

function buildGoesWmsRequest(url: URL) {
  const east = url.pathname === "/v1/satellite/goes/east/wms";
  const west = url.pathname === "/v1/satellite/goes/west/wms";
  if (!east && !west) return { ok: false as const, error: "unknown GOES WMS route" };

  const upstream = new URL(
    east
      ? "https://mesonet.agron.iastate.edu/cgi-bin/wms/goes_east.cgi"
      : "https://mesonet.agron.iastate.edu/cgi-bin/wms/goes_west.cgi",
  );

  for (const [key, value] of url.searchParams.entries()) {
    upstream.searchParams.set(key, value);
  }

  const cacheUrl = new URL(`https://cache.omniwx.internal${url.pathname}`);
  for (const [key, value] of url.searchParams.entries()) {
    cacheUrl.searchParams.set(key, value);
  }

  return {
    ok: true as const,
    upstreamUrl: upstream.toString(),
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function resolveNesdisService(pathname: string) {
  if (pathname.includes("/geocolor/")) {
    return {
      exportImageUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/MERGEDGC_Last_24hr/ImageServer/exportImage",
      queryUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/MERGEDGC_Last_24hr/ImageServer/query",
    };
  }
  if (pathname.includes("/abi13/")) {
    return {
      exportImageUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABI13_Last_24hr/ImageServer/exportImage",
      queryUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABI13_Last_24hr/ImageServer/query",
    };
  }
  return null;
}

function goesRendererUrl(env: Env) {
  const raw = String(env.GOES_RENDERER_URL ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function goesIdentityUrl(env: Env) {
  const raw = String(env.CLOUDFLARE_ACCESS_GOES_IDENTITY_URL ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

async function getGoesRendererIdToken(env: Env, rendererUrl: URL) {
  if (goesRendererIdToken && goesRendererIdToken.expiresAt > Date.now()) return goesRendererIdToken.token;

  const identityUrl = goesIdentityUrl(env);
  const clientId = String(env.CLOUDFLARE_ACCESS_GOES_SERVICE_TOKEN_ID ?? "").trim();
  const clientSecret = String(env.CLOUDFLARE_ACCESS_GOES_SERVICE_TOKEN_SECRET ?? "").trim();
  if (!identityUrl || !clientId || !clientSecret) throw new Error("GOES renderer federation is not configured");

  const identityHeaders = new Headers({ "User-Agent": "omniwx-worker/1.0" });
  identityHeaders.set("CF-Access-Client-Id", clientId);
  identityHeaders.set("CF-Access-Client-Secret", clientSecret);
  const identityResponse = await fetch(new Request(identityUrl.toString(), { headers: identityHeaders }));
  if (!identityResponse.ok) {
    // Access can return an HTML edge page; retain only its short human-readable title for diagnostics.
    const body = await identityResponse.text();
    const title = body.match(/<title>\s*([^<]+?)\s*<\/title>/i)?.[1]?.trim();
    throw new Error(`Cloudflare Access identity request failed (${identityResponse.status})${title ? `: ${title}` : ""}`);
  }
  const identityPayload = await identityResponse.json() as { assertion?: unknown };
  const assertion = typeof identityPayload.assertion === "string" ? identityPayload.assertion : "";
  if (!assertion) throw new Error("Cloudflare Access identity response contained no assertion");

  const stsBody = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
    audience: "//iam.googleapis.com/projects/1026045478053/locations/global/workloadIdentityPools/omniwx-cloudflare/providers/cloudflare-access",
    scope: "https://www.googleapis.com/auth/cloud-platform",
    requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    subject_token: assertion,
  });
  const stsResponse = await fetch("https://sts.googleapis.com/v1/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: stsBody.toString(),
  });
  const stsPayload = await stsResponse.json() as { access_token?: unknown };
  const accessToken = typeof stsPayload.access_token === "string" ? stsPayload.access_token : "";
  if (!stsResponse.ok || !accessToken) throw new Error(`Google token exchange failed (${stsResponse.status})`);

  const serviceAccount = "omniwx-goes-worker@omniwx-radar-runner.iam.gserviceaccount.com";
  const mintResponse = await fetch(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:generateIdToken`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ audience: rendererUrl.origin, includeEmail: true }),
    },
  );
  const mintPayload = await mintResponse.json() as { token?: unknown };
  const idToken = typeof mintPayload.token === "string" ? mintPayload.token : "";
  if (!mintResponse.ok || !idToken) throw new Error(`Cloud Run identity token request failed (${mintResponse.status})`);

  // Short cache avoids a token exchange per image while keeping revocation latency bounded.
  goesRendererIdToken = { token: idToken, expiresAt: Date.now() + 5 * 60_000 };
  return idToken;
}

async function fetchGoesRenderer(url: string, env: Env) {
  const renderer = goesRendererUrl(env);
  if (!renderer) throw new Error("GOES renderer URL is not configured");
  try {
    const idToken = await getGoesRendererIdToken(env, renderer);
    return fetch(url, { headers: { authorization: `Bearer ${idToken}`, "User-Agent": "omniwx-worker/1.0" } });
  } catch (error) {
    console.error("GOES renderer federation failed", error instanceof Error ? error.message : String(error));
    throw error;
  }
}

function buildGoesRendererExportRequest(url: URL, env: Env) {
  const renderer = goesRendererUrl(env);
  const frame = String(url.searchParams.get("ciraFrame") ?? "").trim();
  if (!renderer || !/^20\d{9}$/.test(frame)) return null;

  const upstream = new URL("render", `${renderer.toString().replace(/\/$/, "")}/`);
  upstream.searchParams.set("frame", frame);
  const bbox = String(url.searchParams.get("bbox") ?? "");
  upstream.searchParams.set("bbox", bbox);
  const [rawWidth, rawHeight] = String(url.searchParams.get("size") ?? "960,960").split(",", 2);
  const width = clampInt(Number(rawWidth), 128, 2048);
  const height = clampInt(Number(rawHeight || rawWidth), 128, 2048);
  upstream.searchParams.set("width", String(width));
  upstream.searchParams.set("height", String(height));

  const cacheUrl = new URL(`https://cache.omniwx.internal${url.pathname}`);
  // GeoColor v2 switched from NOAA's 1808px preview to the 5424px product.
  // Keep old low-resolution images from being reused under an identical tile key.
  cacheUrl.searchParams.set("renderVersion", GOES_GEOCOLOR_RENDER_VERSION);
  cacheUrl.searchParams.set("ciraFrame", frame);
  // A map gesture often changes bounds by only a few floating-point digits.
  // Quantizing the cache key, not the requested render, lets nearby users
  // share a result without moving imagery on the map itself.
  const parsedBbox = parseBbox3857(bbox);
  const cacheBbox = parsedBbox ? roundBboxKey(parsedBbox, 250) : null;
  cacheUrl.searchParams.set(
    "bbox",
    cacheBbox ? `${cacheBbox.minx},${cacheBbox.miny},${cacheBbox.maxx},${cacheBbox.maxy}` : bbox,
  );
  cacheUrl.searchParams.set("width", String(width));
  cacheUrl.searchParams.set("height", String(height));
  return { upstreamUrl: upstream.toString(), cacheKey: new Request(cacheUrl.toString(), { method: "GET" }) };
}

function geoColorRateLimitedResponse() {
  return new Response(JSON.stringify({ ok: false, error: "GeoColor is busy. Please retry shortly." }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "retry-after": String(GEOCOLOR_RENDER_RETRY_AFTER_SECONDS),
    },
  });
}

function buildNesdisExportImageRequest(url: URL) {
  const service = resolveNesdisService(url.pathname);
  if (!service) return { ok: false as const, error: "unknown NESDIS export route" };

  const upstream = new URL(service.exportImageUrl);
  for (const [key, value] of url.searchParams.entries()) {
    upstream.searchParams.set(key, value);
  }

  const cacheUrl = new URL(`https://cache.omniwx.internal${url.pathname}`);
  for (const [key, value] of url.searchParams.entries()) {
    cacheUrl.searchParams.set(key, value);
  }

  return {
    ok: true as const,
    upstreamUrl: upstream.toString(),
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function buildTropicalOutlookRequest(url: URL) {
  const upstream = new URL(
    "https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer/3/query",
  );
  upstream.searchParams.set("f", "geojson");
  upstream.searchParams.set("where", "1=1");
  upstream.searchParams.set("outFields", "*");
  upstream.searchParams.set("returnGeometry", "true");
  upstream.searchParams.set("outSR", "4326");
  upstream.searchParams.set("resultRecordCount", "200");

  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/tropical-outlook");
  return {
    upstreamUrl: upstream.toString(),
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function buildTropicalCyclonesCacheKey() {
  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/tropical-cyclones");
  return new Request(cacheUrl.toString(), { method: "GET" });
}

async function fetchTropicalCycloneLayer(layerId: number) {
  const upstream = new URL(
    `https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Active_Hurricanes_v1/FeatureServer/${layerId}/query`,
  );
  upstream.searchParams.set("f", "geojson");
  upstream.searchParams.set("where", "1=1");
  upstream.searchParams.set("outFields", "*");
  upstream.searchParams.set("returnGeometry", "true");
  upstream.searchParams.set("outSR", "4326");
  upstream.searchParams.set("resultRecordCount", "2000");

  const json = await fetchJsonWithTimeout(upstream.toString(), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/geo+json, application/json",
  });
  return {
    type: "FeatureCollection",
    features: Array.isArray(json?.features) ? json.features : [],
  };
}

async function fetchTropicalCyclonesPayload() {
  const [cones, forecastTrack, observedTrack, forecastPoints, observedPoints, watches, wind34, wind50, wind64] =
    await Promise.all([
      fetchTropicalCycloneLayer(4),
      fetchTropicalCycloneLayer(2),
      fetchTropicalCycloneLayer(3),
      fetchTropicalCycloneLayer(0),
      fetchTropicalCycloneLayer(1),
      fetchTropicalCycloneLayer(5),
      fetchTropicalCycloneLayer(7),
      fetchTropicalCycloneLayer(8),
      fetchTropicalCycloneLayer(9),
    ]);

  return {
    ok: true,
    cones,
    forecastTrack,
    observedTrack,
    forecastPoints,
    observedPoints,
    watches,
    wind34,
    wind50,
    wind64,
  };
}

function parseWildfireMapsRequest(url: URL) {
  const west = Number(url.searchParams.get("west"));
  const south = Number(url.searchParams.get("south"));
  const east = Number(url.searchParams.get("east"));
  const north = Number(url.searchParams.get("north"));
  if (![west, south, east, north].every(Number.isFinite)) {
    return { ok: false as const, error: "west, south, east, and north are required numbers" };
  }
  return { ok: true as const, west, south, east, north };
}

function buildWildfireMapsCacheKey(parsed: { west: number; south: number; east: number; north: number }) {
  const cacheUrl = new URL("https://cache.omniwx.internal/v3/maps/wildfire");
  cacheUrl.searchParams.set("west", String(roundCoordKey(parsed.west, 0.1)));
  cacheUrl.searchParams.set("south", String(roundCoordKey(parsed.south, 0.1)));
  cacheUrl.searchParams.set("east", String(roundCoordKey(parsed.east, 0.1)));
  cacheUrl.searchParams.set("north", String(roundCoordKey(parsed.north, 0.1)));
  return new Request(cacheUrl.toString(), { method: "GET" });
}

async function fetchArcGisFeatureQuery(url: string, params: Record<string, string>) {
  const upstream = new URL(url);
  for (const [key, value] of Object.entries(params)) {
    upstream.searchParams.set(key, value);
  }
  const json = await fetchJsonWithTimeout(upstream.toString(), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/json",
  });
  if (json?.error) {
    console.warn("arcgis.feature_query.error", {
      url,
      code: json.error.code,
      message: json.error.message,
    });
  }
  return Array.isArray(json?.features) ? json.features : [];
}

const WFIGS_WILDFIRE_OUT_FIELDS = [
  "OBJECTID",
  "GlobalID",
  "poly_IncidentName",
  "poly_GISAcres",
  "poly_DateCurrent",
  "poly_Source",
  "attr_IncidentName",
  "attr_IncidentSize",
  "attr_PercentContained",
  "attr_ModifiedOnDateTime_dt",
  "attr_InitialLatitude",
  "attr_InitialLongitude",
  "attr_POOCounty",
  "attr_POOState",
  "attr_POOCity",
  "attr_Source",
  "attr_UniqueFireIdentifier",
  "attr_IrwinID",
].join(",");

const USA_WILDFIRE_PERIMETER_OUT_FIELDS = [
  "OBJECTID",
  "GlobalID",
  "IncidentName",
  "GISAcres",
  "DateCurrent",
  "PolygonDateTime",
  "IRWINID",
  "CurrentDateAge",
  "IncidentTypeCategory",
  "ComplexName",
  "LocalIncidentID",
].join(",");

const USA_WILDFIRE_INCIDENT_OUT_FIELDS = [
  "OBJECTID",
  "GlobalID",
  "IncidentName",
  "DailyAcres",
  "CalculatedAcres",
  "PercentContained",
  "ModifiedOnDateTime",
  "FireDiscoveryDateTime",
  "POOCounty",
  "POOState",
  "IrwinID",
  "UniqueFireIdentifier",
  "IncidentTypeCategory",
  "IncidentTypeKind",
  "FireCause",
  "FireCauseGeneral",
].join(",");

function wildfireGeometryOffset(parsed: { west: number; south: number; east: number; north: number }) {
  const span = Math.max(Math.abs(parsed.east - parsed.west), Math.abs(parsed.north - parsed.south));
  if (span <= 2) return "0.0005";
  if (span <= 5) return "0.001";
  if (span <= 10) return "0.0025";
  return "0.005";
}

async function fetchWildfireMapsPayload(parsed: { west: number; south: number; east: number; north: number }) {
  const shared = {
    where: "1=1",
    geometry: `${parsed.west},${parsed.south},${parsed.east},${parsed.north}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outSR: "4326",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: wildfireGeometryOffset(parsed),
    f: "json",
  } satisfies Record<string, string>;

  const [smoke, wfigsPerimeters, usaPerimeters, incidents] = await Promise.all([
    fetchArcGisFeatureQuery(
      "https://services2.arcgis.com/C8EMgrsFcRFL6LrL/ArcGIS/rest/services/NOAA_Satellite_Smoke_Detection_%28v1%29/FeatureServer/0/query",
      {
        ...shared,
        outFields: "FID,Density,Satellite,Start,End_",
      },
    ),
    fetchArcGisFeatureQuery(
      "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query",
      {
        ...shared,
        outFields: WFIGS_WILDFIRE_OUT_FIELDS,
      },
    ),
    fetchArcGisFeatureQuery(
      "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/USA_Wildfires_v1/FeatureServer/1/query",
      {
        ...shared,
        outFields: USA_WILDFIRE_PERIMETER_OUT_FIELDS,
      },
    ),
    fetchArcGisFeatureQuery(
      "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/USA_Wildfires_v1/FeatureServer/0/query",
      {
        ...shared,
        outFields: USA_WILDFIRE_INCIDENT_OUT_FIELDS,
      },
    ),
  ]);

  return {
    ok: true,
    smoke,
    wfigsPerimeters,
    usaPerimeters,
    incidents,
  };
}

function parseWildfireIncidentRequest(url: URL) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { ok: false as const, error: "lat and lon are required numbers" };
  }
  return { ok: true as const, lat, lon };
}

function buildWildfireIncidentCacheKey(lat: number, lon: number) {
  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/wildfire/incident");
  cacheUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
  cacheUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
  return new Request(cacheUrl.toString(), { method: "GET" });
}

async function fetchWildfireIncidentPayload(lat: number, lon: number) {
  const outFields = [
    "poly_IncidentName",
    "poly_GISAcres",
    "poly_Source",
    "poly_DateCurrent",
    "attr_ModifiedOnDateTime_dt",
    "attr_PercentContained",
    "attr_IncidentSize",
    "attr_POOCounty",
    "attr_POOState",
    "attr_POOCity",
    "attr_InitialLatitude",
    "attr_InitialLongitude",
    "attr_Source",
  ].join(",");

  const buildQueryUrl = (geometry: string, geometryType: "esriGeometryPoint" | "esriGeometryEnvelope") => {
    const upstream = new URL(
      "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query",
    );
    upstream.searchParams.set("f", "pjson");
    upstream.searchParams.set("where", "1=1");
    upstream.searchParams.set("geometry", geometry);
    upstream.searchParams.set("geometryType", geometryType);
    upstream.searchParams.set("inSR", "4326");
    upstream.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    upstream.searchParams.set("returnGeometry", "false");
    upstream.searchParams.set("outFields", outFields);
    return upstream.toString();
  };

  const toIncident = (attrs: any) => {
    const incidentName =
      typeof attrs?.poly_IncidentName === "string" && attrs.poly_IncidentName.trim()
        ? attrs.poly_IncidentName.trim()
        : null;
    if (!incidentName) return null;

    return {
      incidentName,
      percentContained: safeNum(attrs?.attr_PercentContained),
      acres: safeNum(attrs?.poly_GISAcres) ?? safeNum(attrs?.attr_IncidentSize),
      updatedAt:
        typeof attrs?.attr_ModifiedOnDateTime_dt === "string"
          ? attrs.attr_ModifiedOnDateTime_dt
          : typeof attrs?.poly_DateCurrent === "string"
            ? attrs.poly_DateCurrent
            : null,
      source: typeof attrs?.attr_Source === "string" ? attrs.attr_Source : "NIFC / WFIGS",
      county: typeof attrs?.attr_POOCounty === "string" ? attrs.attr_POOCounty : null,
      state: typeof attrs?.attr_POOState === "string" ? attrs.attr_POOState : null,
      city: typeof attrs?.attr_POOCity === "string" ? attrs.attr_POOCity : null,
      geometrySource: typeof attrs?.poly_Source === "string" ? attrs.poly_Source : null,
      latitude: safeNum(attrs?.attr_InitialLatitude),
      longitude: safeNum(attrs?.attr_InitialLongitude),
    };
  };

  const pointJson = await fetchJsonWithTimeout(buildQueryUrl(`${lon},${lat}`, "esriGeometryPoint"), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/json",
  });
  const pointFeatures = Array.isArray(pointJson?.features) ? pointJson.features : [];
  if (pointFeatures.length) {
    return { ok: true, incident: toIncident(pointFeatures[0]?.attributes ?? null) };
  }

  const radiusDeg = 0.35;
  const env = `${lon - radiusDeg},${lat - radiusDeg},${lon + radiusDeg},${lat + radiusDeg}`;
  const envJson = await fetchJsonWithTimeout(buildQueryUrl(env, "esriGeometryEnvelope"), OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/json",
  });
  const envFeatures = Array.isArray(envJson?.features) ? envJson.features : [];
  if (!envFeatures.length) return { ok: true, incident: null };

  const nearest = envFeatures
    .map((feature: any) => {
      const attrs = feature?.attributes ?? {};
      const featureLat = safeNum(attrs?.attr_InitialLatitude);
      const featureLon = safeNum(attrs?.attr_InitialLongitude);
      const distanceMi =
        featureLat != null && featureLon != null ? haversineKm(lat, lon, featureLat, featureLon) * 0.621371 : Number.POSITIVE_INFINITY;
      return { attrs, distanceMi };
    })
    .sort((a: any, b: any) => {
      if (a.distanceMi !== b.distanceMi) return a.distanceMi - b.distanceMi;
      return (safeNum(b.attrs?.poly_GISAcres) ?? 0) - (safeNum(a.attrs?.poly_GISAcres) ?? 0);
    })[0];

  return {
    ok: true,
    incident: toIncident(nearest?.attrs ?? null),
  };
}

function buildActiveAlertsCacheKey() {
  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/alerts/active");
  return new Request(cacheUrl.toString(), { method: "GET" });
}

function parseAlertsWwaRequest(url: URL) {
  const north = Number(url.searchParams.get("north"));
  const south = Number(url.searchParams.get("south"));
  const east = Number(url.searchParams.get("east"));
  const west = Number(url.searchParams.get("west"));
  const requestedLimit = Number(url.searchParams.get("limit") ?? "120");
  const limit = clampInt(Number.isFinite(requestedLimit) ? requestedLimit : 120, 20, 300);
  if (![north, south, east, west].every(Number.isFinite)) {
    return { ok: false as const, error: "north, south, east, and west are required numbers" };
  }
  return { ok: true as const, north, south, east, west, limit };
}

function buildAlertsWwaCacheKey(parsed: { north: number; south: number; east: number; west: number; limit: number }) {
  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/alerts/wwa");
  cacheUrl.searchParams.set("north", String(roundCoordKey(parsed.north, 0.15)));
  cacheUrl.searchParams.set("south", String(roundCoordKey(parsed.south, 0.15)));
  cacheUrl.searchParams.set("east", String(roundCoordKey(parsed.east, 0.15)));
  cacheUrl.searchParams.set("west", String(roundCoordKey(parsed.west, 0.15)));
  cacheUrl.searchParams.set("limit", String(parsed.limit));
  return new Request(cacheUrl.toString(), { method: "GET" });
}

function buildAlertsDetailCacheKey(alertId: string) {
  const cacheUrl = new URL("https://cache.omniwx.internal/v1/maps/alerts/detail");
  cacheUrl.searchParams.set("id", alertId);
  return new Request(cacheUrl.toString(), { method: "GET" });
}

async function fetchOfficialActiveAlertsGeoJson() {
  const features: any[] = [];
  let url: string | null = "https://api.weather.gov/alerts/active?status=actual&message_type=alert%2Cupdate";
  let page = 0;

  while (url && page < 4) {
    const json = await fetchJsonWithTimeout(url, OPEN_METEO_TIMEOUT_MS, {
      "User-Agent": WEATHER_FALLBACK_USER_AGENT,
      Accept: "application/geo+json",
    });
    if (Array.isArray(json?.features)) features.push(...json.features);
    url = typeof json?.pagination?.next === "string" ? json.pagination.next : null;
    page += 1;
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

async function fetchWwaPolygonsGeoJson(parsed: { north: number; south: number; east: number; west: number; limit: number }) {
  const features: any[] = [];
  const seen = new Set<string>();

  for (const layerId of [0, 1]) {
    const upstream = new URL(
      `https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/FeatureServer/${layerId}/query`,
    );
    upstream.searchParams.set("f", "geojson");
    upstream.searchParams.set("where", "1=1");
    upstream.searchParams.set("outFields", "*");
    upstream.searchParams.set("returnGeometry", "true");
    upstream.searchParams.set("geometry", `${parsed.west},${parsed.south},${parsed.east},${parsed.north}`);
    upstream.searchParams.set("geometryType", "esriGeometryEnvelope");
    upstream.searchParams.set("inSR", "4326");
    upstream.searchParams.set("outSR", "4326");
    upstream.searchParams.set("spatialRel", "esriSpatialRelIntersects");
    upstream.searchParams.set("resultRecordCount", String(parsed.limit));

    const json = await fetchJsonWithTimeout(upstream.toString(), OPEN_METEO_TIMEOUT_MS, {
      "User-Agent": WEATHER_FALLBACK_USER_AGENT,
      Accept: "application/geo+json, application/json",
    });
    const layerFeatures = Array.isArray(json?.features) ? json.features : [];
    for (const feature of layerFeatures) {
      const props = typeof feature?.properties === "object" && feature.properties ? feature.properties : {};
      const id = String(props.cap_id ?? props.objectid ?? props.OBJECTID ?? `${layerId}-${features.length}`);
      if (seen.has(id)) continue;
      seen.add(id);
      features.push({
        ...feature,
        properties: {
          ...props,
          _omniLayerId: layerId,
        },
      });
      if (features.length >= parsed.limit) break;
    }
    if (features.length >= parsed.limit) break;
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

async function fetchAlertDetailPayload(alertId: string) {
  const sourceUrl = `https://api.weather.gov/alerts/${encodeURIComponent(alertId)}`;
  const json = await fetchJsonWithTimeout(sourceUrl, OPEN_METEO_TIMEOUT_MS, {
    "User-Agent": WEATHER_FALLBACK_USER_AGENT,
    Accept: "application/geo+json, application/ld+json, application/json",
  });
  return json;
}

function parseNesdisFramesRequest(url: URL) {
  const requestedMinutesBack = Number(url.searchParams.get("minutesBack") ?? "120");
  const minutesBack = clampInt(Number.isFinite(requestedMinutesBack) ? requestedMinutesBack : 120, 30, 360);
  const service = resolveNesdisService(url.pathname);
  if (!service) return { ok: false as const, error: "unknown NESDIS frame route" };
  return { ok: true as const, minutesBack, service };
}

async function fetchNesdisFrames(queryUrl: string, minutesBack: number) {
  const query = new URL(queryUrl);
  query.searchParams.set("f", "json");
  query.searchParams.set("where", "end_time is not null");
  query.searchParams.set("outFields", "objectid,name,start_time,end_time");
  query.searchParams.set("returnGeometry", "false");
  query.searchParams.set("orderByFields", "end_time desc");
  query.searchParams.set("resultRecordCount", "240");

  const json = await fetchJsonWithTimeout(query.toString(), 14_000, { "User-Agent": "omniwx-worker/1.0" });
  const features = Array.isArray(json?.features) ? json.features : [];
  const cutoff = Date.now() - Math.max(30, minutesBack + 30) * 60_000;
  const seen = new Set<string>();

  const candidates = features
    .map((feature: any) => {
      const attrs = feature?.attributes ?? {};
      const objectId = Number(attrs.objectid ?? attrs.OBJECTID ?? attrs.ObjectID);
      const start = Number(attrs.start_time ?? attrs.Start_Time);
      const end = Number(attrs.end_time ?? attrs.End_Time);
      const name = String(attrs.name ?? attrs.Name ?? "");
      if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

      const midpoint = start + Math.max(0, Math.min(end - start, 4 * 60_000));
      const key = name || String(end);
      if (seen.has(key)) return null;
      seen.add(key);
      return {
        end,
        frame: {
          index: 0,
          iso: new Date(midpoint).toISOString(),
          sourceName: name || undefined,
          rasterId: Number.isFinite(objectId) ? objectId : undefined,
        } satisfies NesdisFrameDescriptor,
      };
    })
    .filter(Boolean) as Array<{ end: number; frame: NesdisFrameDescriptor }>;

  const sorted = candidates.sort((a, b) => new Date(a.frame.iso).getTime() - new Date(b.frame.iso).getTime());
  const latest = sorted.at(-1) ?? null;
  const frames = sorted
    .filter((candidate) => candidate.end >= cutoff)
    .map((candidate, index) => ({ ...candidate.frame, index }));
  const sourceAgeMinutes = latest ? Math.max(0, Math.round((Date.now() - latest.end) / 60_000)) : null;
  const fallbackFrame = latest && sourceAgeMinutes != null && sourceAgeMinutes <= 72 * 60 ? { ...latest.frame, index: 0 } : null;

  return { frames, fallbackFrame, sourceAgeMinutes };
}

function iemWmsEndpointForProduct(base: string, product: "N0Q" | "N0B" | "N0Z") {
  if (product === "N0B") return `${base}/n0b.cgi`;
  if (product === "N0Z") return `${base}/n0z.cgi`;
  return `${base}/n0q.cgi`;
}

function isRainViewerPath(value: string | null): value is string {
  return !!value && /^\/v2\/radar\/[A-Za-z0-9_-]+$/.test(value);
}

async function resolveRainViewerFramePath(env: Env, ts: string, requestedPath: string | null) {
  let framePath = isRainViewerPath(requestedPath) ? requestedPath : null;
  if (framePath) return framePath;

  try {
    const timeline = await fetchRainViewerTimeline(env, true, 48);
    const match = timeline.frames.find(
      (frame: RainViewerFrameDescriptor) => String(frame.time) === ts && isRainViewerPath(frame.path ?? null),
    );
    return match?.path ?? null;
  } catch {
    return null;
  }
}

async function resolveExternalRainViewerFramePath(ts: string, requestedPath: string | null) {
  let framePath = isRainViewerPath(requestedPath) ? requestedPath : null;
  if (framePath) return framePath;

  try {
    const timeline = await fetchExternalRainViewerTimeline(true, 48);
    const match = timeline.frames.find((frame) => String(frame.time) === ts && isRainViewerPath(frame.path ?? null));
    return match?.path ?? null;
  } catch {
    return null;
  }
}

function buildExternalIemRidgeTileUrl(z: string, x: string, y: string, radarRaw: string, product: string, ts: string) {
  const service = `ridge::${radarRaw}-${product}-${ts}`;
  return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${service}/${z}/${x}/${y}.png`;
}

function buildExternalIemMosaicTileUrl(z: string, x: string, y: string, product: string, stamp: string) {
  const layer = `nexrad-${product.toLowerCase()}-${stamp}`;
  return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${layer}/${z}/${x}/${y}.png`;
}

async function buildSelfHostedRadarMosaicTileRequest(url: URL) {
  const parts = url.pathname.replace("/v1/radar/backend/tiles/mosaic/", "").split("/");
  if (parts.length < 3) return { ok: false as const, error: "bad tile path" };

  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  const ts = (url.searchParams.get("ts") || "").trim();
  const requestedPath = url.searchParams.get("path");

  if (ts) {
    const size = url.searchParams.get("size") === "512" ? "512" : "256";
    const color = url.searchParams.get("color") ?? "2";
    const smooth = url.searchParams.get("smooth") ?? "1";
    const snow = url.searchParams.get("snow") ?? "1";
    const framePath = await resolveExternalRainViewerFramePath(ts, requestedPath);
    const upstreamUrl = framePath
      ? `https://tilecache.rainviewer.com${framePath}/${size}/${z}/${x}/${y}/${color}/${smooth}_${snow}.png`
      : `https://tilecache.rainviewer.com/v2/radar/${ts}/${size}/${z}/${x}/${y}/${color}/${smooth}_${snow}.png`;

    return { ok: true as const, upstreamUrl, contentType: "image/png" };
  }

  const product = (url.searchParams.get("product") || "N0Q").trim().toUpperCase();
  const stamp = (url.searchParams.get("stamp") || "900913").trim();
  if (!/^[A-Z0-9]{3}$/.test(product)) {
    return { ok: false as const, error: "product must be like N0Q, N0B, N0S..." };
  }
  if (!(stamp === "900913" || /^900913-m\d{2}m$/.test(stamp))) {
    return { ok: false as const, error: "stamp must be 900913 or 900913-mNNm" };
  }

  return {
    ok: true as const,
    upstreamUrl: buildExternalIemMosaicTileUrl(z, x, y, product, stamp),
    contentType: "image/png",
  };
}

function buildSelfHostedRadarRidgeTileRequest(url: URL) {
  const parts = url.pathname.replace("/v1/radar/backend/tiles/ridge/", "").split("/");
  if (parts.length < 3) return { ok: false as const, error: "bad tile path" };

  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  const radarRaw = (url.searchParams.get("radar") || "").trim().toUpperCase();
  const product = (url.searchParams.get("product") || "N0Q").trim().toUpperCase();
  const ts = (url.searchParams.get("ts") || "0").trim();

  if (!/^[A-Z0-9]{3}$/.test(radarRaw)) {
    return { ok: false as const, error: "radar must be 3-char site id (e.g. TLX)" };
  }
  if (!/^[A-Z0-9]{3}$/.test(product)) {
    return { ok: false as const, error: "product must be like N0Q, N0B, N0S..." };
  }
  if (!(ts === "0" || /^\d{12}$/.test(ts))) {
    return { ok: false as const, error: "ts must be 0 or YYYYMMDDHHMM" };
  }

  return {
    ok: true as const,
    upstreamUrl: buildExternalIemRidgeTileUrl(z, x, y, radarRaw, product, ts),
    contentType: "image/png",
  };
}

function buildSelfHostedRadarWmsRequest(env: Env, url: URL) {
  const externalEnv = {
    ...env,
    RADAR_BACKEND_BASE_URL: undefined,
    RADAR_BACKEND_MANIFEST_URL: undefined,
    RADAR_BACKEND_TIMELINE_URL: undefined,
    RADAR_BACKEND_MOSAIC_TILES_URL: undefined,
    RADAR_BACKEND_RIDGE_TILES_URL: undefined,
    RADAR_BACKEND_WMS_URL: undefined,
  } as Env;
  return buildRadarWmsRequest({ env: externalEnv, url, version: "v2" });
}

async function buildRainViewerTileRequest(env: Env, url: URL) {
  const parts = url.pathname.replace("/v1/radar/rainviewer/tiles/", "").split("/");
  if (parts.length < 3) return { ok: false as const, error: "bad tile path" };

  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  const ts = url.searchParams.get("ts");

  if (!ts || !/^\d+$/.test(ts)) {
    return { ok: false as const, error: "ts required (unix seconds)" };
  }

  const size = url.searchParams.get("size") === "512" ? "512" : "256";
  const color = url.searchParams.get("color") ?? "2";
  const smooth = url.searchParams.get("smooth") ?? "1";
  const snow = url.searchParams.get("snow") ?? "1";
  const requestedPath = url.searchParams.get("path");
  const backend = getRadarBackendConfig(env);
  const framePath = await resolveRainViewerFramePath(env, ts, requestedPath);
  const upstreamUrl = backend.mosaicTilesUrl
    ? `${backend.mosaicTilesUrl}/${z}/${x}/${y}.png?ts=${encodeURIComponent(ts)}&size=${encodeURIComponent(size)}&color=${encodeURIComponent(color)}&smooth=${encodeURIComponent(smooth)}&snow=${encodeURIComponent(snow)}${framePath ? `&path=${encodeURIComponent(framePath)}` : ""}`
    : framePath
      ? `https://tilecache.rainviewer.com${framePath}/${size}/${z}/${x}/${y}/${color}/${smooth}_${snow}.png`
      : `https://tilecache.rainviewer.com/v2/radar/${ts}/${size}/${z}/${x}/${y}/${color}/${smooth}_${snow}.png`;
  const frameKey = framePath ? framePath.replace("/v2/radar/", "") : ts;
  const ownedObjectKey = framePath
    ? buildRadarOwnedTileObjectKey({ framePath, size, z, x, y, color, smooth, snow })
    : null;

  const cacheUrl = new URL(url.toString());
  cacheUrl.pathname = `/__cache__/radar/rainviewer/${frameKey}/${size}/${z}/${x}/${y}.png`;
  cacheUrl.search = `?color=${color}&smooth=${smooth}&snow=${snow}`;

  return {
    ok: true as const,
    upstreamUrl,
    ownedObjectKey,
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function buildIemRidgeTileRequest(env: Env, url: URL) {
  const parts = url.pathname.replace("/v1/radar/iem/ridge/tiles/", "").split("/");
  if (parts.length < 3) return { ok: false as const, error: "bad tile path" };

  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  const radarRaw = (url.searchParams.get("radar") || "").trim().toUpperCase();
  const product = (url.searchParams.get("product") || "N0Q").trim().toUpperCase();
  const ts = (url.searchParams.get("ts") || "0").trim();

  if (!/^[A-Z0-9]{3}$/.test(radarRaw)) {
    return { ok: false as const, error: "radar must be 3-char site id (e.g. TLX)" };
  }
  if (!/^[A-Z0-9]{3}$/.test(product)) {
    return { ok: false as const, error: "product must be like N0Q, N0B, N0S..." };
  }
  if (!(ts === "0" || /^\d{12}$/.test(ts))) {
    return { ok: false as const, error: "ts must be 0 or YYYYMMDDHHMM" };
  }

  const service = `ridge::${radarRaw}-${product}-${ts}`;
  const backend = getRadarBackendConfig(env);
  const upstreamUrl = backend.ridgeTilesUrl
    ? `${backend.ridgeTilesUrl}/${z}/${x}/${y}.png?radar=${encodeURIComponent(radarRaw)}&product=${encodeURIComponent(product)}&ts=${encodeURIComponent(ts)}`
    : `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${service}/${z}/${x}/${y}.png`;
  const ownedObjectKey = buildRadarOwnedRidgeTileObjectKey({
    radar: radarRaw,
    product,
    ts,
    z,
    x,
    y,
  });
  const latestOwnedObjectKey = ts !== "0"
    ? buildRadarOwnedRidgeTileObjectKey({
        radar: radarRaw,
        product,
        ts: "0",
        z,
        x,
        y,
      })
    : null;
  const cacheUrl = new URL(url.toString());
  cacheUrl.pathname = `/__cache__/radar/iem/ridge/${radarRaw}/${product}/${ts}/${z}/${x}/${y}.png`;
  cacheUrl.search = "";

  return {
    ok: true as const,
    upstreamUrl,
    ownedObjectKey,
    latestOwnedObjectKey,
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function buildIemMosaicTileRequest(env: Env, url: URL) {
  const parts = url.pathname.replace("/v1/radar/iem/mosaic/tiles/", "").split("/");
  if (parts.length < 3) return { ok: false as const, error: "bad tile path" };

  const z = parts[0];
  const x = parts[1];
  const y = parts[2].replace(".png", "");
  const product = (url.searchParams.get("product") || "N0Q").trim().toUpperCase();
  const stamp = (url.searchParams.get("stamp") || "900913").trim();

  if (!/^[A-Z0-9]{3}$/.test(product)) {
    return { ok: false as const, error: "product must be like N0Q, N0B, N0S..." };
  }
  if (!(stamp === "900913" || /^900913-m\d{2}m$/.test(stamp))) {
    return { ok: false as const, error: "stamp must be 900913 or 900913-mNNm" };
  }

  const layer = `nexrad-${product.toLowerCase()}-${stamp}`;
  const backend = getRadarBackendConfig(env);
  const upstreamUrl = backend.mosaicTilesUrl
    ? `${backend.mosaicTilesUrl}/${z}/${x}/${y}.png?product=${encodeURIComponent(product)}&stamp=${encodeURIComponent(stamp)}`
    : `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${layer}/${z}/${x}/${y}.png`;
  const cacheUrl = new URL(url.toString());
  cacheUrl.pathname = `/__cache__/radar/iem/mosaic/${product}/${stamp}/${z}/${x}/${y}.png`;
  cacheUrl.search = "";

  return {
    ok: true as const,
    upstreamUrl,
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function buildRadarWmsRequest(args: {
  env: Env;
  url: URL;
  version: "v1" | "v2";
}) {
  const { env, url, version } = args;
  const product = (url.searchParams.get("product") || "N0Q").toUpperCase() as "N0Q" | "N0B" | "N0Z";
  const timeIso = url.searchParams.get("time");
  const backend = getRadarBackendConfig(env);
  const endpoint = backend.wmsUrl || iemWmsEndpointForProduct(getIemWmsBase(env), product);
  const upstream = new URL(endpoint);

  upstream.searchParams.set("service", "WMS");
  upstream.searchParams.set("request", "GetMap");
  upstream.searchParams.set("version", "1.1.1");
  if (!backend.wmsUrl) {
    upstream.searchParams.set(
      "layers",
      product === "N0B" ? "nexrad-n0b-900913" : product === "N0Z" ? "nexrad-n0z-900913" : "nexrad-n0q-900913",
    );
  }
  upstream.searchParams.set("styles", "");
  upstream.searchParams.set("format", "image/png");
  upstream.searchParams.set("transparent", "TRUE");
  upstream.searchParams.set("srs", "EPSG:3857");

  if (version === "v1") {
    const width = Math.max(256, Math.min(1536, Math.floor(Number(url.searchParams.get("width") || "1024"))));
    const height = Math.max(256, Math.min(1536, Math.floor(Number(url.searchParams.get("height") || "1024"))));
    const bbox = url.searchParams.get("bbox");
    if (!bbox) return { ok: false as const, error: "bbox is required (EPSG:3857)" };

    upstream.searchParams.set("bbox", bbox);
    upstream.searchParams.set("width", String(width));
    upstream.searchParams.set("height", String(height));
    if (timeIso) upstream.searchParams.set("time", timeIso);

    const cacheUrl = new URL(url.origin + "/__cache__/radar/wms");
    cacheUrl.searchParams.set("product", product);
    cacheUrl.searchParams.set("bbox", bbox);
    cacheUrl.searchParams.set("width", String(width));
    cacheUrl.searchParams.set("height", String(height));
    if (timeIso) cacheUrl.searchParams.set("time", timeIso);

    return {
      ok: true as const,
      upstreamUrl: upstream.toString(),
      cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
    };
  }

  const bboxRaw = url.searchParams.get("bbox");
  if (!bboxRaw) return { ok: false as const, error: "bbox is required (EPSG:3857)" };

  const parsed = parseBbox3857(bboxRaw);
  if (!parsed) return { ok: false as const, error: "bbox must be minx,miny,maxx,maxy (EPSG:3857)" };

  const shrink = clampFloat(Number(url.searchParams.get("shrink") || "0.85"), 0.6, 1.0, 0.85);
  const dpr = clampFloat(Number(url.searchParams.get("dpr") || "2"), 1, 3, 2);
  const stormMode = url.searchParams.get("storm") === "1";
  const maxImageDimension = stormMode ? 3072 : 2048;
  const baseW = clampInt(Number(url.searchParams.get("width") || "1024"), 256, maxImageDimension);
  const baseH = clampInt(Number(url.searchParams.get("height") || "1024"), 256, maxImageDimension);
  const width = clampInt(Math.round(baseW * dpr), 256, maxImageDimension);
  const height = clampInt(Math.round(baseH * dpr), 256, maxImageDimension);
  const fmt = (url.searchParams.get("fmt") || "png32").toLowerCase();
  const bgcolor = url.searchParams.get("bgcolor") || "0x00000000";
  const b2 = shrinkBbox(parsed, shrink);
  const bbox = `${b2.minx},${b2.miny},${b2.maxx},${b2.maxy}`;

  upstream.searchParams.set("bbox", bbox);
  upstream.searchParams.set("width", String(width));
  upstream.searchParams.set("height", String(height));
  upstream.searchParams.set("bgcolor", bgcolor);
  if (timeIso) upstream.searchParams.set("time", timeIso);

  const keyB = roundBboxKey(b2, 250);
  const cacheUrl = new URL(url.origin + "/__cache__/radar/wms/v2");
  cacheUrl.searchParams.set("product", product);
  cacheUrl.searchParams.set("bbox", `${keyB.minx},${keyB.miny},${keyB.maxx},${keyB.maxy}`);
  cacheUrl.searchParams.set("width", String(width));
  cacheUrl.searchParams.set("height", String(height));
  cacheUrl.searchParams.set("shrink", String(shrink));
  cacheUrl.searchParams.set("dpr", String(dpr));
  cacheUrl.searchParams.set("fmt", fmt);
  cacheUrl.searchParams.set("bgcolor", bgcolor);
  if (stormMode) cacheUrl.searchParams.set("storm", "1");
  if (timeIso) cacheUrl.searchParams.set("time", timeIso);

  return {
    ok: true as const,
    upstreamUrl: upstream.toString(),
    cacheKey: new Request(cacheUrl.toString(), { method: "GET" }),
  };
}

function parseBbox3857(bbox: string) {
  const parts = bbox.split(",").map((x) => Number(x.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minx, miny, maxx, maxy] = parts;
  if (maxx <= minx || maxy <= miny) return null;
  return { minx, miny, maxx, maxy };
}

function shrinkBbox(b: { minx: number; miny: number; maxx: number; maxy: number }, shrink: number) {
  const s = clampFloat(shrink, 0.6, 1.0, 0.85);
  const cx = (b.minx + b.maxx) / 2;
  const cy = (b.miny + b.maxy) / 2;
  const w = (b.maxx - b.minx) * s;
  const h = (b.maxy - b.miny) * s;
  return { minx: cx - w / 2, miny: cy - h / 2, maxx: cx + w / 2, maxy: cy + h / 2 };
}

function roundBboxKey(b: { minx: number; miny: number; maxx: number; maxy: number }, step = 250) {
  const r = (n: number) => Math.round(n / step) * step;
  return { minx: r(b.minx), miny: r(b.miny), maxx: r(b.maxx), maxy: r(b.maxy) };
}

/* =============================================================================
 * Worker main
 * ============================================================================= */

async function handleWorkerRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestContext: RequestContext,
): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: withCors({}) });
    }

    const healthResponse = handleHealthRoute(url, requestContext);
    if (healthResponse) return healthResponse;

    if (url.pathname === "/internal/goes-identity") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "method-not-allowed" }), {
          status: 405,
          headers: { "allow": "GET", "content-type": "application/json; charset=utf-8" },
        });
      }

      // Cloudflare Access injects this only after its policy has authenticated the caller.
      const assertion = request.headers.get("cf-access-jwt-assertion");
      if (!assertion) {
        return new Response(JSON.stringify({ ok: false, error: "access-assertion-required" }), {
          status: 403,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }

      const teamDomain = String(env.CLOUDFLARE_ACCESS_TEAM_DOMAIN ?? "").trim().replace(/\/+$/, "");
      const audience = String(env.CLOUDFLARE_ACCESS_GOES_AUD ?? "").trim();
      const serviceTokenId = String(env.CLOUDFLARE_ACCESS_GOES_SERVICE_TOKEN_ID ?? "").trim();
      if (!teamDomain || !audience || !serviceTokenId) {
        return new Response(JSON.stringify({ ok: false, error: "access-validation-not-configured" }), {
          status: 503,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }

      try {
        const { payload } = await jwtVerify(assertion, cloudflareAccessJwks(teamDomain), {
          issuer: teamDomain,
          audience,
        });
        if (payload.type !== "app" || payload.common_name !== serviceTokenId) {
          return new Response(JSON.stringify({ ok: false, error: "access-service-token-required" }), {
            status: 403,
            headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
          });
        }
      } catch {
        return new Response(JSON.stringify({ ok: false, error: "access-assertion-invalid" }), {
          status: 403,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }

      return new Response(JSON.stringify({ ok: true, assertion }), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    if (url.pathname === "/internal/weatherpower/gateway-stats") {
      if (!isWeatherPowerProbeAuthorized(request, env)) return weatherPowerProbeUnauthorizedResponse();
      if (request.method !== 'GET') return new Response(null, {status:405,headers:{Allow:'GET','cache-control':'no-store'}});
      if (!env.WEATHERPOWER_GATEWAY) return new Response(null, {status:503,headers:{'cache-control':'no-store'}});
      const stub=env.WEATHERPOWER_GATEWAY.get(env.WEATHERPOWER_GATEWAY.idFromName('provider-budget-v1'));
      return stub.fetch('https://weatherpower-gateway.internal/stats');
    }

    if (url.pathname === "/internal/weatherpower/sounding-probe") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "method-not-allowed" }), {
          status: 405,
          headers: { "allow": "GET", "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
      if (!isWeatherPowerProbeAuthorized(request, env)) return weatherPowerProbeUnauthorizedResponse();

      // Fixed coordinates prevent this internal connectivity check from becoming a sounding proxy.
      const probe = await probeWeatherPowerSounding(env, { lat: 35.22, lon: -97.44, model: "hrrr" });
      return new Response(JSON.stringify(probe), {
        status: probe.ok ? 200 : 502,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    if (url.pathname === "/internal/weatherpower/mrms-history-probe") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "method-not-allowed" }), {
          status: 405,
          headers: { "allow": "GET", "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
      if (!isWeatherPowerProbeAuthorized(request, env)) return weatherPowerProbeUnauthorizedResponse();
      const probe = await probeWeatherPowerMrmsHistory(env);
      return new Response(JSON.stringify(probe), {
        status: probe.ok ? 200 : 502,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    if (url.pathname === "/internal/weatherpower/mrms-products-probe") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "method-not-allowed" }), {
          status: 405,
          headers: { "allow": "GET", "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
      if (!isWeatherPowerProbeAuthorized(request, env)) return weatherPowerProbeUnauthorizedResponse();
      const probe = await probeWeatherPowerMrmsProducts(env);
      return new Response(JSON.stringify(probe), {
        status: probe.ok ? 200 : 502,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    const userResponse = await handleUserRoute(request, url, requestContext, env);
    if (userResponse) return userResponse;

    if (url.pathname === "/v1/radar/info") {
      return new Response(
        JSON.stringify(buildRadarInfoPayload(env)),
        { status: 200, headers: withCors({ "content-type": "application/json; charset=utf-8" }) },
      );
    }

    if (url.pathname === "/v1/radar/rainviewer/frames") {
      const parsed = parseRainViewerFramesRequest(url);
      const cacheUrl = new URL("https://cache.omniwx.internal/v1/radar/rainviewer/frames");
      cacheUrl.searchParams.set("includeNowcast", parsed.includeNowcast ? "1" : "0");
      cacheUrl.searchParams.set("maxFrames", String(parsed.maxFrames));

      const payload = await swrFetchObject(
        ctx,
        new Request(cacheUrl.toString(), { method: "GET" }),
        60,
        300,
        async () => {
          const timeline = await fetchRainViewerTimeline(env, parsed.includeNowcast, parsed.maxFrames);
          return {
            ok: true,
            host: timeline.host,
            frames: timeline.frames,
          };
        },
      );

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=60, stale-while-revalidate=300",
        }),
      });
    }

    if (url.pathname === "/v1/radar/backend/manifest") {
      const backend = getRadarBackendConfig(env);
      return new Response(
        JSON.stringify({
          ok: true,
          backend: {
            name: "omniwx-radar-backend",
            mode: backend.mode,
          },
          capabilities: {
            timeline: true,
            mosaicTiles: true,
            ridgeTiles: true,
            wms: true,
          },
          routes: {
            timeline: "/v1/radar/backend/timeline",
            mosaicTiles: "/v1/radar/backend/tiles/mosaic/{z}/{x}/{y}.png",
            ridgeTiles: "/v1/radar/backend/tiles/ridge/{z}/{x}/{y}.png",
            wms: "/v1/radar/backend/wms",
          },
        }),
        { status: 200, headers: withCors({ "content-type": "application/json; charset=utf-8" }) },
      );
    }

    if (url.pathname === "/v1/radar/backend/stored/manifest") {
      const requestedMaxFrames = Number(url.searchParams.get("maxFrames") ?? "48");
      const stored = await readStoredRadarTimeline(env, {
        product: (url.searchParams.get("product") || "precipitation").trim(),
        siteId: (url.searchParams.get("siteId") || "").trim() || null,
        maxFrames: clampInt(Number.isFinite(requestedMaxFrames) ? requestedMaxFrames : 48, 1, 96),
      });

      return new Response(JSON.stringify({
        ok: true,
        manifest: stored
          ? {
              id: stored.manifestId,
              host: stored.host,
              generatedAt: stored.generatedAt,
              source: stored.source,
              frameCount: stored.frames.length,
            }
          : null,
      }), {
        status: 200,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/v1/radar/backend/status") {
      return new Response(JSON.stringify(await buildOwnedRadarStatusPayload(env)), {
        status: 200,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname.startsWith('/v1/radar/weatherpower/level3/')) {
      return cloneWithCors(await handleWeatherPowerLevel3(request, env, ctx, caches.default));
    }

    if (url.pathname === "/v1/radar/mrms/timeline") {
      const parsedProduct = normalizeMrmsProduct(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (isWeatherPowerMrmsEnabled(env)) {
        const providerProduct = weatherPowerMrmsProductCode(parsedProduct.product);
        const rainWindow = weatherPowerRainWindow(parsedProduct.product);
        if (!providerProduct) {
          return new Response(JSON.stringify({ ok: false, error: "weatherpower-mrms-product-not-supported" }), {
            status: 400,
            headers: withCors({ "content-type": "application/json; charset=utf-8" }),
          });
        }
        const historyMinutes = Number(url.searchParams.get("minutes") ?? "60");
        if (![60, 120, 180].includes(historyMinutes)) {
          return new Response(JSON.stringify({ ok: false, error: "history-minutes-must-be-60-120-or-180" }), {
            status: 400, headers: withCors({ "content-type": "application/json; charset=utf-8" }),
          });
        }
        const cacheKey = new Request(`https://cache.omniwx.internal/v1/radar/weatherpower/mrms/history/${providerProduct === "hail" ? "hail-window30" : rainWindow ? `rain-window${rainWindow}` : providerProduct}-${historyMinutes}m-step4`);
        return swrFetchJson(request, ctx, {
          cacheKey,
          ttlSeconds: WEATHERPOWER_MRMS_HISTORY_TTL_SECONDS,
          staleSeconds: WEATHERPOWER_MRMS_HISTORY_STALE_SECONDS,
          fetchUpstream: async () => {
            const history = await fetchWeatherPowerMrmsHistory(env, providerProduct, undefined, historyMinutes, rainWindow ?? undefined);
            if (!history.ok) {
              return new Response(JSON.stringify({ ok: false, error: `weatherpower-${history.error}` }), {
                status: history.status,
                headers: { "content-type": "application/json; charset=utf-8", "Retry-After": history.retryAfter ?? "30" },
              });
            }
            return new Response(JSON.stringify({
              ok: true,
              product: parsedProduct.product,
              providerProduct,
              ...(providerProduct === "hail" ? { accumulationMinutes: 30, units: "in", productLabel: "Hail size — 30-minute maximum (radar estimate)" } : {}),
              source: "weatherpower",
              attribution: "Data: WeatherPower",
              minZoom: 0,
              maxZoom: 14,
              maxFrameAgeMinutes: historyMinutes,
              historyMinutes,
              frameStepMinutes: rainWindow ? 60 : 4,
              ...(rainWindow ? { accumulationMinutes: Number(rainWindow) * 60, units: "in", analysis: "MultiSensor QPE Pass2", delayed: true } : {}),
              tileDelivery: "weatherpower-immutable-frame",
              frames: history.frames.map((frame) => ({
                frame: frame.key,
                validTime: frame.validTime,
                maxZoom: 14,
                tileDelivery: "weatherpower-immutable-frame",
              })),
            }), { headers: { "content-type": "application/json; charset=utf-8", "x-omni-radar-source": "weatherpower-mrms" } });
          },
        });
      }

      const latest = await readMrmsLatestManifest(env, parsedProduct.product);
      if (!latest.ok) {
        return new Response(JSON.stringify({ ok: false, error: latest.error, key: latest.key ?? null }), {
          status: latest.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const timeline = buildMrmsTimelineResponse(env, latest.manifest);
      return new Response(JSON.stringify(timeline), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=30, stale-while-revalidate=120",
          "x-omni-radar-source": "r2-mrms-latest",
        }),
      });
    }

    if (url.pathname.startsWith("/v1/radar/mrms/tiles/")) {
      const tile = parseMrmsTilePath(url.pathname);
      if (!tile) {
        return new Response(JSON.stringify({ ok: false, error: "bad tile path" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const parsedProduct = normalizeMrmsProduct(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (isWeatherPowerMrmsEnabled(env)) {
        const providerProduct = weatherPowerMrmsProductCode(parsedProduct.product);
        const rainWindow = weatherPowerRainWindow(parsedProduct.product);
        if (!providerProduct) {
          return new Response(JSON.stringify({ ok: false, error: "weatherpower-mrms-product-not-supported" }), {
            status: 400,
            headers: withCors({ "content-type": "application/json; charset=utf-8" }),
          });
        }
        const frame = weatherPowerMrmsFrameKey(url.searchParams.get("frame"));
        const z = Number(tile.z);
        if (!frame || !validWeatherPowerMrmsFrame(frame, parsedProduct.product) || !Number.isInteger(z) || z < 0 || z > 14 || Number(tile.x) >= 2 ** z || Number(tile.y) >= 2 ** z) {
          return new Response(JSON.stringify({ ok: false, error: "weatherpower-mrms-frame-or-tile-invalid" }), {
            status: 400,
            headers: withCors({ "content-type": "application/json; charset=utf-8" }),
          });
        }
        const cacheKey = new Request(`https://cache.omniwx.internal/v1/radar/weatherpower/mrms/${rainWindow ? `rain-window${rainWindow}` : providerProduct}/${frame}/${tile.z}/${tile.x}/${tile.y}.png`);
        return swrFetchJson(request, ctx, {
          cacheKey,
          ttlSeconds: WEATHERPOWER_MRMS_TILE_TTL_SECONDS,
          staleSeconds: 0,
          fetchUpstream: async () => {
            const upstream = await fetchWeatherPowerMrmsTile(env, { key: frame, ...tile });
            const body = await upstream.arrayBuffer();
            return new Response(body, {
              status: upstream.status,
              headers: {
                "content-type": upstream.headers.get("content-type") || "image/png",
                "x-omni-radar-source": "weatherpower-mrms",
                "x-omni-radar-frame": frame,
                ...(upstream.headers.get("Retry-After") ? { "Retry-After": upstream.headers.get("Retry-After")! } : {}),
              },
            });
          },
        });
      }

      const latest = await readMrmsLatestManifest(env, parsedProduct.product);
      if (!latest.ok) {
        return new Response(JSON.stringify({ ok: false, error: latest.error, key: latest.key ?? null }), {
          status: latest.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const selectedFrame = selectMrmsFrame(latest.manifest, url.searchParams.get("frame"));
      if (!selectedFrame?.tileBasePrefix && !selectedFrame?.tilePackKey) {
        return new Response(JSON.stringify({ ok: false, error: "mrms-frame-not-found", frame: url.searchParams.get("frame") }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const packedTile = await readPackedRadarTile(env, selectedFrame, tile);
      if (packedTile) {
        return new Response(packedTile.body, {
          status: 200,
          headers: withCors({
            "content-type": packedTile.contentType,
            "cache-control": packedTile.cacheControl,
            "x-omni-radar-source": "r2-mrms-pack",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      if (!selectedFrame.tileBasePrefix) {
        return new Response(TRANSPARENT_PNG_1X1, {
          status: 200,
          headers: withCors({
            "content-type": "image/png",
            "cache-control": "public, max-age=300, stale-while-revalidate=1800",
            "x-omni-radar-source": "r2-mrms-empty",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      const objectKey = `${selectedFrame.tileBasePrefix}/${tile.z}/${tile.x}/${tile.y}.png`;
      const object = await env.RADAR_ASSETS!.get(objectKey);
      if (!object?.body) {
        return new Response(TRANSPARENT_PNG_1X1, {
          status: 200,
          headers: withCors({
            "content-type": "image/png",
            "cache-control": "public, max-age=300, stale-while-revalidate=1800",
            "x-omni-radar-source": "r2-mrms-empty",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      return new Response(object.body, {
        status: 200,
        headers: withCors({
          "content-type": object.httpMetadata?.contentType || "image/png",
          "cache-control": object.httpMetadata?.cacheControl || "public, max-age=300, stale-while-revalidate=1800",
          "x-omni-radar-source": "r2-mrms",
          "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
        }),
      });
    }

    if (url.pathname === "/v1/radar/level3/timeline") {
      const parsedSite = normalizeLevel3Site(url);
      if (!parsedSite.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedSite.error }), {
          status: parsedSite.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      const parsedProduct = normalizeLevel3Product(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const latest = await readLevel3LatestManifest(env, parsedSite.site, parsedProduct.product);
      if (!latest.ok) {
        return new Response(JSON.stringify({ ok: false, error: latest.error, key: latest.key ?? null }), {
          status: latest.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const timeline = buildLevel3TimelineResponse(latest.manifest);
      return new Response(JSON.stringify(timeline), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=30, stale-while-revalidate=120",
          "x-omni-radar-source": "r2-level3-latest",
        }),
      });
    }

    if (url.pathname.startsWith("/v1/radar/level3/tiles/")) {
      const tile = parseLevel3TilePath(url.pathname);
      if (!tile) {
        return new Response(JSON.stringify({ ok: false, error: "bad tile path" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      const parsedSite = normalizeLevel3Site(url);
      if (!parsedSite.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedSite.error }), {
          status: parsedSite.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      const parsedProduct = normalizeLevel3Product(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const latest = await readLevel3LatestManifest(env, parsedSite.site, parsedProduct.product);
      if (!latest.ok) {
        return new Response(JSON.stringify({ ok: false, error: latest.error, key: latest.key ?? null }), {
          status: latest.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const selectedFrame = selectLevel3Frame(latest.manifest, url.searchParams.get("frame"));
      if (!selectedFrame?.tileBasePrefix && !selectedFrame?.tilePackKey) {
        return new Response(JSON.stringify({ ok: false, error: "level3-frame-not-found", frame: url.searchParams.get("frame") }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const packedTile = await readPackedRadarTile(env, selectedFrame, tile);
      if (packedTile) {
        return new Response(packedTile.body, {
          status: 200,
          headers: withCors({
            "content-type": packedTile.contentType,
            "cache-control": packedTile.cacheControl,
            "x-omni-radar-source": "r2-level3-pack",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      if (!selectedFrame.tileBasePrefix) {
        return new Response(TRANSPARENT_PNG_1X1, {
          status: 200,
          headers: withCors({
            "content-type": "image/png",
            "cache-control": "public, max-age=300, stale-while-revalidate=1800",
            "x-omni-radar-source": "r2-level3-empty",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      const objectKey = `${selectedFrame.tileBasePrefix}/${tile.z}/${tile.x}/${tile.y}.png`;
      const object = await env.RADAR_ASSETS!.get(objectKey);
      if (!object?.body) {
        return new Response(TRANSPARENT_PNG_1X1, {
          status: 200,
          headers: withCors({
            "content-type": "image/png",
            "cache-control": "public, max-age=300, stale-while-revalidate=1800",
            "x-omni-radar-source": "r2-level3-empty",
            "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
          }),
        });
      }

      return new Response(object.body, {
        status: 200,
        headers: withCors({
          "content-type": object.httpMetadata?.contentType || "image/png",
          "cache-control": object.httpMetadata?.cacheControl || "public, max-age=300, stale-while-revalidate=1800",
          "x-omni-radar-source": "r2-level3",
          "x-omni-radar-frame": String(selectedFrame.frame || selectedFrame.validTime || ""),
        }),
      });
    }

    if (url.pathname === "/v1/radar/mrms/maintenance/cleanup-proof") {
      if (!isMrmsMaintenanceEnabled(env)) {
        return new Response(JSON.stringify({ ok: false, error: "mrms-maintenance-disabled" }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "POST required" }), {
          status: 405,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (!isRadarMaintenanceAuthorized(request, env)) {
        return radarMaintenanceUnauthorizedResponse();
      }
      if (url.searchParams.get("confirm") !== MRMS_MAINTENANCE_CONFIRM) {
        return new Response(JSON.stringify({ ok: false, error: "confirmation required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const parsedProduct = normalizeMrmsProduct(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const keepFrames = Math.max(1, Math.min(24, Number(url.searchParams.get("keepFrames") ?? "12") || 12));
      const maxDeletes = Math.max(1, Math.min(1000, Number(url.searchParams.get("maxDeletes") ?? "200") || 200));
      const dryRun = url.searchParams.get("dryRun") !== "0";
      const cleanup = await cleanupMrmsProofFrames(env, {
        product: parsedProduct.product,
        keepFrames,
        maxDeletes,
        dryRun,
      });
      return new Response(JSON.stringify(cleanup), {
        status: cleanup.ok ? 200 : 503,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/v1/radar/mrms/maintenance/cleanup-retained") {
      if (!isMrmsMaintenanceEnabled(env)) {
        return new Response(JSON.stringify({ ok: false, error: "mrms-maintenance-disabled" }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "POST required" }), {
          status: 405,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (!isRadarMaintenanceAuthorized(request, env)) {
        return radarMaintenanceUnauthorizedResponse();
      }
      if (url.searchParams.get("confirm") !== MRMS_MAINTENANCE_CONFIRM) {
        return new Response(JSON.stringify({ ok: false, error: "confirmation required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const parsedProduct = normalizeMrmsProduct(url);
      if (!parsedProduct.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsedProduct.error }), {
          status: parsedProduct.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const latest = await readMrmsLatestManifest(env, parsedProduct.product);
      if (!latest.ok) {
        return new Response(JSON.stringify({ ok: false, error: latest.error, key: latest.key ?? null }), {
          status: latest.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const keepFrameIds = (latest.manifest.frames?.length ? latest.manifest.frames : [latest.manifest])
        .map((frame) => String(frame?.frame ?? "").trim())
        .filter((frame) => /^[0-9T]{8,32}$/.test(frame));
      if (!keepFrameIds.length) {
        return new Response(JSON.stringify({ ok: false, error: "mrms-latest-has-no-retained-frames", key: latest.key }), {
          status: 502,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const keepFrames = Math.max(1, Math.min(24, Number(url.searchParams.get("keepFrames") ?? "12") || 12));
      const maxDeletes = Math.max(1, Math.min(1000, Number(url.searchParams.get("maxDeletes") ?? "200") || 200));
      const dryRun = url.searchParams.get("dryRun") !== "0";
      const cleanup = await cleanupMrmsProofFrames(env, {
        product: parsedProduct.product,
        keepFrames,
        keepFrameIds,
        maxDeletes,
        dryRun,
      });
      return new Response(JSON.stringify({ ...cleanup, latestKey: latest.key }), {
        status: cleanup.ok ? 200 : 503,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/v1/radar/mrms/proof/manifest" || url.pathname.startsWith("/v1/radar/mrms/proof/tiles/")) {
      const parsed = parseMrmsProofObjectRequest(env, url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: parsed.status,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const object = await env.RADAR_ASSETS!.get(parsed.key);
      if (!object?.body) {
        return new Response(JSON.stringify({ ok: false, error: "mrms-proof-object-not-found", key: parsed.key }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return new Response(object.body, {
        status: 200,
        headers: withCors({
          "content-type": object.httpMetadata?.contentType || parsed.contentType,
          "cache-control": object.httpMetadata?.cacheControl || "public, max-age=120",
          "x-omni-radar-source": "r2-mrms-proof",
        }),
      });
    }

    if (url.pathname === "/v1/radar/maintenance/r2/cleanup-local-tiles") {
      if (!RADAR_R2_MAINTENANCE_CLEANUP_SOURCE_ENABLED || !isRadarR2MaintenanceCleanupEnabled(env)) {
        return new Response(JSON.stringify({ ok: false, error: "maintenance-cleanup-disabled" }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "POST required" }), {
          status: 405,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (!isRadarMaintenanceAuthorized(request, env)) {
        return radarMaintenanceUnauthorizedResponse();
      }

      const confirm = url.searchParams.get("confirm") ?? "";
      if (confirm !== RADAR_R2_MAINTENANCE_CONFIRM) {
        return new Response(JSON.stringify({ ok: false, error: "confirmation phrase required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const limitRaw = Number(url.searchParams.get("limit") ?? "500");
      const dryRun = url.searchParams.get("dryRun") !== "0";
      const cleanup = await cleanupRadarR2Prefix(env, {
        prefix: RADAR_R2_LOCAL_TILE_PREFIX,
        dryRun,
        limit: clampInt(Number.isFinite(limitRaw) ? limitRaw : 500, 1, 1000),
      });
      return new Response(JSON.stringify(cleanup), {
        status: cleanup.ok ? 200 : 500,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/v1/radar/maintenance/r2/cleanup-legacy-overview") {
      if (!RADAR_R2_LEGACY_OVERVIEW_CLEANUP_SOURCE_ENABLED || !isRadarR2LegacyOverviewCleanupEnabled(env)) {
        return new Response(JSON.stringify({ ok: false, error: "legacy-overview-cleanup-disabled" }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "POST required" }), {
          status: 405,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (!isRadarMaintenanceAuthorized(request, env)) {
        return radarMaintenanceUnauthorizedResponse();
      }

      const confirm = url.searchParams.get("confirm") ?? "";
      if (confirm !== RADAR_R2_LEGACY_OVERVIEW_MAINTENANCE_CONFIRM) {
        return new Response(JSON.stringify({ ok: false, error: "confirmation phrase required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const limitRaw = Number(url.searchParams.get("limit") ?? "500");
      const dryRun = url.searchParams.get("dryRun") !== "0";
      const cleanup = await cleanupRadarR2Prefix(env, {
        prefix: RADAR_R2_LEGACY_OVERVIEW_TILE_PREFIX,
        dryRun,
        limit: clampInt(Number.isFinite(limitRaw) ? limitRaw : 500, 1, 1000),
      });
      return new Response(JSON.stringify(cleanup), {
        status: cleanup.ok ? 200 : 500,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/v1/radar/backend/timeline") {
      const parsed = parseRainViewerFramesRequest(url);
      const payload = await fetchExternalRainViewerTimeline(parsed.includeNowcast, parsed.maxFrames);
      return new Response(JSON.stringify({ ok: true, host: payload.host, frames: payload.frames }), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=60, stale-while-revalidate=300",
        }),
      });
    }

    if (url.pathname === "/v1/radar/backend/stored/timeline") {
      const requestedMaxFrames = Number(url.searchParams.get("maxFrames") ?? "12");
      const stored = await readStoredRadarTimeline(env, {
        product: (url.searchParams.get("product") || "precipitation").trim(),
        siteId: (url.searchParams.get("siteId") || "").trim() || null,
        maxFrames: clampInt(Number.isFinite(requestedMaxFrames) ? requestedMaxFrames : 12, 1, 96),
      });

      return new Response(JSON.stringify({
        ok: true,
        host: stored?.host ?? null,
        source: stored?.source ?? null,
        generatedAt: stored?.generatedAt ?? null,
        frames: stored?.frames ?? [],
      }), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=60, stale-while-revalidate=300",
        }),
      });
    }

    if (url.pathname.startsWith("/v1/radar/backend/tiles/mosaic/")) {
      const built = await buildSelfHostedRadarMosaicTileRequest(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const res = await fetch(
        built.upstreamUrl,
        {
          cf: { cacheEverything: true, cacheTtl: RADAR_TILE_TTL_SECONDS },
          headers: { "User-Agent": "omniwx-worker/1.0" },
        } as any,
      );
      const body = await res.arrayBuffer();
      return new Response(body, {
        status: res.status,
        headers: withCors({ "content-type": built.contentType }),
      });
    }

    if (url.pathname.startsWith("/v1/radar/backend/tiles/ridge/")) {
      const built = buildSelfHostedRadarRidgeTileRequest(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const res = await fetch(
        built.upstreamUrl,
        {
          cf: { cacheEverything: true, cacheTtl: RADAR_TILE_TTL_SECONDS },
          headers: { "User-Agent": "omniwx-worker/1.0" },
        } as any,
      );
      const body = await res.arrayBuffer();
      return new Response(body, {
        status: res.status,
        headers: withCors({ "content-type": built.contentType }),
      });
    }

    if (url.pathname === "/v1/radar/backend/wms") {
      const built = buildSelfHostedRadarWmsRequest(env, url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const res = await fetch(
        built.upstreamUrl,
        {
          cf: { cacheEverything: true, cacheTtl: WMS_TTL_SECONDS },
          headers: { "User-Agent": "omniwx-worker/1.0" },
        } as any,
      );
      const ct = res.headers.get("content-type") || "image/png";
      const body = await res.arrayBuffer();
      return new Response(body, {
        status: res.status,
        headers: withCors({ "content-type": ct }),
      });
    }

    if (url.pathname === "/v1/radar/iem/scans") {
      const parsed = parseIemRadarScansRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheUrl = new URL("https://cache.omniwx.internal/v1/radar/iem/scans");
      cacheUrl.searchParams.set("radar", parsed.radarId3);
      cacheUrl.searchParams.set("product", parsed.product);
      cacheUrl.searchParams.set("lookbackMinutes", String(parsed.lookbackMinutes));

      const payload = await swrFetchObject(ctx, new Request(cacheUrl.toString(), { method: "GET" }), 45, 180, async () =>
        fetchIemRadarScanList(parsed.radarId3, parsed.product, parsed.lookbackMinutes),
      );

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=45, stale-while-revalidate=180",
        }),
      });
    }

    if (url.pathname === "/v1/satellite/goes/east/wms" || url.pathname === "/v1/satellite/goes/west/wms") {
      const built = buildGoesWmsRequest(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: WMS_TTL_SECONDS,
        staleSeconds: WMS_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: WMS_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const ct = res.headers.get("content-type") || "image/png";
          const body = await res.arrayBuffer();
          return new Response(body, { status: res.status, headers: { "content-type": ct } });
        },
      });
    }

    if (url.pathname === "/v1/satellite/nesdis/geocolor/frames" || url.pathname === "/v1/satellite/nesdis/abi13/frames") {
      const parsed = parseNesdisFramesRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const renderer = url.pathname.includes("/geocolor/") ? goesRendererUrl(env) : null;
      const cacheUrl = new URL(`https://cache.omniwx.internal${url.pathname}`);
      cacheUrl.searchParams.set("minutesBack", String(parsed.minutesBack));
      // Keep a changed renderer/catalog contract from inheriting an old
      // manifest. Without this, a stale frame list can hide the map controls
      // even after the private renderer has recovered.
      if (renderer) cacheUrl.searchParams.set("renderVersion", GOES_GEOCOLOR_RENDER_VERSION);
      const payload = await swrFetchObject(ctx, new Request(cacheUrl.toString(), { method: "GET" }), 60, 300, async () => {
        if (renderer) {
          const upstream = new URL("frames", `${renderer.toString().replace(/\/$/, "")}/`);
          upstream.searchParams.set("minutesBack", String(parsed.minutesBack));
          const response = await fetchGoesRenderer(upstream.toString(), env);
          const payload = await response.json() as { frames?: unknown };
          if (!response.ok || !Array.isArray(payload.frames)) throw new Error("GOES renderer returned no frames");
          return payload;
        }
        return { ok: true, ...(await fetchNesdisFrames(parsed.service.queryUrl, parsed.minutesBack)) };
      });

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=60, stale-while-revalidate=300",
        }),
      });
    }

    if (url.pathname === "/v1/satellite/nesdis/geocolor/exportImage" || url.pathname === "/v1/satellite/nesdis/abi13/exportImage") {
      const rendererRequest = url.pathname.includes("/geocolor/") ? buildGoesRendererExportRequest(url, env) : null;
      if (rendererRequest) {
        return swrFetchJson(request, ctx, {
          cacheKey: rendererRequest.cacheKey,
          ttlSeconds: 120,
          staleSeconds: 600,
          fetchUpstream: async () => {
            const limit = await checkRateLimit(
              env.GEOCOLOR_RENDER_LIMITER,
              requestRateLimitSubject(request, "geocolor-render"),
              { retryAfterSeconds: GEOCOLOR_RENDER_RETRY_AFTER_SECONDS },
            );
            if (!limit.allowed) return geoColorRateLimitedResponse();

            const response = await fetchGoesRenderer(rendererRequest.upstreamUrl, env);
            const contentType = response.headers.get("content-type") || "image/png";
            return new Response(await response.arrayBuffer(), { status: response.status, headers: { "content-type": contentType } });
          },
        });
      }
      const built = buildNesdisExportImageRequest(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: WMS_TTL_SECONDS,
        staleSeconds: WMS_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: WMS_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const ct = res.headers.get("content-type") || "image/png";
          const body = await res.arrayBuffer();
          return new Response(body, { status: res.status, headers: { "content-type": ct } });
        },
      });
    }

    if (url.pathname === "/v1/maps/tropical-outlook") {
      const built = buildTropicalOutlookRequest(url);
      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: 600,
        staleSeconds: 1800,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: 600 },
              headers: { "User-Agent": "omniwx-worker/1.0", accept: "application/geo+json, application/json" },
            } as any,
          );
          const ct = res.headers.get("content-type") || "application/geo+json; charset=utf-8";
          const body = await res.arrayBuffer();
          return new Response(body, { status: res.status, headers: { "content-type": ct } });
        },
      });
    }

    if (url.pathname === "/v1/maps/alerts/active") {
      return swrFetchJson(request, ctx, {
        cacheKey: buildActiveAlertsCacheKey(),
        ttlSeconds: 180,
        staleSeconds: 600,
        fetchUpstream: async () => {
          const payload = await fetchOfficialActiveAlertsGeoJson();
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/geo+json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/v1/maps/alerts/wwa") {
      const parsed = parseAlertsWwaRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildAlertsWwaCacheKey(parsed),
        ttlSeconds: 180,
        staleSeconds: 600,
        fetchUpstream: async () => {
          const payload = await fetchWwaPolygonsGeoJson(parsed);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/geo+json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/v1/maps/alerts/detail") {
      const alertId = (url.searchParams.get("id") ?? "").trim();
      if (!alertId) {
        return new Response(JSON.stringify({ ok: false, error: "id is required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildAlertsDetailCacheKey(alertId),
        ttlSeconds: 180,
        staleSeconds: 900,
        fetchUpstream: async () => {
          const payload = await fetchAlertDetailPayload(alertId);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/geo+json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/v1/maps/tropical-cyclones") {
      return swrFetchJson(request, ctx, {
        cacheKey: buildTropicalCyclonesCacheKey(),
        ttlSeconds: 600,
        staleSeconds: 1800,
        fetchUpstream: async () => {
          const payload = await fetchTropicalCyclonesPayload();
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/v1/maps/wildfire") {
      const parsed = parseWildfireMapsRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildWildfireMapsCacheKey(parsed),
        ttlSeconds: 300,
        staleSeconds: 900,
        fetchUpstream: async () => {
          const payload = await fetchWildfireMapsPayload(parsed);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/v1/maps/wildfire/incident") {
      const parsed = parseWildfireIncidentRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildWildfireIncidentCacheKey(parsed.lat, parsed.lon),
        ttlSeconds: 300,
        staleSeconds: 900,
        fetchUpstream: async () => {
          const payload = await fetchWildfireIncidentPayload(parsed.lat, parsed.lon);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/openmeteo/car" || url.pathname === "/api/openmeteo/day-context") {
      if (request.method !== 'GET') return new Response(null, {status:405,headers:withCors({allow:'GET'})});
      const lat=url.searchParams.get('lat'),lon=url.searchParams.get('lon');
      const history=url.pathname.endsWith('day-context');
      const upstream=new URL(history?'https://archive-api.open-meteo.com/v1/archive':'https://api.open-meteo.com/v1/forecast');
      upstream.search=new URLSearchParams({latitude:lat??'',longitude:lon??'',temperature_unit:'fahrenheit',wind_speed_unit:'mph',timezone:'auto'}).toString();
      if(history){
        const date=url.searchParams.get('date')??'';
        upstream.searchParams.set('start_date',date);upstream.searchParams.set('end_date',date);
        upstream.searchParams.set('hourly','temperature_2m,cloudcover,windspeed_10m,wind_gusts_10m,precipitation');
      } else {
        upstream.searchParams.set('forecast_days','5');
        upstream.searchParams.set('current','temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,visibility');
        upstream.searchParams.set('hourly','temperature_2m,weather_code,precipitation_probability,wind_speed_10m');
        upstream.searchParams.set('daily','weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
      }
      if(lat?.includes(',') || lon?.includes(',')) return new Response(null,{status:400,headers:withCors({})});
      const response=await fetchOpenMeteo(upstream,env,{signal:request.signal,cache:caches.default,waitUntil:p=>ctx.waitUntil(p)});
      return new Response(response.body,{status:response.status,headers:withCors(Object.fromEntries(response.headers))});
    }

    if (url.pathname === "/api/openmeteo/hourly" || url.pathname === "/v1/openmeteo/hourly") {
      const built = buildOmHourlyUpstream(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      try { validateOpenMeteoRequest(built.upstreamUrl); } catch {
        return new Response(JSON.stringify({ok:false,error:'invalid-openmeteo-request'}),{status:400,headers:withCors({'content-type':'application/json'})});
      }
      const cacheKey = buildOmHourlyCacheKey(url, built.lats, built.lons, built.units);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: OM_HOURLY_TTL_SECONDS,
        staleSeconds: OM_HOURLY_STALE_SECONDS,
        fetchUpstream: async () => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
          try {
            const res = await fetch(built.upstreamUrl, { signal: ctrl.signal });
            const ct = res.headers.get("content-type") || "application/json; charset=utf-8";
            const body = await res.arrayBuffer();
            return new Response(body, { status: res.status, headers: { "content-type": ct } });
          } finally {
            clearTimeout(t);
          }
        },
      });
    }

    if (url.pathname === "/api/openmeteo/geocode" || url.pathname === "/v1/openmeteo/geocode") {
      const built = buildOpenMeteoGeocodeRequest(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildOpenMeteoGeocodeCacheKey(url, built),
        ttlSeconds: OM_GEOCODE_TTL_SECONDS,
        staleSeconds: OM_GEOCODE_STALE_SECONDS,
        fetchUpstream: async () => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
          try {
            const res = await fetch(built.upstreamUrl, {
              signal: ctrl.signal,
              headers: { accept: "application/json" },
            });
            const ct = res.headers.get("content-type") || "application/json; charset=utf-8";
            const body = await res.arrayBuffer();
            return new Response(body, { status: res.status, headers: { "content-type": ct } });
          } finally {
            clearTimeout(t);
          }
        },
      });
    }

    if (url.pathname === "/api/wind/vectors" || url.pathname === "/v1/wind/vectors") {
      const parsed = parseWindVectorRequest(url);
      if (!parsed.ok) {
        return new Response(JSON.stringify({ ok: false, error: parsed.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildWindVectorCacheKey(url, parsed.bbox, parsed.zoom, parsed.units),
        ttlSeconds: WIND_VECTOR_TTL_SECONDS,
        staleSeconds: WIND_VECTOR_STALE_SECONDS,
        fetchUpstream: () => fetchWindVectorsResponse(parsed),
      });
    }

    if (url.pathname === "/api/air-quality/hourly" || url.pathname === "/v1/air-quality/hourly") {
      const built = buildAirQualityHourlyUpstream(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildAirQualityHourlyCacheKey(url, built.lat, built.lon),
        ttlSeconds: AIR_QUALITY_TTL_SECONDS,
        staleSeconds: AIR_QUALITY_STALE_SECONDS,
        fetchUpstream: () => fetchAirQualityHourlyResponse(built),
      });
    }

    if (url.pathname === "/api/usgs/instantaneous" || url.pathname === "/v1/usgs/instantaneous") {
      const built = buildUsgsInstantaneousUpstream(url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildUsgsInstantaneousCacheKey(url),
        ttlSeconds: USGS_IV_TTL_SECONDS,
        staleSeconds: USGS_IV_STALE_SECONDS,
        fetchUpstream: () => fetchUsgsInstantaneousResponse(built),
      });
    }

    if (url.pathname === "/api/usgs/water-stations" || url.pathname === "/v1/usgs/water-stations") {
      const bbox = parseBboxFromUrl(url);
      if (!bbox) {
        return new Response(JSON.stringify({ ok: false, error: "valid west/south/east/north bbox is required; max area 2500 square degrees" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: buildUsgsWaterStationsCacheKey(url, bbox),
        ttlSeconds: USGS_WATER_STATIONS_TTL_SECONDS,
        staleSeconds: USGS_WATER_STATIONS_STALE_SECONDS,
        fetchUpstream: () => fetchUsgsWaterStationsResponse(url, bbox),
      });
    }

    if (url.pathname === "/api/space-weather/summary" || url.pathname === "/v1/space-weather/summary") {
      return swrFetchJson(request, ctx, {
        cacheKey: buildSpaceWeatherCacheKey(url),
        ttlSeconds: SPACE_WEATHER_TTL_SECONDS,
        staleSeconds: SPACE_WEATHER_STALE_SECONDS,
        fetchUpstream: () => fetchSpaceWeatherSummaryResponse(),
      });
    }

    if (url.pathname === "/api/nws/atmospheric-analysis" || url.pathname === "/v1/nws/atmospheric-analysis") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      const payload = await swrFetchObject(
        ctx,
        buildAtmosphericAnalysisCacheKey(url, lat, lon),
        ATMOSPHERIC_ANALYSIS_TTL_SECONDS,
        ATMOSPHERIC_ANALYSIS_STALE_SECONDS,
        () => buildAtmosphericAnalysisPayload(url, lat, lon),
      );
      return new Response(JSON.stringify(payload), {
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${ATMOSPHERIC_ANALYSIS_TTL_SECONDS}, stale-while-revalidate=${ATMOSPHERIC_ANALYSIS_STALE_SECONDS}`,
        }),
      });
    }

    if (url.pathname === "/api/nws/atmospheric-analysis/image" || url.pathname === "/v1/nws/atmospheric-analysis/image") {
      const product = atmosphericAnalysisProduct(url.searchParams.get("id"));
      if (!product) {
        return new Response(JSON.stringify({ ok: false, error: "unknown atmospheric analysis product" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      return swrFetchJson(request, ctx, {
        cacheKey: buildAtmosphericAnalysisImageCacheKey(url, product.id),
        ttlSeconds: ATMOSPHERIC_ANALYSIS_TTL_SECONDS,
        staleSeconds: ATMOSPHERIC_ANALYSIS_STALE_SECONDS,
        fetchUpstream: async () => {
          const upstream = await fetch(product.upstreamUrl, { headers: { "User-Agent": WEATHER_FALLBACK_USER_AGENT } });
          const contentType = upstream.headers.get("content-type") ?? "";
          if (!upstream.ok || !contentType.startsWith("image/")) {
            return new Response(JSON.stringify({ ok: false, error: "Atmospheric product image unavailable" }), {
              status: upstream.ok ? 502 : upstream.status,
              headers: { "content-type": "application/json; charset=utf-8" },
            });
          }
          return new Response(upstream.body, {
            status: 200,
            headers: {
              "content-type": contentType,
              "last-modified": upstream.headers.get("last-modified") ?? "",
              "x-omni-source": product.source,
            },
          });
        },
      });
    }

    if (url.pathname === "/api/nws/forecast" || url.pathname === "/v1/nws/forecast") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildNwsForecastCacheKey(url, lat, lon);
      const payload = await swrFetchObject(
        ctx,
        cacheKey,
        NWS_FORECAST_TTL_SECONDS,
        NWS_FORECAST_STALE_SECONDS,
        () => buildNwsForecastPeriodsPayload(lat, lon),
      );
      return new Response(JSON.stringify(payload), {
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${NWS_FORECAST_TTL_SECONDS}, stale-while-revalidate=${NWS_FORECAST_STALE_SECONDS}`,
        }),
      });
    }

    if (url.pathname === "/api/nws/desk" || url.pathname === "/v1/nws/desk") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildNwsDeskCacheKey(url, lat, lon);
      const payload = await swrFetchObject(ctx, cacheKey, NWS_DESK_TTL_SECONDS, NWS_DESK_STALE_SECONDS, () => buildNwsDeskPayload(lat, lon));
      return new Response(JSON.stringify(payload), {
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${NWS_DESK_TTL_SECONDS}, stale-while-revalidate=${NWS_DESK_STALE_SECONDS}`,
        }),
      });
    }

    if (url.pathname === "/api/nws/storm-reports" || url.pathname === "/v1/nws/storm-reports") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const hours = Math.max(1, Math.min(72, Math.round(Number(url.searchParams.get("hours") || "24"))));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildNwsStormReportsCacheKey(url, lat, lon, hours);
      const payload = await swrFetchObject(
        ctx,
        cacheKey,
        NWS_STORM_REPORTS_TTL_SECONDS,
        NWS_STORM_REPORTS_STALE_SECONDS,
        () => buildNwsStormReportsPayload(lat, lon, hours),
      );
      return new Response(JSON.stringify(payload), {
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${NWS_STORM_REPORTS_TTL_SECONDS}, stale-while-revalidate=${NWS_STORM_REPORTS_STALE_SECONDS}`,
        }),
      });
    }

    if (url.pathname === "/api/astro/location" || url.pathname === "/v1/astro/location") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const placeName = url.searchParams.get("placeName") || undefined;

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildAstroLocationCacheKey(url, lat, lon);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: ASTRO_TTL_SECONDS,
        staleSeconds: ASTRO_STALE_SECONDS,
        allowExpiredFallback: false,
        fetchUpstream: async () => {
          const hourly = [
            "temperature_2m",
            "dew_point_2m",
            "apparent_temperature",
            "relative_humidity_2m",
    "precipitation",
    "weather_code",
            "cloud_cover",
            "cloud_cover_low",
            "cloud_cover_mid",
            "cloud_cover_high",
            "visibility",
            "wind_speed_10m",
            "wind_gusts_10m",
            "wind_direction_10m",
            "precipitation",
            "weather_code",
          ].join(",");

          const daily = ["sunrise", "sunset"].join(",");
          const astroForecastDays = 4;

          const forecastUrl =
            `https://api.open-meteo.com/v1/forecast` +
            `?latitude=${encodeURIComponent(String(lat))}` +
            `&longitude=${encodeURIComponent(String(lon))}` +
            `&hourly=${encodeURIComponent(hourly)}` +
            `&current=${encodeURIComponent("cloud_cover,precipitation,weather_code")}` +
            `&daily=${encodeURIComponent(daily)}` +
            `&forecast_days=${astroForecastDays}` +
            `&wind_speed_unit=ms` +
            `&timezone=auto`;

          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);

          let forecastJson: any;
          try {
            const res = await fetch(forecastUrl, {
              signal: ctrl.signal,
              headers: { accept: "application/json" },
            });

            if (!res.ok) {
              const txt = await res.text().catch(() => "");
              return new Response(
                JSON.stringify({
                  ok: false,
                  error: "Astro forecast upstream error",
                  status: res.status,
                  body: txt.slice(0, 300),
                }),
                {
                  status: 502,
                  headers: { "content-type": "application/json; charset=utf-8" },
                },
              );
            }
            forecastJson = await res.json();
          } finally {
            clearTimeout(t);
          }

          const timezone = String(forecastJson?.timezone ?? "UTC");
          const utcOffsetSeconds =
            typeof forecastJson?.utc_offset_seconds === "number" ? forecastJson.utc_offset_seconds : 0;
          const offset = utcOffsetSecondsToIsoOffset(utcOffsetSeconds);

          const hourlyData = forecastJson?.hourly ?? {};
          const dailyData = forecastJson?.daily ?? {};

          const dayTimes: string[] = Array.isArray(dailyData.time) ? dailyData.time : [];
          if (!dayTimes.length) {
            return new Response(JSON.stringify({ ok: false, error: "Astro forecast missing daily.time" }), {
              status: 502,
              headers: { "content-type": "application/json; charset=utf-8" },
            });
          }

          const astroDates = dayTimes.slice(0, astroForecastDays);

          let moonDays;
          let sunDays;
          let aerosolSnapshot: AerosolSnapshot = { index: null, label: null, source: null };

          try {
            [moonDays, sunDays, aerosolSnapshot] = await Promise.all([
              Promise.all(astroDates.map((date) => fetchMoonDay(lat, lon, date, offset))),
              Promise.all(astroDates.map((date) => fetchSunDay(lat, lon, date, offset))),
              fetchAerosolSnapshot(lat, lon, timezone, env),
            ]);
          } catch (error: any) {
            return new Response(
              JSON.stringify({
                ok: false,
                error: "Astro upstream error",
                body: error?.message ?? String(error),
              }),
              {
                status: 502,
                headers: { "content-type": "application/json; charset=utf-8" },
              },
            );
          }

          const todayDate = astroDates[0];
          const tomorrowDate = astroDates[1] ?? astroDates[0];
          const moonToday = moonDays?.[0] ?? null;
          const moonTomorrow = moonDays?.[1] ?? moonDays?.[0] ?? null;
          const sunToday = sunDays?.[0] ?? null;
          const sunTomorrow = sunDays?.[1] ?? sunDays?.[0] ?? null;

          const siteLookup = lookupBortle(lat, lon);

          const payload: AstroLocationPayload = {
            ok: true,
            lat,
            lon,
            placeName,
            timezone,
            fetchedAt: new Date().toISOString(),
            sun: {
              todaySunrise: sunToday?.sunrise ?? dailyData.sunrise?.[0] ?? null,
              todaySunset: sunToday?.sunset ?? dailyData.sunset?.[0] ?? null,
              tomorrowSunrise: sunTomorrow?.sunrise ?? dailyData.sunrise?.[1] ?? dailyData.sunrise?.[0] ?? null,
              tomorrowSunset: sunTomorrow?.sunset ?? dailyData.sunset?.[1] ?? dailyData.sunset?.[0] ?? null,
            },
            twilight: {
              todayCivilDusk: sunToday?.civilDusk ?? null,
              todayNauticalDusk: sunToday?.nauticalDusk ?? null,
              todayAstronomicalDusk: sunToday?.astronomicalDusk ?? null,
              tomorrowCivilDawn: sunTomorrow?.civilDawn ?? null,
              tomorrowNauticalDawn: sunTomorrow?.nauticalDawn ?? null,
              tomorrowAstronomicalDawn: sunTomorrow?.astronomicalDawn ?? null,
            },
            moonDays: Array.isArray(moonDays) ? moonDays : [moonToday, moonTomorrow].filter(Boolean),
            sunDays: Array.isArray(sunDays) ? sunDays : [sunToday, sunTomorrow].filter(Boolean),
            hourly: {
              time: Array.isArray(hourlyData.time) ? hourlyData.time : [],
              temperatureC: Array.isArray(hourlyData.temperature_2m) ? hourlyData.temperature_2m : [],
              dewPointC: Array.isArray(hourlyData.dew_point_2m) ? hourlyData.dew_point_2m : [],
              apparentTemperatureC: Array.isArray(hourlyData.apparent_temperature) ? hourlyData.apparent_temperature : [],
              humidityPct: Array.isArray(hourlyData.relative_humidity_2m) ? hourlyData.relative_humidity_2m : [],
              cloudTotal: Array.isArray(hourlyData.cloud_cover) ? hourlyData.cloud_cover : [],
              cloudLow: Array.isArray(hourlyData.cloud_cover_low) ? hourlyData.cloud_cover_low : [],
              cloudMid: Array.isArray(hourlyData.cloud_cover_mid) ? hourlyData.cloud_cover_mid : [],
              cloudHigh: Array.isArray(hourlyData.cloud_cover_high) ? hourlyData.cloud_cover_high : [],
              visibilityM: Array.isArray(hourlyData.visibility) ? hourlyData.visibility : [],
              windMps: Array.isArray(hourlyData.wind_speed_10m) ? hourlyData.wind_speed_10m : [],
              gustMps: Array.isArray(hourlyData.wind_gusts_10m) ? hourlyData.wind_gusts_10m : [],
              windDirectionDeg: Array.isArray(hourlyData.wind_direction_10m) ? hourlyData.wind_direction_10m : [],
              precipitationMm: Array.isArray(hourlyData.precipitation) ? hourlyData.precipitation : [],
              weatherCode: Array.isArray(hourlyData.weather_code) ? hourlyData.weather_code : [],
            },
            current: {
              time: typeof forecastJson?.current?.time === "string" ? forecastJson.current.time : null,
              cloudTotal: typeof forecastJson?.current?.cloud_cover === "number" ? forecastJson.current.cloud_cover : null,
              precipitationMm: typeof forecastJson?.current?.precipitation === "number" ? forecastJson.current.precipitation : null,
              weatherCode: typeof forecastJson?.current?.weather_code === "number" ? forecastJson.current.weather_code : null,
            },
            site: {
              elevationM: Number.isFinite(Number(forecastJson?.elevation)) ? Number(forecastJson.elevation) : null,
              elevationSource: Number.isFinite(Number(forecastJson?.elevation)) ? "Open-Meteo forecast model grid elevation" : null,
              bortleClass: siteLookup.bortleClass,
              bortleLabel: siteLookup.bortleLabel,
              skyBrightness: siteLookup.skyBrightness,
            },
            aerosols: {
              index: aerosolSnapshot.index,
              label: aerosolSnapshot.label,
              source: aerosolSnapshot.source,
              basis: aerosolSnapshot.basis ?? null,
              observedAt: aerosolSnapshot.observedAt ?? null,
              airQualityIndex: aerosolSnapshot.airQualityIndex ?? null,
              airQualityLabel: aerosolSnapshot.airQualityLabel ?? null,
            },
            diagnostics: {
              moonSource: "metno sunrise 3.0",
              siteSource: siteLookup.source,
              aerosolSource: aerosolSnapshot.source,
            },
          };

          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/astro/inspect" || url.pathname === "/v1/astro/inspect") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const hourOffset = clampInt(Number(url.searchParams.get("hour") || "0"), 0, 47);

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildAstroInspectCacheKey(url, lat, lon, hourOffset);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: ASTRO_TTL_SECONDS,
        staleSeconds: ASTRO_STALE_SECONDS,
        allowExpiredFallback: false,
        fetchUpstream: async () => {
          const payload = await buildAstroInspectPayload({ lat, lon, hourOffset });
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/astro/skyscore-grid" || url.pathname === "/v1/astro/skyscore-grid") {
      const west = Number(url.searchParams.get("west"));
      const south = Number(url.searchParams.get("south"));
      const east = Number(url.searchParams.get("east"));
      const north = Number(url.searchParams.get("north"));
      const zoom = clampFloat(Number(url.searchParams.get("zoom") || "6"), 2, 12, 6);
      const hourOffset = clampInt(Number(url.searchParams.get("hour") || "0"), 0, 47);
      const width = clampInt(Number(url.searchParams.get("w") || "160"), 64, 256);
      const height = clampInt(Number(url.searchParams.get("h") || "160"), 64, 256);
      const includePoints = url.searchParams.get("includePoints") === "1";
      const mode = parseSkyGridMode(url.searchParams.get("mode"));
      const density = parseSkyGridDensity(url.searchParams.get("density"));
      const centerLat = safeNum(url.searchParams.get("centerLat"));
      const centerLon = safeNum(url.searchParams.get("centerLon"));

      if (![west, south, east, north].every(Number.isFinite) || east <= west || north <= south) {
        return new Response(JSON.stringify({ ok: false, error: "valid west/south/east/north bounds are required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildSkyScoreGridCacheKey(url);

      const response = await swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: ASTRO_TTL_SECONDS,
        staleSeconds: ASTRO_STALE_SECONDS,
        allowExpiredFallback: false,
        fetchUpstream: async () => {
          const payload = await buildSkyScoreGridPayload({
            bounds: { west, south, east, north },
            zoom,
            hourOffset,
            width,
            height,
            includePoints,
            mode,
            density,
            centerLat,
            centerLon,
          });

          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
      return protectLegacySkyGrid(response, url.searchParams.get('integrity') === '1');
    }

    if (url.pathname.startsWith("/v1/radar/rainviewer/tiles/")) {
      const built = await buildRainViewerTileRequest(env, url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (env.RADAR_ASSETS && built.ownedObjectKey) {
        const ownedObject = await env.RADAR_ASSETS.get(built.ownedObjectKey);
        if (ownedObject?.body) {
          return new Response(ownedObject.body, {
            status: 200,
            headers: withCors({
              "content-type": ownedObject.httpMetadata?.contentType || "image/png",
              "cache-control": ownedObject.httpMetadata?.cacheControl || "public, max-age=120, stale-while-revalidate=600",
              "x-omni-radar-source": "r2-owned",
            }),
          });
      }
    }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: RADAR_TILE_TTL_SECONDS,
        staleSeconds: RADAR_TILE_STALE_SECONDS,
        fetchUpstream: async () => {
          if (env.DB && isRadarD1WriteEnabled(env) && isRadarSiteActivityTrackingEnabled(env)) {
            ctx.waitUntil(recordRadarSiteActivity(env.DB as any, (url.searchParams.get("radar") || "").trim().toUpperCase().replace(/^K/, "")));
          }
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: RADAR_TILE_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const body = await res.arrayBuffer();
          return new Response(body, {
            status: res.status,
            headers: { "content-type": "image/png" },
          });
        },
      });
    }

    if (url.pathname.startsWith("/v1/radar/iem/ridge/tiles/")) {
      const built = buildIemRidgeTileRequest(env, url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      if (isRadarR2LocalTileCacheEnabled(env) && env.RADAR_ASSETS && built.ownedObjectKey) {
        const ownedObject = await env.RADAR_ASSETS.get(built.ownedObjectKey);
        if (ownedObject?.body) {
          return new Response(ownedObject.body, {
            status: 200,
            headers: withCors({
              "content-type": ownedObject.httpMetadata?.contentType || "image/png",
              "cache-control": ownedObject.httpMetadata?.cacheControl || "public, max-age=120, stale-while-revalidate=600",
              "x-omni-radar-source": "r2-owned-local",
            }),
          });
        }
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: RADAR_TILE_TTL_SECONDS,
        staleSeconds: RADAR_TILE_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: RADAR_TILE_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const body = await res.arrayBuffer();
          return new Response(body, {
            status: res.status,
            headers: { "content-type": "image/png" },
          });
        },
      });
    }

    if (url.pathname === "/v1/radar/wms") {
      const built = buildRadarWmsRequest({ env, url, version: "v1" });
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: WMS_TTL_SECONDS,
        staleSeconds: WMS_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: WMS_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const ct = res.headers.get("content-type") || "image/png";
          const body = await res.arrayBuffer();
          return new Response(body, { status: res.status, headers: { "content-type": ct } });
        },
      });
    }

    if (url.pathname === "/v2/radar/wms") {
      const built = buildRadarWmsRequest({ env, url, version: "v2" });
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: WMS_TTL_SECONDS,
        staleSeconds: WMS_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: WMS_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const ct = res.headers.get("content-type") || "image/png";
          const body = await res.arrayBuffer();
          return new Response(body, { status: res.status, headers: { "content-type": ct } });
        },
      });
    }

    if (url.pathname === "/api/global/capabilities" || url.pathname === "/v1/global/capabilities") {
      const payload = buildGlobalCapabilitiesPayload();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=900, stale-while-revalidate=3600",
        }),
      });
    }

    if (url.pathname.startsWith("/v1/radar/iem/mosaic/tiles/")) {
      const built = buildIemMosaicTileRequest(env, url);
      if (!built.ok) {
        return new Response(JSON.stringify({ ok: false, error: built.error }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      return swrFetchJson(request, ctx, {
        cacheKey: built.cacheKey,
        ttlSeconds: RADAR_TILE_TTL_SECONDS,
        staleSeconds: RADAR_TILE_STALE_SECONDS,
        fetchUpstream: async () => {
          const res = await fetch(
            built.upstreamUrl,
            {
              cf: { cacheEverything: true, cacheTtl: RADAR_TILE_TTL_SECONDS },
              headers: { "User-Agent": "omniwx-worker/1.0" },
            } as any,
          );

          const body = await res.arrayBuffer();
          return new Response(body, {
            status: res.status,
            headers: { "content-type": "image/png" },
          });
        },
      });
    }

    if (url.pathname === "/api/lightning/opc" || url.pathname === "/v1/lightning/opc") {
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/lightning/opc";
      cacheKeyUrl.search = "";
      cacheKeyUrl.searchParams.set("v", LIGHTNING_OPC_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: LIGHTNING_OPC_TTL_SECONDS,
        staleSeconds: LIGHTNING_OPC_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildOpcLightningPayload();
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/lightning/opc/geojson" || url.pathname === "/v1/lightning/opc/geojson") {
      const params = parseOpcLightningGeoJsonParams(url);
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/lightning/opc/geojson";
      cacheKeyUrl.search = "";
      cacheKeyUrl.searchParams.set("v", LIGHTNING_OPC_VERSION);
      cacheKeyUrl.searchParams.set("window", String(params.minutes));
      cacheKeyUrl.searchParams.set("bin", String(Math.round(params.binDegrees * 100)));
      cacheKeyUrl.searchParams.set("threshold", String(Math.round(params.threshold)));
      cacheKeyUrl.searchParams.set("max", String(Math.round(params.maxFeatures)));
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: LIGHTNING_OPC_TTL_SECONDS,
        staleSeconds: LIGHTNING_OPC_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildOpcLightningGeoJsonPayload(url);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/geo+json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/marine/sources" || url.pathname === "/v1/marine/sources") {
      const payload = buildMarineSourcesPayload();
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: withCors({
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=900, stale-while-revalidate=3600",
        }),
      });
    }

    if (url.pathname === "/api/aviation/overlays" || url.pathname === "/v1/aviation/overlays") {
      const regionParam = String(url.searchParams.get("region") ?? "north-america").toLowerCase();
      const region: AviationOverlayRegion = regionParam === "north-america" ? "north-america" : "north-america";
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/aviation/overlays";
      cacheKeyUrl.search = "";
      cacheKeyUrl.searchParams.set("region", region);
      cacheKeyUrl.searchParams.set("v", AVIATION_OVERLAYS_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: AVIATION_OVERLAYS_TTL_SECONDS,
        staleSeconds: AVIATION_OVERLAYS_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildAviationOverlaysPayload(region);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/alerts/global" || url.pathname === "/v1/alerts/global") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const units = parseUnits(url.searchParams.get("units"));

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/alerts/global";
      cacheKeyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
      cacheKeyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
      cacheKeyUrl.searchParams.set("units", units);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: GLOBAL_ALERTS_TTL_SECONDS,
        staleSeconds: GLOBAL_ALERTS_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildGlobalAlertsPayload(lat, lon, units);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/marine/conditions" || url.pathname === "/v1/marine/conditions") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/marine/conditions";
      cacheKeyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
      cacheKeyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: MARINE_CONDITIONS_TTL_SECONDS,
        staleSeconds: MARINE_CONDITIONS_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildMarineConditionsPayload(lat, lon);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/marine/forecast" || url.pathname === "/v1/marine/forecast") {
      const lat = Number(url.searchParams.get("lat")?.trim() || NaN);
      const lon = Number(url.searchParams.get("lon")?.trim() || NaN);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon must be valid coordinates" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const provider = configuredMarineForecastProvider(env);
      // This route ships disabled. A commercial provider, its Worker secret,
      // and a fail-closed rate limiter are all required before any traffic flows.
      if (!provider || !env.MARINE_FORECAST_LIMITER) {
        return new Response(JSON.stringify({ ok: false, error: "marine-forecast-not-enabled" }), {
          status: 503,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const limit = await checkRateLimit(env.MARINE_FORECAST_LIMITER, requestRateLimitSubject(request, "marine-forecast"), {
        retryAfterSeconds: 60,
      });
      if (!limit.allowed) {
        return new Response(JSON.stringify({ ok: false, error: "marine-forecast-rate-limited" }), {
          status: 429,
          headers: withCors({ "content-type": "application/json", "retry-after": String(limit.retryAfterSeconds ?? 60) }),
        });
      }

      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/marine/forecast";
      cacheKeyUrl.searchParams.set("provider", provider);
      cacheKeyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.01)));
      cacheKeyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.01)));
      cacheKeyUrl.searchParams.set("v", MARINE_FORECAST_CACHE_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: MARINE_FORECAST_TTL_SECONDS,
        staleSeconds: MARINE_FORECAST_STALE_SECONDS,
        fetchUpstream: async () => {
          const response = await fetchOpenMeteoMarineForecast(env, { lat, lon });
          if (!response.ok) return response;
          const payload = await response.json();
          return new Response(JSON.stringify({
            ok: true,
            provider,
            requestedPoint: { lat, lon },
            fetchedAt: response.headers.get("x-omni-fetched-at"),
            sourceUpdatedAt: null,
            payload,
          }), { headers: { "content-type": "application/json; charset=utf-8" } });
        },
      });
    }

    if (url.pathname === "/api/marine/areas" || url.pathname === "/v1/marine/areas") {
      const west = Number(url.searchParams.get("west"));
      const south = Number(url.searchParams.get("south"));
      const east = Number(url.searchParams.get("east"));
      const north = Number(url.searchParams.get("north"));
      const zoom = clampFloat(Number(url.searchParams.get("zoom") ?? "3"), 0, 18, 3);
      const includeContext =
        url.searchParams.get("includeContext") === "1" ||
        url.searchParams.get("includeMetareas") === "1" ||
        url.searchParams.get("context") === "1";

      if (![west, south, east, north].every(Number.isFinite)) {
        return new Response(JSON.stringify({ ok: false, error: "west, south, east, and north are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const viewport = {
        west: clampFloat(west, -180, 180, -180),
        south: clampFloat(south, -90, 90, -90),
        east: clampFloat(east, -180, 180, 180),
        north: clampFloat(north, -90, 90, 90),
      };
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/marine/areas";
      cacheKeyUrl.searchParams.set("west", String(roundCoordKey(viewport.west, 2)));
      cacheKeyUrl.searchParams.set("south", String(roundCoordKey(viewport.south, 2)));
      cacheKeyUrl.searchParams.set("east", String(roundCoordKey(viewport.east, 2)));
      cacheKeyUrl.searchParams.set("north", String(roundCoordKey(viewport.north, 2)));
      cacheKeyUrl.searchParams.set("zoom", String(Math.floor(zoom)));
      cacheKeyUrl.searchParams.set("context", includeContext ? "1" : "0");
      cacheKeyUrl.searchParams.set("v", MARINE_AREAS_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: MARINE_AREAS_TTL_SECONDS,
        staleSeconds: MARINE_AREAS_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildMarineAreasPayload(viewport, zoom, includeContext);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/marine/official-forecast" || url.pathname === "/v1/marine/official-forecast") {
      const id = String(url.searchParams.get("id") ?? "").trim().toLowerCase();
      if (!id) {
        return new Response(JSON.stringify({ ok: false, error: "id is required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }
      if (!findGlobalMarineArea(id)) {
        return new Response(JSON.stringify({ ok: false, error: "Unknown marine area" }), {
          status: 404,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/marine/official-forecast";
      cacheKeyUrl.search = "";
      cacheKeyUrl.searchParams.set("id", id);
      cacheKeyUrl.searchParams.set("v", MARINE_OFFICIAL_FORECAST_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: MARINE_OFFICIAL_FORECAST_TTL_SECONDS,
        staleSeconds: MARINE_OFFICIAL_FORECAST_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildMarineOfficialForecastPayload(id);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (
      url.pathname === "/api/marine/extremes" ||
      url.pathname === "/v1/marine/extremes" ||
      url.pathname === "/marine-extremes"
    ) {
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/marine/extremes/v1";
      cacheKeyUrl.search = "";
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: MARINE_EXTREMES_TTL_SECONDS,
        staleSeconds: MARINE_EXTREMES_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildMarineExtremesPayload();
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/fire/hotspots" || url.pathname === "/v1/fire/hotspots") {
      const west = Number(url.searchParams.get("west"));
      const south = Number(url.searchParams.get("south"));
      const east = Number(url.searchParams.get("east"));
      const north = Number(url.searchParams.get("north"));
      const dayRange = clampInt(Number(url.searchParams.get("days") ?? "1"), 1, 5);

      if (![west, south, east, north].every(Number.isFinite)) {
        return new Response(JSON.stringify({ ok: false, error: "west, south, east, and north are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const safeWest = clampFloat(west, -180, 180, -180);
      const safeSouth = clampFloat(south, -90, 90, -90);
      const safeEast = clampFloat(east, -180, 180, 180);
      const safeNorth = clampFloat(north, -90, 90, 90);
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/api/fire/hotspots";
      cacheKeyUrl.searchParams.set("west", String(roundCoordKey(safeWest, 0.1)));
      cacheKeyUrl.searchParams.set("south", String(roundCoordKey(safeSouth, 0.1)));
      cacheKeyUrl.searchParams.set("east", String(roundCoordKey(safeEast, 0.1)));
      cacheKeyUrl.searchParams.set("north", String(roundCoordKey(safeNorth, 0.1)));
      cacheKeyUrl.searchParams.set("days", String(dayRange));
      cacheKeyUrl.searchParams.set("v", FIRE_HOTSPOTS_CACHE_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: FIRE_HOTSPOTS_TTL_SECONDS,
        staleSeconds: FIRE_HOTSPOTS_STALE_SECONDS,
        fetchUpstream: async () => {
          const payload = await buildFireHotspotsPayload({
            env,
            west: safeWest,
            south: safeSouth,
            east: safeEast,
            north: safeNorth,
            dayRange,
          });
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/current") {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const units = parseUnits(url.searchParams.get("units"));

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  const latKey = roundCoordKey(lat, 0.02);
  const lonKey = roundCoordKey(lon, 0.02);

  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = "/__cache__/api/current";
  cacheKeyUrl.searchParams.set("integrity", "1");
  cacheKeyUrl.searchParams.set("lat", String(latKey));
  cacheKeyUrl.searchParams.set("lon", String(lonKey));
  cacheKeyUrl.searchParams.set("units", units);

  const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });
  const upstream = toOpenMeteoUrlCurrentSingle(lat, lon, units);
  const fallbackUpstream = toOpenMeteoUrlCurrentFallback(lat, lon, units);

  return swrFetchJson(request, ctx, {
    cacheKey,
    ttlSeconds: CURRENT_TTL_SECONDS,
    staleSeconds: CURRENT_STALE_SECONDS,
    fetchUpstream: () => fetchCurrentResponseForLocation(lat, lon, units),
  });
}

    if (url.pathname === "/api/current/batch") {
  const units = parseUnits(url.searchParams.get("units"));
  const lats = normalizeCommaList(url.searchParams.get("lat"), 40);
  const lons = normalizeCommaList(url.searchParams.get("lon"), 40);

  if (!lats.length || !lons.length || lats.length !== lons.length) {
    return new Response(JSON.stringify({ ok: false, error: "latitude and longitude lists must be provided and have equal length" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  const parsedPoints = lats.map((latRaw, idx) => ({
    lat: Number(latRaw),
    lon: Number(lons[idx]),
  }));

  if (parsedPoints.some((point) => !Number.isFinite(point.lat) || !Number.isFinite(point.lon))) {
    return new Response(JSON.stringify({ ok: false, error: "all lat/lon values must be valid numbers" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  const cacheKeyUrl = new URL(request.url);
  cacheKeyUrl.pathname = "/__cache__/api/current/batch";
  cacheKeyUrl.search = "";
  cacheKeyUrl.searchParams.set("integrity", "1");
  cacheKeyUrl.searchParams.set("lat", parsedPoints.map((point) => String(roundCoordKey(point.lat, 0.05))).join(","));
  cacheKeyUrl.searchParams.set("lon", parsedPoints.map((point) => String(roundCoordKey(point.lon, 0.05))).join(","));
  cacheKeyUrl.searchParams.set("units", units);

  const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });
  const upstream = toOpenMeteoUrlCurrentFallbackMulti(lats, lons, units);

  return swrFetchJson(request, ctx, {
    cacheKey,
    ttlSeconds: CURRENT_TTL_SECONDS,
    staleSeconds: CURRENT_STALE_SECONDS,
    fetchUpstream: async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
      try {
        const res = await fetch(upstream, { signal: ctrl.signal });
        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          return new Response(
            JSON.stringify({ ok: false, error: "Current batch upstream error", status: res.status, body: txt.slice(0, 200) }),
            { status: res.status, headers: { "content-type": "application/json; charset=utf-8" } },
          );
        }

        const json = await res.json<any>();
        const rows = Array.isArray(json) ? json : [json];
        const items: CurrentBatchItem[] = parsedPoints.map((point, idx) => ({
          lat: point.lat,
          lon: point.lon,
          current:
            currentFromHourlyPayload((rows[idx] as OpenMeteoHourlyFallbackResponse | undefined)?.hourly, units) ??
            {
              ok: true,
              source: "open-meteo",
              time: null,
              units,
              temp: null,
              feels: null,
              dewPoint: null,
              humidityPct: null,
              cloudCoverPct: null,
              wind: null,
              windGust: null,
              windDir: null,
              pressureMb: null,
              weatherCode: null,
            },
        }));

        const payload: CurrentBatchResponse = {
          ok: true,
          units,
          items,
        };

        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "X-Omni-Weather-Provider": "open-meteo",
          },
        });
      } finally {
        clearTimeout(t);
      }
    },
  });
}

    if (url.pathname === "/api/home/favorites-preview") {
  const units = parseUnits(url.searchParams.get("units"));
  const lats = normalizeCommaList(url.searchParams.get("lat"), 40);
  const lons = normalizeCommaList(url.searchParams.get("lon"), 40);

  if (!lats.length || !lons.length || lats.length !== lons.length) {
    return new Response(JSON.stringify({ ok: false, error: "latitude and longitude lists must be provided and have equal length" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  const parsedPoints = lats.map((latRaw, idx) => ({
    lat: Number(latRaw),
    lon: Number(lons[idx]),
  }));

  if (parsedPoints.some((point) => !Number.isFinite(point.lat) || !Number.isFinite(point.lon))) {
    return new Response(JSON.stringify({ ok: false, error: "all lat/lon values must be valid numbers" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  return swrFetchJson(request, ctx, {
    cacheKey: buildFavoritePreviewBatchCacheKey(url, lats, lons, units),
    ttlSeconds: 10 * 60,
    staleSeconds: 60 * 60,
    fetchUpstream: async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
      try {
        const res = await fetch(buildFavoritePreviewBatchUpstream(lats, lons, units), { signal: ctrl.signal });
        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          return new Response(
            JSON.stringify({ ok: false, error: "Favorites preview upstream error", status: res.status, body: txt.slice(0, 200) }),
            { status: res.status, headers: { "content-type": "application/json; charset=utf-8" } },
          );
        }

        const json = await res.json<any>();
        const rows = Array.isArray(json) ? json : Array.isArray(json?.results) ? json.results : [json];
        const items: FavoritePreviewBatchItem[] = parsedPoints.map((point, idx) => {
          const row = rows[idx] ?? {};
          const hourly = row?.hourly ?? {};
          const daily = row?.daily ?? {};
          return {
            lat: point.lat,
            lon: point.lon,
            hourlyTime: Array.isArray(hourly?.time) ? hourly.time.map((value: any) => String(value)) : [],
            hourlyWeatherCode: Array.isArray(hourly?.weather_code)
              ? hourly.weather_code.map((value: any) => safeNum(value))
              : [],
            dailyWeatherCode: safeNum(daily?.weather_code?.[0]),
            hi: safeNum(daily?.temperature_2m_max?.[0]),
            lo: safeNum(daily?.temperature_2m_min?.[0]),
          };
        });

        const payload: FavoritePreviewBatchResponse = {
          ok: true,
          units,
          items,
        };

        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "X-Omni-Weather-Provider": "open-meteo",
          },
        });
      } finally {
        clearTimeout(t);
      }
    },
  });
}

    if (url.pathname === "/api/home/summary") {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const units = parseUnits(url.searchParams.get("units"));
  const daysRaw = Number(url.searchParams.get("days") ?? "15");
  const requestedModel = (url.searchParams.get("model") ?? "best_match").trim().toLowerCase();
  const days =
    requestedModel === "dwd_icon"
      ? Math.max(1, Math.min(7, Number.isFinite(daysRaw) ? Math.round(daysRaw) : 15))
      : requestedModel === "ecmwf"
        ? Math.max(1, Math.min(15, Number.isFinite(daysRaw) ? Math.round(daysRaw) : 15))
        : Math.max(1, Math.min(16, Number.isFinite(daysRaw) ? Math.round(daysRaw) : 15));

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
      status: 400,
      headers: withCors({ "content-type": "application/json; charset=utf-8" }),
    });
  }

  return swrFetchJson(request, ctx, {
    cacheKey: buildHomeSummaryCacheKey(url, lat, lon, units, days, requestedModel),
    ttlSeconds: 4 * 60,
    staleSeconds: 30 * 60,
    fetchUpstream: async () => {
      const currentRes = await fetchCurrentResponseForLocation(lat, lon, units);

      const forecastRequestUrl = new URL("https://omniwx.internal/api/openmeteo/hourly");
      forecastRequestUrl.searchParams.set("lat", String(Number(lat.toFixed(3))));
      forecastRequestUrl.searchParams.set("lon", String(Number(lon.toFixed(3))));
      forecastRequestUrl.searchParams.set(
        "daily",
        [
          "temperature_2m_max",
          "temperature_2m_min",
          "apparent_temperature_max",
          "apparent_temperature_min",
          "precipitation_probability_max",
          "wind_gusts_10m_max",
          "wind_speed_10m_max",
          "wind_direction_10m_dominant",
          "cloud_cover_mean",
          "dew_point_2m_max",
          "weather_code",
          "sunrise",
          "sunset",
          "daylight_duration",
          "sunshine_duration",
          "uv_index_max",
        ].join(","),
      );
      forecastRequestUrl.searchParams.set(
        "hourly",
        [
          "temperature_2m",
          "apparent_temperature",
          "dew_point_2m",
          "relative_humidity_2m",
    "precipitation",
    "weather_code",
          "cloud_cover",
          "precipitation_probability",
          "visibility",
          "pressure_msl",
          "wind_speed_10m",
          "wind_gusts_10m",
          "wind_direction_10m",
          "weather_code",
          "uv_index",
        ].join(","),
      );
      forecastRequestUrl.searchParams.set("forecast_days", String(days));
      forecastRequestUrl.searchParams.set("timezone", "auto");
      forecastRequestUrl.searchParams.set("units", units);
      if (requestedModel !== "best_match") {
        forecastRequestUrl.searchParams.set("model", requestedModel);
      }
      const builtForecast = buildOmHourlyUpstream(forecastRequestUrl);
      if (!builtForecast.ok) {
        return new Response(JSON.stringify({ ok: false, error: builtForecast.error }), {
          status: 400,
          headers: { "content-type": "application/json; charset=utf-8" },
        });
      }

      const aqForecastHours = Math.min(168, Math.max(24, days * 24));
      const airQualityRequestUrl = new URL("https://omniwx.internal/api/air-quality/hourly");
      airQualityRequestUrl.searchParams.set("lat", String(Number(lat.toFixed(3))));
      airQualityRequestUrl.searchParams.set("lon", String(Number(lon.toFixed(3))));
      airQualityRequestUrl.searchParams.set("timezone", "auto");
      airQualityRequestUrl.searchParams.set("forecast_hours", String(aqForecastHours));
      const builtAirQuality = buildAirQualityHourlyUpstream(airQualityRequestUrl);
      if (!builtAirQuality.ok) {
        return new Response(JSON.stringify({ ok: false, error: builtAirQuality.error }), {
          status: 400,
          headers: { "content-type": "application/json; charset=utf-8" },
        });
      }

      // Share the forecast cache with the hourly endpoint. The home-card cache
      // is intentionally short-lived, but a provider throttle must not force a
      // fresh Open-Meteo request while a recent forecast remains available.
      const forecastCacheRequestUrl = new URL(request.url);
      forecastCacheRequestUrl.pathname = "/api/openmeteo/hourly";
      forecastCacheRequestUrl.search = forecastRequestUrl.search;
      const forecastCacheKey = buildOmHourlyCacheKey(
        forecastCacheRequestUrl,
        builtForecast.lats,
        builtForecast.lons,
        builtForecast.units,
      );

      const [forecastRes, airQualityRes] = await Promise.all([
        swrFetchJson(new Request(forecastCacheRequestUrl.toString()), ctx, {
          cacheKey: forecastCacheKey,
          ttlSeconds: OM_HOURLY_TTL_SECONDS,
          staleSeconds: OM_HOURLY_STALE_SECONDS,
          fetchUpstream: async () => {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), OPEN_METEO_TIMEOUT_MS);
            try {
              return await fetch(builtForecast.upstreamUrl, {
                signal: ctrl.signal,
                headers: { accept: "application/json" },
              });
            } finally {
              clearTimeout(t);
            }
          },
        }),
        fetchAirQualityHourlyResponse(builtAirQuality),
      ]);

      if (!currentRes.ok) {
        const retryAfter = currentRes.headers.get("retry-after");
        return new Response(
          JSON.stringify({ ok: false, error: "Home summary current failed", status: currentRes.status }),
          {
            status: currentRes.status,
            headers: {
              "content-type": "application/json; charset=utf-8",
              ...(retryAfter ? { "retry-after": retryAfter } : {}),
            },
          },
        );
      }

      if (!forecastRes.ok) {
        const retryAfter = forecastRes.headers.get("retry-after");
        return new Response(
          JSON.stringify({ ok: false, error: "Home summary forecast failed", status: forecastRes.status }),
          {
            status: forecastRes.status,
            headers: {
              "content-type": "application/json; charset=utf-8",
              ...(retryAfter ? { "retry-after": retryAfter } : {}),
            },
          },
        );
      }

      const payload: HomeSummaryBundleResponse = {
        ok: true,
        current: await currentRes.json<any>(),
        forecast: await forecastRes.json<any>(),
        airQuality: airQualityRes.ok ? await airQualityRes.json<any>() : null,
      };

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    },
  });
}

    if (url.pathname === "/land-extremes") {
      const unit: Unit = url.searchParams.get("unit") === "C" ? "C" : "F";

      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/land-extremes";
      cacheKeyUrl.search = ""; // Unknown client parameters must not fragment the fixed dataset.
      cacheKeyUrl.searchParams.set("unit", unit);
      cacheKeyUrl.searchParams.set("v", LAND_EXTREMES_POINTS_VERSION);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: LAND_TTL_SECONDS,
        staleSeconds: LAND_STALE_SECONDS,
        fetchUpstream: async () => {
          const fetchedAtIso = new Date().toISOString();
          const pts = landExtremePoints();
          const chunks = chunk(pts, OPEN_METEO_BATCH_SIZE);

          const rows: Array<
            LandPoint & {
              t: number | null;
              wind: number | null;
              gust: number | null;
              precip: number | null;
              time: string | null;
            }
          > = [];

          const batchResults = await mapLimit(chunks, LAND_OPEN_METEO_CONCURRENCY, (c) =>
            fetchOpenMeteoCurrentBatch(c, unit),
          );

          for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
            const c = chunks[chunkIndex];
            const results = batchResults[chunkIndex] ?? [];
            for (let i = 0; i < c.length; i++) {
              const r = results[i] ?? { current: null, updatedAtIso: null };
              rows.push({
                ...c[i],
                t: r.current?.temperature_2m ?? null,
                wind: r.current?.wind_speed_10m ?? null,
                gust: r.current?.wind_gusts_10m ?? null,
                precip: r.current?.precipitation ?? null,
                time: r.updatedAtIso,
              });
            }
          }

          const validRows = rows.filter((r) => r.t != null || r.wind != null || r.gust != null || r.precip != null).length;
          if (validRows === 0 && rows.length > 0) {
            return new Response(
              JSON.stringify({
                ok: false,
                error: "Open-Meteo returned no usable current weather for land extremes",
                meta: {
                  pointsTotal: rows.length,
                  fetchedAtIso,
                  source: "open-meteo",
                  pointsVersion: LAND_EXTREMES_POINTS_VERSION,
                },
              }),
              {
                status: 502,
                headers: { "content-type": "application/json; charset=utf-8" },
              },
            );
          }

          const { heroes, groups, updatedAt } = buildLandExtremes(unit, rows);
          const pointsUs = rows.filter((r) => r.badge !== "Global").length;
          const pointsGlobal = rows.filter((r) => r.badge === "Global").length;
          const pointsScan = rows.filter((r) => r.group === "scan").length;
          const pointsCurated = rows.length - pointsScan;

          const payload: LandExtremesResponse = {
            ok: true,
            unit,
            updatedAt,
            heroes,
            groups,
            meta: {
              pointsTotal: rows.length,
              pointsUs,
              pointsGlobal,
              pointsScan,
              pointsCurated,
              fetchedAtIso,
              source: "open-meteo",
              ttlSeconds: LAND_TTL_SECONDS,
              pointsVersion: LAND_EXTREMES_POINTS_VERSION,
            },
          };

          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/mars-insight" || url.pathname === "/api/mars/insight") {
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.pathname = "/__cache__/mars-insight";
      cacheKeyUrl.searchParams.set("v", "insight-archive-v1");
      return swrFetchJson(request, ctx, {
        cacheKey: new Request(cacheKeyUrl.toString(), { method: "GET" }),
        ttlSeconds: 86400,
        staleSeconds: 86400 * 30,
        fetchUpstream: async () => {
          const payload = await fetchMarsInsightWeather(env);
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/almanac/climo" || url.pathname === "/v1/almanac/climo") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildAlmanacCacheKey(url, lat, lon);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: ALMANAC_TTL_SECONDS,
        staleSeconds: ALMANAC_STALE_SECONDS,
        fetchUpstream: async () => {
          let noaaFallbackReason: string | null = null;

          try {
            const normalsStation = await findNearestNormalsStationForWorker(env, lat, lon);
            const { normals, precipMonthlyIn } = await fetchMonthlyNormalsForWorker(env, normalsStation.id);
            if (!hasUsableMonthlyNormalsForWorker(normals)) {
              throw new Error("NOAA normals did not return enough temperature coverage");
            }

            return new Response(
              JSON.stringify({
                station: {
                  id: normalsStation.id,
                  name: normalsStation.name ?? null,
                  latitude: normalsStation.latitude ?? null,
                  longitude: normalsStation.longitude ?? null,
                  elevation: normalsStation.elevation ?? null,
                },
                normals,
                precipMonthlyIn,
                source: "noaa_cdo_normal_mly",
                fetchedAtIso: new Date().toISOString(),
              }),
              {
                status: 200,
                headers: { "content-type": "application/json; charset=utf-8" },
              },
            );
          } catch (err: any) {
            noaaFallbackReason = err instanceof Error ? err.message : String(err ?? "unknown NOAA almanac failure");
          }

          const fallback = await fetchMonthlyNormalsFromOpenMeteoArchive(lat, lon);
          return new Response(
            JSON.stringify({
              station: {
                id: fallback.station.id,
                name: fallback.station.name,
                latitude: fallback.station.latitude,
                longitude: fallback.station.longitude,
                elevation: fallback.station.elevation ?? null,
              },
              normals: fallback.normals,
              precipMonthlyIn: fallback.precipMonthlyIn,
              source: "open_meteo_archive_normals",
              fetchedAtIso: new Date().toISOString(),
              diagnostics: {
                ...fallback.diagnostics,
                fallbackFrom: "noaa_cdo_normal_mly",
                fallbackReason: noaaFallbackReason,
              },
            }),
            {
              status: 200,
              headers: { "content-type": "application/json; charset=utf-8" },
            },
          );
        },
      });
    }

    if (url.pathname === "/api/almanac/prior-year" || url.pathname === "/v1/almanac/prior-year") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const priorYear = new Date().getFullYear() - 1;
      const keyUrl = new URL(url.toString());
      keyUrl.pathname = "/__cache__/almanac/prior-year/v1";
      keyUrl.searchParams.set("lat", String(roundCoordKey(lat, 0.05)));
      keyUrl.searchParams.set("lon", String(roundCoordKey(lon, 0.05)));
      const cacheKey = new Request(keyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: ALMANAC_TTL_SECONDS,
        staleSeconds: ALMANAC_STALE_SECONDS,
        fetchUpstream: async () => {
          const lastYear = await fetchPriorYearSeriesFromOpenMeteo(lat, lon, priorYear);
          return new Response(
            JSON.stringify({
              lastYear,
              fetchedAtIso: new Date().toISOString(),
              diagnostics: {
                priorYear,
                source: "open_meteo_archive",
              },
            }),
            {
              status: 200,
              headers: { "content-type": "application/json; charset=utf-8" },
            },
          );
        },
      });
    }

    if (url.pathname === "/api/fire/restrictions/unit") {
      const region = (url.searchParams.get("region") ?? "").trim();
      const slug = (url.searchParams.get("slug") ?? "").trim();
      const forestName = (url.searchParams.get("name") ?? "").trim();

      if (!region || !slug || !forestName) {
        return new Response(JSON.stringify({ ok: false, error: "region, slug, and name are required" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const record = await fetchForestRestrictionRecordCached(ctx, {
        name: forestName,
        region,
        slug,
      }).catch((err: any) => ({
        ok: false,
        error: err instanceof Error ? err.message : String(err ?? "unknown error"),
      }));

      return new Response(JSON.stringify(record), {
        status: 200,
        headers: withCors({ "content-type": "application/json; charset=utf-8" }),
      });
    }

    if (url.pathname === "/api/fire/restrictions/geojson") {
      const west = Number(url.searchParams.get("west"));
      const south = Number(url.searchParams.get("south"));
      const east = Number(url.searchParams.get("east"));
      const north = Number(url.searchParams.get("north"));
      const zoom = Number(url.searchParams.get("zoom") ?? "6");

      if (![west, south, east, north].every(Number.isFinite)) {
        return new Response(JSON.stringify({ ok: false, error: "west, south, east, and north are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const keyUrl = new URL(url.toString());
      keyUrl.pathname = "/__cache__/fire/restrictions/geojson/v8";
      keyUrl.searchParams.set("west", String(roundCoordKey(west, 0.2)));
      keyUrl.searchParams.set("south", String(roundCoordKey(south, 0.2)));
      keyUrl.searchParams.set("east", String(roundCoordKey(east, 0.2)));
      keyUrl.searchParams.set("north", String(roundCoordKey(north, 0.2)));
      keyUrl.searchParams.set("zoom", String(clampInt(zoom, 3, 12)));
      const cacheKey = new Request(keyUrl.toString(), { method: "GET" });

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: FIRE_CONTEXT_TTL_SECONDS,
        staleSeconds: FIRE_CONTEXT_STALE_SECONDS,
        fetchUpstream: async () => {
          const simplifyDegrees =
            zoom >= 10 ? 0.0015 : zoom >= 8 ? 0.003 : zoom >= 6 ? 0.008 : 0.02;

          const settled = await Promise.allSettled([
            fetchForestBoundaryFeaturesForBbox(west, south, east, north, simplifyDegrees),
            fetchBlmArizonaFieldBoundaryFeaturesForBbox(
              west,
              south,
              east,
              north,
              simplifyDegrees,
            ),
            fetchBlmOregonWashingtonDistrictBoundaryFeaturesForBbox(
              west,
              south,
              east,
              north,
              simplifyDegrees,
            ),
            fetchMinnesotaCountyBoundaryFeaturesForBbox(
              west,
              south,
              east,
              north,
              simplifyDegrees,
            ),
            fetchBlmArizonaRestrictionRecordsCached(ctx),
            fetchBlmOregonWashingtonRestrictionRecordsCached(ctx),
            fetchMinnesotaDnrRestrictionRecordsCached(ctx),
          ] as const);

          const [
            boundaryFeaturesResult,
            blmBoundaryFeaturesResult,
            blmOrWaBoundaryFeaturesResult,
            minnesotaCountyFeaturesResult,
            blmRecordMapResult,
            blmOrWaRecordMapResult,
            minnesotaRecordMapResult,
          ] = settled;

          const boundaryFeatures =
            boundaryFeaturesResult.status === "fulfilled" ? boundaryFeaturesResult.value : [];
          const blmBoundaryFeatures =
            blmBoundaryFeaturesResult.status === "fulfilled" ? blmBoundaryFeaturesResult.value : [];
          const blmOrWaBoundaryFeatures =
            blmOrWaBoundaryFeaturesResult.status === "fulfilled" ? blmOrWaBoundaryFeaturesResult.value : [];
          const minnesotaCountyFeatures =
            minnesotaCountyFeaturesResult.status === "fulfilled" ? minnesotaCountyFeaturesResult.value : [];
          const blmRecordMap = blmRecordMapResult.status === "fulfilled" ? blmRecordMapResult.value : {};
          const blmOrWaRecordMap =
            blmOrWaRecordMapResult.status === "fulfilled" ? blmOrWaRecordMapResult.value : {};
          const minnesotaRecordMap =
            minnesotaRecordMapResult.status === "fulfilled" ? minnesotaRecordMapResult.value : {};

          const forests = boundaryFeatures
            .map((feature: any) => {
              const attrs = feature?.attributes ?? {};
              const name = typeof attrs?.FORESTNAME === "string" ? attrs.FORESTNAME.trim() : "";
              const region = typeof attrs?.REGION === "string" ? attrs.REGION.trim() : null;
              const slug = name ? slugifyForestName(name) : "";
              if (!name || !slug || !region) return null;
              return {
                name,
                region,
                slug,
                forestOrgCode: typeof attrs?.FORESTORGCODE === "string" ? attrs.FORESTORGCODE : null,
                forestNumber: typeof attrs?.FORESTNUMBER === "string" ? attrs.FORESTNUMBER : null,
              };
            })
            .filter(Boolean) as Array<{
            name: string;
            region: string;
            slug: string;
            forestOrgCode: string | null;
            forestNumber: string | null;
          }>;

          const dedupedForests = Array.from(
            new Map(forests.map((forest) => [`${forest.region}|${forest.slug}`, forest] as const)).values(),
          );

          const recordMap = new Map<string, FireRestrictionRecord>();
          const forestChunks = chunk(dedupedForests, 8);

          for (const forestChunk of forestChunks) {
            const settled = await Promise.allSettled(
              forestChunk.map((forest) => fetchForestRestrictionRecordCached(ctx, forest)),
            );

            settled.forEach((result, idx) => {
              const forest = forestChunk[idx];
              const key = `${forest.region}|${forest.slug}`;

              if (result.status === "fulfilled") {
                recordMap.set(key, result.value);
                return;
              }

              recordMap.set(key, {
                id: `usfs:${String(forest.region).padStart(2, "0")}:${forest.slug}`,
                agency: "USFS",
                forestName: forest.name,
                region: forest.region,
                slug: forest.slug,
                forestOrgCode: forest.forestOrgCode,
                forestNumber: forest.forestNumber,
                status: "unknown",
                summary: `Restriction status is unavailable for ${forest.name}.`,
                sourceUrl: null,
                checkedAt: new Date().toISOString(),
                cards: [],
              });
            });
          }

          const usfsFeatures = boundaryFeatures
            .map((feature: any, idx: number) => {
              const geometry = arcGisGeometryToGeoJson(feature?.geometry);
              if (!geometry) return null;

              const attrs = feature?.attributes ?? {};
              const forestName = typeof attrs?.FORESTNAME === "string" ? attrs.FORESTNAME.trim() : "";
              const region = typeof attrs?.REGION === "string" ? attrs.REGION.trim() : null;
              const slug = forestName ? slugifyForestName(forestName) : "";
              if (!forestName || !region || !slug) return null;

              const record =
                recordMap.get(`${region}|${slug}`) ??
                ({
                  id: `usfs:${String(region).padStart(2, "0")}:${slug}`,
                  agency: "USFS",
                  forestName,
                  region,
                  slug,
                  status: "unknown",
                  summary: `Restriction status is unavailable for ${forestName}.`,
                  sourceUrl: null,
                  checkedAt: new Date().toISOString(),
                  cards: [],
                } satisfies FireRestrictionRecord);

              return {
                type: "Feature",
                id: feature?.attributes?.OBJECTID ?? `fire-restriction-${idx}`,
                geometry,
                properties: {
                  id: record.id,
                  agency: record.agency,
                  forestName: record.forestName,
                  region: record.region,
                  slug: record.slug,
                  status: record.status,
                  summary: record.summary,
                  sourceUrl: record.sourceUrl,
                  checkedAt: record.checkedAt,
                  orderCount: record.cards.length,
                  hasOrders: record.cards.length > 0,
                },
              };
            })
            .filter(Boolean);

          const blmFeatures = blmBoundaryFeatures
            .map((feature: any, idx: number) => {
              const geometry = arcGisGeometryToGeoJson(feature?.geometry);
              if (!geometry) return null;

              const attrs = feature?.attributes ?? {};
              const officeCode = typeof attrs?.ADM_UNIT_CD === "string" ? attrs.ADM_UNIT_CD.trim() : "";
              const officeNameRaw = typeof attrs?.ADMU_NAME === "string" ? attrs.ADMU_NAME.trim() : "";
              if (!officeCode || !officeNameRaw) return null;

              const officeName = titleCaseWords(officeNameRaw);
              const record =
                blmRecordMap[officeCode] ??
                ({
                  id: `blm:az:${officeCode.toLowerCase()}`,
                  agency: "BLM",
                  forestName: officeName,
                  region: "AZ",
                  slug: slugifyForestName(officeName),
                  status: "unknown",
                  summary: `Restriction status is unavailable for ${officeName}.`,
                  sourceUrl: BLM_AZ_RESTRICTIONS_URL,
                  checkedAt: new Date().toISOString(),
                  cards: [],
                } satisfies FireRestrictionRecord);

              return {
                type: "Feature",
                id: feature?.attributes?.OBJECTID ?? `blm-fire-restriction-${idx}`,
                geometry,
                properties: {
                  id: record.id,
                  agency: record.agency,
                  forestName: record.forestName,
                  region: record.region,
                  slug: record.slug,
                  status: record.status,
                  summary: record.summary,
                  sourceUrl: record.sourceUrl,
                  checkedAt: record.checkedAt,
                  orderCount: record.cards.length,
                  hasOrders: record.cards.length > 0,
                },
              };
            })
            .filter(Boolean);

          const blmOrWaFeatures = blmOrWaBoundaryFeatures
            .map((feature: any, idx: number) => {
              const geometry = arcGisGeometryToSimpleGeoJson(feature?.geometry);
              if (!geometry) return null;

              const attrs = feature?.attributes ?? {};
              const unitNameRaw = typeof attrs?.ADMU_NAME === "string" ? attrs.ADMU_NAME.trim() : "";
              const parentNameRaw = typeof attrs?.PARENT_NAME === "string" ? attrs.PARENT_NAME.trim() : "";
              if (!unitNameRaw) return null;

              const normalizedName = normalizeBlmUnitName(parentNameRaw || unitNameRaw);
              const fallbackName = titleCaseWords(unitNameRaw);
              const record =
                blmOrWaRecordMap[normalizedName] ??
                ({
                  id: `blm:orwa:${slugifyForestName(normalizedName || fallbackName)}`,
                  agency: "BLM",
                  forestName: fallbackName,
                  region: "ORWA",
                  slug: slugifyForestName(fallbackName),
                  status: "unknown",
                  summary: `Restriction status is unavailable for ${fallbackName}.`,
                  sourceUrl: BLM_ORWA_RESTRICTIONS_URL,
                  checkedAt: new Date().toISOString(),
                  cards: [],
                } satisfies FireRestrictionRecord);

              return {
                type: "Feature",
                id: feature?.attributes?.OBJECTID ?? `blm-orwa-fire-restriction-${idx}`,
                geometry,
                properties: {
                  id: record.id,
                  agency: record.agency,
                  forestName: record.forestName,
                  region: record.region,
                  slug: record.slug,
                  status: record.status,
                  summary: record.summary,
                  sourceUrl: record.sourceUrl,
                  checkedAt: record.checkedAt,
                  orderCount: record.cards.length,
                  hasOrders: record.cards.length > 0,
                },
              };
            })
            .filter(Boolean);

          const minnesotaFeatures = minnesotaCountyFeatures
            .map((feature: any, idx: number) => {
              const geometry = arcGisGeometryToGeoJson(feature?.geometry);
              if (!geometry) return null;

              const attrs = feature?.attributes ?? {};
              const countyNameRaw = typeof attrs?.NAME === "string" ? attrs.NAME.trim() : "";
              if (!countyNameRaw) return null;

              const normalizedCountyName = normalizeMinnesotaCountyName(countyNameRaw);
              const displayName = countyNameRaw.endsWith("County") ? countyNameRaw : `${countyNameRaw} County`;
              const record =
                minnesotaRecordMap[normalizedCountyName] ??
                ({
                  id: `mndnr:${slugifyForestName(displayName)}`,
                  agency: "MN DNR",
                  forestName: displayName,
                  region: "MN",
                  slug: slugifyForestName(displayName),
                  status: "none",
                  summary: summarizeMinnesotaRestrictionStatus("none", displayName),
                  sourceUrl: MINNESOTA_DNR_RESTRICTIONS_URL,
                  checkedAt: new Date().toISOString(),
                  cards: [],
                } satisfies FireRestrictionRecord);

              return {
                type: "Feature",
                id: feature?.attributes?.OBJECTID ?? `mn-fire-restriction-${idx}`,
                geometry,
                properties: {
                  id: record.id,
                  agency: record.agency,
                  forestName: record.forestName,
                  region: record.region,
                  slug: record.slug,
                  status: record.status,
                  summary: record.summary,
                  sourceUrl: record.sourceUrl,
                  checkedAt: record.checkedAt,
                  orderCount: record.cards.length,
                  hasOrders: record.cards.length > 0,
                },
              };
            })
            .filter(Boolean);

          return new Response(
            JSON.stringify({
              type: "FeatureCollection",
              features: [...usfsFeatures, ...blmFeatures, ...blmOrWaFeatures, ...minnesotaFeatures],
              fetchedAtIso: new Date().toISOString(),
            }),
            {
              status: 200,
              headers: { "content-type": "application/json; charset=utf-8" },
            },
          );
        },
      });
    }

    if (url.pathname === "/api/fire/context" || url.pathname === "/v1/fire/context") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));

      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return new Response(JSON.stringify({ ok: false, error: "lat and lon are required numbers" }), {
          status: 400,
          headers: withCors({ "content-type": "application/json; charset=utf-8" }),
        });
      }

      const cacheKey = buildFireContextCacheKey(url, lat, lon);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: FIRE_CONTEXT_TTL_SECONDS,
        staleSeconds: FIRE_CONTEXT_STALE_SECONDS,
        fetchUpstream: async () => {
          const [fireDangerResult, fireWeatherResult] = await Promise.allSettled([
            fetchFireDangerContext(lat, lon),
            fetchFireWeatherContext(lat, lon),
          ]);
          const forest = await resolveNearbyForest(lat, lon).catch(() => null);
          const restrictions =
            forest?.region && forest?.slug
              ? await fetchForestRestrictionsCached(ctx, {
                  name: forest.name,
                  region: forest.region,
                  slug: forest.slug,
                }).catch(() => ({
                  supported: false as const,
                  inEffect: null,
                  summary: null,
                  source: null,
                  cards: [],
                }))
              : {
                  supported: false as const,
                  inEffect: null,
                  summary: null,
                  source: null,
                  cards: [],
                };

          const fireDanger =
            fireDangerResult.status === "fulfilled"
              ? fireDangerResult.value
              : {
                  classValue: null,
                  classLabel: null,
                  summary: null,
                  rawLabel: null,
                  source: "USDA Forest Service Wildfire Hazard Potential",
                };

          const fireWeather =
            fireWeatherResult.status === "fulfilled"
              ? fireWeatherResult.value
              : {
                  redFlagWarning: false,
                  fireWeatherWatch: false,
                  alertCount: 0,
                  headlines: [],
                  summary: null,
                  source: "NOAA / NWS Alerts API",
                  alertEvents: [] as string[],
                };

          const payload: FireContextPayload = {
            ok: true,
            lat,
            lon,
            fetchedAtIso: new Date().toISOString(),
            forest: forest
              ? {
                  name: forest.name,
                  region: forest.region,
                  slug: forest.slug,
                }
              : null,
            fireDanger: {
              classValue: fireDanger.classValue,
              classLabel: fireDanger.classLabel,
              summary: fireDanger.summary,
              source: fireDanger.source,
            },
            fireWeather: {
              redFlagWarning: fireWeather.redFlagWarning,
              fireWeatherWatch: fireWeather.fireWeatherWatch,
              alertCount: fireWeather.alertCount,
              headlines: fireWeather.headlines,
              summary: fireWeather.summary,
              source: fireWeather.source,
            },
            restrictions: {
              supported: restrictions.supported,
              inEffect: restrictions.inEffect,
              summary: restrictions.summary,
              source: restrictions.source,
              cards: restrictions.cards,
            },
            diagnostics: {
              hazardRaw: fireDanger.rawLabel,
              alertEvents: fireWeather.alertEvents,
            },
          };

          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          });
        },
      });
    }

    if (url.pathname === "/api/nasa/apod") {
      const date = url.searchParams.get("date");
      const upstream = new URL("https://api.nasa.gov/planetary/apod");
      if (date) upstream.searchParams.set("date", date);
      upstream.searchParams.set("api_key", env.NASA_API_KEY);

      const res = await fetch(upstream.toString());
      return new Response(res.body, {
        status: res.status,
        headers: withCors({
          "content-type": res.headers.get("content-type") || "application/json",
          "cache-control": "public, max-age=0, s-maxage=21600",
        }),
      });
    }

    if (url.pathname.startsWith("/api/nasa/donki/")) {
      const donkiPath = url.pathname.replace("/api/nasa/donki/", "");
      const upstream = new URL(`${DONKI_API_BASE}/${donkiPath}`);
      url.searchParams.forEach((v, k) => upstream.searchParams.set(k, v));
      const cacheKey = buildDonkiCacheKey(url, donkiPath);

      return swrFetchJson(request, ctx, {
        cacheKey,
        ttlSeconds: DONKI_TTL_SECONDS,
        staleSeconds: DONKI_STALE_SECONDS,
        fetchUpstream: async () => {
          try {
            return await fetchDonkiUpstream(upstream);
          } catch (err: any) {
            const message = err instanceof Error ? err.message : String(err ?? "unknown error");
            const authFailure = /401|403|API_KEY|api key|unauthor/i.test(message);
            return new Response(
              JSON.stringify({
                ok: false,
                error: authFailure ? "DONKI unavailable" : "DONKI temporarily unavailable",
                retryable: !authFailure,
              }),
              {
                status: authFailure ? 503 : 502,
                headers: {
                  "content-type": "application/json; charset=utf-8",
                },
              },
            );
          }
        },
        tag: `donki:${donkiPath}`,
      });
    }

    if (url.pathname.startsWith("/api/ncei/")) {
      const subpath = url.pathname.replace("/api/ncei", "");
      if (!NCEI_ALLOWED_CDO_PATHS.has(subpath)) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: "Unsupported NCEI endpoint",
          }),
          {
            status: 404,
            headers: withCors({ "content-type": "application/json; charset=utf-8" }),
          },
        );
      }

      const upstreamParams = sanitizeNceiCdoParams(url.searchParams);
      const upstream = `https://www.ncei.noaa.gov/cdo-web/api/v2${subpath}?${upstreamParams.toString()}`;

      const res = await fetch(upstream, {
        headers: { token: env.NOAA_NCEI_TOKEN, accept: "application/json" },
      });

      return new Response(res.body, {
        status: res.status,
        headers: withCors({
          "content-type": res.headers.get("content-type") || "application/json",
          "cache-control": "public, max-age=0, s-maxage=3600",
        }),
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        routes: [
          "/land-extremes?unit=F|C",
          "/api/global/capabilities",
          "/api/lightning/opc",
          "/api/lightning/opc/geojson?window=15&binDegrees=0.35",
          "/api/aviation/overlays?region=north-america",
          "/api/marine/sources",
          "/api/alerts/global?lat=##&lon=##&units=imperial|metric",
          "/api/nws/desk?lat=##&lon=##",
          "/api/nws/storm-reports?lat=##&lon=##&hours=24",
          "/api/marine/conditions?lat=##&lon=##",
          "/api/fire/hotspots?west=##&south=##&east=##&north=##&days=1",
          "/api/current?lat=##&lon=##&units=imperial|metric",
          "/api/openmeteo/hourly?lat=..,..&lon=..,..&hourly=...&timezone=auto&units=imperial|metric",
          "/api/almanac/climo?lat=##&lon=##",
          "/api/astro/location?lat=##&lon=##&placeName=Current%20location",
          "/api/astro/inspect?lat=##&lon=##&hour=0",
          "/api/astro/skyscore-grid?west=..&south=..&east=..&north=..&zoom=7&hour=0&w=160&h=160&includePoints=1&mode=regional&density=auto",
          "/v1/radar/info",
          "/v1/radar/wms?product=N0Q|N0B|N0Z&bbox=minx,miny,maxx,maxy&width=1024&height=1024&time=ISO",
          "/v2/radar/wms?product=N0Q|N0B|N0Z&bbox=minx,miny,maxx,maxy&width=1024&height=1024&time=ISO&shrink=0.85&dpr=2&fmt=png32",
          "/v1/radar/rainviewer/tiles/{z}/{x}/{y}.png?ts=UNIX&size=512&color=2&smooth=1&snow=1",
          "/v1/radar/iem/ridge/tiles/{z}/{x}/{y}.png?radar=TLX&product=N0Q&ts=0",
          "/v1/radar/mrms/timeline?product=MergedReflectivityQCComposite",
          "/v1/radar/mrms/tiles/{z}/{x}/{y}.png?product=MergedReflectivityQCComposite",
          "/api/nasa/apod?date=YYYY-MM-DD",
          "/api/nasa/donki/<TYPE>?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD",
          "/api/ncei/*",
        ],
      }),
      { headers: withCors({ "content-type": "application/json" }) },
    );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const requestContext = createRequestContext(request);
    return withOpenMeteoContext({env,localDevelopment:['localhost','127.0.0.1','[::1]'].includes(new URL(request.url).hostname),cache:caches.default,waitUntil:task=>ctx.waitUntil(task)},
      () => withErrorBoundary(requestContext, () => handleWorkerRequest(request, env, ctx, requestContext)));
  },
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    await ingestNationalRadarManifest(env);
  },
};
