// components/layout/Card.tsx
import React, { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

type CardProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, style }: CardProps) {
  const { chrome } = useAppChrome();
  return <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }, style]}>{children}</View>;
}

/**
 * Glassier / more transparent cards so animated sky backgrounds show through.
 * Keep borders subtle and add a soft shadow for depth.
 */
const styles = StyleSheet.create({
  card: {
    borderRadius: theme.radius.lg,
    paddingVertical: theme.spacing.lg,
    paddingHorizontal: theme.spacing.lg,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },

    elevation: theme.shadow.cardElevation,
  },
});
