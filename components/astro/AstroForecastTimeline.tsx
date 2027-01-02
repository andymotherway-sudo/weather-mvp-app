import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import {
  type AstroHourRow,
  type LocationAstroForecast,
} from '../../app/lib/astro/locationAstro';
import type { KpForecastSample } from '../../app/lib/spaceweather/types';
import { bestWindowContains, chartOffsetForHour, preserveSelectedIndex, snapHourIndex } from '../../app/lib/astro/forecastChart';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';

type Props = {
  hours: AstroHourRow[];
  latitude: number;
  timeZone: string;
  kpForecast?: KpForecastSample[];
  moonDays?: Array<{
    date: string;
    moonrise?: string | null;
    moonset?: string | null;
    moonIlluminationPct?: number | null;
    moonPhaseLabel?: string | null;
  }>;
  forecast: LocationAstroForecast;
  onLearnSkyScore?: () => void;
  title?: string;
};

const LABEL_WIDTH = 58;
const CHART_HEIGHT = 210;
const PAD_TOP = 30;
const PAD_BOTTOM = 34;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

function dateKey(value: string) {
  return value.slice(0, 10);
}

function dayLabel(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function scoreColor(score: number | null) {
  if (score == null) return '#94A3B8';
  if (score >= 85) return '#22C55E';
  if (score >= 70) return '#84CC16';
  if (score >= 55) return '#FACC15';
  if (score >= 35) return '#FB923C';
  return '#EF4444';
}

function cloudColor(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '#64748B';
  if (value <= 20) return '#22C55E';
  if (value <= 50) return '#FACC15';
  if (value <= 75) return '#FB923C';
  return '#EF4444';
}

function cloudPct(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '--';
  return `${Math.round(value)}%`;
}

function phaseLabel(hour: AstroHourRow) {
  if (hour.isTrueDark) return 'True dark';
  if (hour.isAstronomicalTwilight) return 'Astro twilight';
  if (hour.isNauticalTwilight) return 'Nautical twilight';
  if (hour.isCivilTwilight) return 'Civil twilight';
  if (hour.isNight) return 'Night';
  return 'Daylight';
}

function temperatureF(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '--';
  return `${Math.round((value * 9) / 5 + 32)}°`;
}

function visibilityLabel(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '--';
  const miles = value / 1609.344;
  if (miles >= 20) return 'Excellent';
  if (miles >= 10) return 'Very good';
  if (miles >= 6) return 'Good';
  if (miles >= 3) return 'Reduced';
  return 'Poor';
}

function windMph(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '--';
  return `${Math.round(value * 2.23694)} mph`;
}

function wallClockMs(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
  if (!match) return null;
  return Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
}

function isoToWallClockMs(value: string, timeZone: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((entry) => entry.type === type)?.value);
    return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));
  } catch {
    return date.getTime();
  }
}

function auroraViewingPotential(_kp: number | null, _latitude: number, hour: AstroHourRow) {
  return hour.cloudTotal == null ? 'Clouds unavailable' : !hour.isTrueDark ? 'Daylight/twilight' : 'Dark; check OVATION';
}

export function AstroForecastTimeline({
  hours,
  latitude,
  timeZone,
  kpForecast = [],
  moonDays = [],
  forecast,
  onLearnSkyScore,
  title = '72-Hour Night Sky Forecast',
}: Props) {
  const { chrome } = useAppChrome();
  const { width: windowWidth } = useWindowDimensions();
  const columnWidth = Math.max(56, Math.min(76, Math.round((windowWidth - LABEL_WIDTH) / 6)));
  const router = useRouter();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const trackRef = useRef<ScrollView>(null);
  const selectedTimestampRef = useRef<string | null>(null);
  const initializedForecastRef = useRef<string | null>(null);
  const model = useMemo(() => {
    if (!hours.length) return null;

    const localizedKp = kpForecast
      .map((sample) => ({
        ...sample,
        wallMs: isoToWallClockMs(sample.time, timeZone),
      }))
      .filter((sample): sample is KpForecastSample & { wallMs: number } => sample.wallMs != null)
      .sort((a, b) => a.wallMs - b.wallMs);
    const enrichedHours = hours.map((hour) => {
      const hourMs = wallClockMs(hour.time);
      let sample: (KpForecastSample & { wallMs: number }) | null = null;
      if (hourMs != null) {
        for (const candidate of localizedKp) {
          if (candidate.wallMs <= hourMs) sample = candidate;
          else break;
        }
        if (sample && hourMs - sample.wallMs > 6 * 60 * 60 * 1000) sample = null;
      }
      return {
        hour,
        kpSample: sample,
        auroraPotential: auroraViewingPotential(sample?.kp ?? null, latitude, hour),
      };
    });

    const width = Math.max(320, LABEL_WIDTH + hours.length * columnWidth);
    const xFor = (index: number) => LABEL_WIDTH + index * columnWidth + columnWidth / 2;
    const yFor = (score: number | null) => PAD_TOP + (1 - (score ?? 0) / 100) * PLOT_HEIGHT;
    const linePoints = hours.map((h, i) => h.score == null ? '' : ((i === 0 || hours[i - 1].score == null) ? 'M ' : 'L ') + xFor(i) + ' ' + yFor(h.score)).join(' ');
    const areaPath = '';
    const best = hours.filter(h => h.score != null).sort((a, b) => b.score! - a.score!)[0];

    const dayGroups: Array<{
      key: string;
      label: string;
      start: number;
      count: number;
      peak: AstroHourRow;
      minCloud: number | null;
      maxCloud: number | null;
      moonIllumination: number | null;
      trueDarkHours: number;
      maxWindMps: number | null;
      maxKp: number | null;
      maxAuroraPotential: string;
      moonrise: string | null;
      moonset: string | null;
      moonPhaseLabel: string | null;
    }> = [];
    for (let index = 0; index < enrichedHours.length; index += 1) {
      const { hour, kpSample, auroraPotential } = enrichedHours[index];
      const key = dateKey(hour.time);
      const moonDay = moonDays.find((day) => day.date === key);
      const existing = dayGroups[dayGroups.length - 1];
      if (!existing || existing.key !== key) {
        dayGroups.push({
          key,
          label: dayLabel(hour.time),
          start: index,
          count: 1,
          peak: hour,
          minCloud: hour.cloudTotal,
          maxCloud: hour.cloudTotal,
          moonIllumination: hour.moonIlluminationPct,
          trueDarkHours: hour.isTrueDark ? 1 : 0,
          maxWindMps: hour.windMps,
          maxKp: kpSample?.kp ?? null,
          maxAuroraPotential: auroraPotential,
          moonrise: moonDay?.moonrise ?? null,
          moonset: moonDay?.moonset ?? null,
          moonPhaseLabel: moonDay?.moonPhaseLabel ?? null,
        });
      } else {
        existing.count += 1;
        if (hour.score != null && hour.score > (existing.peak.score ?? -1)) existing.peak = hour;
        if (hour.cloudTotal != null) {
          existing.minCloud =
            existing.minCloud == null ? hour.cloudTotal : Math.min(existing.minCloud, hour.cloudTotal);
          existing.maxCloud =
            existing.maxCloud == null ? hour.cloudTotal : Math.max(existing.maxCloud, hour.cloudTotal);
        }
        if (hour.moonIlluminationPct != null) existing.moonIllumination = hour.moonIlluminationPct;
        if (hour.isTrueDark) existing.trueDarkHours += 1;
        if (hour.windMps != null) {
          existing.maxWindMps =
            existing.maxWindMps == null ? hour.windMps : Math.max(existing.maxWindMps, hour.windMps);
        }
        if (kpSample?.kp != null) {
          existing.maxKp = existing.maxKp == null ? kpSample.kp : Math.max(existing.maxKp, kpSample.kp);
        }
        existing.maxAuroraPotential = 'See hourly factors';
      }
    }

    const bestRange = (time: string) => {
      const value = wallClockMs(time);
      return value != null && bestWindowContains(time, forecast.bestStartTime, forecast.bestEndTime);
    };
    return { width, xFor, yFor, linePoints, areaPath, best, dayGroups, enrichedHours, bestRange };
  }, [hours, kpForecast, latitude, moonDays, timeZone, forecast.bestStartTime, forecast.bestEndTime, columnWidth]);

  const forecastIdentity = model?.enrichedHours.length
    ? `${model.enrichedHours[0].hour.time}|${model.enrichedHours[model.enrichedHours.length - 1].hour.time}|${model.enrichedHours.length}`
    : 'empty';

  useEffect(() => {
    if (!model?.enrichedHours.length) {
      setSelectedIndex(0);
      selectedTimestampRef.current = null;
      initializedForecastRef.current = forecastIdentity;
      return;
    }
    if (initializedForecastRef.current === forecastIdentity) return;
    const firstNightIndex = model.enrichedHours.findIndex(({ hour }) => hour.isNight);
    const nextIndex = preserveSelectedIndex(
      model.enrichedHours.map(({ hour }) => hour.time),
      selectedTimestampRef.current,
      firstNightIndex >= 0 ? firstNightIndex : 0,
    );
    setSelectedIndex(nextIndex);
    selectedTimestampRef.current = model.enrichedHours[nextIndex].hour.time;
    initializedForecastRef.current = forecastIdentity;
    requestAnimationFrame(() => {
      trackRef.current?.scrollTo({ x: chartOffsetForHour(nextIndex, columnWidth, model.enrichedHours.length), animated: false });
    });
  }, [columnWidth, forecastIdentity, model]);

  if (!model) return null;
  const selected = model.enrichedHours[Math.min(selectedIndex, model.enrichedHours.length - 1)];
  const selectIndex = (index: number, align = false) => {
    const nextIndex = Math.max(0, Math.min(model.enrichedHours.length - 1, index));
    selectedTimestampRef.current = model.enrichedHours[nextIndex].hour.time;
    setSelectedIndex(nextIndex);
    if (align) trackRef.current?.scrollTo({ x: chartOffsetForHour(nextIndex, columnWidth, model.enrichedHours.length), animated: true });
  };
  const selectFromOffset = (offset: number) => {
    const index = snapHourIndex(offset, columnWidth, model.enrichedHours.length);
    const target = chartOffsetForHour(index, columnWidth, model.enrichedHours.length);
    selectIndex(index, Math.abs(offset - target) > 2);
  };
  const openAstroMap = () =>
    router.push({
      pathname: '/(tabs)/astro-map',
      params: {
        lat: String(forecast.lat),
        lon: String(forecast.lon),
        from: 'space-forecast',
        nav: String(Date.now()),
      },
    });
  const openHourly = () => router.push('/(tabs)/hourly');

  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.eyebrow}>OBSERVING FORECAST</Text>
            <Text style={styles.title}>{title}</Text>
          </View>
          <View style={styles.headerActions}>
            {onLearnSkyScore ? (
              <Pressable onPress={onLearnSkyScore} style={styles.headerAction} hitSlop={8}>
                <Text style={styles.headerActionText}>wxLearn</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={openAstroMap} style={styles.headerAction} hitSlop={8}>
              <Text style={styles.headerActionText}>Astro Map</Text>
            </Pressable>
            <Pressable onPress={openHourly} style={styles.headerAction} hitSlop={8}>
              <Text style={styles.headerActionText}>Full hourly</Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.subtitle}>
          Tap an hour to inspect cloud layers and Sky Score.
        </Text>
      </View>

      <View style={[styles.cloudLayerPanel, styles.forecastCloudProfile]}>
        <View style={styles.cloudLayerHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cloudLayerTitle}>Cloud layer profile</Text>
            <Text style={styles.cloudLayerContext}>
              {selected.hour.timeLabel} · {phaseLabel(selected.hour)} · {selected.hour.label}
            </Text>
          </View>
          <Text style={styles.cloudLayerTotal}>
            Total {cloudPct(selected.hour.cloudTotal)}
          </Text>
        </View>
        <View style={styles.cloudLayerRow}>
          {[
            { label: 'Low', value: selected.hour.cloudLow, hint: 'horizon' },
            { label: 'Mid', value: selected.hour.cloudMid, hint: 'detail' },
            { label: 'High', value: selected.hour.cloudHigh, hint: 'transparency' },
          ].map((layer) => {
            const width = layer.value == null || !Number.isFinite(layer.value) ? 0 : Math.max(3, Math.min(100, layer.value));
            return (
              <View key={layer.label} style={styles.cloudLayerItem}>
                <View style={styles.cloudLayerItemTop}>
                  <Text style={styles.cloudLayerLabel}>{layer.label}</Text>
                  <Text style={[styles.cloudLayerValue, { color: cloudColor(layer.value) }]}>
                    {cloudPct(layer.value)}
                  </Text>
                </View>
                <View style={styles.cloudLayerTrack}>
                  <View
                    style={[
                      styles.cloudLayerFill,
                      {
                        width: `${width}%`,
                        backgroundColor: cloudColor(layer.value),
                      },
                    ]}
                  />
                </View>
                <Text style={styles.cloudLayerHint}>{layer.hint}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.trackLabelRow}>
        <Text style={styles.trackLabel}>HOURLY FORECAST</Text>
        <Text style={styles.trackHint}>Tap a row or swipe; it snaps to the nearest hour</Text>
      </View>

      <ScrollView ref={trackRef} horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" scrollEventThrottle={16} onMomentumScrollEnd={(event) => selectFromOffset(event.nativeEvent.contentOffset.x)}>
        <View style={{ width: model.width }}>
          <View style={styles.daySummaryRow}>
            <View style={[styles.rowLabelCell, { width: LABEL_WIDTH }]}><Text style={styles.rowLabel}>DATE</Text></View>
            {model.dayGroups.map((group) => <View key={group.key} style={[styles.daySummary, { width: group.count * columnWidth, borderColor: chrome.border }]}><Text style={styles.dayLabel}>{group.label}</Text><Text style={styles.dayPeak}>Peak {group.peak.score ?? '—'} · {group.peak.timeLabel}</Text></View>)}
          </View>
          <View style={styles.chartWrap}>
          <Svg width={model.width} height={CHART_HEIGHT}>
            {[0, 25, 50, 75, 100].map((tick) => { const y = model.yFor(tick); return <React.Fragment key={tick}><Line x1={LABEL_WIDTH} y1={y} x2={model.width} y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth={1} /><SvgText x={4} y={y - 5} fill="rgba(255,255,255,0.52)" fontSize="10">{tick}</SvgText></React.Fragment>; })}
            {hours.map((hour, index) => <Rect key={`phase-${hour.time}`} x={LABEL_WIDTH + index * columnWidth} y={PAD_TOP} width={columnWidth} height={PLOT_HEIGHT} fill={hour.isTrueDark ? 'rgba(30,41,86,0.30)' : hour.isNight ? 'rgba(30,41,86,0.18)' : 'rgba(148,163,184,0.035)'} />)}
            {hours.map((hour, index) => model.bestRange(hour.time) ? <Rect key={`best-${hour.time}`} x={LABEL_WIDTH + index * columnWidth + 2} y={PAD_TOP} width={columnWidth - 4} height={PLOT_HEIGHT} rx={6} fill="rgba(250,204,21,0.10)" stroke="rgba(250,204,21,0.30)" strokeWidth={1} /> : null)}
            <Path d={model.areaPath} fill="rgba(59,130,246,0.12)" /><Path d={model.linePoints} fill="none" stroke="#60A5FA" strokeWidth={3} />
            {hours.map((hour, index) => { const x = model.xFor(index); const y = model.yFor(hour.score); const isSelected = index === selectedIndex; return <React.Fragment key={hour.time}>{isSelected ? <Rect x={LABEL_WIDTH + index * columnWidth + 2} y={0} width={columnWidth - 4} height={CHART_HEIGHT} rx={8} fill="rgba(125,211,252,0.07)" stroke="rgba(125,211,252,0.28)" strokeWidth={1} /> : null}<Line x1={x} y1={PAD_TOP} x2={x} y2={PAD_TOP + PLOT_HEIGHT} stroke="rgba(255,255,255,0.035)" strokeWidth={1} /><Circle cx={x} cy={y} r={hour.score == null ? 0 : isSelected ? 6 : 4} fill={scoreColor(hour.score)} stroke={isSelected ? '#F8FAFC' : 'transparent'} strokeWidth={isSelected ? 2 : 0} /><SvgText x={x} y={CHART_HEIGHT - 10} fill="rgba(255,255,255,0.68)" fontSize="10" fontWeight="700" textAnchor="middle">{hour.timeLabel}</SvgText></React.Fragment>; })}
          </Svg>
          <View style={styles.chartTouchOverlay} pointerEvents="box-none">
            {model.enrichedHours.map(({ hour }, index) => (
              <Pressable
                key={`chart-touch-${hour.time}`}
                accessibilityRole="button"
                accessibilityLabel={`Select ${hour.timeLabel}`}
                onPress={() => selectIndex(index)}
                style={[styles.chartTouchCell, { left: LABEL_WIDTH + index * columnWidth, width: columnWidth }]}
              />
            ))}
          </View>
          </View>
          {(['Sky Score', 'Clouds', 'Wind', 'Temperature', 'Moon'] as const).map((label) => <View key={label} style={styles.metricRow}><View style={[styles.rowLabelCell, { width: LABEL_WIDTH }]}><Text style={styles.rowLabel}>{label}</Text></View>{model.enrichedHours.map(({ hour }, index) => <Pressable key={`${label}-${hour.time}`} onPress={() => selectIndex(index)} style={[styles.metricCell, { width: columnWidth, backgroundColor: index === selectedIndex ? 'rgba(14,116,144,0.22)' : 'rgba(2,6,23,0.28)', borderColor: model.bestRange(hour.time) ? 'rgba(250,204,21,0.35)' : chrome.border }]}><Text style={[styles.metricCellText, label === 'Sky Score' ? { color: scoreColor(hour.score), fontWeight: '900' } : null]}>{label === 'Sky Score' ? hour.score ?? '—' : label === 'Clouds' ? cloudPct(hour.cloudTotal) : label === 'Wind' ? windMph(hour.windMps) : label === 'Temperature' ? temperatureF(hour.temperatureC) : hour.moonIsUp ? `Up ${hour.moonIlluminationPct == null ? '—' : `${Math.round(hour.moonIlluminationPct)}%`}` : 'Down'}</Text></Pressable>)}</View>)}
        </View>
      </ScrollView>
      <View style={styles.selectedDetail}>
        <Text style={styles.selectedDetailTitle}>{selected.hour.timeLabel} · {phaseLabel(selected.hour)} · {selected.hour.label}</Text>
        <Text style={styles.selectedDetailBody}>Sky Score {selected.hour.score ?? '—'} · Clouds {cloudPct(selected.hour.cloudTotal)} · Wind {windMph(selected.hour.windMps)} (gust {windMph(selected.hour.gustMps)}) · Temp {temperatureF(selected.hour.temperatureC)} · Humidity {selected.hour.humidityPct == null ? '--' : `${Math.round(selected.hour.humidityPct)}%`}</Text>
        <Text style={styles.selectedDetailBody}>Low / mid / high clouds {cloudPct(selected.hour.cloudLow)} / {cloudPct(selected.hour.cloudMid)} / {cloudPct(selected.hour.cloudHigh)} · Transparency: unavailable from this hourly feed · Visibility {visibilityLabel(selected.hour.visibilityM)} · Moon {selected.hour.moonIsUp ? `above (${selected.hour.moonIlluminationPct == null ? '--' : `${Math.round(selected.hour.moonIlluminationPct)}%`})` : 'below horizon'}</Text>
        <Text style={styles.selectedDetailBody}>Aurora context: {selected.auroraPotential} · Kp {selected.kpSample == null ? 'unavailable' : selected.kpSample.kp.toFixed(1)} · Precipitation {selected.hour.precipitationMm == null ? '--' : `${selected.hour.precipitationMm.toFixed(1)} mm`}</Text>
      </View>

      <Text style={styles.footer}>
        Best hour: {model.best?.timeLabel ?? 'Unavailable'} · Sky Score {model.best?.score ?? '—'}
      </Text>
      <Text style={styles.disclaimer}>
        Kp describes planetary activity. Darkness and cloud forecasts are separate local factors; this timeline does not predict aurora viewing probability.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerAction: {
    minHeight: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.26)',
    backgroundColor: 'rgba(14,116,144,0.12)',
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionText: {
    color: '#E0F2FE',
    fontSize: 9,
    fontWeight: '900',
  },
  eyebrow: {
    color: '#7DD3FC',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0,
    marginBottom: 5,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  cloudLayerPanel: {
    marginTop: 10,
    borderRadius: 12,
    padding: 10,
    backgroundColor: 'rgba(15,23,42,0.52)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.12)',
  },
  forecastCloudProfile: {
    marginHorizontal: 16,
    marginBottom: 14,
  },
  cloudLayerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  cloudLayerTitle: {
    color: '#E0F2FE',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  cloudLayerContext: {
    color: '#94A3B8',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    marginTop: 3,
  },
  cloudLayerTotal: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '900',
  },
  cloudLayerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cloudLayerItem: {
    flex: 1,
    minWidth: 0,
  },
  cloudLayerItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  cloudLayerLabel: {
    color: '#CBD5E1',
    fontSize: 9,
    fontWeight: '900',
  },
  cloudLayerValue: {
    fontSize: 10,
    fontWeight: '900',
  },
  cloudLayerTrack: {
    height: 6,
    marginTop: 5,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(148,163,184,0.18)',
  },
  cloudLayerFill: {
    height: '100%',
    borderRadius: 999,
  },
  cloudLayerHint: {
    marginTop: 4,
    color: '#64748B',
    fontSize: 8,
    fontWeight: '800',
  },
  trackLabelRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trackLabel: {
    color: '#7DD3FC',
    fontSize: 9,
    fontWeight: '900',
  },
  trackHint: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  daySummaryRow: {
    flexDirection: 'row',
    paddingHorizontal: 0,
  },
  chartWrap: {
    position: 'relative',
  },
  chartTouchOverlay: {
    ...StyleSheet.absoluteFillObject,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  chartTouchCell: {
    position: 'absolute',
    top: 0,
    height: CHART_HEIGHT,
  },
  rowLabelCell: {
    justifyContent: 'center',
    paddingHorizontal: 6,
    backgroundColor: 'rgba(15,23,42,0.82)',
    borderRightWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  rowLabel: {
    color: '#94A3B8',
    fontSize: 8,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  daySummary: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: 'rgba(15,23,42,0.62)',
  },
  dayLabel: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '900',
  },
  dayPeak: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  metricRow: {
    flexDirection: 'row',
    minHeight: 34,
  },
  metricCell: {
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 3,
  },
  metricCellText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  selectedDetail: {
    marginHorizontal: 12,
    marginTop: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.58)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.16)',
  },
  selectedDetailTitle: {
    color: '#E0F2FE',
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 5,
  },
  selectedDetailBody: {
    color: '#CBD5E1',
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  dayDetails: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
    marginTop: 3,
  },
  hourRow: {
    flexDirection: 'row',
    paddingBottom: 4,
  },
  hourColumn: {
    minHeight: 168,
    paddingHorizontal: 9,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderRightWidth: 1,
    backgroundColor: 'rgba(2,6,23,0.34)',
  },
  hourTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  hourTime: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '900',
  },
  hourScore: {
    fontSize: 20,
    fontWeight: '900',
  },
  hourQuality: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 3,
  },
  phase: {
    color: '#7DD3FC',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 3,
    minHeight: 14,
  },
  metricGrid: {
    gap: 5,
    marginTop: 8,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  metric: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  footer: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  disclaimer: {
    color: '#64748B',
    fontSize: 9,
    lineHeight: 13,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
});
