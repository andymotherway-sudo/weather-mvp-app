import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MarineForecastContract } from '../../app/lib/nautical/marineForecastContract';
import type { MarinePointForecastSelection } from '../../app/lib/maps/marinePointForecast';
import { MarineForecastSeriesChart } from '../nautical/MarineForecastSeriesChart';
import { MarineWeatherWindowExplorer } from './MarineWeatherWindowExplorer';

type Props = {
  selection: MarinePointForecastSelection;
  forecast: MarineForecastContract;
  frameIndex: number;
  onSetFrame: (frameIndex: number) => void;
  onClose: () => void;
};

function formatCoordinate(value: number, axis: 'lat' | 'lon') {
  const positive = axis === 'lat' ? 'N' : 'E';
  const negative = axis === 'lat' ? 'S' : 'W';
  return `${Math.abs(value).toFixed(3)}°${value >= 0 ? positive : negative}`;
}

function validTime(iso: string, timezone: string | null) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone ?? undefined, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function MarinePointForecastInspector({ selection, forecast, frameIndex, onSetFrame, onClose }: Props) {
  const active = forecast.hours[Math.max(0, Math.min(forecast.hours.length - 1, frameIndex))] ?? null;
  const series = useMemo(() => ({
    wind: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.wind.speedKts })),
    gust: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.windGustKts })),
    waves: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.totalWave.heightM == null ? null : hour.totalWave.heightM * 3.28084 })),
    swell: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.primarySwell.heightM == null ? null : hour.primarySwell.heightM * 3.28084 })),
    swellPeriod: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.primarySwell.periodS })),
    current: forecast.hours.map((hour) => ({ validAt: hour.validAt, value: hour.oceanCurrent?.speedKts ?? null })),
  }), [forecast.hours]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>MARINE POINT FORECAST</Text>
          <Text style={styles.title}>{selection.status === 'available' ? 'Selected forecast point' : 'Forecast unavailable'}</Text>
        </View>
        <Pressable onPress={onClose} style={styles.close}><Text style={styles.closeText}>Close</Text></Pressable>
      </View>

      <Text style={styles.fixture}>FIXTURE DATA · provider activation is not enabled</Text>
      <View style={styles.rows}>
        <Row label="Selected" value={`${formatCoordinate(selection.point.lat, 'lat')}, ${formatCoordinate(selection.point.lon, 'lon')}`} />
        <Row label="Forecast grid" value={selection.gridPoint ? `${formatCoordinate(selection.gridPoint.lat, 'lat')}, ${formatCoordinate(selection.gridPoint.lon, 'lon')}` : 'Unavailable'} />
        <Row label="Grid distance" value={selection.gridDistanceKm == null ? 'Unavailable' : `${selection.gridDistanceKm.toFixed(1)} km`} />
        <Row label="Model" value={`${forecast.source.provider}${forecast.source.model ? ` · ${forecast.source.model}` : ''}`} />
      </View>

      {selection.status !== 'available' ? <Text style={styles.unavailable}>{selection.reason ?? 'No valid marine forecast covers this point.'}</Text> : (
        <>
          <Text style={styles.valid}>Valid {active ? validTime(active.validAt, forecast.timezone) : 'Unavailable'}</Text>
          <View style={styles.snapshot}>
            <Text style={styles.snapshotText}>Wind {active?.wind.speedKts == null ? 'Unavailable' : `${Math.round(active.wind.speedKts)} kt`}</Text>
            <Text style={styles.snapshotText}>Waves {active?.totalWave.heightM == null ? 'Unavailable' : `${(active.totalWave.heightM * 3.28084).toFixed(1)} ft`}</Text>
            <Text style={styles.snapshotText}>Swell {active?.primarySwell.heightM == null ? 'Unavailable' : `${(active.primarySwell.heightM * 3.28084).toFixed(1)} ft / ${active.primarySwell.periodS ?? '--'} s`}</Text>
            <Text style={styles.snapshotText}>Current {active?.oceanCurrent?.speedKts == null ? 'Unavailable' : `${active.oceanCurrent.speedKts.toFixed(1)} kt`}</Text>
          </View>
          <MarineWeatherWindowExplorer forecast={forecast} activeFrameIndex={frameIndex} onSelectFrame={onSetFrame} />
          <Text style={styles.sectionTitle}>Forecast trends</Text>
          <MarineForecastSeriesChart title="Sustained wind" unit="kt" points={series.wind} accent="#7dd3fc" />
          <MarineForecastSeriesChart title="Wind gusts" unit="kt" points={series.gust} accent="#bae6fd" />
          <MarineForecastSeriesChart title="Significant wave height" unit="ft" points={series.waves} />
          <MarineForecastSeriesChart title="Primary swell height" unit="ft" points={series.swell} accent="#a5f3fc" />
          <MarineForecastSeriesChart title="Primary swell period" unit="seconds" points={series.swellPeriod} accent="#fbbf24" />
          <MarineForecastSeriesChart title="Ocean current speed" unit="kt" points={series.current} accent="#5eead4" />
          <Text style={styles.sectionTitle}>Model comparison</Text>
          <View style={styles.modelSelector}>
            <Text style={styles.modelSelectorLabel}>Forecast model</Text>
            <Pressable disabled style={styles.modelSelectorValue} accessibilityLabel="Only one forecast model is available">
              <Text style={styles.modelSelectorText}>{forecast.source.model ?? forecast.source.provider}</Text>
            </Pressable>
          </View>
          <Text style={styles.detail}>One fixture forecast is connected. A second independent model is unavailable, so no agreement or consensus is shown.</Text>
          <Text style={styles.sectionTitle}>Buoy comparison</Text>
          <Text style={styles.detail}>No compatible buoy observation is connected to this fixture forecast. Observations will only be compared when time, distance, and physical variable match.</Text>
        </>
      )}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 20 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: '#67e8f9', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#f8fafc', fontSize: 19, fontWeight: '900', marginTop: 2 },
  close: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  closeText: { color: 'rgba(255,255,255,0.86)', fontSize: 11, fontWeight: '900' },
  fixture: { color: '#fde68a', fontSize: 10, fontWeight: '900', letterSpacing: 0.55 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)', paddingVertical: 4 },
  row: { flexDirection: 'row', gap: 10, justifyContent: 'space-between', paddingVertical: 4 },
  rowLabel: { color: 'rgba(203,213,225,0.64)', fontSize: 11, fontWeight: '700' },
  rowValue: { color: 'rgba(248,250,252,0.90)', fontSize: 11, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  valid: { color: 'rgba(186,230,253,0.88)', fontSize: 12, fontWeight: '800' },
  snapshot: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  snapshotText: { color: 'rgba(248,250,252,0.90)', fontSize: 11, fontWeight: '800', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', paddingHorizontal: 8, paddingVertical: 5 },
  sectionTitle: { color: '#f8fafc', fontSize: 15, fontWeight: '900', marginTop: 6 },
  modelSelector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  modelSelectorLabel: { color: 'rgba(203,213,225,0.64)', fontSize: 11, fontWeight: '800' },
  modelSelectorValue: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.045)', paddingHorizontal: 10, paddingVertical: 6, opacity: 0.68 },
  modelSelectorText: { color: 'rgba(248,250,252,0.86)', fontSize: 11, fontWeight: '800' },
  detail: { color: 'rgba(226,232,240,0.72)', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  unavailable: { color: 'rgba(226,232,240,0.78)', fontSize: 13, lineHeight: 18, fontWeight: '700', paddingVertical: 6 },
});
