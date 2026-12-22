import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MarineForecastContract } from '../../app/lib/nautical/marineForecastContract';
import {
  assessMarineWeatherWindows,
  DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES,
  type MarineWeatherWindowPreferences,
  type MarineWindowTimePreference,
} from '../../app/lib/nautical/marineWeatherWindow';
import { loadMarineWeatherWindowPreferences, saveMarineWeatherWindowPreferences } from '../../app/lib/nautical/marineWeatherWindowPreferences';

type Props = { forecast: MarineForecastContract; activeFrameIndex: number; onSelectFrame: (index: number) => void };

function formatTime(iso: string, timezone: string | null) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone ?? undefined, weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function MarineWeatherWindowExplorer({ forecast, activeFrameIndex, onSelectFrame }: Props) {
  const [preferences, setPreferences] = useState<MarineWeatherWindowPreferences>(DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    loadMarineWeatherWindowPreferences().then((next) => {
      setPreferences(next);
      setHydrated(true);
    });
  }, []);
  const updatePreferences = (next: MarineWeatherWindowPreferences) => {
    setPreferences(next);
    if (hydrated) void saveMarineWeatherWindowPreferences(next);
  };
  const assessments = useMemo(
    () => assessMarineWeatherWindows(forecast.hours, preferences, forecast.timezone),
    [forecast.hours, forecast.timezone, preferences],
  );

  return <View style={styles.container}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>MARINE WEATHER WINDOW</Text><Text style={styles.title}>Compare upcoming conditions</Text></View><Text style={styles.helper}>Preference screening</Text></View>
    <Text style={styles.note}>Your preferences compare forecast conditions only. They are not safety limits or a departure recommendation.</Text>
    <View style={styles.preferenceGrid}>
      <Stepper label="Max wind" value={`${Math.round(preferences.maxWindKts)} kt`} onDown={() => updatePreferences({ ...preferences, maxWindKts: Math.max(1, preferences.maxWindKts - 1) })} onUp={() => updatePreferences({ ...preferences, maxWindKts: Math.min(80, preferences.maxWindKts + 1) })} />
      <Stepper label="Max waves" value={`${(preferences.maxWaveHeightM * 3.28084).toFixed(1)} ft`} onDown={() => updatePreferences({ ...preferences, maxWaveHeightM: Math.max(0.1, preferences.maxWaveHeightM - 0.15) })} onUp={() => updatePreferences({ ...preferences, maxWaveHeightM: Math.min(15, preferences.maxWaveHeightM + 0.15) })} />
      <Stepper label="Min period" value={`${Math.round(preferences.minWavePeriodS)} s`} onDown={() => updatePreferences({ ...preferences, minWavePeriodS: Math.max(1, preferences.minWavePeriodS - 1) })} onUp={() => updatePreferences({ ...preferences, minWavePeriodS: Math.min(30, preferences.minWavePeriodS + 1) })} />
    </View>
    <View style={styles.timeRow}>
      {(['any', 'daytime', 'morning', 'afternoon'] as MarineWindowTimePreference[]).map((option) => <Pressable key={option} onPress={() => updatePreferences({ ...preferences, timePreference: option })} style={[styles.timeChip, preferences.timePreference === option && styles.timeChipActive]}><Text style={[styles.timeChipText, preferences.timePreference === option && styles.timeChipTextActive]}>{option === 'any' ? 'Any time' : option[0].toUpperCase() + option.slice(1)}</Text></Pressable>)}
    </View>
    <View style={styles.list}>
      {assessments.map((assessment, index) => {
        const active = index === activeFrameIndex;
        const tone = assessment.status === 'lower_demand' ? styles.lower : assessment.status === 'exceeds_preferences' ? styles.exceeds : styles.incomplete;
        return <Pressable key={assessment.validAt} onPress={() => onSelectFrame(index)} style={[styles.interval, tone, active && styles.intervalActive]} accessibilityLabel={`Show ${formatTime(assessment.validAt, forecast.timezone)} on marine map`}>
          <View style={styles.intervalHeader}><Text style={styles.intervalTime}>{formatTime(assessment.validAt, forecast.timezone)}</Text><Text style={styles.intervalOpen}>Show on map</Text></View>
          <Text style={styles.intervalSummary}>{assessment.summary}</Text>
          {assessment.contributors.slice(0, 2).map((contributor) => <Text key={contributor} style={styles.contributor}>• {contributor}</Text>)}
        </Pressable>;
      })}
    </View>
    <Text style={styles.footnote}>Official marine forecasts and warnings remain the controlling source for operational decisions.</Text>
  </View>;
}

function Stepper({ label, value, onDown, onUp }: { label: string; value: string; onDown: () => void; onUp: () => void }) {
  return <View style={styles.stepper}><Text style={styles.stepperLabel}>{label}</Text><View style={styles.stepperControls}><Pressable onPress={onDown} style={styles.stepperButton}><Text style={styles.stepperButtonText}>−</Text></Pressable><Text style={styles.stepperValue}>{value}</Text><Pressable onPress={onUp} style={styles.stepperButton}><Text style={styles.stepperButtonText}>+</Text></Pressable></View></View>;
}

const styles = StyleSheet.create({
  container: { gap: 9, paddingTop: 2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' },
  eyebrow: { color: '#67e8f9', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#f8fafc', fontSize: 18, fontWeight: '900', marginTop: 2 },
  helper: { color: 'rgba(186,230,253,0.78)', fontSize: 10, fontWeight: '800', textAlign: 'right' },
  note: { color: 'rgba(226,232,240,0.72)', fontSize: 11, lineHeight: 15, fontWeight: '700' },
  preferenceGrid: { flexDirection: 'row', gap: 7 },
  stepper: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.035)', padding: 8 },
  stepperLabel: { color: 'rgba(203,213,225,0.66)', fontSize: 9, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.4 },
  stepperControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginTop: 5 },
  stepperButton: { width: 23, height: 23, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)' },
  stepperButtonText: { color: '#f8fafc', fontSize: 16, fontWeight: '900', lineHeight: 18 },
  stepperValue: { color: '#f8fafc', fontSize: 11, fontWeight: '900', textAlign: 'center' },
  timeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  timeChip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.03)' },
  timeChipActive: { borderColor: 'rgba(103,232,249,0.34)', backgroundColor: 'rgba(8,145,178,0.19)' },
  timeChipText: { color: 'rgba(226,232,240,0.72)', fontSize: 10, fontWeight: '800' },
  timeChipTextActive: { color: '#cffafe' },
  list: { gap: 7 },
  interval: { borderRadius: 13, borderWidth: 1, padding: 10 },
  lower: { borderColor: 'rgba(45,212,191,0.30)', backgroundColor: 'rgba(13,148,136,0.12)' },
  exceeds: { borderColor: 'rgba(251,191,36,0.32)', backgroundColor: 'rgba(180,83,9,0.14)' },
  incomplete: { borderColor: 'rgba(148,163,184,0.24)', backgroundColor: 'rgba(71,85,105,0.16)' },
  intervalActive: { borderColor: 'rgba(125,211,252,0.74)', borderWidth: 1.5 },
  intervalHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  intervalTime: { color: '#f8fafc', fontSize: 12, fontWeight: '900' },
  intervalOpen: { color: '#67e8f9', fontSize: 10, fontWeight: '900' },
  intervalSummary: { color: 'rgba(248,250,252,0.91)', fontSize: 12, fontWeight: '800', marginTop: 4, lineHeight: 16 },
  contributor: { color: 'rgba(226,232,240,0.72)', fontSize: 10, fontWeight: '700', lineHeight: 14, marginTop: 2 },
  footnote: { color: 'rgba(203,213,225,0.62)', fontSize: 10, fontWeight: '700', lineHeight: 14 },
});
