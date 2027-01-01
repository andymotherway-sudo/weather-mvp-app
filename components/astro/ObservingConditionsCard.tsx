import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocationAstroForecast } from '../../app/lib/astro/locationAstro';
import { buildObservingConditions, formatTemperatureDelta, type PracticalWindow } from '../../app/lib/astro/observingConditions';
import { assessObservingProfile, EQUIPMENT_PROFILES, OBSERVING_INTERESTS, type EquipmentProfile, type ObservingInterest } from '../../app/lib/astro/observingProfiles';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';

export type ObservingDisplayUnits = 'imperial' | 'metric';
export function formatObservingWindow(window: PracticalWindow, timeZone?: string) {
  if (!window) return 'Unavailable';
  const format = (value: string) => {
    const wall = value.match(/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T\s]([0-9]{2}):([0-9]{2})/);
    if (wall && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
      const hour = Number(wall[1]);
      return `${hour % 12 || 12}:${wall[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    try { return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone }); } catch { return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  };
  return `${window.durationHours}h · ${format(window.start)}–${format(window.end)}`;
}

export function formatTemperatureChange(changeC: number | null, units: ObservingDisplayUnits = 'imperial') {
  return formatTemperatureDelta(changeC, units);
}

export function ObservingConditionsCard({ forecast, units = 'imperial' }: { forecast: LocationAstroForecast; units?: ObservingDisplayUnits }) {
  const { chrome } = useAppChrome();
  const insets = useSafeAreaInsets();
  const [interest, setInterest] = useState<ObservingInterest>('general');
  const [equipment, setEquipment] = useState<EquipmentProfile>('none');
  const [selector, setSelector] = useState<'interest' | 'equipment' | null>(null);
  useEffect(() => { AsyncStorage.getItem('omniwx:astro:profiles:v1').then((raw) => { try { const saved = raw ? JSON.parse(raw) : {}; if (OBSERVING_INTERESTS.some((item) => item.id === saved.interest)) setInterest(saved.interest); if (EQUIPMENT_PROFILES.some((item) => item.id === saved.equipment)) setEquipment(saved.equipment); } catch {} }); }, []);
  const profile = useMemo(() => assessObservingProfile({ profile: interest, equipment, hours: forecast.tonightHours, generalScore: forecast.peakScore, timeZone: forecast.timezone }), [equipment, forecast.peakScore, forecast.tonightHours, forecast.timezone, interest]);
  // Pass the profile window explicitly. A null profile window is meaningful and
  // must remain unavailable instead of falling back to the generic window.
  const model = useMemo(() => buildObservingConditions(forecast, profile.window), [forecast, profile.window]);
  const save = (nextInterest: ObservingInterest, nextEquipment: EquipmentProfile) => { setInterest(nextInterest); setEquipment(nextEquipment); void AsyncStorage.setItem('omniwx:astro:profiles:v1', JSON.stringify({ interest: nextInterest, equipment: nextEquipment })); };
  const dewLabel = model.dew.level === 'very-high' ? 'Very high' : model.dew.level[0].toUpperCase() + model.dew.level.slice(1);
  const windLabel = model.wind.condition === 'minor-vibration' ? 'Minor vibration potential' : model.wind.condition === 'increasing-risk' ? 'Increasing vibration risk' : model.wind.condition === 'significant-concern' ? 'Significant stability concerns' : model.wind.condition === 'insufficient' ? 'Insufficient data' : 'Favorable';
  const temperature = formatTemperatureChange(model.session.temperature.changeC, units);
  const windowLabel = formatObservingWindow(model.selectedWindow, forecast.timezone);
  const sessionHours = model.session.hours;
  const range = (values: Array<number | null>, suffix: string) => { const valid = values.filter((value): value is number => value != null && Number.isFinite(value)); if (!valid.length) return 'Unavailable'; const min = Math.round(Math.min(...valid)); const max = Math.round(Math.max(...valid)); return min === max ? `${min}${suffix}` : `${min}–${max}${suffix}`; };
  const cloud = range(sessionHours.map((hour) => hour.cloudTotal), '%');
  const lowCloud = range(sessionHours.map((hour) => hour.cloudLow), '%');
  const midCloud = range(sessionHours.map((hour) => hour.cloudMid), '%');
  const highCloud = range(sessionHours.map((hour) => hour.cloudHigh), '%');
  const visibility = range(sessionHours.map((hour) => hour.visibilityM == null ? null : hour.visibilityM / 1609.344), ' mi');
  const humidity = range(sessionHours.map((hour) => hour.humidityPct), '%');
  const elevation = forecast.site?.elevationM == null ? 'Unavailable' : `${Math.round(forecast.site.elevationM * 3.28084).toLocaleString()} ft`;
  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <Text style={styles.eyebrow}>Observing conditions</Text>
      <View style={styles.selectorGrid}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose observing interest" onPress={() => setSelector('interest')} style={styles.selector}><Text style={styles.label}>OBSERVING INTEREST</Text><View style={styles.selectorValueRow}><Text style={styles.value}>{OBSERVING_INTERESTS.find((item) => item.id === interest)?.label}</Text><Text style={styles.chevron}>⌄</Text></View></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose equipment" onPress={() => setSelector('equipment')} style={styles.selector}><Text style={styles.label}>EQUIPMENT</Text><View style={styles.selectorValueRow}><Text style={styles.value}>{EQUIPMENT_PROFILES.find((item) => item.id === equipment)?.label}</Text><Text style={styles.chevron}>⌄</Text></View></Pressable>
      </View>
      <Modal visible={selector != null} transparent animationType="slide" onRequestClose={() => setSelector(null)}>
        <View style={styles.modalRoot}><Pressable style={styles.modalBackdrop} onPress={() => setSelector(null)} /><View style={[styles.modalCard, { paddingBottom: Math.max(28, insets.bottom + 12) }]}>
          <Text style={styles.title}>{selector === 'interest' ? 'Observing interest' : 'Equipment'}</Text>
          <ScrollView style={styles.optionList} contentContainerStyle={styles.optionListContent} keyboardShouldPersistTaps="handled">
            {(selector === 'interest' ? OBSERVING_INTERESTS : EQUIPMENT_PROFILES).map((item) => {
              const selected = selector === 'interest' ? item.id === interest : item.id === equipment;
              return <Pressable key={item.id} onPress={() => { if (selector === 'interest') save(item.id as ObservingInterest, equipment); else save(interest, item.id as EquipmentProfile); setSelector(null); }} style={[styles.option, selected && styles.optionSelected]}><Text style={styles.value}>{item.label}</Text>{selected ? <Text style={styles.check}>✓</Text> : null}</Pressable>;
            })}
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setSelector(null)} style={styles.cancel}><Text style={styles.chipText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
      <View style={styles.profileRow}><Text style={styles.label}>SUITABILITY</Text><Text style={styles.value}>{profile.suitability === 'insufficient' ? 'Insufficient data' : profile.suitability[0].toUpperCase() + profile.suitability.slice(1)}</Text></View>
      {profile.reasons.map((reason) => <Text key={reason} style={styles.outlook}>• {reason}</Text>)}
      <View style={styles.grid}>
        <View style={styles.cell}><Text style={styles.label}>PRACTICAL WINDOW</Text><Text style={styles.value}>{windowLabel}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>SESSION DEW / FROST</Text><Text style={styles.value}>{dewLabel}{model.session.dew.frostPotential ? ' · frost possible' : ''}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>SESSION EQUIPMENT WIND</Text><Text style={styles.value}>{windLabel}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>SESSION TEMPERATURE</Text><Text style={styles.value}>{temperature}</Text></View>
      </View>
      <View style={styles.conditionSection}><Text style={styles.label}>CONDITIONS DURING YOUR OBSERVING WINDOW</Text><View style={styles.grid}>
        <View style={styles.cell}><Text style={styles.label}>CLOUD</Text><Text style={styles.value}>{cloud} · low {lowCloud} · mid {midCloud} · high {highCloud}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>VISIBILITY</Text><Text style={styles.value}>{visibility}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>HUMIDITY</Text><Text style={styles.value}>{humidity}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>ELEVATION</Text><Text style={styles.value}>{elevation}</Text></View>
      </View></View>
      {model.session.dew.guidance ? <Text style={styles.guidance}>{model.session.dew.guidance}</Text> : null}
      {model.outlook.map((item) => <Text key={item} style={styles.outlook}>• {item}</Text>)}
      {model.overnightOutlook.map((item) => <Text key={`overnight-${item}`} style={styles.outlook}>• Later overnight: {item}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 16, marginBottom: 16, borderWidth: 1 },
  eyebrow: { color: '#93C5FD', fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.8 },
  title: { color: '#F9FAFB', fontSize: 16, fontWeight: '800', marginTop: 5, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: '48%', minHeight: 58 },
  label: { color: '#94A3B8', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  value: { color: '#F9FAFB', fontSize: 13, fontWeight: '700', marginTop: 4 },
  guidance: { color: '#FCD34D', fontSize: 12, fontWeight: '700', marginTop: 10 },
  outlook: { color: '#D1D5DB', fontSize: 12, marginTop: 5 },
  fine: { color: '#94A3B8', fontSize: 10, marginTop: 12, lineHeight: 14 },
  selectorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  chipActive: { backgroundColor: 'rgba(59,130,246,0.35)', borderColor: '#93C5FD' },
  chipText: { color: '#E5E7EB', fontSize: 11, fontWeight: '700' },
  profileRow: { marginBottom: 10 },
  conditionSection: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(148,163,184,0.18)' },
  selectorGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  selector: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  selectorValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  chevron: { color: '#67E8F9', fontSize: 18, fontWeight: '800' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.62)' },
  modalCard: { maxHeight: '82%', backgroundColor: '#071226', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: '#334155', padding: 18 },
  optionList: { flexGrow: 0 },
  optionListContent: { paddingBottom: 4 },
  option: { minHeight: 52, paddingVertical: 13, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#243247', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionSelected: { backgroundColor: '#102B4A' },
  check: { color: '#67E8F9', fontSize: 20, fontWeight: '800' },
  cancel: { alignSelf: 'flex-end', padding: 12, marginTop: 8 },
});
