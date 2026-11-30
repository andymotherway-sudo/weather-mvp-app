import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

export function SegmentTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
}) {
  const { chrome } = useAppChrome();

  return (
    <View style={[styles.wrap, { backgroundColor: chrome.card, borderColor: chrome.border }]}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <Pressable
            accessibilityLabel={o.label}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            key={o.id}
            onPress={() => onChange(o.id)}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: active ? chrome.pillActive : chrome.pill,
                borderColor: active ? chrome.borderStrong : chrome.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text style={[styles.text, { color: active ? chrome.textPrimary : chrome.textSecondary }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    padding: theme.spacing.sm,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    marginBottom: theme.spacing.md,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  text: { fontWeight: '900' },
});
