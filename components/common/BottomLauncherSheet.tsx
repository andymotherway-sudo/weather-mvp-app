import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { Glass } from './Glass';

type BottomLauncherSheetProps = {
  collapsed: boolean;
  snap?: 'collapsed' | 'half' | 'full';
  collapsedContent: React.ReactNode;
  expandedHeader?: React.ReactNode;
  children?: React.ReactNode;
  bottomOffset?: number;
  collapsedHeight?: number;
  expandedHeightRatio?: number;
  expandedLabel?: string;
  collapsedLabel?: string;
  onCollapsedChange: (collapsed: boolean) => void;
  onSnapChange?: (snap: 'collapsed' | 'half' | 'full') => void;
  visible?: boolean;
};

// Map launchers share a compact, bottom-connected resting state. Keeping the
// measured surface height local avoids Android window metrics overlapping nav.
export function BottomLauncherSheet({
  collapsed,
  snap: controlledSnap,
  collapsedContent,
  expandedHeader,
  children,
  bottomOffset = 0,
  collapsedHeight = 126,
  expandedHeightRatio = 0.72,
  expandedLabel = 'COLLAPSE',
  collapsedLabel = 'DETAILS',
  onCollapsedChange,
  onSnapChange,
  visible = true,
}: BottomLauncherSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  const [availableHeight, setAvailableHeight] = useState(0);
  const usableHeight = availableHeight || Math.max(280, windowHeight - bottomOffset);
  const expandedHeight = Math.max(
    collapsedHeight,
    Math.min(usableHeight - 12, Math.round(usableHeight * expandedHeightRatio))
  );
  const snap = controlledSnap ?? (collapsed ? 'collapsed' : 'full');
  const halfHeight = Math.max(collapsedHeight, Math.round(usableHeight * 0.38));
  const fullHeight = expandedHeight;
  const sheetHeight = snap === 'collapsed' ? collapsedHeight : snap === 'half' ? halfHeight : fullHeight;

  const changeSnap = (next: 'collapsed' | 'half' | 'full') => {
    onSnapChange?.(next);
    onCollapsedChange(next === 'collapsed');
  };

  if (!visible) return null;

  return (
    <View
      pointerEvents="box-none"
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.height);
        setAvailableHeight((current) => (current === next ? current : next));
      }}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: bottomOffset, overflow: 'hidden' }}
    >
      <View style={{ position: 'absolute', left: 10, right: 10, bottom: 0, height: sheetHeight }}>
        <Glass style={{ flex: 1, overflow: 'hidden', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 24, backgroundColor: '#071226' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={snap === 'collapsed' ? 'Expand details' : snap === 'half' ? 'Show full details' : 'Collapse details'}
            accessibilityState={{ expanded: snap !== 'collapsed' }}
            onPress={() => changeSnap(snap === 'collapsed' ? 'half' : snap === 'half' ? 'full' : 'collapsed')}
            style={{ alignItems: 'center', paddingVertical: 2, paddingHorizontal: 20 }}
            hitSlop={12}
          >
            <View style={{ width: 44, height: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' }} />
            <Text style={{ marginTop: 4, color: 'rgba(255,255,255,0.55)', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 }}>
              {snap === 'collapsed' ? collapsedLabel : snap === 'half' ? 'FULL DETAILS' : expandedLabel}
            </Text>
          </Pressable>

          {snap === 'collapsed' ? (
            <View style={{ flex: 1, justifyContent: 'center' }}>{collapsedContent}</View>
          ) : (
            <>
              {expandedHeader ? <View style={{ marginBottom: 10 }}>{expandedHeader}</View> : null}
              {children ? (
                <ScrollView
                  style={{ flex: 1, minHeight: 0 }}
                  contentContainerStyle={{ paddingBottom: 32 }}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {children}
                </ScrollView>
              ) : null}
            </>
          )}
        </Glass>
      </View>
    </View>
  );
}
