import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { theme } from '../../styles/theme';
import { typography } from '../../styles/typography';
import { OmniFreshnessBadge } from './OmniFreshnessBadge';

type OmniSourceMetaProps = {
  source?: string | null;
  updated?: string | null;
  freshness?: string | null;
  ageMinutes?: number | null;
  style?: StyleProp<ViewStyle>;
};

// Keep source provenance distinct from freshness. Callers only pass values supplied by their data source.
export function OmniSourceMeta({ source, updated, freshness, ageMinutes, style }: OmniSourceMetaProps) {
  const hasCopy = Boolean(source || updated);
  if (!hasCopy && !freshness && ageMinutes == null) return null;

  return (
    <View style={[styles.row, style]}>
      {hasCopy ? (
        <Text style={styles.copy} numberOfLines={2}>
          {[source ? `Source: ${source}` : null, updated].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      {freshness || ageMinutes != null ? <OmniFreshnessBadge freshness={freshness} ageMinutes={ageMinutes} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginTop: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  copy: {
    ...typography.meta,
    flex: 1,
    color: theme.colors.textMuted,
  },
});
