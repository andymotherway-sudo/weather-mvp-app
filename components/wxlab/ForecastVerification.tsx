import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsDesk } from '../../app/lib/nws/useNwsDesk';

type ModelForecast = {
  temperatureF: number | null;
  dewPointF: number | null;
  windMph: number | null;
  gustMph: number | null;
  precipChancePct: number | null;
  validTime: string | null;
  offsetMinutes: number | null;
};

type Metric = {
  label: string;
  forecast: number | null;
  observed: number | null;
  unit: string;
  describe: (difference: number) => string;
};

const STALE_OBSERVATION_MINUTES = 120;
const MAX_MODEL_TIME_OFFSET_MINUTES = 90;

function formatNumber(value: number | null, unit: string) {
  return value == null ? '—' : `${Math.round(value)}${unit}`;
}

function formatAge(minutes: number | null) {
  if (minutes == null) return 'time unavailable';
  if (minutes < 1) return 'just reported';
  return `${minutes}m old`;
}

function formatTime(value: string | null) {
  if (!value) return 'time unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'time unavailable';
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function signedDifference(value: number) {
  return `${value > 0 ? '+' : ''}${Math.round(value)}`;
}

function ComparisonMetric({ metric, modelLabel }: { metric: Metric; modelLabel: string }) {
  if (metric.forecast == null || metric.observed == null) return null;
  const difference = metric.observed - metric.forecast;

  return (
    <View style={styles.metric}>
      <View style={styles.metricHeading}>
        <Text style={styles.metricLabel}>{metric.label}</Text>
        <Text style={[styles.difference, Math.abs(difference) >= (metric.unit === '°F' ? 3 : 4) && styles.differenceAmber]}>
          {signedDifference(difference)}{metric.unit}
        </Text>
      </View>
      <View style={styles.valueRow}>
        <View style={styles.valueGroup}>
          <Text style={styles.valueCaption}>{modelLabel}</Text>
          <Text style={styles.value}>{formatNumber(metric.forecast, metric.unit)}</Text>
        </View>
        <View style={styles.rule} />
        <View style={styles.valueGroup}>
          <Text style={styles.valueCaption}>Observed</Text>
          <Text style={styles.value}>{formatNumber(metric.observed, metric.unit)}</Text>
        </View>
      </View>
      <Text style={styles.metricExplanation}>{metric.describe(difference)}</Text>
    </View>
  );
}

export function ForecastVerification({
  desk,
  modelLabel,
  modelForecast,
  onOpenLearnTopic,
}: {
  desk: NwsDesk | null;
  modelLabel: string;
  modelForecast: ModelForecast;
  onOpenLearnTopic: (topicId?: string) => void;
}) {
  const verification = desk?.verification;
  const station = verification?.station ?? null;
  const observed = verification?.observed ?? null;
  const nwsForecast = verification?.nwsForecast ?? null;
  if (!station && !observed && !nwsForecast) return null;

  const observedAtMs = Date.parse(station?.observedAt ?? '');
  const observationAgeMinutes = Number.isFinite(observedAtMs)
    ? Math.max(0, Math.round((Date.now() - observedAtMs) / 60000))
    : null;
  const observationFresh = observationAgeMinutes != null && observationAgeMinutes <= STALE_OBSERVATION_MINUTES;
  const modelTimeAligned =
    modelForecast.validTime != null &&
    modelForecast.offsetMinutes != null &&
    modelForecast.offsetMinutes <= MAX_MODEL_TIME_OFFSET_MINUTES;
  const nwsTimeAligned = nwsForecast?.alignedToObservation === true;
  const comparable = Boolean(observationFresh && modelTimeAligned && nwsTimeAligned && observed);
  const stationLabel = [station?.id, station?.distanceMiles != null ? `${station.distanceMiles.toFixed(1)} mi away` : null]
    .filter(Boolean)
    .join(' · ');
  const forecastSpread =
    nwsTimeAligned && nwsForecast?.temperatureF != null && modelForecast.temperatureF != null
      ? modelForecast.temperatureF - nwsForecast.temperatureF
      : null;

  const status = !station
    ? 'No nearby station observation is available for comparison.'
    : !observationFresh
      ? `The latest station observation is ${formatAge(observationAgeMinutes)}, so OMNIwx is not treating it as a current verification.`
      : !nwsTimeAligned
        ? 'The available NWS period does not cover the station observation time, so comparison is withheld.'
        : !modelTimeAligned
          ? 'No selected-model hourly value is close enough to the station observation time for comparison.'
          : 'Forecast values are aligned to the same current station-observation window.';

  const metrics: Metric[] = [
    {
      label: 'Temperature',
      forecast: modelForecast.temperatureF,
      observed: comparable ? observed?.temperatureF ?? null : null,
      unit: '°F',
      describe: (difference) => `Observed air temperature is ${Math.abs(Math.round(difference))}°F ${difference >= 0 ? 'warmer' : 'cooler'} than ${modelLabel}.`,
    },
    {
      label: 'Dew point',
      forecast: modelForecast.dewPointF,
      observed: comparable ? observed?.dewPointF ?? null : null,
      unit: '°F',
      describe: (difference) => `Observed moisture is ${Math.abs(Math.round(difference))}°F ${difference >= 0 ? 'higher' : 'lower'} than ${modelLabel}.`,
    },
    {
      label: 'Wind speed',
      forecast: modelForecast.windMph,
      observed: comparable ? observed?.windMph ?? null : null,
      unit: ' mph',
      describe: (difference) => `Observed wind is ${Math.abs(Math.round(difference))} mph ${difference >= 0 ? 'stronger' : 'lighter'} than ${modelLabel}.`,
    },
  ];
  const metricCount = metrics.filter((metric) => metric.forecast != null && metric.observed != null).length;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>FORECAST VERIFICATION</Text>
          <Text style={styles.title}>Forecast vs Reality</Text>
        </View>
        <Pressable style={styles.learnButton} onPress={() => onOpenLearnTopic('forecast-confidence')}>
          <Text style={styles.learnButtonText}>wxLearn</Text>
        </Pressable>
      </View>

      <View style={[styles.status, comparable ? styles.statusGood : styles.statusCaution]}>
        <Text style={styles.statusTitle}>{comparable ? 'Time-aligned comparison' : 'Comparison paused'}</Text>
        <Text style={styles.statusCopy}>{status}</Text>
      </View>

      <View style={styles.metadata}>
        <View style={styles.metadataItem}>
          <Text style={styles.metadataLabel}>STATION</Text>
          <Text style={styles.metadataValue}>{stationLabel || 'Nearest NWS station'}</Text>
          <Text style={styles.metadataSub}>{station?.observedAt ? `${formatTime(station.observedAt)} · ${formatAge(observationAgeMinutes)}` : 'Observation timestamp unavailable'}</Text>
        </View>
        <View style={styles.metadataItem}>
          <Text style={styles.metadataLabel}>MODEL HOUR</Text>
          <Text style={styles.metadataValue}>{modelForecast.validTime ? formatTime(modelForecast.validTime) : 'Unavailable'}</Text>
          <Text style={styles.metadataSub}>{modelForecast.offsetMinutes != null ? `${modelForecast.offsetMinutes} min from observation` : 'Alignment unavailable'}</Text>
        </View>
      </View>

      {comparable && metricCount > 0 ? <View style={styles.metricList}>{metrics.map((metric) => <ComparisonMetric key={metric.label} metric={metric} modelLabel={modelLabel} />)}</View> : null}

      <View style={styles.nwsBand}>
        <Text style={styles.nwsLabel}>NWS GRID PERIOD</Text>
        <Text style={styles.nwsValue}>
          {nwsForecast?.temperatureF != null ? `${Math.round(nwsForecast.temperatureF)}°F` : '—'}
          {nwsForecast?.windMph != null ? ` · ${Math.round(nwsForecast.windMph)} mph` : ''}
        </Text>
        <Text style={styles.nwsCopy}>
          {nwsTimeAligned
            ? forecastSpread == null
              ? 'Covers the station observation time.'
              : `${modelLabel} is ${Math.abs(Math.round(forecastSpread))}°F ${forecastSpread >= 0 ? 'warmer' : 'cooler'} than the aligned NWS grid period.`
            : 'No NWS period aligned to the station observation time.'}
        </Text>
      </View>

      <Text style={styles.disclaimer}>This compares active forecasts with a fresh nearby observation. It is not historical model skill, a confidence rating, or a forecast guarantee.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, marginBottom: 12, borderRadius: 22, padding: 16, gap: 12, backgroundColor: 'rgba(5, 19, 43, 0.96)', borderWidth: 1, borderColor: 'rgba(103, 232, 249, 0.22)' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  kicker: { fontSize: 11, letterSpacing: 1.8, fontWeight: '900', color: 'rgba(125, 211, 252, 0.95)' },
  title: { marginTop: 4, fontSize: 21, lineHeight: 26, fontWeight: '900', color: '#ffffff' },
  learnButton: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  learnButtonText: { fontSize: 12, fontWeight: '900', color: 'rgba(255,255,255,0.9)' },
  status: { borderRadius: 16, padding: 13, gap: 5, borderWidth: 1 },
  statusGood: { backgroundColor: 'rgba(8, 145, 178, 0.13)', borderColor: 'rgba(103, 232, 249, 0.34)' },
  statusCaution: { backgroundColor: 'rgba(217, 119, 6, 0.12)', borderColor: 'rgba(251, 191, 36, 0.36)' },
  statusTitle: { fontSize: 13, fontWeight: '900', color: '#f8fafc' },
  statusCopy: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(226, 232, 240, 0.86)' },
  metadata: { flexDirection: 'row', gap: 10 },
  metadataItem: { flex: 1, minWidth: 0, borderRadius: 15, padding: 12, gap: 4, backgroundColor: 'rgba(15, 33, 62, 0.95)', borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.16)' },
  metadataLabel: { fontSize: 10, letterSpacing: 1.25, fontWeight: '900', color: 'rgba(148, 163, 184, 0.92)' },
  metadataValue: { fontSize: 14, lineHeight: 19, fontWeight: '900', color: '#f8fafc' },
  metadataSub: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(186, 230, 253, 0.78)' },
  metricList: { gap: 9 },
  metric: { borderRadius: 16, padding: 13, gap: 8, backgroundColor: 'rgba(10, 31, 58, 0.94)', borderWidth: 1, borderColor: 'rgba(71, 85, 105, 0.34)' },
  metricHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  metricLabel: { fontSize: 12, letterSpacing: 1.1, fontWeight: '900', color: 'rgba(186, 230, 253, 0.92)' },
  difference: { fontSize: 15, fontWeight: '900', color: '#67e8f9' },
  differenceAmber: { color: '#fbbf24' },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  valueGroup: { flex: 1, gap: 2 },
  valueCaption: { fontSize: 10, fontWeight: '800', color: 'rgba(148, 163, 184, 0.95)' },
  value: { fontSize: 20, fontWeight: '900', color: '#ffffff' },
  rule: { width: 1, height: 34, backgroundColor: 'rgba(148, 163, 184, 0.32)' },
  metricExplanation: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(226, 232, 240, 0.77)' },
  nwsBand: { borderRadius: 15, padding: 12, gap: 3, backgroundColor: 'rgba(2, 6, 23, 0.42)', borderWidth: 1, borderColor: 'rgba(56, 189, 248, 0.16)' },
  nwsLabel: { fontSize: 10, letterSpacing: 1.25, fontWeight: '900', color: 'rgba(147, 197, 253, 0.92)' },
  nwsValue: { fontSize: 16, fontWeight: '900', color: '#f8fafc' },
  nwsCopy: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(203, 213, 225, 0.76)' },
  disclaimer: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(148, 163, 184, 0.85)' },
});
