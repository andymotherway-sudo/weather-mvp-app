import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocationAstroForecast } from '../../app/lib/astro/locationAstro';
import { buildObservingConditions } from '../../app/lib/astro/observingConditions';
import { assessObservingProfile, EQUIPMENT_PROFILES, OBSERVING_INTERESTS, type EquipmentProfile, type ObservingInterest } from '../../app/lib/astro/observingProfiles';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';

export function ObservingConditionsCard({ forecast }: { forecast: LocationAstroForecast }) {
  const { chrome } = useAppChrome();
  const model = useMemo(() => buildObservingConditions(forecast), [forecast]);
  const [interest, setInterest] = useState<ObservingInterest>('general');
  const [equipment, setEquipment] = useState<EquipmentProfile>('none');
  useEffect(() => { AsyncStorage.getItem('omniwx:astro:profiles:v1').then((raw) => { try { const saved = raw ? JSON.parse(raw) : {}; if (OBSERVING_INTERESTS.some((item) => item.id === saved.interest)) setInterest(saved.interest); if (EQUIPMENT_PROFILES.some((item) => item.id === saved.equipment)) setEquipment(saved.equipment); } catch {} }); }, []);
  const profile = useMemo(() => assessObservingProfile({ profile: interest, equipment, hours: forecast.tonightHours, generalScore: forecast.peakScore }), [equipment, forecast.peakScore, forecast.tonightHours, interest]);
  const save = (nextInterest: ObservingInterest, nextEquipment: EquipmentProfile) => { setInterest(nextInterest); setEquipment(nextEquipment); void AsyncStorage.setItem('omniwx:astro:profiles:v1', JSON.stringify({ interest: nextInterest, equipment: nextEquipment })); };
  const dewLabel = model.dew.level === 'very-high' ? 'Very high' : model.dew.level[0].toUpperCase() + model.dew.level.slice(1);
  const windLabel = model.wind.condition === 'minor-vibration' ? 'Minor vibration potential' : model.wind.condition === 'increasing-risk' ? 'Increasing vibration risk' : model.wind.condition === 'significant-concern' ? 'Significant stability concerns' : model.wind.condition === 'insufficient' ? 'Insufficient data' : 'Favorable';
  const temperature = model.temperature.changeC == null ? 'Insufficient data' : `${model.temperature.changeC <= 0 ? 'Falls' : 'Rises'} ${Math.abs(Math.round(model.temperature.changeC))}°C`;
  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <Text style={styles.eyebrow}>Observing conditions</Text>
      <Text style={styles.title}>Sky quality and equipment conditions are separate</Text>
      <Text style={styles.label}>OBSERVING INTEREST</Text>
      <View style={styles.selectorRow}>{OBSERVING_INTERESTS.map((item) => <Pressable key={item.id} onPress={() => save(item.id, equipment)} style={[styles.chip, interest === item.id && styles.chipActive]}><Text style={styles.chipText}>{item.label}</Text></Pressable>)}</View>
      <Text style={styles.label}>EQUIPMENT</Text>
      <View style={styles.selectorRow}>{EQUIPMENT_PROFILES.map((item) => <Pressable key={item.id} onPress={() => save(interest, item.id)} style={[styles.chip, equipment === item.id && styles.chipActive]}><Text style={styles.chipText}>{item.label}</Text></Pressable>)}</View>
      <View style={styles.profileRow}><Text style={styles.label}>SELECTED PROFILE</Text><Text style={styles.value}>{profile.suitability === 'insufficient' ? 'Insufficient data' : `${profile.label} · ${profile.suitability}`}</Text></View>
      {profile.reasons.map((reason) => <Text key={reason} style={styles.outlook}>• {reason}</Text>)}
      <View style={styles.grid}>
        <View style={styles.cell}><Text style={styles.label}>PRACTICAL WINDOW</Text><Text style={styles.value}>{model.practicalWindow ? `${model.practicalWindow.durationHours}h available` : 'Unavailable'}</Text></View>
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
});
