import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsDesk, NwsDeskProduct } from '../../app/lib/nws/useNwsDesk';

type TimelineEvent = {
  id: string;
  sortOrder: number;
  timeframe: string;
  detail: string;
  sourceLabel: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
};

const TIMING_RULES: Array<{ expression: RegExp; sortOrder: (now: Date, match: string) => number }> = [
  { expression: /\bthis morning\b/i, sortOrder: () => 10 },
  { expression: /\btoday\b/i, sortOrder: () => 20 },
  { expression: /\bthis afternoon\b/i, sortOrder: () => 30 },
  { expression: /\bthis evening\b/i, sortOrder: () => 40 },
  { expression: /\btonight\b/i, sortOrder: () => 50 },
  { expression: /\bovernight\b/i, sortOrder: () => 60 },
  { expression: /\bafter midnight\b/i, sortOrder: () => 70 },
  { expression: /\btomorrow morning\b/i, sortOrder: () => 90 },
  { expression: /\btomorrow afternoon\b/i, sortOrder: () => 100 },
  { expression: /\btomorrow night\b/i, sortOrder: () => 110 },
  { expression: /\btomorrow\b/i, sortOrder: () => 80 },
  {
    expression: /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i,
    sortOrder: (now, match) => {
      const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const target = weekdays.indexOf(match.toLowerCase());
      if (target < 0) return 999;
      const offset = (target - now.getDay() + 7) % 7 || 7;
      return 120 + offset * 20;
    },
  },
];

function cleanSentence(value: string) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
}

function sourceSentences(product: NwsDeskProduct | null, sourceLabel: string) {
  const text = product?.text;
  if (!text) return [];

  return text
    .replace(/\r/g, '')
    .split(/(?<=[.!?])\s+|\n(?=\s*(?:\.\.\.|[A-Z][A-Z /-]{3,}:))/)
    .map(cleanSentence)
    .filter((sentence) => sentence.length >= 35)
    .filter((sentence) => !/^(?:FXUS|FLUS|AWUS|NOUS|National Weather Service|Area Forecast Discussion|Hazardous Weather Outlook)\b/i.test(sentence))
    .map((detail) => ({ detail, sourceLabel }));
}

function iconForNarrative(value: string): TimelineEvent['icon'] {
  if (/thunder|lightning|severe|tornado|hail/i.test(value)) return 'thunderstorm-outline';
  if (/snow|sleet|freezing rain|ice|blizzard/i.test(value)) return 'snow-outline';
  if (/rain|shower|flood|precipitation/i.test(value)) return 'rainy-outline';
  if (/wind|gust|breezy/i.test(value)) return 'speedometer-outline';
  if (/heat|warm|cool|cold|temperature|freeze/i.test(value)) return 'thermometer-outline';
  if (/fog|visibility|cloud|overcast/i.test(value)) return 'cloudy-outline';
  return 'time-outline';
}

export function buildMeteorologistTimeline(products: NwsDesk['products'], now = new Date()): TimelineEvent[] {
  const seen = new Set<string>();

  return [
    ...sourceSentences(products.hwo, 'HWO'),
    ...sourceSentences(products.afd, 'AFD'),
  ]
    .flatMap(({ detail, sourceLabel }) => {
      const rule = TIMING_RULES.find(({ expression }) => expression.test(detail));
      if (!rule) return [];
      const match = detail.match(rule.expression)?.[0] ?? 'Forecast timing';
      const key = detail.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seen.has(key)) return [];
      seen.add(key);
      return [{
        id: `${sourceLabel}-${key.slice(0, 80)}`,
        sortOrder: rule.sortOrder(now, match),
        timeframe: match,
        detail,
        sourceLabel,
        icon: iconForNarrative(detail),
      }];
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .slice(0, 5);
}

function formatIssuedAt(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function SourceProduct({ product, label }: { product: NwsDeskProduct | null; label: string }) {
  const [expanded, setExpanded] = useState(false);
  const text = product?.text?.trim();
  if (!text) return null;
  const issuedAt = formatIssuedAt(product?.issuedAt);

  return (
    <View style={styles.sourceProduct}>
      <Pressable
        style={styles.sourceHeader}
        onPress={() => setExpanded((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} complete ${label} source text`}
      >
        <View style={styles.sourceHeaderCopy}>
          <Text style={styles.sourceTitle}>{label}</Text>
          <Text style={styles.sourceMeta}>{issuedAt ? `Issued ${issuedAt}` : 'Issued time unavailable'}</Text>
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="rgba(186,230,253,0.84)" />
      </Pressable>
      {expanded ? <Text style={styles.sourceText}>{text}</Text> : null}
    </View>
  );
}

export function MeteorologistBriefing({
  desk,
  loading,
  error,
  onOpenLearnTopic,
}: {
  desk: NwsDesk | null;
  loading: boolean;
  error: string | null;
  onOpenLearnTopic: (topicId?: string) => void;
}) {
  const timeline = useMemo(() => buildMeteorologistTimeline(desk?.products ?? { afd: null, hwo: null }), [desk?.products]);
  const office = desk?.office?.id ? `WFO ${desk.office.id}` : 'NWS office';
  const issuedAt = formatIssuedAt(desk?.updatedAt);
  const qualifiers = timeline.filter((event) => /\b(?:uncertain|uncertainty|possible|may|might|could|confidence)\b/i.test(event.detail));

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>METEOROLOGIST BRIEFING</Text>
          <Text style={styles.title}>Why the weather is changing</Text>
        </View>
        <Pressable style={styles.learnButton} onPress={() => onOpenLearnTopic('area-forecast-discussion')} accessibilityRole="button">
          <Text style={styles.learnButtonText}>wxLearn</Text>
        </Pressable>
      </View>

      {loading && !desk ? (
        <View style={styles.stateRow}>
          <ActivityIndicator size="small" color="#7dd3fc" />
          <Text style={styles.muted}>Reading the latest local NWS discussion...</Text>
        </View>
      ) : null}

      {error && !desk ? <Text style={styles.muted}>The local NWS briefing is temporarily unavailable.</Text> : null}

      {desk ? (
        <>
          <View style={styles.metaRow}>
            <Text style={styles.meta}>{office}</Text>
            {issuedAt ? <Text style={styles.meta}>Issued {issuedAt}</Text> : null}
          </View>

          <View style={styles.leadPanel}>
            <Text style={styles.leadLabel}>FORECASTER HEADLINE</Text>
            <Text style={styles.headline}>{desk.headline}</Text>
            <Text style={styles.summary}>{desk.summary}</Text>
          </View>

          {desk.hazards?.length ? (
            <View style={styles.chipRow}>
              {desk.hazards.slice(0, 5).map((hazard) => (
                <View key={hazard} style={styles.chip}>
                  <Text style={styles.chipText}>{hazard}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.timelineSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Upcoming weather narrative</Text>
              <Text style={styles.sectionMeta}>{timeline.length ? `${timeline.length} source-backed events` : 'Source timing unavailable'}</Text>
            </View>

            {timeline.length ? timeline.map((event, index) => (
              <View key={event.id} style={styles.timelineRow}>
                <View style={styles.timelineRail}>
                  <View style={styles.timelineDot}><Ionicons name={event.icon} size={15} color="#7dd3fc" /></View>
                  {index < timeline.length - 1 ? <View style={styles.timelineLine} /> : null}
                </View>
                <View style={styles.timelineContent}>
                  <View style={styles.timelineTop}>
                    <Text style={styles.timeframe}>{event.timeframe}</Text>
                    <Text style={styles.eventSource}>{event.sourceLabel}</Text>
                  </View>
                  <Text style={styles.eventDetail}>{event.detail}</Text>
                </View>
              </View>
            )) : (
              <View style={styles.noTimeline}>
                <Ionicons name="document-text-outline" size={19} color="rgba(186,230,253,0.8)" />
                <Text style={styles.noTimelineCopy}>The latest discussion does not identify discrete timed events. The forecaster narrative below remains available in full.</Text>
              </View>
            )}
          </View>

          {qualifiers.length ? (
            <Pressable style={styles.qualifier} onPress={() => onOpenLearnTopic('forecast-confidence')} accessibilityRole="button">
              <Ionicons name="information-circle-outline" size={18} color="#fbbf24" />
              <Text style={styles.qualifierCopy}>Forecaster qualification is retained in the timeline where the NWS text uses uncertainty language.</Text>
            </Pressable>
          ) : null}

          <View style={styles.sourcesSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Original NWS products</Text>
              <Text style={styles.sectionMeta}>Expandable full text</Text>
            </View>
            <SourceProduct product={desk.products.hwo} label="Hazardous Weather Outlook" />
            <SourceProduct product={desk.products.afd} label="Area Forecast Discussion" />
          </View>

          <Text style={styles.source}>Source: {desk.source}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, marginBottom: 12, borderRadius: 22, padding: 16, gap: 14, backgroundColor: 'rgba(8,19,38,0.9)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.16)' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerCopy: { flex: 1, minWidth: 0 },
  kicker: { fontSize: 11, letterSpacing: 1.8, fontWeight: '900', color: 'rgba(125,211,252,0.96)' },
  title: { marginTop: 3, fontSize: 22, lineHeight: 27, fontWeight: '900', color: '#f8fafc' },
  learnButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(125,211,252,0.12)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.25)' },
  learnButtonText: { fontSize: 12, fontWeight: '900', color: '#dff5ff' },
  stateRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
  muted: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.62)' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meta: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.68)' },
  leadPanel: { padding: 15, borderRadius: 18, gap: 8, backgroundColor: 'rgba(14,116,144,0.14)', borderWidth: 1, borderColor: 'rgba(103,232,249,0.22)' },
  leadLabel: { fontSize: 10, letterSpacing: 1.2, fontWeight: '900', color: 'rgba(165,243,252,0.8)' },
  headline: { fontSize: 20, lineHeight: 25, fontWeight: '900', color: '#f8fafc' },
  summary: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: 'rgba(241,245,249,0.82)' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: 'rgba(251,191,36,0.12)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.28)' },
  chipText: { fontSize: 11, fontWeight: '900', color: '#fde68a' },
  timelineSection: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { flex: 1, fontSize: 14, fontWeight: '900', color: 'rgba(248,250,252,0.94)' },
  sectionMeta: { fontSize: 10, lineHeight: 14, fontWeight: '800', color: 'rgba(186,230,253,0.62)', textAlign: 'right' },
  timelineRow: { flexDirection: 'row', gap: 10, minHeight: 60 },
  timelineRail: { width: 28, alignItems: 'center' },
  timelineDot: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: 'rgba(56,189,248,0.10)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.26)' },
  timelineLine: { flex: 1, width: 1, marginVertical: 4, backgroundColor: 'rgba(125,211,252,0.2)' },
  timelineContent: { flex: 1, minWidth: 0, paddingBottom: 10 },
  timelineTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  timeframe: { fontSize: 13, fontWeight: '900', color: '#a5f3fc', textTransform: 'capitalize' },
  eventSource: { fontSize: 10, letterSpacing: 1, fontWeight: '900', color: 'rgba(203,213,225,0.58)' },
  eventDetail: { marginTop: 4, fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(241,245,249,0.82)' },
  noTimeline: { flexDirection: 'row', gap: 10, padding: 13, borderRadius: 16, backgroundColor: 'rgba(148,163,184,0.09)', borderWidth: 1, borderColor: 'rgba(203,213,225,0.15)' },
  noTimelineCopy: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.7)' },
  qualifier: { flexDirection: 'row', gap: 9, padding: 12, borderRadius: 16, backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.3)' },
  qualifierCopy: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '800', color: '#fef3c7' },
  sourcesSection: { gap: 8 },
  sourceProduct: { borderRadius: 15, overflow: 'hidden', backgroundColor: 'rgba(2,6,23,0.45)', borderWidth: 1, borderColor: 'rgba(148,163,184,0.18)' },
  sourceHeader: { minHeight: 52, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sourceHeaderCopy: { flex: 1, minWidth: 0 },
  sourceTitle: { fontSize: 12, fontWeight: '900', color: 'rgba(248,250,252,0.9)' },
  sourceMeta: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: '700', color: 'rgba(203,213,225,0.58)' },
  sourceText: { paddingHorizontal: 12, paddingBottom: 14, fontFamily: 'monospace', fontSize: 10, lineHeight: 15, color: 'rgba(226,232,240,0.78)' },
  source: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.56)' },
});
