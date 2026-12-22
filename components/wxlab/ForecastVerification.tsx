import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsDesk } from '../../app/lib/nws/useNwsDesk';
import { Card } from '../layout/Card';
import { theme } from '../../styles/theme';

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

function comparisonLead(metric: Metric | undefined) {
  if (!metric || metric.forecast == null || metric.observed == null) return 'Matching forecast and observation values are not available yet.';
  const difference = Math.round(metric.observed - metric.forecast);
  const magnitude = Math.abs(difference);
  if (metric.label === 'Temperature') {
    if (magnitude < 2) return 'Temperature was close to the forecast.';
    return `The forecast was ${magnitude}°F ${difference < 0 ? 'warmer' : 'cooler'} than observed.`;
  }
  if (metric.label === 'Wind speed') {
    if (magnitude < 3) return 'Wind speeds were close to the forecast.';
    return `The forecast was ${magnitude} mph ${difference < 0 ? 'windier' : 'lighter'} than observed.`;
  }
  if (magnitude < 2) return 'Dew point was close to the forecast.';
  return `The forecast dew point was ${magnitude}°F ${difference < 0 ? 'higher' : 'lower'} than observed.`;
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
  const comparableMetrics = metrics.filter((metric) => metric.forecast != null && metric.observed != null);
  const metricCount = comparableMetrics.length;
  const alignmentReason = !station
    ? 'No nearby NWS station reading is available yet.'
    : !observationFresh
      ? 'The latest station reading is older than the two-hour verification window.'
      : !modelTimeAligned
        ? 'The nearest hourly model value is outside the 90-minute matching window.'
        : !nwsTimeAligned
          ? 'The current NWS forecast period does not cover the station observation time.'
          : null;
  const status = !station
    ? 'Waiting for a nearby station reading to compare with the forecast.'
    : !observationFresh
      ? 'Waiting for a recent enough station reading to compare with the forecast.'
      : !nwsTimeAligned || !modelTimeAligned
        ? alignmentReason ?? 'Waiting for a forecast period that matches the latest station reading.'
        : metricCount
          ? comparisonLead(comparableMetrics[0])
          : 'Matching forecast and observation values are not available yet.';

  return (
    <Card style={styles.card}>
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
        <Text style={styles.statusTitle}>{comparable ? 'Forecast check' : 'Not enough matching data yet'}</Text>
        <Text style={styles.statusCopy}>{status}</Text>
      </View>

      <View style={styles.contextRow}>
        <Text style={styles.contextCopy}>{stationLabel || 'Nearest NWS station'}{station?.observedAt ? ` · observed ${formatTime(station.observedAt)} (${formatAge(observationAgeMinutes)})` : ' · observation time unavailable'}</Text>
        <Text style={styles.contextCopy}>Forecast {modelForecast.validTime ? formatTime(modelForecast.validTime) : 'time unavailable'}{modelForecast.offsetMinutes != null ? ` · ${modelForecast.offsetMinutes} min apart` : ''}</Text>
      </View>

      {comparable && metricCount > 0 ? <View style={styles.metricList}>{metrics.map((metric) => <ComparisonMetric key={metric.label} metric={metric} modelLabel={modelLabel} />)}</View> : null}

      {comparable && nwsForecast?.name ? <Text style={styles.nwsContext}>Matched against the NWS {nwsForecast.name} period.</Text> : null}

      <Pressable onPress={() => onOpenLearnTopic('forecast-confidence')} accessibilityRole="button" style={styles.methodLink}>
        <Text style={styles.methodLinkText}>How this comparison works</Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  // The shared Card supplies the approved glass surface; this content should not add a second outline.
  card: { marginVertical: theme.spacing.md, padding: theme.spacing.lg, gap: theme.spacing.md, borderRadius: theme.radius.xl, borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  kicker: { fontSize: 11, letterSpacing: 1.8, fontWeight: '900', color: 'rgba(125, 211, 252, 0.95)' },
  title: { marginTop: 4, fontSize: 21, lineHeight: 26, fontWeight: '900', color: '#ffffff' },
  learnButton: { borderRadius: theme.radius.pill, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border },
  learnButtonText: { fontSize: 12, fontWeight: '900', color: 'rgba(255,255,255,0.9)' },
  status: { borderRadius: theme.radius.lg, padding: 13, gap: 5, borderWidth: 1, backgroundColor: theme.semantic.glass.subtle },
  statusGood: { borderColor: theme.semantic.glass.border },
  statusCaution: { borderColor: theme.semantic.glass.border },
  statusTitle: { fontSize: 13, fontWeight: '900', color: '#f8fafc' },
  statusCopy: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(226, 232, 240, 0.86)' },
  contextRow: { gap: 2 },
  contextCopy: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(186, 230, 253, 0.72)' },
  metricList: { gap: 9 },
  metric: { borderRadius: theme.radius.lg, padding: 13, gap: 8, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border },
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
  nwsContext: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(203, 213, 225, 0.66)' },
  methodLink: { alignSelf: 'flex-start', paddingVertical: 2 },
  methodLinkText: { fontSize: 11, lineHeight: 16, fontWeight: '900', color: '#67e8f9' },
});
