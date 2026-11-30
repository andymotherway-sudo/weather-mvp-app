import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';
import { PremiumMetricIcon } from '../weather/PremiumWeatherIcon';

type UnitSystem = 'us' | 'metric';

export type AtmosphericCoreValues = {
  precipChancePct?: number | null;
  cloudCoverPct?: number | null;
  dewPointC?: number | null;
  humidityPct?: number | null;
  windSpeedMps?: number | null;
  windGustMps?: number | null;
};

function clampPct(v?: number | null): number | null {
  if (v == null || Number.isNaN(v)) return null;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function toF(c: number) {
  return (c * 9) / 5 + 32;
}

function mpsToMph(mps: number) {
  return mps * 2.2369362920544;
}

function mpsToKph(mps: number) {
  return mps * 3.6;
}

function fmtTemp(dewPointC: number, units: UnitSystem) {
  const n = units === 'us' ? toF(dewPointC) : dewPointC;
  return `${Math.round(n)}°`;
}

function fmtSpeed(mps: number, units: UnitSystem) {
  const n = units === 'us' ? mpsToMph(mps) : mpsToKph(mps);
  return `${Math.round(n)}`;
}

function speedUnitLabel(units: UnitSystem) {
  return units === 'us' ? 'mph' : 'km/h';
}

function displayOrDash(v: string | null) {
  return v == null ? '—' : v;
}

type Props = {
  values: AtmosphericCoreValues;
  units?: UnitSystem;
  compact?: boolean;
};

export function AtmosphericCoreRow({ values, units = 'us', compact = false }: Props) {
  const precip = clampPct(values.precipChancePct);
  const clouds = clampPct(values.cloudCoverPct);
  const humid = clampPct(values.humidityPct);

  const dew =
    values.dewPointC == null || Number.isNaN(values.dewPointC) ? null : fmtTemp(values.dewPointC, units);

  const wind =
    values.windSpeedMps == null || Number.isNaN(values.windSpeedMps) ? null : fmtSpeed(values.windSpeedMps, units);

  const gust =
    values.windGustMps == null || Number.isNaN(values.windGustMps) ? null : fmtSpeed(values.windGustMps, units);

  const spdUnit = speedUnitLabel(units);

  return (
    <View style={[styles.grid, compact && styles.gridCompact]}>
      <MetricTile kind="precip" value={precip == null ? null : `${precip}%`} label="Precip" compact={compact} />
      <MetricTile kind="cloud" value={clouds == null ? null : `${clouds}%`} label="Clouds" compact={compact} />
      <StackTile
        kind="dew"
        primary={dew}
        secondary={humid == null ? null : `${humid}%`}
        labelPrimary="Dew"
        labelSecondary="RH"
        compact={compact}
      />
      <WindGustTile wind={wind} gust={gust} unit={spdUnit} compact={compact} />
    </View>
  );
}

function MetricTile({
  kind,
  value,
  label,
  compact,
}: {
  kind: 'precip' | 'cloud';
  value: string | null;
  label: string;
  compact: boolean;
}) {
  const { chrome } = useAppChrome();
  return (
    <View style={[styles.tile, compact && styles.tileCompact, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <PremiumMetricIcon kind={kind} size={compact ? 20 : 22} style={styles.iconBadge} />
      <Text style={[styles.value, compact && styles.valueCompact, { color: chrome.textPrimary }]}>{displayOrDash(value)}</Text>
      <Text style={[styles.label, compact && styles.labelCompact, { color: chrome.textSecondary }]}>{label}</Text>
    </View>
  );
}

function StackTile({
  kind,
  primary,
  secondary,
  labelPrimary,
  labelSecondary,
  compact,
}: {
  kind: 'dew';
  primary: string | null;
  secondary: string | null;
  labelPrimary?: string;
  labelSecondary?: string;
  compact: boolean;
}) {
  const { chrome } = useAppChrome();
  return (
    <View style={[styles.tile, compact && styles.tileCompact, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <PremiumMetricIcon kind={kind} size={compact ? 20 : 22} style={styles.iconBadge} />
      <Text style={[styles.value, compact && styles.valueCompact, { color: chrome.textPrimary }]}>{displayOrDash(primary)}</Text>
      <Text style={[styles.subValue, compact && styles.subValueCompact, { color: chrome.textSecondary }]}>{displayOrDash(secondary)}</Text>
      <Text style={[styles.label, compact && styles.labelCompact, { color: chrome.textSecondary }]}>
        {labelPrimary}
        {labelSecondary ? ` · ${labelSecondary}` : ''}
      </Text>
    </View>
  );
}

function WindGustTile({
  wind,
  gust,
  unit,
  compact,
}: {
  wind: string | null;
  gust: string | null;
  unit: string;
  compact: boolean;
}) {
  const { chrome } = useAppChrome();
  const hasAny = wind != null || gust != null;
  const pair = hasAny ? `${displayOrDash(wind)} → ${displayOrDash(gust)}` : '—';

  return (
    <View style={[styles.tile, compact && styles.tileCompact, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <PremiumMetricIcon kind="wind" size={compact ? 20 : 22} style={styles.iconBadge} />
      <Text style={[styles.value, compact && styles.valueCompact, { color: chrome.textPrimary }]}>{pair}</Text>
      <Text style={[styles.label, compact && styles.labelCompact, { color: chrome.textSecondary }]}>{`Wind → Gust · ${unit}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  gridCompact: {
    gap: theme.spacing.sm,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 82,
    minHeight: 106,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    justifyContent: 'flex-start',
  },
  tileCompact: {
    minHeight: 94,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.lg,
  },
  iconBadge: {
    marginBottom: theme.spacing.sm,
  },
  value: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  valueCompact: {
    fontSize: 18,
    lineHeight: 22,
  },
  subValue: {
    marginTop: 3,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 18,
    opacity: 0.8,
  },
  subValueCompact: {
    fontSize: 13,
    lineHeight: 16,
    marginTop: 2,
  },
  label: {
    marginTop: 8,
    fontSize: 12,
    opacity: 0.78,
  },
  labelCompact: {
    marginTop: 7,
    fontSize: 11,
    opacity: 0.75,
  },
});
