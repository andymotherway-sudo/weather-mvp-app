import MapLibreGL from '@maplibre/maplibre-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsStormReport, NwsStormReports } from '../../app/lib/nws/useNwsDesk';
import { MapRenderer, type RadarOverlay, type Region } from '../maps/MapRenderer';
import { Card } from '../layout/Card';
import { theme } from '../../styles/theme';

type WindowHours = 24 | 72;

const EMPTY_RADAR: RadarOverlay = { enabled: false, templates: [], opacities: [], tileMaxZ: 12 };

function reportKind(event: string) {
  if (/tornado|funnel/i.test(event)) return { label: 'Tornado', color: '#ef4444' };
  if (/hail/i.test(event)) return { label: 'Hail', color: '#a78bfa' };
  if (/wind|gust|thunderstorm/i.test(event)) return { label: 'Wind', color: '#fb923c' };
  if (/flood|flash/i.test(event)) return { label: 'Flood', color: '#38bdf8' };
  if (/snow|ice|winter/i.test(event)) return { label: 'Winter', color: '#93c5fd' };
  return { label: 'Other', color: '#94a3b8' };
}

function formatReportTime(value: string | null) {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function markerRegion(reports: NwsStormReport[], center: { lat: number; lon: number }): Region {
  const mappable = reports.filter((report) => report.lat != null && report.lon != null);
  if (!mappable.length) return { latitude: center.lat, longitude: center.lon, latitudeDelta: 3.8, longitudeDelta: 3.8 };
  const lats = mappable.map((report) => report.lat as number);
  const lons = mappable.map((report) => report.lon as number);
  const lowLat = Math.min(...lats);
  const highLat = Math.max(...lats);
  const lowLon = Math.min(...lons);
  const highLon = Math.max(...lons);
  return {
    latitude: (lowLat + highLat) / 2,
    longitude: (lowLon + highLon) / 2,
    latitudeDelta: Math.max(1.5, (highLat - lowLat) * 1.55),
    longitudeDelta: Math.max(1.8, (highLon - lowLon) * 1.55),
  };
}

export function RegionalStormIntelligence({
  reports,
  loading,
  error,
  hours,
  onHoursChange,
  center,
  onOpenLearnTopic,
}: {
  reports: NwsStormReports | null;
  loading: boolean;
  error: string | null;
  hours: WindowHours;
  onHoursChange: (hours: WindowHours) => void;
  center: { lat: number; lon: number };
  onOpenLearnTopic: (topicId?: string) => void;
}) {
  const allReports = reports?.reports ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = allReports.find((report, index) => (report.id ?? `report-${index}`) === selectedId) ?? allReports[0] ?? null;
  const mappableReports = allReports.filter((report) => report.lat != null && report.lon != null);
  const region = useMemo(() => markerRegion(allReports, center), [allReports, center]);
  const geojson = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: mappableReports.map((report, index) => {
      const kind = reportKind(report.event);
      return {
        type: 'Feature' as const,
        id: report.id ?? `report-${index}`,
        properties: { reportId: report.id ?? `report-${index}`, markerColor: kind.color, markerLabel: kind.label },
        geometry: { type: 'Point' as const, coordinates: [report.lon as number, report.lat as number] },
      };
    }),
  }), [mappableReports]);
  const counts = useMemo(() => {
    const byKind = new Map<string, number>();
    for (const report of allReports) {
      const label = reportKind(report.event).label;
      byKind.set(label, (byKind.get(label) ?? 0) + 1);
    }
    return [...byKind.entries()].sort((a, b) => b[1] - a[1]);
  }, [allReports]);

  useEffect(() => {
    if (!allReports.length) setSelectedId(null);
    else if (!selectedId || !allReports.some((report, index) => (report.id ?? `report-${index}`) === selectedId)) setSelectedId(allReports[0].id ?? 'report-0');
  }, [allReports, selectedId]);

  const onMarkerPress = (event: any) => {
    const feature = event?.features?.[0] ?? event?.feature;
    const id = typeof feature?.properties?.reportId === 'string' ? feature.properties.reportId : null;
    if (id) setSelectedId(id);
  };
  const sourceWindow = reports?.hours ?? hours;
  const sourceOffice = reports?.office?.id ? `WFO ${reports.office.id}` : 'NWS office';

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>REGIONAL STORM INTELLIGENCE</Text>
          <Text style={styles.title}>Official Storm Reports</Text>
        </View>
        <Pressable style={styles.learnButton} onPress={() => onOpenLearnTopic('local-storm-reports')} accessibilityRole="button">
          <Text style={styles.learnButtonText}>wxLearn</Text>
        </Pressable>
      </View>

      <View style={styles.windowRow}>
        {([24, 72] as WindowHours[]).map((value) => (
          <Pressable key={value} style={[styles.windowButton, hours === value && styles.windowButtonActive]} onPress={() => onHoursChange(value)} accessibilityRole="button" accessibilityState={{ selected: hours === value }}>
            <Text style={[styles.windowText, hours === value && styles.windowTextActive]}>Last {value}h</Text>
          </Pressable>
        ))}
      </View>

      {loading && !reports ? <View style={styles.loading}><ActivityIndicator size="small" color="#67e8f9" /><Text style={styles.muted}>Checking official NWS reports...</Text></View> : null}
      {error && !reports ? <View style={styles.empty}><Text style={styles.emptyTitle}>Storm reports unavailable</Text><Text style={styles.emptyCopy}>Official reports from this NWS office are temporarily unavailable.</Text></View> : null}

      {reports ? (
        <>
          <View style={styles.metaRow}><Text style={styles.meta}>{sourceOffice}</Text><Text style={styles.meta}>Last {sourceWindow}h</Text><Text style={styles.meta}>{allReports.length} official record{allReports.length === 1 ? '' : 's'}</Text></View>
          {allReports.length === 0 ? (
            <View style={styles.empty}><Text style={styles.emptyTitle}>No official storm reports</Text><Text style={styles.emptyCopy}>No reports from this NWS office in the past {sourceWindow} hours.</Text></View>
          ) : (
            <>
              <View style={styles.countRow}>{counts.map(([label, count]) => <View key={label} style={styles.countPill}><Text style={styles.countValue}>{count}</Text><Text style={styles.countLabel}>{label}</Text></View>)}</View>
              {mappableReports.length ? (
                <View style={styles.mapFrame}>
                  <MapRenderer initialRegion={region} mapStyle="dark" radar={EMPTY_RADAR} onRegionChangeComplete={() => undefined} scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} rotateEnabled={false}>
                    <MapLibreGL.ShapeSource id="wxlab-storm-reports" shape={geojson as any} onPress={onMarkerPress}>
                      <MapLibreGL.CircleLayer id="wxlab-storm-report-halo" style={{ circleRadius: 13, circleColor: ['get', 'markerColor'], circleOpacity: 0.22 }} />
                      <MapLibreGL.CircleLayer id="wxlab-storm-report-points" style={{ circleRadius: 7, circleColor: ['get', 'markerColor'], circleStrokeWidth: 2, circleStrokeColor: '#f8fafc' }} />
                    </MapLibreGL.ShapeSource>
                  </MapRenderer>
                  <Text style={styles.mapCaption}>Tap an official marker to open its report.</Text>
                </View>
              ) : <Text style={styles.mapUnavailable}>These official records do not include mappable coordinates.</Text>}

              {selected ? <View style={styles.detail}>
                <View style={styles.detailTop}><View style={[styles.eventDot, { backgroundColor: reportKind(selected.event).color }]} /><Text style={styles.detailEvent}>{selected.event}</Text></View>
                <Text style={styles.detailTime}>{formatReportTime(selected.issuedAt)}{selected.distanceMiles != null ? ` · ${selected.distanceMiles.toFixed(1)} mi away` : ''}</Text>
                <Text style={styles.detailLocation}>{[selected.location, selected.countyState].filter(Boolean).join(' · ') || 'Official location not published'}</Text>
                <View style={styles.detailFacts}><Text style={styles.detailFact}>Magnitude: {selected.magnitude ?? 'Not listed'}</Text><Text style={styles.detailFact}>Source: {selected.source ?? 'NWS report'}</Text></View>
                {selected.remarks ? <Text style={styles.remarks}>{selected.remarks}</Text> : <Text style={styles.remarks}>No official narrative was published with this record.</Text>}
              </View> : null}
            </>
          )}
          <Text style={styles.source}>Source: {reports.source}</Text>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  // Match the Forecaster's Desk: the shared Card owns the glass outline and elevation.
  card: { marginVertical: theme.spacing.md, padding: theme.spacing.lg, gap: theme.spacing.md, borderRadius: theme.radius.xl, borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, headerCopy: { flex: 1, minWidth: 0 }, kicker: { fontSize: 10, letterSpacing: 1.6, fontWeight: '900', color: 'rgba(125,211,252,0.95)' }, title: { marginTop: 4, fontSize: 21, lineHeight: 26, fontWeight: '900', color: '#fff' },
  learnButton: { borderRadius: theme.radius.pill, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, learnButtonText: { fontSize: 12, fontWeight: '900', color: 'rgba(255,255,255,0.9)' },
  windowRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, windowButton: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(148,163,184,0.3)' }, windowButtonActive: { backgroundColor: 'rgba(14,165,233,0.22)', borderColor: 'rgba(103,232,249,0.7)' }, windowText: { fontSize: 12, fontWeight: '900', color: 'rgba(203,213,225,0.85)' }, windowTextActive: { color: '#e0f2fe' },
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center' }, muted: { fontSize: 13, fontWeight: '700', color: 'rgba(203,213,225,0.72)' }, metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, meta: { fontSize: 11, fontWeight: '800', color: 'rgba(148,163,184,0.95)' },
  empty: { borderRadius: theme.radius.lg, padding: 14, gap: 5, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, emptyTitle: { fontSize: 16, fontWeight: '900', color: '#f8fafc' }, emptyCopy: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(203,213,225,0.8)' },
  countRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, countPill: { minWidth: 67, borderRadius: theme.radius.md, padding: 10, gap: 2, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, countValue: { fontSize: 19, fontWeight: '900', color: '#67e8f9' }, countLabel: { fontSize: 10, fontWeight: '900', color: 'rgba(226,232,240,0.78)' },
  mapFrame: { height: 218, overflow: 'hidden', borderRadius: 17, backgroundColor: '#071325', borderWidth: 1, borderColor: 'rgba(56,189,248,0.28)' }, mapCaption: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 10, paddingVertical: 7, fontSize: 10, lineHeight: 13, fontWeight: '800', color: 'rgba(226,232,240,0.9)', backgroundColor: 'rgba(2,6,23,0.78)' }, mapUnavailable: { borderRadius: 15, padding: 12, fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(203,213,225,0.75)', backgroundColor: 'rgba(15,33,62,0.7)' },
  detail: { borderRadius: theme.radius.lg, padding: 14, gap: 6, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, detailTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, eventDot: { width: 10, height: 10, borderRadius: 99 }, detailEvent: { flex: 1, fontSize: 17, fontWeight: '900', color: '#fff' }, detailTime: { fontSize: 12, fontWeight: '800', color: 'rgba(147,197,253,0.9)' }, detailLocation: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: 'rgba(226,232,240,0.88)' }, detailFacts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, detailFact: { fontSize: 11, fontWeight: '800', color: 'rgba(203,213,225,0.76)' }, remarks: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(226,232,240,0.84)' }, source: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(148,163,184,0.88)' },
});
