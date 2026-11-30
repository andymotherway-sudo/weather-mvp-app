import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

type Props = {
  windMph?: number | null;
  gustMph?: number | null;
  windDirDeg?: number | null;

  dewpointF?: number | null;
  rhPct?: number | null;

  cloudsPct?: number | null;

  onPressWind?: () => void;
  onPressDew?: () => void;
  onPressClouds?: () => void;
};

function fmtInt(x?: number | null) {
  return x == null || !Number.isFinite(x) ? '—' : String(Math.round(x));
}
function fmtDeg(x?: number | null) {
  return x == null || !Number.isFinite(x) ? '—' : `${Math.round(x)}°`;
}

export function ConditionsStrip(props: Props) {
  const { chrome } = useAppChrome();
  const wind = fmtInt(props.windMph);
  const gust = fmtInt(props.gustMph);
  const dir = fmtDeg(props.windDirDeg);

  const dp = props.dewpointF == null ? '—' : `${Math.round(props.dewpointF)}°`;
  const rh = props.rhPct == null ? '—' : `${Math.round(props.rhPct)}%`;
  const clouds = props.cloudsPct == null ? '—' : `${Math.round(props.cloudsPct)}%`;

  return (
    <View style={[styles.wrap, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <Pressable
        accessibilityLabel="Wind details"
        accessibilityRole="button"
        disabled={!props.onPressWind}
        style={({ pressed }) => [styles.item, { opacity: pressed && props.onPressWind ? 0.78 : 1 }]}
        onPress={props.onPressWind}
        android_ripple={{ color: '#ffffff10' }}
      >
        <Text style={[styles.k, { color: chrome.textMuted }]}>🌬</Text>
        <Text style={[styles.v, { color: chrome.textPrimary }]}>{wind} mph</Text>
        <Text style={[styles.s, { color: chrome.textSecondary }]}>→ G {gust} · {dir}</Text>
      </Pressable>

      <View style={[styles.div, { backgroundColor: chrome.border }]} />

      <Pressable
        accessibilityLabel="Dew point details"
        accessibilityRole="button"
        disabled={!props.onPressDew}
        style={({ pressed }) => [styles.item, { opacity: pressed && props.onPressDew ? 0.78 : 1 }]}
        onPress={props.onPressDew}
        android_ripple={{ color: '#ffffff10' }}
      >
        <Text style={[styles.k, { color: chrome.textMuted }]}>💧</Text>
        <Text style={[styles.v, { color: chrome.textPrimary }]}>{dp}</Text>
        <Text style={[styles.s, { color: chrome.textSecondary }]}>RH {rh}</Text>
      </Pressable>

      <View style={[styles.div, { backgroundColor: chrome.border }]} />

      <Pressable
        accessibilityLabel="Cloud cover details"
        accessibilityRole="button"
        disabled={!props.onPressClouds}
        style={({ pressed }) => [styles.item, { opacity: pressed && props.onPressClouds ? 0.78 : 1 }]}
        onPress={props.onPressClouds}
        android_ripple={{ color: '#ffffff10' }}
      >
        <Text style={[styles.k, { color: chrome.textMuted }]}>☁️</Text>
        <Text style={[styles.v, { color: chrome.textPrimary }]}>{clouds}</Text>
        <Text style={[styles.s, { color: chrome.textSecondary }]}>Clouds</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  item: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    gap: theme.spacing.xs,
  },
  div: {
    width: 1,
  },
  k: {
    fontSize: 12,
    opacity: 0.9,
  },
  v: {
    fontSize: 14,
    fontWeight: '800',
  },
  s: {
    fontSize: 11,
    opacity: 0.9,
    fontWeight: '700',
  },
});
