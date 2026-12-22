import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MarineForecastContract } from '../../app/lib/nautical/marineForecastContract';
import {
  activeMarineTimelineHour,
  marineSpatialLayersAvailable,
  usableMarineTimelineHours,
  type MarineForecastLayerId,
} from '../../app/lib/maps/marineForecastTimeline';
import { TimelineScrubber } from './TimelineScrubber';

type Props = {
  contract: MarineForecastContract;
  frameIndex: number;
  playing: boolean;
  expanded: boolean;
  onSetFrame: (index: number) => void;
  onSetPlaying: (playing: boolean) => void;
  onToggleExpanded: () => void;
};

const LAYERS: { id: MarineForecastLayerId; label: string }[] = [
  { id: 'wind', label: 'Wind' },
  { id: 'totalWave', label: 'Total waves' },
  { id: 'primarySwell', label: 'Primary swell' },
  { id: 'oceanCurrent', label: 'Currents' },
];

function formatValidTime(iso: string, timeZone: string | null) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone ?? undefined,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function formatDirection(directionDeg: number | null) {
  if (!Number.isFinite(directionDeg)) return null;
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return labels[Math.round((directionDeg ?? 0) / 45) % labels.length];
}

function metersToFeet(value: number | null) {
  return Number.isFinite(value) ? `${((value ?? 0) * 3.28084).toFixed(1)} ft` : 'Unavailable';
}

export function MarineForecastTimeline(props: Props) {
  const hours = useMemo(() => usableMarineTimelineHours(props.contract), [props.contract]);
  const hour = activeMarineTimelineHour(props.contract, props.frameIndex);
  const spatialLayersAvailable = marineSpatialLayersAvailable(props.contract);
  const pointLabel = `${props.contract.gridPoint?.lat.toFixed(3) ?? 'Unknown'}, ${props.contract.gridPoint?.lon.toFixed(3) ?? 'Unknown'}`;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>MARINE FORECAST TIMELINE</Text>
          <Text style={styles.title}>{props.expanded ? 'Fixture point forecast' : 'Point forecast preview'}</Text>
        </View>
        <View style={styles.fixtureBadge}>
          <Text style={styles.fixtureBadgeText}>FIXTURE DATA</Text>
        </View>
      </View>

      <TimelineScrubber
        frameIndex={props.frameIndex}
        playing={props.playing}
        frames={hours.map((forecastHour) => ({ iso: forecastHour.validAt }))}
        modeLabel="Fixture playback"
        formatFrameLabel={(iso) => formatValidTime(iso, props.contract.timezone)}
        formatFrameMeta={(iso) => `Forecast valid ${formatValidTime(iso, props.contract.timezone)}`}
        formatEndpointLabel={(iso) => formatValidTime(iso, props.contract.timezone)}
        formatEndpointDetail={() => ''}
        latestBadgeLabel="FORECAST"
        nonLatestBadgeLabel="FORECAST"
        playAccessibilityLabel={(playing) => (playing ? 'Pause marine forecast playback' : 'Play marine forecast playback')}
        onSetFrame={props.onSetFrame}
        onSetPlaying={props.onSetPlaying}
        expanded={props.expanded}
        onToggleExpanded={props.onToggleExpanded}
      />

      {props.expanded ? (
        <>
          <Text style={styles.detail}>
            Southern California test grid {pointLabel}. This is design-review data, not the selected marine location.
          </Text>

          <View style={styles.layerRow}>
            {LAYERS.map((layer) => (
              <Pressable key={layer.id} disabled={!spatialLayersAvailable} style={styles.layerChip}>
                <Text style={styles.layerChipText}>{layer.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.unavailable}>
            Spatial map layers are unavailable until a licensed gridded forecast source is connected.
          </Text>
        </>
      ) : null}

      {props.expanded && hour ? (
        <View style={styles.values}>
          <Text style={styles.valuesLabel}>Point values for this valid time</Text>
          <View style={styles.valueGrid}>
            <Text style={styles.value}>Total waves {metersToFeet(hour.totalWave.heightM)}</Text>
            <Text style={styles.value}>Primary swell {metersToFeet(hour.primarySwell.heightM)}</Text>
            <Text style={styles.value}>Wind {Number.isFinite(hour.wind.speedKts) ? `${Math.round(hour.wind.speedKts ?? 0)} kt` : 'Unavailable'}</Text>
            <Text style={styles.value}>Current {hour.oceanCurrent && Number.isFinite(hour.oceanCurrent.speedKts) ? `${(hour.oceanCurrent.speedKts ?? 0).toFixed(1)} kt ${formatDirection(hour.oceanCurrent.directionDeg) ?? ''}`.trim() : 'Unavailable'}</Text>
          </View>
          <Text style={styles.legend}>Waves in ft · wind/current in kt · directions from true north except currents, which are toward true north.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: '#67e8f9', fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  title: { color: '#f8fafc', fontSize: 15, fontWeight: '900', marginTop: 2 },
  fixtureBadge: { borderRadius: 999, backgroundColor: 'rgba(251,191,36,0.16)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.34)', paddingHorizontal: 8, paddingVertical: 5 },
  fixtureBadgeText: { color: '#fde68a', fontSize: 9, fontWeight: '900', letterSpacing: 0.55 },
  detail: { color: 'rgba(226,232,240,0.70)', fontSize: 10, fontWeight: '700', lineHeight: 14 },
  layerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  layerChip: { borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.035)', paddingHorizontal: 9, paddingVertical: 6, opacity: 0.5 },
  layerChipText: { color: 'rgba(226,232,240,0.82)', fontSize: 10, fontWeight: '900' },
  unavailable: { color: 'rgba(186,230,253,0.72)', fontSize: 10, fontWeight: '700', lineHeight: 13 },
  values: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.10)', paddingTop: 8, gap: 5 },
  valuesLabel: { color: 'rgba(255,255,255,0.58)', fontSize: 10, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.55 },
  valueGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  value: { color: 'rgba(248,250,252,0.94)', fontSize: 11, fontWeight: '800' },
  legend: { color: 'rgba(203,213,225,0.55)', fontSize: 9, fontWeight: '700', lineHeight: 12 },
});
