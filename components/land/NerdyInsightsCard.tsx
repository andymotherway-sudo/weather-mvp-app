// components/land/NerdyInsightsCard.tsx
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NerdyInsight } from '../../app/lib/land/nerdyInsights';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

export function NerdyInsightsCard({
  insights,
  onPressLearn,
  onPressInsightTopic,
  onPressDewpoint,
  title = 'Insights',
  dewpointLine,
}: {
  insights: NerdyInsight[];
  onPressLearn: () => void;
  onPressInsightTopic: (topicId?: string) => void;
  onPressDewpoint?: () => void;
  title?: string;
  dewpointLine?: string | null;
}) {
  const { chrome } = useAppChrome();
  if (!insights.length && !dewpointLine) return null;

  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: chrome.textPrimary }]}>{title}</Text>

        <Pressable
          accessibilityLabel={`Learn more about ${title}`}
          accessibilityRole="button"
          onPress={onPressLearn}
          style={({ pressed }) => [styles.learnChip, { backgroundColor: chrome.pill, borderColor: chrome.border, opacity: pressed ? 0.78 : 1 }]}
        >
          <Text style={[styles.learnText, { color: chrome.textPrimary }]}>wxLearn</Text>
        </Pressable>
      </View>

      {dewpointLine ? (
        <Pressable
          onPress={onPressDewpoint}
          disabled={!onPressDewpoint}
          accessibilityLabel="Dew point details"
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { backgroundColor: chrome.pill, borderColor: chrome.border, opacity: pressed && onPressDewpoint ? 0.78 : 1 }]}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.rowTopLine}>
              <Text style={[styles.rowTitle, { color: chrome.textPrimary }]}>Dew point</Text>
              {onPressDewpoint ? <Text style={[styles.rowHint, { color: chrome.textMuted }]}>Tap</Text> : null}
            </View>
            <Text style={[styles.rowBadge, { color: chrome.textSecondary }]}>{dewpointLine}</Text>
          </View>
        </Pressable>
      ) : null}

      {insights.map((it, idx) => {
        const topicId = (it.explain as any)?.learnTopicId;

        return (
          <Pressable
            key={it.id}
            onPress={() => onPressInsightTopic(topicId)}
            accessibilityLabel={`${it.title}: ${it.value}`}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              (idx > 0 || !!dewpointLine) && styles.rowTop,
              { backgroundColor: chrome.pill, borderColor: chrome.border, opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: chrome.textPrimary }]}>{it.title}</Text>
              {it.badge ? <Text style={[styles.rowBadge, { color: chrome.textSecondary }]}>{it.badge}</Text> : null}
            </View>

            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.rowValue, { color: chrome.textPrimary }]}>{it.value}</Text>
              <Text style={[styles.rowHint, { color: chrome.textMuted }]}>Tap</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: theme.spacing.xs,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },

  title: {
    fontSize: 15,
    fontWeight: '900',
  },

  learnChip: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
  },

  learnText: {
    fontWeight: '900',
    fontSize: 12,
  },

  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingVertical: 14,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
  },

  rowTop: {
    marginTop: theme.spacing.sm,
  },

  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  rowTitle: {
    fontWeight: '900',
    fontSize: 13,
  },

  rowBadge: {
    marginTop: 4,
    fontWeight: '800',
    fontSize: 12,
  },

  rowValue: {
    fontWeight: '900',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },

  rowHint: {
    marginTop: 2,
    fontWeight: '800',
    fontSize: 11,
    textTransform: 'uppercase',
  },
});
