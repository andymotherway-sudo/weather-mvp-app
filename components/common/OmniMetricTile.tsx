import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

type OmniMetricTileProps = {
  label: string;
  value: string | number;
  hint?: string;
  tone?: string;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
};

export function OmniMetricTile({ label, value, hint, tone, style, compact = false }: OmniMetricTileProps) {
  const { chrome } = useAppChrome();
  const accent = tone ?? chrome.borderStrong;

  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: chrome.cardStrong,
          borderColor: chrome.border,
        },
        style,
      ]}
    >
      <Text style={[styles.label, compact && styles.compactLabel, { color: chrome.textMuted }]}>{label}</Text>
      <Text
        style={[styles.value, compact && styles.compactValue, { color: accent }]}
        numberOfLines={compact ? 2 : 1}
      >
        {value}
      </Text>
      {hint ? (
        <Text style={[styles.hint, compact && styles.compactHint, { color: chrome.textSecondary }]} numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: 118,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    padding: theme.spacing.md,
  },
  label: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  compactLabel: {
    fontSize: 9,
    letterSpacing: 0.8,
  },
  value: {
    marginTop: theme.spacing.xs,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  compactValue: {
    fontSize: 18,
    lineHeight: 22,
  },
  hint: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
  },
  compactHint: {
    fontSize: 10,
    lineHeight: 13,
  },
});
