import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  Linking,
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import MapLibreGL from '@maplibre/maplibre-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { Glass } from '../../components/common/Glass';
import { BottomLauncherSheet } from '../../components/common/BottomLauncherSheet';
import { LearnMoreModal } from '../../components/common/LearnMoreModal';
import { OmniChip } from '../../components/common/OmniChip';
import { AlertDetailCard } from '../../components/maps/AlertDetailCard';
import { AlertMapLayers } from '../../components/maps/AlertMapLayers';
import { AnimationCompositor, type AnimationBufferStatus } from '../../components/maps/AnimationCompositor';
import { BufferedAtmosphericLayer } from '../../components/maps/BufferedAtmosphericLayer';
import { LayerSheetModal } from '../../components/maps/LayerSheetModal';
import type { Region } from '../../components/maps/MapRenderer';
import { MapRenderer } from '../../components/maps/MapRenderer';
import { MarineForecastTimeline } from '../../components/maps/MarineForecastTimeline';
import { MarineMapLayers } from '../../components/maps/MarineMapLayers';
import { MarinePointForecastInspector } from '../../components/maps/MarinePointForecastInspector';
import { RadarLegend } from '../../components/maps/RadarLegend';
import { WeatherPowerLegend } from '../../components/maps/WeatherPowerLegend';
import { getRainfallProduct, RAINFALL_PRODUCTS } from '../lib/maps/radar/rainfallProducts';
import { getWeatherPowerScale, getWeatherPowerLevel3Scale } from '../lib/maps/radar/weatherPowerScales';
import { TimelineScrubber } from '../../components/maps/TimelineScrubber';
import { StormScopeController } from '../../components/maps/storm-scope/StormScopeController';
import {
  buildWindParticleExportFrames,
  WindParticleOverlay,
} from '../../components/maps/WindParticleOverlay';
import { AviationAltitudeSelector } from '../../components/maps/aviation/AviationAltitudeSelector';
import { AviationFeatureInspector } from '../../components/maps/aviation/AviationFeatureInspector';
import { AviationMapControls } from '../../components/maps/aviation/AviationMapControls';
import { AviationStatusStrip } from '../../components/maps/aviation/AviationStatusStrip';
import type { WmsOverlayConfig } from '../../components/maps/overlays/OverlayEngine';

import { usePlace } from '../context/PlaceContext';
import { useSettings } from '../context/SettingsContext';
import { aviationFillColorExpression, aviationLineColorExpression } from '../lib/aviation/colors';
import { filterAviationFeatures, toggleFilterValue } from '../lib/aviation/filters';
import { aviationFeaturesToFeatureCollection, normalizeAviationFeatureCollection } from '../lib/aviation/normalize';
import type { AviationFeature, AviationHazardType, AviationProductType } from '../lib/aviation/types';
import { useFireContext } from '../lib/fire/useFireContext';
import { useLocations, type FavoriteLocation } from '../lib/locations/useLocations';
import { LAYER_CATALOG_BY_ID } from '../lib/maps/layerCatalog';
import { resolveAtmosphericComposition } from '../lib/maps/atmosphericComposition';
import { nextMarineTimelineFrame, usableMarineTimelineHours } from '../lib/maps/marineForecastTimeline';
import { isMarineForecastPreviewEnabled } from '../lib/maps/marineForecastPreview';
import { resolveMarinePointForecast, type MarinePointForecastSelection } from '../lib/maps/marinePointForecast';
import { NEXRAD_SITES, type NexradSite } from '../lib/maps/nexradSites';
import type { RadarProductId } from '../lib/maps/radarIem';
import { normalizeRadarSiteId } from '../lib/maps/radarIem';
import { resolveNearestRadar } from '../lib/maps/resolveNearestRadar';
import { createInitialMapState, mapReducer } from '../lib/maps/state';
import type { LayerId } from '../lib/maps/types';
import { useAlertMapLayer } from '../lib/maps/useAlertMapLayer';
import { useAviationMapData } from '../lib/maps/useAviationMapData';
import { useFireRestrictionsMapData } from '../lib/maps/useFireRestrictionsMapData';
import { useLightningMapData } from '../lib/maps/useLightningMapData';
import { formatMarineUpdated, formatMarineWaterTemp, useMarineMapLayer } from '../lib/maps/useMarineMapLayer';
import { MARINE_OUTLOOK_PREVIEW_FIXTURE } from '../lib/nautical/marineForecastPreviewFixture';
import { useRadarController, type AnimationQuality, type MrmsProductId, type RadarProviderId } from '../lib/maps/useRadarController';
import { useTropicalCycloneLayer } from '../lib/maps/useTropicalCycloneLayer';
import { useTropicalOutlookLayer } from '../lib/maps/useTropicalOutlookLayer';
import { useWildfireMapData } from '../lib/maps/useWildfireMapData';
import { useWindVectorLayer } from '../lib/maps/useWindVectorLayer';
import {
  canExportAnimationVideo,
  exportAnimationVideo,
  requestVideoExportNotificationPermission,
  type AnimationVideoExportProgress,
  type AnimationVideoFrame,
} from '../lib/maps/videoExport';
import { MAP_VIEWS } from '../lib/maps/views';
import { API_BASE, MRMS_RADAR_PREVIEW_ENABLED, apiUrl } from '../lib/net/apiBase';
import { fetchWithTimeout } from '../lib/net/fetchWithTimeout';
import { fetchHourlyForecastBatch, nearestTimeIndex } from '../lib/weather/batch';

const WPC_FRONTS_EXPORT_URL =
  'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/natl_fcst_wx_chart/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image';
const NWS_HEATRISK_IMAGE_SERVER_URL =
  'https://mapservices.weather.noaa.gov/experimental/rest/services/NWS_HeatRisk/ImageServer/exportImage';
const NWS_HEATRISK_RENDERING_RULE = JSON.stringify({ rasterFunction: 'heatrisk.rft' });
const RADAR_MODE_STORAGE_KEY = 'omniwx:maps:radarMode:v1';
const STATION_PRODUCT_STORAGE_KEY = 'omniwx:maps:stationProduct:v2';
const LEGACY_STATION_PRODUCT_STORAGE_KEY = 'omniwx:maps:stationProduct:v1';
const STATION_PRODUCT_IDS = new Set<RadarProductId>(['N0Q', 'N0B', 'N0U', 'N0Z', 'N0S', 'EET', 'N0C', 'N0X']);
// CC/ZDR stay gated until their separate production activation.
const WEATHERPOWER_LEVEL3_PRODUCT_IDS = new Set<RadarProductId>(['N0B', 'N0U']);
type MapChromeDensity = 'comfortable' | 'compact' | 'ultraCompact';
type MapInteractionMode = 'explore' | 'animate' | 'inspect';

const MRMS_PRODUCT_OPTIONS: {
  id: MrmsProductId;
  label: string;
  title: string;
  note: string;
}[] = [
  {
    id: 'MergedReflectivityQCComposite',
    label: 'Comp',
    title: 'Composite reflectivity',
    note: 'National composite reflectivity.',
  },
  {
    id: 'ReflectivityAtLowestAltitude',
    label: 'Low',
    title: 'Base reflectivity',
    note: 'National base reflectivity mosaic.',
  },
  {
    id: 'EchoTop_18',
    label: 'Tops',
    title: 'Echo tops',
    note: 'Preview product for storm height context.',
  },
  {
    id: 'MultiSensor_QPE_24H_Pass2',
    label: 'Totals',
    title: '24h precipitation total (estimate)',
    note: 'Delayed hourly multi-sensor analysis.',
  },
  {
    id: 'MESH_Max_30min',
    label: 'Hail',
    title: 'Hail size — 30-minute maximum (radar estimate)',
    note: 'MESH maximum over the 30 minutes ending at each frame time; not a ground report.',
  },
  {
    id: 'RotationTrack30min',
    label: 'Rotation',
    title: 'Low-level rotation track (30-minute maximum)',
    note: 'Radar-derived azimuthal-shear track; not a tornado detection or warning.',
  },
  {
    id: 'RotationTrackML30min',
    label: 'Rotation mid',
    title: 'Mid-level rotation track (30-minute maximum)',
    note: 'Radar-derived azimuthal-shear track; not a tornado detection or warning.',
  },
  {
    id: 'PrecipRate',
    label: 'Rate',
    title: 'Precip rate',
    note: 'Preview product for rainfall intensity context.',
  },
];
const STORM_SCOPE_RINGS_MIN_ZOOM = 5.25;
const STORM_SCOPE_NEXRAD_MIN_ZOOM = 5.75;
const STORM_SCOPE_PRODUCTS_MIN_ZOOM = 5.75;
const WATER_STATIONS_LAYER_ENABLED = true;
const SPC_FIREWX_EXPORT_URL =
  'https://mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image';
type WildfireIncidentDetails = {
  incidentName: string;
  percentContained: number | null;
  acres: number | null;
  updatedAt: string | null;
  source: string | null;
  county: string | null;
  state: string | null;
  city: string | null;
  geometrySource: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isHotspot?: boolean;
  confidence?: number | null;
  frp?: number | null;
};

const RADAR_PRODUCT_META: Record<
  RadarProductId,
  {
    chipLabel: string;
    summaryLabel: string;
    legendStyle: 'reflectivity' | 'velocity' | 'echoTops';
    legendTitle: string;
    legendLeft: string;
    legendMid: string;
    legendRight: string;
    legendNote: string;
  }
> = {
  N0Q: {
    chipLabel: 'Reflectivity',
    summaryLabel: 'Reflectivity',
    legendStyle: 'reflectivity',
    legendTitle: 'Reflectivity',
    legendLeft: '5 dBZ',
    legendMid: '40 dBZ',
    legendRight: '75+',
    legendNote: 'Shows precipitation intensity and storm structure.',
  },
  N0B: {
    chipLabel: 'N0B Refl',
    summaryLabel: 'High-res reflectivity',
    legendStyle: 'reflectivity',
    legendTitle: 'High-res Reflectivity',
    legendLeft: '5 dBZ',
    legendMid: '40 dBZ',
    legendRight: '75+',
    legendNote: 'Single-site high-resolution reflectivity for storm structure.',
  },
  N0Z: {
    chipLabel: 'Legacy Velocity',
    summaryLabel: 'Legacy velocity',
    legendStyle: 'velocity',
    legendTitle: 'Legacy Velocity',
    legendLeft: 'Away',
    legendMid: 'Neutral',
    legendRight: 'Toward',
    legendNote: 'Legacy radial-velocity rendering for compatibility checks and older scan behavior.',
  },
  N0U: {
    chipLabel: 'N0U Vel',
    summaryLabel: 'Base velocity',
    legendStyle: 'velocity',
    legendTitle: 'Base Velocity',
    legendLeft: 'Away',
    legendMid: 'Neutral',
    legendRight: 'Toward',
    legendNote: 'Single-site radial velocity for inbound/outbound wind signatures.',
  },
  N0S: {
    chipLabel: 'N0S SRV',
    summaryLabel: 'Storm-relative velocity',
    legendStyle: 'velocity',
    legendTitle: 'Storm-Relative Velocity',
    legendLeft: 'Away',
    legendMid: 'Neutral',
    legendRight: 'Toward',
    legendNote: 'Velocity with storm motion removed to make rotation easier to inspect.',
  },
  EET: {
    chipLabel: 'Echo Tops',
    summaryLabel: 'Enhanced echo tops',
    legendStyle: 'echoTops',
    legendTitle: 'Echo Tops',
    legendLeft: 'LOW TOPS',
    legendMid: 'Storm top height',
    legendRight: 'HIGH TOPS',
    legendNote: '8-bit echo top height. This is height, not wind or rain intensity.',
  },
  NET: {
    chipLabel: 'Echo Tops',
    summaryLabel: 'Echo tops',
    legendStyle: 'echoTops',
    legendTitle: 'Echo Tops',
    legendLeft: 'LOW TOPS',
    legendMid: 'Storm top height',
    legendRight: 'HIGH TOPS',
    legendNote: 'Legacy echo top height fallback. This is height, not wind or rain intensity.',
  },
  N0C: {
    chipLabel: 'CC',
    summaryLabel: 'Correlation coefficient',
    legendStyle: 'reflectivity',
    legendTitle: 'Correlation Coefficient',
    legendLeft: 'Low CC',
    legendMid: 'Mixed targets',
    legendRight: 'High CC',
    legendNote: 'Dual-pol target consistency. Lower values can highlight hail, debris, melting layers, or mixed precipitation.',
  },
  N0X: {
    chipLabel: 'ZDR',
    summaryLabel: 'Differential reflectivity',
    legendStyle: 'reflectivity',
    legendTitle: 'Differential Reflectivity',
    legendLeft: 'Negative',
    legendMid: 'Near zero',
    legendRight: 'Positive',
    legendNote: 'Dual-pol shape signal. Positive values often indicate flatter drops or hydrometeor shape differences.',
  },
  DVL: {
    chipLabel: 'VIL',
    summaryLabel: 'Vertically integrated liquid',
    legendStyle: 'reflectivity',
    legendTitle: 'VIL',
    legendLeft: 'Low',
    legendMid: 'Moderate',
    legendRight: 'High',
    legendNote: 'Vertically integrated liquid estimate. Useful for hail/heavy-core context, not surface rainfall.',
  },
  N0H: {
    chipLabel: 'HCA',
    summaryLabel: 'Hydrometeor classification',
    legendStyle: 'reflectivity',
    legendTitle: 'Hydrometeor Classification',
    legendLeft: 'Light/mixed',
    legendMid: 'Rain/hail',
    legendRight: 'Ice/other',
    legendNote: 'Experimental categorical hydrometeor classification from dual-pol Level III data.',
  },
};

type StationRadarProduct = {
  id: RadarProductId | string;
  shortLabel: string;
  label: string;
  subtitle: string;
  enabled: boolean;
  learnTopicId: string;
};

const STATION_RADAR_PRODUCTS: StationRadarProduct[] = [
  {
    id: 'N0Q',
    shortLabel: 'REFL',
    label: 'Reflectivity',
    subtitle: 'Animated local scans',
    enabled: true,
    learnTopicId: 'radar-base-reflectivity',
  },
  {
    id: 'N0B',
    shortLabel: 'HREFL',
    label: 'High-res Reflectivity',
    subtitle: 'Single-site detail',
    enabled: true,
    learnTopicId: 'radar-base-reflectivity',
  },
  {
    id: 'N0U',
    shortLabel: 'VEL',
    label: 'Base Velocity',
    subtitle: 'Radial wind latest',
    enabled: true,
    learnTopicId: 'radar-base-velocity',
  },
  {
    id: 'N0Z',
    shortLabel: 'LVEL',
    label: 'Legacy Velocity',
    subtitle: 'Radial wind latest',
    enabled: true,
    learnTopicId: 'radar-base-velocity',
  },
  {
    id: 'N0S',
    shortLabel: 'SRV',
    label: 'Storm Relative Velocity',
    subtitle: 'Storm-scale wind',
    enabled: true,
    learnTopicId: 'radar-storm-relative-velocity',
  },
  {
    id: 'N0C',
    shortLabel: 'CC',
    label: 'Correlation Coef',
    subtitle: 'Dual-pol target consistency',
    enabled: true,
    learnTopicId: 'radar-correlation-coefficient',
  },
  {
    id: 'N0X',
    shortLabel: 'ZDR',
    label: 'Differential Refl',
    subtitle: 'Dual-pol shape signal',
    enabled: true,
    learnTopicId: 'radar-differential-reflectivity',
  },
  {
    id: 'EET',
    shortLabel: 'ET',
    label: 'Echo Tops',
    subtitle: 'Echo top height latest',
    enabled: true,
    learnTopicId: 'radar-echo-tops',
  },
  {
    id: 'DVL',
    shortLabel: 'VIL',
    label: 'VIL',
    subtitle: 'Integrated liquid',
    enabled: true,
    learnTopicId: 'radar-vil',
  },
  {
    id: 'N0H',
    shortLabel: 'HCA',
    label: 'Hydrometeor Class',
    subtitle: 'Dual-pol classification',
    enabled: true,
    learnTopicId: 'radar-hydrometeor-classification',
  },
];

const STATION_RANGE_RINGS_MI = [25, 50, 100, 150];
const LIGHTNING_UNSUPPORTED_REASON =
  'Not available from the current IEM/RIDGE radar source.';
const SKY_LEGEND_SWATCHES = [
  'rgba(255,92,92,0.88)',
  'rgba(255,146,82,0.84)',
  'rgba(204,112,224,0.80)',
  'rgba(112,113,255,0.78)',
  'rgba(66,154,255,0.74)',
  'rgba(34,211,181,0.70)',
  'rgba(74,222,128,0.68)',
  'rgba(187,247,208,0.64)',
] as const;

function clampIndex(i: number, n: number) {
  if (n <= 0) return 0;
  return Math.max(0, Math.min(n - 1, Math.floor(i)));
}

function nearestFrameIndexByIso(frames: Array<{ iso?: string | null }>, iso?: string | null) {
  if (!iso || !frames.length) return -1;
  const target = new Date(iso).getTime();
  if (!Number.isFinite(target)) return -1;

  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  frames.forEach((frame, index) => {
    const time = frame?.iso ? new Date(frame.iso).getTime() : Number.NaN;
    if (!Number.isFinite(time)) return;
    const distance = Math.abs(time - target);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });
  return bestIndex;
}

function buildMasterTimelineFrames(...groups: Array<Array<{ iso?: string | null }>>): Array<{ iso: string }> {
  const seen = new Set<string>();
  const out: Array<{ iso: string }> = [];
  groups.forEach((frames) => {
    frames.forEach((frame) => {
      const iso = typeof frame?.iso === 'string' ? frame.iso : '';
      if (!iso || seen.has(iso)) return;
      const time = new Date(iso).getTime();
      if (!Number.isFinite(time)) return;
      seen.add(iso);
      out.push({ iso });
    });
  });
  return out.sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
}

function clampNumber(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function formatAstroHourLabel(hourOffset: number) {
  const hour = Math.round(hourOffset);
  return hour === 0 ? 'Now' : `+${hour}h`;
}

function skyScoreLabel(score: number | null | undefined) {
  if (score == null || !Number.isFinite(score)) return '--';
  if (score >= 88) return 'Excellent';
  if (score >= 75) return 'Very good';
  if (score >= 62) return 'Good';
  if (score >= 48) return 'Fair';
  if (score >= 32) return 'Poor';
  return 'Very poor';
}

function skyScoreSentence(score: number | null, auroraVisibility: number | null) {
  if (score == null) return 'Open Astro Map for sourced sky conditions. Local aurora viewing is not estimated.';
  const quality = skyScoreLabel(score).toLowerCase();
  const aurora =
    (auroraVisibility ?? -1) >= 45
      ? 'aurora may be worth checking'
      : (auroraVisibility ?? -1) >= 18
        ? 'slight aurora potential'
        : 'aurora unlikely now';
  return `Estimated ${quality} observing conditions for this map area; ${aurora}.`;
}

type SatelliteFrame = {
  index: number;
  iso: string;
  sourceName?: string;
  sourceId?: string;
  rasterId?: number;
};

type NesdisFramesResponse = {
  frames: SatelliteFrame[];
  fallbackFrame: SatelliteFrame | null;
  sourceAgeMinutes: number | null;
};

const SATELLITE_LOOP_MINUTES_BACK = 120;
const SATELLITE_FRAME_STEP_MINUTES = 5;
const GOES_WMS_FRAME_STEP_MINUTES = 15;
const SATELLITE_PLAY_INTERVAL_MS = 1200;
const SATELLITE_WARM_OPACITY = 0.01;
const SATELLITE_LOOP_HOUR_OPTIONS = [2, 3, 5] as const;
type SatelliteLoopHours = 1 | (typeof SATELLITE_LOOP_HOUR_OPTIONS)[number];
const RADAR_LOOP_HOUR_OPTIONS = [1, 2, 3, 5] as const;
const WEATHERPOWER_LOOP_HOUR_OPTIONS = [1, 2, 3] as const;
type RadarLoopHours = 1 | (typeof RADAR_LOOP_HOUR_OPTIONS)[number];
type AnimationCompositorKind = 'radar' | 'truecolor' | 'ir' | 'wv-east' | 'wv-west' | 'clouds';
const BEST_ANIMATION_QUALITY: AnimationQuality = 'presentation';
const GEOCOLOR_RENDER_VERSION = '5';

const NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL = `${API_BASE}/v1/satellite/nesdis/geocolor/exportImage`;
const NESDIS_ABI13_ARCHIVE_EXPORT_URL = `${API_BASE}/v1/satellite/nesdis/abi13/exportImage`;
const GIBS_WMTS_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const GIBS_IMERG_FRAME_STEP_MINUTES = 30;
const GIBS_IMERG_SOURCE_LAG_MINUTES = 12 * 60;
const EXPORT_WORLD_COUNTRIES_QUERY =
  'https://services.arcgis.com/P3ePLMYs2RVChkJx/ArcGIS/rest/services/World_Countries/FeatureServer/0/query';
const EXPORT_US_STATES_QUERY =
  'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/0/query';

function arcGisLockedRasterParam(rasterId?: number | null) {
  if (rasterId == null || !Number.isFinite(rasterId)) return '';
  return `&mosaicRule=${encodeURIComponent(
    JSON.stringify({ mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [Math.round(rasterId)] }),
  )}`;
}

function arcGisImageServerTileTemplate(
  baseUrl: string,
  iso?: string | null,
  tileSize = 512,
  rasterId?: number | null,
  sourceId?: string | null,
  extraParams?: Record<string, string>,
) {
  const timeMs = iso ? new Date(iso).getTime() : Number.NaN;
  const timeParam = Number.isFinite(timeMs) ? `&time=${Math.round(timeMs)}` : '';
  const mosaicParam = arcGisLockedRasterParam(rasterId);
  const sourceParam = sourceId ? `&ciraFrame=${encodeURIComponent(sourceId)}` : '';
  const renderVersionParam = baseUrl === NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL ? `&renderVersion=${GEOCOLOR_RENDER_VERSION}` : '';
  const extraParamString = extraParams
    ? Object.entries(extraParams)
        .map(([key, value]) => `&${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
        .join('')
    : '';
  const size = Math.max(512, Math.min(1024, Math.round(tileSize)));
  return `${baseUrl}?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=${size},${size}&format=png32&transparent=true${timeParam}${mosaicParam}${sourceParam}${renderVersionParam}${extraParamString}&f=image`;
}

function isoDateDaysAgo(daysAgo: number, now = new Date()) {
  const d = new Date(now.getTime() - Math.max(0, daysAgo) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function gibsWmtsTileTemplate(args: {
  layer: string;
  matrixSet: string;
  extension: 'jpeg' | 'png';
  time?: string | null;
}) {
  const timePath = args.time?.trim() ? `/${encodeURIComponent(args.time.trim())}` : '';
  return `${GIBS_WMTS_BASE}/${args.layer}/default${timePath}/${args.matrixSet}/{z}/{y}/{x}.${args.extension}`;
}

function latestGibsDailyDate() {
  return isoDateDaysAgo(1);
}

function latestGibsImergTime() {
  const stepMs = GIBS_IMERG_FRAME_STEP_MINUTES * 60_000;
  const sourceLagMs = GIBS_IMERG_SOURCE_LAG_MINUTES * 60_000;
  const alignedMs = Math.floor((Date.now() - sourceLagMs) / stepMs) * stepMs;
  return new Date(alignedMs).toISOString().replace('.000Z', 'Z');
}

function lonLatToMercatorMeters(lon: number, lat: number) {
  const x = (lon * 20037508.34) / 180;
  let y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180);
  y = (y * 20037508.34) / 180;
  return { x, y };
}

function regionBounds(region: Region, pad = 1) {
  const lonDelta = Math.max(0.0001, region.longitudeDelta * pad);
  const latDelta = Math.max(0.0001, region.latitudeDelta * pad);
  return {
    west: region.longitude - lonDelta / 2,
    east: region.longitude + lonDelta / 2,
    south: region.latitude - latDelta / 2,
    north: region.latitude + latDelta / 2,
  };
}

function animationCoordinates(region: Region): [[number, number], [number, number], [number, number], [number, number]] {
  const { west, east, south, north } = regionBounds(region, 1);
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ];
}

function mercatorBbox(region: Region) {
  const { west, east, south, north } = regionBounds(region, 1);
  const sw = lonLatToMercatorMeters(west, south);
  const ne = lonLatToMercatorMeters(east, north);
  return `${sw.x},${sw.y},${ne.x},${ne.y}`;
}

function mercatorAspect(region: Region) {
  const { west, east, south, north } = regionBounds(region, 1);
  const sw = lonLatToMercatorMeters(west, south);
  const ne = lonLatToMercatorMeters(east, north);
  const mercatorWidth = Math.max(1, Math.abs(ne.x - sw.x));
  const mercatorHeight = Math.max(1, Math.abs(ne.y - sw.y));
  return mercatorWidth / mercatorHeight;
}

function regionForViewportAspect(region: Region, viewport?: { width: number; height: number }) {
  const vw = viewport?.width && Number.isFinite(viewport.width) ? viewport.width : 0;
  const vh = viewport?.height && Number.isFinite(viewport.height) ? viewport.height : 0;
  if (vw <= 0 || vh <= 0) return region;

  const targetAspect = Math.max(0.35, Math.min(2.2, vw / vh));
  const currentAspect = Math.max(0.01, mercatorAspect(region));
  if (Math.abs(currentAspect - targetAspect) / targetAspect < 0.04) return region;

  if (currentAspect > targetAspect) {
    return {
      ...region,
      latitudeDelta: Math.min(170, Math.max(0.0001, region.latitudeDelta * (currentAspect / targetAspect))),
    };
  }

  return {
    ...region,
    longitudeDelta: Math.min(360, Math.max(0.0001, region.longitudeDelta * (targetAspect / currentAspect))),
  };
}

function evenDimension(value: number, minValue = 480, maxValue = 1600) {
  const clamped = Math.max(minValue, Math.min(maxValue, Math.round(value)));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

function satelliteQualityForZoom(zoom: number) {
  const z = Number.isFinite(zoom) ? zoom : 5;
  if (z >= 8.5) {
    return {
      tileSize: 1024,
      exportLongEdge: 1920,
      maxZoomLevel: 18,
      label: 'local',
    };
  }
  if (z >= 6.5) {
    return {
      tileSize: z >= 7.5 ? 1024 : 512,
      exportLongEdge: 1600,
      maxZoomLevel: 17,
      label: 'regional',
    };
  }
  return {
    tileSize: 512,
    exportLongEdge: 1280,
    maxZoomLevel: 16,
    label: 'wide',
  };
}

function goesWmsQualityForZoom(zoom: number) {
  const z = Number.isFinite(zoom) ? zoom : 5;
  return {
    tileSize: 512,
    maxZoomLevel: z >= 7.5 ? 12 : 10,
  };
}

function animationExportDimensions(
  region: Region,
  kind?: AnimationCompositorKind | null,
  zoom = 5,
  viewport?: { width: number; height: number },
) {
  const quality = satelliteQualityForZoom(zoom);
  const vw = viewport?.width && Number.isFinite(viewport.width) ? viewport.width : 0;
  const vh = viewport?.height && Number.isFinite(viewport.height) ? viewport.height : 0;
  const viewportAspect = vw > 0 && vh > 0 ? vw / vh : null;
  const geographicAspect = (() => {
    return mercatorAspect(region);
  })();
  const aspect =
    kind === 'radar' && !viewportAspect
      ? 16 / 9
      : Math.max(0.35, Math.min(2.2, viewportAspect ?? geographicAspect));
  const satelliteVideoLongEdge =
    kind === 'truecolor' || kind === 'ir' || kind === 'wv-east' || kind === 'wv-west' || kind === 'clouds'
      ? Math.min(1280, quality.exportLongEdge)
      : quality.exportLongEdge;
  const longEdge = kind === 'radar' ? 1280 : satelliteVideoLongEdge;

  if (aspect >= 1) {
    return { width: evenDimension(longEdge, 480, 1920), height: evenDimension(longEdge / aspect, 480, 1920) };
  }

  return { width: evenDimension(longEdge * aspect, 480, 1920), height: evenDimension(longEdge, 480, 1920) };
}

function buildArcGisImageExportUrl(args: {
  baseUrl: string;
  region: Region;
  iso?: string | null;
  rasterId?: number | null;
  sourceId?: string | null;
  width: number;
  height: number;
}) {
  const timeMs = args.iso ? new Date(args.iso).getTime() : Number.NaN;
  const timeParam = Number.isFinite(timeMs) ? `&time=${Math.round(timeMs)}` : '';
  const mosaicParam = arcGisLockedRasterParam(args.rasterId);
  const sourceParam = args.sourceId ? `&ciraFrame=${encodeURIComponent(args.sourceId)}` : '';
  const renderVersionParam = args.baseUrl === NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL ? `&renderVersion=${GEOCOLOR_RENDER_VERSION}` : '';
  return `${args.baseUrl}?bbox=${encodeURIComponent(mercatorBbox(args.region))}&bboxSR=3857&imageSR=3857&size=${Math.round(
    args.width,
  )},${Math.round(args.height)}&format=png32&transparent=true${timeParam}${mosaicParam}${sourceParam}${renderVersionParam}&f=image`;
}

function buildBoundaryDataUrl(args: { baseUrl: string; region: Region; inputSpatialReference?: 4326 | 3857 }) {
  const west = Math.max(-180, args.region.longitude - args.region.longitudeDelta / 2);
  const east = Math.min(180, args.region.longitude + args.region.longitudeDelta / 2);
  const south = Math.max(-85, args.region.latitude - args.region.latitudeDelta / 2);
  const north = Math.min(85, args.region.latitude + args.region.latitudeDelta / 2);
  const inputSpatialReference = args.inputSpatialReference ?? 4326;
  const query = new URLSearchParams({
    f: 'json',
    where: '1=1',
    geometry: inputSpatialReference === 3857 ? mercatorBbox(args.region) : `${west},${south},${east},${north}`,
    geometryType: 'esriGeometryEnvelope',
    inSR: String(inputSpatialReference),
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'OBJECTID',
    returnGeometry: 'true',
    outSR: '4326',
    resultRecordCount: '1000',
  });
  return `${args.baseUrl}?${query.toString()}`;
}

function buildGoesWmsImageUrl(args: {
  endpoint: string;
  layer: string;
  region: Region;
  iso?: string | null;
  width: number;
  height: number;
}) {
  const params = new URLSearchParams({
    service: 'WMS',
    request: 'GetMap',
    version: '1.1.1',
    layers: args.layer,
    styles: '',
    format: 'image/png',
    transparent: 'TRUE',
    width: String(Math.round(args.width)),
    height: String(Math.round(args.height)),
    exceptions: 'application/vnd.ogc.se_inimage',
    srs: 'EPSG:3857',
    bbox: mercatorBbox(args.region),
  });
  if (args.iso) params.set('time', args.iso);
  return `${args.endpoint}?${params.toString()}`;
}

function goesWmsEndpoint(region: 'east' | 'west') {
  return `${API_BASE}/v1/satellite/goes/${region}/wms`;
}

function buildRadarCompositorUrl(args: {
  product: RadarProductId;
  region: Region;
  iso?: string | null;
  width: number;
  height: number;
  stormMode: boolean;
}) {
  const radarProduct = args.product === 'N0B' ? 'N0B' : args.product === 'N0Z' ? 'N0Z' : 'N0Q';
  const u = new URL(`${API_BASE}/v2/radar/wms`);
  u.searchParams.set('product', radarProduct);
  u.searchParams.set('bbox', mercatorBbox(args.region));
  u.searchParams.set('width', String(Math.round(args.width)));
  u.searchParams.set('height', String(Math.round(args.height)));
  u.searchParams.set('shrink', args.stormMode ? '0.68' : '0.78');
  u.searchParams.set('dpr', '2.5');
  u.searchParams.set('fmt', 'png32');
  u.searchParams.set('bgcolor', '0x00000000');
  if (args.stormMode) u.searchParams.set('storm', '1');
  if (args.iso) u.searchParams.set('time', args.iso);
  return u.toString();
}

function buildSatelliteFrames(opts?: { minutesBack?: number; stepMinutes?: number; now?: Date }): SatelliteFrame[] {
  const minutesBack = opts?.minutesBack ?? SATELLITE_LOOP_MINUTES_BACK;
  const stepMinutes = opts?.stepMinutes ?? SATELLITE_FRAME_STEP_MINUTES;
  const now = opts?.now ?? new Date();
  if (minutesBack <= 0 || stepMinutes <= 0) return [];

  const alignedMs = Math.floor(now.getTime() / (stepMinutes * 60_000)) * stepMinutes * 60_000;
  const latestMs = alignedMs - stepMinutes * 60_000;
  const frameCount = Math.floor(minutesBack / stepMinutes) + 1;

  return Array.from({ length: frameCount }, (_, index) => {
    const minutesAgo = (frameCount - 1 - index) * stepMinutes;
    return { index, iso: new Date(latestMs - minutesAgo * 60_000).toISOString() };
  });
}

async function fetchNesdisImageServerFrames(
  exportUrl: string,
  minutesBack: number,
): Promise<NesdisFramesResponse> {
  const framesUrl =
    exportUrl === NESDIS_ABI13_ARCHIVE_EXPORT_URL
      ? `${API_BASE}/v1/satellite/nesdis/abi13/frames`
      : `${API_BASE}/v1/satellite/nesdis/geocolor/frames`;
  const query = new URL(framesUrl);
  query.searchParams.set('minutesBack', String(minutesBack));

  // The first private renderer request can include a Cloud Run cold start.
  // A short timeout turns that recoverable delay into an empty satellite map.
  const res = await fetchWithTimeout(query.toString(), 30000);
  if (!res.ok) throw new Error(`NESDIS catalog returned ${res.status}.`);
  const json = await res.json();
  return {
    frames: Array.isArray(json?.frames) ? (json.frames as SatelliteFrame[]) : [],
    fallbackFrame: json?.fallbackFrame && typeof json.fallbackFrame.iso === 'string' ? json.fallbackFrame : null,
    sourceAgeMinutes: Number.isFinite(json?.sourceAgeMinutes) ? Number(json.sourceAgeMinutes) : null,
  };
}

async function fetchNesdisGeoColorFrames(minutesBack: number): Promise<NesdisFramesResponse> {
  return fetchNesdisImageServerFrames(NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL, minutesBack);
}

async function fetchNesdisAbi13Frames(minutesBack: number): Promise<NesdisFramesResponse> {
  return fetchNesdisImageServerFrames(NESDIS_ABI13_ARCHIVE_EXPORT_URL, minutesBack);
}

function approxZoomFromLongitudeDelta(lonDelta: number) {
  return Math.round(Math.log2(360 / lonDelta));
}

function isNexradSite(site: NexradSite) {
  return String(site.ownerType ?? '').toUpperCase() === 'NEXRAD';
}

function getStationDisplayId(site?: NexradSite | null) {
  if (!site?.id) return '---';
  const id3 = normalizeRadarSiteId(site.id);
  return id3.length === 3 ? `K${id3}` : site.id;
}

function getRadarAnchor(activePlace: any, currentCoords: { lat: number; lon: number } | null | undefined) {
  if (activePlace && Number.isFinite(activePlace.lat) && Number.isFinite(activePlace.lon)) {
    return { lat: Number(activePlace.lat), lon: Number(activePlace.lon) };
  }
  if (currentCoords && Number.isFinite(currentCoords.lat) && Number.isFinite(currentCoords.lon)) {
    return { lat: currentCoords.lat, lon: currentCoords.lon };
  }
  return { lat: 39.5, lon: -98.35 };
}

function isInsideMrmsBetaCoverage(coords: { lat: number; lon: number } | null | undefined) {
  if (!coords) return false;
  const lat = Number(coords.lat);
  const lon = Number(coords.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;

  // MRMS phase 1 is a US beta backbone. Keep global users on RainViewer until
  // we intentionally add a non-US owned radar source.
  return lat >= 20 && lat <= 55 && lon >= -130 && lon <= -60;
}

function nearestRadarSites(lat: number, lon: number, limit = 8) {
  return NEXRAD_SITES
    .filter(isNexradSite)
    .map((site) => {
      const dMi = haversineMiles(lat, lon, site.lat, site.lon);
      return { site, distanceMi: dMi };
    })
    .filter((item) => Number.isFinite(item.distanceMi))
    .sort((a, b) => a.distanceMi - b.distanceMi)
    .slice(0, limit);
}

function destinationPoint(lat: number, lon: number, bearingDegValue: number, distanceMi: number) {
  const radiusMi = 3958.7613;
  const delta = distanceMi / radiusMi;
  const theta = (bearingDegValue * Math.PI) / 180;
  const phi1 = (lat * Math.PI) / 180;
  const lambda1 = (lon * Math.PI) / 180;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
  const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
  const lambda2 = lambda1 + Math.atan2(y, x);

  return [(lambda2 * 180) / Math.PI, (phi2 * 180) / Math.PI];
}

function buildRadarStationGeoJson(site: NexradSite | null) {
  if (!site) return { type: 'FeatureCollection', features: [] };

  const features: any[] = [
    {
      type: 'Feature',
      properties: { kind: 'station', label: getStationDisplayId(site) },
      geometry: { type: 'Point', coordinates: [site.lon, site.lat] },
    },
  ];

  for (const radiusMi of STATION_RANGE_RINGS_MI) {
    const coords = Array.from({ length: 145 }, (_, index) =>
      destinationPoint(site.lat, site.lon, (index / 144) * 360, radiusMi),
    );
    features.push({
      type: 'Feature',
      properties: { kind: 'ring', radiusMi, label: `${radiusMi} mi` },
      geometry: { type: 'LineString', coordinates: coords },
    });
    features.push({
      type: 'Feature',
      properties: { kind: 'ring-label', radiusMi, label: `${radiusMi} mi` },
      geometry: { type: 'Point', coordinates: destinationPoint(site.lat, site.lon, 80, radiusMi) },
    });
  }

  return { type: 'FeatureCollection', features };
}

function buildNearbyRadarSitesGeoJson(
  nearbySites: Array<{ site: NexradSite; distanceMi: number }>,
  selectedRadarId3: string | null,
) {
  return {
    type: 'FeatureCollection',
    features: nearbySites.map(({ site, distanceMi }) => {
      const id3 = normalizeRadarSiteId(site.id);
      const selected = !!selectedRadarId3 && id3 === selectedRadarId3;

      return {
        type: 'Feature',
        properties: {
          kind: 'nearby-site',
          id3,
          selected,
          label: getStationDisplayId(site),
          subtitle: site.name,
          distanceLabel: `${Math.round(distanceMi)} mi`,
        },
        geometry: { type: 'Point', coordinates: [site.lon, site.lat] },
      };
    }),
  };
}

function circlePolygonFeature(args: {
  id: string;
  lat: number;
  lon: number;
  radiusMi: number;
  properties: Record<string, any>;
}) {
  return {
    type: 'Feature' as const,
    id: args.id,
    properties: args.properties,
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        Array.from({ length: 97 }, (_, index) =>
          destinationPoint(args.lat, args.lon, (index / 96) * 360, args.radiusMi),
        ),
      ],
    },
  };
}

function buildSkyScoreOverlay(lat: number, lon: number) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      circlePolygonFeature({
        id: 'sky-score-core',
        lat,
        lon,
        radiusMi: 90,
        properties: { band: 'good', label: 'SkyScore' },
      }),
      circlePolygonFeature({
        id: 'sky-score-context',
        lat,
        lon,
        radiusMi: 180,
        properties: { band: 'context', label: 'Observing area' },
      }),
      {
        type: 'Feature' as const,
        id: 'sky-score-center',
        properties: { label: 'SkyScore' },
        geometry: { type: 'Point' as const, coordinates: [lon, lat] as [number, number] },
      },
    ],
  };
}

function buildAuroraOverlay() {
  const band = (id: string, south: number, north: number, color: string, label: string) => ({
    type: 'Feature' as const,
    id,
    properties: { color, label },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [[[-170, south], [-50, south], [-50, north], [-170, north], [-170, south]]],
    },
  });

  return {
    type: 'FeatureCollection' as const,
    features: [
      band('aurora-watch', 45, 55, '#7c3aed', 'Aurora watch'),
      band('aurora-favored', 55, 67, '#22d3ee', 'Aurora favored'),
      band('aurora-oval', 67, 74, '#a7f3d0', 'Aurora oval'),
    ],
  };
}

function BottomDock(props: { left?: React.ReactNode; center?: React.ReactNode; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: 12 + insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ flexShrink: 0 }}>{props.left}</View>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>{props.center}</View>
        <View style={{ flexShrink: 0 }}>{props.right}</View>
      </View>
    </View>
  );
}

function isRadarPrimaryView(viewId: string) {
  return viewId === 'radar' || viewId === 'wildfire' || viewId === 'storm' || viewId === 'aviation';
}

function getSimpleStatus(args: {
  viewId: string;
  fireRestrictionsEnabled: boolean;
  radarEnabled: boolean;
  frontsDay1Enabled: boolean;
  frontsDay2Enabled: boolean;
  frontsDay3Enabled: boolean;
  heatRiskEnabled: boolean;
  cloudsEnabled: boolean;
  wildfireHotspotsEnabled: boolean;
  wildfireSmokeEnabled: boolean;
  wildfireEnabled: boolean;
  wildfireFireWxEnabled: boolean;
  goesTrueColorEnabled: boolean;
  goesEastIrEnabled: boolean;
  goesEastWvEnabled: boolean;
  goesWestWvEnabled: boolean;
  globalTrueColorEnabled: boolean;
  globalPrecipEnabled: boolean;
  playing: boolean;
  frameCount: number;
}) {
  const {
    viewId,
    fireRestrictionsEnabled,
    radarEnabled,
    frontsDay1Enabled,
    frontsDay2Enabled,
    frontsDay3Enabled,
    heatRiskEnabled,
    cloudsEnabled,
    wildfireHotspotsEnabled,
    wildfireSmokeEnabled,
    wildfireEnabled,
    wildfireFireWxEnabled,
    goesTrueColorEnabled,
    goesEastIrEnabled,
    goesEastWvEnabled,
    goesWestWvEnabled,
    globalTrueColorEnabled,
    globalPrecipEnabled,
    playing,
    frameCount,
  } = args;

  if (globalPrecipEnabled) return 'Global satellite precip active';
  if (globalTrueColorEnabled) return 'Global true color active';
  if (goesTrueColorEnabled) return 'GOES true color active';
  if (cloudsEnabled) return 'GOES visible active';
  if (goesEastIrEnabled) return 'GOES infrared active';
  if (goesEastWvEnabled) return 'GOES East water vapor active';
  if (goesWestWvEnabled) return 'GOES West water vapor active';
  if (frontsDay1Enabled) return 'WPC Day 1 fronts active';
  if (frontsDay2Enabled) return 'WPC Day 2 fronts active';
  if (frontsDay3Enabled) return 'WPC Day 3 fronts active';
  if (heatRiskEnabled) return 'NWS HeatRisk active';

  if (viewId === 'clouds') {
    return cloudsEnabled ? 'Cloud layer active' : 'Cloud layer off';
  }

  if (viewId === 'wildfire') {
    const parts = [
      fireRestrictionsEnabled ? 'Restrictions on' : null,
      wildfireHotspotsEnabled ? 'Incidents on' : null,
      wildfireSmokeEnabled ? 'Smoke on' : null,
      wildfireEnabled ? 'Perimeters on' : null,
      wildfireFireWxEnabled ? 'Fire weather on' : null,
    ].filter(Boolean);
    return `${parts.length ? parts.join(' / ') : 'Wildfire overlays off'}${radarEnabled ? ' / Radar on' : ''}`;
  }

  if (viewId === 'aviation') {
    return radarEnabled ? `${playing ? 'Animating' : 'Paused'} / Experimental aviation hazards` : 'Radar off';
  }

  if (viewId === 'storm') {
    return radarEnabled ? `${playing ? 'Animating' : 'Paused'} / Storm weather view` : 'Radar off';
  }

  return radarEnabled ? `${playing ? 'Animating' : 'Paused'} / ${frameCount} frames` : 'No active weather layer';
}

function getActiveLayerSummary(state: any) {
  const enabledIds = Object.entries(state.layers ?? {})
    .filter(([, runtime]: any) => runtime?.enabled)
    .map(([id]) => id as LayerId);

  if (!enabledIds.length) {
    return {
      title: 'Layers',
      subtitle: 'No overlays enabled',
      hasActiveLayers: false,
      count: 0,
    };
  }

  const ordered = enabledIds
    .map((id) => LAYER_CATALOG_BY_ID[id])
    .filter(Boolean)
    .sort((a, b) => b.zIndex - a.zIndex);

  const primary = ordered[0];
  const extraCount = Math.max(0, ordered.length - 1);

  return {
    title: primary.title,
    subtitle: extraCount > 0 ? `${primary.subtitle ?? 'Overlay'} / +${extraCount} more` : primary.subtitle,
    hasActiveLayers: true,
    count: enabledIds.length,
  };
}

function getViewAccent(viewId: string) {
  switch (viewId) {
    case 'wildfire':
      return 'rgba(251,146,60,0.22)';
    case 'aviation':
      return 'rgba(125,211,252,0.20)';
    case 'storm':
      return 'rgba(196,181,253,0.20)';
    case 'clouds':
      return 'rgba(148,163,184,0.22)';
    case 'radar':
    default:
      return 'rgba(96,165,250,0.18)';
  }
}

type FavoriteTemperatureState = {
  temp: number | null;
  loading: boolean;
  updatedAt: number;
  unit: 'F' | 'C';
};

const FAVORITE_TEMP_REFRESH_MS = 10 * 60 * 1000;

function favoriteKey(place: Pick<FavoriteLocation, 'id' | 'lat' | 'lon'>) {
  return `${place.id || 'fav'}:${Number(place.lat).toFixed(4)},${Number(place.lon).toFixed(4)}`;
}

function dedupeFavoriteLocations(items: Array<FavoriteLocation | any>) {
  const out: FavoriteLocation[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const lat = Number(item?.lat);
    const lon = Number(item?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    out.push({
      id: String(item?.id ?? `fav:${key}`),
      name: String(item?.name ?? 'Saved place'),
      lat,
      lon,
    });
  }

  return out;
}

function tempCircleColor(temp: number | null, unit: 'F' | 'C') {
  if (temp == null) return 'rgba(15,23,42,0.92)';
  const f = unit === 'C' ? temp * 1.8 + 32 : temp;
  if (f <= 32) return '#60a5fa';
  if (f <= 55) return '#22d3ee';
  if (f <= 75) return '#34d399';
  if (f <= 90) return '#facc15';
  if (f <= 105) return '#fb923c';
  return '#ef4444';
}

function tempCircleTextColor(temp: number | null, unit: 'F' | 'C') {
  if (temp == null) return '#e5e7eb';
  const f = unit === 'C' ? temp * 1.8 + 32 : temp;
  return f >= 72 && f <= 105 ? '#111827' : '#f8fafc';
}

function formatMapTemp(temp: number | null) {
  return temp == null ? '--' : `${Math.round(temp)}°`;
}

async function fetchFavoriteTemperature(
  place: FavoriteLocation,
  unit: 'F' | 'C',
  signal: AbortSignal,
): Promise<number | null> {
  const units = unit === 'C' ? 'metric' : 'imperial';
  const url = apiUrl(`/api/current?lat=${encodeURIComponent(String(place.lat))}&lon=${encodeURIComponent(String(place.lon))}&units=${units}`);

  const res = await fetchWithTimeout(url, 8000, { signal });
  if (!res.ok) throw new Error(`Favorite temperature failed (${res.status})`);
  const json = await res.json();
  return safeNum(json?.temp ?? json?.current?.temperature_2m);
}

function nearestHourlyIndexForNow(times: unknown): number {
  return nearestTimeIndex(times, Date.now());
}

async function fetchFavoriteTemperaturesBatch(
  places: FavoriteLocation[],
  unit: 'F' | 'C',
  signal: AbortSignal,
): Promise<Record<string, number | null>> {
  if (!places.length) return {};

  const units = unit === 'C' ? 'metric' : 'imperial';
  const rows = await fetchHourlyForecastBatch({
    points: places.map((place) => ({ lat: place.lat, lon: place.lon })),
    hourly: 'temperature_2m',
    forecastDays: 1,
    timezone: 'auto',
    units,
    signal,
  });
  const out: Record<string, number | null> = {};

  places.forEach((place, idx) => {
    const row = rows[idx] ?? null;
    const hourly = row?.hourly ?? {};
    const times = Array.isArray(hourly?.time) ? hourly.time : [];
    const timeIdx = nearestHourlyIndexForNow(times);
    const temp = timeIdx >= 0 && Array.isArray(hourly?.temperature_2m) ? hourly.temperature_2m[timeIdx] : null;
    out[favoriteKey(place)] = safeNum(temp);
  });

  return out;
}

function useFavoriteTemperatures(favorites: FavoriteLocation[], unit: 'F' | 'C') {
  const [lookup, setLookup] = useState<Record<string, FavoriteTemperatureState>>({});
  const favoriteSignature = useMemo(
    () => favorites.map((place) => favoriteKey(place)).join('|'),
    [favorites],
  );

  useEffect(() => {
    if (!favorites.length) {
      setLookup({});
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const now = Date.now();
    const places = favorites.slice(0, 30);
    const stale = places.filter((place) => {
      const key = favoriteKey(place);
      const existing = lookup[key];
      return !existing || existing.unit !== unit || now - existing.updatedAt > FAVORITE_TEMP_REFRESH_MS;
    });

    if (!stale.length) return () => controller.abort();

    setLookup((current) => {
      const next = { ...current };
      stale.forEach((place) => {
        const key = favoriteKey(place);
        next[key] = {
          temp: current[key]?.unit === unit ? current[key]?.temp ?? null : null,
          loading: true,
          updatedAt: current[key]?.updatedAt ?? 0,
          unit,
        };
      });
      return next;
    });

    async function run() {
      try {
        const tempsByKey = await fetchFavoriteTemperaturesBatch(stale, unit, controller.signal);
        if (cancelled) return;
        const updatedAt = Date.now();
        setLookup((current) => {
          const next = { ...current };
          stale.forEach((place) => {
            const key = favoriteKey(place);
            next[key] = {
              temp: tempsByKey[key] ?? null,
              loading: false,
              updatedAt,
              unit,
            };
          });
          return next;
        });
      } catch {
        if (cancelled) return;
        await Promise.all(
          stale.map(async (place) => {
            const key = favoriteKey(place);
            try {
              const temp = await fetchFavoriteTemperature(place, unit, controller.signal);
              if (cancelled) return;
              setLookup((current) => ({
                ...current,
                [key]: { temp, loading: false, updatedAt: Date.now(), unit },
              }));
            } catch {
              if (cancelled) return;
              setLookup((current) => ({
                ...current,
                [key]: {
                  temp: current[key]?.unit === unit ? current[key]?.temp ?? null : null,
                  loading: false,
                  updatedAt: Date.now(),
                  unit,
                },
              }));
            }
          }),
        );
      }
    }

    run();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [favoriteSignature, favorites, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  return lookup;
}

function buildFavoriteTemperatureGeoJson(args: {
  favorites: FavoriteLocation[];
  temperatures: Record<string, FavoriteTemperatureState>;
  activePlace?: { id?: string; lat?: number; lon?: number } | null;
  activeFavoriteId?: string | null;
  unit: 'F' | 'C';
}) {
  const features = args.favorites.map((place) => {
    const key = favoriteKey(place);
    const state = args.temperatures[key];
    const temp = state?.temp ?? null;
    const activeById = args.activeFavoriteId === place.id || args.activePlace?.id === place.id;
    const activeByCoords =
      args.activePlace?.lat != null &&
      args.activePlace?.lon != null &&
      Math.abs(Number(args.activePlace.lat) - place.lat) < 0.0005 &&
      Math.abs(Number(args.activePlace.lon) - place.lon) < 0.0005;
    const active = activeById || activeByCoords;

    return {
      type: 'Feature' as const,
      id: place.id,
      properties: {
        id: place.id,
        name: place.name,
        tempText: state?.loading && temp == null ? '...' : formatMapTemp(temp),
        circleColor: tempCircleColor(temp, args.unit),
        textColor: tempCircleTextColor(temp, args.unit),
        strokeColor: active ? '#f8fafc' : 'rgba(15,23,42,0.92)',
        strokeWidth: active ? 3 : 2,
        isActive: active ? 1 : 0,
      },
      geometry: {
        type: 'Point' as const,
        coordinates: [place.lon, place.lat],
      },
    };
  });

  return { type: 'FeatureCollection' as const, features };
}

export default function MapsScreen() {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();
  const usableMapHeight = Math.max(1, viewportHeight - insets.top - insets.bottom);
  const mapChromeDensity: MapChromeDensity =
    usableMapHeight < 560 || fontScale >= 1.35 || viewportWidth < 340
      ? 'ultraCompact'
      : usableMapHeight < 680 || fontScale >= 1.18
        ? 'compact'
        : 'comfortable';
  const mapChromeBudget = Math.round(usableMapHeight * 0.42);
  const mapChromeIsConstrained = mapChromeDensity !== 'comfortable';
  const params = useLocalSearchParams<{
    view?: string;
    lat?: string;
    lon?: string;
    label?: string;
    focus?: string;
    source?: string;
    nav?: string;
    targetType?: string;
    buoyId?: string;
  }>();
  const router = useRouter();
  const isFocused = useIsFocused();
  const [radarAppActive, setRadarAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', value => setRadarAppActive(value === 'active'));
    return () => subscription.remove();
  }, []);
  const {
    active: activePlace,
    setActive: setPlaceActive,
  } = usePlace();

  const [state, dispatch] = React.useReducer(mapReducer, undefined, () =>
    createInitialMapState({ viewId: 'radar', nerdy: false }),
  );

  const loc = useLocations();
  const { baseMapStyle, tempUnit } = useSettings();
  const permission = 'granted' as const;
  const mapFavoriteLocations = useMemo(
    () => dedupeFavoriteLocations(loc.state.favorites ?? []),
    [loc.state.favorites],
  );
  const favoriteTemperatures = useFavoriteTemperatures(mapFavoriteLocations, tempUnit);

  const [layersSheetOpen, setLayersSheetOpen] = useState(false);
  const [learnOpen, setLearnOpen] = useState(false);
  const [learnTopicId, setLearnTopicId] = useState<string | undefined>(undefined);
  const [rawMode, setRawMode] = useState(false);
  const [animationRecordMode, setAnimationRecordMode] = useState(false);
  const [animationRecordRegion, setAnimationRecordRegion] = useState<Region | null>(null);
  const [animationBufferStatus, setAnimationBufferStatus] = useState<AnimationBufferStatus | null>(null);
  const [radarPlaybackBufferStatus, setRadarPlaybackBufferStatus] = useState<AnimationBufferStatus | null>(null);
  const [radarBufferedPlaybackReady, setRadarBufferedPlaybackReady] = useState(false);
  const [satellitePrimaryBufferStatus, setSatellitePrimaryBufferStatus] = useState<AnimationBufferStatus | null>(null);
  const [satelliteSecondaryBufferStatus, setSatelliteSecondaryBufferStatus] = useState<AnimationBufferStatus | null>(null);
  const [satellitePrimaryReadyFrameIsos, setSatellitePrimaryReadyFrameIsos] = useState<string[]>([]);
  const [infraredReadyFrameIsos, setInfraredReadyFrameIsos] = useState<string[]>([]);
  const [satellitePrimaryReady, setSatellitePrimaryReady] = useState(false);
  const [satelliteSecondaryReady, setSatelliteSecondaryReady] = useState(false);
  const [animationExporting, setAnimationExporting] = useState(false);
  const [animationExportStatus, setAnimationExportStatus] = useState<string | null>(null);
  const [animationExportProgress, setAnimationExportProgress] = useState<AnimationVideoExportProgress | null>(null);
  const [radarMode, setRadarMode] = useState<'mosaic' | 'station'>('mosaic');
  const [wideRadarProvider, setWideRadarProvider] = useState<Extract<RadarProviderId, 'auto' | 'rainviewer' | 'mrms'>>('auto');
  const [wideMrmsProduct, setWideMrmsProduct] = useState<MrmsProductId>('MergedReflectivityQCComposite');
  const [stationProduct, setStationProduct] = useState<RadarProductId>('N0B');
  const [pendingStationProduct, setPendingStationProduct] = useState<RadarProductId | null>(null);
  const [stationPanelCollapsed, setStationPanelCollapsed] = useState(false);
  const [stormScopeConsoleOpen, setStormScopeConsoleOpen] = useState(false);
  const [radarChooserOpen, setRadarChooserOpen] = useState<'source' | 'product' | null>(null);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [marineForecastFrameIndex, setMarineForecastFrameIndex] = useState(0);
  const [marineForecastPlaying, setMarineForecastPlaying] = useState(false);
  const [marineForecastTimelineExpanded, setMarineForecastTimelineExpanded] = useState(false);
  const [marineForecastPoint, setMarineForecastPoint] = useState<MarinePointForecastSelection | null>(null);
  const [marineForecastInspectorCollapsed, setMarineForecastInspectorCollapsed] = useState(false);
  const [mapInteractionMode, setMapInteractionMode] = useState<MapInteractionMode>('explore');
  const [stormScopeSourceMode, setStormScopeSourceMode] = useState<'auto' | 'mosaic' | 'local'>('auto');
  const [stormScopeLocalProvider, setStormScopeLocalProvider] = useState<'iem' | 'level3'>('level3');
  const [stormScopeRangeRingsEnabled, setStormScopeRangeRingsEnabled] = useState(true);
  const [stormScopeSitesVisible, setStormScopeSitesVisible] = useState(false);
  const [stationAnchor, setStationAnchor] = useState<{ lat: number; lon: number } | null>(null);
  const [manualRadarSiteId3, setManualRadarSiteId3] = useState<string | null>(null);
  const [cameraDebugLabel, setCameraDebugLabel] = useState('idle');
  const radarPrefsHydratedRef = useRef(false);
  const stormScopeToggleBusyRef = useRef(false);

  const selectMapInteractionMode = useCallback((mode: MapInteractionMode) => {
    setMapInteractionMode(mode);
    // A mode change must never reset the map reducer, camera, selected layers,
    // or selected frame. It only changes the amount of map chrome on screen.
    setTimelineExpanded(mode === 'animate');
  }, []);

  const toggleTimelineDock = useCallback(() => {
    setTimelineExpanded((current) => {
      const next = !current;
      setMapInteractionMode(next ? 'animate' : 'explore');
      return next;
    });
  }, []);

  useEffect(() => {
    if (animationRecordMode) return;
    setAnimationRecordRegion(null);
    setAnimationBufferStatus(null);
    setAnimationExportStatus(null);
  }, [animationRecordMode]);
  const [selectedWildfire, setSelectedWildfire] = useState<WildfireIncidentDetails | null>(null);
  const [selectedAviationFeature, setSelectedAviationFeature] = useState<AviationFeature | null>(null);
  const [selectedTropicalFeature, setSelectedTropicalFeature] = useState<any | null>(null);
  const [selectedAviationProducts, setSelectedAviationProducts] = useState<AviationProductType[]>([
    'gairmet',
    'sigmet',
    'convectiveSigmet',
    'cwa',
    'pirep',
  ]);
  const [selectedAviationHazards, setSelectedAviationHazards] = useState<AviationHazardType[]>([
    'ice',
    'turb',
    'llws',
    'ifr',
    'mtnObscuration',
    'ts',
    'obs',
    'unknown',
  ]);
  const [selectedAviationAltitudeFt, setSelectedAviationAltitudeFt] = useState<number | null>(null);
  const [selectedAviationValidTime, setSelectedAviationValidTime] = useState<Date>(new Date());
  const [showUnknownAviationAltitude, setShowUnknownAviationAltitude] = useState(false);
  const [selectedRestrictionPoint, setSelectedRestrictionPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [wildfireDetailLoading, setWildfireDetailLoading] = useState(false);
  const [wildfireLegendExpanded, setWildfireLegendExpanded] = useState(true);
  const [astroDrawerExpanded, setAstroDrawerExpanded] = useState(false);
  const [astroHourOffset, setAstroHourOffset] = useState(0);

  const mapCameraRef = useRef<any>(null);
  const locateSeedRegionRef = useRef<Region | null>(null);
  const handledExtremeTargetRef = useRef<string | null>(null);
  const aviationModeWasActiveRef = useRef(false);
  const aviationTimeAutoSelectedRef = useRef(false);
  const mapPressHandlerRef = useRef<(e: any) => void | Promise<void>>(() => {});
  const [region, setRegion] = useState<Region | null>(null);
  const [mapResetKey, setMapResetKey] = useState(0);

  useEffect(() => {
    const rawView = params?.view ? String(params.view).toLowerCase() : '';
    if (!rawView) return;

    if (rawView === 'astronomer' || rawView === 'astronomy' || rawView === 'astro') {
      router.replace({
        pathname: '/astro-map',
        params: {
          lat: params?.lat ? String(params.lat) : '',
          lon: params?.lon ? String(params.lon) : '',
          from: 'maps-astronomy-mode',
          nav: String(Date.now()),
        },
      } as any);
      return;
    }

    const valid = MAP_VIEWS.some((view) => view.id === rawView);
    if (!valid) return;

    dispatch({ type: 'SET_VIEW', viewId: rawView as any });
  }, [params?.lat, params?.lon, params?.view, router]);

  useEffect(() => {
    dispatch({ type: 'SET_RADAR_FRAME', frameIndex: 0 });
    dispatch({ type: 'SET_RADAR_PLAYING', playing: true });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function hydrateRadarPrefs() {
      try {
        const [storedMode, storedProduct, legacyStoredProduct] = await Promise.all([
          AsyncStorage.getItem(RADAR_MODE_STORAGE_KEY),
          AsyncStorage.getItem(STATION_PRODUCT_STORAGE_KEY),
          AsyncStorage.getItem(LEGACY_STATION_PRODUCT_STORAGE_KEY),
        ]);

        if (cancelled) return;

        if (storedMode === 'station' || storedMode === 'mosaic') {
          setRadarMode('mosaic');
        }

        const preferredStoredProduct = storedProduct ?? legacyStoredProduct;
        if (preferredStoredProduct && STATION_PRODUCT_IDS.has(preferredStoredProduct as RadarProductId)) {
          setStationProduct(
            preferredStoredProduct === 'NET'
              ? 'EET'
              : (preferredStoredProduct as RadarProductId),
          );
        }
      } finally {
        if (!cancelled) radarPrefsHydratedRef.current = true;
      }
    }

    hydrateRadarPrefs();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!radarPrefsHydratedRef.current) return;
    AsyncStorage.setItem(RADAR_MODE_STORAGE_KEY, radarMode).catch(() => {});
  }, [radarMode]);

  useEffect(() => {
    if (!radarPrefsHydratedRef.current) return;
    AsyncStorage.setItem(STATION_PRODUCT_STORAGE_KEY, stationProduct).catch(() => {});
    AsyncStorage.removeItem(LEGACY_STATION_PRODUCT_STORAGE_KEY).catch(() => {});
  }, [stationProduct]);

  const lastPanMarkRef = useRef<number>(0);
  const locateRequestIdRef = useRef(0);
  const wildfireLookupRef = useRef<{ incidents: any; perimeters: any; symbols: any }>({
    incidents: null,
    perimeters: null,
    symbols: null,
  });

  const [mapZoom, setMapZoom] = useState<number>(4);
  const [radarBehaviorZoom, setRadarBehaviorZoom] = useState<number>(4);
  const mapZoomRef = useRef(4);
  const updateMapZoom = useCallback((nextZoom: number) => {
    mapZoomRef.current = nextZoom;
    setMapZoom(nextZoom);
  }, []);
  const trackLiveMapZoom = useCallback((nextZoom: number) => {
    mapZoomRef.current = nextZoom;
  }, []);

  const radarEnabled = !!state.layers?.['radar.reflectivity']?.enabled;
  const radarViewActive = state.viewId === 'radar' || state.viewId === 'storm';
  const stormMode = radarViewActive && state.radarTime.stormMode === true;

  // Keep the old manual station state around for saved-preference compatibility,
  // but do not let it force camera movement or station mode in this iteration.
  const manualStationRadarMode = false;

  const radarAnchor = useMemo(
    () => {
      // Storm Scope follows the user's free map movement. Never lock position.
      // Never force recenter.
      if (region) return { lat: region.latitude, lon: region.longitude };
      return getRadarAnchor(activePlace, loc.state.currentCoords);
    },
    [activePlace, loc.state.currentCoords, region],
  );

  const radarAnchorKey = `${radarAnchor.lat.toFixed(4)},${radarAnchor.lon.toFixed(4)}`;
  const mrmsBetaCoverage = isInsideMrmsBetaCoverage(radarAnchor);

  const autoNearestRadar = useMemo(
    () =>
      resolveNearestRadar(radarAnchor.lat, radarAnchor.lon, {
        filter: isNexradSite,
        maxDistanceKm: 480,
      }),
    [radarAnchor.lat, radarAnchor.lon],
  );

  const localRadarAvailable = !!autoNearestRadar?.site;

  // Normal radar can hand off from the national mosaic to nearest-site NEXRAD,
  // but Storm Scope is the only path that may expose station rings and product
  // controls. Keep that boundary sharp so the common map stays quiet.

  const selectedRadarSite = useMemo(() => {
    const id3 =
      manualRadarSiteId3 ??
      (autoNearestRadar?.site ? normalizeRadarSiteId(autoNearestRadar.site.id) : null);

    if (!id3) return autoNearestRadar?.site ?? null;

    return (
      NEXRAD_SITES.find(
        (site) => isNexradSite(site) && normalizeRadarSiteId(site.id) === id3,
      ) ??
      autoNearestRadar?.site ??
      null
    );
  }, [autoNearestRadar, manualRadarSiteId3]);

  const selectedRadarDistanceMi = useMemo(() => {
    if (!selectedRadarSite) return null;
    return haversineMiles(
      radarAnchor.lat,
      radarAnchor.lon,
      selectedRadarSite.lat,
      selectedRadarSite.lon,
    );
  }, [radarAnchor.lat, radarAnchor.lon, selectedRadarSite]);

  const selectedRadarId3 = selectedRadarSite ? normalizeRadarSiteId(selectedRadarSite.id) : null;

  const stormScopeActive =
    radarEnabled &&
    radarViewActive &&
    stormMode;

  const stormScopeEnabled =
    stormScopeActive &&
    localRadarAvailable &&
    !!selectedRadarSite;

  const stormScopeContextVisible = stormScopeActive;

  const displayedStationProduct = pendingStationProduct ?? stationProduct;

  const stormScopeLocalZoom =
    stormScopeEnabled &&
    stormScopeSourceMode !== 'mosaic' &&
    (stormScopeSourceMode === 'local' || radarBehaviorZoom >= STORM_SCOPE_NEXRAD_MIN_ZOOM);

  const stormScopeNexradVisible = stormScopeLocalZoom;

  const stationRadarMode = stormScopeNexradVisible;

  const showRadarRings =
    stormScopeRangeRingsEnabled &&
    stormScopeNexradVisible &&
    !!selectedRadarSite &&
    radarBehaviorZoom >= STORM_SCOPE_RINGS_MIN_ZOOM;

  const showAdvancedRadarControls = stormScopeContextVisible;

  const product: RadarProductId = stationRadarMode
    ? stormScopeNexradVisible
      ? displayedStationProduct
      : 'N0Q'
    : 'N0Q';

  const effectiveRadarProvider: RadarProviderId =
    stationRadarMode
      ? stormScopeLocalProvider
      : MRMS_RADAR_PREVIEW_ENABLED
        ? wideRadarProvider
        : 'rainviewer';

  const stationRangeRings = useMemo(
    () => buildRadarStationGeoJson(showRadarRings ? selectedRadarSite : null),
    [showRadarRings, selectedRadarSite],
  );

  const nearbyRadarSites = useMemo(
    () => nearestRadarSites(radarAnchor.lat, radarAnchor.lon, 8),
    [radarAnchor.lat, radarAnchor.lon],
  );
  const nearbyRadarSitesGeojson = useMemo(
    () => buildNearbyRadarSitesGeoJson(nearbyRadarSites, selectedRadarId3),
    [nearbyRadarSites, selectedRadarId3],
  );

  const preferBufferedWideRadar = false;

  // When the user pans, update nearest radar context, but do NOT reset the
  // RainViewer animation to frame 0.
  useEffect(() => {
    setManualRadarSiteId3(null);
  }, [radarAnchorKey]);

  const handleMapPress = useCallback((e: any) => mapPressHandlerRef.current(e), []);

  const fireRestrictionsEnabled = !!state.layers?.['fire.restrictions']?.enabled;
  const wildfireSmokeEnabled = !!state.layers?.['wildfire.smoke']?.enabled;
  const wildfireEnabled = !!state.layers?.['wildfire.perimeters']?.enabled;
  const wildfireHotspotsEnabled = !!state.layers?.['wildfire.hotspots']?.enabled;
  const wildfireFireWxEnabled = !!state.layers?.['wildfire.firewx']?.enabled;
  const showWildfireLegend =
    wildfireEnabled || wildfireHotspotsEnabled || (state.viewId === 'wildfire' && wildfireSmokeEnabled);
  const alertsEnabled = !!state.layers?.['alerts.polygons']?.enabled;
  const lightningEnabled = !!state.layers?.['lightning.strikes']?.enabled;
  const lightningOpacity = Number.isFinite(state.layers?.['lightning.strikes']?.opacity)
    ? Math.max(0.12, Math.min(1, state.layers?.['lightning.strikes']?.opacity ?? 0.78))
    : 0.78;
  const windParticlesEnabled = false;
  const windFieldPreloadEnabled = isFocused && !!region;
  const cloudsEnabled = !!state.layers?.['sat.clouds']?.enabled;
  const frontsDay1Enabled = !!state.layers?.['wx.fronts.day1']?.enabled;
  const frontsDay2Enabled = !!state.layers?.['wx.fronts.day2']?.enabled;
  const frontsDay3Enabled = !!state.layers?.['wx.fronts.day3']?.enabled;
  const heatRiskEnabled = !!state.layers?.['heat.nwsHeatRisk']?.enabled;
  const tropicalOutlookEnabled = !!state.layers?.['tropics.nhcOutlook']?.enabled;
  const tropicalTracksEnabled = !!state.layers?.['tropics.nhcTracks']?.enabled;
  const aviationModeActive = state.viewId === 'aviation';
  const aviationTurbEnabled = !aviationModeActive && !!state.layers?.['aviation.gairmet.turb']?.enabled;
  const aviationIceEnabled = !aviationModeActive && !!state.layers?.['aviation.gairmet.ice']?.enabled;
  const aviationSigmetEnabled = !aviationModeActive && !!state.layers?.['aviation.sigmet']?.enabled;
  const aviationCwaEnabled = !aviationModeActive && !!state.layers?.['aviation.cwa']?.enabled;
  const aviationPirepEnabled = !aviationModeActive && !!state.layers?.['aviation.pirep']?.enabled;
  const marineConditionsEnabled = state.viewId === 'mariner' || !!state.layers?.['marine.conditions']?.enabled;
  const marineForecastPreviewEnabled = isMarineForecastPreviewEnabled(__DEV__);
  const marineForecastTimelineActive =
    marineForecastPreviewEnabled && isFocused && !animationRecordMode && state.viewId === 'mariner' && marineConditionsEnabled;
  const marineForecastTimelineFrames = useMemo(
    () => usableMarineTimelineHours(MARINE_OUTLOOK_PREVIEW_FIXTURE),
    [],
  );
  const waterStationsEnabled = WATER_STATIONS_LAYER_ENABLED && !!state.layers?.['water.stations']?.enabled;
  const skyScoreEnabled = !!state.layers?.['astro.skyScore']?.enabled;
  const auroraProbEnabled = !!state.layers?.['space.aurora.prob']?.enabled;
  const auroraOvalEnabled = !!state.layers?.['space.aurora.oval']?.enabled;

  const goesTrueColorEnabled = !!state.layers?.['sat.goes.truecolor']?.enabled;
  const goesEastIrEnabled = !!state.layers?.['sat.goesEast.ir']?.enabled;
  const goesEastWvEnabled = !!state.layers?.['sat.goesEast.wv']?.enabled;
  const goesWestWvEnabled = !!state.layers?.['sat.goesWest.wv']?.enabled;
  const globalTrueColorEnabled = !!state.layers?.['sat.global.truecolor']?.enabled;
  const globalPrecipEnabled = !!state.layers?.['sat.global.precip']?.enabled;
  const animatedSatelliteEnabled =
    cloudsEnabled || goesTrueColorEnabled || goesEastIrEnabled || goesEastWvEnabled || goesWestWvEnabled;
  const anySatelliteEnabled = animatedSatelliteEnabled || goesTrueColorEnabled || globalTrueColorEnabled || globalPrecipEnabled;
  const goesWmsSatelliteOnly =
    (cloudsEnabled || goesEastWvEnabled || goesWestWvEnabled) && !goesTrueColorEnabled && !goesEastIrEnabled;
  const [radarLoopHours, setRadarLoopHours] = useState<RadarLoopHours>(1);
  const [satelliteLoopHours, setSatelliteLoopHours] = useState<SatelliteLoopHours>(2);
  const satelliteLoopMinutes = satelliteLoopHours * 60;
  const satelliteFrameStepMinutes = goesWmsSatelliteOnly ? GOES_WMS_FRAME_STEP_MINUTES : SATELLITE_FRAME_STEP_MINUTES;
  const playbackRate = Math.max(0.5, Math.min(2, state.radarTime.playbackRate ?? 1));
  const satellitePlayIntervalMs = Math.max(300, Math.round(SATELLITE_PLAY_INTERVAL_MS / playbackRate));
  const [satelliteFrames, setSatelliteFrames] = useState<SatelliteFrame[]>(() =>
    buildSatelliteFrames({ minutesBack: SATELLITE_LOOP_MINUTES_BACK }),
  );
  const [trueColorFrames, setTrueColorFrames] = useState<SatelliteFrame[]>([]);
  const [trueColorFrameStatus, setTrueColorFrameStatus] = useState<'idle' | 'loading' | 'ready' | 'stale' | 'unavailable'>('idle');
  const [trueColorSourceAgeMinutes, setTrueColorSourceAgeMinutes] = useState<number | null>(null);
  const [trueColorCatalogRetry, setTrueColorCatalogRetry] = useState(0);
  const trueColorCatalogRetryRef = useRef(0);
  const [infraredFrames, setInfraredFrames] = useState<SatelliteFrame[]>([]);
  const [infraredFrameStatus, setInfraredFrameStatus] = useState<'idle' | 'loading' | 'ready' | 'stale' | 'unavailable'>('idle');
  const [satelliteFrameIndex, setSatelliteFrameIndex] = useState(() =>
    Math.max(0, buildSatelliteFrames({ minutesBack: SATELLITE_LOOP_MINUTES_BACK }).length - 1),
  );
  const [satellitePlaying, setSatellitePlaying] = useState(false);
  useEffect(() => {
    if (!marineForecastTimelineActive || !marineForecastPlaying || marineForecastTimelineFrames.length < 2) {
      return;
    }

    const timer = setInterval(() => {
      // This only advances the fixture point's valid time. It never writes to
      // MapLibre, the camera, selected location, or map-layer state.
      setMarineForecastFrameIndex((current) => nextMarineTimelineFrame(current, marineForecastTimelineFrames.length));
    }, 1_100);

    return () => clearInterval(timer);
  }, [marineForecastPlaying, marineForecastTimelineActive, marineForecastTimelineFrames.length]);

  useEffect(() => {
    if (!marineForecastTimelineActive) {
      setMarineForecastPlaying(false);
      setMarineForecastTimelineExpanded(false);
      setMarineForecastPoint(null);
    }
  }, [marineForecastTimelineActive]);
  const [satelliteBlend, setSatelliteBlend] = useState<{ from: number; to: number; t: number }>({
    from: satelliteFrameIndex,
    to: satelliteFrameIndex,
    t: 1,
  });
  const satelliteWasActiveRef = useRef(false);
  const satelliteFrameIndexRef = useRef(satelliteFrameIndex);
  // A verified multi-frame catalog may drive the shared animation clock. A
  // one-frame stale fallback remains visible, but must never freeze healthy
  // infrared or cloud playback behind it.
  const satellitePlaybackFrames =
    goesTrueColorEnabled && trueColorFrames.length > 1
      ? trueColorFrames
      : goesEastIrEnabled && infraredFrames.length > 1
        ? infraredFrames
        : satelliteFrames;
  const satellitePlaybackFrameCount = satellitePlaybackFrames.length;
  const trueColorUsingCatalog = goesTrueColorEnabled && trueColorFrames.length > 1;
  const infraredUsingCatalog = goesEastIrEnabled && infraredFrames.length > 1;
  const bufferedSatelliteNeedsSecondary =
    !trueColorUsingCatalog &&
    !infraredUsingCatalog &&
    !goesEastWvEnabled &&
    !goesWestWvEnabled &&
    cloudsEnabled;
  const bufferedSatelliteReady =
    satellitePrimaryReady &&
    (!bufferedSatelliteNeedsSecondary || satelliteSecondaryReady);
  const satellitePrimaryReadyCount = satellitePrimaryBufferStatus?.ready ?? 0;
  const satellitePrimaryTotal = satellitePrimaryBufferStatus?.total ?? 0;
  const satellitePrimaryLeadReady =
    satellitePrimaryReadyCount >= Math.min(3, satellitePrimaryTotal || 3) ||
    (satellitePrimaryBufferStatus?.buffering === false &&
      satellitePrimaryReadyCount >= Math.min(2, satellitePrimaryTotal || 2));
  const satelliteSecondaryReadyCount = satelliteSecondaryBufferStatus?.ready ?? 0;
  const satelliteSecondaryTotal = satelliteSecondaryBufferStatus?.total ?? 0;
  const satelliteSecondaryLeadReady =
    !bufferedSatelliteNeedsSecondary ||
    satelliteSecondaryReadyCount >= Math.min(3, satelliteSecondaryTotal || 3) ||
    (satelliteSecondaryBufferStatus?.buffering === false &&
      satelliteSecondaryReadyCount >= Math.min(2, satelliteSecondaryTotal || 2));
  const bufferedSatelliteCandidate =
    trueColorUsingCatalog ||
    infraredUsingCatalog ||
    goesEastWvEnabled ||
    goesWestWvEnabled ||
    cloudsEnabled;
  // GeoColor is the master when both catalog products are active. Do not let
  // it advance by itself: a matched infrared frame must be fully local first.
  const satellitePairReadyForNextFrame = useMemo(() => {
    if (
      !goesTrueColorEnabled ||
      !goesEastIrEnabled ||
      satellitePlaybackFrames.length < 2 ||
      trueColorFrames.length < 2 ||
      infraredFrames.length < 2
    ) {
      return true;
    }

    const nextIndex = (clampIndex(satelliteFrameIndex, satellitePlaybackFrames.length) + 1) % satellitePlaybackFrames.length;
    const nextTrueColorFrame = satellitePlaybackFrames[nextIndex];
    const infraredIndex = nearestFrameIndexByIso(infraredFrames, nextTrueColorFrame?.iso);
    const nextInfraredFrame = infraredIndex >= 0 ? infraredFrames[infraredIndex] : null;
    return !!(
      nextTrueColorFrame &&
      nextInfraredFrame &&
      satellitePrimaryReadyFrameIsos.includes(nextTrueColorFrame.iso) &&
      infraredReadyFrameIsos.includes(nextInfraredFrame.iso)
    );
  }, [
    goesEastIrEnabled,
    goesTrueColorEnabled,
    infraredFrames,
    infraredReadyFrameIsos,
    satelliteFrameIndex,
    satellitePlaybackFrames,
    satellitePrimaryReadyFrameIsos,
    trueColorFrames.length,
  ]);
  const bufferedSatelliteCanAdvance =
    !bufferedSatelliteCandidate ||
    (satellitePrimaryLeadReady && satelliteSecondaryLeadReady && satellitePairReadyForNextFrame);

  useEffect(() => {
    if (!goesTrueColorEnabled) {
      setTrueColorFrames([]);
      setTrueColorFrameStatus('idle');
      setTrueColorSourceAgeMinutes(null);
      trueColorCatalogRetryRef.current = 0;
      return;
    }

    // A background tab can be mounted before its map surface is ready. Waiting
    // for focus prevents an early transient request from stranding True Color
    // in an unavailable state until the user toggles the layer manually.
    if (!isFocused) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    setTrueColorFrameStatus('loading');
    fetchNesdisGeoColorFrames(satelliteLoopMinutes)
      .then(({ frames, fallbackFrame, sourceAgeMinutes }) => {
        if (cancelled) return;
        if (frames.length > 1) {
          setTrueColorFrames(frames);
          setSatelliteFrameIndex(frames.length - 1);
          setTrueColorFrameStatus('ready');
          setTrueColorSourceAgeMinutes(sourceAgeMinutes);
          trueColorCatalogRetryRef.current = 0;
        } else if (fallbackFrame) {
          // Render the newest verified raster as a static image; never animate invented timestamps.
          setTrueColorFrames([fallbackFrame]);
          setSatelliteFrameIndex(0);
          setTrueColorFrameStatus('stale');
          setTrueColorSourceAgeMinutes(sourceAgeMinutes);
        } else {
          setTrueColorFrames([]);
          setTrueColorFrameStatus('unavailable');
          setTrueColorSourceAgeMinutes(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setTrueColorFrames([]);
        setTrueColorFrameStatus('unavailable');
        setTrueColorSourceAgeMinutes(null);

        // One retry recovers a Worker/renderer cold start without creating an
        // unbounded client polling path when the upstream is genuinely down.
        if (trueColorCatalogRetryRef.current < 1) {
          trueColorCatalogRetryRef.current += 1;
          retryTimer = setTimeout(() => {
            if (!cancelled) setTrueColorCatalogRetry((current) => current + 1);
          }, 2500);
        }
      });

    return () => {
      cancelled = true;
      if (retryTimer != null) clearTimeout(retryTimer);
    };
  }, [goesTrueColorEnabled, isFocused, satelliteLoopMinutes, trueColorCatalogRetry]);

  useEffect(() => {
    if (!goesEastIrEnabled) {
      setInfraredFrames([]);
      setInfraredFrameStatus('idle');
      return;
    }

    let cancelled = false;
    setInfraredFrameStatus('loading');
    fetchNesdisAbi13Frames(satelliteLoopMinutes)
      .then(({ frames, fallbackFrame }) => {
        if (cancelled) return;
        if (frames.length > 1) {
          setInfraredFrames(frames);
          setSatelliteFrameIndex(frames.length - 1);
          setInfraredFrameStatus('ready');
        } else if (fallbackFrame) {
          setInfraredFrames([fallbackFrame]);
          setSatelliteFrameIndex(0);
          setInfraredFrameStatus('stale');
        } else {
          setInfraredFrames([]);
          setInfraredFrameStatus('unavailable');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setInfraredFrames([]);
        setInfraredFrameStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [goesEastIrEnabled, satelliteLoopMinutes]);

  useEffect(() => {
    if (!animatedSatelliteEnabled) {
      satelliteWasActiveRef.current = false;
      setSatellitePlaying(false);
      return;
    }

    if (!satelliteWasActiveRef.current) {
      satelliteWasActiveRef.current = true;
      setSatelliteFrames(buildSatelliteFrames({ minutesBack: satelliteLoopMinutes, stepMinutes: satelliteFrameStepMinutes }));
      setSatelliteFrameIndex((current) => {
        const frames = buildSatelliteFrames({ minutesBack: satelliteLoopMinutes, stepMinutes: satelliteFrameStepMinutes });
        return clampIndex(current > 0 ? current : frames.length - 1, frames.length);
      });
      setSatellitePlaying(true);
    }
  }, [animatedSatelliteEnabled, satelliteLoopMinutes, satelliteFrameStepMinutes]);

  useEffect(() => {
    if (!animatedSatelliteEnabled) return;

    const refresh = setInterval(() => {
      setSatelliteFrames((current) => {
        const next = buildSatelliteFrames({ minutesBack: satelliteLoopMinutes, stepMinutes: satelliteFrameStepMinutes });
        if (current.length && current[current.length - 1]?.iso === next[next.length - 1]?.iso) return current;
        setSatelliteFrameIndex((index) => clampIndex(index + (next.length - current.length), next.length));
        return next;
      });
    }, 5 * 60_000);

    return () => clearInterval(refresh);
  }, [animatedSatelliteEnabled, satelliteLoopMinutes, satelliteFrameStepMinutes]);

  useEffect(() => {
    if (!animatedSatelliteEnabled) return;

    const next = buildSatelliteFrames({ minutesBack: satelliteLoopMinutes, stepMinutes: satelliteFrameStepMinutes });
    setSatelliteFrames((currentFrames) => {
      setSatelliteFrameIndex((current) => clampIndex(current + (next.length - currentFrames.length), next.length));
      return next;
    });
  }, [animatedSatelliteEnabled, satelliteLoopMinutes, satelliteFrameStepMinutes]);

  useEffect(() => {
    if (
      radarEnabled ||
      !animatedSatelliteEnabled ||
      !satellitePlaying ||
      satellitePlaybackFrameCount < 2 ||
      !bufferedSatelliteCanAdvance
    ) return;

    const timer = setInterval(() => {
      setSatelliteFrameIndex((current) => (clampIndex(current, satellitePlaybackFrameCount) + 1) % satellitePlaybackFrameCount);
    }, satellitePlayIntervalMs);

    return () => clearInterval(timer);
  }, [
    animatedSatelliteEnabled,
    bufferedSatelliteCanAdvance,
    radarEnabled,
    satellitePlaybackFrameCount,
    satellitePlaying,
    satellitePlayIntervalMs,
  ]);

  useEffect(() => {
    if (!animatedSatelliteEnabled || satellitePlaybackFrameCount < 2) {
      setSatelliteBlend({ from: satelliteFrameIndex, to: satelliteFrameIndex, t: 1 });
      satelliteFrameIndexRef.current = satelliteFrameIndex;
      return;
    }

    if (bufferedSatelliteCandidate && bufferedSatelliteReady) {
      const current = clampIndex(satelliteFrameIndex, satellitePlaybackFrameCount);
      setSatelliteBlend({ from: current, to: current, t: 1 });
      satelliteFrameIndexRef.current = current;
      return;
    }

    const previous = clampIndex(satelliteFrameIndexRef.current, satellitePlaybackFrameCount);
    const next = clampIndex(satelliteFrameIndex, satellitePlaybackFrameCount);
    if (previous === next) {
      setSatelliteBlend({ from: next, to: next, t: 1 });
      satelliteFrameIndexRef.current = next;
      return;
    }

    const startedAt = Date.now();
    const blendMs = 820;
    setSatelliteBlend({ from: previous, to: next, t: 0 });
    satelliteFrameIndexRef.current = next;

    const timer = setInterval(() => {
      const raw = (Date.now() - startedAt) / blendMs;
      const t = Math.max(0, Math.min(1, raw));
      const eased = t * t * (3 - 2 * t);
      setSatelliteBlend({ from: previous, to: next, t: eased });
      if (t >= 1) clearInterval(timer);
    }, 40);

    return () => clearInterval(timer);
  }, [
    animatedSatelliteEnabled,
    bufferedSatelliteReady,
    bufferedSatelliteCandidate,
    satelliteFrameIndex,
    satellitePlaybackFrameCount,
  ]);

  const configuredCloudsOpacity = Number.isFinite(state.layers?.['sat.clouds']?.opacity)
    ? state.layers['sat.clouds'].opacity
    : 0.85;
  const frontsDay1Opacity = Number.isFinite(state.layers?.['wx.fronts.day1']?.opacity)
    ? state.layers['wx.fronts.day1'].opacity
    : 0.96;
  const frontsDay2Opacity = Number.isFinite(state.layers?.['wx.fronts.day2']?.opacity)
    ? state.layers['wx.fronts.day2'].opacity
    : 0.92;
  const frontsDay3Opacity = Number.isFinite(state.layers?.['wx.fronts.day3']?.opacity)
    ? state.layers['wx.fronts.day3'].opacity
    : 0.88;
  const heatRiskOpacity = Number.isFinite(state.layers?.['heat.nwsHeatRisk']?.opacity)
    ? state.layers['heat.nwsHeatRisk'].opacity
    : 0.56;
  const tropicalOutlookOpacity = Number.isFinite(state.layers?.['tropics.nhcOutlook']?.opacity)
    ? state.layers['tropics.nhcOutlook'].opacity
    : 0.72;
  const tropicalTracksOpacity = Number.isFinite(state.layers?.['tropics.nhcTracks']?.opacity)
    ? state.layers['tropics.nhcTracks'].opacity
    : 0.82;
  const windParticlesOpacity = Number.isFinite(state.layers?.['wx.wind.particles']?.opacity)
    ? state.layers['wx.wind.particles'].opacity
    : 0.72;
  const fireRestrictionsOpacity = Number.isFinite(state.layers?.['fire.restrictions']?.opacity)
    ? state.layers['fire.restrictions'].opacity
    : 0.48;
  const wildfireSmokeOpacity = Number.isFinite(state.layers?.['wildfire.smoke']?.opacity)
    ? state.layers['wildfire.smoke'].opacity
    : 0.55;
  const wildfireFireWxOpacity = Number.isFinite(state.layers?.['wildfire.firewx']?.opacity)
    ? state.layers['wildfire.firewx'].opacity
    : 0.76;
  const alertsOpacity = Number.isFinite(state.layers?.['alerts.polygons']?.opacity)
    ? state.layers['alerts.polygons'].opacity
    : 0.95;

  const configuredTrueColorOpacity = Number.isFinite(state.layers?.['sat.goes.truecolor']?.opacity)
    ? state.layers['sat.goes.truecolor'].opacity
    : 0.96;

  const configuredInfraredOpacity = Number.isFinite(state.layers?.['sat.goesEast.ir']?.opacity)
    ? state.layers['sat.goesEast.ir'].opacity
    : 0.94;

  const goesEastWvOpacity = Number.isFinite(state.layers?.['sat.goesEast.wv']?.opacity)
    ? state.layers['sat.goesEast.wv'].opacity
    : 0.94;

  const goesWestWvOpacity = Number.isFinite(state.layers?.['sat.goesWest.wv']?.opacity)
    ? state.layers['sat.goesWest.wv'].opacity
    : 0.94;
  const globalTrueColorOpacity = Number.isFinite(state.layers?.['sat.global.truecolor']?.opacity)
    ? state.layers['sat.global.truecolor'].opacity
    : 0.82;
  const globalPrecipOpacity = Number.isFinite(state.layers?.['sat.global.precip']?.opacity)
    ? state.layers['sat.global.precip'].opacity
    : 0.72;
  const aviationTurbOpacity = Number.isFinite(state.layers?.['aviation.gairmet.turb']?.opacity)
    ? state.layers['aviation.gairmet.turb'].opacity
    : 0.72;
  const aviationIceOpacity = Number.isFinite(state.layers?.['aviation.gairmet.ice']?.opacity)
    ? state.layers['aviation.gairmet.ice'].opacity
    : 0.72;
  const aviationSigmetOpacity = Number.isFinite(state.layers?.['aviation.sigmet']?.opacity)
    ? state.layers['aviation.sigmet'].opacity
    : 0.82;
  const aviationCwaOpacity = Number.isFinite(state.layers?.['aviation.cwa']?.opacity)
    ? state.layers['aviation.cwa'].opacity
    : 0.76;
  const aviationPirepOpacity = Number.isFinite(state.layers?.['aviation.pirep']?.opacity)
    ? state.layers['aviation.pirep'].opacity
    : 0.9;
  const marineConditionsOpacity = Number.isFinite(state.layers?.['marine.conditions']?.opacity)
    ? state.layers['marine.conditions'].opacity
    : 0.9;
  const waterStationsOpacity = Number.isFinite(state.layers?.['water.stations']?.opacity)
    ? state.layers['water.stations'].opacity
    : 0.9;
  const skyScoreOpacity = Number.isFinite(state.layers?.['astro.skyScore']?.opacity)
    ? state.layers['astro.skyScore'].opacity
    : 0.85;
  const auroraProbOpacity = Number.isFinite(state.layers?.['space.aurora.prob']?.opacity)
    ? state.layers['space.aurora.prob'].opacity
    : 0.75;
  const auroraOvalOpacity = Number.isFinite(state.layers?.['space.aurora.oval']?.opacity)
    ? state.layers['space.aurora.oval'].opacity
    : 0.9;

  const aviationOverlayEnabled =
    aviationTurbEnabled || aviationIceEnabled || aviationSigmetEnabled || aviationCwaEnabled || aviationPirepEnabled;
  const aviationData = useAviationMapData(aviationOverlayEnabled || aviationModeActive);
  const aviationAvailableTimes = useMemo(() => aviationData.validTimes ?? [], [aviationData.validTimes]);

  useEffect(() => {
    if (aviationModeActive && !aviationModeWasActiveRef.current) {
      // Render a responsive shell first. Once advisory data arrives, the next
      // effect selects the first source-valid window instead of an empty time.
      aviationTimeAutoSelectedRef.current = false;
      setSelectedAviationValidTime(new Date());
    }
    if (!aviationModeActive) aviationTimeAutoSelectedRef.current = false;
    aviationModeWasActiveRef.current = aviationModeActive;
  }, [aviationModeActive]);

  useEffect(() => {
    if (!aviationModeActive || aviationTimeAutoSelectedRef.current) return;
    const nextValidTime = pickCurrentAviationValidTime(aviationAvailableTimes);
    if (!nextValidTime) return;
    aviationTimeAutoSelectedRef.current = true;
    setSelectedAviationValidTime(new Date(nextValidTime));
  }, [aviationAvailableTimes, aviationModeActive]);

  const normalizedAviationHazards = useMemo(
    () => normalizeAviationFeatureCollection(aviationData.allHazards),
    [aviationData.allHazards],
  );
  const normalizedAviationPireps = useMemo(
    () => normalizeAviationFeatureCollection(aviationData.pireps),
    [aviationData.pireps],
  );
  const visibleAviationHazards = useMemo(
    () =>
      filterAviationFeatures({
        features: normalizedAviationHazards,
        selectedProducts: selectedAviationProducts,
        selectedHazards: selectedAviationHazards,
        selectedAltitudeFt: selectedAviationAltitudeFt,
        selectedValidTime: selectedAviationValidTime,
        showUnknownAltitude: showUnknownAviationAltitude,
      }),
    [
      normalizedAviationHazards,
      selectedAviationAltitudeFt,
      selectedAviationHazards,
      selectedAviationProducts,
      selectedAviationValidTime,
      showUnknownAviationAltitude,
    ],
  );
  const visibleAviationPireps = useMemo(
    () =>
      selectedAviationProducts.includes('pirep')
        ? filterAviationFeatures({
            features: normalizedAviationPireps,
            selectedProducts: ['pirep'],
            selectedHazards: selectedAviationHazards,
            selectedAltitudeFt: selectedAviationAltitudeFt,
            selectedValidTime: selectedAviationValidTime,
            showUnknownAltitude: true,
            includeMissingValidTime: true,
            ignoreValidTime: true,
          })
        : [],
    [
      normalizedAviationPireps,
      selectedAviationAltitudeFt,
      selectedAviationHazards,
      selectedAviationProducts,
      selectedAviationValidTime,
    ],
  );
  const aviationHazardsFc = useMemo(
    () => aviationFeaturesToFeatureCollection(visibleAviationHazards),
    [visibleAviationHazards],
  );
  const aviationPirepsFc = useMemo(
    () => aviationFeaturesToFeatureCollection(visibleAviationPireps),
    [visibleAviationPireps],
  );

  const handleAviationFeaturePress = useCallback(
    (e: any) => {
      const id = String(e?.features?.[0]?.properties?.id ?? e?.features?.[0]?.id ?? '');
      const feature = [...visibleAviationHazards, ...visibleAviationPireps].find((item) => item.id === id);
      if (feature) setSelectedAviationFeature(feature);
    },
    [visibleAviationHazards, visibleAviationPireps],
  );

  const aviationFiltered = useMemo(
    () => ({
      turbulence: aviationData.turbulence,
      icing: aviationData.icing,
      advisories: aviationData.advisories,
      centerWeather: aviationData.centerWeather,
    }),
    [aviationData.advisories, aviationData.centerWeather, aviationData.icing, aviationData.turbulence],
  );

  const activeLayerSummary = useMemo(() => getActiveLayerSummary(state), [state]);

  const centerForRadar = useMemo(() => {
    // Keep radar fetches anchored to the user's actual map view so pinch and
    // pan never appear to recentre the content back to the selected site.
    if (region) return { lat: region.latitude, lon: region.longitude };

    if (stationRadarMode && selectedRadarSite) {
      return { lat: selectedRadarSite.lat, lon: selectedRadarSite.lon };
    }

    return { lat: 39.5, lon: -98.35 };
  }, [region, selectedRadarSite, stationRadarMode]);

  const nationalHistorySelected = (!stationRadarMode && effectiveRadarProvider !== 'rainviewer') || (stationRadarMode && effectiveRadarProvider === 'level3');
  const effectiveRadarLoopHours = nationalHistorySelected ? Math.min(3, radarLoopHours) : radarLoopHours;
  const radarCtl = useRadarController({
    state,
    dispatch,
    sheetValue: { radarProvider: effectiveRadarProvider },
    centerForRadar,
    mapZoom: radarBehaviorZoom,
    product,
    rawMode,
    region,
    stationMode: stationRadarMode,
    radarSiteId3: stationRadarMode ? selectedRadarId3 : null,
    localMinZoom: 12,
    ridgeMinZoom: stationRadarMode ? 2 : 8.6,
    animationQuality: BEST_ANIMATION_QUALITY,
    suspendRasterTransitions: false,
    networkActive: isFocused && radarAppActive,
    playbackBlocked: false,
    playbackRate,
    loopHours: effectiveRadarLoopHours,
    mrmsProduct: wideMrmsProduct,
  });

  const atmosphericComposition = resolveAtmosphericComposition({
    radarEnabled,
    cloudsEnabled,
    trueColorEnabled: goesTrueColorEnabled,
    infraredEnabled: goesEastIrEnabled,
    radarOpacity: radarCtl.radarOpacity,
    cloudsOpacity: configuredCloudsOpacity,
    trueColorOpacity: configuredTrueColorOpacity,
    infraredOpacity: configuredInfraredOpacity,
  });
  const cloudsOpacity = atmosphericComposition.cloudsOpacity;
  const goesTrueColorOpacity = atmosphericComposition.trueColorOpacity;
  const goesEastIrOpacity = atmosphericComposition.infraredOpacity;

  const uiFrames = radarCtl.uiFrames;
  const uiTemplates = radarCtl.uiTemplates ?? [];
  const frameCount = radarCtl.frameCount;
  const activeFrameIso = radarCtl.activeFrameIso;
  const timestampLabel = radarCtl.timestampLabel;
  const activeRadarProvider = radarCtl.effectiveRadarProvider ?? effectiveRadarProvider;
  const radarProductMeta = RADAR_PRODUCT_META[product];
  const wideMrmsProductMeta =
    getRainfallProduct(wideMrmsProduct) ?? MRMS_PRODUCT_OPTIONS.find((item) => item.id === wideMrmsProduct) ?? MRMS_PRODUCT_OPTIONS[0];
  const ownedMrmsFrameCount = radarCtl.mrmsFrameCount ?? (activeRadarProvider === 'mrms' ? frameCount : 0);
  const ownedMrmsHasTemplate = !!radarCtl.mrmsTemplateAvailable || (
    activeRadarProvider === 'mrms' && uiTemplates.some((template) => !!template)
  );
  const rainfallHours = getRainfallProduct(wideMrmsProduct)?.hours ?? null;
  const rainfallTimeline = activeRadarProvider === 'mrms' && rainfallHours !== null;
  const weatherPowerMrmsActive = activeRadarProvider === 'mrms' && radarCtl.mrmsSource === 'weatherpower';
  const rainfallStatusText = weatherPowerMrmsActive && rainfallHours !== null && activeFrameIso
    ? `${rainfallHours}h total · Delayed hourly analysis · Ending ${new Date(activeFrameIso).toLocaleString()}` : null;
  const weatherPowerLevel3Active = radarCtl.usingLevel3 && !!radarCtl.debug?.activeFrameTemplate?.includes('/v1/radar/weatherpower/level3/tiles/');
  const weatherPowerActive = weatherPowerMrmsActive || weatherPowerLevel3Active;
  const weatherPowerScale = weatherPowerMrmsActive ? getWeatherPowerScale(wideMrmsProduct)
    : weatherPowerLevel3Active || (stationRadarMode && effectiveRadarProvider === 'level3' && (product === 'N0C' || product === 'N0X')) ? getWeatherPowerLevel3Scale(product === 'N0U' ? 'N0G' : product) : null;
  const selectedMrmsScale = activeRadarProvider === 'mrms'
    ? getWeatherPowerScale(wideMrmsProduct)
    : null;
  const showingSelectedMrmsProduct = activeRadarProvider === 'mrms' && ownedMrmsFrameCount > 0 && ownedMrmsHasTemplate;
  const wideRadarLegendTitle = showingSelectedMrmsProduct ? wideMrmsProductMeta.title : 'Reflectivity';
  const wideRadarLegendLeft = showingSelectedMrmsProduct
    ? wideMrmsProduct === 'EchoTop_18'
      ? 'LOW'
      : wideMrmsProduct === 'PrecipRate'
        ? 'LIGHT'
        : '5 dBZ'
    : '5 dBZ';
  const wideRadarLegendMid = showingSelectedMrmsProduct
    ? wideMrmsProduct === 'EchoTop_18'
      ? 'TOPS'
      : wideMrmsProduct === 'PrecipRate'
        ? 'RATE'
        : '40 dBZ'
    : '40 dBZ';
  const wideRadarLegendRight = showingSelectedMrmsProduct
    ? wideMrmsProduct === 'EchoTop_18'
      ? 'HIGH'
      : wideMrmsProduct === 'PrecipRate'
        ? 'HEAVY'
        : '75+'
    : '75+';
  const atmosphericTimelineFrames = useMemo(
    () => buildMasterTimelineFrames(radarEnabled ? uiFrames : [], animatedSatelliteEnabled ? satellitePlaybackFrames : []),
    [animatedSatelliteEnabled, radarEnabled, satellitePlaybackFrames, uiFrames],
  );
  const atmosphericTimelineActive = radarEnabled && animatedSatelliteEnabled && atmosphericTimelineFrames.length > 1;
  const atmosphericTimelineFrameIndex = useMemo(() => {
    const fallbackIso =
      activeFrameIso ?? satellitePlaybackFrames[clampIndex(satelliteFrameIndex, satellitePlaybackFrameCount)]?.iso ?? null;
    const nearestIndex = nearestFrameIndexByIso(atmosphericTimelineFrames, fallbackIso);
    return nearestIndex >= 0 ? nearestIndex : clampIndex(state.radarTime.frameIndex, atmosphericTimelineFrames.length);
  }, [
    activeFrameIso,
    atmosphericTimelineFrames,
    satelliteFrameIndex,
    satellitePlaybackFrameCount,
    satellitePlaybackFrames,
    state.radarTime.frameIndex,
  ]);
  const synchronizedSatelliteFrameIndex = useMemo(() => {
    if (radarEnabled && activeFrameIso && satellitePlaybackFrameCount > 0) {
      const nearestIndex = nearestFrameIndexByIso(satellitePlaybackFrames, activeFrameIso);
      if (nearestIndex >= 0) return nearestIndex;
    }

    return clampIndex(satelliteFrameIndex, satellitePlaybackFrameCount);
  }, [
    activeFrameIso,
    radarEnabled,
    satelliteFrameIndex,
    satellitePlaybackFrameCount,
    satellitePlaybackFrames,
  ]);
  const synchronizedSatelliteBlend = useMemo(() => {
    const fallback = {
      from: clampIndex(satelliteBlend.from, satellitePlaybackFrameCount),
      to: clampIndex(satelliteBlend.to, satellitePlaybackFrameCount),
      t: satelliteBlend.t,
    };

    if (!radarEnabled || satellitePlaybackFrameCount < 2) return fallback;

    const radarBlend = radarCtl.debug?.xfade;
    if (!radarBlend || !uiFrames.length) {
      return {
        from: synchronizedSatelliteFrameIndex,
        to: synchronizedSatelliteFrameIndex,
        t: 1,
      };
    }

    const radarFromIso = uiFrames[clampIndex(radarBlend.from, uiFrames.length)]?.iso ?? activeFrameIso;
    const radarToIso = uiFrames[clampIndex(radarBlend.to, uiFrames.length)]?.iso ?? activeFrameIso;
    const fromIndex = nearestFrameIndexByIso(satellitePlaybackFrames, radarFromIso);
    const toIndex = nearestFrameIndexByIso(satellitePlaybackFrames, radarToIso);
    const from = fromIndex >= 0 ? fromIndex : synchronizedSatelliteFrameIndex;
    const to = toIndex >= 0 ? toIndex : synchronizedSatelliteFrameIndex;

    return {
      from,
      to,
      t: Math.max(0, Math.min(1, radarBlend.t)),
    };
  }, [
    activeFrameIso,
    radarCtl.debug?.xfade,
    radarEnabled,
    satelliteBlend.from,
    satelliteBlend.t,
    satelliteBlend.to,
    satellitePlaybackFrameCount,
    satellitePlaybackFrames,
    synchronizedSatelliteFrameIndex,
    uiFrames,
  ]);
  const radarPlaybackWatchRef = useRef({
    frameIndex: -1,
    changedAt: 0,
    playlistKey: '',
  });

  const radarPlaylistKey = useMemo(() => {
    if (!radarEnabled || frameCount < 2) return 'none';
    const firstIso = uiFrames[0]?.iso ?? 'start';
    const lastIso = uiFrames[frameCount - 1]?.iso ?? 'end';
    return `${activeRadarProvider}:${stationRadarMode ? 'station' : 'mosaic'}:${frameCount}:${firstIso}:${lastIso}`;
  }, [activeRadarProvider, frameCount, radarEnabled, stationRadarMode, uiFrames]);

  useEffect(() => {
    const currentFrame = clampIndex(state.radarTime.frameIndex, frameCount);
    const watch = radarPlaybackWatchRef.current;

    if (watch.playlistKey !== radarPlaylistKey) {
      radarPlaybackWatchRef.current = {
        frameIndex: currentFrame,
        changedAt: Date.now(),
        playlistKey: radarPlaylistKey,
      };
      return;
    }

    if (watch.frameIndex !== currentFrame) {
      watch.frameIndex = currentFrame;
      watch.changedAt = Date.now();
    }
  }, [frameCount, radarPlaylistKey, state.radarTime.frameIndex]);

  useEffect(() => {
    if (!radarEnabled) return;
    if (!radarViewActive) return;
    if (stationRadarMode) return;
    if (!state.radarTime.playing) return;
    if (frameCount < 2) return;

    const timer = setInterval(() => {
      const watch = radarPlaybackWatchRef.current;
      if (watch.playlistKey !== radarPlaylistKey) return;
      if (Date.now() - watch.changedAt < 1800) return;

      const currentFrame = clampIndex(watch.frameIndex, frameCount);
      let nextFrame = currentFrame;
      for (let step = 1; step <= frameCount; step++) {
        const candidate = (currentFrame + step) % frameCount;
        if (uiTemplates[candidate]) {
          nextFrame = candidate;
          break;
        }
      }

      if (nextFrame === currentFrame) return;

      watch.frameIndex = nextFrame;
      watch.changedAt = Date.now();
      dispatch({ type: 'SET_RADAR_FRAME', frameIndex: nextFrame });
      dispatch({ type: 'SET_RADAR_PLAYING', playing: true });
    }, 650);

    return () => clearInterval(timer);
  }, [
    dispatch,
    frameCount,
    radarEnabled,
    radarPlaylistKey,
    radarViewActive,
    state.radarTime.playing,
    stationRadarMode,
    uiTemplates,
  ]);

  const dualPolSelected = product === 'N0C' || product === 'N0X';
  const localFallbackMessage = dualPolSelected ? 'No compatible fallback for this product' : 'IEM fallback when available';
  const weatherPowerLevel3Requested = stormScopeLocalZoom && stormScopeLocalProvider === 'level3';
  const weatherPowerLevel3ProductSupported = WEATHERPOWER_LEVEL3_PRODUCT_IDS.has(product);
  const stationProductLoading =
    stormScopeLocalZoom &&
    (
      weatherPowerLevel3Requested
        ? radarCtl.level3Loading
        : radarCtl.iemLoading
    );

  const stationProductUnavailable =
    stormScopeLocalZoom && !stationProductLoading && frameCount <= 0;

  const stationProductLatestOnly =
    product === 'N0Z' || product === 'EET' || product === 'NET';
  const weatherPowerLevel3FrameCount = radarCtl.level3FrameCount ?? 0;
  const stationProductSourceLabel =
    !stormScopeEnabled
      ? 'Storm Scope off'
      : stormScopeSourceMode === 'mosaic'
          ? 'using broad mosaic radar'
      : !stormScopeLocalZoom
          ? 'zoom in for local NEXRAD products'
          : radarCtl.usingLevel3
            ? 'Data: WeatherPower'
          : weatherPowerLevel3Requested && !weatherPowerLevel3ProductSupported
            ? 'WeatherPower product unsupported; using IEM fallback'
          : weatherPowerLevel3Requested && radarCtl.level3Error
            ? `WeatherPower unavailable; ${localFallbackMessage.toLowerCase()}`
          : radarCtl.usingLocalImage && (product === 'N0Q' || product === 'N0B' || product === 'N0Z')
            ? 'live local NEXRAD image'
          : stationProductLatestOnly
            ? 'single-site latest tile'
            : radarCtl.usingIemRidgeAnimated
              ? 'single-site RIDGE'
              : stationProductUnavailable
              ? 'source unavailable'
            : 'loading station scans';

  const stormScopeHealthLine = weatherPowerLevel3Requested
    ? weatherPowerLevel3Active ? `${weatherPowerLevel3FrameCount} native scans · Data: WeatherPower`
      : radarCtl.level3Loading ? `Loading WeatherPower scans; ${localFallbackMessage.toLowerCase()}`
      : radarCtl.level3Error ? `WeatherPower unavailable; ${localFallbackMessage.toLowerCase()}` : null
    : null;

  const stormScopeMode: 'mosaic' | 'local' = stormScopeLocalZoom ? 'local' : 'mosaic';
  const stormScopeStatusLabel = stormScopeLocalZoom ? 'Local' : 'National';
  const stormScopeDistanceLabel =
    selectedRadarDistanceMi != null
      ? `${Math.round(selectedRadarDistanceMi)} mi from map center`
      : 'Distance pending';
  const stormScopeTiltLabel =
    stormScopeLocalZoom && product !== 'EET' && product !== 'NET'
      ? weatherPowerLevel3Active ? 'Lowest tilt' : '0.5° tilt'
      : null;
  const stormScopeSiteTitle = stormScopeLocalZoom && selectedRadarSite
    ? `${getStationDisplayId(selectedRadarSite)} · ${selectedRadarSite.name}`
    : 'National radar overview';
  const stormScopeProductLine = stormScopeLocalZoom
    ? `${radarProductMeta.legendTitle} · ${stationProductLoading ? 'Loading...' : activeFrameIso ? formatFrameAge(activeFrameIso) : stationProductUnavailable ? 'Temporarily unavailable' : 'Latest scan'}`
    : `Reflectivity · ${activeFrameIso ? formatFrameAge(activeFrameIso) : 'Latest scan'}`;
  const stormScopeMetadataLine = stormScopeLocalZoom
    ? [
        stormScopeStatusLabel,
        stormScopeTiltLabel,
        stormScopeDistanceLabel,
      ].filter(Boolean).join('   ')
    : stormScopeSourceMode === 'mosaic'
      ? 'Broad mosaic selected. Switch to Local for NEXRAD products.'
      : 'Local products available when zoomed closer or by selecting Local.';
  const stormScopeWarningMessage =
    radarCtl.iemError && stormScopeLocalZoom && !weatherPowerLevel3Active
      ? `${radarProductMeta.legendTitle} unavailable: ${radarCtl.iemError}`
      : stationProductUnavailable
      ? `${radarProductMeta.legendTitle} temporarily unavailable`
      : !stormScopeLocalZoom && stormScopeSourceMode !== 'mosaic'
        ? 'Zoom closer for local radar products.'
        : null;
  const pendingProductMeta =
    pendingStationProduct
      ? RADAR_PRODUCT_META[pendingStationProduct as RadarProductId]
      : null;
  const stormScopeLoadingMessage = stationProductLoading
    ? pendingStationProduct && pendingStationProduct !== stationProduct
      ? `Loading ${pendingProductMeta?.summaryLabel?.toLowerCase() ?? 'requested product'} while keeping ${RADAR_PRODUCT_META[stationProduct].summaryLabel.toLowerCase()} visible...`
      : `Loading ${radarProductMeta.summaryLabel.toLowerCase()}...`
    : null;
  const stormScopeIsStale = !!activeFrameIso && Math.round((Date.now() - new Date(activeFrameIso).getTime()) / 60000) >= 15;

  useEffect(() => {
    if (!stormScopeLocalZoom) return;
    if (weatherPowerLevel3Requested) return;
    if (pendingStationProduct) return;
    if (stationProductLoading) return;
    if (stationProduct !== 'N0B') return;
    if (!stationProductUnavailable && !radarCtl.iemError && !stormScopeIsStale) return;

    setStationProduct('N0Q');
  }, [
    pendingStationProduct,
    radarCtl.iemError,
    stationProduct,
    stationProductLoading,
    stationProductUnavailable,
    stormScopeIsStale,
    stormScopeLocalZoom,
    weatherPowerLevel3Requested,
  ]);

  const stormScopeProductOptions = useMemo(() => {
    return STATION_RADAR_PRODUCTS.map((item) => {
      const weatherPowerLevel3Mode = stormScopeLocalProvider === 'level3';
      const weatherPowerLevel3Available = weatherPowerLevel3Mode && WEATHERPOWER_LEVEL3_PRODUCT_IDS.has(item.id as RadarProductId);
      const available =
        stormScopeLocalZoom && weatherPowerLevel3Mode
          ? weatherPowerLevel3Available
          : stormScopeLocalZoom
            ? item.enabled && item.id !== 'N0C' && item.id !== 'N0X'
          : item.id === 'N0Q';
      const active = stormScopeLocalZoom
        ? displayedStationProduct === item.id
        : item.id === 'N0Q';
      const isAnimatedReflectivity = item.id === 'N0Q' || item.id === 'N0B';
      const readyLabel =
        weatherPowerLevel3Available
          ? item.id === 'N0U' ? 'WeatherPower N0G · radial velocity in knots' : item.id === 'N0C' ? 'WeatherPower N0C · unitless target consistency' : item.id === 'N0X' ? 'WeatherPower N0X · differential reflectivity in dB' : 'WeatherPower N0B · reflectivity in dBZ'
        : item.id === 'N0U'
          ? 'Upstream animated velocity when available'
          : item.id === 'N0Z'
            ? 'Upstream legacy velocity'
          : item.id === 'N0S'
              ? 'Upstream animated storm-relative wind'
              : item.id === 'EET'
                ? 'Upstream latest echo tops'
                : isAnimatedReflectivity
                    ? 'Upstream animated local scans'
                    : 'Animated local scans';
      const unavailableReason =
        stormScopeLocalZoom && weatherPowerLevel3Mode && !weatherPowerLevel3Available
          ? item.id === 'N0Q'
            ? 'Select N0B reflectivity for WeatherPower.'
            : item.id === 'N0C' || item.id === 'N0X' ? 'WeatherPower dual-pol activation is pending.' : 'Use IEM for this product; WeatherPower currently supports reflectivity and base velocity.'
        : !stormScopeLocalZoom && item.id !== 'N0Q'
          ? stormScopeSourceMode === 'mosaic'
            ? 'Switch Storm Scope source to Local for NEXRAD products.'
            : 'Zoom closer or switch Storm Scope source to Local.'
          : stormScopeLocalProvider === 'iem' && (item.id === 'N0C' || item.id === 'N0X')
            ? 'Select WeatherPower for the validated dual-pol colors and units.'
          : !item.enabled
            ? LIGHTNING_UNSUPPORTED_REASON
            : null;
      const loading =
        active && (pendingStationProduct === item.id || stationProductLoading);

      return {
        id: String(item.id),
        shortLabel: weatherPowerLevel3Available && item.id === 'N0U' ? 'Velocity' : item.shortLabel,
        title: weatherPowerLevel3Available && item.id === 'N0U' ? 'Base radial velocity (N0G)' : item.label,
        subtitle: available ? readyLabel : item.subtitle,
        available,
        unavailableReason,
        active,
        loading,
        statusLabel: loading
          ? pendingStationProduct && pendingStationProduct !== stationProduct
            ? 'Switching...'
            : 'Loading...'
          : available
            ? weatherPowerLevel3Available
                ? 'WeatherPower'
              : item.id === 'N0B' || item.id === 'N0Q'
                ? 'Upstream'
                : item.id === 'N0Z' || item.id === 'EET'
                  ? 'Latest only'
                  : 'Ready'
            : 'Unsupported',
      };
    });
  }, [
    displayedStationProduct,
    pendingStationProduct,
    stationProduct,
    stationProductLoading,
    stormScopeLocalProvider,
    stormScopeLocalZoom,
    stormScopeSourceMode,
  ]);
  const stormScopeQuickToggles = useMemo(() => ([
    {
      id: 'source-auto',
      label: 'Smart',
      active: stormScopeSourceMode === 'auto',
      onPress: () => setStormScopeSourceMode('auto'),
    },
    {
      id: 'source-mosaic',
      label: 'National',
      active: stormScopeSourceMode === 'mosaic',
      onPress: () => {
        setStormScopeSourceMode('mosaic');
        setPendingStationProduct(null);
      },
    },
    {
      id: 'source-local',
      label: 'Local',
      active: stormScopeSourceMode === 'local',
      onPress: () => setStormScopeSourceMode('local'),
    },
    {
      id: 'local-weatherpower',
      label: 'WeatherPower',
      active: stormScopeLocalProvider === 'level3',
      onPress: () => {
        setStormScopeLocalProvider('level3');
        setStormScopeSourceMode('local');
        setPendingStationProduct(null);
        if (!WEATHERPOWER_LEVEL3_PRODUCT_IDS.has(stationProduct)) setStationProduct('N0B');
      },
    },
    {
      id: 'local-iem',
      label: 'IEM',
      active: stormScopeLocalProvider === 'iem',
      onPress: () => {
        setStormScopeLocalProvider('iem');
        if (stationProduct === 'N0C' || stationProduct === 'N0X') {
          setPendingStationProduct(null);
          setStationProduct('N0B');
        }
        setStormScopeSourceMode('local');
      },
    },
    {
      id: 'warnings',
      label: 'Warnings',
      active: alertsEnabled,
      onPress: () => dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'alerts.polygons', enabled: !alertsEnabled }),
    },
    {
      id: 'rings',
      label: 'Rings',
      active: stormScopeRangeRingsEnabled,
      onPress: () => setStormScopeRangeRingsEnabled((current) => !current),
    },
    {
      id: 'sites',
      label: 'Sites',
      active: stormScopeSitesVisible,
      onPress: () => setStormScopeSitesVisible((current) => !current),
    },
    {
      id: 'lightning',
      label: 'Lightning',
      active: lightningEnabled,
      onPress: () => dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'lightning.strikes', enabled: !lightningEnabled }),
    },
  ]), [
    alertsEnabled,
    dispatch,
    lightningEnabled,
    stormScopeLocalProvider,
    stationProduct,
    stormScopeRangeRingsEnabled,
    stormScopeSitesVisible,
    stormScopeSourceMode,
  ]);
  const stormScopeRadarSites = useMemo(() => {
    return nearbyRadarSites.map(({ site, distanceMi }) => {
      const id3 = normalizeRadarSiteId(site.id);
      return {
        id: id3,
        title: `${getStationDisplayId(site)} · ${site.name}`,
        subtitle: id3 === selectedRadarId3 ? 'Current radar' : 'Available nearby radar',
        distanceLabel: `${Math.round(distanceMi)} mi`,
        selected: id3 === selectedRadarId3,
        onUse: () => {
          setManualRadarSiteId3(id3);
          setStormScopeSourceMode('local');
          setStormScopeConsoleOpen(false);
        },
      };
    });
  }, [nearbyRadarSites, selectedRadarId3]);

  useEffect(() => {
    if (!pendingStationProduct) return;
    if (stationProductLoading) return;

    setPendingStationProduct(null);
  }, [pendingStationProduct, stationProductLoading]);

  const armStormScopeToggleGuard = useCallback(() => {
    if (stormScopeToggleBusyRef.current) return false;
    stormScopeToggleBusyRef.current = true;
    setTimeout(() => {
      stormScopeToggleBusyRef.current = false;
    }, 350);
    return true;
  }, []);

  const turnStormScopeOn = useCallback(() => {
    if (!armStormScopeToggleGuard()) return;

    setRadarMode('mosaic');
    setStationPanelCollapsed(false);
    setStormScopeConsoleOpen(false);
    setStormScopeSourceMode('auto');
    setManualRadarSiteId3(null);
    setPendingStationProduct(null);

    if (state.viewId !== 'radar') {
      dispatch({ type: 'SET_VIEW', viewId: 'radar' });
    }

    dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'radar.reflectivity', enabled: true });
    dispatch({ type: 'SET_RADAR_STORM_MODE', stormMode: true });
    dispatch({ type: 'SET_RADAR_PLAYING', playing: true });
  }, [armStormScopeToggleGuard, dispatch, state.viewId]);

  const turnStormScopeOff = useCallback(() => {
    if (!armStormScopeToggleGuard()) return;

    setRadarMode('mosaic');
    setStationPanelCollapsed(true);
    setStormScopeConsoleOpen(false);
    setStormScopeSourceMode('auto');
    setManualRadarSiteId3(null);
    setPendingStationProduct(null);

    dispatch({ type: 'SET_RADAR_STORM_MODE', stormMode: false });
    dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'radar.reflectivity', enabled: true });
    dispatch({ type: 'SET_RADAR_PLAYING', playing: true });
  }, [armStormScopeToggleGuard, dispatch]);

  const handleStormScopePress = useCallback(() => {
    if (stormMode) {
      turnStormScopeOff();
      return;
    }

    turnStormScopeOn();
  }, [stormMode, turnStormScopeOff, turnStormScopeOn]);

  useEffect(() => {
    if (stormScopeActive) return;
    setStormScopeConsoleOpen(false);
  }, [stormScopeActive]);

  useEffect(() => {
    if (tropicalOutlookEnabled || tropicalTracksEnabled) return;
    setSelectedTropicalFeature(null);
  }, [tropicalOutlookEnabled, tropicalTracksEnabled]);

  useEffect(() => {
    if (!radarEnabled || !animatedSatelliteEnabled || satellitePlaybackFrames.length < 2 || !activeFrameIso) return;
    setSatellitePlaying(state.radarTime.playing);
  }, [
    activeFrameIso,
    animatedSatelliteEnabled,
    radarEnabled,
    satellitePlaybackFrames,
    state.radarTime.playing,
  ]);

  const radarTileMaxZ = useMemo(() => {
    return radarCtl.radarTileMaxZ;
  }, [radarCtl.radarTileMaxZ]);

  const activeAnimationKind: AnimationCompositorKind | null =
    radarEnabled
      ? 'radar'
      : goesTrueColorEnabled
        ? 'truecolor'
        : goesEastIrEnabled
          ? 'ir'
          : goesEastWvEnabled
            ? 'wv-east'
            : goesWestWvEnabled
              ? 'wv-west'
              : cloudsEnabled
                ? 'clouds'
                : null;
  const animationCompositorKind = animationRecordMode ? activeAnimationKind : null;
  const bufferedRadarActive =
    preferBufferedWideRadar && !radarCtl.usingLocalImage && frameCount > 1;
  const bufferedSatelliteKind: Exclude<AnimationCompositorKind, 'radar'> | null =
    !animationRecordMode && isFocused
      // GeoColor uses a high-density viewport image. MapLibre's Android tile
      // path can silently fail after a cold launch; this compositor path is
      // reliable and requests enough pixels for the physical display.
      ? trueColorUsingCatalog
          ? 'truecolor'
          : infraredUsingCatalog
            ? 'ir'
          : goesEastWvEnabled
            ? 'wv-east'
            : goesWestWvEnabled
              ? 'wv-west'
              : cloudsEnabled
                ? 'clouds'
                : null
      : null;
  const bufferedPlaybackNeedsSecondary = bufferedSatelliteKind === 'clouds';

  useEffect(() => {
    setRadarBufferedPlaybackReady(false);
    setRadarPlaybackBufferStatus(null);
  }, [bufferedRadarActive]);

  useEffect(() => {
    setSatellitePrimaryReady(false);
    setSatelliteSecondaryReady(false);
    setSatellitePrimaryBufferStatus(null);
    setSatelliteSecondaryBufferStatus(null);
    setSatellitePrimaryReadyFrameIsos([]);
    setInfraredReadyFrameIsos([]);
  }, [bufferedSatelliteKind]);

  const mapRadar = useMemo(() => {
    if (
      !isFocused ||
      animationCompositorKind === 'radar' ||
      (bufferedRadarActive && radarBufferedPlaybackReady)
    ) {
      return {
        enabled: false,
        templates: [null, null, null],
        opacities: [0, 0, 0],
        tileMaxZ: 0,
        localImage: null,
      };
    }

    return {
      ...radarCtl.radar,
      opacities: radarCtl.radar.opacities.map((opacity) =>
        Math.abs(opacity - radarCtl.radarOpacity) < 0.001
          ? atmosphericComposition.radarOpacity
          : opacity,
      ),
      tileMaxZ: radarTileMaxZ,
    };
  }, [
    animationCompositorKind,
    bufferedRadarActive,
    radarBufferedPlaybackReady,
    isFocused,
    radarCtl.radar,
    radarCtl.radarOpacity,
    atmosphericComposition.radarOpacity,
    radarTileMaxZ,
  ]);

  const overlays = useMemo<WmsOverlayConfig[]>(() => {
    const list: WmsOverlayConfig[] = [];
    const satelliteFromFrame = satellitePlaybackFrames[clampIndex(synchronizedSatelliteBlend.from, satellitePlaybackFrames.length)] ?? null;
    const satelliteToFrame = satellitePlaybackFrames[clampIndex(synchronizedSatelliteBlend.to, satellitePlaybackFrames.length)] ?? null;
    const satelliteCurrentFrame = satellitePlaybackFrames[clampIndex(synchronizedSatelliteFrameIndex, satellitePlaybackFrames.length)] ?? null;
    const satelliteWarmFrame =
      satellitePlaybackFrames.length > 1
        ? satellitePlaybackFrames[(clampIndex(synchronizedSatelliteFrameIndex, satellitePlaybackFrames.length) + 1) % satellitePlaybackFrames.length]
        : null;
    const satelliteFade = Math.max(0, Math.min(1, synchronizedSatelliteBlend.t));
    const satelliteQuality = satelliteQualityForZoom(mapZoom);
    const goesWmsQuality = goesWmsQualityForZoom(mapZoom);
    const gibsDailyDate = latestGibsDailyDate();
    const gibsPrecipTime = latestGibsImergTime();

    const shared = {
      enabled: true,
      version: '1.1.1' as const,
      crs: 'EPSG:3857' as const,
      format: 'image/png',
      transparent: true,
      tileSize: satelliteQuality.tileSize,
      maxZoomLevel: satelliteQuality.maxZoomLevel,
      fadeDurationMs: 90,
      resampling: 'linear' as const,
    };

    const goesWmsShared = {
      ...shared,
      tileSize: goesWmsQuality.tileSize,
      maxZoomLevel: goesWmsQuality.maxZoomLevel,
      fadeDurationMs: 0,
      resampling: 'nearest' as const,
    };

    const addAnimatedSatelliteWms = (args: {
      id: string;
      url: string;
      layers: string;
      opacity: number;
      zIndex: number;
      crossfade?: boolean;
      fadeDurationMs?: number;
      warmNextFrame?: boolean;
      lightweight?: boolean;
    }) => {
      const opacity = Math.max(0, Math.min(1, Number(args.opacity)));
      const fromIso = satelliteFromFrame?.iso ?? null;
      const toIso = satelliteToFrame?.iso ?? fromIso;
      const fadeDurationMs = args.fadeDurationMs ?? 0;
      const sourceShared = args.lightweight === true ? goesWmsShared : shared;

      if (args.crossfade !== true) {
        if (
          args.warmNextFrame !== false &&
          satelliteWarmFrame?.iso &&
          satelliteWarmFrame.iso !== (satelliteCurrentFrame?.iso ?? toIso)
        ) {
          list.push({
            id: `${args.id}-warm`,
            url: args.url,
            layers: args.layers,
            time: satelliteWarmFrame.iso,
            opacity: Math.min(opacity, SATELLITE_WARM_OPACITY),
            zIndex: args.zIndex - 0.01,
            ...sourceShared,
            fadeDurationMs: 0,
          });
        }

        list.push({
          id: args.id,
          url: args.url,
          layers: args.layers,
          time: satelliteCurrentFrame?.iso ?? toIso,
          opacity,
          zIndex: args.zIndex,
          ...sourceShared,
          fadeDurationMs,
        });
        return;
      }

      const sameFrame = !fromIso || fromIso === toIso || satelliteFade >= 1;

      if (!sameFrame && fromIso) {
        list.push({
          id: `${args.id}-prev`,
          url: args.url,
          layers: args.layers,
          time: fromIso,
          opacity: opacity * (1 - satelliteFade),
          zIndex: args.zIndex,
          ...sourceShared,
          fadeDurationMs,
        });
      }

      list.push({
        id: args.id,
        url: args.url,
        layers: args.layers,
        time: toIso,
        opacity: opacity * (sameFrame ? 1 : satelliteFade),
        zIndex: args.zIndex + 0.01,
        ...sourceShared,
        fadeDurationMs,
      });
    };

    const addAnimatedArcGisImageServer = (args: {
      id: string;
      url: string;
      opacity: number;
      zIndex: number;
      frames?: SatelliteFrame[];
    }) => {
      const opacity = Math.max(0, Math.min(1, Number(args.opacity)));
      const productFrames = args.frames && args.frames.length > 0 ? args.frames : satellitePlaybackFrames;
      const alignFrame = (driverFrame: SatelliteFrame | null | undefined) => {
        if (!driverFrame) return null;
        const productIndex = nearestFrameIndexByIso(productFrames, driverFrame.iso);
        return productIndex >= 0 ? productFrames[productIndex] : driverFrame;
      };
      const fromFrame = alignFrame(satelliteFromFrame) ?? alignFrame(satelliteCurrentFrame);
      const toFrame = alignFrame(satelliteToFrame) ?? alignFrame(satelliteCurrentFrame);
      const currentFrame = alignFrame(satelliteCurrentFrame) ?? toFrame;
      const warmFrame = alignFrame(satelliteWarmFrame);
      const sameFrame =
        !fromFrame?.iso ||
        !toFrame?.iso ||
        fromFrame.iso === toFrame.iso ||
        satelliteFade >= 1;

      const pushFrame = (
        suffix: string,
        frame: SatelliteFrame | null,
        frameOpacity: number,
        zOffset: number,
      ) => {
        if (!frame?.iso || frameOpacity <= 0) return;
        list.push({
          id: `${args.id}${suffix}`,
          tileUrlTemplates: [
            arcGisImageServerTileTemplate(
              args.url,
              frame.iso,
              satelliteQuality.tileSize,
              frame.rasterId ?? null,
              frame.sourceId ?? null,
            ),
          ],
          opacity: frameOpacity,
          zIndex: args.zIndex + zOffset,
          enabled: true,
          tileSize: satelliteQuality.tileSize,
          maxZoomLevel: satelliteQuality.maxZoomLevel,
          fadeDurationMs: 0,
          resampling: 'linear',
        });
      };

      if (
        warmFrame?.iso &&
        warmFrame.iso !== currentFrame?.iso &&
        warmFrame.iso !== toFrame?.iso
      ) {
        pushFrame('-warm', warmFrame, Math.min(opacity, SATELLITE_WARM_OPACITY), -0.02);
      }

      if (!sameFrame) {
        pushFrame('-prev', fromFrame, opacity * (1 - satelliteFade), 0);
        pushFrame('', toFrame, opacity * satelliteFade, 0.01);
        return;
      }

      pushFrame('', currentFrame, opacity, 0.01);
    };

    if (isFocused && globalTrueColorEnabled) {
      list.push({
        id: 'gibs-global-truecolor',
        tileUrlTemplates: [
          gibsWmtsTileTemplate({
            layer: 'VIIRS_SNPP_CorrectedReflectance_TrueColor',
            time: gibsDailyDate,
            matrixSet: 'GoogleMapsCompatible_Level9',
            extension: 'jpeg',
          }),
        ],
        opacity: Math.max(0, Math.min(1, Number(globalTrueColorOpacity))),
        zIndex: 58,
        enabled: true,
        tileSize: 256,
        maxZoomLevel: 9,
        fadeDurationMs: 120,
        resampling: 'linear',
      });
    }

    if (isFocused && globalPrecipEnabled) {
      list.push({
        id: 'gibs-global-precip',
        tileUrlTemplates: [
          gibsWmtsTileTemplate({
            layer: 'IMERG_Precipitation_Rate_30min',
            time: gibsPrecipTime,
            matrixSet: 'GoogleMapsCompatible_Level6',
            extension: 'png',
          }),
        ],
        opacity: Math.max(0, Math.min(1, Number(globalPrecipOpacity))),
        zIndex: 102,
        enabled: true,
        tileSize: 256,
        maxZoomLevel: 6,
        fadeDurationMs: 120,
        resampling: 'linear',
      });
    }

    if (goesTrueColorEnabled && trueColorFrameStatus === 'ready' && trueColorFrames.length > 0) {
      addAnimatedArcGisImageServer({
        id: 'goes-truecolor',
        url: NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL,
        opacity: Math.max(0, Math.min(1, Number(goesTrueColorOpacity))),
        zIndex: 62,
        frames: trueColorFrames,
      });
    }

    if (cloudsEnabled) {
      addAnimatedSatelliteWms({
        id: 'goes-east-visible',
        url: goesWmsEndpoint('east'),
        layers: 'conus_ch02',
        opacity: Math.max(0, Math.min(1, Number(cloudsOpacity))),
        zIndex: 60,
        fadeDurationMs: 0,
        warmNextFrame: false,
        lightweight: true,
      });
      addAnimatedSatelliteWms({
        id: 'goes-west-visible',
        url: goesWmsEndpoint('west'),
        layers: 'conus_ch02',
        opacity: Math.max(0, Math.min(1, Number(cloudsOpacity))),
        zIndex: 61,
        fadeDurationMs: 0,
        warmNextFrame: false,
        lightweight: true,
      });
    }

    if (frontsDay1Enabled) {
      list.push({
        id: 'wpc-fronts-day1',
        tileUrlTemplates: [`${WPC_FRONTS_EXPORT_URL}&layers=show:1,2`],
        opacity: Math.max(0, Math.min(1, Number(frontsDay1Opacity))),
        zIndex: 109,
        enabled: true,
        tileSize: 512,
        maxZoomLevel: 9,
        fadeDurationMs: 120,
        resampling: 'linear',
      });
    }

    if (frontsDay2Enabled) {
      list.push({
        id: 'wpc-fronts-day2',
        tileUrlTemplates: [`${WPC_FRONTS_EXPORT_URL}&layers=show:13,14`],
        opacity: Math.max(0, Math.min(1, Number(frontsDay2Opacity))),
        zIndex: 108,
        enabled: true,
        tileSize: 512,
        maxZoomLevel: 9,
        fadeDurationMs: 120,
        resampling: 'linear',
      });
    }

    if (frontsDay3Enabled) {
      list.push({
        id: 'wpc-fronts-day3',
        tileUrlTemplates: [`${WPC_FRONTS_EXPORT_URL}&layers=show:25,26`],
        opacity: Math.max(0, Math.min(1, Number(frontsDay3Opacity))),
        zIndex: 107,
        enabled: true,
        tileSize: 512,
        maxZoomLevel: 9,
        fadeDurationMs: 120,
        resampling: 'linear',
      });
    }

    if (heatRiskEnabled) {
      list.push({
        id: 'nws-heatrisk',
        tileUrlTemplates: [
          arcGisImageServerTileTemplate(NWS_HEATRISK_IMAGE_SERVER_URL, null, 512, null, null, {
            renderingRule: NWS_HEATRISK_RENDERING_RULE,
          }),
        ],
        opacity: Math.max(0, Math.min(1, Number(heatRiskOpacity))),
        zIndex: 104,
        enabled: true,
        tileSize: 512,
        maxZoomLevel: 9,
        fadeDurationMs: 120,
        resampling: 'nearest',
      });
    }

    if (wildfireFireWxEnabled) {
      list.push({
        id: 'wildfire-firewx',
        tileUrlTemplates: [`${SPC_FIREWX_EXPORT_URL}&layers=show:1,2`],
        opacity: Math.max(0, Math.min(1, Number(wildfireFireWxOpacity))),
        zIndex: 87,
        enabled: true,
        tileSize: 512,
        maxZoomLevel: 9,
        fadeDurationMs: 140,
        resampling: 'linear',
      });
    }

    if (goesEastIrEnabled && infraredUsingCatalog) {
      addAnimatedArcGisImageServer({
        id: 'goes-abi13-ir',
        url: NESDIS_ABI13_ARCHIVE_EXPORT_URL,
        opacity: Math.max(0, Math.min(1, Number(goesEastIrOpacity))),
        zIndex: 63,
        frames: infraredFrames,
      });
    } else if (goesEastIrEnabled) {
      addAnimatedSatelliteWms({
        id: 'goes-east-ir',
        url: goesWmsEndpoint('east'),
        layers: 'conus_ch13',
        opacity: Math.max(0, Math.min(1, Number(goesEastIrOpacity))),
        zIndex: 63,
        fadeDurationMs: 0,
        warmNextFrame: false,
        lightweight: true,
      });
    }

    if (goesEastWvEnabled) {
      addAnimatedSatelliteWms({
        id: 'goes-east-wv',
        url: goesWmsEndpoint('east'),
        layers: 'conus_ch08',
        opacity: Math.max(0, Math.min(1, Number(goesEastWvOpacity))),
        zIndex: 64,
        fadeDurationMs: 0,
        warmNextFrame: false,
        lightweight: true,
      });
    }

    if (goesWestWvEnabled) {
      addAnimatedSatelliteWms({
        id: 'goes-west-wv',
        url: goesWmsEndpoint('west'),
        layers: 'conus_ch08',
        opacity: Math.max(0, Math.min(1, Number(goesWestWvOpacity))),
        zIndex: 64,
        fadeDurationMs: 0,
        warmNextFrame: false,
        lightweight: true,
      });
    }

    return list;
  }, [
    cloudsEnabled,
    cloudsOpacity,
    frontsDay1Enabled,
    frontsDay1Opacity,
    frontsDay2Enabled,
    frontsDay2Opacity,
    frontsDay3Enabled,
    frontsDay3Opacity,
    heatRiskEnabled,
    heatRiskOpacity,
    tropicalOutlookEnabled,
    tropicalOutlookOpacity,
    wildfireFireWxEnabled,
    wildfireFireWxOpacity,
    goesTrueColorEnabled,
    goesTrueColorOpacity,
    goesEastIrEnabled,
    goesEastIrOpacity,
    infraredUsingCatalog,
    infraredFrames,
    goesEastWvEnabled,
    goesEastWvOpacity,
    goesWestWvEnabled,
    goesWestWvOpacity,
    globalPrecipEnabled,
    globalPrecipOpacity,
    globalTrueColorEnabled,
    globalTrueColorOpacity,
    isFocused,
    mapZoom,
    satellitePlaybackFrames,
    synchronizedSatelliteBlend.from,
    synchronizedSatelliteBlend.t,
    synchronizedSatelliteBlend.to,
    synchronizedSatelliteFrameIndex,
    trueColorFrames,
    trueColorFrameStatus,
  ]);

  const renderedOverlays = useMemo(() => {
    // A downloaded local frame is not proof that MapLibre has painted it yet.
    // Keep the live raster source visible beneath normal buffered playback.
    const hiddenAnimationKind =
      animationCompositorKind && animationCompositorKind !== 'radar'
        ? animationCompositorKind
        : null;
    // Once the disk-backed compositor has painted its first frame, remove the
    // corresponding tile/image overlays. Leaving both visible blends two
    // independently timed loops and makes the live animation look worse than
    // the export, which composites a single complete frame.
    if (!hiddenAnimationKind && bufferedSatelliteKind && bufferedSatelliteReady) {
      const satellitePrefixes = [
        'goes-truecolor',
        'goes-abi13-ir',
        'goes-east-ir',
        'goes-west-ir',
        'goes-east-wv',
        'goes-west-wv',
        'goes-east-visible',
        'goes-west-visible',
      ];
      return overlays.filter((overlay) => !satellitePrefixes.some((prefix) => overlay.id.startsWith(prefix)));
    }
    if (!hiddenAnimationKind) return overlays;

    if (hiddenAnimationKind === 'truecolor') {
      return overlays.filter((overlay) => !overlay.id.startsWith('goes-truecolor'));
    }
    if (hiddenAnimationKind === 'ir') {
      return overlays.filter(
        (overlay) =>
          !overlay.id.startsWith('goes-abi13-ir') &&
          !overlay.id.startsWith('goes-east-ir'),
      );
    }
    if (hiddenAnimationKind === 'wv-east') {
      return overlays.filter((overlay) => !overlay.id.startsWith('goes-east-wv'));
    }
    if (hiddenAnimationKind === 'wv-west') {
      return overlays.filter((overlay) => !overlay.id.startsWith('goes-west-wv'));
    }
    if (hiddenAnimationKind === 'clouds') {
      return overlays.filter(
        (overlay) =>
          !overlay.id.startsWith('goes-east-visible') &&
          !overlay.id.startsWith('goes-west-visible'),
      );
    }

    const satellitePrefixes = [
      'goes-truecolor',
      'goes-abi13-ir',
      'goes-east-ir',
      'goes-west-ir',
      'goes-east-wv',
      'goes-west-wv',
      'goes-east-visible',
      'goes-west-visible',
    ];
    return overlays.filter((overlay) => !satellitePrefixes.some((prefix) => overlay.id.startsWith(prefix)));
  }, [animationCompositorKind, bufferedSatelliteKind, bufferedSatelliteReady, overlays]);

  const [stableInitialRegion] = useState<Region>(() => {
    if (activePlace && Number.isFinite(activePlace.lat) && Number.isFinite(activePlace.lon)) {
      return {
        latitude: activePlace.lat,
        longitude: activePlace.lon,
        latitudeDelta: 2.5,
        longitudeDelta: 2.5,
      };
    }

    return {
      latitude: 39.5,
      longitude: -98.35,
      latitudeDelta: 4,
      longitudeDelta: 4,
    };
  });

  const effectiveRegion = region ?? stableInitialRegion;

  useEffect(() => {
    if (String(params?.source ?? '').toLowerCase() !== 'extremes') return;

    const latitude = Number(params?.lat);
    const longitude = Number(params?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const targetKey = String(params?.nav ?? `${latitude.toFixed(6)},${longitude.toFixed(6)}`);
    if (handledExtremeTargetRef.current === targetKey) return;
    handledExtremeTargetRef.current = targetKey;

    // Extremes supplies a one-time inspection target. It must not change the
    // active place, request device location, or override the user's zoom.
    const currentRegion = region ?? stableInitialRegion;
    const targetRegion = {
      ...currentRegion,
      latitude,
      longitude,
    };
    setRegion(targetRegion);
    setCameraDebugLabel(`extreme-target:${latitude.toFixed(2)},${longitude.toFixed(2)}`);

    if (mapCameraRef.current?.setCamera) {
      mapCameraRef.current.setCamera({
        centerCoordinate: [longitude, latitude],
        animationDuration: 260,
      });
      // The target is a one-time handoff, not a follow mode. Remove its
      // command parameters once the native camera has accepted it so a later
      // map remount cannot claim the viewport again. Keep buoyId/view for
      // their independent selection and layer behavior.
      router.setParams({ source: '', lat: '', lon: '', nav: '' });
      return;
    }

    // If the native map is still mounting, seed this one center for its first
    // render. No follow behavior is retained after the handoff.
    locateSeedRegionRef.current = targetRegion;
    // Force the still-mounting renderer to consume the seed before clearing
    // it. Without a remount, the next animation frame can clear this ref while
    // MapRenderer is still initializing from the user's prior location.
    setMapResetKey((value) => value + 1);
    requestAnimationFrame(() => {
      locateSeedRegionRef.current = null;
    });
    router.setParams({ source: '', lat: '', lon: '', nav: '' });
  }, [params?.lat, params?.lon, params?.nav, params?.source, region, router, stableInitialRegion]);

  const {
    globalMarineAreasFc,
    marineBuoys,
    marineBuoysFc,
    marineZonesFc,
    resolveMarineFeatureAtPoint,
    resolveMarineZoneAtPoint,
    selectedGlobalMarineArea,
    selectedGlobalMarineAreaFc,
    selectedGlobalMarineConditions,
    selectedGlobalMarineError,
    selectedGlobalMarineLoading,
    selectedGlobalMarineOfficialError,
    selectedGlobalMarineOfficialForecast,
    selectedGlobalMarineOfficialLoading,
    selectedMarineBuoy,
    selectedMarineFeature,
    selectedMarineZone,
    selectedMarineZoneFc,
    selectedWaterStation,
    setSelectedMarineFeature,
    setSelectedWaterStationId,
    waterStationsError,
    waterStationsGeojson,
    waterStationsLoading,
    layerBudget: marineLayerBudget,
  } = useMarineMapLayer({
    effectiveRegion,
    isFocused,
    marineConditionsEnabled,
    waterStationsEnabled,
    mapZoom,
    tempUnit,
  });

  const windVectorLayer = useWindVectorLayer({
    enabled: windFieldPreloadEnabled,
    isFocused,
    mapZoom,
    region: effectiveRegion,
    units: tempUnit === 'C' ? 'metric' : 'imperial',
  });

  mapPressHandlerRef.current = async (e: any) => {
    const pressCoords = getMapPressLonLat(e);
    const wildfireInteractionEnabled =
      !!state.layers?.['wildfire.perimeters']?.enabled || !!state.layers?.['wildfire.hotspots']?.enabled;

    if (pressCoords && state.viewId === 'mariner' && marineForecastPreviewEnabled) {
      // Marine point inspection is deliberately camera-neutral. A point
      // forecast never becomes a map field or changes the user's viewport.
      setMarineForecastPoint(resolveMarinePointForecast(pressCoords, MARINE_OUTLOOK_PREVIEW_FIXTURE));
      setMarineForecastInspectorCollapsed(false);
      setSelectedWaterStationId(null);
      setSelectedWildfire(null);
      setSelectedRestrictionPoint(null);
      return;
    }

    if (pressCoords) {
      const marineFeature = resolveMarineFeatureAtPoint(pressCoords.lat, pressCoords.lon);
      if (marineFeature) {
        setSelectedMarineFeature(marineFeature);
        setSelectedWaterStationId(null);
        setSelectedWildfire(null);
        setSelectedRestrictionPoint(null);
        if (state.viewId !== 'aviation') setSelectedAviationFeature(null);
        return;
      }
    }

    if (!wildfireInteractionEnabled) {
      setSelectedWildfire(null);
      setSelectedRestrictionPoint(null);
      if (state.viewId !== 'aviation') setSelectedAviationFeature(null);
      return;
    }

    if (!pressCoords) return;
    const { lat, lon } = pressCoords;

    setSelectedRestrictionPoint({ lat, lon });

    try {
      setWildfireDetailLoading(true);
      const localDetail = findNearestLoadedWildfireDetail(lat, lon, wildfireLookupRef.current);
      if (localDetail) {
        setSelectedWildfire({
          ...localDetail,
          latitude: localDetail.latitude ?? lat,
          longitude: localDetail.longitude ?? lon,
        });
        return;
      }

      const detail = await queryWildfireIncidentAtPoint(lat, lon);
      setSelectedWildfire(
        detail
          ? {
              ...detail,
              latitude: detail.latitude ?? lat,
              longitude: detail.longitude ?? lon,
            }
          : null
      );
    } catch {
      setSelectedWildfire(null);
    } finally {
      setWildfireDetailLoading(false);
    }
  };

  useEffect(() => {
    const targetBuoyId = params?.buoyId ? String(params.buoyId).toUpperCase() : '';
    if (!targetBuoyId || !marineBuoys.length) return;

    const match = marineBuoys.find((buoy) => buoy.id.toUpperCase() === targetBuoyId);
    if (!match) return;

    setSelectedMarineFeature({ kind: 'buoy', id: match.id });

  }, [marineBuoys, params?.buoyId, setSelectedMarineFeature]);

  const skyOverlayAnchor = useMemo(() => {
    if (activePlace && Number.isFinite(activePlace.lat) && Number.isFinite(activePlace.lon)) {
      return { lat: Number(activePlace.lat), lon: Number(activePlace.lon) };
    }
    return { lat: effectiveRegion.latitude, lon: effectiveRegion.longitude };
  }, [activePlace, effectiveRegion.latitude, effectiveRegion.longitude]);
  const skyScoreFc = useMemo(
    () => ({ type: 'FeatureCollection' as const, features: [] }),
    [skyOverlayAnchor.lat, skyOverlayAnchor.lon],
  );
  const auroraFc = useMemo(() => ({ type: 'FeatureCollection' as const, features: [] }), []);
  const astroEstimatedScore: number | null = null;
  const astroAuroraVisibility = null;
  const astronomyModeActive = state.viewId === 'astronomer';
  const activeFavoriteId = loc.active.kind === 'favorite' ? loc.active.id : null;
  const favoriteTemperatureGeoJson = useMemo(
    () =>
      buildFavoriteTemperatureGeoJson({
        favorites: mapFavoriteLocations,
        temperatures: favoriteTemperatures,
        activePlace,
        activeFavoriteId,
        unit: tempUnit,
      }),
    [activeFavoriteId, activePlace, favoriteTemperatures, mapFavoriteLocations, tempUnit],
  );
  const currentGpsGeoJson = useMemo(() => {
    const coords = loc.state.currentCoords;
    if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lon)) {
      return { type: 'FeatureCollection' as const, features: [] };
    }

    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: {
            id: 'current-gps-location',
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [coords.lon, coords.lat],
          },
        },
      ],
    };
  }, [loc.state.currentCoords]);
  const handleFavoriteTemperaturePress = useCallback(
    (e: any) => {
      const id = String(e?.features?.[0]?.properties?.id ?? e?.feature?.properties?.id ?? '');
      const favorite = mapFavoriteLocations.find((item) => item.id === id);
      if (!favorite) return;

      loc.addOrActivateFavorite(favorite.name, favorite.lat, favorite.lon);
      setPlaceActive({
        id: favorite.id,
        name: favorite.name,
        lat: favorite.lat,
        lon: favorite.lon,
        source: 'favorite',
      });
      router.push('/(tabs)' as any);
    },
    [loc, mapFavoriteLocations, router, setPlaceActive],
  );

  const warningsOverlayEnabled = alertsEnabled;
  const {
    alertsData,
    closeWeatherAlert,
    handleWeatherAlertPress,
    selectedWeatherAlert,
    selectedWeatherAlertError,
    selectedWeatherAlertForecastTarget,
    selectedWeatherAlertLoading,
    selectedWeatherAlertOfficialText,
  } = useAlertMapLayer({
    enabled: warningsOverlayEnabled,
    region: effectiveRegion,
    mapZoom,
    resolveMarineZoneAtPoint,
    clearMarineSelection: () => setSelectedMarineFeature(null),
  });
  const openSelectedAlertForecast = useCallback(() => {
    const target = selectedWeatherAlertForecastTarget;
    if (!target) return;

    if (target.kind === 'marine') {
      router.push({
        pathname: '/nautical/zone/[zoneId]',
        params: {
          zoneId: target.zoneId,
          name: target.name ?? target.zoneId,
          wfo: target.wfo ?? '',
        },
      } as any);
      return;
    }

    const url = `https://forecast.weather.gov/MapClick.php?lat=${encodeURIComponent(
      target.lat.toFixed(4),
    )}&lon=${encodeURIComponent(target.lon.toFixed(4))}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Forecast unavailable', 'Unable to open the official NWS point forecast.');
    });
  }, [router, selectedWeatherAlertForecastTarget]);
  const wildfireVectorEnabled =
    state.viewId === 'wildfire' || wildfireSmokeEnabled || wildfireEnabled || wildfireHotspotsEnabled;
  const fireRestrictionsData = useFireRestrictionsMapData(fireRestrictionsEnabled, effectiveRegion);
  const wildfireData = useWildfireMapData(wildfireVectorEnabled, effectiveRegion);
  const tropicalData = useTropicalCycloneLayer(isFocused && tropicalTracksEnabled, effectiveRegion);
  const tropicalOutlookData = useTropicalOutlookLayer(isFocused && tropicalOutlookEnabled);
  const lightningData = useLightningMapData(lightningEnabled, { windowMinutes: 15, focused: isFocused });
  const visibleWildfirePerimeters = useMemo(
    () => filterVisibleWildfirePerimeters(wildfireData.perimeters),
    [wildfireData.perimeters]
  );
  const visibleWildfireIncidents = useMemo(
    () => filterVisibleWildfireIncidents(wildfireData.incidents, visibleWildfirePerimeters, mapZoom),
    [mapZoom, visibleWildfirePerimeters, wildfireData.incidents]
  );
  const wildfireSymbolData = useMemo(
    () => buildWildfireSymbolFeatureCollection(visibleWildfirePerimeters, visibleWildfireIncidents, mapZoom),
    [mapZoom, visibleWildfirePerimeters, visibleWildfireIncidents]
  );
  useEffect(() => {
    wildfireLookupRef.current = {
      incidents: wildfireData.incidents,
      perimeters: visibleWildfirePerimeters,
      symbols: wildfireSymbolData,
    };
  }, [wildfireData.incidents, visibleWildfirePerimeters, wildfireSymbolData]);
  const selectedWildfireSmokeBands = useMemo(
    () => getNearbySmokeBands(selectedWildfire, wildfireData.smoke),
    [selectedWildfire, wildfireData.smoke]
  );
  const handleWildfireFeaturePress = useCallback((e: any) => {
    const feature = e?.features?.[0] ?? e?.feature ?? null;
    const pressCoords = getMapPressLonLat(e);
    const pressLon = pressCoords?.lon ?? null;
    const pressLat = pressCoords?.lat ?? null;
    const detail = wildfireFeatureToIncidentDetails(feature, pressLat, pressLon);

    if (pressLat != null && pressLon != null) {
      setSelectedRestrictionPoint({ lat: pressLat, lon: pressLon });
    } else if (detail?.latitude != null && detail?.longitude != null) {
      setSelectedRestrictionPoint({ lat: detail.latitude, lon: detail.longitude });
    }

    if (detail) {
      setWildfireDetailLoading(false);
      setSelectedWildfire(detail);
    }
  }, []);
  const handleTropicalFeaturePress = useCallback((e: any) => {
    const feature = e?.features?.[0] ?? e?.feature ?? null;
    if (feature?.properties) {
      setSelectedTropicalFeature(feature);
    }
  }, []);
  const wildfireFireContext = useFireContext({
    lat: selectedWildfire?.latitude ?? selectedRestrictionPoint?.lat ?? 0,
    lon: selectedWildfire?.longitude ?? selectedRestrictionPoint?.lon ?? 0,
    enabled:
      wildfireEnabled &&
      ((selectedWildfire != null &&
        Number.isFinite(selectedWildfire?.latitude) &&
        Number.isFinite(selectedWildfire?.longitude)) ||
        (selectedRestrictionPoint != null &&
          Number.isFinite(selectedRestrictionPoint?.lat) &&
          Number.isFinite(selectedRestrictionPoint?.lon))),
  });
  const wildfireRestrictionSummary =
    wildfireFireContext.data?.restrictions?.summary ??
    (wildfireFireContext.loading ? 'Checking nearby fire restrictions.' : null);
  const wildfireRestrictionInEffect = wildfireFireContext.data?.restrictions?.inEffect === true;
  const wildfireRestrictionSupported = wildfireFireContext.data?.restrictions?.supported === true;
  const wildfireForestLabel = wildfireFireContext.data?.forest?.name ?? null;
  const wildfireFireWeatherSummary = wildfireFireContext.data?.fireWeather?.summary ?? null;
  const wildfireRestrictionCards = wildfireFireContext.data?.restrictions?.cards ?? [];
  const wildfireRestrictionOrder = wildfireRestrictionCards[0]?.forestOrder ?? null;
  const wildfireRestrictionStartDate = wildfireRestrictionCards[0]?.startDate ?? null;
  const wildfireRestrictionSourceUrl = wildfireRestrictionCards[0]?.url ?? wildfireFireContext.data?.restrictions?.source ?? null;

  const seedStationAnchorFromMap = useCallback(() => {
    const anchorRegion = region ?? effectiveRegion;
    const lat = Number(anchorRegion.latitude);
    const lon = Number(anchorRegion.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    setStationAnchor({ lat, lon });
    setManualRadarSiteId3(null);
  }, [effectiveRegion, region]);

  const recenterToGps = () => {
    locateRequestIdRef.current += 1;
    const cachedCoords = loc.state.currentCoords;
    if (cachedCoords && Number.isFinite(cachedCoords.lat) && Number.isFinite(cachedCoords.lon)) {
      if (manualStationRadarMode) {
        setStationAnchor({ lat: cachedCoords.lat, lon: cachedCoords.lon });
        setManualRadarSiteId3(null);
      }
      const longitudeDelta =
        region?.longitudeDelta && Number.isFinite(region.longitudeDelta) ? region.longitudeDelta : stableInitialRegion.longitudeDelta;
      const latitudeDelta =
        region?.latitudeDelta && Number.isFinite(region.latitudeDelta) ? region.latitudeDelta : stableInitialRegion.latitudeDelta;

      const nextRegion = {
        latitude: cachedCoords.lat,
        longitude: cachedCoords.lon,
        latitudeDelta,
        longitudeDelta,
      };
      setCameraDebugLabel(`locate-reset:${cachedCoords.lat.toFixed(2)},${cachedCoords.lon.toFixed(2)}`);
      setRegion(nextRegion);
      const currentZoom = Number.isFinite(mapZoom)
        ? mapZoom
        : approxZoomFromLongitudeDelta(longitudeDelta);
      if (mapCameraRef.current?.setCamera) {
        mapCameraRef.current.setCamera({
          centerCoordinate: [cachedCoords.lon, cachedCoords.lat],
          zoomLevel: currentZoom,
          animationDuration: 260,
        });
      } else {
        locateSeedRegionRef.current = nextRegion;
        setMapResetKey((value) => value + 1);
        requestAnimationFrame(() => {
          locateSeedRegionRef.current = null;
        });
      }
      return;
    }
    setCameraDebugLabel('locate-unavailable');
  };

  const handleMapZoomButton = useCallback((delta: number) => {
    const targetRegion = region ?? stableInitialRegion;
    const requestedZoom = Number.isFinite(mapZoomRef.current)
      ? mapZoomRef.current
      : approxZoomFromLongitudeDelta(targetRegion.longitudeDelta);
    const currentZoom = typeof requestedZoom === 'number' ? requestedZoom : approxZoomFromLongitudeDelta(targetRegion.longitudeDelta);
    const nextZoom = clampNumber(currentZoom + delta, 2, 15.5);
    updateMapZoom(nextZoom);
    setRadarBehaviorZoom(nextZoom);
    setCameraDebugLabel(`zoom-camera:${nextZoom.toFixed(2)}`);
    // zoomTo defaults to a two-second fly-to animation. Several taps can
    // leave delayed native camera commands that later override a pinch.
    // An immediate camera stop changes only zoom and cannot queue a restore.
    mapCameraRef.current?.setCamera?.({
      zoomLevel: nextZoom,
      animationDuration: 0,
      animationMode: 'easeTo',
    });
  }, [region, stableInitialRegion, updateMapZoom]);

  const currentViewTitle = activeLayerSummary.hasActiveLayers
    ? activeLayerSummary.title
    : (MAP_VIEWS.find((view) => view.id === state.viewId)?.title ?? 'Maps');

  const showRadarLegend = isFocused && radarEnabled && isRadarPrimaryView(String(state.viewId));
  const showRadarInspector = showRadarLegend && mapInteractionMode === 'inspect';
  const showMapModeRail = isFocused && !animationRecordMode && radarViewActive;

  const simpleStatus = getSimpleStatus({
    viewId: String(state.viewId),
    fireRestrictionsEnabled,
    radarEnabled,
    frontsDay1Enabled,
    frontsDay2Enabled,
    frontsDay3Enabled,
    heatRiskEnabled,
    cloudsEnabled,
    wildfireHotspotsEnabled,
    wildfireSmokeEnabled,
    wildfireEnabled,
    wildfireFireWxEnabled,
    goesTrueColorEnabled,
    goesEastIrEnabled,
    goesEastWvEnabled,
    goesWestWvEnabled,
    globalTrueColorEnabled,
    globalPrecipEnabled,
    playing: state.radarTime.playing,
    frameCount,
  });

  const satelliteFrameCount = satellitePlaybackFrames.length;
  const satelliteTimelineActive = !radarEnabled && animatedSatelliteEnabled && satelliteFrameCount > 1;
  const timelineLoopHours = radarEnabled ? effectiveRadarLoopHours : satelliteLoopHours;
  const timelineHourOptions = rainfallTimeline ? [] : radarEnabled && nationalHistorySelected
    ? WEATHERPOWER_LOOP_HOUR_OPTIONS
    : radarEnabled ? RADAR_LOOP_HOUR_OPTIONS : SATELLITE_LOOP_HOUR_OPTIONS;
  const setAtmosphericFrameByIso = useCallback((iso: string | null) => {
    if (!iso) return;

    if (radarEnabled && frameCount > 0) {
      const radarIndex = nearestFrameIndexByIso(uiFrames, iso);
      if (radarIndex >= 0) {
        dispatch({ type: 'SET_RADAR_FRAME', frameIndex: clampIndex(radarIndex, frameCount) });
      }
    }

    if (animatedSatelliteEnabled && satelliteFrameCount > 0) {
      const satelliteIndex = nearestFrameIndexByIso(satellitePlaybackFrames, iso);
      if (satelliteIndex >= 0) {
        setSatelliteFrameIndex((current) =>
          current === satelliteIndex ? current : clampIndex(satelliteIndex, satelliteFrameCount),
        );
      }
    }
  }, [
    animatedSatelliteEnabled,
    dispatch,
    frameCount,
    radarEnabled,
    satelliteFrameCount,
    satellitePlaybackFrames,
    uiFrames,
  ]);
  const timelineFrames = atmosphericTimelineActive ? atmosphericTimelineFrames : radarEnabled ? uiFrames : satellitePlaybackFrames;
  const timelineFrameIndex = atmosphericTimelineActive
    ? atmosphericTimelineFrameIndex
    : radarEnabled
      ? state.radarTime.frameIndex
      : satelliteFrameIndex;
  const timelinePlaying = radarEnabled ? state.radarTime.playing : satellitePlaying;
  const showTimeline = isFocused && !animationRecordMode && (radarEnabled || satelliteTimelineActive);
  const satelliteLoadStatus = useMemo(() => {
    if (!satelliteTimelineActive) return null;

    const product = goesTrueColorEnabled
      ? 'GeoColor'
      : goesEastIrEnabled
        ? 'Infrared'
        : goesEastWvEnabled || goesWestWvEnabled
          ? 'Water vapor'
          : 'Visible satellite';
    const source = goesTrueColorEnabled || goesEastIrEnabled ? 'NESDIS catalog' : 'satellite timeline';
    const status = goesTrueColorEnabled ? trueColorFrameStatus : goesEastIrEnabled ? infraredFrameStatus : 'ready';
    const availableFrameCount = goesTrueColorEnabled ? trueColorFrames.length : goesEastIrEnabled ? infraredFrames.length : satelliteFrameCount;
    const expectedFrames = goesTrueColorEnabled
      ? Math.max(2, Math.floor(satelliteLoopMinutes / 30))
      : goesEastIrEnabled
        ? Math.max(2, Math.floor(satelliteLoopMinutes / 10))
        : Math.max(2, Math.floor(satelliteLoopMinutes / satelliteFrameStepMinutes));
    const coverage = Math.max(0, Math.min(1, availableFrameCount / expectedFrames));
    const bufferedProduct = bufferedSatelliteKind != null;
    const bufferedReady =
      (satellitePrimaryBufferStatus?.ready ?? 0) +
      (bufferedPlaybackNeedsSecondary ? satelliteSecondaryBufferStatus?.ready ?? 0 : 0);
    const bufferedTotal =
      (satellitePrimaryBufferStatus?.total ?? 0) +
      (bufferedPlaybackNeedsSecondary ? satelliteSecondaryBufferStatus?.total ?? 0 : 0);
    const bufferedFailed =
      (satellitePrimaryBufferStatus?.failed ?? 0) +
      (bufferedPlaybackNeedsSecondary ? satelliteSecondaryBufferStatus?.failed ?? 0 : 0);
    const bufferCoverage = bufferedTotal > 0 ? bufferedReady / bufferedTotal : 0;
    const percent =
      status === 'loading'
        ? 0.18
        : status === 'stale' || status === 'unavailable'
          ? 0
        : bufferedProduct && satellitePrimaryBufferStatus
          ? Math.max(0.2, Math.min(1, bufferCoverage))
          : coverage;
    const sparse = status === 'ready' && coverage < 0.7;
    const buffering =
      bufferedProduct &&
      (satellitePrimaryBufferStatus?.buffering === true ||
        (bufferedPlaybackNeedsSecondary && satelliteSecondaryBufferStatus?.buffering === true));

    return {
      loading: status === 'loading' || buffering === true,
      percent,
      title:
        status === 'loading'
          ? `Loading ${product} source imagery`
          : buffering
            ? `Buffering ${product} animation`
          : status === 'stale'
            ? `${product} live loop is delayed`
            : status === 'unavailable'
            ? `${product} live loop is unavailable`
            : sparse
              ? `${product} source coverage is limited`
              : `${product} source ready`,
      detail:
        status === 'loading'
          ? `Building a ${satelliteLoopHours}h loop from ${source}. High-quality frames can take a moment.`
          : buffering
            ? `${bufferedReady} of ${bufferedTotal} viewport frames are ready. Playback holds the current image until the next frame is available.`
          : bufferedFailed > 0
            ? `${bufferedReady} frames are ready; ${bufferedFailed} frames could not be rendered after retries and will be skipped.`
          : status === 'stale'
            ? `Showing the last verified image${trueColorSourceAgeMinutes != null ? ` (${Math.round(trueColorSourceAgeMinutes / 60)}h old)` : ''}; no synthetic loop is shown.`
            : status === 'unavailable'
              ? product === 'GeoColor'
                ? 'No verified live GeoColor frame is available from NESDIS. No still-image or infrared substitute is shown.'
                : `No verified ${product} image is available from ${source} right now.`
            : sparse
              ? `${satelliteFrameCount} frames are available for this ${satelliteLoopHours}h window right now.`
              : `${satelliteFrameCount} frames loaded for this ${satelliteLoopHours}h window.`,
    };
  }, [
    goesEastIrEnabled,
    goesEastWvEnabled,
    goesTrueColorEnabled,
    goesWestWvEnabled,
    infraredFrameStatus,
    infraredFrames.length,
    bufferedSatelliteKind,
    bufferedPlaybackNeedsSecondary,
    satellitePrimaryBufferStatus,
    satelliteSecondaryBufferStatus,
    satelliteFrameCount,
    satelliteFrameStepMinutes,
    satelliteLoopHours,
    satelliteLoopMinutes,
    satelliteTimelineActive,
    trueColorFrames.length,
    trueColorFrameStatus,
    trueColorSourceAgeMinutes,
  ]);
  const dockBottom = 12 + insets.bottom;
  const showActiveTimeline = showTimeline && mapInteractionMode === 'animate';
  const timelineDockExpanded = showActiveTimeline && timelineExpanded && mapChromeDensity !== 'ultraCompact';
  const showAnyTimeline = showActiveTimeline || marineForecastTimelineActive;
  const DOCK_ESTIMATED_HEIGHT = marineForecastTimelineActive
    ? (marineForecastTimelineExpanded ? 332 : 102)
    : showActiveTimeline
      ? (timelineDockExpanded ? (satelliteLoadStatus ? 174 : 132) : 58)
      : 0;
  const legendBottom = showAnyTimeline ? dockBottom + DOCK_ESTIMATED_HEIGHT + 10 : dockBottom + 6;
  const showPhoneZoomButtons = !mapChromeIsConstrained && mapChromeBudget > 260;

  const accentBg = getViewAccent(String(state.viewId));
  const activeOverlayCount = activeLayerSummary.count ?? 0;
  // GOES images are projected separately from MapLibre's Web Mercator map.
  // A vector border painted above them therefore looks crisp but can be
  // geographically displaced. Keep the live map honest until its satellite
  // compositor owns the same reprojection used by the export renderer.
  const boundaryReliefTone = null;

  const overlaySummaryText = activeLayerSummary.hasActiveLayers
    ? activeLayerSummary.subtitle ?? simpleStatus
    : simpleStatus;

  const radarProductLabel = stormMode ? radarProductMeta.summaryLabel : null;
  const radarUpdatedLabel = timestampLabel ? `Updated ${timestampLabel}` : 'Latest frame';
  const zoomLabel = `Zoom ${Math.round(mapZoom * 10) / 10}`;
  const radarTimelineMeta = useMemo(() => {
    if (stationRadarMode && stationProductLatestOnly) {
      if (radarCtl.iemLoading) return 'Refreshing latest local radar';
      if (radarCtl.iemError || radarCtl.localError) return 'Latest local radar only right now';
      if (frameCount <= 1) return 'Latest local radar only';
      return `${frameCount} latest snapshots / local radar`;
    }

    if (stationRadarMode) {
      if (weatherPowerLevel3Requested) {
        if (radarCtl.level3Loading) return 'Refreshing WeatherPower scans';
        if (radarCtl.level3Error) return `WeatherPower unavailable; ${localFallbackMessage.toLowerCase()}`;
        if (weatherPowerLevel3FrameCount > 1) return `${weatherPowerLevel3FrameCount} frames / WeatherPower`;
        if (weatherPowerLevel3FrameCount === 1) return 'Latest WeatherPower scan only';
        return 'Loading WeatherPower scans';
      }
      if (frameCount > 1) return `${frameCount} frames / local radar history`;
      if (radarCtl.iemLoading) return 'Refreshing local radar history';
      if (radarCtl.iemError || radarCtl.localError) return 'Latest local radar only right now';
      if (radarCtl.usingLocalImage) return 'Latest local radar only right now';
      if (frameCount === 1) return 'Latest local radar frame only';
      return 'Loading local radar history';
    }

    if (activeRadarProvider === 'rainviewer' && wideRadarProvider === 'auto' && radarCtl.mrmsLoading) {
      return 'Using RainViewer while MRMS warms';
    }
    if (activeRadarProvider === 'rainviewer' && wideRadarProvider === 'auto' && radarCtl.mrmsError) {
      return 'Using RainViewer fallback';
    }
    if (activeRadarProvider === 'mrms' && radarCtl.mrmsLoading) return 'Refreshing MRMS preview';
    if (rainfallTimeline && ownedMrmsFrameCount > 0) return `${frameCount} hourly analyses · ${rainfallHours}h totals`;
    if (activeRadarProvider === 'mrms' && ownedMrmsFrameCount > 2) {
      const spanMinutes = uiFrames.length > 1 ? Math.round((Date.parse(uiFrames[uiFrames.length - 1].iso) - Date.parse(uiFrames[0].iso)) / 60_000) : 0;
      return weatherPowerMrmsActive ? `${frameCount} frames · ${spanMinutes}m available` : `${ownedMrmsFrameCount} frames / MRMS`;
    }
    if (activeRadarProvider === 'mrms' && ownedMrmsFrameCount > 0) {
      return 'Building MRMS history';
    }
    if (effectiveRadarProvider === 'mrms' && radarCtl.mrmsError) return 'MRMS preview unavailable';
    if (frameCount > 1) return `${frameCount} frames / radar history`;
    if (frameCount === 1) return 'Latest radar frame only';
    if (radarCtl.iemLoading) return 'Loading radar history';
    return 'Radar history unavailable';
  }, [
    activeRadarProvider,
    weatherPowerMrmsActive,
    effectiveRadarProvider,
    frameCount,
    radarCtl.iemError,
    radarCtl.iemLoading,
    radarCtl.localError,
    radarCtl.mrmsError,
    rainfallTimeline,
    rainfallHours,
    radarCtl.mrmsLoading,
    ownedMrmsFrameCount,
    uiFrames,
    radarCtl.usingLocalImage,
    weatherPowerLevel3Requested,
    radarCtl.level3Error,
    radarCtl.level3Loading,
    weatherPowerLevel3FrameCount,
    localFallbackMessage,
    stationProductLatestOnly,
    stationRadarMode,
    wideRadarProvider,
  ]);
  const timelineStateLabel = radarEnabled
    ? state.radarTime.playing
      ? 'Looping'
      : 'Holding'
    : anySatelliteEnabled
      ? satellitePlaying
        ? 'Satellite loop'
        : 'Satellite hold'
      : 'Layers only';
  const aviationPirepCount = visibleAviationPireps.length;
  const aviationFeatureCount = visibleAviationHazards.length + aviationPirepCount;
  const aviationPolygonCount = visibleAviationHazards.length;
  const aviationTimeSummary = getAviationTimeSummaryFromNormalized(visibleAviationHazards);
  const aviationStatusLabel =
    state.viewId === 'aviation'
      ? aviationData.loading
        ? 'Loading aviation overlays'
        : aviationData.error && aviationFeatureCount <= 0
          ? 'Experimental aviation hazards unavailable'
          : aviationData.error
            ? 'Experimental aviation hazards partial'
            : aviationFeatureCount > 0
              ? `Aviation weather: ${aviationPolygonCount} polygons`
              : 'No active aviation hazards'
      : null;
  const fireRestrictionsStatusLabel =
    fireRestrictionsEnabled
      ? fireRestrictionsData.loading
        ? 'Loading restriction units'
        : fireRestrictionsData.error
          ? 'Restriction units partial'
          : fireRestrictionsData.geojson.features.length > 0
            ? 'Restriction units ready'
            : 'No nearby restriction units'
      : null;
  const alertStatusLabel = warningsOverlayEnabled
    ? alertsData.loading
      ? 'Loading NOAA alerts'
      : alertsData.error
        ? 'NOAA alerts unavailable'
        : alertsData.geojson.features.length > 0
          ? `${alertsData.geojson.features.length} active alerts nearby`
          : 'No nearby active alerts'
    : null;
  const overlayStatusText = aviationStatusLabel
    ? [overlaySummaryText, aviationStatusLabel].filter(Boolean).join(' / ')
    : [overlaySummaryText, alertStatusLabel ?? fireRestrictionsStatusLabel].filter(Boolean).join(' / ');
  const fireInteractionEnabled = wildfireEnabled || selectedWildfire != null || selectedRestrictionPoint != null;
  const showRestrictionDetail =
    fireInteractionEnabled &&
    selectedWildfire == null &&
    selectedRestrictionPoint != null &&
    (wildfireFireContext.loading || wildfireFireContext.data != null || wildfireFireContext.error != null);
  const showFireDetailPanel = fireInteractionEnabled && (wildfireDetailLoading || selectedWildfire != null || showRestrictionDetail);
  const showAviationPanel = state.viewId === 'aviation' && aviationOverlayEnabled;
  const animationViewportRegion = animationRecordRegion ?? effectiveRegion;
  const radarLoadMessage = radarViewActive && weatherPowerLevel3Requested
    ? radarCtl.level3Loading && !weatherPowerLevel3Active ? 'Loading WeatherPower station scans…'
      : weatherPowerLevel3Active && radarCtl.initialRender.waiting
        ? !weatherPowerLevel3FrameCount ? 'Loading station map imagery…' : null
      : radarCtl.level3Error ? `WeatherPower unavailable; ${localFallbackMessage.toLowerCase()}.` : null
    : !radarViewActive || stormScopeActive || wideRadarProvider === 'rainviewer' ? null
    : radarCtl.mrmsLoading && !radarCtl.mrmsFrameCount
      ? 'Loading ' + wideMrmsProductMeta.title.toLowerCase() + ' history…'
      : activeRadarProvider === 'mrms' && radarCtl.initialRender.waiting
        ? !radarCtl.mrmsFrameCount ? 'Loading ' + wideMrmsProductMeta.title.toLowerCase() + ' map imagery…' : null
        : activeRadarProvider === 'mrms' && radarCtl.mrmsError ? 'National radar unavailable. Try Backup.' : null;

  const animationFrameSource = activeAnimationKind === 'radar' ? uiFrames : satellitePlaybackFrames;
  const animationCompositorFrames = useMemo(
    () =>
      animationFrameSource
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({
          id: `${index}-${frame.iso}`,
          iso: frame.iso,
          rasterId: typeof frame.rasterId === 'number' ? frame.rasterId : undefined,
          sourceId: typeof frame.sourceId === 'string' ? frame.sourceId : undefined,
        })),
    [animationFrameSource],
  );
  const radarPlaybackFrames = useMemo(
    () =>
      uiFrames
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({
          id: `${index}-${frame.iso}`,
          iso: frame.iso,
        })),
    [uiFrames],
  );
  const satelliteCompositorFrames = useMemo(
    () =>
      satellitePlaybackFrames
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({
          id: `${index}-${frame.iso}`,
          iso: frame.iso,
          rasterId: typeof frame.rasterId === 'number' ? frame.rasterId : undefined,
          sourceId: typeof frame.sourceId === 'string' ? frame.sourceId : undefined,
        })),
    [satellitePlaybackFrames],
  );
  const trueColorCompositorFrames = useMemo(
    () =>
      trueColorFrames
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({
          id: `truecolor-${index}-${frame.iso}`,
          iso: frame.iso,
          rasterId: typeof frame.rasterId === 'number' ? frame.rasterId : undefined,
          sourceId: typeof frame.sourceId === 'string' ? frame.sourceId : undefined,
        })),
    [trueColorFrames],
  );
  const infraredCompositorFrames = useMemo(
    () =>
      infraredFrames
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({
          id: `infrared-${index}-${frame.iso}`,
          iso: frame.iso,
          rasterId: typeof frame.rasterId === 'number' ? frame.rasterId : undefined,
          sourceId: typeof frame.sourceId === 'string' ? frame.sourceId : undefined,
        })),
    [infraredFrames],
  );
  const cloudCompositorFrames = useMemo(
    () =>
      satelliteFrames
        .filter((frame: any) => typeof frame?.iso === 'string')
        .map((frame: any, index: number) => ({ id: `clouds-${index}-${frame.iso}`, iso: frame.iso })),
    [satelliteFrames],
  );
  const animationClockIso =
    (radarEnabled ? activeFrameIso : satellitePlaybackFrames[clampIndex(satelliteFrameIndex, satellitePlaybackFrames.length)]?.iso) ??
    null;
  const sourceFrameIndex = useCallback(
    (frames: Array<{ iso?: string | null }>) => {
      const matched = nearestFrameIndexByIso(frames, animationClockIso);
      return matched >= 0 ? matched : Math.max(0, frames.length - 1);
    },
    [animationClockIso],
  );
  const trueColorPlaybackFrameIndex = sourceFrameIndex(trueColorCompositorFrames);
  const infraredPlaybackFrameIndex = sourceFrameIndex(infraredCompositorFrames);
  const cloudPlaybackFrameIndex = sourceFrameIndex(cloudCompositorFrames);
  const animationCompositorCoordinates = useMemo(
    () => animationCoordinates(animationViewportRegion),
    [animationViewportRegion],
  );
  const animationCompositorOpacity =
    activeAnimationKind === 'radar'
      ? atmosphericComposition.radarOpacity
      : activeAnimationKind === 'truecolor'
        ? goesTrueColorOpacity
        : activeAnimationKind === 'ir'
          ? goesEastIrOpacity
          : activeAnimationKind === 'wv-east'
            ? goesEastWvOpacity
            : activeAnimationKind === 'wv-west'
              ? goesWestWvOpacity
              : cloudsOpacity;
  const bufferedSatelliteOpacity =
    bufferedSatelliteKind === 'truecolor'
      ? goesTrueColorOpacity
      : bufferedSatelliteKind === 'ir'
      ? goesEastIrOpacity
        : bufferedSatelliteKind === 'wv-east'
          ? goesEastWvOpacity
          : bufferedSatelliteKind === 'wv-west'
            ? goesWestWvOpacity
            : cloudsOpacity;
  const animationCompositorInterval =
    Math.max(
      300,
      Math.round((activeAnimationKind === 'truecolor' ? 1050 : 900) / playbackRate),
    );
  const animationCompositorBlend =
    activeAnimationKind === 'truecolor'
      ? 680
      : 420;
  const animationExportSize = useMemo(
    () =>
      animationExportDimensions(animationViewportRegion, activeAnimationKind, mapZoom, {
        width: viewportWidth,
        height: viewportHeight,
      }),
    [activeAnimationKind, animationViewportRegion, mapZoom, viewportHeight, viewportWidth],
  );
  const animationExportRegion = useMemo(
    () =>
      regionForViewportAspect(animationViewportRegion, {
        width: viewportWidth,
        height: viewportHeight,
      }),
    [animationViewportRegion, viewportHeight, viewportWidth],
  );
  const bufferedPlaybackCoordinates = useMemo(
    () => animationCoordinates(animationExportRegion),
    [animationExportRegion],
  );
  const windExportFrameCount = activeAnimationKind
    ? Math.max(2, animationCompositorFrames.length)
    : 24;
  const windParticleExportFrames = useMemo(
    () =>
      windParticlesEnabled
        ? buildWindParticleExportFrames({
            frameCount: windExportFrameCount,
            geojson: windVectorLayer.geojson,
            height: animationExportSize.height,
            region: animationExportRegion,
            width: animationExportSize.width,
          })
        : [],
    [
      animationExportRegion,
      animationExportSize.height,
      animationExportSize.width,
      windExportFrameCount,
      windParticlesEnabled,
      windVectorLayer.geojson,
    ],
  );
  const buildAnimationUrl = useCallback(
    (
      source: 'radar' | 'geocolor' | 'goes-east-ir' | 'goes-west-ir' | 'goes-east-wv' | 'goes-west-wv' | 'goes-east-visible' | 'goes-west-visible',
      frame: { iso: string; rasterId?: number; sourceId?: string },
      width: number,
      height: number,
    ) => {
      if (source === 'radar') {
        return buildRadarCompositorUrl({
          product,
          region: animationExportRegion,
          iso: frame.iso,
          width,
          height,
          stormMode,
        });
      }
      if (source === 'geocolor') {
        return buildArcGisImageExportUrl({
          baseUrl: NESDIS_GEOCOLOR_ARCHIVE_EXPORT_URL,
          region: animationExportRegion,
          iso: frame.iso,
          rasterId: frame.rasterId,
          sourceId: frame.sourceId,
          width,
          height,
        });
      }
      if (source === 'goes-east-ir' && infraredUsingCatalog) {
        return buildArcGisImageExportUrl({
          baseUrl: NESDIS_ABI13_ARCHIVE_EXPORT_URL,
          region: animationExportRegion,
          iso: frame.iso,
          rasterId: frame.rasterId,
          width,
          height,
        });
      }
      const endpoint = source.includes('west')
        ? goesWmsEndpoint('west')
        : goesWmsEndpoint('east');
      const layer = source.includes('ir')
        ? 'conus_ch13'
        : source.includes('wv')
          ? 'conus_ch08'
          : 'conus_ch02';
      return buildGoesWmsImageUrl({
        endpoint,
        layer,
        region: animationExportRegion,
        iso: frame.iso,
        width,
        height,
      });
    },
    [animationExportRegion, infraredUsingCatalog, product, stormMode],
  );

  const buildSatelliteExportLayers = useCallback(
    (frame: { iso: string; rasterId?: number }, width: number, height: number) => {
      const layers: Array<{ url: string; opacity: number }> = [];
      const closestFrame = (frames: SatelliteFrame[]) => {
        const index = nearestFrameIndexByIso(frames, frame.iso);
        return index >= 0 ? frames[index] : frame;
      };

      // Keep export draw order aligned with the intended atmospheric stack:
      // geographic true color first, then visible-cloud context, then IR detail.
      if (goesTrueColorEnabled) {
        layers.push({
          url: buildAnimationUrl('geocolor', closestFrame(trueColorFrames), width, height),
          opacity: goesTrueColorOpacity,
        });
      }
      if (cloudsEnabled) {
        layers.push({ url: buildAnimationUrl('goes-east-visible', frame, width, height), opacity: cloudsOpacity });
        layers.push({ url: buildAnimationUrl('goes-west-visible', frame, width, height), opacity: cloudsOpacity });
      }
      if (goesEastIrEnabled) {
        layers.push({
          url: buildAnimationUrl('goes-east-ir', closestFrame(infraredFrames), width, height),
          opacity: goesEastIrOpacity,
        });
      }
      if (goesEastWvEnabled) {
        layers.push({ url: buildAnimationUrl('goes-east-wv', frame, width, height), opacity: goesEastWvOpacity });
      }
      if (goesWestWvEnabled) {
        layers.push({ url: buildAnimationUrl('goes-west-wv', frame, width, height), opacity: goesWestWvOpacity });
      }

      return layers;
    },
    [
      buildAnimationUrl,
      cloudsEnabled,
      goesEastIrEnabled,
      goesEastWvEnabled,
      goesEastWvOpacity,
      goesEastIrOpacity,
      goesTrueColorEnabled,
      goesTrueColorOpacity,
      goesWestWvEnabled,
      goesWestWvOpacity,
      cloudsOpacity,
      infraredFrames,
      trueColorFrames,
    ],
  );

  const animationProductLabel = useMemo(() => {
    let label = 'Weather loop';
    if (activeAnimationKind === 'radar') {
      const radarLabel = weatherPowerMrmsActive ? wideMrmsProductMeta.title : weatherPowerLevel3Active ? `${weatherPowerScale?.title ?? 'Radar'} (${weatherPowerScale?.units ?? ''})` : radarProductMeta?.summaryLabel ?? radarProductMeta?.chipLabel ?? 'Radar';
      const layers = [radarLabel];
      if (cloudsEnabled) layers.push('visible clouds');
      if (goesTrueColorEnabled) layers.push('true color');
      if (goesEastIrEnabled) layers.push('infrared');
      if (goesEastWvEnabled) layers.push('East water vapor');
      if (goesWestWvEnabled) layers.push('West water vapor');
      if (windParticlesEnabled) layers.push('wind flow');
      return layers.join(' + ');
    }
    const layers: string[] = [];
    if (cloudsEnabled) layers.push('visible clouds');
    if (goesTrueColorEnabled) layers.push('true color');
    if (goesEastIrEnabled) layers.push('infrared');
    if (goesEastWvEnabled) layers.push('East water vapor');
    if (goesWestWvEnabled) layers.push('West water vapor');
    if (!layers.length && activeAnimationKind === 'truecolor') layers.push('true color');
    if (!layers.length && activeAnimationKind === 'ir') layers.push('infrared');
    if (!layers.length && (activeAnimationKind === 'wv-east' || activeAnimationKind === 'wv-west')) {
      layers.push('water vapor');
    }
    if (!layers.length && activeAnimationKind === 'clouds') layers.push('visible cloud loop');
    if (!layers.length && windParticlesEnabled) return '10 m wind flow';
    label = layers.join(' + ') || label;
    return windParticlesEnabled ? `${label} + wind flow` : label;
  }, [
    activeAnimationKind,
    cloudsEnabled,
    goesEastIrEnabled,
    goesEastWvEnabled,
    goesTrueColorEnabled,
    goesWestWvEnabled,
    radarProductMeta?.chipLabel,
    radarProductMeta?.summaryLabel,
    weatherPowerMrmsActive,
    weatherPowerLevel3Active,
    weatherPowerScale,
    wideMrmsProductMeta.title,
    windParticlesEnabled,
  ]);

  const animationExportFrames = useMemo<AnimationVideoFrame[]>(() => {
    const exportBasemap = {
      // Native export supplies the geographic basemap and place labels. Keep
      // boundary overlays for opaque satellite imagery only.
      boundaryDataUrls: activeAnimationKind === 'radar' ? [] : [
        buildBoundaryDataUrl({ baseUrl: EXPORT_WORLD_COUNTRIES_QUERY, region: animationExportRegion }),
        buildBoundaryDataUrl({
          baseUrl: EXPORT_US_STATES_QUERY,
          region: animationExportRegion,
          inputSpatialReference: 3857,
        }),
      ],
    };
    if (!activeAnimationKind) {
      if (windParticleExportFrames.length < 2) return [];
      return windParticleExportFrames.map((windSegments, index) => ({
        label: `Flow ${index + 1}`,
        urls: [],
        ...exportBasemap,
        region: animationExportRegion,
        zoom: mapZoom,
        windSegments,
        windOpacity: windParticlesOpacity,
      }));
    }
    if (animationCompositorFrames.length < 2) return [];
    const { width, height } = animationExportSize;
    return animationCompositorFrames.map((frame, frameIndex) => {
      const label = new Date(frame.iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const windSegments = windParticleExportFrames.length
        ? windParticleExportFrames[frameIndex % windParticleExportFrames.length]
        : [];
      if (activeAnimationKind === 'radar') {
        const idx = animationCompositorFrames.findIndex((candidate) => candidate.id === frame.id);
        const tileTemplate = idx >= 0 ? uiTemplates[idx] : null;
        const satelliteIndex = nearestFrameIndexByIso(satellitePlaybackFrames, frame.iso);
        const satelliteFrame = satelliteIndex >= 0 ? satellitePlaybackFrames[satelliteIndex] : null;
        const underlayLayers = satelliteFrame ? buildSatelliteExportLayers(satelliteFrame, width, height) : [];
        return {
          label,
          urls: tileTemplate ? [] : [buildAnimationUrl('radar', frame, width, height)],
          urlOpacities: tileTemplate ? [] : [Math.min(0.72, atmosphericComposition.radarOpacity)],
          underlayUrls: underlayLayers.map((layer) => layer.url),
          underlayOpacities: underlayLayers.map((layer) => layer.opacity),
          tileTemplate,
          ...exportBasemap,
          region: animationExportRegion,
          zoom: mapZoom,
          opacity: Math.min(0.72, atmosphericComposition.radarOpacity),
          windSegments,
          windOpacity: windParticlesOpacity,
        };
      }
      if (activeAnimationKind === 'truecolor') {
        const layers = buildSatelliteExportLayers(frame, width, height);
        return {
          label,
          urls: layers.map((layer) => layer.url),
          urlOpacities: layers.map((layer) => layer.opacity),
          ...exportBasemap,
          region: animationExportRegion,
          zoom: mapZoom,
          windSegments,
          windOpacity: windParticlesOpacity,
        };
      }
      if (activeAnimationKind === 'ir') {
        const layers = buildSatelliteExportLayers(frame, width, height);
        return {
          label,
          urls: layers.map((layer) => layer.url),
          urlOpacities: layers.map((layer) => layer.opacity),
          ...exportBasemap,
          region: animationExportRegion,
          zoom: mapZoom,
          windSegments,
          windOpacity: windParticlesOpacity,
        };
      }
      if (activeAnimationKind === 'wv-west') {
        const layers = buildSatelliteExportLayers(frame, width, height);
        return {
          label,
          urls: layers.map((layer) => layer.url),
          urlOpacities: layers.map((layer) => layer.opacity),
          ...exportBasemap,
          region: animationExportRegion,
          zoom: mapZoom,
          windSegments,
          windOpacity: windParticlesOpacity,
        };
      }
      if (activeAnimationKind === 'wv-east') {
        const layers = buildSatelliteExportLayers(frame, width, height);
        return {
          label,
          urls: layers.map((layer) => layer.url),
          urlOpacities: layers.map((layer) => layer.opacity),
          ...exportBasemap,
          region: animationExportRegion,
          zoom: mapZoom,
          windSegments,
          windOpacity: windParticlesOpacity,
        };
      }
      const layers = buildSatelliteExportLayers(frame, width, height);
      return {
        label,
        urls: layers.map((layer) => layer.url),
        urlOpacities: layers.map((layer) => layer.opacity),
        ...exportBasemap,
        region: animationExportRegion,
        zoom: mapZoom,
        windSegments,
        windOpacity: windParticlesOpacity,
      };
    });
  }, [
    activeAnimationKind,
    animationCompositorFrames,
    animationExportRegion,
    animationExportSize,
    buildAnimationUrl,
    atmosphericComposition.radarOpacity,
    buildSatelliteExportLayers,
    cloudsEnabled,
    goesEastWvEnabled,
    mapZoom,
    radarCtl.radarOpacity,
    goesEastIrEnabled,
    goesTrueColorEnabled,
    goesWestWvEnabled,
    satellitePlaybackFrames,
    uiTemplates,
    windParticleExportFrames,
    windParticlesOpacity,
  ]);

  const handleAnimationRecordPress = useCallback(async () => {
    const exportFrames = animationExportFrames;
    if (exportFrames.length < 2) {
      Alert.alert('Animation not ready', 'Turn on radar, satellite, or animated wind particles first.');
      return;
    }
    if (!canExportAnimationVideo()) {
      Alert.alert('Video export unavailable', 'Install an Android build with the OMNIwx video exporter to save MP4 loops.');
      return;
    }

    // This is a user-initiated export, so it is the appropriate moment to ask
    // for local-notification permission. A denied permission never blocks the
    // export itself.
    await requestVideoExportNotificationPermission();

    setAnimationExporting(true);
    setAnimationExportStatus(`Preparing ${exportFrames.length} frames`);
    setAnimationExportProgress({
      jobId: '',
      stage: 'preparing',
      completed: 0,
      total: exportFrames.length,
      message: 'Preparing source frames',
    });
    if (activeAnimationKind === 'radar') {
      dispatch({ type: 'SET_RADAR_PLAYING', playing: true });
    } else if (activeAnimationKind) {
      setSatellitePlaying(true);
    }

    try {
      const placeLabel = activePlace?.name ?? 'Current map';
      const { width, height } = animationExportSize;
      const result = await exportAnimationVideo({
        frames: exportFrames,
        title: 'OMNIwx',
        subtitle: placeLabel,
        productLabel: animationProductLabel,
        attribution: activeAnimationKind === 'radar' && weatherPowerActive ? 'Data: WeatherPower' : '',
        width,
        height,
        fps: 30,
        secondsPerSourceFrame:
          !activeAnimationKind ? 0.12 : activeAnimationKind === 'truecolor' ? 0.62 : 0.46,
        transitionSeconds: 0,
        minimumDurationSeconds: 12,
      }, (progress) => {
        setAnimationExportProgress(progress);
        setAnimationExportStatus(progress.message);
      });
      setAnimationExportProgress({
        jobId: '',
        stage: 'complete',
        completed: 1,
        total: 1,
        message: 'Video saved',
      });
      setAnimationExportStatus(`Saved ${result.width}x${result.height} MP4`);
    } catch (error: any) {
      const message = error?.message ?? 'The video export failed before it could be saved.';
      setAnimationExportStatus(message);
      setAnimationExportProgress({ jobId: '', stage: 'failed', completed: 0, total: 1, message });
    } finally {
      setAnimationExporting(false);
    }
  }, [
    activePlace?.name,
    activeAnimationKind,
    animationExportFrames,
    animationExportSize,
    animationProductLabel,
    weatherPowerActive,
  ]);

  const animationExportPercent = useMemo(() => {
    if (!animationExportProgress) return 0;
    const fraction = animationExportProgress.total > 0
      ? animationExportProgress.completed / animationExportProgress.total
      : 0;
    switch (animationExportProgress.stage) {
      case 'preparing':
        return Math.round(5 + fraction * 55);
      case 'encoding':
        return Math.round(60 + fraction * 34);
      case 'saving':
        return Math.round(95 + fraction * 4);
      case 'complete':
        return 100;
      default:
        return 0;
    }
  }, [animationExportProgress]);

  return (
    <SafeAreaView style={styles.safeArea}>
        <View style={styles.screen}>
          <MapRenderer
            key={`map-${mapResetKey}`}
            engine="maplibre"
            regionEventMode="settled"
            initialRegion={
              locateSeedRegionRef.current ??
              stableInitialRegion
            }
            mapStyle={baseMapStyle}
            radarBehaviorZoom={radarBehaviorZoom}
            onMapRendered={radarCtl.initialRender.onMapRendered}
              boundaryReliefTone={boundaryReliefTone}
            cameraRef={mapCameraRef}
            onZoomChange={trackLiveMapZoom}
            onMapPress={handleMapPress}
              onPanDrag={() => {
                locateRequestIdRef.current += 1;
              const now = Date.now();
              if (now - lastPanMarkRef.current > 450) {
                lastPanMarkRef.current = now;
                setCameraDebugLabel('user-pan');
              }
              setRadarChooserOpen(null);
              if (mapChromeIsConstrained) setTimelineExpanded(false);
          }}
          onRegionChangeComplete={(nextRegion: Region, meta?: { isUserInteraction: boolean }) => {
            const zFloat =
              typeof (nextRegion as any).zoom === 'number' && Number.isFinite((nextRegion as any).zoom)
                ? (nextRegion as any).zoom
                : approxZoomFromLongitudeDelta(nextRegion.longitudeDelta);

            setRegion(nextRegion);
            updateMapZoom(zFloat);
            if (meta?.isUserInteraction) setRadarBehaviorZoom(zFloat);
            if (meta?.isUserInteraction) radarCtl.refreshLocalIfNeeded();
          }}
          radar={mapRadar}
          overlays={renderedOverlays}
        >
          {currentGpsGeoJson.features.length ? (
            <MapLibreGL.ShapeSource id="current-gps-location-source" shape={currentGpsGeoJson as any}>
              <MapLibreGL.CircleLayer
                id="current-gps-location-glow"
                style={{
                  circleColor: '#38bdf8',
                  circleOpacity: ['interpolate', ['linear'], ['zoom'], 3, 0.18, 8, 0.24, 12, 0.28] as any,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 16, 7, 22, 12, 28] as any,
                  circleBlur: 0.62,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="current-gps-location-ring"
                style={{
                  circleColor: 'rgba(14,165,233,0.30)',
                  circleOpacity: 0.9,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 9, 7, 12, 12, 15] as any,
                  circleStrokeColor: 'rgba(224,242,254,0.92)',
                  circleStrokeWidth: ['interpolate', ['linear'], ['zoom'], 3, 1.2, 8, 1.8, 12, 2.4] as any,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="current-gps-location-dot"
                style={{
                  circleColor: '#7dd3fc',
                  circleOpacity: 1,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 4.5, 7, 5.5, 12, 7] as any,
                  circleStrokeColor: '#eff6ff',
                  circleStrokeWidth: 1.4,
                  circlePitchAlignment: 'map',
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}
          {bufferedRadarActive && radarPlaybackFrames.length > 1 ? (
            <BufferedAtmosphericLayer
              id="playback-radar"
              enabled
              frames={radarPlaybackFrames}
              frameIndex={state.radarTime.frameIndex}
              coordinates={bufferedPlaybackCoordinates}
              belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
              opacity={atmosphericComposition.radarOpacity}
              blendMs={420}
              buildUrl={(frame, width, height) =>
                buildAnimationUrl('radar', frame, width, height)
              }
              onBufferStatus={setRadarPlaybackBufferStatus}
              onDisplayReady={setRadarBufferedPlaybackReady}
            />
          ) : null}
          {bufferedSatelliteKind && satelliteCompositorFrames.length > 1 ? (
            <BufferedAtmosphericLayer
              id={`playback-${bufferedSatelliteKind}`}
              enabled
              frames={satelliteCompositorFrames}
              frameIndex={synchronizedSatelliteFrameIndex}
              coordinates={bufferedPlaybackCoordinates}
              belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
              opacity={bufferedSatelliteOpacity}
              blendMs={460}
              transitionMode={bufferedSatelliteKind === 'truecolor' ? 'cut' : 'crossfade'}
              pixelRatioCap={bufferedSatelliteKind === 'truecolor' ? 3 : 1}
              maxImageWidth={bufferedSatelliteKind === 'truecolor' ? 2048 : undefined}
              maxImageHeight={bufferedSatelliteKind === 'truecolor' ? 2048 : undefined}
              maxConcurrentDownloads={bufferedSatelliteKind === 'truecolor' ? 2 : undefined}
              // GeoColor is an inspection product. Do not briefly paint the
              // 1808px renderer preview and then replace it with the 5424px
              // source: the temporary soft image makes state-scale imagery
              // look broken and competes with the sharp initial render.
              buildUrl={(frame, width, height) =>
                buildAnimationUrl(
                  bufferedSatelliteKind === 'truecolor'
                    ? 'geocolor'
                    : bufferedSatelliteKind === 'ir'
                    ? 'goes-east-ir'
                      : bufferedSatelliteKind === 'wv-west'
                        ? 'goes-west-wv'
                        : bufferedSatelliteKind === 'wv-east'
                          ? 'goes-east-wv'
                          : 'goes-east-visible',
                  frame,
                  width,
                  height,
                )
              }
              onBufferStatus={setSatellitePrimaryBufferStatus}
              onReadyFrameIsosChange={setSatellitePrimaryReadyFrameIsos}
              onDisplayReady={setSatellitePrimaryReady}
            />
          ) : null}
          {bufferedSatelliteKind === 'clouds' && satelliteCompositorFrames.length > 1 ? (
            <BufferedAtmosphericLayer
              id="playback-clouds-west"
              enabled
              frames={satelliteCompositorFrames}
              frameIndex={synchronizedSatelliteFrameIndex}
              coordinates={bufferedPlaybackCoordinates}
              belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
              opacity={bufferedSatelliteOpacity}
              blendMs={460}
              buildUrl={(frame, width, height) =>
                buildAnimationUrl('goes-west-visible', frame, width, height)
              }
              onBufferStatus={setSatelliteSecondaryBufferStatus}
              onDisplayReady={setSatelliteSecondaryReady}
            />
          ) : null}
          {bufferedSatelliteKind !== 'truecolor' && trueColorUsingCatalog && trueColorCompositorFrames.length > 1 ? (
            <BufferedAtmosphericLayer
              id="playback-truecolor-synchronized"
              enabled
              frames={trueColorCompositorFrames}
              frameIndex={trueColorPlaybackFrameIndex}
              coordinates={bufferedPlaybackCoordinates}
              belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
              opacity={goesTrueColorOpacity}
              blendMs={460}
              transitionMode="cut"
              pixelRatioCap={3}
              maxImageWidth={2048}
              maxImageHeight={2048}
              maxConcurrentDownloads={1}
              buildUrl={(frame, width, height) => buildAnimationUrl('geocolor', frame, width, height)}
            />
          ) : null}
          {bufferedSatelliteKind !== 'ir' && infraredUsingCatalog && infraredCompositorFrames.length > 1 ? (
            <BufferedAtmosphericLayer
              id="playback-infrared-synchronized"
              enabled
              frames={infraredCompositorFrames}
              frameIndex={infraredPlaybackFrameIndex}
              coordinates={bufferedPlaybackCoordinates}
              belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
              opacity={goesEastIrOpacity}
              blendMs={420}
              transitionMode="cut"
              maxConcurrentDownloads={1}
              buildUrl={(frame, width, height) => buildAnimationUrl('goes-east-ir', frame, width, height)}
              onReadyFrameIsosChange={setInfraredReadyFrameIsos}
            />
          ) : null}
          {bufferedSatelliteKind !== 'clouds' && cloudsEnabled && cloudCompositorFrames.length > 1 ? (
            <>
              <BufferedAtmosphericLayer
                id="playback-clouds-east-synchronized"
                enabled
                frames={cloudCompositorFrames}
                frameIndex={cloudPlaybackFrameIndex}
                coordinates={bufferedPlaybackCoordinates}
                belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
                opacity={cloudsOpacity}
                blendMs={420}
                transitionMode="cut"
                maxConcurrentDownloads={1}
                buildUrl={(frame, width, height) => buildAnimationUrl('goes-east-visible', frame, width, height)}
              />
              <BufferedAtmosphericLayer
                id="playback-clouds-west-synchronized"
                enabled
                frames={cloudCompositorFrames}
                frameIndex={cloudPlaybackFrameIndex}
                coordinates={bufferedPlaybackCoordinates}
                belowLayerID={currentGpsGeoJson.features.length ? 'current-gps-location-glow' : undefined}
                opacity={cloudsOpacity}
                blendMs={420}
                transitionMode="cut"
                maxConcurrentDownloads={1}
                buildUrl={(frame, width, height) => buildAnimationUrl('goes-west-visible', frame, width, height)}
              />
            </>
          ) : null}

          {animationCompositorKind && animationCompositorFrames.length > 1 ? (
            <>
              {animationCompositorKind === 'radar' ? (
                <AnimationCompositor
                  id="record-radar"
                  frames={animationCompositorFrames}
                  coordinates={animationCompositorCoordinates}
                  opacity={animationCompositorOpacity}
                  playing={animationRecordMode}
                  intervalMs={animationCompositorInterval}
                  blendMs={animationCompositorBlend}
                  buildUrl={(frame, width, height) => buildAnimationUrl('radar', frame, width, height)}
                  onBufferStatus={setAnimationBufferStatus}
                />
              ) : null}
              {animationCompositorKind === 'truecolor' ? (
                <AnimationCompositor
                  id="record-geocolor"
                  frames={animationCompositorFrames}
                  coordinates={animationCompositorCoordinates}
                  opacity={animationCompositorOpacity}
                  playing={animationRecordMode}
                  intervalMs={animationCompositorInterval}
                  blendMs={animationCompositorBlend}
                  buildUrl={(frame, width, height) => buildAnimationUrl('geocolor', frame, width, height)}
                  onBufferStatus={setAnimationBufferStatus}
                />
              ) : null}
              {animationCompositorKind === 'ir' ? (
                <AnimationCompositor
                  id="record-goes-abi13-ir"
                  frames={animationCompositorFrames}
                  coordinates={animationCompositorCoordinates}
                  opacity={animationCompositorOpacity}
                  playing={animationRecordMode}
                  intervalMs={animationCompositorInterval}
                  blendMs={animationCompositorBlend}
                  buildUrl={(frame, width, height) => buildAnimationUrl('goes-east-ir', frame, width, height)}
                  onBufferStatus={setAnimationBufferStatus}
                />
              ) : null}
              {animationCompositorKind === 'wv-east' || animationCompositorKind === 'wv-west' ? (
                <AnimationCompositor
                  id={`record-${animationCompositorKind}`}
                  frames={animationCompositorFrames}
                  coordinates={animationCompositorCoordinates}
                  opacity={animationCompositorOpacity}
                  playing={animationRecordMode}
                  intervalMs={animationCompositorInterval}
                  blendMs={animationCompositorBlend}
                  buildUrl={(frame, width, height) =>
                    buildAnimationUrl(animationCompositorKind === 'wv-west' ? 'goes-west-wv' : 'goes-east-wv', frame, width, height)
                  }
                  onBufferStatus={setAnimationBufferStatus}
                />
              ) : null}
              {animationCompositorKind === 'clouds' ? (
                <>
                  <AnimationCompositor
                    id="record-goes-east-visible"
                    frames={animationCompositorFrames}
                    coordinates={animationCompositorCoordinates}
                    opacity={animationCompositorOpacity}
                    playing={animationRecordMode}
                    intervalMs={animationCompositorInterval}
                    blendMs={animationCompositorBlend}
                    buildUrl={(frame, width, height) => buildAnimationUrl('goes-east-visible', frame, width, height)}
                    onBufferStatus={setAnimationBufferStatus}
                  />
                  <AnimationCompositor
                    id="record-goes-west-visible"
                    frames={animationCompositorFrames}
                    coordinates={animationCompositorCoordinates}
                    opacity={animationCompositorOpacity}
                    playing={animationRecordMode}
                    intervalMs={animationCompositorInterval}
                    blendMs={animationCompositorBlend}
                    buildUrl={(frame, width, height) => buildAnimationUrl('goes-west-visible', frame, width, height)}
                  />
                </>
              ) : null}
            </>
          ) : null}

          {aviationModeActive ? (
            <>
              <MapLibreGL.ShapeSource
                id="aviation-mode-hazards-source"
                shape={aviationHazardsFc as any}
                onPress={handleAviationFeaturePress}
              >
                <MapLibreGL.FillLayer
                  id="aviation-mode-hazards-fill"
                  style={{
                    fillColor: aviationFillColorExpression() as any,
                    fillOpacity: [
                      'match',
                      ['get', 'severity'],
                      'severe',
                      0.34,
                      'extreme',
                      0.42,
                      'moderate',
                      0.24,
                      0.18,
                    ] as any,
                  }}
                />
                <MapLibreGL.LineLayer
                  id="aviation-mode-hazards-line"
                  style={{
                    lineColor: aviationLineColorExpression() as any,
                    lineOpacity: 0.88,
                    lineWidth: ['match', ['get', 'severity'], 'severe', 2.8, 'extreme', 3.2, 1.8] as any,
                  }}
                />
                <MapLibreGL.SymbolLayer
                  id="aviation-mode-hazards-labels"
                  minZoomLevel={5}
                  style={{
                    textField: ['get', 'label'],
                    textSize: ['interpolate', ['linear'], ['zoom'], 5, 9, 8, 11, 11, 13] as any,
                    textColor: '#f8fafc',
                    textHaloColor: 'rgba(2,6,23,0.96)',
                    textHaloWidth: 1.4,
                    textAllowOverlap: false,
                    textOptional: true,
                  }}
                />
              </MapLibreGL.ShapeSource>

              <MapLibreGL.ShapeSource
                id="aviation-mode-pireps-source"
                shape={aviationPirepsFc as any}
                // Keep point reports interactive when they overlap a larger advisory polygon.
                onPress={handleAviationFeaturePress}
              >
                <MapLibreGL.CircleLayer
                  id="aviation-mode-pireps-points"
                  minZoomLevel={4}
                  style={{
                    circleColor: ['coalesce', ['get', 'iconBgColor'], '#bae6fd'] as any,
                    circleOpacity: 0.9,
                    circleRadius: ['interpolate', ['linear'], ['zoom'], 4, 4.5, 7, 6.5, 10, 8] as any,
                    circleStrokeColor: ['coalesce', ['get', 'iconStrokeColor'], 'rgba(2,6,23,0.95)'] as any,
                    circleStrokeWidth: 1.2,
                  }}
                />
                <MapLibreGL.SymbolLayer
                  id="aviation-mode-pireps-label"
                  minZoomLevel={6}
                  style={{
                    textField: ['coalesce', ['get', 'iconLabel'], 'UA'] as any,
                    textSize: 9,
                    textColor: ['coalesce', ['get', 'iconTextColor'], '#020617'] as any,
                    textAllowOverlap: true,
                    textIgnorePlacement: true,
                  }}
                />
              </MapLibreGL.ShapeSource>
            </>
          ) : null}

          <AlertMapLayers
            alertsGeojson={alertsData.geojson}
            alertsOpacity={alertsOpacity}
            enabled={warningsOverlayEnabled}
            onPress={handleWeatherAlertPress}
          />

          {showRadarRings && selectedRadarSite ? (
            <MapLibreGL.ShapeSource id="radar-station-range-source" shape={stationRangeRings as any}>
              <MapLibreGL.LineLayer
                id="radar-station-rings"
                filter={['==', ['get', 'kind'], 'ring'] as any}
                style={{
                  lineColor: 'rgba(226,232,240,0.72)',
                  lineOpacity: ['interpolate', ['linear'], ['zoom'], 4, 0.28, 8, 0.62, 11, 0.78] as any,
                  lineWidth: ['interpolate', ['linear'], ['zoom'], 4, 0.8, 8, 1.25, 11, 1.8] as any,
                  lineDasharray: [2, 2],
                }}
              />
              <MapLibreGL.CircleLayer
                id="radar-station-dot"
                filter={['==', ['get', 'kind'], 'station'] as any}
                style={{
                  circleColor: '#f8fafc',
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 4, 4.5, 9, 6.5, 12, 8] as any,
                  circleStrokeColor: '#38bdf8',
                  circleStrokeWidth: 2,
                  circleOpacity: 0.96,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="radar-station-labels"
                minZoomLevel={5}
                style={{
                  textField: ['get', 'label'],
                  textSize: ['match', ['get', 'kind'], 'station', 12, 10] as any,
                  textFont: ['Open Sans Bold'],
                  textColor: '#f8fafc',
                  textHaloColor: 'rgba(2,6,23,0.96)',
                  textHaloWidth: 1.4,
                  textOffset: ['match', ['get', 'kind'], 'station', [0, 1.35], [0, 0]] as any,
                  textAllowOverlap: false,
                  textOptional: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {stormScopeContextVisible && stormScopeSitesVisible ? (
            <MapLibreGL.ShapeSource id="storm-scope-nearby-sites-source" shape={nearbyRadarSitesGeojson as any}>
              <MapLibreGL.CircleLayer
                id="storm-scope-nearby-sites-dots"
                style={{
                  circleColor: ['case', ['boolean', ['get', 'selected'], false], '#e0f2fe', '#0f172a'] as any,
                  circleStrokeColor: ['case', ['boolean', ['get', 'selected'], false], '#38bdf8', '#bae6fd'] as any,
                  circleStrokeWidth: ['case', ['boolean', ['get', 'selected'], false], 2.4, 1.4] as any,
                  circleRadius: ['case', ['boolean', ['get', 'selected'], false], 7.5, 5.5] as any,
                  circleOpacity: 0.94,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="storm-scope-nearby-sites-labels"
                minZoomLevel={5}
                style={{
                  textField: ['get', 'label'],
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: '#f8fafc',
                  textHaloColor: 'rgba(2,6,23,0.96)',
                  textHaloWidth: 1.2,
                  textOffset: [0, 1.25],
                  textAllowOverlap: false,
                  textOptional: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {skyScoreEnabled ? (
            <MapLibreGL.ShapeSource id="astro-sky-score-source" shape={skyScoreFc as any}>
              <MapLibreGL.FillLayer
                id="astro-sky-score-fill"
                style={{
                  fillColor: [
                    'match',
                    ['get', 'band'],
                    'good',
                    'rgba(52,211,153,1)',
                    'context',
                    'rgba(45,212,191,1)',
                    'rgba(148,163,184,1)',
                  ] as any,
                  fillOpacity: ['match', ['get', 'band'], 'good', 0.28 * skyScoreOpacity, 'context', 0.12 * skyScoreOpacity, 0.12] as any,
                }}
              />
              <MapLibreGL.LineLayer
                id="astro-sky-score-line"
                style={{
                  lineColor: 'rgba(167,243,208,0.92)',
                  lineWidth: 1.4,
                  lineOpacity: 0.72 * skyScoreOpacity,
                  lineDasharray: [2, 2],
                }}
              />
              <MapLibreGL.SymbolLayer
                id="astro-sky-score-label"
                minZoomLevel={4}
                style={{
                  textField: ['get', 'label'] as any,
                  textSize: 11,
                  textColor: '#d1fae5',
                  textHaloColor: 'rgba(2,6,23,0.95)',
                  textHaloWidth: 1.4,
                  textOffset: [0, 1.2],
                  textAllowOverlap: false,
                  textOptional: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {auroraProbEnabled || auroraOvalEnabled ? (
            <MapLibreGL.ShapeSource id="astro-aurora-source" shape={auroraFc as any}>
              {auroraProbEnabled ? (
                <MapLibreGL.FillLayer
                  id="astro-aurora-prob-fill"
                  filter={['!=', ['get', 'label'], 'Aurora oval'] as any}
                  style={{
                    fillColor: ['get', 'color'] as any,
                    fillOpacity: 0.13 * auroraProbOpacity,
                  }}
                />
              ) : null}
              {auroraOvalEnabled || auroraProbEnabled ? (
                <MapLibreGL.LineLayer
                  id="astro-aurora-line"
                  style={{
                    lineColor: ['get', 'color'] as any,
                    lineWidth: ['match', ['get', 'label'], 'Aurora oval', 2.6, 1.6] as any,
                    lineOpacity: (auroraOvalEnabled ? 0.82 * auroraOvalOpacity : 0.55 * auroraProbOpacity),
                    lineDasharray: [3, 2],
                  }}
                />
              ) : null}
              <MapLibreGL.SymbolLayer
                id="astro-aurora-label"
                minZoomLevel={3}
                style={{
                  textField: ['get', 'label'] as any,
                  textSize: 10,
                  textColor: '#e9d5ff',
                  textHaloColor: 'rgba(2,6,23,0.96)',
                  textHaloWidth: 1.4,
                  textAllowOverlap: false,
                  textOptional: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          <MarineMapLayers
            globalMarineAreasFc={globalMarineAreasFc}
            marineBuoysFc={marineBuoysFc}
            marineConditionsEnabled={marineConditionsEnabled}
            marineConditionsOpacity={marineConditionsOpacity}
            marineZonesFc={marineZonesFc}
            selectedGlobalMarineArea={selectedGlobalMarineArea}
            selectedGlobalMarineAreaFc={selectedGlobalMarineAreaFc}
            selectedMarineZone={selectedMarineZone}
            selectedMarineZoneFc={selectedMarineZoneFc}
            setSelectedMarineFeature={(feature) => {
              setMarineForecastPoint(null);
              setSelectedMarineFeature(feature);
            }}
            setSelectedWaterStationId={setSelectedWaterStationId}
            waterStationsEnabled={waterStationsEnabled}
            waterStationsGeojson={waterStationsGeojson}
            waterStationsOpacity={waterStationsOpacity}
            layerBudget={marineLayerBudget}
          />
          {aviationTurbEnabled ? (
            <MapLibreGL.ShapeSource
              id="aviation-turbulence-source"
              shape={aviationFiltered.turbulence as any}
              onPress={handleAviationFeaturePress}
            >
              <MapLibreGL.FillLayer
                id="aviation-turbulence-fill"
                style={{
                  fillColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#fb923c',
                    'Moderate',
                    '#f59e0b',
                    '#d97706',
                  ],
                  fillOpacity: Math.max(0.08, Math.min(0.5, aviationTurbOpacity * 0.32)),
                }}
              />
              <MapLibreGL.LineLayer
                id="aviation-turbulence-line"
                style={{
                  lineColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#fed7aa',
                    'Moderate',
                    '#fbbf24',
                    '#f59e0b',
                  ],
                  lineOpacity: Math.max(0.35, Math.min(1, aviationTurbOpacity)),
                  lineWidth: ['match', ['get', 'severityLabel'], 'Severe', 2.8, 2] as any,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-turbulence-label"
                style={{
                  textField: ['get', 'iconLabel'],
                  symbolPlacement: 'point',
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: ['get', 'iconTextColor'],
                  textHaloColor: ['get', 'iconBgColor'],
                  textHaloWidth: 8,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {aviationIceEnabled ? (
            <MapLibreGL.ShapeSource
              id="aviation-icing-source"
              shape={aviationFiltered.icing as any}
              onPress={handleAviationFeaturePress}
            >
              <MapLibreGL.FillLayer
                id="aviation-icing-fill"
                style={{
                  fillColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#0284c7',
                    'Moderate',
                    '#38bdf8',
                    '#0ea5e9',
                  ],
                  fillOpacity: Math.max(0.08, Math.min(0.46, aviationIceOpacity * 0.3)),
                }}
              />
              <MapLibreGL.LineLayer
                id="aviation-icing-line"
                style={{
                  lineColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#bae6fd',
                    'Moderate',
                    '#7dd3fc',
                    '#38bdf8',
                  ],
                  lineOpacity: Math.max(0.35, Math.min(1, aviationIceOpacity)),
                  lineWidth: ['match', ['get', 'severityLabel'], 'Severe', 2.8, 2] as any,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-icing-label"
                style={{
                  textField: ['get', 'iconLabel'],
                  symbolPlacement: 'point',
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: ['get', 'iconTextColor'],
                  textHaloColor: ['get', 'iconBgColor'],
                  textHaloWidth: 8,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {aviationSigmetEnabled ? (
            <MapLibreGL.ShapeSource
              id="aviation-sigmet-source"
              shape={aviationFiltered.advisories as any}
              onPress={handleAviationFeaturePress}
            >
              <MapLibreGL.LineLayer
                id="aviation-sigmet-line"
                style={{
                  lineColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#fecaca',
                    'Moderate',
                    '#f87171',
                    '#ef4444',
                  ],
                  lineOpacity: Math.max(0.35, Math.min(1, aviationSigmetOpacity)),
                  lineWidth: ['match', ['get', 'severityLabel'], 'Severe', 3.2, 2.4] as any,
                  lineDasharray: [2, 1.4],
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-sigmet-label"
                style={{
                  textField: ['get', 'iconLabel'],
                  symbolPlacement: 'point',
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: ['get', 'iconTextColor'],
                  textHaloColor: ['get', 'iconBgColor'],
                  textHaloWidth: 8,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {aviationCwaEnabled ? (
            <MapLibreGL.ShapeSource
              id="aviation-cwa-source"
              shape={aviationFiltered.centerWeather as any}
              onPress={handleAviationFeaturePress}
            >
              <MapLibreGL.LineLayer
                id="aviation-cwa-line"
                style={{
                  lineColor: [
                    'match',
                    ['get', 'severityLabel'],
                    'Severe',
                    '#fee2e2',
                    'Moderate',
                    '#fde68a',
                    '#facc15',
                  ],
                  lineOpacity: Math.max(0.35, Math.min(1, aviationCwaOpacity)),
                  lineWidth: ['match', ['get', 'severityLabel'], 'Severe', 2.8, 2] as any,
                  lineDasharray: [1.2, 1.2],
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-cwa-label"
                style={{
                  textField: ['get', 'iconLabel'],
                  symbolPlacement: 'point',
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: ['get', 'iconTextColor'],
                  textHaloColor: ['get', 'iconBgColor'],
                  textHaloWidth: 8,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {aviationPirepEnabled ? (
            <MapLibreGL.ShapeSource
              id="aviation-pirep-source"
              shape={aviationData.pireps as any}
              cluster
              clusterRadius={42}
              clusterMaxZoomLevel={8}
            >
              <MapLibreGL.CircleLayer
                id="aviation-pirep-clusters"
                filter={['has', 'point_count']}
                style={{
                  circleColor: 'rgba(14,165,233,0.28)',
                  circleStrokeColor: 'rgba(186,230,253,0.92)',
                  circleStrokeWidth: 1.2,
                  circleOpacity: Math.max(0.35, Math.min(1, aviationPirepOpacity)),
                  circleRadius: ['step', ['get', 'point_count'], 13, 25, 17, 75, 21, 200, 25],
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-pirep-cluster-count"
                filter={['has', 'point_count']}
                style={{
                  textField: ['to-string', ['get', 'point_count']],
                  textSize: 12,
                  textColor: '#e0f2fe',
                  textHaloColor: 'rgba(2,6,23,0.95)',
                  textHaloWidth: 1,
                }}
              />
              <MapLibreGL.CircleLayer
                id="aviation-pirep-points"
                filter={['!', ['has', 'point_count']]}
                style={{
                  circleColor: ['coalesce', ['get', 'iconBgColor'], '#e0f2fe'],
                  circleOpacity: Math.max(0.35, Math.min(1, aviationPirepOpacity)),
                  circleRadius: ['coalesce', ['get', 'iconRadius'], 7],
                  circleStrokeColor: ['coalesce', ['get', 'iconStrokeColor'], 'rgba(2,6,23,0.95)'],
                  circleStrokeWidth: ['coalesce', ['get', 'iconStrokeWidth'], 1.25],
                }}
              />
              <MapLibreGL.SymbolLayer
                id="aviation-pirep-label"
                filter={['!', ['has', 'point_count']]}
                style={{
                  textField: ['get', 'iconLabel'],
                  textSize: 9,
                  textFont: ['Open Sans Bold'],
                  textColor: ['coalesce', ['get', 'iconTextColor'], '#020617'],
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {lightningEnabled && lightningData.featureCount > 0 ? (
            <MapLibreGL.ShapeSource id="lightning-density-source" shape={lightningData.geojson as any}>
              <MapLibreGL.FillLayer
                id="lightning-density-fill"
                style={{
                  fillColor: ['coalesce', ['get', 'fillColor'], '#facc15'],
                  fillOpacity: Math.max(0.1, Math.min(0.62, lightningOpacity * 0.38)),
                }}
              />
              <MapLibreGL.LineLayer
                id="lightning-density-line"
                style={{
                  lineColor: ['coalesce', ['get', 'strokeColor'], '#facc15'],
                  lineOpacity: Math.max(0.28, Math.min(0.92, lightningOpacity * 0.9)),
                  lineWidth: 1.2,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalOutlookEnabled && tropicalOutlookData.outlooks.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-outlook-source" shape={tropicalOutlookData.outlooks as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.FillLayer
                id="tropical-outlook-fill"
                style={{
                  fillColor: [
                    'match',
                    ['get', 'omniStyleRank'],
                    3,
                    '#ef4444',
                    2,
                    '#f59e0b',
                    1,
                    '#facc15',
                    '#fde68a',
                  ] as any,
                  fillOpacity: Math.max(0.08, Math.min(0.26, tropicalOutlookOpacity * 0.2)),
                }}
              />
              <MapLibreGL.LineLayer
                id="tropical-outlook-line"
                style={{
                  lineColor: [
                    'match',
                    ['get', 'omniStyleRank'],
                    3,
                    '#fca5a5',
                    2,
                    '#fdba74',
                    1,
                    '#fde68a',
                    '#fef3c7',
                  ] as any,
                  lineOpacity: Math.max(0.55, Math.min(0.95, tropicalOutlookOpacity)),
                  lineWidth: 2.1,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="tropical-outlook-label"
                minZoomLevel={3}
                style={{
                  textField: ['coalesce', ['get', 'omniLabel'], 'Tropical development'],
                  symbolPlacement: 'point',
                  textSize: ['interpolate', ['linear'], ['zoom'], 3, 10, 6, 12, 10, 13] as any,
                  textFont: ['Open Sans Bold'],
                  textColor: '#f8fafc',
                  textHaloColor: '#020617',
                  textHaloWidth: 2,
                  textAllowOverlap: false,
                  textIgnorePlacement: false,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.windRadii.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-wind-radii-source" shape={tropicalData.windRadii as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.FillLayer
                id="tropical-wind-radii-fill"
                style={{
                  fillColor: ['match', ['to-string', ['get', 'radii']], '64', '#ef4444', '50', '#f59e0b', '#38bdf8'] as any,
                  fillOpacity: Math.max(0.05, Math.min(0.22, tropicalTracksOpacity * 0.16)),
                }}
              />
              <MapLibreGL.LineLayer
                id="tropical-wind-radii-line"
                style={{
                  lineColor: ['match', ['to-string', ['get', 'radii']], '64', '#fecaca', '50', '#fde68a', '#bae6fd'] as any,
                  lineOpacity: Math.max(0.26, Math.min(0.72, tropicalTracksOpacity * 0.65)),
                  lineWidth: 1.4,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.cones.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-cone-source" shape={tropicalData.cones as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.FillLayer
                id="tropical-cone-fill"
                style={{
                  fillColor: [
                    'case',
                    ['==', ['get', 'omniKind'], 'danger-area'],
                    '#f59e0b',
                    '#e0f2fe',
                  ] as any,
                  fillOpacity: [
                    'case',
                    ['==', ['get', 'omniKind'], 'danger-area'],
                    Math.max(0.06, Math.min(0.2, tropicalTracksOpacity * 0.14)),
                    Math.max(0.1, Math.min(0.34, tropicalTracksOpacity * 0.28)),
                  ] as any,
                }}
              />
              <MapLibreGL.LineLayer
                id="tropical-cone-line"
                style={{
                  lineColor: [
                    'case',
                    ['==', ['get', 'omniKind'], 'danger-area'],
                    '#fbbf24',
                    '#f8fafc',
                  ] as any,
                  lineOpacity: Math.max(0.55, Math.min(0.95, tropicalTracksOpacity)),
                  lineWidth: [
                    'case',
                    ['==', ['get', 'omniKind'], 'danger-area'],
                    1.6,
                    2.2,
                  ] as any,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="tropical-cone-label"
                style={{
                  textField: ['get', 'omniStormLabel'],
                  symbolPlacement: 'point',
                  textSize: 12,
                  textFont: ['Open Sans Bold'],
                  textColor: '#f8fafc',
                  textHaloColor: '#020617',
                  textHaloWidth: 2,
                  textAllowOverlap: false,
                  textIgnorePlacement: false,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.forecastTrack.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-forecast-track-source" shape={tropicalData.forecastTrack as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.LineLayer
                id="tropical-forecast-track-line"
                style={{
                  lineColor: '#ffffff',
                  lineOpacity: Math.max(0.65, Math.min(1, tropicalTracksOpacity)),
                  lineWidth: 3,
                  lineDasharray: [1.2, 1.1],
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.observedTrack.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-observed-track-source" shape={tropicalData.observedTrack as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.LineLayer
                id="tropical-observed-track-line"
                style={{
                  lineColor: '#38bdf8',
                  lineOpacity: Math.max(0.55, Math.min(0.9, tropicalTracksOpacity)),
                  lineWidth: 2.2,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.watches.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-watch-warning-source" shape={tropicalData.watches as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.LineLayer
                id="tropical-watch-warning-line"
                style={{
                  lineColor: ['case', ['in', 'Warning', ['coalesce', ['get', 'tcww'], '']], '#ef4444', ['in', 'Watch', ['coalesce', ['get', 'tcww'], '']], '#f59e0b', '#facc15'] as any,
                  lineOpacity: Math.max(0.6, Math.min(1, tropicalTracksOpacity)),
                  lineWidth: 4,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {tropicalTracksEnabled && tropicalData.forecastPoints.features.length ? (
            <MapLibreGL.ShapeSource id="tropical-forecast-points-source" shape={tropicalData.forecastPoints as any} onPress={handleTropicalFeaturePress}>
              <MapLibreGL.CircleLayer
                id="tropical-forecast-points-dot"
                style={{
                  circleColor: '#f8fafc',
                  circleOpacity: Math.max(0.75, Math.min(1, tropicalTracksOpacity)),
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 3.5, 8, 6.5, 12, 9] as any,
                  circleStrokeColor: '#0369a1',
                  circleStrokeWidth: 2,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="tropical-forecast-points-label"
                style={{
                  textField: ['coalesce', ['get', 'DATELBL'], ['get', 'VALIDTIME'], ''],
                  textSize: ['interpolate', ['linear'], ['zoom'], 4, 0, 6, 9, 10, 11] as any,
                  textFont: ['Open Sans Bold'],
                  textColor: '#e0f2fe',
                  textHaloColor: '#020617',
                  textHaloWidth: 2,
                  textOffset: [0, 1.35],
                  textAllowOverlap: false,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {fireRestrictionsEnabled ? (
            <MapLibreGL.ShapeSource id="fire-restrictions-source" shape={fireRestrictionsData.geojson as any}>
                <MapLibreGL.FillLayer
                  id="fire-restrictions-fill-other"
                  filter={['!=', ['get', 'agency'], 'USFS'] as any}
                  style={{
                  fillColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#dc2626',
                    'restrictions',
                    '#f59e0b',
                    'none',
                    '#16a34a',
                    '#6b7280',
                  ],
                    fillOpacity: [
                      'match',
                      ['get', 'status'],
                      'closure',
                      Math.max(0.26, Math.min(0.46, fireRestrictionsOpacity * 0.94)),
                      'restrictions',
                      Math.max(0.24, Math.min(0.42, fireRestrictionsOpacity * 0.9)),
                      'none',
                      Math.max(0.12, Math.min(0.22, fireRestrictionsOpacity * 0.48)),
                      Math.max(0.14, Math.min(0.24, fireRestrictionsOpacity * 0.54)),
                    ] as any,
                  }}
                />
              <MapLibreGL.FillLayer
                id="fire-restrictions-fill-usfs"
                filter={['==', ['get', 'agency'], 'USFS'] as any}
                style={{
                  fillColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#dc2626',
                    'restrictions',
                    '#f59e0b',
                    'none',
                    '#16a34a',
                    '#6b7280',
                  ],
                    fillOpacity: [
                      'match',
                      ['get', 'status'],
                      'closure',
                      Math.max(0.3, Math.min(0.52, fireRestrictionsOpacity * 1.04)),
                      'restrictions',
                      Math.max(0.28, Math.min(0.48, fireRestrictionsOpacity * 0.98)),
                      'none',
                      Math.max(0.16, Math.min(0.26, fireRestrictionsOpacity * 0.58)),
                      Math.max(0.18, Math.min(0.3, fireRestrictionsOpacity * 0.66)),
                    ] as any,
                  }}
                />
              <MapLibreGL.LineLayer
                id="fire-restrictions-line-other"
                filter={['!=', ['get', 'agency'], 'USFS'] as any}
                style={{
                  lineColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#fee2e2',
                    'restrictions',
                    '#fef3c7',
                    'none',
                    '#dcfce7',
                    '#f3f4f6',
                  ],
                  lineOpacity: Math.max(0.42, Math.min(0.88, fireRestrictionsOpacity * 0.95)),
                  lineWidth: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    2.2,
                    'restrictions',
                    2,
                    'none',
                    1.45,
                    1.6,
                  ] as any,
                }}
              />
              <MapLibreGL.LineLayer
                id="fire-restrictions-line-usfs"
                filter={['==', ['get', 'agency'], 'USFS'] as any}
                style={{
                  lineColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#fff1f2',
                    'restrictions',
                    '#fffbeb',
                    'none',
                    '#ecfdf5',
                    '#f9fafb',
                  ],
                  lineOpacity: Math.max(0.76, Math.min(1, fireRestrictionsOpacity * 1.6)),
                  lineWidth: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    3.2,
                    'restrictions',
                    2.9,
                    'none',
                    2.4,
                    2.6,
                  ] as any,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="fire-restrictions-label-usfs"
                filter={['==', ['get', 'agency'], 'USFS'] as any}
                minZoomLevel={4.8}
                style={{
                  textField: ['get', 'forestName'],
                  textSize: 10,
                  textFont: ['Open Sans Bold'],
                  textColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#fff1f2',
                    'restrictions',
                    '#fffbeb',
                    'none',
                    '#f0fdf4',
                    '#f9fafb',
                  ],
                  textHaloColor: 'rgba(2,6,23,0.96)',
                  textHaloWidth: 1.35,
                  textMaxWidth: 10,
                  textOptional: true,
                  textAllowOverlap: false,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="fire-restrictions-label-other"
                filter={['!=', ['get', 'agency'], 'USFS'] as any}
                minZoomLevel={5.2}
                style={{
                  textField: ['get', 'forestName'],
                  textSize: 9,
                  textFont: ['Open Sans Bold'],
                  textColor: [
                    'match',
                    ['get', 'status'],
                    'closure',
                    '#fff1f2',
                    'restrictions',
                    '#fffbeb',
                    'none',
                    '#f0fdf4',
                    '#f9fafb',
                  ],
                  textHaloColor: 'rgba(2,6,23,0.94)',
                  textHaloWidth: 1.15,
                  textMaxWidth: 10,
                  textOptional: true,
                  textAllowOverlap: false,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {wildfireSmokeEnabled ? (
            <MapLibreGL.ShapeSource id="wildfire-smoke-source" shape={wildfireData.smoke as any}>
              <MapLibreGL.FillLayer
                id="wildfire-smoke-fill"
                style={{
                  fillColor: ['coalesce', ['get', 'fillColor'], 'rgba(148,163,184,0.18)'],
                  fillOpacity: Math.max(0.08, Math.min(0.5, wildfireSmokeOpacity)),
                }}
              />
              <MapLibreGL.LineLayer
                id="wildfire-smoke-line"
                style={{
                  lineColor: ['coalesce', ['get', 'lineColor'], 'rgba(226,232,240,0.45)'],
                  lineOpacity: Math.max(0.2, Math.min(0.72, wildfireSmokeOpacity * 0.9)),
                  lineWidth: 1.4,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {wildfireEnabled ? (
            <MapLibreGL.ShapeSource
              id="wildfire-perimeter-source"
              shape={visibleWildfirePerimeters as any}
              onPress={handleWildfireFeaturePress}
              hitbox={{ width: 56, height: 56 }}
            >
              <MapLibreGL.FillLayer
                id="wildfire-perimeter-fill"
                style={{
                  fillColor: 'rgba(251,146,60,0.12)',
                  fillOpacity: 0.18,
                }}
              />
              <MapLibreGL.FillLayer
                id="wildfire-perimeter-hit-fill"
                style={{
                  fillColor: '#fb923c',
                  fillOpacity: 0.01,
                }}
              />
              <MapLibreGL.LineLayer
                id="wildfire-perimeter-line"
                style={{
                  lineColor: '#fb923c',
                  lineOpacity: 0.95,
                  lineWidth: 2.2,
                }}
              />
              <MapLibreGL.LineLayer
                id="wildfire-perimeter-hit-line"
                style={{
                  lineColor: '#fb923c',
                  lineOpacity: 0.01,
                  lineWidth: 24,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {wildfireEnabled || wildfireHotspotsEnabled ? (
            <MapLibreGL.ShapeSource
              id="wildfire-incident-source"
              shape={wildfireSymbolData as any}
              onPress={handleWildfireFeaturePress}
              hitbox={{ width: 72, height: 72 }}
            >
              <MapLibreGL.CircleLayer
                id="wildfire-incident-hit-target"
                minZoomLevel={2}
                style={{
                  circleColor: '#fb923c',
                  circleOpacity: 0.01,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 2, 20, 5, 28, 10, 38] as any,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="wildfire-incident-halo"
                minZoomLevel={2}
                style={{
                  circleColor: ['coalesce', ['get', 'markerHaloColor'], 'rgba(251,146,60,0.24)'],
                  circleOpacity: 0.95,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 2, 10, 5, 14, 10, 20] as any,
                  circleBlur: 0.45,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="wildfire-incident-circle"
                minZoomLevel={2}
                style={{
                  circleColor: ['coalesce', ['get', 'markerColor'], '#fb923c'],
                  circleOpacity: 0.95,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 2, 4.5, 5, 7, 10, 10] as any,
                  circleStrokeColor: ['coalesce', ['get', 'markerStrokeColor'], 'rgba(255,255,255,0.9)'],
                  circleStrokeWidth: ['coalesce', ['get', 'markerStrokeWidth'], 1.5],
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="wildfire-incident-center"
                minZoomLevel={2}
                style={{
                  circleColor: 'rgba(17,24,39,0.92)',
                  circleOpacity: 1,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 2, 2.6, 6, 3.8, 10, 5] as any,
                  circleStrokeColor: 'rgba(255,255,255,0.88)',
                  circleStrokeWidth: 0.8,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.SymbolLayer
                id="wildfire-incident-label"
                minZoomLevel={5.8}
                style={{
                  textField: ['case', ['==', ['get', 'showLabel'], true], ['get', 'incidentName'], ''],
                  textSize: 11,
                  textFont: ['Open Sans Bold'],
                  textColor: 'rgba(255,245,245,0.96)',
                  textHaloColor: 'rgba(2,6,23,0.98)',
                  textHaloWidth: 1.5,
                  textOffset: [0, 1.6],
                  textMaxWidth: 12,
                  textOptional: true,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

          {mapFavoriteLocations.length ? (
            <MapLibreGL.ShapeSource
              id="favorite-temperature-source"
              shape={favoriteTemperatureGeoJson as any}
              onPress={handleFavoriteTemperaturePress}
              hitbox={{ width: 56, height: 56 }}
            >
              <MapLibreGL.CircleLayer
                id="favorite-temperature-hit"
                style={{
                  circleColor: '#ffffff',
                  circleOpacity: 0.01,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 22, 7, 28, 11, 34] as any,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="favorite-temperature-halo"
                style={{
                  circleColor: ['get', 'circleColor'] as any,
                  circleOpacity: 0.22,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 17, 7, 22, 11, 27] as any,
                  circleBlur: 0.45,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.CircleLayer
                id="favorite-temperature-circle"
                style={{
                  circleColor: ['get', 'circleColor'] as any,
                  circleOpacity: 0.96,
                  circleRadius: ['interpolate', ['linear'], ['zoom'], 3, 13, 7, 17, 11, 21] as any,
                  circleStrokeColor: ['get', 'strokeColor'] as any,
                  circleStrokeWidth: ['get', 'strokeWidth'] as any,
                  circlePitchAlignment: 'map',
                }}
              />
              <MapLibreGL.SymbolLayer
                id="favorite-temperature-label"
                style={{
                  textField: ['get', 'tempText'],
                  textSize: ['interpolate', ['linear'], ['zoom'], 3, 10, 7, 12, 11, 14] as any,
                  textFont: ['Open Sans Bold'],
                  textColor: ['get', 'textColor'] as any,
                  textHaloColor: 'rgba(2,6,23,0.26)',
                  textHaloWidth: 0.6,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
              <MapLibreGL.SymbolLayer
                id="favorite-temperature-name"
                minZoomLevel={5.5}
                style={{
                  textField: ['get', 'name'],
                  textSize: ['interpolate', ['linear'], ['zoom'], 5.5, 9, 8, 10, 11, 11] as any,
                  textFont: ['Open Sans Bold'],
                  textColor: '#f8fafc',
                  textHaloColor: 'rgba(2,6,23,0.95)',
                  textHaloWidth: 1.35,
                  textOffset: [0, 1.85],
                  textMaxWidth: 10,
                  textOptional: true,
                  textAllowOverlap: false,
                }}
              />
            </MapLibreGL.ShapeSource>
          ) : null}

        </MapRenderer>

        <WindParticleOverlay
          enabled={windParticlesEnabled}
          geojson={windVectorLayer.geojson}
          height={viewportHeight}
          isFocused={isFocused}
          opacity={windParticlesOpacity}
          region={effectiveRegion}
          width={viewportWidth}
        />

        {animationRecordMode ? (
          <View pointerEvents="box-none" style={[styles.recordExitWrap, { top: 12 + insets.top }]}>
            <Pressable onPress={() => setAnimationRecordMode(false)} style={styles.recordExitButton}>
              <Text style={styles.recordExitText}>
                {animationExportStatus ??
                  (animationBufferStatus && animationBufferStatus.total > 0
                    ? `Buffered ${animationBufferStatus.ready}/${animationBufferStatus.total} / Exit`
                    : 'Exit record mode')}
              </Text>
            </Pressable>
            {animationExporting ? <Text style={styles.recordExportHint}>Building smooth MP4 in the background</Text> : null}
            {weatherPowerActive ? <Text style={styles.recordExportHint}>Data: WeatherPower</Text> : null}
          </View>
        ) : (
          <View pointerEvents="box-none" style={styles.topChrome}>
            {(weatherPowerActive || radarLoadMessage) && !showRadarInspector ? (
              <View pointerEvents="none" style={styles.radarSourceAttributionWrap}>
                <Glass style={styles.astroLegendCard}>
                  {weatherPowerActive ? <Text style={styles.restrictionLegendLabel}>Data: WeatherPower</Text> : null}
                  {rainfallStatusText ? <Text style={styles.restrictionLegendLabel}>{rainfallStatusText}</Text> : null}
                  {radarLoadMessage ? <Text accessibilityLiveRegion="polite" style={styles.restrictionLegendLabel}>{radarLoadMessage}</Text> : null}
                </Glass>
              </View>
            ) : null}
            <View style={styles.topChromeSpacer} />
            <View style={styles.quickActions}>
              <LayersButton count={activeOverlayCount} active={layersSheetOpen} onPress={() => setLayersSheetOpen(true)} />
              <LocationButton onPress={recenterToGps} />
              {showPhoneZoomButtons ? <ZoomButtons onZoomIn={() => handleMapZoomButton(1)} onZoomOut={() => handleMapZoomButton(-1)} /> : null}
            </View>
          </View>
        )}

        {animationExporting ? (
          <View pointerEvents="none" style={[styles.exportProgressWrap, { top: 96 + insets.top }]}>
            <Glass style={styles.exportProgressCard}>
              <View style={styles.exportProgressHeader}>
                <ActivityIndicator size="small" color="#67e8f9" />
                <Text style={styles.exportProgressTitle}>Saving animation in the background</Text>
                <Text style={styles.exportProgressPercent}>{animationExportPercent}%</Text>
              </View>
              <View style={styles.exportProgressTrack}>
                <View style={[styles.exportProgressFill, { width: `${animationExportPercent}%` }]} />
              </View>
              <Text style={styles.exportProgressHint}>
                {animationExportStatus ?? 'Preparing source frames'} · Keep using OMNIwx while this finishes.
              </Text>
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && showRadarInspector ? (
          <View style={[styles.legendWrap, styles.topLegendWrap]}>
            {weatherPowerActive || radarLoadMessage ? (
              <Glass style={styles.astroLegendCard}>
                {weatherPowerActive ? <Text style={styles.restrictionLegendLabel}>Data: WeatherPower</Text> : null}
                  {rainfallStatusText ? <Text style={styles.restrictionLegendLabel}>{rainfallStatusText}</Text> : null}
                {radarLoadMessage ? <Text accessibilityLiveRegion="polite" style={styles.restrictionLegendLabel}>{radarLoadMessage}</Text> : null}
              </Glass>
            ) : null}
            {stormScopeActive ? (
              <StormScopeController
                mode={stormScopeMode}
                hudMinimized={stationPanelCollapsed}
                consoleOpen={stormScopeConsoleOpen}
                onSetHudMinimized={setStationPanelCollapsed}
                onSetConsoleOpen={setStormScopeConsoleOpen}
                siteTitle={stormScopeSiteTitle}
                productLine={stormScopeProductLine}
                metadataLine={stormScopeMetadataLine}
                sourceLine={stationProductSourceLabel}
                healthLine={stormScopeHealthLine}
                loadingMessage={stormScopeLoadingMessage}
                warningMessage={stormScopeWarningMessage}
                stale={stormScopeIsStale}
                legendUnavailable={(weatherPowerActive || dualPolSelected) && !weatherPowerScale}
                weatherPowerScale={weatherPowerScale}
                legend={{
                  style: stormScopeNexradVisible ? radarProductMeta.legendStyle : 'reflectivity',
                  title: stormScopeNexradVisible ? radarProductMeta.legendTitle : 'Reflectivity',
                  leftLabel: stormScopeNexradVisible ? radarProductMeta.legendLeft : '5 dBZ',
                  midLabel: stormScopeNexradVisible ? radarProductMeta.legendMid : '40 dBZ',
                  rightLabel: stormScopeNexradVisible ? radarProductMeta.legendRight : '75+',
                  note: stormScopeNexradVisible ? radarProductMeta.legendNote : 'National mosaic reflectivity while zoomed out.',
                }}
                quickToggles={stormScopeQuickToggles}
                statusLabel={stormScopeStatusLabel}
                products={stormScopeProductOptions}
                radarSites={stormScopeRadarSites}
                onSelectProduct={(productId) => {
                  const nextProduct = productId as RadarProductId;
                  setPendingStationProduct(nextProduct);
                  setStationProduct(nextProduct);
                }}
                onExitStormScope={turnStormScopeOff}
                onOpenLearn={() => {
                  const topic = STATION_RADAR_PRODUCTS.find((item) => item.id === product)?.learnTopicId;
                  setLearnTopicId(topic ?? 'radar-base-reflectivity');
                  setLearnOpen(true);
                }}
                density={mapChromeDensity}
              />
            ) : (
              <Glass style={[styles.legendCard, styles.radarCompactCard, mapChromeDensity === 'ultraCompact' ? styles.radarCompactCardUltra : null]}>
                {radarViewActive ? (
                  <View style={styles.radarCompactHeader}>
                    <Pressable onPress={handleStormScopePress} style={[styles.radarCompactPill, stormMode ? styles.radarCompactPillActive : null]}>
                      <Text style={styles.radarCompactPillText} numberOfLines={1}>Storm Scope</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setRadarChooserOpen((current) => (current === 'source' ? null : 'source'))}
                      style={[styles.radarCompactPill, radarChooserOpen === 'source' ? styles.radarCompactPillActive : null]}
                    >
                      <Text style={styles.radarCompactPillText} numberOfLines={1}>National radar ▾</Text>
                    </Pressable>
                    {MRMS_RADAR_PREVIEW_ENABLED ? (
                      <Pressable
                        onPress={() => setRadarChooserOpen((current) => (current === 'product' ? null : 'product'))}
                        style={[styles.radarCompactPill, radarChooserOpen === 'product' ? styles.radarCompactPillActive : null]}
                      >
                        <Text style={styles.radarCompactPillText} numberOfLines={1}>{wideMrmsProductMeta.label} ▾</Text>
                      </Pressable>
                    ) : null}
                    <Text style={styles.radarDensityHint} numberOfLines={1}>{mapChromeDensity === 'comfortable' ? zoomLabel : mapChromeDensity}</Text>
                  </View>
                ) : null}
                {weatherPowerScale ?? selectedMrmsScale ? <WeatherPowerLegend scale={(weatherPowerScale ?? selectedMrmsScale)!} /> : weatherPowerMrmsActive ? (
                  <Text style={styles.restrictionLegendLabel}>{wideRadarLegendTitle} · Provider color scale unavailable</Text>
                ) : <RadarLegend
                  style="rainviewer"
                  title={wideRadarLegendTitle}
                  leftLabel={wideRadarLegendLeft}
                  midLabel={wideRadarLegendMid}
                  rightLabel={wideRadarLegendRight}
                  compact
                />}
                {radarChooserOpen === 'source' && MRMS_RADAR_PREVIEW_ENABLED ? (
                  <View style={styles.radarChooserPanel}>
                    <MiniToggle label="Smart" active={wideRadarProvider === 'auto'} onPress={() => { setWideRadarProvider('auto'); setRadarChooserOpen(null); }} />
                    <MiniToggle label="National" active={wideRadarProvider === 'mrms'} onPress={() => { setWideRadarProvider('mrms'); setRadarChooserOpen(null); }} />
                    <MiniToggle label="Backup" active={wideRadarProvider === 'rainviewer'} onPress={() => { setWideRadarProvider('rainviewer'); setRadarChooserOpen(null); }} />
                  </View>
                ) : null}
                {radarChooserOpen === 'product' && MRMS_RADAR_PREVIEW_ENABLED ? (
                  <View style={styles.radarChooserPanel}>
                    {MRMS_PRODUCT_OPTIONS.map((item) => (
                      <MiniToggle
                        key={item.id}
                        label={item.label}
                        active={item.id === 'MultiSensor_QPE_24H_Pass2' ? rainfallHours !== null : wideMrmsProduct === item.id}
                        onPress={() => {
                          setWideMrmsProduct(item.id);
                          if (wideRadarProvider === 'rainviewer') setWideRadarProvider('auto');
                          setRadarChooserOpen(null);
                        }}
                      />
                    ))}
                  </View>
                ) : null}
                {rainfallHours !== null ? (
                  <View style={styles.radarChooserPanel}>
                    <Text style={styles.restrictionLegendLabel}>Accumulation</Text>
                    {RAINFALL_PRODUCTS.map(item => <MiniToggle key={item.id} label={item.hours + 'h'} active={wideMrmsProduct === item.id} onPress={() => setWideMrmsProduct(item.id)} />)}
                  </View>
                ) : null}
                <Text style={styles.legendCardMeta}>
                  {activeRadarProvider === 'mrms'
                    ? ownedMrmsFrameCount > 0 && ownedMrmsHasTemplate
                      ? wideRadarProvider === 'auto'
                        ? `Auto radar is using ${weatherPowerMrmsActive ? 'WeatherPower MRMS' : 'MRMS'} ${wideMrmsProductMeta.title.toLowerCase()} (${radarCtl.mrmsTileDelivery ?? 'delivery unknown'}). RainViewer stays warm as the fallback.`
                        : `${wideMrmsProductMeta.note} Frames=${ownedMrmsFrameCount}; visible=${frameCount}; delivery=${radarCtl.mrmsTileDelivery ?? 'unknown'}.`
                      : radarCtl.mrmsError
                        ? `MRMS preview unavailable: ${radarCtl.mrmsError} | ownedFrames=${ownedMrmsFrameCount} | visible=${frameCount} | template=${ownedMrmsHasTemplate ? 'mrms' : 'missing'}`
                        : ownedMrmsFrameCount > 0
                          ? `MRMS is building tile templates. ownedFrames=${ownedMrmsFrameCount}; visible=${frameCount}.`
                          : 'MRMS preview unavailable: no frames are loaded yet.'
                    : wideRadarProvider === 'auto'
                      ? mrmsBetaCoverage
                        ? radarCtl.mrmsError
                          ? `RainViewer fallback is active; ${wideMrmsProductMeta.title} is not fresh yet.`
                          : `RainViewer fallback is active while ${wideMrmsProductMeta.title.toLowerCase()} warms up.`
                        : 'Outside MRMS beta coverage. RainViewer remains active here.'
                      : 'RainViewer colors vary slightly by provider frame. Turn on Storm Scope for a dedicated radar workspace.'}
                </Text>
                {weatherPowerMrmsActive && radarCtl.mrmsAttribution ? (
                  <Text style={styles.legendCardMeta}>{radarCtl.mrmsAttribution}</Text>
                ) : null}
              </Glass>
            )}
          </View>
        ) : null}

        {!animationRecordMode && showWildfireLegend ? (
          <View
            style={[
              styles.legendWrap,
              showRadarInspector ? styles.restrictionsLegendWrapWithRadar : styles.restrictionsLegendWrap,
            ]}
          >
            <Glass style={[styles.legendCard, styles.wildfireLegendCard]}>
              <View style={styles.wildfireLegendHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.legendCardTitle}>Wildfire legend</Text>
                  <Text style={styles.restrictionLegendTitle}>Boundaries first; priority dots fill gaps</Text>
                </View>
                <Pressable
                  onPress={() => setWildfireLegendExpanded((current) => !current)}
                  style={styles.legendCollapseButton}
                  hitSlop={8}
                >
                  <Text style={styles.legendCollapseText}>{wildfireLegendExpanded ? '-' : '+'}</Text>
                </Pressable>
              </View>
              <View style={styles.wildfireLegendInline}>
                <View style={styles.restrictionLegendRow}>
                  <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#fb923c', borderColor: '#fed7aa' }]} />
                  <Text style={styles.restrictionLegendLabel}>Perimeter</Text>
                </View>
                <View style={styles.restrictionLegendRow}>
                  <View style={[styles.wildfireLegendDot, { backgroundColor: '#fb923c', borderColor: '#fff7ed' }]} />
                  <Text style={styles.restrictionLegendLabel}>Incident dots</Text>
                </View>
                <View style={styles.restrictionLegendRow}>
                  <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#fbbf24', borderColor: '#fef3c7' }]} />
                  <Text style={styles.restrictionLegendLabel}>Smoke</Text>
                </View>
              </View>
              {wildfireLegendExpanded ? (
                <View style={styles.wildfireLegendExpandedBody}>
                  <View style={styles.wildfireSizeScale}>
                    <View style={styles.wildfireSizeItem}>
                      <View style={[styles.wildfireLegendDot, styles.wildfireDotUnknown, { backgroundColor: '#fda4af', borderColor: '#fff1f2' }]} />
                      <Text style={styles.restrictionLegendLabel}>Unknown acres</Text>
                    </View>
                    <View style={styles.wildfireSizeItem}>
                      <View style={[styles.wildfireLegendDot, styles.wildfireDotSmall, { backgroundColor: '#fdba74', borderColor: '#fffbeb' }]} />
                      <Text style={styles.restrictionLegendLabel}>Under 1k</Text>
                    </View>
                    <View style={styles.wildfireSizeItem}>
                      <View style={[styles.wildfireLegendDot, styles.wildfireDotMedium, { backgroundColor: '#fb923c', borderColor: '#fff7ed' }]} />
                      <Text style={styles.restrictionLegendLabel}>1k+</Text>
                    </View>
                    <View style={styles.wildfireSizeItem}>
                      <View style={[styles.wildfireLegendDot, styles.wildfireDotLarge, { backgroundColor: '#ea580c', borderColor: '#fff7ed' }]} />
                      <Text style={styles.restrictionLegendLabel}>10k+</Text>
                    </View>
                    <View style={styles.wildfireSizeItem}>
                      <View style={[styles.wildfireLegendDot, styles.wildfireDotHuge, { backgroundColor: '#dc2626', borderColor: '#fff1f2' }]} />
                      <Text style={styles.restrictionLegendLabel}>50k+</Text>
                    </View>
                  </View>
                  <Text style={styles.wildfireLegendNote}>
                    Official perimeters are shown when published. Low-confidence local agency records stay hidden until close zoom so active fire boundaries stay readable.
                  </Text>
                </View>
              ) : null}
            </Glass>
          </View>
        ) : !animationRecordMode && fireRestrictionsEnabled ? (
          <View
            style={[
              styles.legendWrap,
              showRadarInspector ? styles.restrictionsLegendWrapWithRadar : styles.restrictionsLegendWrap,
            ]}
          >
            <Glass style={styles.legendCard}>
              <View style={styles.restrictionLegend}>
                <Text style={styles.legendCardTitle}>Restrictions</Text>
                <Text style={styles.restrictionLegendTitle}>USFS, BLM, and Minnesota DNR status</Text>
                <View style={styles.restrictionLegendGrid}>
                  <View style={styles.restrictionLegendItem}>
                    <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#16a34a', borderColor: '#dcfce7' }]} />
                    <Text style={styles.restrictionLegendLabel}>No active restrictions listed</Text>
                  </View>
                  <View style={styles.restrictionLegendItem}>
                    <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#f59e0b', borderColor: '#fef3c7' }]} />
                    <Text style={styles.restrictionLegendLabel}>Restrictions in effect</Text>
                  </View>
                  <View style={styles.restrictionLegendItem}>
                    <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#dc2626', borderColor: '#fee2e2' }]} />
                    <Text style={styles.restrictionLegendLabel}>Closure</Text>
                  </View>
                  <View style={styles.restrictionLegendItem}>
                    <View style={[styles.restrictionLegendSwatch, { backgroundColor: '#6b7280', borderColor: '#f3f4f6' }]} />
                    <Text style={styles.restrictionLegendLabel}>Unknown or unavailable</Text>
                  </View>
                </View>
              </View>
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && astronomyModeActive ? (
          <>
            <View pointerEvents="none" style={[styles.astroLegendWrap, { top: 12 + insets.top }]}>
              <Glass style={styles.astroLegendCard}>
                <View style={styles.astroLegendRow}>
                  <Text style={styles.astroLegendEdge}>WORST</Text>
                  <View style={styles.astroLegendSwatches}>
                    {SKY_LEGEND_SWATCHES.map((color, index) => (
                      <View key={`maps-sky-legend-${index}`} style={[styles.astroLegendSwatch, { backgroundColor: color }]} />
                    ))}
                  </View>
                  <Text style={styles.astroLegendBest}>BEST</Text>
                </View>
              </Glass>
            </View>

            <BottomLauncherSheet
              collapsed={!astroDrawerExpanded}
              onCollapsedChange={(collapsed) => setAstroDrawerExpanded(!collapsed)}
              bottomOffset={12 + insets.bottom}
              collapsedLabel="SKY DETAILS"
              expandedLabel="HIDE DETAILS"
              collapsedContent={
                <View style={{ gap: 4 }}>
                  <View style={styles.astroDrawerHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.astroDrawerTitle}>Sky {astroEstimatedScore ?? '—'}</Text>
                      <Text style={styles.astroDrawerSubtitle} numberOfLines={1}>
                        {skyScoreLabel(astroEstimatedScore)} / {formatAstroHourLabel(astroHourOffset)}
                      </Text>
                    </View>
                    <View style={styles.astroScorePill}>
                      <Text style={styles.astroScorePillText}>Aurora: see context</Text>
                    </View>
                  </View>
                  <Text style={styles.astroDrawerSummary} numberOfLines={2}>
                    {skyScoreSentence(astroEstimatedScore, astroAuroraVisibility)}
                  </Text>
                </View>
              }
              expandedHeader={
                <View style={{ gap: 8 }}>
                  <View style={styles.astroDrawerHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.astroDrawerTitle}>Sky {astroEstimatedScore}</Text>
                      <Text style={styles.astroDrawerSubtitle} numberOfLines={2}>
                        {skyScoreLabel(astroEstimatedScore)} / {formatAstroHourLabel(astroHourOffset)}
                      </Text>
                    </View>
                    <View style={styles.astroScorePill}>
                      <Text style={styles.astroScorePillText}>{astroAuroraVisibility}% aurora</Text>
                    </View>
                  </View>
                  <Text style={styles.astroDrawerSummary} numberOfLines={3}>
                    {skyScoreSentence(astroEstimatedScore, astroAuroraVisibility)}
                  </Text>
                </View>
              }
            >
              <View style={styles.astroControlRow}>
                <MiniToggle
                  label="Sky"
                  active={skyScoreEnabled}
                  onPress={() => dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'astro.skyScore', enabled: !skyScoreEnabled })}
                />
                <MiniToggle
                  label="Aurora"
                  active={auroraProbEnabled}
                  onPress={() => dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'space.aurora.prob', enabled: !auroraProbEnabled })}
                />
                <MiniToggle
                  label="Aurora oval"
                  active={auroraOvalEnabled}
                  onPress={() => dispatch({ type: 'SET_LAYER_ENABLED', layerId: 'space.aurora.oval', enabled: !auroraOvalEnabled })}
                />
              </View>
              <View style={styles.astroDrawerBody}>
                <View style={styles.astroForecastHeader}>
                  <Text style={styles.astroForecastLabel}>Forecast: {formatAstroHourLabel(astroHourOffset)}</Text>
                  <Text style={styles.astroForecastRange}>0-24h</Text>
                </View>
                <View style={styles.astroStepperRow}>
                  <Pressable
                    onPress={() => setAstroHourOffset((value) => clampNumber(value - 1, 0, 24))}
                    style={styles.astroStepButton}
                  >
                    <Text style={styles.astroStepText}>-</Text>
                  </Pressable>
                  <View style={styles.astroStepTrack}>
                    <View style={[styles.astroStepFill, { width: `${(astroHourOffset / 24) * 100}%` }]} />
                  </View>
                  <Pressable
                    onPress={() => setAstroHourOffset((value) => clampNumber(value + 1, 0, 24))}
                    style={styles.astroStepButton}
                  >
                    <Text style={styles.astroStepText}>+</Text>
                  </Pressable>
                </View>

                <View style={styles.astroMetricGrid}>
                  <AstroMetric label="Quality" value={skyScoreLabel(astroEstimatedScore)} />
                  <AstroMetric label="SkyScore" value={astroEstimatedScore == null ? 'Unavailable' : String(astroEstimatedScore)} />
                  <AstroMetric label="Aurora vis" value={'Not estimated'} />
                  <AstroMetric label="Center" value={`${skyOverlayAnchor.lat.toFixed(2)}, ${skyOverlayAnchor.lon.toFixed(2)}`} />
                </View>
              </View>
            </BottomLauncherSheet>
          </>
        ) : null}

        {!animationRecordMode && aviationModeActive ? (
          <>
            <AviationStatusStrip
              loading={aviationData.loading}
              error={aviationData.error}
              updatedAt={aviationData.updatedAt}
              validFrom={selectedAviationValidTime.toISOString()}
              validTo={aviationTimeSummary.expiresTime}
            />
            <AviationAltitudeSelector
              selectedAltitudeFt={selectedAviationAltitudeFt}
              showUnknownAltitude={showUnknownAviationAltitude}
              onSelectAltitude={setSelectedAviationAltitudeFt}
              onToggleUnknown={() => setShowUnknownAviationAltitude((value) => !value)}
            />
            <AviationMapControls
              selectedProducts={selectedAviationProducts}
              selectedHazards={selectedAviationHazards}
              validTimes={aviationAvailableTimes}
              selectedValidTime={selectedAviationValidTime}
              onToggleProduct={(value) =>
                setSelectedAviationProducts((current) => toggleFilterValue(current, value))
              }
              onToggleHazard={(value) =>
                setSelectedAviationHazards((current) => toggleFilterValue(current, value))
              }
              onSelectValidTime={setSelectedAviationValidTime}
              bottomOffset={16 + insets.bottom}
            />
            <AviationFeatureInspector
              feature={selectedAviationFeature}
              onClose={() => setSelectedAviationFeature(null)}
            />
          </>
        ) : null}

        {showMapModeRail || showAnyTimeline ? (
          <BottomDock
            center={
              <View style={styles.timelineStack}>
                {showMapModeRail ? (
                  <MapInteractionRail
                    mode={mapInteractionMode}
                    radarActive={radarEnabled}
                    onSelect={selectMapInteractionMode}
                  />
                ) : null}
                {showActiveTimeline ? (
                  <Glass style={styles.timelineDock}>
                  {(radarEnabled || animatedSatelliteEnabled) && timelineDockExpanded ? (
                    <View style={styles.satelliteLoopControls}>
                      <Text style={styles.satelliteLoopLabel}>{rainfallTimeline ? 'Recent analyses' : radarEnabled ? 'Range' : 'Loop'}</Text>
                      <View style={styles.satelliteLoopChips}>
                        {timelineHourOptions.map((hours) => {
                          const active = timelineLoopHours === hours;
                          return (
                            <Pressable
                              key={hours}
                              onPress={() => {
                                setRadarLoopHours(hours);
                                if (animatedSatelliteEnabled) setSatelliteLoopHours(hours);
                              }}
                              style={[styles.satelliteLoopChip, active ? styles.satelliteLoopChipActive : null]}
                            >
                              <Text
                                style={[
                                  styles.satelliteLoopChipText,
                                  active ? styles.satelliteLoopChipTextActive : null,
                                ]}
                              >
                                {hours}h
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <Text style={styles.satelliteLoopMeta}>
                        {radarEnabled
                          ? radarTimelineMeta
                          : `${satelliteFrameCount} frames${
                              goesTrueColorEnabled
                                ? trueColorUsingCatalog
                                  ? ' / catalog'
                                  : trueColorFrameStatus === 'loading'
                                    ? ' / loading'
                                    : ' / unavailable'
                                : goesEastIrEnabled
                                  ? infraredUsingCatalog
                                    ? ' / catalog'
                                    : infraredFrameStatus === 'loading'
                                      ? ' / loading'
                                      : ' / fallback'
                                  : ''
                            }`}
                      </Text>
                    </View>
                  ) : null}
                  {satelliteLoadStatus ? (
                    <View style={styles.satelliteLoadPanel}>
                      <View style={styles.satelliteLoadHeader}>
                        {satelliteLoadStatus.loading ? (
                          <ActivityIndicator size="small" color="#7dd3fc" />
                        ) : null}
                        <Text style={styles.satelliteLoadTitle} numberOfLines={1}>
                          {satelliteLoadStatus.title}
                        </Text>
                        <Text style={styles.satelliteLoadPct}>
                          {Math.round(satelliteLoadStatus.percent * 100)}%
                        </Text>
                      </View>
                      <View style={styles.satelliteLoadTrack}>
                        <View
                          style={[
                            styles.satelliteLoadFill,
                            { width: `${Math.round(satelliteLoadStatus.percent * 100)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.satelliteLoadDetail} numberOfLines={2}>
                        {satelliteLoadStatus.detail}
                      </Text>
                    </View>
                  ) : null}
                  <TimelineScrubber
                    frameIndex={timelineFrameIndex}
                    playing={timelinePlaying}
                    playbackRate={playbackRate}
                    frames={timelineFrames as any}
                    modeLabel={atmosphericTimelineActive ? 'Atmospheric loop' : radarEnabled ? 'Radar loop' : 'Satellite loop'}
                    onRecord={handleAnimationRecordPress}
                    recordBusy={animationExporting}
                    recordDisabled={animationExporting || animationExportFrames.length < 2}
                    density={mapChromeDensity}
                    expanded={timelineDockExpanded}
                    onToggleExpanded={toggleTimelineDock}
                    onSetFrame={(frameIndex) => {
                      if (atmosphericTimelineActive) {
                        const targetIso = timelineFrames[clampIndex(frameIndex, timelineFrames.length)]?.iso ?? null;
                        setAtmosphericFrameByIso(targetIso);
                        return;
                      }

                      if (radarEnabled) {
                        dispatch({ type: 'SET_RADAR_FRAME', frameIndex: clampIndex(frameIndex, frameCount) });
                        return;
                      }

                      setSatelliteFrameIndex(clampIndex(frameIndex, satelliteFrameCount));
                    }}
                    onSetPlaying={(playing) => {
                      if (radarEnabled) {
                        if (playing && frameCount < 2) {
                          dispatch({ type: 'SET_RADAR_PLAYING', playing: false });
                          return;
                        }

                        dispatch({ type: 'SET_RADAR_PLAYING', playing });
                        return;
                      }

                      if (playing && satelliteFrameCount < 2) {
                        setSatellitePlaying(false);
                        return;
                      }

                      setSatellitePlaying(playing);
                    }}
                    onSetPlaybackRate={(nextRate) => {
                      dispatch({ type: 'SET_RADAR_PLAYBACK_RATE', playbackRate: nextRate });
                    }}
                  />
                  </Glass>
                ) : null}
                {marineForecastTimelineActive ? (
                  <Glass style={styles.timelineDock}>
                    <MarineForecastTimeline
                      contract={MARINE_OUTLOOK_PREVIEW_FIXTURE}
                      frameIndex={marineForecastFrameIndex}
                      playing={marineForecastPlaying}
                      expanded={marineForecastTimelineExpanded}
                      onSetFrame={(frameIndex) => {
                        setMarineForecastFrameIndex(Math.max(0, Math.min(marineForecastTimelineFrames.length - 1, frameIndex)));
                      }}
                      onSetPlaying={setMarineForecastPlaying}
                      onToggleExpanded={() => setMarineForecastTimelineExpanded((expanded) => !expanded)}
                    />
                  </Glass>
                ) : null}
              </View>
            }
          />
        ) : null}

        {!animationRecordMode && marineForecastPreviewEnabled && state.viewId === 'mariner' && marineForecastPoint ? (
          <BottomLauncherSheet
            collapsed={marineForecastInspectorCollapsed}
            onCollapsedChange={setMarineForecastInspectorCollapsed}
            collapsedHeight={112}
            expandedHeightRatio={0.62}
            bottomOffset={dockBottom + DOCK_ESTIMATED_HEIGHT + 12}
            collapsedLabel="POINT FORECAST"
            expandedLabel="COLLAPSE"
            collapsedContent={
              <View style={styles.marinePointCollapsed}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.marineDetailEyebrow}>MARINE POINT FORECAST</Text>
                  <Text style={styles.marinePointCollapsedTitle} numberOfLines={1}>
                    {marineForecastPoint.status === 'available' ? 'Selected forecast point' : 'Forecast unavailable'}
                  </Text>
                </View>
                <Text style={styles.marinePointCollapsedMeta}>
                  {marineForecastPoint.gridDistanceKm == null ? 'No grid' : `${marineForecastPoint.gridDistanceKm.toFixed(1)} km from grid`}
                </Text>
              </View>
            }
          >
            <MarinePointForecastInspector
              selection={marineForecastPoint}
              forecast={MARINE_OUTLOOK_PREVIEW_FIXTURE}
              frameIndex={marineForecastFrameIndex}
              onSetFrame={(frameIndex) => setMarineForecastFrameIndex(Math.max(0, Math.min(marineForecastTimelineFrames.length - 1, frameIndex)))}
              onClose={() => setMarineForecastPoint(null)}
            />
          </BottomLauncherSheet>
        ) : null}

        {!animationRecordMode && showFireDetailPanel ? (
          <View pointerEvents="box-none" style={[styles.fireDetailWrap, { bottom: 24 + insets.bottom }]}>
            <Glass style={styles.fireDetailCard}>
              <View style={styles.fireDetailHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.fireDetailEyebrow}>{selectedWildfire ? 'ACTIVE WILDFIRE' : 'FIRE RESTRICTIONS'}</Text>
                  <Text style={styles.fireDetailTitle} numberOfLines={2}>
                    {wildfireDetailLoading
                      ? 'Loading incident details'
                      : selectedWildfire?.incidentName ??
                        wildfireForestLabel ??
                        (wildfireFireContext.loading ? 'Checking nearby restrictions' : 'No unit selected')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setSelectedWildfire(null);
                    setSelectedRestrictionPoint(null);
                  }}
                  style={styles.fireDetailClose}
                >
                  <Text style={styles.fireDetailCloseText}>Close</Text>
                </Pressable>
              </View>

              {wildfireDetailLoading ? (
                <Text style={styles.fireDetailMeta}>Looking up the nearest current wildfire incident.</Text>
              ) : selectedWildfire ? (
                <>
                  <View style={styles.fireDetailPills}>
                    <HudBadge label={selectedWildfire.isHotspot ? 'Thermal detection' : 'Active'} strong />
                    {selectedWildfireSmokeBands.map((band) => (
                      <HudBadge key={band} label={band} />
                    ))}
                    {!selectedWildfire.isHotspot && wildfireRestrictionInEffect ? <HudBadge label="Restrictions in effect" /> : null}
                    {selectedWildfire.isHotspot && selectedWildfire.confidence != null ? (
                      <HudBadge label={`${Math.round(selectedWildfire.confidence)}% confidence`} />
                    ) : null}
                    {selectedWildfire.percentContained != null ? (
                      <HudBadge label={`${Math.round(selectedWildfire.percentContained)}% contained`} />
                    ) : null}
                    {selectedWildfire.acres != null ? (
                      <HudBadge label={`${Math.round(selectedWildfire.acres).toLocaleString()} acres`} />
                    ) : null}
                  </View>

                  <Text style={styles.fireDetailMeta}>
                    {selectedWildfire.source ? `${selectedWildfire.source}` : 'NIFC / WFIGS'} • {formatWildfireUpdated(selectedWildfire.updatedAt)}
                  </Text>
                  <Text style={styles.fireDetailMeta}>
                    {[selectedWildfire.city, selectedWildfire.county, selectedWildfire.state].filter(Boolean).join(', ') || 'Location details pending'}
                  </Text>
                  {wildfireForestLabel ? (
                    <Text style={styles.fireDetailMeta}>Nearby forest unit: {wildfireForestLabel}</Text>
                  ) : null}

                  <View style={styles.fireDetailRows}>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>{selectedWildfire.isHotspot ? 'Confidence' : 'Containment'}</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedWildfire.isHotspot
                          ? selectedWildfire.confidence != null
                            ? `${Math.round(selectedWildfire.confidence)}%`
                            : 'Pending'
                          : selectedWildfire.percentContained != null
                            ? `${Math.round(selectedWildfire.percentContained)}%`
                            : 'Pending'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>{selectedWildfire.isHotspot ? 'Fire radiative power' : 'Estimated size'}</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedWildfire.isHotspot
                          ? selectedWildfire.frp != null
                            ? `${selectedWildfire.frp.toFixed(1)} MW`
                            : 'Pending'
                          : selectedWildfire.acres != null
                            ? `${Math.round(selectedWildfire.acres).toLocaleString()} acres`
                            : 'Pending'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Reported by</Text>
                      <Text style={styles.fireDetailValue}>{selectedWildfire.source ?? (selectedWildfire.isHotspot ? 'NASA FIRMS' : 'NIFC / WFIGS')}</Text>
                    </View>
                    {!selectedWildfire.isHotspot ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Fire restrictions</Text>
                        <Text style={styles.fireDetailValue}>
                          {wildfireRestrictionSummary ??
                            (wildfireRestrictionSupported ? 'No active restrictions listed' : 'Restrictions unavailable')}
                        </Text>
                      </View>
                    ) : null}
                    {wildfireFireWeatherSummary ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Fire weather</Text>
                        <Text style={styles.fireDetailValue}>{wildfireFireWeatherSummary}</Text>
                      </View>
                    ) : null}
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Geometry source</Text>
                      <Text style={styles.fireDetailValue} numberOfLines={1}>
                        {selectedWildfire.geometrySource ?? 'Current perimeter feed'}
                      </Text>
                    </View>
                  </View>
                </>
              ) : wildfireFireContext.loading ? (
                <Text style={styles.fireDetailMeta}>Checking the nearest administrative unit for current restrictions.</Text>
              ) : wildfireFireContext.data ? (
                <>
                  <View style={styles.fireDetailPills}>
                    {wildfireRestrictionInEffect ? <HudBadge label="Restrictions in effect" strong /> : <HudBadge label="No active restrictions listed" strong />}
                    {wildfireRestrictionSupported ? <HudBadge label="Agency source" /> : <HudBadge label="Status uncertain" />}
                  </View>

                  {wildfireForestLabel ? (
                    <Text style={styles.fireDetailMeta}>Nearby forest unit: {wildfireForestLabel}</Text>
                  ) : null}
                  <Text style={styles.fireDetailMeta}>
                    {wildfireRestrictionSummary ??
                      (wildfireRestrictionSupported ? 'No active restrictions listed.' : 'Restriction status unavailable.')}
                  </Text>

                  <View style={styles.fireDetailRows}>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Restriction status</Text>
                      <Text style={styles.fireDetailValue}>
                        {wildfireRestrictionInEffect
                          ? 'Restrictions in effect'
                          : wildfireRestrictionSupported
                            ? 'No active restrictions listed'
                            : 'Unknown'}
                      </Text>
                    </View>
                    {wildfireRestrictionOrder ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Order</Text>
                        <Text style={styles.fireDetailValue}>{wildfireRestrictionOrder}</Text>
                      </View>
                    ) : null}
                    {wildfireRestrictionStartDate ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Start date</Text>
                        <Text style={styles.fireDetailValue}>{wildfireRestrictionStartDate}</Text>
                      </View>
                    ) : null}
                    {wildfireFireWeatherSummary ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Fire weather</Text>
                        <Text style={styles.fireDetailValue}>{wildfireFireWeatherSummary}</Text>
                      </View>
                    ) : null}
                    {wildfireRestrictionSourceUrl ? (
                      <View style={styles.fireDetailRow}>
                        <Text style={styles.fireDetailLabel}>Source</Text>
                        <Text style={styles.fireDetailValue} numberOfLines={1}>
                          Forest Service order
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : wildfireFireContext.error ? (
                <Text style={styles.fireDetailMeta}>{wildfireFireContext.error}</Text>
              ) : (
                <Text style={styles.fireDetailMeta}>Tap the map to inspect current restrictions for the nearest forest unit.</Text>
              )}
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && marineConditionsEnabled && (selectedMarineBuoy || selectedMarineZone || selectedGlobalMarineArea) ? (
          <View pointerEvents="box-none" style={[styles.alertDetailWrap, { bottom: 24 + insets.bottom }]}>
            <Glass style={styles.alertDetailCard}>
              <View style={styles.fireDetailHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.marineDetailEyebrow}>
                    {selectedMarineBuoy ? 'MARINE BUOY' : selectedMarineZone ? 'MARINE ZONE' : 'HIGH SEAS AREA'}
                  </Text>
                  <Text style={styles.fireDetailTitle} numberOfLines={2}>
                    {selectedMarineBuoy?.name ?? selectedMarineZone?.name ?? selectedGlobalMarineArea?.name ?? selectedMarineFeature?.id}
                  </Text>
                </View>
                <Pressable onPress={() => setSelectedMarineFeature(null)} style={styles.fireDetailClose}>
                  <Text style={styles.fireDetailCloseText}>Close</Text>
                </Pressable>
              </View>

              {selectedMarineBuoy ? (
                <>
                  <View style={styles.fireDetailPills}>
                    <HudBadge label={selectedMarineBuoy.id} strong />
                    {selectedMarineBuoy.waveHeightM != null ? (
                      <HudBadge label={`${Math.round(selectedMarineBuoy.waveHeightM * 3.28084)} ft waves`} />
                    ) : null}
                    {selectedMarineBuoy.windSpeedKts != null ? (
                      <HudBadge label={`${Math.round(selectedMarineBuoy.windSpeedKts)} kt wind`} />
                    ) : null}
                  </View>

                  <Text style={styles.fireDetailMeta}>{formatMarineUpdated(selectedMarineBuoy.updatedAt)}</Text>

                  <View style={styles.fireDetailRows}>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Wave height</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedMarineBuoy.waveHeightM != null
                          ? `${(selectedMarineBuoy.waveHeightM * 3.28084).toFixed(1)} ft`
                          : 'Unavailable'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Wind / gust</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedMarineBuoy.windSpeedKts != null
                          ? `${Math.round(selectedMarineBuoy.windSpeedKts)} kt${
                              selectedMarineBuoy.windGustKts != null ? ` / ${Math.round(selectedMarineBuoy.windGustKts)} kt` : ''
                            }`
                          : 'Unavailable'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Water temp</Text>
                      <Text style={styles.fireDetailValue}>
                        {formatMarineWaterTemp(selectedMarineBuoy.waterTempC, tempUnit)}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Position</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedMarineBuoy.lat.toFixed(2)}, {selectedMarineBuoy.lon.toFixed(2)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.marineDetailActionRow}>
                    <Pressable
                      style={[styles.fireDetailClose, styles.marineDetailPrimary]}
                      onPress={() =>
                        router.push({
                          pathname: '/buoy/[buoyId]',
                          params: {
                            buoyId: selectedMarineBuoy.id,
                            name: selectedMarineBuoy.name ?? selectedMarineBuoy.id,
                          },
                        } as any)
                      }
                    >
                      <Text style={styles.fireDetailCloseText}>Open buoy</Text>
                    </Pressable>
                  </View>
                </>
              ) : selectedMarineZone ? (
                <>
                  <View style={styles.fireDetailPills}>
                    <HudBadge label={selectedMarineZone.id} strong />
                    {selectedMarineZone.wfo ? <HudBadge label={`WFO ${selectedMarineZone.wfo}`} /> : null}
                  </View>

                  <Text style={styles.fireDetailMeta}>
                    Tap Forecast to open the existing zone forecast detail for this marine polygon.
                  </Text>

                  <View style={styles.fireDetailRows}>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Zone</Text>
                      <Text style={styles.fireDetailValue}>{selectedMarineZone.id}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Office</Text>
                      <Text style={styles.fireDetailValue}>{selectedMarineZone.wfo ?? 'Marine office'}</Text>
                    </View>
                  </View>

                  <View style={styles.marineDetailActionRow}>
                    <Pressable
                      style={[styles.fireDetailClose, styles.marineDetailPrimary]}
                      onPress={() =>
                        router.push({
                          pathname: '/nautical/zone/[zoneId]',
                          params: {
                            zoneId: selectedMarineZone.id,
                            name: selectedMarineZone.name,
                            wfo: selectedMarineZone.wfo ?? '',
                            lat: Number.isFinite(selectedMarineFeature?.lat)
                              ? String(selectedMarineFeature?.lat)
                              : Number.isFinite(selectedMarineZone.centroid?.latitude)
                              ? String(selectedMarineZone.centroid.latitude)
                              : undefined,
                            lon: Number.isFinite(selectedMarineFeature?.lon)
                              ? String(selectedMarineFeature?.lon)
                              : Number.isFinite(selectedMarineZone.centroid?.longitude)
                              ? String(selectedMarineZone.centroid.longitude)
                              : undefined,
                          },
                        } as any)
                      }
                    >
                      <Text style={styles.fireDetailCloseText}>Forecast</Text>
                    </Pressable>
                  </View>
                </>
              ) : selectedGlobalMarineArea ? (
                <>
                  <View style={styles.fireDetailPills}>
                    <HudBadge label={selectedGlobalMarineArea.id.toUpperCase()} strong />
                    <HudBadge
                      label={
                        selectedGlobalMarineArea.precision === 'official'
                          ? 'Official NWS boundary'
                          : selectedGlobalMarineArea.precision === 'curated'
                            ? 'Curated boundary'
                            : 'METAREA context'
                      }
                    />
                    {selectedGlobalMarineOfficialForecast?.status === 'ok' ? <HudBadge label="Official bulletin" /> : null}
                    {selectedGlobalMarineOfficialForecast?.hazards.slice(0, 2).map((hazard) => (
                      <HudBadge key={hazard.key} label={hazard.label} />
                    ))}
                    <HudBadge label="Model point data" />
                  </View>

                  <Text style={styles.fireDetailMeta}>
                    {selectedGlobalMarineOfficialForecast?.status === 'ok'
                      ? selectedGlobalMarineOfficialForecast.sourceLabel
                      : selectedGlobalMarineArea.sourceLabel}
                    . Model conditions are sampled from Open-Meteo Marine near the area center.
                  </Text>

                  {selectedGlobalMarineOfficialLoading ? (
                    <Text style={styles.fireDetailMeta}>Loading official high-seas bulletin...</Text>
                  ) : selectedGlobalMarineOfficialForecast?.status === 'ok' ? (
                    <>
                      <Text style={styles.fireDetailMeta} numberOfLines={1}>
                        {selectedGlobalMarineOfficialForecast.headline}
                        {selectedGlobalMarineOfficialForecast.issuedAt
                          ? ` - ${formatMarineUpdated(selectedGlobalMarineOfficialForecast.issuedAt)}`
                          : ''}
                      </Text>
                      {selectedGlobalMarineOfficialForecast.summary ? (
                        <Text style={styles.fireDetailMeta} numberOfLines={4}>
                          {selectedGlobalMarineOfficialForecast.summary}
                        </Text>
                      ) : null}
                      {selectedGlobalMarineOfficialForecast.sections?.length ? (
                        <View style={styles.marineBulletinSections}>
                          <Text style={styles.marineBulletinSectionEyebrow}>Called-out bulletin areas</Text>
                          {selectedGlobalMarineOfficialForecast.sections.slice(0, 3).map((section) => (
                            <View key={section.key} style={styles.marineBulletinSection}>
                              <View style={styles.marineBulletinSectionHeader}>
                                <Text style={styles.marineBulletinSectionTitle} numberOfLines={1}>
                                  {section.title}
                                </Text>
                                <Text style={styles.marineBulletinSectionKind}>{section.kind}</Text>
                              </View>
                              {section.areaHint ? (
                                <Text style={styles.marineBulletinAreaHint} numberOfLines={2}>
                                  {section.areaHint}
                                </Text>
                              ) : null}
                              <Text style={styles.marineBulletinSectionText} numberOfLines={4}>
                                {section.summary || section.text}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <Text style={styles.fireDetailMeta} numberOfLines={2}>
                      {selectedGlobalMarineOfficialError ?? 'Official bulletin is unavailable here right now; showing model sample.'}
                    </Text>
                  )}

                  <View style={styles.fireDetailRows}>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Region</Text>
                      <Text style={styles.fireDetailValue}>{selectedGlobalMarineArea.region}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Wave height</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedGlobalMarineLoading
                          ? 'Loading...'
                          : selectedGlobalMarineConditions?.significantWaveHeightM != null
                            ? `${Math.round(selectedGlobalMarineConditions.significantWaveHeightM * 3.28084)} ft`
                            : 'Unavailable'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Wind / gust</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedGlobalMarineLoading
                          ? 'Loading...'
                          : selectedGlobalMarineConditions?.windSpeedKts != null
                            ? `${Math.round(selectedGlobalMarineConditions.windSpeedKts)} kt${
                                selectedGlobalMarineConditions.windGustKts != null
                                  ? ` / ${Math.round(selectedGlobalMarineConditions.windGustKts)} kt`
                                  : ''
                              }`
                            : 'Unavailable'}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Sea temp</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedGlobalMarineLoading
                          ? 'Loading...'
                          : formatMarineWaterTemp(selectedGlobalMarineConditions?.seaSurfaceTempC ?? undefined, tempUnit)}
                      </Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Updated</Text>
                      <Text style={styles.fireDetailValue}>
                        {selectedGlobalMarineError ?? formatMarineUpdated(selectedGlobalMarineConditions?.observedAt)}
                      </Text>
                    </View>
                  </View>

                  {selectedGlobalMarineOfficialForecast?.sourceUrl ?? selectedGlobalMarineArea.sourceUrl ? (
                    <View style={styles.marineDetailActionRow}>
                      <Pressable
                        style={[styles.fireDetailClose, styles.marineDetailPrimary]}
                        onPress={() =>
                          Linking.openURL(selectedGlobalMarineOfficialForecast?.sourceUrl ?? selectedGlobalMarineArea.sourceUrl!)
                        }
                      >
                        <Text style={styles.fireDetailCloseText}>Official bulletin</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </>
              ) : null}
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && waterStationsEnabled && selectedWaterStation ? (
          <View pointerEvents="box-none" style={[styles.alertDetailWrap, { bottom: 24 + insets.bottom }]}>
            <Glass style={styles.alertDetailCard}>
              <View style={styles.fireDetailHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.marineDetailEyebrow}>USGS WATER STATION</Text>
                  <Text style={styles.fireDetailTitle} numberOfLines={2}>
                    {selectedWaterStation.name ?? selectedWaterStation.siteNumber}
                  </Text>
                </View>
                <Pressable onPress={() => setSelectedWaterStationId(null)} style={styles.fireDetailClose}>
                  <Text style={styles.fireDetailCloseText}>Close</Text>
                </Pressable>
              </View>

              <View style={styles.fireDetailPills}>
                <HudBadge label={selectedWaterStation.siteNumber} strong />
                {selectedWaterStation.primaryLabel ? <HudBadge label={selectedWaterStation.primaryLabel} /> : null}
              </View>

              <Text style={styles.fireDetailMeta}>
                {selectedWaterStation.observedAt ? `Observed ${new Date(selectedWaterStation.observedAt).toLocaleString()}` : 'Latest USGS reading'}
</Text>

              <View style={styles.fireDetailRows}>
                {(selectedWaterStation.readings ?? []).slice(0, 5).map((reading, idx) => (
                  <View key={`${reading.parameterCode ?? idx}`} style={styles.fireDetailRow}>
                    <Text style={styles.fireDetailLabel}>{reading.label ?? reading.parameterCode ?? 'Reading'}</Text>
                    <Text style={styles.fireDetailValue}>
                      {reading.value != null
                        ? `${Math.round(reading.value * 10) / 10}${reading.unit ? ` ${reading.unit}` : ''}`
                        : 'Unavailable'}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.marineDetailActionRow}>
                <Pressable
                  style={[styles.fireDetailClose, styles.marineDetailPrimary]}
                  onPress={() =>
                    Linking.openURL(`https://waterdata.usgs.gov/monitoring-location/${selectedWaterStation.siteNumber}/`).catch(() => undefined)
                  }
                >
                  <Text style={styles.fireDetailCloseText}>Open USGS</Text>
                </Pressable>
</View>
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && (tropicalOutlookEnabled || tropicalTracksEnabled) && selectedTropicalFeature ? (
          <View pointerEvents="box-none" style={[styles.alertDetailWrap, { bottom: 24 + insets.bottom }]}>
            <Glass style={styles.alertDetailCard}>
              <View style={styles.fireDetailHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.marineDetailEyebrow}>
                    {isTropicalOutlookFeature(selectedTropicalFeature) ? 'TROPICAL DEVELOPMENT' : 'TROPICAL CYCLONE'}
                  </Text>
                  <Text style={styles.fireDetailTitle} numberOfLines={2}>
                    {formatTropicalStormTitle(selectedTropicalFeature)}
                  </Text>
                </View>
                <Pressable onPress={() => setSelectedTropicalFeature(null)} style={styles.fireDetailClose}>
                  <Text style={styles.fireDetailCloseText}>Close</Text>
                </Pressable>
              </View>

              <View style={styles.fireDetailPills}>
                <HudBadge label={formatTropicalBasin(selectedTropicalFeature)} strong />
                <HudBadge label={formatTropicalFeatureKind(selectedTropicalFeature)} />
                {formatTropicalCategory(selectedTropicalFeature) ? (
                  <HudBadge label={formatTropicalCategory(selectedTropicalFeature)!} />
                ) : null}
              </View>

              <Text style={styles.fireDetailMeta} numberOfLines={3}>
                {isTropicalOutlookFeature(selectedTropicalFeature)
                  ? formatTropicalOutlookSummary(selectedTropicalFeature)
                  : 'Active tropical cyclone feed with tracks, forecast points, wind fields, watches, and cones or basin-specific danger areas where available. Western Pacific systems may appear as tracks and danger areas rather than NHC-style cones.'}
              </Text>

              <View style={styles.fireDetailRows}>
                {isTropicalOutlookFeature(selectedTropicalFeature) ? (
                  <>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>2-day chance</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalOutlookProbability(selectedTropicalFeature, '2day')}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>2-day risk</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalOutlookRisk(selectedTropicalFeature, '2day')}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>7-day chance</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalOutlookProbability(selectedTropicalFeature, '7day')}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>7-day risk</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalOutlookRisk(selectedTropicalFeature, '7day')}</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Max wind</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalWind(selectedTropicalFeature)}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Gust</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalGust(selectedTropicalFeature)}</Text>
                    </View>
                    <View style={styles.fireDetailRow}>
                      <Text style={styles.fireDetailLabel}>Pressure</Text>
                      <Text style={styles.fireDetailValue}>{formatTropicalPressure(selectedTropicalFeature)}</Text>
                    </View>
                  </>
                )}
                <View style={styles.fireDetailRow}>
                  <Text style={styles.fireDetailLabel}>Valid</Text>
                  <Text style={styles.fireDetailValue} numberOfLines={2}>
                    {formatTropicalValidTime(selectedTropicalFeature)}
                  </Text>
                </View>
              </View>

              <View style={styles.marineDetailActionRow}>
                <Pressable
                  style={[styles.fireDetailClose, styles.marineDetailPrimary]}
                  onPress={() => Linking.openURL('https://www.nhc.noaa.gov/').catch(() => undefined)}
                >
                  <Text style={styles.fireDetailCloseText}>Open NHC</Text>
                </Pressable>
                <Pressable
                  style={styles.fireDetailClose}
                  onPress={() =>
                    Linking.openURL(
                      'https://www.arcgis.com/home/item.html?id=248e7b5827a34b248647afb012c58787',
                    ).catch(() => undefined)
                  }
                >
                  <Text style={styles.fireDetailCloseText}>Global feed</Text>
                </Pressable>
              </View>
            </Glass>
          </View>
        ) : null}

        {!animationRecordMode && selectedWeatherAlert ? (
          <AlertDetailCard
            alert={selectedWeatherAlert}
            bottom={24 + insets.bottom}
            error={selectedWeatherAlertError}
            forecastTarget={selectedWeatherAlertForecastTarget}
            loading={selectedWeatherAlertLoading}
            officialText={selectedWeatherAlertOfficialText}
            onClose={closeWeatherAlert}
            onOpenForecast={openSelectedAlertForecast}
          />
        ) : null}

        {!showTimeline && !animationRecordMode && windParticlesEnabled ? (
          <BottomDock
            center={
              <Glass style={styles.timelineDock}>
                <View style={styles.animationControlStrip}>
                  <Text style={styles.windRecordLabel}>Animated 10 m wind flow</Text>
                  <Pressable
                    onPress={handleAnimationRecordPress}
                    disabled={animationExporting || windParticleExportFrames.length < 2}
                    style={[
                      styles.recordModeButton,
                      animationExporting || windParticleExportFrames.length < 2
                        ? styles.recordModeButtonDisabled
                        : null,
                    ]}
                  >
                    <Text style={styles.recordModeButtonText}>
                      {animationExporting ? 'Saving' : 'Record'}
                    </Text>
                  </Pressable>
                </View>
              </Glass>
            }
          />
        ) : null}

        {!animationRecordMode ? (
          <LayerSheetModal
          visible={layersSheetOpen}
          onClose={() => setLayersSheetOpen(false)}
          state={state}
          nerdy={state.nerdy}
          onToggleLayer={(layerId, enabled) => dispatch({ type: 'SET_LAYER_ENABLED', layerId, enabled })}
          onSetOpacity={(layerId, opacity) => dispatch({ type: 'SET_LAYER_OPACITY', layerId, opacity })}
          onOpenSourceInfo={(layerId) => {
            if (layerId === 'wx.fronts.day1' || layerId === 'wx.fronts.day2' || layerId === 'wx.fronts.day3') {
              setLearnTopicId('front-types');
              setLearnOpen(true);
            }
          }}
          onOpenStandardMap={() => {
            dispatch({ type: 'SET_VIEW', viewId: 'radar' });
          }}
          onOpenAstroMap={() => {
            setLayersSheetOpen(false);
            router.push({
              pathname: '/astro-map',
              params: {
                from: 'maps-layer-sheet',
                nav: String(Date.now()),
              },
            } as any);
          }}
          onOpenAviationMap={() => {
            dispatch({ type: 'SET_VIEW', viewId: 'aviation' });
          }}
          onOpenNauticalMap={() => {
            dispatch({ type: 'SET_VIEW', viewId: 'mariner' });
          }}
          />
        ) : null}

        {!animationRecordMode ? (
          <LearnMoreModal visible={learnOpen} onClose={() => setLearnOpen(false)} initialTopicId={learnTopicId} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function LayersButton(props: { count: number; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open map layers${props.count ? `, ${props.count} active` : ''}`}
      accessibilityState={{ expanded: props.active }}
      hitSlop={4}
      onPress={props.onPress}
      style={[styles.layerButton, props.active ? styles.layerButtonActive : null]}
    >
      <View style={styles.layerGlyph}>
        <View style={[styles.layerGlyphLine, styles.layerGlyphLineTop]} />
        <View style={styles.layerGlyphLine} />
        <View style={[styles.layerGlyphLine, styles.layerGlyphLineBottom]} />
      </View>
      <Text style={styles.layerButtonText}>Layers</Text>
      {props.count > 0 ? (
        <View style={styles.actionBadge}>
          <Text style={styles.actionBadgeText}>{String(Math.min(99, props.count))}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function MapInteractionRail(props: {
  mode: MapInteractionMode;
  radarActive: boolean;
  onSelect: (mode: MapInteractionMode) => void;
}) {
  const modes: Array<{ id: MapInteractionMode; label: string; detail: string }> = [
    { id: 'explore', label: 'Explore', detail: 'Map' },
    { id: 'animate', label: 'Animate', detail: props.radarActive ? 'Timeline' : 'Loop' },
    { id: 'inspect', label: 'Inspect', detail: 'Radar' },
  ];

  return (
    <Glass style={styles.mapInteractionRail}>
      {modes.map((item) => {
        const active = item.id === props.mode;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${item.label} map mode: ${item.detail}`}
            onPress={() => props.onSelect(item.id)}
            style={[styles.mapInteractionOption, active ? styles.mapInteractionOptionActive : null]}
          >
            <Text style={[styles.mapInteractionLabel, active ? styles.mapInteractionLabelActive : null]}>{item.label}</Text>
            <Text style={[styles.mapInteractionDetail, active ? styles.mapInteractionDetailActive : null]}>{item.detail}</Text>
          </Pressable>
        );
      })}
    </Glass>
  );
}

function LocationButton(props: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Center map on current location"
      hitSlop={4}
      onPress={props.onPress}
      style={styles.locationButton}
    >
      <View style={styles.locationRing}>
        <View style={styles.locationDot} />
      </View>
    </Pressable>
  );
}

function ZoomButtons(props: { onZoomIn: () => void; onZoomOut: () => void }) {
  return (
    <View style={styles.zoomButtonStack}>
      <Pressable accessibilityRole="button" hitSlop={4} onPress={props.onZoomIn} style={styles.zoomButton} accessibilityLabel="Zoom map in">
        <Text style={styles.zoomButtonText}>+</Text>
      </Pressable>
      <Pressable accessibilityRole="button" hitSlop={4} onPress={props.onZoomOut} style={styles.zoomButton} accessibilityLabel="Zoom map out">
        <Text style={styles.zoomButtonText}>-</Text>
      </Pressable>
    </View>
  );
}

function safeNum(value: any) {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function getMapPressLonLat(e: any): { lat: number; lon: number } | null {
  const candidates = [
    e?.geometry?.coordinates,
    e?.coordinates,
    e?.coordinate,
    e?.lngLat,
    e?.properties?.coordinates,
  ];

  for (const coords of candidates) {
    if (Array.isArray(coords) && coords.length >= 2) {
      const lon = safeNum(coords[0]);
      const lat = safeNum(coords[1]);
      if (lat != null && lon != null) return { lat, lon };
    }

    const lat = safeNum(coords?.lat ?? coords?.latitude);
    const lon = safeNum(coords?.lng ?? coords?.lon ?? coords?.longitude);
    if (lat != null && lon != null) return { lat, lon };
  }

  return null;
}

function getGeometryCenter(geometry: any): { lat: number; lon: number } | null {
  const bbox = geometryBbox(geometry);
  if (!bbox) return null;
  return {
    lat: (bbox.minLat + bbox.maxLat) / 2,
    lon: (bbox.minLon + bbox.maxLon) / 2,
  };
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 3958.7613;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

function geometryBbox(geometry: any) {
  const coords: number[][] = [];

  const walk = (node: any) => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === 'number' && typeof node[1] === 'number') {
      coords.push([node[0], node[1]]);
      return;
    }
    node.forEach(walk);
  };

  walk(geometry?.coordinates);
  if (!coords.length) return null;

  let minLon = Number.POSITIVE_INFINITY;
  let maxLon = Number.NEGATIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  coords.forEach(([lon, lat]) => {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  });

  return { minLon, maxLon, minLat, maxLat };
}

function marineBuoyHitRadiusMiles(zoom: number) {
  if (zoom >= 10) return 1.5;
  if (zoom >= 8) return 3;
  if (zoom >= 6) return 7;
  return 14;
}

function firstString(...values: any[]) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function firstNumber(...values: any[]) {
  for (const value of values) {
    const n = safeNum(value);
    if (n != null) return n;
  }
  return null;
}

function formatArcGisDate(value: any) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  const n = safeNum(value);
  if (n == null) return null;
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function wildfireFeatureToIncidentDetails(
  feature: any,
  fallbackLat: number | null,
  fallbackLon: number | null
): WildfireIncidentDetails | null {
  const props = feature?.properties ?? {};
  const geometry = feature?.geometry ?? null;
  const bbox = geometryBbox(geometry);
  const incidentName = firstString(
    props.incidentName,
    props.IncidentName,
    props.poly_IncidentName,
    props.Label,
    props.ComplexName,
    props.FireName
  );

  if (!incidentName) return null;
  const isHotspot = props.isHotspot === true;

  const pointCoords = geometry?.type === 'Point' && Array.isArray(geometry.coordinates) ? geometry.coordinates : null;
  const pointLon = pointCoords ? safeNum(pointCoords[0]) : null;
  const pointLat = pointCoords ? safeNum(pointCoords[1]) : null;
  const attrLat = firstNumber(props.attr_InitialLatitude, props.InitialLatitude, props.POOLatitude, props.Latitude);
  const attrLon = firstNumber(props.attr_InitialLongitude, props.InitialLongitude, props.POOLongitude, props.Longitude);

  return {
    incidentName,
    percentContained: firstNumber(props.attr_PercentContained, props.PercentContained, props.PercentContainedValue),
    acres: firstNumber(
      props.acres,
      props.poly_GISAcres,
      props.GISAcres,
      props.DailyAcres,
      props.CalculatedAcres,
      props.attr_IncidentSize,
      props.IncidentSize
    ),
    updatedAt: formatArcGisDate(
      props.attr_ModifiedOnDateTime_dt ??
        props.ModifiedOnDateTime_dt ??
        props.poly_DateCurrent ??
        props.DateCurrent ??
        props.FireDiscoveryDateTime ??
        props.updatedAt
    ),
    source: firstString(props.attr_Source, props.Source, props.poly_Source, props.source) ?? (isHotspot ? 'NASA FIRMS' : 'NIFC / WFIGS'),
    county: firstString(props.attr_POOCounty, props.POOCounty, props.County),
    state: firstString(props.attr_POOState, props.POOState, props.State),
    city: firstString(props.attr_POOCity, props.POOCity, props.City),
    geometrySource: firstString(props.poly_Source, props.GeometrySource, props.Source, props.geometrySource) ?? (isHotspot ? 'Thermal detection feed' : 'Current incident feed'),
    latitude: attrLat ?? pointLat ?? fallbackLat ?? (bbox ? (bbox.minLat + bbox.maxLat) / 2 : null),
    longitude: attrLon ?? pointLon ?? fallbackLon ?? (bbox ? (bbox.minLon + bbox.maxLon) / 2 : null),
    isHotspot,
    confidence: firstNumber(props.confidence),
    frp: firstNumber(props.frp),
  };
}

function normalizedFireNameKey(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\b(co rd|county rd|cr)\b/g, 'county road')
    .replace(/\b(rd|rd\.)\b/g, 'road')
    .replace(/\b(hwy|hwy\.)\b/g, 'highway')
    .replace(/\b(mt|mt\.)\b/g, 'mount')
    .replace(/\b(st|st\.)\b/g, 'street')
    .replace(/\b(fire|wildfire|incident)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wildfireFeatureName(feature: any) {
  const props = feature?.properties ?? {};
  return firstString(props.incidentName, props.IncidentName, props.poly_IncidentName, props.Label, props.ComplexName, props.FireName);
}

function wildfireFeatureAcres(feature: any) {
  const props = feature?.properties ?? {};
  return firstNumber(
    props.acres,
    props.poly_GISAcres,
    props.GISAcres,
    props.DailyAcres,
    props.CalculatedAcres,
    props.attr_IncidentSize,
    props.IncidentSize
  );
}

function isAgencyCodeLikeWildfireName(name: string | null) {
  if (!name) return false;
  const compact = name.trim().toUpperCase();
  return /^[A-Z]{2,6}-\d{3,}$/.test(compact) || /^[A-Z]{2,6}\/[A-Z0-9./-]{2,}$/.test(compact);
}

function perimeterNameKeys(perimeters: any) {
  const keys = new Set<string>();
  (Array.isArray(perimeters?.features) ? perimeters.features : []).forEach((feature: any) => {
    const name = wildfireFeatureName(feature);
    if (name) keys.add(normalizedFireNameKey(name));
  });
  return keys;
}

function wildfireFeatureUpdatedMs(props: any) {
  const raw =
    props?.attr_ModifiedOnDateTime_dt ??
    props?.ModifiedOnDateTime_dt ??
    props?.poly_DateCurrent ??
    props?.DateCurrent ??
    props?.FireDiscoveryDateTime;
  const n = safeNum(raw);
  if (n != null) return n;
  const parsed = Date.parse(String(raw ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function isStaleContainedWildfireFeature(feature: any) {
  const props = feature?.properties ?? {};
  const contained = firstNumber(props.attr_PercentContained, props.PercentContained, props.PercentContainedValue);
  if (contained == null || contained < 100) return false;
  const updatedMs = wildfireFeatureUpdatedMs(props);
  if (updatedMs == null) return false;
  return Date.now() - updatedMs > 45 * 24 * 60 * 60 * 1000;
}

function filterVisibleWildfirePerimeters(perimeters: any) {
  const features = (Array.isArray(perimeters?.features) ? perimeters.features : []).filter(
    (feature: any) => !isStaleContainedWildfireFeature(feature)
  );
  return { type: 'FeatureCollection', features };
}

function filterVisibleWildfireIncidents(incidents: any, perimeters: any, zoom: number) {
  const perimeterKeys = perimeterNameKeys(perimeters);
  const features = (Array.isArray(incidents?.features) ? incidents.features : []).filter((feature: any) => {
    if (isStaleContainedWildfireFeature(feature)) return false;

    const props = feature?.properties ?? {};
    const name = wildfireFeatureName(feature);
    const acres = wildfireFeatureAcres(feature);
    const key = name ? normalizedFireNameKey(name) : null;
    const codeLike = isAgencyCodeLikeWildfireName(name);
    const isHotspot = props.isHotspot === true;

    // Perimeters are the primary representation when we have a current
    // boundary for a fire. Incident dots should only fill gaps where no
    // perimeter is available, not reappear and duplicate the same fire label
    // at close zoom.
    if (key && perimeterKeys.has(key)) return false;

    if (isHotspot) return zoom >= 8.5;
    if (acres == null) return zoom >= 10.5 && !codeLike;
    if (acres >= 1000) return true;
    if (acres >= 100) return zoom >= 6.5;
    if (acres >= 10) return zoom >= 8;
    return zoom >= 10 && !codeLike;
  });
  return { type: 'FeatureCollection', features };
}

function buildWildfireSymbolFeatureCollection(perimeters: any, incidents?: any, zoom = 0) {
  const features: any[] = [];
  const seen = new Set<string>();
  const addPoint = (feature: any, fallbackId: string, sourceKind: 'perimeter' | 'incident') => {
    const geometry = feature?.geometry;
    const props = feature?.properties ?? {};
    const point =
      geometry?.type === 'Point'
        ? geometry
        : geometryCenterPoint(geometry);
    const coords = point?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;
    const lon = safeNum(coords[0]);
    const lat = safeNum(coords[1]);
    if (lat == null || lon == null) return;
    const name = wildfireFeatureName(feature) ?? fallbackId;
    const key = normalizedFireNameKey(name);
    const dedupeKey = sourceKind === 'incident' && zoom >= 9 ? `${sourceKind}:${key}` : key;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const acres = wildfireFeatureAcres(feature);
    const codeLike = isAgencyCodeLikeWildfireName(name);
    features.push({
      type: 'Feature',
      id: feature?.id ?? fallbackId,
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        ...props,
        incidentName: name,
        markerColor: props.markerColor ?? '#fb923c',
        markerHaloColor: props.markerHaloColor ?? 'rgba(251,146,60,0.28)',
        markerRadius: props.markerRadius ?? 9,
        markerHaloRadius: props.markerHaloRadius ?? 19,
        geometrySource: props.geometrySource ?? props.GeometrySource ?? props.poly_Source ?? 'Current perimeter feed',
        showLabel: sourceKind === 'perimeter' || (acres != null && acres >= 100) || (!codeLike && acres != null && acres >= 10),
      },
    });
  };

  (Array.isArray(perimeters?.features) ? perimeters.features : []).forEach((feature: any, idx: number) =>
    addPoint(feature, `perimeter-${idx}`, 'perimeter')
  );
  (Array.isArray(incidents?.features) ? incidents.features : []).forEach((feature: any, idx: number) =>
    addPoint(feature, `incident-${idx}`, 'incident')
  );

  return { type: 'FeatureCollection', features };
}

function geometryCenterPoint(geometry: any) {
  const bbox = geometryBbox(geometry);
  if (!bbox) return null;
  return {
    type: 'Point',
    coordinates: [(bbox.minLon + bbox.maxLon) / 2, (bbox.minLat + bbox.maxLat) / 2],
  };
}

function pointInRing(lon: number, lat: number, ring: any[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = safeNum(ring[i]?.[0]);
    const yi = safeNum(ring[i]?.[1]);
    const xj = safeNum(ring[j]?.[0]);
    const yj = safeNum(ring[j]?.[1]);
    if (xi == null || yi == null || xj == null || yj == null) continue;
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function geometryContainsPoint(geometry: any, lat: number, lon: number) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    const rings = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
    if (!rings.length) return false;
    const inOuter = pointInRing(lon, lat, rings[0] ?? []);
    const inHole = rings.slice(1).some((ring: any[]) => pointInRing(lon, lat, ring));
    return inOuter && !inHole;
  }

  if (geometry.type === 'MultiPolygon') {
    return (Array.isArray(geometry.coordinates) ? geometry.coordinates : []).some((polygon: any[]) =>
      geometryContainsPoint({ type: 'Polygon', coordinates: polygon }, lat, lon)
    );
  }

  return false;
}

function distanceToBboxMiles(lat: number, lon: number, bbox: ReturnType<typeof geometryBbox>) {
  if (!bbox) return Number.POSITIVE_INFINITY;
  const clampedLat = Math.max(bbox.minLat, Math.min(bbox.maxLat, lat));
  const clampedLon = Math.max(bbox.minLon, Math.min(bbox.maxLon, lon));
  return haversineMiles(lat, lon, clampedLat, clampedLon);
}

function findNearestLoadedWildfireDetail(
  lat: number,
  lon: number,
  data: { incidents: any; perimeters: any; symbols: any }
): WildfireIncidentDetails | null {
  const candidates: Array<{ detail: WildfireIncidentDetails; distanceMi: number }> = [];
  const collect = (fc: any, maxDistanceMi: number) => {
    const features = Array.isArray(fc?.features) ? fc.features : [];
    features.forEach((feature: any) => {
      const geometry = feature?.geometry;
      const point = geometry?.type === 'Point' ? geometry : geometryCenterPoint(geometry);
      const coords = point?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return;
      const featureLon = safeNum(coords[0]);
      const featureLat = safeNum(coords[1]);
      if (featureLat == null || featureLon == null) return;
      const distanceMi =
        geometry?.type === 'Point'
          ? haversineMiles(lat, lon, featureLat, featureLon)
          : geometryContainsPoint(geometry, lat, lon)
            ? 0
            : Math.min(haversineMiles(lat, lon, featureLat, featureLon), distanceToBboxMiles(lat, lon, geometryBbox(geometry)));
      if (distanceMi > maxDistanceMi) return;

      const detail = wildfireFeatureToIncidentDetails(feature, lat, lon);
      if (detail) candidates.push({ detail, distanceMi });
    });
  };

  collect(data.symbols, 35);
  collect(data.incidents, 35);
  collect(data.perimeters, 35);

  candidates.sort((a, b) => a.distanceMi - b.distanceMi);
  return candidates[0]?.detail ?? null;
}

function getNearbySmokeBands(selectedWildfire: WildfireIncidentDetails | null, smoke: any) {
  if (!selectedWildfire || selectedWildfire.latitude == null || selectedWildfire.longitude == null) return [];
  const features = Array.isArray(smoke?.features) ? smoke.features : [];
  const hit = new Set<string>();

  for (const feature of features) {
    const bbox = geometryBbox(feature?.geometry);
    if (!bbox) continue;
    const inBox =
      selectedWildfire.longitude >= bbox.minLon &&
      selectedWildfire.longitude <= bbox.maxLon &&
      selectedWildfire.latitude >= bbox.minLat &&
      selectedWildfire.latitude <= bbox.maxLat;
    if (!inBox) continue;
    const label =
      typeof feature?.properties?.densityCategory === 'string' ? feature.properties.densityCategory : null;
    if (label) hit.add(label);
  }

  return Array.from(hit).sort((a, b) => {
    const order = (label: string) =>
      label.includes('Heavy') ? 3 : label.includes('Medium') ? 2 : label.includes('Light') ? 1 : 0;
    return order(a) - order(b);
  });
}

function formatWildfireUpdated(value?: string | null) {
  if (!value) return 'Update time pending';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Update time pending';
  const diffMs = Date.now() - d.getTime();
  const diffHr = Math.round(diffMs / (60 * 60 * 1000));
  if (diffHr < 1) return 'Updated within the last hour';
  if (diffHr < 24) return `Updated ${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.round(diffHr / 24);
  return `Updated ${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

function formatFrameAge(value?: string | null) {
  if (!value) return 'latest';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'latest';
  const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (diffMin <= 1) return 'now';
  if (diffMin < 60) return `${diffMin}m old`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins ? `${hours}h ${mins}m old` : `${hours}h old`;
}

function filterAviationCollection(
  fc: any,
  selectedTime: string | null,
  productFilter: any,
  hazardFilter: any,
  altitudeFilter: any
) {
  const features = Array.isArray(fc?.features) ? fc.features : [];

  return {
    type: 'FeatureCollection' as const,
    features: features.filter((feature: any) => {
      const props = feature?.properties ?? {};
      if (selectedTime && !aviationTimeMatches(props, selectedTime)) return false;
      if (productFilter !== 'all' && props.productKey !== productFilter) return false;
      if (hazardFilter !== 'all' && props.hazardKey !== hazardFilter) return false;
      if (altitudeFilter !== 'all') {
        const bands = String(props.altitudeBands ?? '')
          .split(',')
          .map((band) => band.trim())
          .filter(Boolean);
        if (!bands.includes(altitudeFilter)) return false;
      }
      return true;
    }),
  };
}

function pickCurrentAviationValidTime(times: string[]) {
  if (!times.length) return null;
  const now = Date.now();
  return times.find((value) => Date.parse(value) >= now) ?? times[times.length - 1] ?? null;
}

function aviationTimeMatches(props: any, selectedTime: string) {
  const selectedMs = Date.parse(selectedTime);
  const validKey = typeof props?.validKey === 'string' ? props.validKey : null;
  if (validKey === selectedTime) return true;
  if (!Number.isFinite(selectedMs)) return validKey == null;

  const from = Date.parse(props?.validFrom ?? props?.validTime ?? props?.validKey ?? '');
  const to = Date.parse(props?.expiresTime ?? props?.validTime ?? props?.validKey ?? '');
  if (Number.isFinite(from) && Number.isFinite(to)) return selectedMs >= from && selectedMs <= to;
  if (Number.isFinite(from)) return Math.abs(selectedMs - from) < 60 * 1000;
  return !validKey;
}

function getAviationTimeSummary(features: any[]) {
  let issuedMs = Number.NEGATIVE_INFINITY;
  let expiresMs = Number.NEGATIVE_INFINITY;

  features.forEach((feature) => {
    const props = feature?.properties ?? {};
    const issued = Date.parse(props.issuedTime ?? '');
    const expires = Date.parse(props.expiresTime ?? props.validTime ?? props.validFrom ?? '');
    if (Number.isFinite(issued)) issuedMs = Math.max(issuedMs, issued);
    if (Number.isFinite(expires)) expiresMs = Math.max(expiresMs, expires);
  });

  return {
    issuedTime: Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : null,
    expiresTime: Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null,
  };
}

function getAviationTimeSummaryFromNormalized(features: AviationFeature[]) {
  let issuedMs = Number.NEGATIVE_INFINITY;
  let expiresMs = Number.NEGATIVE_INFINITY;

  features.forEach((feature) => {
    const issued = Date.parse(feature.issuedAt ?? '');
    const expires = Date.parse(feature.validTo ?? feature.validFrom ?? '');
    if (Number.isFinite(issued)) issuedMs = Math.max(issuedMs, issued);
    if (Number.isFinite(expires)) expiresMs = Math.max(expiresMs, expires);
  });

  return {
    issuedTime: Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : null,
    expiresTime: Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null,
  };
}

function formatAviationTime(value?: string | null) {
  if (!value) return 'pending';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'pending';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatAviationChipTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Time';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

async function queryWildfireIncidentAtPoint(lat: number, lon: number): Promise<WildfireIncidentDetails | null> {
  const url = apiUrl(
    `/v1/maps/wildfire/incident?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`,
  );
  const res = await fetchWithTimeout(url, 12000);
  if (!res.ok) throw new Error(`Wildfire query failed (${res.status})`);
  const json = await res.json().catch(() => null);
  return json?.incident ?? null;
}

function AviationDetailRow(props: { label: string; value?: any }) {
  const value =
    props.value == null || props.value === ''
      ? 'Pending'
      : typeof props.value === 'string'
        ? props.value
        : String(props.value);

  return (
    <View style={styles.fireDetailRow}>
      <Text style={styles.fireDetailLabel}>{props.label}</Text>
      <Text style={styles.fireDetailValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function tropicalProperties(feature: any) {
  return feature?.properties ?? {};
}

function isTropicalOutlookFeature(feature: any) {
  return String(tropicalProperties(feature).omniKind ?? '') === 'development-outlook';
}

function formatTropicalStormTitle(feature: any) {
  const props = tropicalProperties(feature);
  if (isTropicalOutlookFeature(feature)) {
    const basin = String(props.omniBasin ?? props.basin ?? 'Tropical').trim();
    return `${basin} development area`;
  }
  const name = String(props.omniStormLabel ?? props.STORMNAME ?? props.NAME ?? 'Tropical cyclone').trim();
  const type = String(props.TCDVLP ?? props.STORMTYPE ?? '').trim();
  if (!type || type.toLowerCase() === name.toLowerCase()) return name;
  return `${name} ${type}`;
}

function formatTropicalBasin(feature: any) {
  const rawBasin = String(tropicalProperties(feature).omniBasin ?? tropicalProperties(feature).BASIN ?? '').trim();
  const basin = rawBasin.toUpperCase();
  const names: Record<string, string> = {
    AL: 'Atlantic',
    AT: 'Atlantic',
    CP: 'Central Pacific',
    EP: 'Eastern Pacific',
    IO: 'North Indian',
    SH: 'Southern Hemisphere',
    WP: 'Western Pacific',
  };
  if (names[basin]) return names[basin];
  return rawBasin || 'Global basin';
}

function formatTropicalFeatureKind(feature: any) {
  const kind = String(tropicalProperties(feature).omniKind ?? '');
  switch (kind) {
    case 'cone':
      return 'Forecast cone';
    case 'danger-area':
      return 'Forecast danger area';
    case 'forecast-track':
      return 'Forecast track';
    case 'observed-track':
      return 'Observed track';
    case 'forecast-point':
      return 'Forecast point';
    case 'observed-point':
      return 'Observed point';
    case 'watch-warning':
      return 'Watch / warning';
    case 'wind-radii':
      return 'Wind field';
    case 'development-outlook':
      return 'Development outlook';
    default:
      return 'Storm detail';
  }
}

function formatTropicalCategory(feature: any) {
  const props = tropicalProperties(feature);
  const category = Number(props.omniCategory ?? props.SSNUM ?? props.SS);
  if (Number.isFinite(category) && category > 0) return `Cat ${Math.round(category)}`;
  const development = String(props.TCDVLP ?? '').trim();
  return development || null;
}

function formatTropicalOutlookProbability(feature: any, period: '2day' | '7day') {
  const props = tropicalProperties(feature);
  const value =
    period === '2day'
      ? props.omniProb2Day ?? props.prob2day
      : props.omniProb7Day ?? props.prob7day;
  const text = String(value ?? '').trim();
  return text || 'Unavailable';
}

function formatTropicalOutlookRisk(feature: any, period: '2day' | '7day') {
  const props = tropicalProperties(feature);
  const value =
    period === '2day'
      ? props.omniRisk2Day ?? props.risk2day
      : props.omniRisk7Day ?? props.risk7day;
  const text = String(value ?? '').trim();
  return text || 'Unavailable';
}

function formatTropicalOutlookSummary(feature: any) {
  return `Potential tropical development area from the NHC outlook. These polygons show formation chances, not forecast cones or storm-center tracks.`;
}

function formatTropicalWind(feature: any) {
  const props = tropicalProperties(feature);
  const wind = Number(props.omniMaxWindKt ?? props.MAXWIND ?? props.INTENSITY);
  return Number.isFinite(wind) && wind > 0 ? `${Math.round(wind)} kt` : 'Unavailable';
}

function formatTropicalGust(feature: any) {
  const gust = Number(tropicalProperties(feature).omniGustKt ?? tropicalProperties(feature).GUST);
  return Number.isFinite(gust) && gust > 0 ? `${Math.round(gust)} kt` : 'Unavailable';
}

function formatTropicalPressure(feature: any) {
  const pressure = Number(tropicalProperties(feature).omniPressureMb ?? tropicalProperties(feature).MSLP);
  return Number.isFinite(pressure) && pressure > 0 ? `${Math.round(pressure)} mb` : 'Unavailable';
}

function formatTropicalValidTime(feature: any) {
  const props = tropicalProperties(feature);
  const label = String(props.omniValidLabel ?? props.FLDATELBL ?? props.DATELBL ?? props.VALIDTIME ?? '').trim();
  if (label) return label;
  const updatedMs = Number(props.omniUpdatedMs ?? props.ADVDATE);
  return Number.isFinite(updatedMs) && updatedMs > 0 ? new Date(updatedMs).toLocaleString() : 'Latest advisory';
}

function HudBadge(props: { label: string; strong?: boolean }) {
  return (
    <View style={[styles.hudBadge, props.strong ? styles.hudBadgeStrong : null]}>
      <Text style={[styles.hudBadgeText, props.strong ? styles.hudBadgeTextStrong : null]}>{props.label}</Text>
    </View>
  );
}

function StatusPill(props: { label: string; active?: boolean }) {
  return (
    <View style={[styles.statusPill, props.active ? styles.statusPillActive : null]}>
      <Text style={styles.statusPillText}>{props.label}</Text>
    </View>
  );
}

function MiniToggle(props: { label: string; active?: boolean; onPress: () => void }) {
  return <OmniChip label={props.label} active={props.active} onPress={props.onPress} size="compact" />;
}

function AstroMetric(props: { label: string; value: string }) {
  return (
    <View style={styles.astroMetric}>
      <Text style={styles.astroMetricLabel}>{props.label}</Text>
      <Text style={styles.astroMetricValue} numberOfLines={1}>
        {props.value}
      </Text>
    </View>
  );
}

function InfoPill(props: { label: string }) {
  return (
    <View style={styles.infoPill}>
      <Text style={styles.infoPillText}>{props.label}</Text>
    </View>
  );
}

function MapActionButton(props: {
  label: string;
  onPress: () => void;
  badge?: string;
  active?: boolean;
  disabled?: boolean;
}) {
  const disabled = !!props.disabled;

  return (
    <Pressable
      onPress={props.onPress}
      disabled={disabled}
      style={[styles.actionButton, props.active ? styles.actionButtonActive : null, disabled ? styles.disabled : null]}
    >
      <Text style={styles.actionButtonText}>{props.label}</Text>
      {props.badge ? (
        <View style={styles.actionBadge}>
          <Text style={styles.actionBadgeText}>{props.badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#020617',
  },
  screen: {
    flex: 1,
  },
  topChrome: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  topChromeSpacer: {
    flex: 1,
  },
  stationProductBadgeWrap: {
    position: 'absolute',
    right: 74,
    top: 86,
    alignItems: 'flex-end',
  },
  stationProductBadge: {
    minWidth: 118,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  stationProductBadgeReflectivity: {
    borderColor: 'rgba(34,197,94,0.42)',
    backgroundColor: 'rgba(20,83,45,0.52)',
  },
  stationProductBadgeVelocity: {
    borderColor: 'rgba(96,165,250,0.46)',
    backgroundColor: 'rgba(30,58,138,0.54)',
  },
  stationProductBadgeEcho: {
    borderColor: 'rgba(250,204,21,0.54)',
    backgroundColor: 'rgba(113,63,18,0.58)',
  },
  stationProductBadgeKicker: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  stationProductBadgeTitle: {
    color: 'rgba(255,255,255,0.96)',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 1,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 24,
    paddingHorizontal: 11,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  summaryGlow: {
    position: 'absolute',
    top: -18,
    right: 18,
    width: 112,
    height: 112,
    borderRadius: 999,
    opacity: 0.28,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  hudBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  hudBadgeStrong: {
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  hudBadgeText: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  hudBadgeTextStrong: {
    color: 'rgba(255,255,255,0.96)',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  statusPillActive: {
    borderColor: 'rgba(125,211,252,0.24)',
    backgroundColor: 'rgba(96,165,250,0.16)',
  },
  statusPillText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 9,
    fontWeight: '900',
  },
  summaryTitle: {
    color: 'white',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: 8,
  },
  summaryMeta: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 15,
    marginTop: 3,
  },
  summaryTimestamp: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 2,
  },
  summaryFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 8,
  },
  infoPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  infoPillText: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 9,
    fontWeight: '800',
  },
  quickActions: {
    width: 58,
    alignItems: 'flex-end',
    gap: 10,
  },
  layerButton: {
    width: 58,
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(2,6,23,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 5,
  },
  layerButtonActive: {
    borderColor: 'rgba(125,211,252,0.30)',
    backgroundColor: 'rgba(15,23,42,0.94)',
  },
  layerGlyph: {
    width: 22,
    height: 15,
    position: 'relative',
  },
  layerGlyphLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(191,219,254,0.48)',
    backgroundColor: 'rgba(59,130,246,0.18)',
  },
  layerGlyphLineTop: {
    top: 0,
  },
  layerGlyphLineBottom: {
    top: 10,
  },
  layerButtonText: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  locationButton: {
    width: 48,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(2,6,23,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationRing: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.7,
    borderColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.96)',
  },
  zoomButtonStack: {
    gap: 8,
    alignItems: 'flex-end',
  },
  zoomButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(2,6,23,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomButtonText: {
    color: 'rgba(255,255,255,0.98)',
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 30,
  },
  actionButton: {
    width: 54,
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(2,6,23,0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  actionButtonActive: {
    borderColor: 'rgba(125,211,252,0.26)',
    backgroundColor: 'rgba(15,23,42,0.92)',
  },
  actionButtonText: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 8,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 11,
  },
  actionBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBadgeText: {
    color: '#020617',
    fontSize: 10,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.45,
  },
  legendWrap: {
      position: 'absolute',
      left: 12,
      zIndex: 20,
      elevation: 20,
    },
  topLegendWrap: {
      top: 8,
      right: 84,
      left: 12,
    },
  radarSourceAttributionWrap: {
    position: 'absolute',
    top: 8,
    left: 12,
    zIndex: 20,
    elevation: 20,
  },
  restrictionsLegendWrap: {
      top: 76,
      right: 84,
      left: 12,
    },
  restrictionsLegendWrapWithRadar: {
      top: 76,
      right: 84,
      left: 12,
    },
  astroLegendWrap: {
    position: 'absolute',
    left: 12,
    right: 84,
    zIndex: 24,
    elevation: 24,
    alignItems: 'flex-start',
  },
  astroLegendCard: {
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  astroLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  astroLegendEdge: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 9,
    fontWeight: '900',
  },
  astroLegendBest: {
    color: 'rgba(187,247,208,0.92)',
    fontSize: 9,
    fontWeight: '900',
  },
  astroLegendSwatches: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
  },
  astroLegendSwatch: {
    width: 24,
    height: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  astroDrawerWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 26,
    elevation: 26,
  },
  astroDrawerCard: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 24,
  },
  astroDrawerHandle: {
    alignItems: 'center',
    paddingBottom: 8,
  },
  astroDrawerHandleBar: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  astroDrawerHandleText: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.55)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  astroDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  astroDrawerTitle: {
    color: 'white',
    fontWeight: '900',
    fontSize: 22,
  },
  astroDrawerSubtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontWeight: '800',
    marginTop: 3,
    lineHeight: 18,
  },
  astroScorePill: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(167,243,208,0.20)',
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  astroScorePillText: {
    color: '#d1fae5',
    fontWeight: '900',
    fontSize: 12,
  },
  astroDrawerSummary: {
    color: 'rgba(255,255,255,0.74)',
    fontWeight: '700',
    lineHeight: 19,
    marginTop: 10,
  },
  astroControlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  astroDrawerBody: {
    marginTop: 12,
    gap: 10,
  },
  astroForecastHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  astroForecastLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '900',
  },
  astroForecastRange: {
    color: 'rgba(255,255,255,0.55)',
    fontWeight: '800',
  },
  astroStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  astroStepButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  astroStepText: {
    color: 'white',
    fontWeight: '900',
    fontSize: 18,
  },
  astroStepTrack: {
    flex: 1,
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden',
  },
  astroStepFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: 'rgba(52,211,153,0.72)',
  },
  astroMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  astroMetric: {
    flexGrow: 1,
    minWidth: 118,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  astroMetricLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 11,
    fontWeight: '800',
  },
  astroMetricValue: {
    marginTop: 3,
    color: 'white',
    fontSize: 15,
    fontWeight: '900',
  },
  aviationPanelWrap: {
    position: 'absolute',
    left: 12,
    right: 84,
  },
  aviationPanel: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  aviationEyebrow: {
    color: 'rgba(125,211,252,0.92)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  aviationTitle: {
    color: 'white',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
  },
  aviationFilterGroup: {
    marginTop: 10,
  },
  aviationFilterLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  legendCard: {
    width: 264,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 16,
    gap: 6,
  },
  radarCompactCard: {
    width: 330,
    maxWidth: '100%',
    paddingVertical: 7,
  },
  radarCompactCardUltra: {
    width: 288,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 14,
  },
  radarCompactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  radarCompactPill: {
    minHeight: 30,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarCompactPillActive: {
    borderColor: 'rgba(125,211,252,0.34)',
    backgroundColor: 'rgba(37,99,235,0.30)',
  },
  radarCompactPillText: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 11,
    fontWeight: '900',
  },
  radarDensityHint: {
    marginLeft: 'auto',
    color: 'rgba(191,219,254,0.58)',
    fontSize: 9,
    fontWeight: '800',
  },
  radarChooserPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  wildfireLegendCard: {
    width: 304,
  },
  wildfireLegendHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  wildfireLegendInline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 5,
  },
  wildfireLegendDot: {
    width: 11,
    height: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  wildfireLegendNote: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  wildfireLegendExpandedBody: {
    gap: 7,
  },
  wildfireSizeScale: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 6,
  },
  wildfireSizeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  wildfireDotUnknown: {
    width: 9,
    height: 9,
  },
  wildfireDotSmall: {
    width: 10,
    height: 10,
  },
  wildfireDotMedium: {
    width: 11,
    height: 11,
  },
  wildfireDotLarge: {
    width: 12,
    height: 12,
  },
  wildfireDotHuge: {
    width: 13,
    height: 13,
  },
  legendCollapseButton: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  legendCollapseText: {
    color: 'white',
    fontSize: 15,
    lineHeight: 17,
    fontWeight: '900',
  },
  stationLegendCard: {
    width: 318,
  },
  stationLegendCardCollapsed: {
    width: 230,
  },
  legendCardTitle: {
    color: 'white',
    fontSize: 12,
    fontWeight: '900',
  },
  legendCardMeta: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    display: 'none',
  },
  radarModeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  radarModeHeader: {
    alignItems: 'stretch',
    gap: 8,
    marginBottom: 2,
  },
  panelIconButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  panelIconButtonText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '900',
  },
  stationCollapsedPanel: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stationCollapsedEyebrow: {
    color: 'rgba(125,211,252,0.86)',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  stationCollapsedTitle: {
    color: 'white',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 2,
  },
  stationCollapsedMeta: {
    color: 'rgba(255,255,255,0.66)',
    fontSize: 9,
    fontWeight: '800',
    marginTop: 2,
  },
  stationPanel: {
    gap: 8,
    marginTop: 4,
  },
  stationHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  stationEyebrow: {
    color: 'rgba(125,211,252,0.86)',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  stationTitle: {
    color: 'white',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 2,
  },
  stationMeta: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 13,
  },
  agePill: {
    maxWidth: 104,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.22)',
    backgroundColor: 'rgba(8,47,73,0.55)',
  },
  agePillText: {
    color: 'rgba(224,242,254,0.95)',
    fontSize: 8,
    fontWeight: '900',
    textAlign: 'center',
  },
  stationPickerContent: {
    gap: 6,
    paddingRight: 4,
  },
  stationChip: {
    width: 58,
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  stationChipActive: {
    borderColor: 'rgba(125,211,252,0.34)',
    backgroundColor: 'rgba(14,165,233,0.18)',
  },
  autoStationChip: {
    width: 66,
  },
  stationChipId: {
    color: 'rgba(255,255,255,0.96)',
    fontSize: 10,
    fontWeight: '900',
  },
  stationChipDistance: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 8,
    fontWeight: '800',
    marginTop: 1,
  },
  stationProductGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stationProductButton: {
    width: '48%',
    minHeight: 42,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  stationProductButtonActive: {
    borderColor: 'rgba(125,211,252,0.34)',
    backgroundColor: 'rgba(96,165,250,0.16)',
  },
  stationProductButtonVelocityActive: {
    borderColor: 'rgba(96,165,250,0.50)',
    backgroundColor: 'rgba(37,99,235,0.20)',
  },
  stationProductButtonEchoActive: {
    borderColor: 'rgba(250,204,21,0.54)',
    backgroundColor: 'rgba(180,83,9,0.22)',
  },
  stationProductButtonLoading: {
    borderColor: 'rgba(45,212,191,0.48)',
    backgroundColor: 'rgba(20,184,166,0.18)',
  },
  stationProductButtonDisabled: {
    opacity: 0.45,
  },
  stationProductLabel: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 9,
    fontWeight: '900',
  },
  stationProductSub: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 8,
    fontWeight: '800',
    marginTop: 2,
  },
  wxLearnButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(196,181,253,0.24)',
    backgroundColor: 'rgba(88,28,135,0.22)',
  },
  wxLearnButtonText: {
    color: 'rgba(237,233,254,0.95)',
    fontSize: 9,
    fontWeight: '900',
  },
  restrictionLegend: {
    gap: 6,
  },
  restrictionLegendInline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  restrictionLegendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 6,
  },
  restrictionLegendTitle: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 2,
  },
  restrictionLegendItem: {
    width: 114,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  restrictionLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  restrictionLegendSwatch: {
    width: 11,
    height: 11,
    borderRadius: 3,
    borderWidth: 1,
  },
  restrictionLegendLabel: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
    lineHeight: 13,
  },
  timelineStack: {
    gap: 8,
  },
  mapInteractionRail: {
    flexDirection: 'row',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 360,
    padding: 4,
    borderRadius: 18,
  },
  mapInteractionOption: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  mapInteractionOptionActive: {
    backgroundColor: 'rgba(56,189,248,0.20)',
  },
  mapInteractionLabel: {
    color: 'rgba(255,255,255,0.64)',
    fontSize: 12,
    fontWeight: '900',
  },
  mapInteractionLabelActive: {
    color: '#f8fafc',
  },
  mapInteractionDetail: {
    marginTop: 1,
    color: 'rgba(255,255,255,0.44)',
    fontSize: 9,
    fontWeight: '800',
  },
  mapInteractionDetailActive: {
    color: 'rgba(186,230,253,0.90)',
  },
  timelineDock: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 18,
  },
  marinePointCollapsed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  marinePointCollapsedTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 2,
  },
  marinePointCollapsedMeta: {
    color: 'rgba(186,230,253,0.82)',
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'right',
  },
  animationControlStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    paddingBottom: 7,
  },
  animationControlSpacer: {
    flex: 1,
  },
  windRecordLabel: {
    color: 'rgba(226,232,240,0.82)',
    fontSize: 11,
    fontWeight: '800',
    flex: 1,
  },
  recordModeButton: {
    minHeight: 26,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.54)',
    backgroundColor: 'rgba(127,29,29,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  recordModeButtonDisabled: {
    opacity: 0.62,
  },
  recordModeButtonText: {
    color: '#fee2e2',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0,
  },
  recordExitWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  recordExitButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(248,250,252,0.24)',
    backgroundColor: 'rgba(2,6,23,0.72)',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  recordExitText: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0,
  },
  recordExportHint: {
    marginTop: 6,
    color: 'rgba(226,232,240,0.78)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  exportProgressWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  exportProgressCard: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  exportProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exportProgressTitle: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '900',
    flex: 1,
  },
  exportProgressPercent: {
    color: '#67e8f9',
    fontSize: 13,
    fontWeight: '900',
  },
  exportProgressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(148,163,184,0.28)',
    overflow: 'hidden',
    marginTop: 10,
  },
  exportProgressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#22d3ee',
  },
  exportProgressHint: {
    color: 'rgba(226,232,240,0.82)',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 8,
  },
  satelliteLoopControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  satelliteLoopLabel: {
    color: 'rgba(226,232,240,0.74)',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0,
    textTransform: 'uppercase',
  },
  satelliteLoopChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  satelliteLoopChip: {
    minWidth: 34,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.24)',
    backgroundColor: 'rgba(15,23,42,0.74)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  satelliteLoopChipActive: {
    borderColor: 'rgba(125,211,252,0.64)',
    backgroundColor: 'rgba(14,116,144,0.46)',
  },
  satelliteLoopChipText: {
    color: 'rgba(226,232,240,0.76)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0,
  },
  satelliteLoopChipTextActive: {
    color: '#ffffff',
  },
  satelliteLoopMeta: {
    marginLeft: 'auto',
    color: 'rgba(191,219,254,0.68)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0,
  },
  satelliteLoadPanel: {
    marginHorizontal: 4,
    marginBottom: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.18)',
    backgroundColor: 'rgba(15,23,42,0.62)',
  },
  satelliteLoadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  satelliteLoadTitle: {
    flex: 1,
    color: 'rgba(241,245,249,0.92)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0,
  },
  satelliteLoadPct: {
    color: 'rgba(125,211,252,0.88)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0,
  },
  satelliteLoadTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(148,163,184,0.18)',
    marginTop: 7,
  },
  satelliteLoadFill: {
    height: '100%',
    minWidth: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(34,211,238,0.78)',
  },
  satelliteLoadDetail: {
    marginTop: 6,
    color: 'rgba(203,213,225,0.74)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0,
    lineHeight: 12,
  },
  fireDetailWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  alertDetailWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  fireDetailCard: {
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: 'rgba(2,6,23,0.95)',
    borderColor: 'rgba(148,163,184,0.24)',
  },
  alertDetailCard: {
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: 'rgba(2,6,23,0.96)',
    borderColor: 'rgba(248,250,252,0.20)',
  },
  fireDetailHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  fireDetailEyebrow: {
    color: 'rgba(248,113,113,0.86)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  marineDetailEyebrow: {
    color: 'rgba(125,211,252,0.92)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  fireDetailTitle: {
    color: 'white',
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },
  fireDetailClose: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  fireDetailCloseText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 11,
    fontWeight: '900',
  },
  fireDetailPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  fireDetailMeta: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 8,
  },
  marineBulletinSections: {
    marginTop: 10,
    gap: 8,
  },
  marineBulletinSectionEyebrow: {
    color: 'rgba(125,211,252,0.86)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  marineBulletinSection: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.16)',
    backgroundColor: 'rgba(15,23,42,0.58)',
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  marineBulletinSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  marineBulletinSectionTitle: {
    flex: 1,
    minWidth: 0,
    color: 'rgba(248,250,252,0.95)',
    fontSize: 12,
    fontWeight: '900',
  },
  marineBulletinSectionKind: {
    color: 'rgba(186,230,253,0.82)',
    fontSize: 9,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  marineBulletinAreaHint: {
    marginTop: 5,
    color: 'rgba(94,234,212,0.88)',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 15,
  },
  marineBulletinSectionText: {
    marginTop: 5,
    color: 'rgba(226,232,240,0.78)',
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 15,
  },
  fireDetailRows: {
    marginTop: 12,
    gap: 8,
  },
  fireDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  fireDetailLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  fireDetailValue: {
    color: 'white',
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  marineDetailActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
  },
  marineDetailPrimary: {
    backgroundColor: 'rgba(14,165,233,0.22)',
    borderColor: 'rgba(125,211,252,0.36)',
  },
  settingsBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  settingsCard: {
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  settingsHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  settingsEyebrow: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  settingsTitle: {
    color: 'white',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 6,
  },
  settingsSubtitle: {
    color: 'rgba(255,255,255,0.68)',
    marginTop: 4,
    lineHeight: 18,
  },
  settingsDone: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  settingsDoneText: {
    color: 'white',
    fontWeight: '900',
  },
  settingsSection: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18,
    padding: 12,
  },
  settingsSectionTitle: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 14,
    fontWeight: '900',
  },
  settingsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  segmentChip: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  segmentChipActive: {
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.11)',
  },
  segmentChipText: {
    color: 'white',
    fontWeight: '900',
  },
});
