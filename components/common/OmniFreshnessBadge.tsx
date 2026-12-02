import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

export type OmniFreshness = 'fresh' | 'lagging' | 'stale' | 'unknown';

type OmniFreshnessBadgeProps = {
  freshness?: string | null;
  ageMinutes?: number | null;
  style?: StyleProp<ViewStyle>;
};

function normalizeFreshness(value?: string | null): OmniFreshness {
  switch (value?.trim().toLowerCase()) {
    case 'fresh':
      return 'fresh';
    case 'lagging':
      return 'lagging';
    case 'stale':
      return 'stale';
    default:
      return 'unknown';
  }
}

const toneByFreshness: Record<OmniFreshness, string> = {
  fresh: theme.semantic.state.good,
  lagging: theme.semantic.state.fair,
  stale: theme.semantic.state.danger,
  unknown: '#94A3B8',
};

export function OmniFreshnessBadge({ freshness, ageMinutes, style }: OmniFreshnessBadgeProps) {
  const { chrome } = useAppChrome();
  const normalized = normalizeFreshness(freshness);
  const tone = toneByFreshness[normalized];
  const age = Number.isFinite(ageMinutes) && (ageMinutes ?? -1) >= 0 ? ` · ${Math.round(ageMinutes!)}m` : '';

  return (
    <View style={[styles.badge, { backgroundColor: `${tone}24`, borderColor: `${tone}8C` }, style]}>
      <Text style={[styles.label, { color: chrome.textPrimary }]}>{`${normalized}${age}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.sm + 1,
    paddingVertical: 5,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
    textTransform: 'capitalize',
    fontVariant: ['tabular-nums'],
  },
});
