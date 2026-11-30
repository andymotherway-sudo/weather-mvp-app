import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import { theme } from '../../styles/theme';

export function Glass(props: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { chrome } = useAppChrome();

  return (
    <View
      style={[
        styles.glass,
        { backgroundColor: chrome.card, borderColor: chrome.border },
        props.style,
      ]}
    >
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  glass: {
    borderWidth: 1,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: theme.radius.lg,
    elevation: theme.shadow.floatingElevation,
  },
});
