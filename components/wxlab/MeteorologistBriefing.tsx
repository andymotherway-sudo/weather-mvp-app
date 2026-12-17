import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsDesk, NwsDeskProduct } from '../../app/lib/nws/useNwsDesk';

type PatternSignal = {
  id: string;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  learnTopicId: string;
  evidence: string;
};

type WeatherDevelopment = {
  id: string;
  phase: string;
  sourceLabel: string;
  detail: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  learnTopicId: string;
};

const SECTION_HEADINGS = /^(?:\.)?\s*(SYNOPSIS|UPDATE|SHORT TERM|LONG TERM|AVIATION|FIRE WEATHER|MARINE|HYDROLOGY|KEY MESSAGES)\s*\.{0,3}\s*$/i;

function cleanText(value: string) {
  return value.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
}

function sentences(text: string | null | undefined) {
  if (!text) return [];
  return text.replace(/\r/g, '').replace(/&&/g, ' ').split(/(?<=[.!?])\s+|\n+/).map(cleanText)
    .filter((value) => value.length >= 38)
    .filter((value) => !/^(?:FXUS|FLUS|AWUS|NOUS|National Weather Service|Area Forecast Discussion|Hazardous Weather Outlook)\b/i.test(value));
}

function discussionSections(product: NwsDeskProduct | null) {
  const lines = product?.text?.replace(/\r/g, '').split('\n') ?? [];
  const sections: Array<{ heading: string; text: string }> = [];
  let heading = 'Discussion';
  let buffer: string[] = [];
  const flush = () => {
    const text = buffer.join(' ').trim();
    if (text) sections.push({ heading, text });
    buffer = [];
  };
  for (const line of lines) {
    const normalized = line.trim().replace(/^\./, '').replace(/\.\.\.$/, '');
    if (SECTION_HEADINGS.test(line.trim()) && normalized) {
      flush();
      heading = normalized.replace(/\s+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
    } else if (line.trim() && !/^\$\$$/.test(line.trim())) {
      buffer.push(line.trim());
    }
  }
  flush();
  return sections;
}

function firstEvidence(texts: string[], rule: RegExp) {
  return texts.find((text) => rule.test(text)) ?? null;
}

export function buildPatternSignals(products: NwsDesk['products']): PatternSignal[] {
  const source = [...sentences(products.afd?.text), ...sentences(products.hwo?.text)];
  const patterns: Array<Omit<PatternSignal, 'evidence'> & { rule: RegExp }> = [
    { id: 'front', label: 'Boundary / frontal signal', icon: 'git-merge-outline', learnTopicId: 'front-types', rule: /\b(front|frontal|boundary|dryline|outflow)\b/i },
    { id: 'pressure', label: 'Pressure-pattern signal', icon: 'speedometer-outline', learnTopicId: 'pressure', rule: /\b(high pressure|low pressure|pressure gradient|surface high|surface low)\b/i },
    { id: 'upper-air', label: 'Upper-air pattern signal', icon: 'trending-up-outline', learnTopicId: 'area-forecast-discussion', rule: /\b(ridge|trough|shortwave|upper[- ]level|jet stream|vorticity)\b/i },
    { id: 'temperature', label: 'Thermal trend', icon: 'thermometer-outline', learnTopicId: 'forecast-confidence', rule: /\b(warm|cool|cold|heat|freeze|temperature|thermal)\b/i },
    { id: 'wind', label: 'Wind regime', icon: 'navigate-outline', learnTopicId: 'wind', rule: /\b(wind|gust|breezy|downslope|upslope)\b/i },
    { id: 'precipitation', label: 'Moisture / precipitation', icon: 'rainy-outline', learnTopicId: 'forecast-confidence', rule: /\b(rain|shower|precipitation|storm|convection|snow|fog|moisture)\b/i },
  ];
  return patterns.flatMap(({ rule, ...pattern }) => {
    const evidence = firstEvidence(source, rule);
    return evidence ? [{ ...pattern, evidence }] : [];
  }).slice(0, 4);
}

function iconForDevelopment(value: string): WeatherDevelopment['icon'] {
  if (/thunder|lightning|severe|tornado|hail/i.test(value)) return 'thunderstorm-outline';
  if (/snow|sleet|freezing rain|ice|blizzard/i.test(value)) return 'snow-outline';
  if (/rain|shower|flood|precipitation/i.test(value)) return 'rainy-outline';
  if (/wind|gust|breezy/i.test(value)) return 'navigate-outline';
  if (/heat|warm|cool|cold|temperature|freeze/i.test(value)) return 'thermometer-outline';
  return 'partly-sunny-outline';
}

function developmentTopic(value: string) {
  if (/front|boundary|ridge|trough|shortwave/i.test(value)) return 'front-types';
  if (/wind|gust|breezy/i.test(value)) return 'wind';
  return 'forecast-confidence';
}

// Each phase is source-bound to an NWS discussion section; this is not a generated forecast timeline.
export function buildWeatherDevelopments(products: NwsDesk['products']): WeatherDevelopment[] {
  const candidates = [
    ...discussionSections(products.afd).map((section) => ({ ...section, sourceLabel: 'AFD' })),
    ...discussionSections(products.hwo).map((section) => ({ ...section, sourceLabel: 'HWO' })),
  ];
  const used = new Set<string>();
  return candidates.flatMap(({ heading, text, sourceLabel }) => {
    const detail = sentences(text)[0];
    const key = `${heading}-${detail ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!detail || used.has(key)) return [];
    used.add(key);
    return [{ id: key.slice(0, 100), phase: heading, sourceLabel, detail, icon: iconForDevelopment(detail), learnTopicId: developmentTopic(detail) }];
  }).slice(0, 5);
}

function formatIssuedAt(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function SourceProduct({ product, label, defaultExpanded = false }: { product: NwsDeskProduct | null; label: string; defaultExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const text = product?.text?.trim();
  if (!text) return null;
  const issuedAt = formatIssuedAt(product?.issuedAt);
  return <View style={styles.sourceProduct}>
    <Pressable style={styles.sourceHeader} onPress={() => setExpanded((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} complete ${label} source text`}>
      <View style={styles.sourceHeaderCopy}><Text style={styles.sourceTitle}>{label}</Text><Text style={styles.sourceMeta}>{issuedAt ? `Issued ${issuedAt}` : 'Issued time unavailable'} · Complete source text</Text></View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="rgba(186,230,253,0.84)" />
    </Pressable>
    {expanded ? <Text style={styles.sourceText}>{text}</Text> : null}
  </View>;
}

export function MeteorologistBriefing({ desk, loading, error, onOpenLearnTopic }: { desk: NwsDesk | null; loading: boolean; error: string | null; onOpenLearnTopic: (topicId?: string) => void }) {
  const patterns = useMemo(() => buildPatternSignals(desk?.products ?? { afd: null, hwo: null }), [desk?.products]);
  const developments = useMemo(() => buildWeatherDevelopments(desk?.products ?? { afd: null, hwo: null }), [desk?.products]);
  const office = desk?.office?.id ? `WFO ${desk.office.id}` : 'NWS office';
  const issuedAt = formatIssuedAt(desk?.updatedAt);
  return <View style={styles.card}>
    <View style={styles.headerRow}><View style={styles.headerCopy}><Text style={styles.kicker}>WX LAB · FORECASTER&apos;S DESK</Text><Text style={styles.title}>Local forecaster briefing</Text></View><Pressable style={styles.learnButton} onPress={() => onOpenLearnTopic('area-forecast-discussion')} accessibilityRole="button"><Text style={styles.learnButtonText}>wxLearn</Text></Pressable></View>
    {loading && !desk ? <View style={styles.stateRow}><ActivityIndicator size="small" color="#7dd3fc" /><Text style={styles.muted}>Reading the latest local NWS discussion...</Text></View> : null}
    {error && !desk ? <Text style={styles.muted}>The local NWS briefing is temporarily unavailable.</Text> : null}
    {desk ? <>
      <View style={styles.metaRow}><Text style={styles.meta}>{office}</Text>{issuedAt ? <Text style={styles.meta}>Issued {issuedAt}</Text> : null}</View>
      <View style={styles.leadPanel}><Text style={styles.leadLabel}>FORECASTER HEADLINE</Text><Text style={styles.headline}>{desk.headline}</Text><Text style={styles.summary}>{desk.summary}</Text></View>
      <View style={styles.synopticPanel}>
        <View style={styles.sectionHeader}><View><Text style={styles.sectionTitle}>Synoptic overview</Text><Text style={styles.sectionMetaLeft}>Discussion-derived conceptual analysis</Text></View><Ionicons name="map-outline" size={21} color="#67e8f9" /></View>
        {patterns.length ? <><View style={styles.synopticDiagram} accessibilityLabel="Conceptual pattern display based on the local NWS discussion"><View style={styles.isobar} /><View style={[styles.isobar, styles.isobarMiddle]} /><View style={[styles.isobar, styles.isobarBottom]} /><View style={styles.airflow}><Ionicons name="arrow-forward-outline" size={20} color="#67e8f9" /><Ionicons name="arrow-forward-outline" size={20} color="#67e8f9" /><Ionicons name="arrow-forward-outline" size={20} color="#67e8f9" /></View><Text style={styles.diagramLabel}>NWS discussion signals</Text></View><View style={styles.signalGrid}>{patterns.map((signal) => <Pressable key={signal.id} style={styles.signal} onPress={() => onOpenLearnTopic(signal.learnTopicId)} accessibilityRole="button"><Ionicons name={signal.icon} size={17} color="#67e8f9" /><Text style={styles.signalLabel}>{signal.label}</Text><Text style={styles.signalEvidence} numberOfLines={3}>{signal.evidence}</Text><Text style={styles.learnHint}>Learn more</Text></Pressable>)}</View></> : <View style={styles.noPatterns}><Ionicons name="analytics-outline" size={19} color="rgba(186,230,253,0.8)" /><Text style={styles.noPatternsCopy}>The current local discussion does not identify a supported synoptic signal. This panel does not infer fronts, pressure centers, or upper-air features.</Text></View>}
        <Text style={styles.synopticSource}>Conceptual only · Not a live surface analysis or upper-air chart · Source evidence: NOAA / NWS AFD and HWO</Text>
      </View>
      {desk.hazards?.length ? <View style={styles.chipRow}>{desk.hazards.slice(0, 5).map((hazard) => <View key={hazard} style={styles.chip}><Text style={styles.chipText}>{hazard}</Text></View>)}</View> : null}
      <View style={styles.developmentsSection}><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Weather developments</Text><Text style={styles.sectionMeta}>{developments.length ? `${developments.length} discussion phases` : 'No discrete phases'}</Text></View>{developments.length ? developments.map((development, index) => <View key={development.id} style={styles.developmentRow}><View style={styles.developmentRail}><View style={styles.developmentDot}><Ionicons name={development.icon} size={15} color="#7dd3fc" /></View>{index < developments.length - 1 ? <View style={styles.developmentLine} /> : null}</View><Pressable style={styles.developmentContent} onPress={() => onOpenLearnTopic(development.learnTopicId)} accessibilityRole="button"><View style={styles.developmentTop}><Text style={styles.phase}>{development.phase}</Text><Text style={styles.eventSource}>{development.sourceLabel}</Text></View><Text style={styles.developmentDetail}>{development.detail}</Text><Text style={styles.learnHint}>Context in wxLearn</Text></Pressable></View>) : <View style={styles.noPatterns}><Ionicons name="document-text-outline" size={19} color="rgba(186,230,253,0.8)" /><Text style={styles.noPatternsCopy}>Read the full Area Forecast Discussion below. The current product does not contain separable forecast phases.</Text></View>}</View>
      <View style={styles.sourcesSection}><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Forecaster discussion</Text><Text style={styles.sectionMeta}>Full text preserved</Text></View><Text style={styles.sourceIntro}>The Area Forecast Discussion stays open by default so short-term, long-term, aviation, marine, and other office sections remain available in their original context.</Text><SourceProduct product={desk.products.afd} label="Area Forecast Discussion" defaultExpanded /><SourceProduct product={desk.products.hwo} label="Hazardous Weather Outlook" /></View>
      <Text style={styles.source}>Source: {desk.source}</Text>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { marginTop: 12, marginBottom: 12, borderRadius: 22, padding: 16, gap: 14, backgroundColor: 'rgba(8,19,38,0.94)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.18)' }, headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, headerCopy: { flex: 1, minWidth: 0 }, kicker: { fontSize: 11, letterSpacing: 1.6, fontWeight: '900', color: 'rgba(125,211,252,0.96)' }, title: { marginTop: 3, fontSize: 23, lineHeight: 28, fontWeight: '900', color: '#f8fafc' }, learnButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(125,211,252,0.12)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.25)' }, learnButtonText: { fontSize: 12, fontWeight: '900', color: '#dff5ff' }, stateRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 }, muted: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.62)' }, metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, meta: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.68)' },
  leadPanel: { padding: 15, borderRadius: 18, gap: 8, backgroundColor: 'rgba(14,116,144,0.16)', borderWidth: 1, borderColor: 'rgba(103,232,249,0.26)' }, leadLabel: { fontSize: 10, letterSpacing: 1.2, fontWeight: '900', color: 'rgba(165,243,252,0.8)' }, headline: { fontSize: 20, lineHeight: 25, fontWeight: '900', color: '#f8fafc' }, summary: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: 'rgba(241,245,249,0.86)' },
  synopticPanel: { padding: 13, gap: 11, borderRadius: 18, backgroundColor: 'rgba(6,31,52,0.92)', borderWidth: 1, borderColor: 'rgba(34,211,238,0.22)' }, sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }, sectionTitle: { flex: 1, fontSize: 14, fontWeight: '900', color: 'rgba(248,250,252,0.96)' }, sectionMeta: { fontSize: 10, lineHeight: 14, fontWeight: '800', color: 'rgba(186,230,253,0.62)', textAlign: 'right' }, sectionMetaLeft: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: '800', color: 'rgba(186,230,253,0.62)' }, synopticDiagram: { height: 82, overflow: 'hidden', justifyContent: 'center', borderRadius: 14, backgroundColor: 'rgba(8,47,73,0.62)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.15)' }, isobar: { position: 'absolute', left: -20, right: -40, top: 15, height: 38, borderRadius: 60, borderWidth: 1, borderColor: 'rgba(103,232,249,0.28)', transform: [{ rotate: '-8deg' }] }, isobarMiddle: { top: 28, borderColor: 'rgba(125,211,252,0.20)', transform: [{ rotate: '4deg' }] }, isobarBottom: { top: 42, borderColor: 'rgba(34,211,238,0.18)', transform: [{ rotate: '-5deg' }] }, airflow: { flexDirection: 'row', alignSelf: 'center', gap: 22 }, diagramLabel: { position: 'absolute', right: 9, bottom: 7, fontSize: 9, fontWeight: '900', color: 'rgba(207,250,254,0.78)' }, signalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, signal: { width: '48%', minHeight: 122, padding: 10, gap: 5, borderRadius: 14, backgroundColor: 'rgba(15,23,42,0.62)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.16)' }, signalLabel: { fontSize: 11, lineHeight: 15, fontWeight: '900', color: '#bae6fd' }, signalEvidence: { flex: 1, fontSize: 10, lineHeight: 14, fontWeight: '700', color: 'rgba(226,232,240,0.74)' }, learnHint: { fontSize: 10, fontWeight: '900', color: '#67e8f9' }, synopticSource: { fontSize: 10, lineHeight: 14, fontWeight: '800', color: 'rgba(203,213,225,0.62)' }, noPatterns: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(148,163,184,0.08)', borderWidth: 1, borderColor: 'rgba(203,213,225,0.14)' }, noPatternsCopy: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.72)' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: 'rgba(251,191,36,0.12)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.28)' }, chipText: { fontSize: 11, fontWeight: '900', color: '#fde68a' }, developmentsSection: { gap: 10 }, developmentRow: { flexDirection: 'row', gap: 10, minHeight: 74 }, developmentRail: { width: 28, alignItems: 'center' }, developmentDot: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: 'rgba(56,189,248,0.10)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.26)' }, developmentLine: { flex: 1, width: 1, marginVertical: 4, backgroundColor: 'rgba(125,211,252,0.2)' }, developmentContent: { flex: 1, minWidth: 0, paddingBottom: 10 }, developmentTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }, phase: { fontSize: 13, fontWeight: '900', color: '#a5f3fc' }, eventSource: { fontSize: 10, letterSpacing: 1, fontWeight: '900', color: 'rgba(203,213,225,0.58)' }, developmentDetail: { marginTop: 4, fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(241,245,249,0.84)' },
  sourcesSection: { gap: 8 }, sourceIntro: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.7)' }, sourceProduct: { borderRadius: 15, overflow: 'hidden', backgroundColor: 'rgba(2,6,23,0.52)', borderWidth: 1, borderColor: 'rgba(148,163,184,0.20)' }, sourceHeader: { minHeight: 56, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, sourceHeaderCopy: { flex: 1, minWidth: 0 }, sourceTitle: { fontSize: 12, fontWeight: '900', color: 'rgba(248,250,252,0.94)' }, sourceMeta: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: '700', color: 'rgba(203,213,225,0.60)' }, sourceText: { paddingHorizontal: 12, paddingBottom: 14, fontFamily: 'monospace', fontSize: 10, lineHeight: 15, color: 'rgba(226,232,240,0.82)' }, source: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.56)' },
});
