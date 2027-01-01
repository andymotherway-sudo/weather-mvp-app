import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocationAstroForecast } from '../../app/lib/astro/locationAstro';
import { buildObservingConditions } from '../../app/lib/astro/observingConditions';
import { assessObservingProfile, EQUIPMENT_PROFILES, OBSERVING_INTERESTS, type EquipmentProfile, type ObservingInterest } from '../../app/lib/astro/observingProfiles';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';

export function ObservingConditionsCard({ forecast }: { forecast: LocationAstroForecast }) {
  const { chrome } = useAppChrome();
  const model = useMemo(() => buildObservingConditions(forecast), [forecast]);
  const [interest, setInterest] = useState<ObservingInterest>('general');
  const [equipment, setEquipment] = useState<EquipmentProfile>('none');
  const [selector, setSelector] = useState<'interest' | 'equipment' | null>(null);
  useEffect(() => { AsyncStorage.getItem('omniwx:astro:profiles:v1').then((raw) => { try { const saved = raw ? JSON.parse(raw) : {}; if (OBSERVING_INTERESTS.some((item) => item.id === saved.interest)) setInterest(saved.interest); if (EQUIPMENT_PROFILES.some((item) => item.id === saved.equipment)) setEquipment(saved.equipment); } catch {} }); }, []);
  const profile = useMemo(() => assessObservingProfile({ profile: interest, equipment, hours: forecast.tonightHours, generalScore: forecast.peakScore }), [equipment, forecast.peakScore, forecast.tonightHours, interest]);
  const save = (nextInterest: ObservingInterest, nextEquipment: EquipmentProfile) => { setInterest(nextInterest); setEquipment(nextEquipment); void AsyncStorage.setItem('omniwx:astro:profiles:v1', JSON.stringify({ interest: nextInterest, equipment: nextEquipment })); };
  const dewLabel = model.dew.level === 'very-high' ? 'Very high' : model.dew.level[0].toUpperCase() + model.dew.level.slice(1);
  const windLabel = model.wind.condition === 'minor-vibration' ? 'Minor vibration potential' : model.wind.condition === 'increasing-risk' ? 'Increasing vibration risk' : model.wind.condition === 'significant-concern' ? 'Significant stability concerns' : model.wind.condition === 'insufficient' ? 'Insufficient data' : 'Favorable';
  const temperature = model.temperature.changeC == null ? 'Insufficient data' : (() => { const c = Math.abs(model.temperature.changeC); return `${model.temperature.changeC <= 0 ? 'Falls' : 'Rises'} ${Math.round(c)}°C (${Math.round(c * 9 / 5)}°F)`; })();
  const windowLabel = model.practicalWindow ? `${model.practicalWindow.durationHours}h · ${new Date(model.practicalWindow.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}–${new Date(model.practicalWindow.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Unavailable';
  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <Text style={styles.eyebrow}>Observing conditions</Text>
      <View style={styles.selectorGrid}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose observing interest" onPress={() => setSelector('interest')} style={styles.selector}><Text style={styles.label}>OBSERVING INTEREST</Text><Text style={styles.value}>{OBSERVING_INTERESTS.find((item) => item.id === interest)?.label}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose equipment" onPress={() => setSelector('equipment')} style={styles.selector}><Text style={styles.label}>EQUIPMENT</Text><Text style={styles.value}>{EQUIPMENT_PROFILES.find((item) => item.id === equipment)?.label}</Text></Pressable>
      </View>
      <Modal visible={selector != null} transparent animationType="slide" onRequestClose={() => setSelector(null)}>
        <View style={styles.modalBackdrop}><View style={[styles.modalCard, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
          <Text style={styles.title}>{selector === 'interest' ? 'Observing interest' : 'Equipment'}</Text>
          {(selector === 'interest' ? OBSERVING_INTERESTS : EQUIPMENT_PROFILES).map((item) => <Pressable key={item.id} onPress={() => { if (selector === 'interest') save(item.id as ObservingInterest, equipment); else save(interest, item.id as EquipmentProfile); setSelector(null); }} style={styles.option}><Text style={styles.value}>{item.label}</Text></Pressable>)}
          <Pressable onPress={() => setSelector(null)} style={styles.cancel}><Text style={styles.chipText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
      <View style={styles.profileRow}><Text style={styles.label}>SELECTED PROFILE</Text><Text style={styles.value}>{profile.suitability === 'insufficient' ? 'Insufficient data' : `${profile.label} · ${profile.suitability}`}</Text></View>
      {profile.reasons.map((reason) => <Text key={reason} style={styles.outlook}>• {reason}</Text>)}
      <View style={styles.grid}>
        <View style={styles.cell}><Text style={styles.label}>PRACTICAL WINDOW</Text><Text style={styles.value}>{windowLabel}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>DEW / FROST</Text><Text style={styles.value}>{dewLabel}{model.dew.frostPotential ? ' · frost possible' : ''}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>EQUIPMENT WIND</Text><Text style={styles.value}>{windLabel}</Text></View>
        <View style={styles.cell}><Text style={styles.label}>OVERNIGHT TEMPERATURE</Text><Text style={styles.value}>{temperature}</Text></View>
      </View>
      {model.dew.guidance ? <Text style={styles.guidance}>{model.dew.guidance}</Text> : null}
      {model.outlook.map((item) => <Text key={item} style={styles.outlook}>• {item}</Text>)}
      <Text style={styles.fine}>Heuristics use forecast air conditions and do not estimate exact optical surface temperature or guarantee equipment safety.</Text>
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
  selectorGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  selector: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  modalCard: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, padding: 18, paddingBottom: 28 },
  option: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.10)' },
  cancel: { alignSelf: 'flex-end', padding: 12, marginTop: 8 },
});
