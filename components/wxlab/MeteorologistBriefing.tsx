import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { NwsDesk, NwsDeskProduct } from '../../app/lib/nws/useNwsDesk';
import type { AtmosphericAnalysis } from '../../app/lib/nws/useAtmosphericAnalysis';
import { buildForecastersDeskNarrative } from '../../app/lib/nws/forecastersDeskNarrative';
import { buildForecastDiscussionRevision, forecastUncertainty } from '../../app/lib/nws/forecastersDeskIntelligence';
import { Card } from '../layout/Card';
import { theme } from '../../styles/theme';

function formatIssuedAt(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

type SourceSection = { id: string; label: string; text: string };

function sourceSections(text: string): SourceSection[] {
  const sections: SourceSection[] = [];
  let current: SourceSection | null = null;
  for (const line of text.split('\n')) {
    const heading = line.match(/^\s*\.{0,2}\s*(SYNOPSIS|UPDATE|KEY MESSAGES|SHORT TERM|LONG TERM|AVIATION|FIRE WEATHER|MARINE|HYDROLOGY)\b/i)?.[1];
    if (heading) {
      current = { id: heading.toLowerCase().replace(/\s+/g, '-'), label: heading.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()), text: line };
      sections.push(current);
    } else if (current) {
      current.text += `\n${line}`;
    }
  }
  return sections.filter((section) => section.text.trim().length > section.label.length + 8);
}

function SourceProduct({ product, label, defaultExpanded = false }: { product: NwsDeskProduct | null; label: string; defaultExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const text = product?.text?.trim();
  if (!text) return null;
  const issuedAt = formatIssuedAt(product?.issuedAt);
  const sections = sourceSections(text);
  const activeSection = sections.find((section) => section.id === activeSectionId) ?? null;
  return <View style={styles.sourceProduct}>
    <Pressable style={styles.sourceHeader} onPress={() => setExpanded((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} complete ${label} source text`}>
      <View style={styles.sourceHeaderCopy}><Text style={styles.sourceTitle}>{label}</Text><Text style={styles.sourceMeta}>{issuedAt ? `Issued ${issuedAt}` : 'Issued time unavailable'} · Complete source text</Text></View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="rgba(186,230,253,0.84)" />
    </Pressable>
    {expanded ? <>
      {sections.length ? <View style={styles.sourceNav}>
        <Pressable onPress={() => setActiveSectionId(null)} style={[styles.sourceNavChip, !activeSection ? styles.sourceNavChipActive : null]} accessibilityRole="button"><Text style={[styles.sourceNavText, !activeSection ? styles.sourceNavTextActive : null]}>All</Text></Pressable>
        {sections.map((section) => <Pressable key={section.id} onPress={() => setActiveSectionId(section.id)} style={[styles.sourceNavChip, activeSection?.id === section.id ? styles.sourceNavChipActive : null]} accessibilityRole="button"><Text style={[styles.sourceNavText, activeSection?.id === section.id ? styles.sourceNavTextActive : null]}>{section.label}</Text></Pressable>)}
      </View> : null}
      <Text style={styles.sourceText}>{activeSection?.text ?? text}</Text>
    </> : null}
  </View>;
}

function usefulTimelineTime(value: string, headline: string) {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === 'today' || normalized === 'timing in the nws discussion') return null;
  if (headline.toLowerCase().includes(normalized)) return null;
  return value;
}

export function MeteorologistBriefing({ desk, previousDesk, analysis, loading, error, onOpenLearnTopic }: { desk: NwsDesk | null; previousDesk: Pick<NwsDesk, 'products'> | null; analysis: AtmosphericAnalysis | null; loading: boolean; error: string | null; onOpenLearnTopic: (topicId?: string) => void }) {
  const narrative = useMemo(() => buildForecastersDeskNarrative(desk?.products ?? { afd: null, hwo: null }, { nowMs: Date.now() }), [desk?.products]);
  const previousNarrative = useMemo(() => previousDesk ? buildForecastersDeskNarrative(previousDesk.products, { nowMs: Date.now() }) : null, [previousDesk]);
  const revisions = useMemo(() => previousNarrative ? buildForecastDiscussionRevision(narrative, previousNarrative) : [], [narrative, previousNarrative]);
  const uncertainty = useMemo(() => forecastUncertainty(narrative), [narrative]);
  const [expandedSignalId, setExpandedSignalId] = useState<string | null>(null);
  const [scienceExpanded, setScienceExpanded] = useState(true);
  const office = desk?.office?.id ? `WFO ${desk.office.id}` : 'NWS office';
  const issuedAt = formatIssuedAt(desk?.updatedAt);
  return <Card style={styles.card}>
    <View style={styles.headerRow}><View style={styles.headerCopy}><Text style={styles.kicker}>WX LAB</Text><Text style={styles.title}>Forecaster&apos;s Desk</Text></View><Pressable style={styles.learnButton} onPress={() => onOpenLearnTopic('area-forecast-discussion')} accessibilityRole="button"><Text style={styles.learnButtonText}>wxLearn</Text></Pressable></View>
    {loading && !desk ? <View style={styles.stateRow}><ActivityIndicator size="small" color={theme.colors.accent} /><Text style={styles.muted}>Reading the latest local NWS discussion...</Text></View> : null}
    {error && !desk ? <Text style={styles.muted}>The local NWS briefing is temporarily unavailable.</Text> : null}
    {desk ? <>
      <View style={styles.metaRow}><Text style={styles.meta}>{office}</Text>{issuedAt ? <Text style={styles.meta}>Issued {issuedAt}</Text> : null}</View>
      {narrative.bigPicture ? <View style={styles.leadPanel}><Text style={styles.sectionTitle}>The Big Picture</Text><Text style={styles.summary}>{narrative.bigPicture}</Text></View> : null}
      {revisions.length ? <View style={styles.changesPanel}><Text style={styles.sectionTitle}>What&apos;s Changed?</Text>{revisions.map((change) => <View key={change.id} style={styles.changeRow}><Ionicons name={change.kind === 'timing' ? 'time-outline' : change.kind === 'uncertainty' ? 'help-circle-outline' : 'swap-horizontal-outline'} size={16} color={theme.colors.accent} /><View style={styles.changeCopy}><Text style={styles.changeHeadline}>{change.headline}</Text><Text style={styles.changeDetail}>{change.detail}</Text></View></View>)}</View> : null}
      <View style={styles.developmentsSection}><Text style={styles.sectionTitle}>What to Expect</Text>{narrative.developments.length ? narrative.developments.map((development, index) => {
        const timing = usefulTimelineTime(development.timing, development.headline);
        return <View key={development.id} style={styles.developmentRow}><View style={styles.developmentRail}><View style={styles.developmentDot}><Ionicons name={development.icon} size={15} color={theme.colors.accent} /></View>{index < narrative.developments.length - 1 ? <View style={styles.developmentLine} /> : null}</View><Pressable style={styles.developmentContent} onPress={() => onOpenLearnTopic(development.learnTopicId)} accessibilityRole="button"><View style={styles.developmentTop}><Text style={styles.phase}>{development.headline}</Text>{timing ? <Text style={styles.eventTime}>{timing}</Text> : null}</View><Text style={styles.developmentDetail}>{development.localImpact}</Text></Pressable></View>;
      }) : <Text style={styles.noPatternsCopy}>The complete discussion below has the forecaster&apos;s full timing and reasoning.</Text>}</View>
      {uncertainty ? <View style={styles.uncertaintyPanel}><Ionicons name="information-circle-outline" size={17} color={theme.colors.accent} /><View style={styles.uncertaintyCopy}><Text style={styles.uncertaintyHeadline}>{uncertainty.headline}</Text><Text style={styles.uncertaintyDetail}>{uncertainty.detail}</Text></View></View> : null}
      <View style={styles.synopticPanel}>
        <Pressable style={styles.sectionHeader} onPress={() => setScienceExpanded((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: scienceExpanded }} accessibilityLabel={`${scienceExpanded ? 'Collapse' : 'Expand'} atmospheric explanation`}>
          <View><Text style={styles.sectionTitle}>Why It&apos;s Happening</Text><Text style={styles.sectionMetaLeft}>Atmospheric context from the local forecaster</Text></View><Ionicons name={scienceExpanded ? 'chevron-up' : 'chevron-down'} size={19} color={theme.colors.accent} />
        </Pressable>
        {scienceExpanded && (narrative.mechanisms.length ? <View style={styles.signalList}>{narrative.mechanisms.map((signal) => {
          const expanded = expandedSignalId === signal.id;
          const evidence = (analysis?.products ?? []).filter((product) => product.availability === 'available' && product.afdKeywords.some((keyword) => new RegExp(`\\b${keyword.replace(/[.*+?^$()|[\\]{}]/g, '\\$&')}\\b`, 'i').test(signal.evidence)));
          return <View key={signal.id} style={styles.signalGroup}>
            <Pressable style={styles.signal} onPress={() => setExpandedSignalId((current) => current === signal.id ? null : signal.id)} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${signal.label} discussion evidence`}>
              <Ionicons name="git-merge-outline" size={17} color={theme.colors.accent} /><View style={styles.signalCopy}><Text style={styles.signalLabel}>{signal.label}</Text><Text style={styles.signalEvidence} numberOfLines={expanded ? undefined : 2}>{signal.evidence}</Text></View><Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(186,230,253,0.7)" />
            </Pressable>
            {expanded ? <View style={styles.signalActions}><Pressable style={styles.signalLearn} onPress={() => onOpenLearnTopic(signal.learnTopicId)} accessibilityRole="button"><Text style={styles.signalLearnText}>Explore {signal.label.toLowerCase()} in wxLearn</Text></Pressable>{evidence.map((product) => <Pressable key={product.id} style={styles.signalLearn} onPress={() => { void Linking.openURL(product.sourceUrl); }} accessibilityRole="link"><Text style={styles.signalLearnText}>Official evidence: {product.shortName} · {formatIssuedAt(product.validAt) ?? 'time unavailable'}</Text></Pressable>)}</View> : null}
          </View>;
        })}</View> : <Text style={styles.noPatternsCopy}>The latest local discussion does not identify a broader atmospheric driver.</Text>)}
      </View>
      {desk.hazards?.length ? <View style={styles.chipRow}>{desk.hazards.slice(0, 5).map((hazard) => <View key={hazard} style={styles.chip}><Text style={styles.chipText}>{hazard}</Text></View>)}</View> : null}
      <View style={styles.sourcesSection}><Text style={styles.sectionTitle}>Original NWS discussion</Text><SourceProduct product={desk.products.afd} label="Area Forecast Discussion" /><SourceProduct product={desk.products.hwo} label="Hazardous Weather Outlook" /></View>
      <Text style={styles.source}>Source: {desk.source}</Text>
    </> : null}
  </Card>;
}

const styles = StyleSheet.create({
  // Match the Sun & Moon module: the shared Card supplies the adaptive glass tint,
  // while this content panel intentionally has no separate outline or drop shadow.
  card: { marginVertical: theme.spacing.md, padding: theme.spacing.lg, gap: theme.spacing.md, borderRadius: theme.radius.xl, borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }, headerCopy: { flex: 1, minWidth: 0 }, kicker: { fontSize: 11, letterSpacing: 1.6, fontWeight: '900', color: 'rgba(125,211,252,0.96)' }, title: { marginTop: 3, fontSize: 23, lineHeight: 28, fontWeight: '900', color: theme.colors.textPrimary }, learnButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, learnButtonText: { fontSize: 12, fontWeight: '900', color: '#dff5ff' }, stateRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }, muted: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.62)' }, metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }, meta: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.68)' },
  leadPanel: { padding: theme.spacing.md, gap: theme.spacing.sm, borderLeftWidth: 2, borderLeftColor: theme.colors.accent, backgroundColor: theme.semantic.glass.subtle, borderRadius: theme.radius.md }, headline: { fontSize: 20, lineHeight: 25, fontWeight: '900', color: theme.colors.textPrimary }, summary: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: 'rgba(241,245,249,0.86)' },
  changesPanel: { padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.semantic.glass.subtle, borderRadius: theme.radius.lg }, changeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm }, changeCopy: { flex: 1, minWidth: 0 }, changeHeadline: { fontSize: 12, lineHeight: 16, fontWeight: '900', color: '#bae6fd' }, changeDetail: { marginTop: 1, fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(226,232,240,0.78)' },
  uncertaintyPanel: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm, padding: theme.spacing.md, backgroundColor: theme.semantic.glass.subtle, borderRadius: theme.radius.lg }, uncertaintyCopy: { flex: 1, minWidth: 0 }, uncertaintyHeadline: { fontSize: 12, lineHeight: 16, fontWeight: '900', color: '#bae6fd' }, uncertaintyDetail: { marginTop: 2, fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(226,232,240,0.78)' },
  synopticPanel: { padding: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.semantic.glass.subtle, borderRadius: theme.radius.lg }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.md }, sectionTitle: { fontSize: 14, fontWeight: '900', color: 'rgba(248,250,252,0.96)' }, sectionMetaLeft: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: '800', color: 'rgba(186,230,253,0.62)' }, signalList: { gap: theme.spacing.xs }, signalGroup: { gap: 2 }, signal: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingVertical: theme.spacing.sm }, signalCopy: { flex: 1, minWidth: 0, gap: 2 }, signalLabel: { fontSize: 12, lineHeight: 16, fontWeight: '900', color: '#bae6fd' }, signalEvidence: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(226,232,240,0.74)' }, signalActions: { gap: 2 }, signalLearn: { alignSelf: 'flex-start', marginLeft: 25, paddingVertical: 2 }, signalLearnText: { fontSize: 11, lineHeight: 16, fontWeight: '900', color: theme.colors.accent }, noPatternsCopy: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: 'rgba(226,232,240,0.72)' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }, chip: { paddingVertical: 6, paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: 'rgba(251,191,36,0.12)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.28)' }, chipText: { fontSize: 11, fontWeight: '900', color: '#fde68a' }, developmentsSection: { gap: theme.spacing.sm }, developmentRow: { flexDirection: 'row', gap: theme.spacing.sm, minHeight: 74 }, developmentRail: { width: 28, alignItems: 'center' }, developmentDot: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.pill, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, developmentLine: { flex: 1, width: 1, marginVertical: theme.spacing.xs, backgroundColor: theme.semantic.glass.border }, developmentContent: { flex: 1, minWidth: 0, paddingBottom: theme.spacing.sm }, developmentTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: theme.spacing.sm }, phase: { flex: 1, fontSize: 13, fontWeight: '900', color: '#a5f3fc' }, eventTime: { fontSize: 10, letterSpacing: 0.7, fontWeight: '900', color: 'rgba(203,213,225,0.66)' }, developmentDetail: { marginTop: theme.spacing.xs, fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(241,245,249,0.84)' },
  sourcesSection: { gap: theme.spacing.sm }, sourceProduct: { borderRadius: theme.radius.md, overflow: 'hidden', backgroundColor: theme.semantic.glass.subtle, borderWidth: 0 }, sourceHeader: { minHeight: 56, paddingHorizontal: theme.spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm }, sourceHeaderCopy: { flex: 1, minWidth: 0 }, sourceTitle: { fontSize: 12, fontWeight: '900', color: 'rgba(248,250,252,0.94)' }, sourceMeta: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: '700', color: 'rgba(203,213,225,0.60)' }, sourceNav: { flexDirection: 'row', gap: 6, paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm, flexWrap: 'wrap' }, sourceNavChip: { minHeight: 28, justifyContent: 'center', paddingHorizontal: theme.spacing.sm, borderRadius: theme.radius.pill, backgroundColor: 'rgba(255,255,255,0.04)' }, sourceNavChipActive: { backgroundColor: 'rgba(56,189,248,0.16)' }, sourceNavText: { fontSize: 10, fontWeight: '800', color: 'rgba(226,232,240,0.68)' }, sourceNavTextActive: { color: '#bae6fd' }, sourceText: { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md, fontFamily: 'monospace', fontSize: 10, lineHeight: 15, color: 'rgba(226,232,240,0.82)' }, source: { fontSize: 11, lineHeight: 15, fontWeight: '800', color: 'rgba(203,213,225,0.56)' },
});
