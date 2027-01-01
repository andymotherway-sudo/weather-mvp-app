import { auroraFactors, currentAuroraHour } from '../lib/aurora/assessment';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';

import { AstroForecastTimeline } from '../../components/astro/AstroForecastTimeline';
import { ObservingConditionsCard } from '../../components/astro/ObservingConditionsCard';
import { MoonDarknessCard } from '../../components/astro/MoonDarknessCard';
import { AnimatedPageBackground } from '../../components/backgrounds/AnimatedPageBackground';
import { LearnMoreModal } from '../../components/common/LearnMoreModal';
import {
  NerdyExplainModal,
  type ExplainPayload,
} from '../../components/common/NerdyExplainModal';
import { OmniChip } from '../../components/common/OmniChip';
import { OmniMetricTile } from '../../components/common/OmniMetricTile';
import { OmniSectionHeader } from '../../components/common/OmniSectionHeader';
import { OmniSourceMeta } from '../../components/common/OmniSourceMeta';
import { OmniStatusCard } from '../../components/common/OmniStatusCard';

import { usePlace } from '../context/PlaceContext';
import { typography } from '../../styles/typography';
import { toLocalLabel, useLocationAstroForecast } from '../lib/astro/locationAstro';
import { hasPrecipitationSignal } from '../lib/astro/skyScore';
import { writeSkyScoreWidgetCache } from '../lib/astro/skyScoreCache';
import { formatBzDirection } from '../lib/spaceweather/bz';

import { OMNI_HEADER_MARK, OMNI_TAB_LOGO_STYLE } from '../lib/brand/assets';
import {
  fetchLatestTerminatorEarthDisk,
  type EarthDiskImage,
  type EarthDiskView,
} from '../lib/spaceweather/earthDisk';
import { useMarsInsightWeather, useSpaceWeatherSummary } from '../lib/spaceweather/hooks';
import { maybeCreateSolarEventCapture } from '../lib/spaceweather/solarCapture';
import { useSpaceWeatherEvents } from '../lib/spaceweather/useSpaceWeatherEvents';
import { useAppChrome } from '../lib/theme/useAppChrome';

const EARTH_DISK_REFRESH_MS = 60 * 60 * 1000;

function fmtUpdated(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

function fmtEventTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

function kpNarrative(kp?: number) {
  if (kp == null || Number.isNaN(kp)) return '—';
  if (kp < 3) return 'Quiet geomagnetic conditions';
  if (kp < 5) return 'Active geomagnetic conditions';
  if (kp < 7) return 'Geomagnetic storm conditions';
  return 'Strong storm – intense geomagnetic activity';
}

function noaaScaleNarrative(kind: 'G' | 'R' | 'S', level: number | null) {
  if (level == null) return `${kind}— · unavailable`;
  const labels = kind === 'G' ? ['No geomagnetic storm', 'Minor geomagnetic storm'] : kind === 'R' ? ['No radio blackout', 'Minor radio blackout'] : ['No solar radiation storm', 'Minor solar radiation storm'];
  return `${kind}${level} · ${labels[Math.min(level, 1)]}`;
}



function extractIsoWallClockParts(value: unknown) {
  if (typeof value !== 'string') return null;

  const s = value.trim();
  if (!s) return null;

  const m = s.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/
  );
  if (!m) return null;

  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: Number(m[4]),
    minute: Number(m[5]),
  };
}

function wallClockToSortableMs(parts: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}) {
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0, 0);
}

function getNowSortableMs(timeZone?: string) {
  if (timeZone) {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const parts = fmt.formatToParts(new Date());
    const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');

    return wallClockToSortableMs({
      year: pick('year'),
      month: pick('month'),
      day: pick('day'),
      hour: pick('hour'),
      minute: pick('minute'),
    });
  }

  const now = new Date();
  return wallClockToSortableMs({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
  });
}

function getNoaaScaleLevel(raw: any): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;

  if (
    raw &&
    typeof raw === 'object' &&
    typeof raw.scale === 'number' &&
    Number.isFinite(raw.scale)
  ) {
    return raw.scale;
  }

  return null;
}

function solarWindBand(speed: number) {
  if (!Number.isFinite(speed)) return { label: 'Unknown', index: 0 };
  if (speed < 350) return { label: 'Slow', index: 0 };
  if (speed < 500) return { label: 'Typical', index: 1 };
  if (speed < 700) return { label: 'Fast', index: 2 };
  return { label: 'Very fast', index: 3 };
}

function fmtMarsTemp(value: number | null | undefined) {
  if (value == null) return '—';
  return `${Math.round(value)}°C`;
}

function fmtMarsPressure(value: number | null | undefined) {
  if (value == null) return '—';
  return `${Math.round(value)} Pa`;
}

function fmtMarsWind(value: number | null | undefined) {
  if (value == null) return '—';
  return `${value.toFixed(1)} m/s`;
}

function LearnRow({
  label = 'wxLearn',
  onPress,
}: {
  label?: string;
  onPress: () => void;
}) {
  return <OmniChip label={label} size="compact" onPress={onPress} />;
}

type SolarViewOption = {
  id: string;
  label: string;
  source: string;
  description: string;
  imageUrl: string;
  topicId: string;
};

type SpaceMode = 'tonight' | 'hourly' | 'map' | 'space' | 'solar' | 'mars';

const SPACE_MODES: Array<{ id: SpaceMode; label: string }> = [
  { id: 'tonight', label: 'Tonight' },
  { id: 'hourly', label: 'Hourly' },
  { id: 'map', label: 'Astro Map' },
  { id: 'space', label: 'Space Wx' },
  { id: 'solar', label: 'Solar' },
  { id: 'mars', label: 'Mars' },
];

const SOLAR_VIEWS: SolarViewOption[] = [
  {
    id: 'continuum',
    label: 'Continuum',
    source: 'SDO HMI',
    description: 'Visible-light solar disk showing sunspots and broad surface structure.',
    imageUrl: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMIIC.jpg',
    topicId: 'solar-view-continuum',
  },
  {
    id: 'magnetogram',
    label: 'Magnetogram',
    source: 'SDO HMI',
    description: 'Magnetic field map highlighting active regions and polarity boundaries.',
    imageUrl: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_HMIB.jpg',
    topicId: 'solar-view-magnetogram',
  },
  {
    id: 'euv171',
    label: 'EUV 171',
    source: 'SDO AIA',
    description: 'Cooler coronal loops and magnetic arcades in the upper atmosphere.',
    imageUrl: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0171.jpg',
    topicId: 'solar-view-euv171',
  },
  {
    id: 'euv193',
    label: 'EUV 193',
    source: 'SDO AIA',
    description: 'Coronal holes and hotter active corona, useful for solar wind source regions.',
    imageUrl: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0193.jpg',
    topicId: 'solar-view-euv193',
  },
  {
    id: 'euv304',
    label: 'EUV 304',
    source: 'SDO AIA',
    description: 'Chromosphere and prominences around the limb of the Sun.',
    imageUrl: 'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg',
    topicId: 'solar-view-euv304',
  },
  {
    id: 'lasco',
    label: 'Coronagraph',
    source: 'SOHO LASCO C2',
    description: 'Outer corona view used to spot CMEs moving away from the Sun.',
    imageUrl: 'https://soho.nascom.nasa.gov/data/realtime/c2/512/latest.jpg',
    topicId: 'solar-view-coronagraph',
  },
];

export default function SolarScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { chrome } = useAppChrome();
  const isFocused = useIsFocused();
  const { active } = usePlace();

  const [spaceMode, setSpaceMode] = useState<SpaceMode>('tonight');
  const { data, loading, error, refreshing, refresh } = useSpaceWeatherSummary(isFocused && (spaceMode === 'tonight' || spaceMode === 'space' || spaceMode === 'solar'));
  const {
    data: mars,
    loading: marsLoading,
    error: marsError,
    refreshing: marsRefreshing,
    refresh: refreshMars,
  } = useMarsInsightWeather(isFocused && spaceMode === 'mars');
  const { events, loading: eventsLoading, error: eventsError } = useSpaceWeatherEvents(7, isFocused && (spaceMode === 'tonight' || spaceMode === 'solar'));

  const {
    data: astro,
    loading: astroLoading,
    refreshing: astroRefreshing,
    error: astroError,
    refresh: refreshAstro,
  } = useLocationAstroForecast({
    lat: active?.lat,
    lon: active?.lon,
    placeName: active?.name,
    enabled: isFocused && !!active && (spaceMode === 'tonight' || spaceMode === 'hourly'),
  });

  const localHour = currentAuroraHour(astro?.hours ?? [], astro?.timezone);
  const localAurora = auroraFactors({ latitude: active?.lat, kp: data?.kp, geomagneticTime: data?.kpObservedAt,
    isDark: localHour?.isTrueDark, cloudPct: localHour?.cloudTotal, weatherTime: localHour ? astro?.generatedAt : null });

  const [explainOpen, setExplainOpen] = useState(false);
  const [explainPayload, setExplainPayload] = useState<ExplainPayload | null>(null);
  const [learnOpen, setLearnOpen] = useState(false);
  const [learnTopicId, setLearnTopicId] = useState<string | undefined>(undefined);
  const [solarViewId, setSolarViewId] = useState<string>(SOLAR_VIEWS[0].id);
  const [solarImageState, setSolarImageState] = useState<Record<string, 'idle' | 'loading' | 'loaded' | 'error'>>(
    {}
  );
  const [earthDiskView, setEarthDiskView] = useState<EarthDiskView>('goes-east');
  const [earthDisk, setEarthDisk] = useState<EarthDiskImage | null>(null);
  const [earthDiskLoading, setEarthDiskLoading] = useState(true);
  const [earthDiskError, setEarthDiskError] = useState<string | null>(null);
  const [earthDiskImageState, setEarthDiskImageState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [openDetailSections, setOpenDetailSections] = useState<Record<string, boolean>>({});
  const [showAllSwpcAlerts, setShowAllSwpcAlerts] = useState(false);
  const pageScrollRef = useRef<ScrollView>(null);
  const sectionYRef = useRef<Partial<Record<SpaceMode, number>>>({});
  const earthDiskRefreshInFlightRef = useRef(false);
  const solarCaptureRunKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isFocused) return;
    if (!astro) return;
    writeSkyScoreWidgetCache(astro).catch(() => {});
  }, [astro, isFocused]);

  const solarCaptureEventSignature = useMemo(
    () => events.map((event) => event.id).join('|'),
    [events]
  );

  useEffect(() => {
    if (!isFocused) return;
    if (!data || eventsLoading) return;
    const key = `${data.updatedAt ?? 'space'}|${data.noaaScalesUpdatedAt ?? 'scale'}|${solarCaptureEventSignature}`;
    if (solarCaptureRunKeyRef.current === key) return;
    solarCaptureRunKeyRef.current = key;
    maybeCreateSolarEventCapture({ summary: data, events }).catch(() => {});
  }, [data, events, eventsLoading, solarCaptureEventSignature, isFocused]);

  const openExplain = (p: ExplainPayload) => {
    setExplainPayload(p);
    setExplainOpen(true);
  };

  const openLearnTopic = useCallback((topicId?: string) => {
    setLearnTopicId(topicId ?? undefined);
    setLearnOpen(true);
  }, []);

  const refreshEarthDisk = useCallback(async () => {
    if (earthDiskRefreshInFlightRef.current) return;
    earthDiskRefreshInFlightRef.current = true;
    setEarthDiskLoading(true);
    setEarthDiskError(null);
    setEarthDiskImageState('loading');
    try {
      const next = await fetchLatestTerminatorEarthDisk(earthDiskView === 'goes-west' ? 'west' : 'east');
      setEarthDisk(next);
    } catch (err: any) {
      setEarthDiskError(err?.message ? String(err.message) : 'Earth disk unavailable right now.');
    } finally {
      earthDiskRefreshInFlightRef.current = false;
      setEarthDiskLoading(false);
    }
  }, [earthDiskView]);

  const onRefreshAll = async () => {
    try {
      await Promise.allSettled([
        Promise.resolve(refresh()),
        Promise.resolve(refreshAstro()),
        Promise.resolve(refreshMars()),
        Promise.resolve(refreshEarthDisk()),
      ]);
    } catch {
      // no-op
    }
  };

  useEffect(() => {
    if (!isFocused) return;
    refreshEarthDisk();
  }, [refreshEarthDisk, isFocused]);

  useEffect(() => {
    if (!isFocused) return;
    const timer = setInterval(() => {
      refreshEarthDisk();
    }, EARTH_DISK_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refreshEarthDisk, isFocused]);

  const isRefreshing = refreshing || astroRefreshing || marsRefreshing || earthDiskLoading;
  const chartHours = useMemo(() => {
    const hours = astro?.hours ?? [];
    if (!hours.length) return hours;

    const nowSortable = getNowSortableMs(astro?.timezone);
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let i = 0; i < hours.length; i++) {
      const parts = extractIsoWallClockParts(hours[i]?.time);
      if (!parts) continue;

      const hourSortable = wallClockToSortableMs(parts);
      const distance = Math.abs(hourSortable - nowSortable);

      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }

    return hours.slice(bestIndex, bestIndex + 72);
  }, [astro]);

  const skyScoreTone = (score?: number | null) => {
    if (score == null || !Number.isFinite(score)) return '#BAE6FD';
    if (score >= 85) return '#22C55E';
    if (score >= 70) return '#84CC16';
    if (score >= 55) return '#FACC15';
    if (score >= 35) return '#FB923C';
    return '#EF4444';
  };

  const cloudTone = (value?: number | null) => {
    if (value == null || !Number.isFinite(value)) return '#BAE6FD';
    if (value <= 20) return '#65F08A';
    if (value <= 50) return '#FACC15';
    if (value <= 75) return '#FB923C';
    return '#EF4444';
  };

  const formatCloudPct = (value?: number | null) =>
    value == null || !Number.isFinite(value) ? '--' : `${Math.round(value)}%`;

  const formatTemperature = (value?: number | null) =>
    value == null || !Number.isFinite(value) ? '--' : `${Math.round((value * 9) / 5 + 32)}°F`;

  const formatWind = (value?: number | null) =>
    value == null || !Number.isFinite(value) ? '--' : `${Math.round(value * 2.23694)} mph`;

  const formatVisibility = (value?: number | null) => {
    if (value == null || !Number.isFinite(value)) return '--';
    const miles = value / 1609.344;
    return miles >= 10 ? '10+ mi' : `${miles.toFixed(miles < 2 ? 1 : 0)} mi`;
  };

  const registerSpaceSection = (mode: SpaceMode) => (event: LayoutChangeEvent) => {
    sectionYRef.current[mode] = event.nativeEvent.layout.y;
  };

  const scrollToSpaceMode = (mode: SpaceMode) => {
    if (mode === 'map') {
      router.push('/(tabs)/astro-map');
      return;
    }
    setSpaceMode(mode);
    requestAnimationFrame(() => {
      const targetY = sectionYRef.current[mode] ?? 0;
      pageScrollRef.current?.scrollTo({ y: Math.max(0, targetY - 10), animated: true });
    });
  };

  const renderSpaceModeRail = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.spaceModeRail}
      style={styles.spaceModeScroll}
    >
      {SPACE_MODES.map((mode) => (
        <OmniChip
          key={mode.id}
          label={mode.label}
          active={spaceMode === mode.id}
          onPress={() => scrollToSpaceMode(mode.id)}
        />
      ))}
    </ScrollView>
  );

  const renderSpaceOverviewCard = () => {
    const peakScore = astro?.peakScore;
    const bestWindow = astro?.bestStartTime
      ? `${toLocalLabel(astro.bestStartTime, astro.timezone)}${astro.bestEndTime ? `-${toLocalLabel(astro.bestEndTime, astro.timezone)}` : ''}`
      : 'Pending';
    const cloudHour =
      astro?.tonightHours?.find((hour) => hour.score === peakScore) ??
      chartHours.find((hour) => hour.score === peakScore) ??
      astro?.tonightHours?.[0] ??
      chartHours[0];
    const cloudProfileTime = cloudHour?.timeLabel ? `${cloudHour.timeLabel} forecast` : 'Best-window forecast';
    const cloudTotal = formatCloudPct(cloudHour?.cloudTotal);
    const precipitationNow = astro
      ? hasPrecipitationSignal({
          precipitationMm: astro.currentPrecipitationMm,
          weatherCode: astro.currentWeatherCode,
        })
      : false;
    const cloudyNow = (astro?.currentCloudTotal ?? 0) >= 85;
    const currentConditionNotice = precipitationNow
      ? 'Forecast model indicates precipitation now'
      : cloudyNow
        ? `Cloudy model estimate now (${Math.round(astro?.currentCloudTotal ?? 0)}% cloud cover)`
        : null;
    const kpValue = data?.kp != null && Number.isFinite(data.kp) ? data.kp.toFixed(1) : '--';
    const auroraValue = localAurora.summary;
    const skyGlow = astro?.site?.bortleClass != null
      ? `Bortle ${astro.site.bortleClass}`
      : astro?.site?.bortleLabel ?? '--';
    const elevation = astro?.site?.elevationM != null && Number.isFinite(astro.site.elevationM)
      ? `${Math.round(astro.site.elevationM)} m`
      : '--';
    const aerosols = astro?.aerosols?.label ?? (astro?.aerosols?.index != null ? astro.aerosols.index.toFixed(2) : '--');
    const moon = cloudHour?.moonIsUp
      ? `${cloudHour.moonIlluminationPct == null ? 'Up' : `${Math.round(cloudHour.moonIlluminationPct)}% up`}`
      : 'Down';

    return (
      <View style={[themedCard, styles.spaceOverviewCard]}>
        <View style={styles.spaceOverviewTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.eyebrow}>OBSERVING DASHBOARD</Text>
            <Text style={styles.spaceOverviewTitle}>Tonight&apos;s observing outlook</Text>
          </View>
          <OmniChip
            label="How it works"
            size="compact"
            onPress={() => openLearnTopic('astro-sky-score')}
          />
        </View>

        <View style={styles.spaceHeroGrid}>
          <View style={[styles.spaceScorePanel, { borderColor: skyScoreTone(peakScore) }]}>
            <Text style={styles.spaceHeroLabel}>SKY SCORE</Text>
            <Text style={[styles.spaceScoreValue, { color: skyScoreTone(peakScore) }]}>
              {peakScore == null ? '--' : peakScore}
            </Text>
            <Text style={styles.spaceScoreSuffix}>/100</Text>
            <Text style={styles.spaceHeroHint}>{astro?.peakLabel ?? 'Forecast pending'}</Text>
          </View>
          <View style={styles.spaceWindowPanel}>
            <Text style={styles.spaceHeroLabel}>TONIGHT&apos;S BEST VIEWING</Text>
            <Text style={styles.spaceWindowValue} numberOfLines={1}>{bestWindow}</Text>
            <Text style={styles.spaceWindowHint} numberOfLines={2}>
              {astro?.bestSummary ?? 'Waiting for a local observing forecast.'}
            </Text>
          </View>
        </View>

        {currentConditionNotice ? (
          <View style={styles.spacePrecipitationNotice}>
            <Text style={styles.spacePrecipitationTitle}>{currentConditionNotice}</Text>
            <Text style={styles.spacePrecipitationText}>
              This modeled estimate matters for daylight solar observing as well as night-sky viewing. It is not a local sky observation and can differ from what you see. The viewing window and cloud profile below describe a separate forecast opportunity.
            </Text>
          </View>
        ) : null}

        <View style={styles.spaceCloudPanel}>
          <View style={styles.spaceCloudHeader}>
            <Text style={styles.spaceCloudTitle}>Forecast cloud profile</Text>
            <Text style={styles.spaceCloudMeta}>{cloudProfileTime} · Total {cloudTotal}</Text>
          </View>
          <View style={styles.spaceCloudGrid}>
            <OmniMetricTile label="Low" value={formatCloudPct(cloudHour?.cloudLow)} hint="Horizon" tone={cloudTone(cloudHour?.cloudLow)} style={styles.cloudLayerTile} />
            <OmniMetricTile label="Mid" value={formatCloudPct(cloudHour?.cloudMid)} hint="Detail" tone={cloudTone(cloudHour?.cloudMid)} style={styles.cloudLayerTile} />
            <OmniMetricTile label="High" value={formatCloudPct(cloudHour?.cloudHigh)} hint="Transparency" tone={cloudTone(cloudHour?.cloudHigh)} style={styles.cloudLayerTile} />
          </View>
        </View>

        <View style={styles.spaceMetricGrid}>
          <OmniMetricTile compact label="Transparency" value={aerosols} hint="Aerosol context" tone="#67E8F9" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Visibility" value={formatVisibility(cloudHour?.visibilityM)} hint="At best window" tone="#93C5FD" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Wind" value={formatWind(cloudHour?.windMps)} hint={cloudHour?.gustMps != null ? `Gusts ${formatWind(cloudHour.gustMps)}` : 'At best window'} tone="#7DD3FC" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Temperature" value={formatTemperature(cloudHour?.temperatureC)} hint={cloudHour?.humidityPct != null ? `${Math.round(cloudHour.humidityPct)}% humidity` : 'At best window'} tone="#FB923C" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Sky glow" value={skyGlow} hint={astro?.site?.bortleLabel ?? 'Site context'} tone="#C4B5FD" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Elevation" value={elevation} hint={astro?.site?.elevationSource ?? 'Terrain unavailable'} tone="#A7F3D0" style={styles.spaceDashboardMetric} />
          <OmniMetricTile compact label="Moon" value={moon} hint={astro?.moonPhaseLabel ?? 'Moonlight'} tone="#E2E8F0" style={styles.spaceDashboardMetric} />
          <OmniMetricTile
            label="Kp"
            value={kpValue}
            hint={data ? kpNarrative(data.kp) : 'Space weather pending'}
            tone="#FBBF24"
            style={styles.spaceDashboardMetric}
            compact
          />
          <OmniMetricTile
            label="Aurora"
            value={auroraValue}
            hint={localAurora.darkness + ' · ' + localAurora.clouds}
            tone="#67E8F9"
            style={styles.spaceDashboardMetric}
            compact
          />
        </View>
      </View>
    );
  };

  const renderKpGauge = (kp: number) => {
    const segments = Array.from({ length: 9 }, (_, i) => i + 1);

    return (
      <View style={styles.kpGaugeContainer}>
        <View style={styles.kpGaugeRow}>
          {segments.map((value) => {
            const activeSeg = kp >= value - 0.5;
            let color = '#16a34a';
            if (value >= 4 && value < 6) color = '#facc15';
            if (value >= 6 && value < 7) color = '#f97316';
            if (value >= 7) color = '#ef4444';

            return (
              <View
                key={value}
                style={[
                  styles.kpSegment,
                  {
                    backgroundColor: activeSeg ? color : '#111827',
                    borderColor: color,
                  },
                ]}
              />
            );
          })}
        </View>

        <View style={styles.kpGaugeLabels}>
          <Text style={styles.smallText}>0</Text>
          <Text style={styles.smallText}>3</Text>
          <Text style={styles.smallText}>5</Text>
          <Text style={styles.smallText}>7</Text>
          <Text style={styles.smallText}>9</Text>
        </View>
      </View>
    );
  };

  const renderSpeedDial = (speed: number) => {
    const band = solarWindBand(speed);
    const bands = ['Slow', 'Typical', 'Fast', 'Very fast'];

    return (
      <View style={styles.speedMeterContainer}>
        <View style={styles.speedMeterHeader}>
          <Text style={styles.speedMeterValue}>{Math.round(speed)} km/s</Text>
          <View style={styles.speedMeterBadge}>
            <Text style={styles.speedMeterBadgeText}>{band.label}</Text>
          </View>
        </View>

        <View style={styles.speedMeterRow}>
          {bands.map((label, idx) => {
            const activeSeg = idx <= band.index;
            return (
              <View
                key={label}
                style={[
                  styles.speedMeterSeg,
                  activeSeg && styles.speedMeterSegActive,
                ]}
              />
            );
          })}
        </View>

        <View style={styles.speedMeterLabels}>
          <Text style={styles.smallText}>Slow</Text>
          <Text style={styles.smallText}>Typical</Text>
          <Text style={styles.smallText}>Fast</Text>
          <Text style={styles.smallText}>Very fast</Text>
        </View>

        <Text style={styles.smallText}>
          Solar wind is the stream of charged particles from the Sun. Around
          350–500 km/s is typical; above 500 km/s is increasingly fast.
        </Text>
      </View>
    );
  };

  const renderAuroraBar = (_kp: number) => (
    <View style={styles.auroraContainer}>
      <Text style={styles.smallText}>{localAurora.summary}</Text>
      <Text style={styles.smallText}>{localAurora.limitation}</Text>
    </View>
  );

  function renderable(v: any): string {
    if (v == null) return '—';
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    ) {
      return String(v);
    }

    if (typeof v === 'object') {
      if (typeof (v as any).message === 'string' && (v as any).message) {
        return (v as any).message;
      }

      const scale = (v as any).scale;
      const text = (v as any).text;

      if (typeof scale === 'number') {
        return `${scale}${typeof text === 'string' && text ? ` • ${text}` : ''}`;
      }

      try {
        return JSON.stringify(v);
      } catch {
        return '[object]';
      }
    }

    return String(v);
  }

  const renderWindHistory = (embedded = false) => {
    if (!data?.windHistory?.length) return null;

    const history = data.windHistory;
    const speeds = history.map((s) => s.speed).filter((v) => Number.isFinite(v));
    const minSpeed = Math.min(...speeds);
    const maxSpeed = Math.max(...speeds);
    const latestSpeed = speeds[speeds.length - 1];
    const startSpeed = speeds[0];
    const speedDelta = latestSpeed - startSpeed;
    const sampleCount = history.length;
    const historyDurationMinutes = history.length > 1
      ? Math.max(1, Math.round((Date.parse(history[history.length - 1].time) - Date.parse(history[0].time)) / 60000))
      : 0;
    const approxMinutes = Math.max(5, (sampleCount - 1) * 5);
    const yMin = Math.max(250, Math.floor((minSpeed - 20) / 25) * 25);
    const yMax = Math.max(yMin + 75, Math.ceil((maxSpeed + 20) / 25) * 25);
    const slowMax = 400;
    const typicalMax = 550;
    const chartW = 320;
    const chartH = 120;
    const padL = 38;
    const padR = 14;
    const padT = 12;
    const padB = 24;
    const innerW = chartW - padL - padR;
    const innerH = chartH - padT - padB;
    const speedRange = Math.max(1, yMax - yMin);
    const yFor = (speed: number) => padT + (1 - (speed - yMin) / speedRange) * innerH;
    const xFor = (index: number) =>
      padL + (history.length <= 1 ? 0 : (index / (history.length - 1)) * innerW);
    const gridTicks = [yMax, Math.round((yMax + yMin) / 2), yMin];
    const speedPath = history
      .map((sample, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(sample.speed).toFixed(1)}`)
      .join(' ');
    const latestPoint = { x: xFor(history.length - 1), y: yFor(latestSpeed) };
    const trendLabel =
      Math.abs(speedDelta) < 10 ? 'Steady' : speedDelta > 0 ? 'Rising' : 'Falling';
    const bz = data.imf?.bzGsmNt;
    const bzLabel = formatBzDirection(bz);

    return (
      <View style={embedded ? styles.embeddedPanel : themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Solar Wind Speed · last {historyDurationMinutes || '—'} min</Text>
          <LearnRow
            onPress={() =>
              openExplain({
                title: 'Solar wind speed history',
                summary:
                  'This mini chart shows recent upstream solar wind speed changes.',
                whyItMatters:
                  'Speed alone doesn’t guarantee geomagnetic activity, but rising speed can amplify impacts when Bz turns south.',
                howComputed:
                  'Bars are recent NOAA SWPC plasma samples. The background bands are calibrated from recent samples (percentile-based) and smoothed.',
                confidence: 'medium',
                learnTopicId: 'solar-wind',
              })
            }
          />
        </View>

        <View style={styles.historyChartFrame}>
          <Svg width="100%" height={chartH} viewBox={`0 0 ${chartW} ${chartH}`}>
            {gridTicks.map((tick) => {
              const y = yFor(tick);
              return (
                <React.Fragment key={tick}>
                  <Line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
                  <SvgText x={padL - 8} y={y + 4} fontSize="10" fontWeight="700" fill="rgba(255,255,255,0.48)" textAnchor="end">
                    {Math.round(tick)}
                  </SvgText>
                </React.Fragment>
              );
            })}
            <Line x1={latestPoint.x} y1={padT} x2={latestPoint.x} y2={chartH - padB} stroke="rgba(125,211,252,0.18)" strokeWidth={1} />
            <Path d={speedPath} stroke="#7dd3fc" strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={latestPoint.x} cy={latestPoint.y} r={4.5} fill="#e0f2fe" />
            <SvgText x={padL} y={chartH - 6} fontSize="10" fontWeight="700" fill="rgba(255,255,255,0.46)" textAnchor="start">
              Earlier
            </SvgText>
            <SvgText x={chartW - padR} y={chartH - 6} fontSize="10" fontWeight="700" fill="rgba(255,255,255,0.46)" textAnchor="end">
              Now
            </SvgText>
          </Svg>
        </View>

        <View style={styles.historySummaryRow}>
          <View style={styles.historyMetricPill}>
            <Text style={styles.historyMetricLabel}>Now</Text>
            <Text style={styles.historyMetricValue}>{Math.round(latestSpeed)} km/s</Text>
          </View>
          <View style={styles.historyMetricPill}>
            <Text style={styles.historyMetricLabel}>Trend</Text>
            <Text style={styles.historyMetricValue}>
              {trendLabel} {speedDelta >= 0 ? '+' : ''}
              {Math.round(speedDelta)}
            </Text>
          </View>
          <View style={styles.historyMetricPill}>
            <Text style={styles.historyMetricLabel}>Range</Text>
            <Text style={styles.historyMetricValue}>
              {Math.round(minSpeed)}–{Math.round(maxSpeed)}
            </Text>
          </View>
        </View>
        <Text style={styles.smallText}>
          Approx. {approxMinutes} min trace. {bzLabel}. Speed is most useful when paired with IMF direction, not by itself.
        </Text>

        <View style={styles.historyLabels}>
          <Text style={styles.smallText}>Earlier</Text>
          <Text style={styles.smallText}>
            Bands: ≤{Math.round(slowMax)} (slow) • ≤{Math.round(typicalMax)}{' '}
            (typical) • &gt;{Math.round(typicalMax)} (fast)
          </Text>
          <Text style={styles.smallText}>Now</Text>
        </View>
      </View>
    );
  };

  const renderRecentEvents = () => {
  return (
    <View style={themedCard}>
      <View style={styles.cardHeaderRow}>
        <Text style={styles.cardTitle}>Recent Space Events</Text>
        <LearnRow
          onPress={() =>
            openExplain({
              title: 'NASA DONKI events',
              summary:
                'A curated feed of notable events: flares, CMEs, particle events, and storm reports.',
              whyItMatters:
                'Helps you understand why conditions might change over the next 1–3 days.',
              howComputed: 'NASA DONKI API queried over the last 7 days.',
              confidence: 'high',
              learnTopicId: 'donki-events',
            })
          }
        />
      </View>

      {eventsLoading ? (
        <Text style={styles.smallText}>Loading events…</Text>
      ) : eventsError ? (
        <>
          <Text style={styles.smallText}>{eventsError}</Text>
          <Text style={styles.smallText}>
            This usually means the NASA DONKI feed or proxy timed out, rate-limited, or returned an upstream error.
          </Text>
          <Text style={styles.smallText}>Source: NASA DONKI</Text>
        </>
      ) : events?.length ? (
        <>
          {events.slice(0, 4).map((e) => (
            <View key={e.id} style={{ marginBottom: 10 }}>
              <Text style={{ color: '#E5E7EB', fontWeight: '700' }}>
                {e.type}
                {e.level ? ` • ${e.level}` : ''}
              </Text>
              <Text style={styles.smallText}>{fmtEventTime(e.startTime)}</Text>
              <Text style={{ color: '#D1D5DB', fontSize: 13, lineHeight: 18 }}>
                {e.summary}
              </Text>
            </View>
          ))}
          <Text style={styles.smallText}>Source: NASA DONKI</Text>
        </>
      ) : (
        <>
          <Text style={styles.smallText}>
            No recent events returned for the last 7 days.
          </Text>
          <Text style={styles.smallText}>Source: NASA DONKI</Text>
        </>
      )}
    </View>
  );
};

  const renderStormSignal = () => {
    if (!data?.incomingStorm) return null;
    const signal = data.incomingStorm;
    const tone =
      signal.level === 'storm-underway'
        ? styles.stormSevere
        : signal.level === 'storm-likely'
          ? styles.stormElevated
          : signal.level === 'watch'
            ? styles.stormWatch
            : styles.stormQuiet;
    return (
      <View style={[themedCard, tone]}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>OMNIwx Incoming Storm Assessment</Text>
          <Text style={styles.stormScore}>{signal.score}</Text>
        </View>
        <Text style={styles.stormLabel}>{signal.label}</Text>
        <Text style={styles.cardBody}>{signal.summary}</Text>
        <Text style={styles.smallText}>Derived from current space-weather indicators; not an official NOAA watch or warning.</Text>
      </View>
    );
  };

  const renderSwpcAlerts = () => {
    const alerts = data?.swpcAlerts ?? [];
    if (!alerts.length) return null;
    const visibleAlerts = showAllSwpcAlerts ? alerts : alerts.slice(0, 3);
    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>SWPC Watches & Alerts</Text>
          <View style={styles.cardHeaderActions}>
            <LearnRow onPress={() => openLearnTopic('swpc-alerts')} />
            <Text style={styles.alertCount}>{alerts.length}</Text>
          </View>
        </View>
        {visibleAlerts.map((alert) => (
          <View key={alert.id} style={styles.swpcAlertItem}>
            <View style={styles.swpcAlertHeader}>
              <Text style={styles.swpcAlertSeverity}>{alert.severity.toUpperCase()}</Text>
              <Text style={styles.smallText}>{alert.issuedAt ? fmtUpdated(alert.issuedAt) : 'Issued time unavailable'}</Text>
            </View>
            <Text style={styles.swpcAlertTitle}>{alert.title}</Text>
            <Text style={styles.smallText} numberOfLines={4}>{alert.message}</Text>
          </View>
        ))}
        {alerts.length > 3 ? (
          <Pressable style={styles.showAllAlertsButton} onPress={() => setShowAllSwpcAlerts((v) => !v)}>
            <Text style={styles.showAllAlertsText}>
              {showAllSwpcAlerts ? 'Show fewer alerts' : `Show all ${alerts.length} alerts`}
            </Text>
          </Pressable>
        ) : null}
        <Text style={styles.smallText}>Source: NOAA SWPC alerts</Text>
      </View>
    );
  };

  const renderSourceFreshness = () => {
    const sources = data?.sources ?? [];
    if (!sources.length) return null;
    return (
      <View style={themedCard}>
        <Text style={styles.cardTitle}>Source Freshness</Text>
        {sources.map((source) => (
          <OmniSourceMeta
            key={source.id}
            source={source.label}
            updated={source.provider}
            freshness={source.freshness}
            ageMinutes={source.ageMinutes}
            style={styles.sourceRow}
          />
        ))}
      </View>
    );
  };

  const contentPad = useMemo(
    () => ({
      paddingTop: Math.max(20, insets.top * 0.4),
      paddingBottom: Math.max(18, insets.bottom + 18),
    }),
    [insets.top, insets.bottom]
  );
  const themedCard = useMemo(
    () => [styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }],
    [chrome.border, chrome.cardStrong]
  );
  const themedErrorCard = useMemo(
    () => [styles.cardError, { borderColor: chrome.borderStrong }],
    [chrome.borderStrong]
  );

  const astroReady = !!astro;
  const showAstroLoading = astroLoading && !astro;
  const showSpaceWeatherLoading = loading && !data;
  const activeSolarView = useMemo(
    () => SOLAR_VIEWS.find((view) => view.id === solarViewId) ?? SOLAR_VIEWS[0],
    [solarViewId]
  );
  const activeSolarImageState = solarImageState[activeSolarView.id] ?? 'idle';

  const toggleDetailSection = useCallback((key: string) => {
    setOpenDetailSections((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  const renderNoaaScaleTile = (k: 'G' | 'R' | 'S') => {
    const raw = (data as any)?.noaaScales?.[k];
    const scale = getNoaaScaleLevel(raw);
    const text =
      raw &&
      typeof raw === 'object' &&
      typeof raw.text === 'string'
        ? raw.text
        : undefined;
    const title =
      k === 'G'
        ? 'Geomagnetic Storms'
        : k === 'R'
          ? 'Radio Blackouts'
          : 'Solar Radiation Storms';

    return (
      <Pressable
        key={k}
        onPress={() =>
          openExplain({
            title: `NOAA ${k}-scale`,
            summary:
              scale == null
                ? `Current ${k}-scale status is unavailable.`
                : `Current ${k}-scale status is ${k}${scale}.`,
            whyItMatters: 'These are impact-focused summary scales.',
            howComputed: 'From NOAA SWPC scales feed.',
            confidence: 'high',
            learnTopicId: 'noaa-scales',
          })
        }
        style={styles.noaaStatusTile}
      >
        <Text style={styles.statusTileTitle}>{title}</Text>
        <Text style={styles.statusTileLabel}>{k} Scale</Text>
        <Text style={styles.noaaStatusValue}>{scale == null ? `${k}—` : `${k}${scale}`}</Text>
        {text ? <Text style={styles.statusTileBody} numberOfLines={2}>{text}</Text> : null}
      </Pressable>
    );
  };

  const renderSpaceWeatherNowCard = () => {
    if (!data) return null;

    const gScale = getNoaaScaleLevel((data as any).noaaScales?.G);
    const rScale = getNoaaScaleLevel((data as any).noaaScales?.R);
    const sScale = getNoaaScaleLevel((data as any).noaaScales?.S);
    const status = data.incomingStorm?.label ?? kpNarrative(data.kp);

    return (
      <View style={[themedCard, styles.nowHeroCard]}>
        <View style={styles.nowHeroHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>SPACE WEATHER NOW</Text>
            <Text style={styles.nowStatus} numberOfLines={2}>{status}</Text>
          </View>
          <Text style={styles.nowUpdated}>
            Last updated: {fmtUpdated(data.updatedAt)}
          </Text>
        </View>

        <View style={styles.nowHeroGrid}>
          <Pressable style={styles.kpHeroBlock} onPress={() => openLearnTopic('kp')}>
            <Text style={styles.statusTileLabel}>Kp</Text>
            <Text style={styles.kpHeroValue}>{data.kp.toFixed(1)}</Text>
            <Text style={styles.statusTileBody}>{kpNarrative(data.kp)}</Text>
          </Pressable>
          <Pressable style={styles.auroraHeroBlock} onPress={() => openLearnTopic('kp')}>
            <Text style={styles.statusTileLabel}>Aurora</Text>
            <Text style={styles.auroraHeroValue}>{localAurora.summary}</Text>
            <Text style={styles.statusTileBody}>{localAurora.darkness + ' · ' + localAurora.clouds}</Text>
          </Pressable>
        </View>

        <View style={styles.scaleMiniRow}>
          <Pressable style={styles.scaleMiniTile} onPress={() => openLearnTopic('noaa-scales')}>
            <Text style={styles.statusTileLabel}>G</Text>
            <Text style={styles.scaleMiniValue} numberOfLines={2}>{noaaScaleNarrative('G', gScale)}</Text>
          </Pressable>
          <Pressable style={styles.scaleMiniTile} onPress={() => openLearnTopic('noaa-scales')}>
            <Text style={styles.statusTileLabel}>R</Text>
            <Text style={styles.scaleMiniValue} numberOfLines={2}>{noaaScaleNarrative('R', rScale)}</Text>
          </Pressable>
          <Pressable style={styles.scaleMiniTile} onPress={() => openLearnTopic('noaa-scales')}>
            <Text style={styles.statusTileLabel}>S</Text>
            <Text style={styles.scaleMiniValue} numberOfLines={2}>{noaaScaleNarrative('S', sScale)}</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const renderNoaaScaleGrid = () => {
    if (!data || !('noaaScales' in data) || !(data as any).noaaScales) return null;
    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>NOAA Space Weather Scales</Text>
          <LearnRow
            onPress={() =>
              openExplain({
                title: 'NOAA Scales (G / R / S)',
                summary:
                  'NOAA impact scales for geomagnetic, radio, and radiation storms.',
                whyItMatters: 'Quick readout of operational impacts.',
                howComputed: 'From NOAA SWPC “noaa_scales” feed.',
                confidence: 'high',
                learnTopicId: 'noaa-scales',
              })
            }
          />
        </View>
        <View style={styles.noaaScaleGrid}>
          {(['G', 'R', 'S'] as const).map(renderNoaaScaleTile)}
        </View>
        <Text style={styles.smallText}>
          Updated:{' '}
          {(data as any).noaaScalesUpdatedAt
            ? fmtUpdated((data as any).noaaScalesUpdatedAt)
            : 'Unavailable'}
        </Text>
      </View>
    );
  };

  const renderKpAuroraOutlook = () => {
    if (!data) return null;
    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Kp & Aurora Outlook</Text>
          <LearnRow
            onPress={() =>
              openExplain({
                title: 'Kp index',
                summary:
                  'Kp is a 0-9 global score for geomagnetic disturbance.',
                whyItMatters:
                  'Higher Kp often means better aurora odds (latitude + sky conditions still matter).',
                howComputed:
                  'From NOAA SWPC Kp feeds (observed with forecast fallback).',
                confidence: 'high',
                learnTopicId: 'kp',
              })
            }
          />
        </View>

        <View style={styles.kpOutlookHeader}>
          <View>
            <Text style={styles.label}>Kp Index</Text>
            <Text style={styles.kpValue}>{data.kp.toFixed(1)}</Text>
          </View>
          <View style={styles.auroraBadge}>
            <Text style={styles.statusTileLabel}>Aurora</Text>
            <Text style={styles.auroraBadgeValue}>{localAurora.limitation}</Text>
          </View>
        </View>
        {renderKpGauge(data.kp)}
        <Text style={styles.kpDescription}>{kpNarrative(data.kp)}</Text>
        {renderAuroraBar(data.kp)}
      </View>
    );
  };

  const renderSolarWindPanel = () => {
    if (!data) return null;
    const bz = data.imf?.bzGsmNt;
    const bt = data.imf?.btNt;
    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Solar Wind at L1</Text>
          <LearnRow
            onPress={() =>
              openExplain({
                title: 'Solar wind (L1)',
                summary:
                  'Upstream plasma readings: speed, density, temperature.',
                whyItMatters:
                  'Speed/density help estimate energy input, but Bz often controls coupling.',
                howComputed:
                  'NOAA SWPC plasma feed with fallbacks + a small recent history.',
                confidence: 'high',
                learnTopicId: 'solar-wind',
              })
            }
          />
        </View>

        <View style={styles.windTopGrid}>
          <Pressable style={styles.instrumentTile} onPress={() => openLearnTopic('solar-wind')}>
            <Text style={styles.label}>Speed</Text>
            <Text style={styles.cardValue} numberOfLines={1}>{data.solarWindSpeed.toFixed(1)} km/s</Text>
          </Pressable>
          <Pressable style={styles.instrumentTile} onPress={() => openLearnTopic('solar-wind')}>
            <Text style={styles.label}>Density</Text>
            <Text style={styles.cardValue} numberOfLines={1}>{data.solarWindDensity.toFixed(2)} p/cm³</Text>
          </Pressable>
          <Pressable style={styles.instrumentTile} onPress={() => openLearnTopic('imf-bz')}>
            <Text style={styles.label}>Bz</Text>
            <Text style={styles.cardValue} numberOfLines={1}>{typeof bz === 'number' ? `${bz.toFixed(1)} nT` : '--'}</Text>
          </Pressable>
        </View>

        <View style={styles.secondaryMetricGrid}>
          <Pressable style={styles.secondaryMetricTile} onPress={() => openLearnTopic('solar-wind')}>
            <Text style={styles.label}>Temperature</Text>
            <Text style={styles.secondaryMetricValue}>
              {Math.round(data.solarWindTemp).toLocaleString()} K
            </Text>
          </Pressable>
          <Pressable style={styles.secondaryMetricTile} onPress={() => openLearnTopic('imf-bz')}>
            <Text style={styles.label}>Bt</Text>
            <Text style={styles.secondaryMetricValue}>{typeof bt === 'number' ? `${bt.toFixed(1)} nT` : '--'}</Text>
          </Pressable>
          {data.protons ? (
            <Pressable style={styles.secondaryMetricTile} onPress={() => openLearnTopic('proton-flux')}>
              <Text style={styles.label}>Protons</Text>
              <Text style={styles.secondaryMetricValue}>
                {data.protons.pfu10MeV != null ? data.protons.pfu10MeV.toFixed(2) : '--'}
              </Text>
            </Pressable>
          ) : null}
          {data.protons?.sScale ? (
            <Pressable style={styles.secondaryMetricTile} onPress={() => openLearnTopic('proton-flux')}>
              <Text style={styles.label}>S scale</Text>
              <Text style={styles.secondaryMetricValue}>{data.protons.sScale}</Text>
            </Pressable>
          ) : null}
        </View>

        {renderSpeedDial(data.solarWindSpeed)}
        {renderWindHistory(true)}
      </View>
    );
  };

  const renderSolarActivityPanel = () => {
    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Solar Disk</Text>
          <LearnRow
            onPress={() => {
              setLearnTopicId(activeSolarView.topicId);
              setLearnOpen(true);
            }}
          />
        </View>

        <View style={styles.solarChipRow}>
          {SOLAR_VIEWS.map((view) => (
            <OmniChip
              key={view.id}
              label={view.label}
              active={view.id === activeSolarView.id}
              size="compact"
              onPress={() => setSolarViewId(view.id)}
            />
          ))}
        </View>

        <View style={styles.solarImageFrame}>
          <Image
            source={{ uri: activeSolarView.imageUrl }}
            style={styles.solarImage}
            resizeMode="cover"
            onLoadStart={() =>
              setSolarImageState((current) => ({ ...current, [activeSolarView.id]: 'loading' }))
            }
            onLoad={() =>
              setSolarImageState((current) => ({ ...current, [activeSolarView.id]: 'loaded' }))
            }
            onError={() =>
              setSolarImageState((current) => ({ ...current, [activeSolarView.id]: 'error' }))
            }
          />

          {activeSolarImageState !== 'loaded' ? (
            <View style={styles.solarImageOverlay}>
              <ActivityIndicator color="#E0F2FE" />
              <Text style={styles.solarImageOverlayText}>
                {activeSolarImageState === 'error'
                  ? 'Solar image unavailable right now'
                  : 'Loading live solar image...'}
              </Text>
              <Text style={styles.solarImageOverlaySubtext}>
                Using a smaller mobile-friendly image and warming the rest in the background
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.solarMetaRow}>
          <View style={styles.solarSourcePill}>
            <Text style={styles.solarSourcePillText}>{activeSolarView.source}</Text>
          </View>
          <Text style={styles.smallText}>Live image feed</Text>
        </View>

        <Text style={styles.cardBody}>{activeSolarView.description}</Text>

        {data?.goesXray ? (
          <Pressable style={styles.xrayInlinePanel} onPress={() => openLearnTopic('xray-flux')}>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>Current Flux</Text>
                <Text style={styles.cardValue}>
                  {data.goesXray.fluxWm2 != null ? data.goesXray.fluxWm2.toExponential(2) : '--'}
                </Text>
                <Text style={styles.smallText}>
                  Time: {data.goesXray.timeTag ? fmtUpdated(data.goesXray.timeTag) : 'Unavailable'}
                </Text>
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>Flare Class</Text>
                <Text style={styles.flareClassText}>{data.goesXray.classLabel}</Text>
              </View>
            </View>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const renderEarthDiskPanel = () => {
    const earthViewOptions: Array<{ id: EarthDiskView; label: string }> = [
      { id: 'goes-east', label: 'Terminator E' },
      { id: 'goes-west', label: 'Terminator W' },
    ];

    return (
      <View style={themedCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Earth View</Text>
          <View style={styles.cardHeaderActions}>
            <LearnRow onPress={() => openLearnTopic('earth-disk')} />
            <Pressable
              style={styles.solarSourcePill}
              onPress={refreshEarthDisk}
              accessibilityRole="button"
              accessibilityLabel="Refresh Earth view"
            >
              <Text style={styles.solarSourcePillText}>Refresh</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.solarChipRow}>
          {earthViewOptions.map((view) => (
            <OmniChip
              key={view.id}
              label={view.label}
              active={earthDiskView === view.id}
              size="compact"
              onPress={() => setEarthDiskView(view.id)}
            />
          ))}
        </View>

        <View style={styles.earthDiskFrame}>
          {earthDisk?.imageUrl ? (
            <Image
              source={{ uri: earthDisk.imageUrl }}
              style={styles.earthDiskImage}
              resizeMode="contain"
              onLoadStart={() => setEarthDiskImageState('loading')}
              onLoad={() => setEarthDiskImageState('loaded')}
              onError={() => setEarthDiskImageState('error')}
            />
          ) : null}

          {earthDiskLoading || earthDiskError || earthDiskImageState === 'error' || earthDiskImageState !== 'loaded' ? (
            <View style={styles.solarImageOverlay}>
              {earthDiskLoading ? <ActivityIndicator color="#E0F2FE" /> : null}
              <Text style={styles.solarImageOverlayText}>
                {earthDiskError || earthDiskImageState === 'error'
                  ? 'Earth disk unavailable right now'
                  : 'Loading latest Earth disk...'}
              </Text>
              <Text style={styles.solarImageOverlaySubtext}>
                GOES GeoColor provides the frequently updated terminator views
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.solarMetaRow}>
          <View style={styles.solarSourcePill}>
            <Text style={styles.solarSourcePillText}>{earthDisk?.source ?? 'NOAA GOES GeoColor'}</Text>
          </View>
          <Text style={styles.smallText}>
            {earthDisk?.date ? fmtUpdated(earthDisk.date) : 'Latest available'}
          </Text>
        </View>
        <Text style={styles.cardBody}>
          {earthDisk?.caption ??
            'GOES GeoColor full-disk view shows the day-night terminator from NOAA geostationary weather satellites.'}
        </Text>
        {earthDisk?.centroid ? (
          <Text style={styles.smallText}>
            Disk center near {earthDisk.centroid.lat.toFixed(1)} deg, {earthDisk.centroid.lon.toFixed(1)} deg
          </Text>
        ) : null}
      </View>
    );
  };

  const renderDetailAccordion = (key: string, title: string, children: React.ReactNode) => {
    const open = !!openDetailSections[key];
    return (
      <View style={styles.accordionItem}>
        <Pressable style={styles.accordionHeader} onPress={() => toggleDetailSection(key)}>
          <Text style={styles.accordionTitle}>{title}</Text>
          <Text style={styles.accordionChevron}>{open ? '−' : '+'}</Text>
        </Pressable>
        {open ? <View style={styles.accordionBody}>{children}</View> : null}
      </View>
    );
  };

  useEffect(() => {
    setSolarImageState((current) =>
      current[activeSolarView.id] ? current : { ...current, [activeSolarView.id]: 'loading' }
    );
  }, [activeSolarView.id]);

  useEffect(() => {
    if (!isFocused) return;
    let cancelled = false;

    const warm = async () => {
      const remaining = SOLAR_VIEWS.filter((view) => view.id !== activeSolarView.id);
      for (const view of remaining) {
        try {
          await Image.prefetch(view.imageUrl);
          if (cancelled) return;
          setSolarImageState((current) =>
            current[view.id] === 'loaded' ? current : { ...current, [view.id]: 'loaded' }
          );
        } catch {
          if (cancelled) return;
        }
      }
    };

    warm();
    return () => {
      cancelled = true;
    };
  }, [activeSolarView.id, isFocused]);

  const renderNightSkySection = () => (
    <>
      <OmniSectionHeader
        title="Night Sky Context"
        subtitle="Location-based observing conditions and astronomy context"
      />

      {showAstroLoading ? (
        <OmniStatusCard
          tone="loading"
          title="Loading night-sky forecast"
          message="Preparing clouds, transparency, moonlight, darkness, and observing conditions."
        />
      ) : astroError && !astro ? (
        <OmniStatusCard
          tone="error"
          title="Night-sky forecast unavailable"
          message={renderable(astroError)}
          actionLabel="Try again"
          onAction={refreshAstro}
        />
      ) : astroReady ? (
        <>
          <AstroForecastTimeline
            hours={chartHours}
            latitude={astro.lat}
            timeZone={astro.timezone}
            kpForecast={data?.kpForecast}
            moonDays={astro.moonDays}
            forecast={astro}
            onLearnSkyScore={() =>
              openExplain({
                title: 'Sky Score',
                summary:
                  'Sky Score is OMNIwx observing-quality score that blends Bortle darkness, cloud layers, transparency, moonlight, and stability into one number.',
                whyItMatters:
                  'It gives a fast read on whether the sky is truly worth your time, not just whether the Sun is down.',
                howComputed:
                  'The current model weights Bortle and cloud-driven transparency most heavily, then factors in darkness state, moonlight, wind stability, humidity, visibility, and aerosols.',
                confidence: 'medium',
                learnTopicId: 'astro-sky-score',
              })
            }
          />
          <ObservingConditionsCard forecast={astro} />
          <MoonDarknessCard
            forecast={astro}
            onLearnTopic={(topicId) => {
              setLearnTopicId(topicId ?? undefined);
              setLearnOpen(true);
            }}
          />
        </>
      ) : null}
    </>
  );

  return (
    <>
      <SafeAreaView style={[styles.safe, { backgroundColor: chrome.background }]} edges={['top', 'left', 'right']}>
        <AnimatedPageBackground variant="space" />
        <ScrollView
          ref={pageScrollRef}
          style={styles.container}
          contentContainerStyle={[styles.content, contentPad]}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefreshAll} />
          }
        >
          <View style={styles.headerRow}>
            <View style={styles.brandRow}>
              <Image source={OMNI_HEADER_MARK} style={styles.brandWordmark} resizeMode="contain" />
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle}>Astronomy &amp; Space</Text>
                <Text style={styles.headerSubline} numberOfLines={2}>
                  {active?.name ? `${active.name} · sky and solar observing forecast` : 'Sky and solar observing conditions, moonlight, aurora context, and space weather'}
                </Text>
              </View>
            </View>
          </View>

          {!active ? (
            <OmniStatusCard
              tone="unavailable"
              title="Location needed"
              message="Choose a location in Land to load night-sky and astronomy conditions for that place."
            />
          ) : null}

          <View>
            {renderSpaceModeRail()}
            {spaceMode === 'tonight' ? renderSpaceOverviewCard() : null}
          </View>

          {(spaceMode === 'tonight' || spaceMode === 'hourly') ? <View onLayout={registerSpaceSection('hourly')}>
            {renderNightSkySection()}
          </View> : null}

          {spaceMode === 'space' ? <View onLayout={registerSpaceSection('space')}>
            <>
              <OmniSectionHeader
                title="Current Space Wx"
                subtitle="Current space weather snapshot and active alerts"
              />

              {showSpaceWeatherLoading ? (
            <OmniStatusCard
              tone="loading"
              title="Loading space weather"
              message="Checking NOAA space-weather scales, solar wind, aurora context, and active alerts."
            />
          ) : error ? (
            <OmniStatusCard
              tone="error"
              title="Space weather unavailable"
              message={renderable(error)}
              actionLabel="Try again"
              onAction={refresh}
            />
          ) : data ? (
            <>
              {renderSpaceWeatherNowCard()}
              {renderStormSignal()}
              {renderSwpcAlerts()}

              <View onLayout={registerSpaceSection('solar')}>
                <>
              <OmniSectionHeader
                title="Solar Wx"
                subtitle="Current space weather, aurora context, upstream solar wind, and solar activity"
              />

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>NOAA SPACE WEATHER SCALES</Text>
                {renderNoaaScaleGrid()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>KP & AURORA OUTLOOK</Text>
                {renderKpAuroraOutlook()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>SOLAR WIND AT L1</Text>
                {renderSolarWindPanel()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>SOLAR EVENTS</Text>
                {renderRecentEvents()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>SOLAR ACTIVITY</Text>
                {renderSolarActivityPanel()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>EARTH VIEW</Text>
                {renderEarthDiskPanel()}
              </View>

              <View style={styles.dashboardSection}>
                <Text style={styles.dashboardSectionTitle}>DETAILS & LEARN</Text>
                <View style={themedCard}>
                  {renderDetailAccordion('source-freshness', 'Data Sources', renderSourceFreshness())}
                  {renderDetailAccordion(
                    'wxlearn',
                    'WxLearn',
                    <Text style={styles.cardBody}>
                      Use the wxLearn buttons on each panel for NOAA scales, Kp, solar wind, solar imagery, and DONKI event context.
                    </Text>
                  )}
                </View>
              </View>
                </>
              </View>

              <View style={styles.footer}>
                <Text style={styles.smallText}>
                  Last updated: {fmtUpdated(data.updatedAt)}
                </Text>
                <Text style={styles.smallText}>
                  Data sources: {data.source ?? 'NOAA SWPC'} • NASA DONKI (events)
                </Text>
              </View>
            </>
          ) : (
            <View style={styles.center}>
              <Text style={{ color: '#E5E7EB' }}>
                No space weather data available.
              </Text>
            </View>
              )}
            </>
          </View> : null}

          {spaceMode === 'solar' ? <View onLayout={registerSpaceSection('solar')}>
            <OmniSectionHeader title="Solar" subtitle="Solar imagery, X-ray activity, recent events and Earth view" />
            {showSpaceWeatherLoading ? <OmniStatusCard tone="loading" title="Loading solar context" message="Preparing current solar measurements and imagery." /> : null}
            {data ? <>
              <View style={styles.dashboardSection}>{renderSolarActivityPanel()}</View>
              <View style={styles.dashboardSection}>{renderSolarWindPanel()}</View>
              <View style={styles.dashboardSection}>{renderRecentEvents()}</View>
              <View style={styles.dashboardSection}>{renderEarthDiskPanel()}</View>
            </> : null}
          </View> : null}

          {spaceMode === 'mars' ? <View onLayout={registerSpaceSection('mars')}>
            <OmniSectionHeader
              title="Mars Weather Archive"
              subtitle="Retired InSight observations preserved as a historical Mars weather reference"
            />

          <View style={themedCard}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.eyebrow}>INSIGHT MISSION ARCHIVE</Text>
                <Text style={styles.cardTitle}>Weather from another world</Text>
              </View>
              <LearnRow
                onPress={() =>
                  openExplain({
                    title: 'InSight Mars weather',
                    summary:
                      'NASA InSight measured surface temperature, pressure, and wind at Elysium Planitia on Mars.',
                    whyItMatters:
                      'The mission is retired, so this is archived context rather than a live Mars forecast.',
                    howComputed:
                      'OMNIwx requests the NASA InSight Weather API through the worker and falls back to an archived final-mission sample when the stale feed is unavailable.',
                    confidence: 'medium',
                    learnTopicId: 'mars-insight-weather',
                  })
                }
              />
            </View>

            {marsLoading && !mars ? (
              <Text style={styles.smallText}>Loading archived Mars weather...</Text>
            ) : marsError && !mars ? (
              <Text style={styles.smallText}>{marsError}</Text>
            ) : mars ? (
              <>
                <View style={styles.marsHero}>
                  <View style={styles.marsPlanet}>
                    <View style={styles.marsPlanetHighlight} />
                    <View style={styles.marsPlanetBand} />
                  </View>
                  <View style={styles.marsHeroCopy}>
                    <Text style={styles.marsSolLabel}>SOL {mars.sol}</Text>
                    <Text style={styles.marsHeroTitle}>Elysium Planitia</Text>
                    <Text style={styles.marsHeroBody}>
                      A preserved surface-weather report from NASA&apos;s retired InSight lander.
                    </Text>
                    <View style={styles.marsArchivePill}>
                      <Text style={styles.marsArchivePillText}>ARCHIVED MISSION DATA</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.marsMetricRow}>
                  <View style={styles.marsMetricTile}>
                    <Text style={styles.label}>Air temp avg</Text>
                    <Text style={styles.cardValue}>{fmtMarsTemp(mars.tempC.avg)}</Text>
                    <Text style={styles.smallText}>
                      {fmtMarsTemp(mars.tempC.min)} to {fmtMarsTemp(mars.tempC.max)}
                    </Text>
                  </View>
                  <View style={styles.marsMetricTile}>
                    <Text style={styles.label}>Pressure</Text>
                    <Text style={styles.cardValue}>{fmtMarsPressure(mars.pressurePa.avg)}</Text>
                    <Text style={styles.smallText}>Sol {mars.sol}</Text>
                  </View>
                </View>
                <View style={styles.marsMetricRow}>
                  <View style={styles.marsMetricTile}>
                    <Text style={styles.label}>Wind avg</Text>
                    <Text style={styles.cardValue}>{fmtMarsWind(mars.windMps.avg)}</Text>
                    <Text style={styles.smallText}>Max {fmtMarsWind(mars.windMps.max)}</Text>
                  </View>
                  <View style={styles.marsMetricTile}>
                    <Text style={styles.label}>Date</Text>
                    <Text style={styles.cardValue}>{mars.terrestrialDate ?? 'Archived'}</Text>
                    <Text style={styles.smallText}>{mars.season ?? mars.source}</Text>
                  </View>
                </View>
                <Text style={styles.smallText}>{mars.note}</Text>
              </>
            ) : null}
          </View>
          </View> : null}
        </ScrollView>
      </SafeAreaView>

      <NerdyExplainModal
        visible={explainOpen}
        onClose={() => setExplainOpen(false)}
        payload={explainPayload}
        onLearnMore={(topicId) => {
          setExplainOpen(false);
          setLearnTopicId(topicId ?? undefined);
          setLearnOpen(true);
        }}
      />

      <LearnMoreModal
        visible={learnOpen}
        onClose={() => setLearnOpen(false)}
        initialTopicId={learnTopicId}
      />
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#020817' },
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { paddingHorizontal: 16 },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 12,
  },

  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
    flex: 1,
  },

  brandWordmark: {
    ...OMNI_TAB_LOGO_STYLE,
  },

  headerTitle: {
    ...typography.title,
  },

  headerSubline: {
    ...typography.subtitle,
  },

  spaceModeScroll: {
    marginTop: 2,
    marginBottom: 12,
    overflow: 'visible',
  },

  spaceModeRail: {
    gap: 8,
    paddingRight: 12,
  },

  spaceOverviewCard: {
    marginBottom: 18,
    borderColor: 'rgba(34,211,238,0.24)',
    backgroundColor: 'rgba(4,16,32,0.86)',
  },

  spaceOverviewTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },

  spaceOverviewTitle: {
    color: '#F9FAFB',
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
  },

  spaceOverviewGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },

  spaceHeroGrid: {
    flexDirection: 'row',
    gap: 10,
  },

  spaceScorePanel: {
    width: 126,
    minHeight: 132,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.045)',
  },

  spaceWindowPanel: {
    flex: 1,
    minWidth: 0,
    minHeight: 132,
    borderRadius: 16,
    padding: 12,
    backgroundColor: 'rgba(125,211,252,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.18)',
  },

  spaceHeroLabel: {
    color: 'rgba(186,230,253,0.72)',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },

  spaceScoreValue: {
    fontSize: 44,
    lineHeight: 49,
    fontWeight: '900',
    marginTop: 7,
  },

  spaceScoreSuffix: {
    color: 'rgba(226,232,240,0.7)',
    fontSize: 12,
    fontWeight: '800',
    marginTop: -2,
  },

  spaceHeroHint: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    marginTop: 7,
  },

  spaceWindowValue: {
    color: '#F8FAFC',
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '900',
    marginTop: 8,
  },

  spaceWindowHint: {
    color: 'rgba(226,232,240,0.76)',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    marginTop: 7,
  },

  spacePrecipitationNotice: {
    marginTop: 12,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(251,146,60,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(251,146,60,0.5)',
  },

  spacePrecipitationTitle: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.45,
  },

  spacePrecipitationText: {
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    marginTop: 5,
  },

  spaceCloudPanel: {
    marginTop: 12,
    borderRadius: 18,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  spaceCloudHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },

  spaceCloudTitle: {
    color: 'rgba(224,242,254,0.88)',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },

  spaceCloudMeta: {
    color: 'rgba(186,230,253,0.68)',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '800',
    textAlign: 'right',
    flexShrink: 1,
  },

  spaceCloudGrid: {
    marginTop: 9,
    flexDirection: 'row',
    gap: 8,
  },

  cloudLayerTile: {
    minWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },

  spaceMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },

  spaceDashboardMetric: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },

  spaceOverviewFooter: {
    marginTop: 12,
    color: 'rgba(186,230,253,0.72)',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '800',
  },

  dashboardSection: {
    marginTop: 2,
  },

  dashboardSectionTitle: {
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0,
    marginBottom: 8,
    textTransform: 'uppercase',
  },

  eyebrow: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0,
    marginBottom: 6,
  },

  nowHeroCard: {
    borderColor: 'rgba(125,211,252,0.28)',
    backgroundColor: 'rgba(8,18,40,0.86)',
  },

  nowHeroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 14,
  },

  nowStatus: {
    color: '#F9FAFB',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '900',
  },

  nowUpdated: {
    color: 'rgba(255,255,255,0.56)',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    textAlign: 'right',
    maxWidth: 118,
  },

  nowHeroGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },

  kpHeroBlock: {
    flex: 1.1,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(251,191,36,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.22)',
  },

  auroraHeroBlock: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(34,211,238,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.22)',
  },

  kpHeroValue: {
    color: '#FBBF24',
    fontSize: 48,
    lineHeight: 54,
    fontWeight: '900',
  },

  auroraHeroValue: {
    color: '#67E8F9',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '900',
  },

  scaleMiniRow: {
    flexDirection: 'row',
    gap: 8,
  },

  scaleMiniTile: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  scaleMiniValue: {
    color: '#E5E7EB',
    fontSize: 18,
    fontWeight: '900',
  },

  noaaScaleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginBottom: 10,
  },

  noaaStatusTile: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.16)',
  },

  statusTileTitle: {
    color: '#E5E7EB',
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '900',
  },

  statusTileLabel: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 3,
    textTransform: 'uppercase',
  },

  statusTileBody: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    marginTop: 4,
  },

  noaaStatusValue: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '900',
    marginTop: 4,
  },

  kpOutlookHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },

  auroraBadge: {
    minWidth: 98,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(34,211,238,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.20)',
  },

  auroraBadgeValue: {
    color: '#67E8F9',
    fontSize: 26,
    fontWeight: '900',
  },

  windTopGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },

  instrumentTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.14)',
  },

  secondaryMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },

  secondaryMetricTile: {
    flexGrow: 1,
    flexBasis: '47%',
    borderRadius: 12,
    padding: 10,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },

  secondaryMetricValue: {
    color: '#E5E7EB',
    fontSize: 15,
    fontWeight: '900',
  },

  xrayInlinePanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },

  accordionItem: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },

  accordionHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  accordionTitle: {
    color: '#E5E7EB',
    fontSize: 14,
    fontWeight: '900',
  },

  accordionChevron: {
    color: '#BAE6FD',
    fontSize: 22,
    fontWeight: '900',
  },

  accordionBody: {
    paddingBottom: 12,
  },

  eventItem: {
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },

  eventHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 4,
  },

  eventType: {
    color: '#E5E7EB',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '900',
    flex: 1,
  },

  eventSummary: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 18,
  },

  center: {
    marginTop: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },

  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
  },

  embeddedPanel: {
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    backgroundColor: 'rgba(2,6,23,0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },

  cardError: {
    backgroundColor: '#7F1D1D',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },

  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },

  cardHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F9FAFB',
  },

  cardBody: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },

  solarChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
    marginBottom: 12,
  },

  solarImageFrame: {
    width: '100%',
    aspectRatio: 1.08,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  solarImage: {
    width: '100%',
    height: '100%',
  },

  earthDiskFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.12)',
  },

  earthDiskImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#020617',
  },

  solarImageOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(2,6,23,0.78)',
    gap: 8,
  },

  solarImageOverlayText: {
    color: '#E5E7EB',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },

  solarImageOverlaySubtext: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 16,
  },

  solarMetaRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },

  solarSourcePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },

  solarSourcePillText: {
    color: '#E5E7EB',
    fontSize: 11,
    fontWeight: '800',
  },

  label: {
    fontSize: 12,
    color: '#9CA3AF',
    marginBottom: 4,
  },

  cardValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#E5E7EB',
  },

  row: {
    flexDirection: 'row',
    marginTop: 8,
    gap: 16,
  },

  col: {
    flex: 1,
  },

  noaaRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },

  noaaTile: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },

  noaaVal: {
    color: 'white',
    fontWeight: '900',
    fontSize: 18,
  },

  noaaLbl: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.65)',
    fontWeight: '800',
    fontSize: 12,
  },

  stormQuiet: {
    borderColor: 'rgba(34,197,94,0.24)',
  },
  stormWatch: {
    borderColor: 'rgba(250,204,21,0.34)',
    backgroundColor: 'rgba(113,63,18,0.22)',
  },
  stormElevated: {
    borderColor: 'rgba(249,115,22,0.38)',
    backgroundColor: 'rgba(124,45,18,0.26)',
  },
  stormSevere: {
    borderColor: 'rgba(239,68,68,0.42)',
    backgroundColor: 'rgba(127,29,29,0.28)',
  },
  stormScore: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 12,
    fontWeight: '900',
  },
  stormLabel: {
    color: 'white',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 0,
  },
  alertCount: {
    minWidth: 28,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
    textAlign: 'center',
    color: '#E0F2FE',
    backgroundColor: 'rgba(14,165,233,0.18)',
    fontSize: 12,
    fontWeight: '900',
  },
  swpcAlertItem: {
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    gap: 4,
  },
  swpcAlertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  swpcAlertSeverity: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  swpcAlertTitle: {
    color: '#F9FAFB',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '900',
  },
  showAllAlertsButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.22)',
    backgroundColor: 'rgba(14,165,233,0.10)',
  },
  showAllAlertsText: {
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: '900',
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  marsMetricRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },

  marsHero: {
    marginTop: 12,
    minHeight: 150,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(251,146,60,0.28)',
    backgroundColor: 'rgba(69,26,3,0.24)',
    overflow: 'hidden',
  },

  marsPlanet: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#C65A34',
    borderWidth: 2,
    borderColor: 'rgba(255,190,130,0.70)',
    shadowColor: '#FB923C',
    shadowOpacity: 0.42,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    overflow: 'hidden',
  },

  marsPlanetHighlight: {
    position: 'absolute',
    width: 52,
    height: 42,
    borderRadius: 30,
    left: 14,
    top: 12,
    backgroundColor: 'rgba(255,190,130,0.38)',
    transform: [{ rotate: '-18deg' }],
  },

  marsPlanetBand: {
    position: 'absolute',
    width: 124,
    height: 24,
    left: -10,
    bottom: 20,
    backgroundColor: 'rgba(82,27,10,0.36)',
    transform: [{ rotate: '12deg' }],
  },

  marsHeroCopy: {
    flex: 1,
    minWidth: 0,
  },

  marsSolLabel: {
    color: '#FDBA74',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },

  marsHeroTitle: {
    marginTop: 4,
    color: '#FFF7ED',
    fontSize: 21,
    fontWeight: '900',
  },

  marsHeroBody: {
    marginTop: 6,
    color: 'rgba(255,237,213,0.70)',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },

  marsArchivePill: {
    alignSelf: 'flex-start',
    marginTop: 10,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(251,146,60,0.30)',
    backgroundColor: 'rgba(251,146,60,0.12)',
  },

  marsArchivePillText: {
    color: '#FDBA74',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },

  marsMetricTile: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.20)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },

  flareClassText: {
    fontSize: 36,
    fontWeight: '900',
    color: '#FBBF24',
    marginTop: 6,
  },

  kpValue: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FBBF24',
    marginTop: 4,
  },

  kpDescription: {
    marginTop: 8,
    fontSize: 13,
    color: '#D1D5DB',
  },

  kpGaugeContainer: {
    marginTop: 8,
  },

  kpGaugeRow: {
    flexDirection: 'row',
    gap: 4,
  },

  kpSegment: {
    flex: 1,
    height: 12,
    borderRadius: 999,
    borderWidth: 1,
  },

  kpGaugeLabels: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  speedDialContainer: {
    marginTop: 12,
  },

  speedDialTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#020617',
  },

  speedDialFill: {
    backgroundColor: '#38bdf8',
  },

  speedDialLabels: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  speedMeterContainer: {
    marginTop: 12,
  },

  speedMeterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 10,
  },

  speedMeterValue: {
    color: '#E5E7EB',
    fontSize: 18,
    fontWeight: '800',
  },

  speedMeterBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(56,189,248,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.28)',
  },

  speedMeterBadgeText: {
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: '800',
  },

  speedMeterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },

  speedMeterSeg: {
    flex: 1,
    height: 12,
    borderRadius: 999,
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },

  speedMeterSegActive: {
    backgroundColor: '#38bdf8',
    borderColor: '#38bdf8',
  },

  speedMeterLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },

  auroraContainer: {
    marginTop: 12,
  },

  auroraTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#020617',
    marginBottom: 4,
  },

  auroraFill: {
    borderRadius: 999,
  },

  historyGraph: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    marginTop: 8,
    height: 60,
    paddingVertical: 3,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  historyChartFrame: {
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  historySummaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 10,
  },
  historyMetricPill: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  historyMetricLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '800',
  },
  historyMetricValue: {
    marginTop: 4,
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '900',
  },

  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },

  bandLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },

  historyBarWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  historyBar: {
    width: 6,
    borderRadius: 999,
    backgroundColor: '#38bdf8',
  },

  historyLabels: {
    display: 'none',
  },

  footer: {
    marginTop: 4,
    marginBottom: 6,
  },

  smallText: {
    fontSize: 11,
    color: '#6B7280',
  },
});
