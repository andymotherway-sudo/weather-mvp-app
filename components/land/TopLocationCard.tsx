import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import TabBarIcon from '../../components/ui/TabBarIcon';
import { theme } from '../../styles/theme';

type Props = {
  locationTitle: string;      // e.g. "Phoenix, AZ"
  locationSubtitle?: string;  // e.g. "Change location"
  onChangeLocation: () => void;
  onSave: () => void;
  onWxLab: () => void;
  saved?: boolean;
  wxLabEnabled?: boolean;
};

export function TopLocationCard({
  locationTitle,
  locationSubtitle = 'Change location',
  onChangeLocation,
  onSave,
  onWxLab,
  saved,
  wxLabEnabled,
}: Props) {
  const OMNI_MARK = useMemo(() => require('../../assets/brand/omniwx-logo-transparent.png'), []);
  const { chrome } = useAppChrome();

  return (
    <View style={styles.shell}>
      <View style={[styles.card, { backgroundColor: chrome.card, borderColor: chrome.border }]}>
        {/* Row 1 */}
        <View style={styles.rowTop}>
          <View style={styles.brandRow}>
            <Image source={OMNI_MARK} style={styles.mark} resizeMode="contain" />
            <View>
              <Text style={[styles.kicker, { color: chrome.textSecondary }]}>Current location</Text>
            </View>
          </View>

          {/* Tertiary: Settings */}
          <Pressable
            accessibilityLabel="Open settings"
            accessibilityRole="button"
            onPress={() => router.push('/profile')}
            hitSlop={12}
            style={({ pressed }) => [
              styles.iconButton,
              { backgroundColor: chrome.pill, borderColor: chrome.border, opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <TabBarIcon name="settings-outline" color={chrome.textPrimary} />
          </Pressable>
        </View>

        {/* Row 2 (Primary CTA) */}
        <Pressable
          accessibilityLabel={`Change location, current ${locationTitle}`}
          accessibilityRole="button"
          onPress={onChangeLocation}
          hitSlop={6}
          style={({ pressed }) => [
            styles.locationCta,
            { backgroundColor: chrome.cardStrong, borderColor: chrome.border, opacity: pressed ? 0.9 : 1 },
          ]}
        >
          <Text numberOfLines={1} style={[styles.locationTitle, { color: chrome.textPrimary }]}>
            {locationTitle}
          </Text>
          <View style={styles.changeRow}>
            <TabBarIcon name="location-outline" color={chrome.textSecondary} />
            <Text style={[styles.changeText, { color: chrome.textSecondary }]}>{locationSubtitle}</Text>
          </View>
        </Pressable>

        {/* Row 3 (Secondary actions) */}
        <View style={styles.actionsRow}>
          <Pressable
            accessibilityLabel={saved ? 'Remove saved location' : 'Save location'}
            accessibilityRole="button"
            accessibilityState={{ selected: Boolean(saved) }}
            onPress={onSave}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: saved ? chrome.pillActive : chrome.pill,
                borderColor: saved ? chrome.borderStrong : chrome.border,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <TabBarIcon
              name={saved ? 'star' : 'star-outline'}
              color={chrome.textPrimary}
            />
            <Text style={[styles.pillText, { color: chrome.textPrimary }]}>{saved ? 'Saved' : 'Save'}</Text>
          </Pressable>

          <Pressable
            accessibilityLabel={wxLabEnabled ? 'Disable wxLab' : 'Enable wxLab'}
            accessibilityRole="button"
            accessibilityState={{ selected: Boolean(wxLabEnabled) }}
            onPress={onWxLab}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: wxLabEnabled ? chrome.pillActive : chrome.primary,
                borderColor: wxLabEnabled ? chrome.borderStrong : chrome.primaryBorder,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <TabBarIcon name="flask-outline" color={chrome.textPrimary} />
            <Text style={[styles.pillText, { color: chrome.textPrimary }]}>wxLab</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  card: {
    borderRadius: theme.radius.xl,
    padding: theme.spacing.md,
    borderWidth: 1,
    overflow: 'hidden',
  },

  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  mark: { width: 38, height: 44 },

  kicker: {
    fontWeight: '900',
    letterSpacing: 0.4,
    fontSize: 12,
    textTransform: 'uppercase',
  },

  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },

  locationCta: {
    marginTop: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: 18,
    borderWidth: 1,
  },
  locationTitle: {
    fontWeight: '900',
    fontSize: 18,
    marginBottom: 6,
  },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  changeText: { fontWeight: '800' },

  actionsRow: {
    marginTop: theme.spacing.md,
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  pill: {
    flex: 1,
    height: 44,
    borderRadius: 16,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
  },
  pillText: {
    fontWeight: '900',
  },
});
