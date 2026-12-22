import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AtmosphericAnalysis, AtmosphericAnalysisProduct } from '../../app/lib/nws/useAtmosphericAnalysis';
import { Card } from '../layout/Card';
import { theme } from '../../styles/theme';

function formatProductTime(value: string | null) {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return `Valid ${date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
}

function productTiming(product: AtmosphericAnalysisProduct) {
  const time = formatProductTime(product.validAt);
  return product.stale ? `Stale · ${time}` : time;
}

function coverageLabel(product: AtmosphericAnalysisProduct) {
  if (product.coverage === 'regional-sector') return 'Regional sector';
  return product.coverage === 'continental-us' ? 'CONUS coverage' : 'North America coverage';
}

function ViewerImage({ uri }: { uri: string }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((event) => { scale.value = Math.max(1, Math.min(5, savedScale.value * event.scale)); })
    .onEnd(() => { savedScale.value = scale.value; });
  const pan = Gesture.Pan()
    .minPointers(2)
    .onUpdate((event) => {
      translateX.value = savedX.value + event.translationX;
      translateY.value = savedY.value + event.translationY;
    })
    .onEnd(() => { savedX.value = translateX.value; savedY.value = translateY.value; });
  const imageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }] }));

  return <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
    <Animated.View style={styles.viewerImageStage}>
      <Animated.Image source={{ uri }} resizeMode="contain" style={[styles.viewerImage, imageStyle]} />
    </Animated.View>
  </GestureDetector>;
}

function ProductViewer({ product, onClose, onOpenLearnTopic }: { product: AtmosphericAnalysisProduct | null; onClose: () => void; onOpenLearnTopic: (id?: string) => void }) {
  const insets = useSafeAreaInsets();
  if (!product) return null;
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={styles.viewerRoot}>
      <View style={[styles.viewerHeader, { paddingTop: Math.max(theme.spacing.sm, insets.top) }]}>
        <View style={styles.viewerHeaderCopy}><Text style={styles.viewerKicker}>{product.source}</Text><Text style={styles.viewerTitle}>{product.name}</Text><Text style={styles.viewerMeta}>{formatProductTime(product.validAt)}</Text></View>
        <Pressable onPress={onClose} style={styles.viewerClose} accessibilityRole="button" accessibilityLabel="Close analysis product"><Ionicons name="close" size={22} color={theme.colors.textPrimary} /></Pressable>
      </View>
      <ViewerImage uri={product.imageUrl} />
      <View style={[styles.viewerFooter, { paddingBottom: Math.max(theme.spacing.md, insets.bottom) }]}>
        <Text style={styles.viewerSource} numberOfLines={2}>Source: {product.source} · {coverageLabel(product)}</Text>
        <View style={styles.viewerActions}>
          <Pressable style={styles.viewerLearn} onPress={() => { void Linking.openURL(product.sourceUrl); }} accessibilityRole="link"><Text style={styles.viewerLearnText}>View source</Text><Ionicons name="open-outline" size={15} color={theme.colors.accent} /></Pressable>
          <Pressable style={styles.viewerLearn} onPress={() => { onClose(); setTimeout(() => onOpenLearnTopic(product.learnTopicId), 250); }} accessibilityRole="button"><Text style={styles.viewerLearnText}>wxLearn</Text><Ionicons name="arrow-forward" size={15} color={theme.colors.accent} /></Pressable>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}

function ProductTile({ product, onPress }: { product: AtmosphericAnalysisProduct; onPress: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const unavailable = product.availability !== 'available' || imageFailed;
  return <Pressable style={styles.productTile} onPress={unavailable ? undefined : onPress} disabled={unavailable} accessibilityRole="button" accessibilityLabel={`Open ${product.name}`}>
    {!unavailable ? <Image source={{ uri: product.imageUrl }} resizeMode="cover" style={styles.productImage} onError={() => setImageFailed(true)} /> : <View style={styles.unavailableImage}><Ionicons name="cloud-offline-outline" size={22} color="rgba(186,230,253,0.72)" /></View>}
    <View style={styles.productScrim} />
    <View style={styles.productMeta}><Text style={styles.productName} numberOfLines={2}>{product.name}</Text><Text style={styles.productSource} numberOfLines={1}>{product.source}</Text><Text style={styles.productTime} numberOfLines={1}>{unavailable ? product.unavailableReason ?? 'Unavailable' : productTiming(product)}</Text></View>
  </Pressable>;
}

export function AtmosphericAnalysisBoard({ analysis, loading, error, onOpenLearnTopic }: { analysis: AtmosphericAnalysis | null; loading: boolean; error: string | null; onOpenLearnTopic: (id?: string) => void }) {
  const [selectedProduct, setSelectedProduct] = useState<AtmosphericAnalysisProduct | null>(null);
  const [surfaceImageFailed, setSurfaceImageFailed] = useState(false);
  const [showAllDiagnostics, setShowAllDiagnostics] = useState(false);
  const surface = useMemo(() => analysis?.products.find((product) => product.group === 'surface') ?? null, [analysis]);
  // Fixed SPC sector graphics are not a location-aware national analysis.
  const diagnostics = useMemo(() => analysis?.products.filter((product) => product.group === 'diagnostic' && product.availability === 'available') ?? [], [analysis]);
  const featuredDiagnostics = diagnostics.slice(0, 2);
  const remainingDiagnostics = diagnostics.slice(2);

  return <>
    <Card style={styles.card}>
      <View style={styles.header}><View><Text style={styles.kicker}>WX LAB</Text><Text style={styles.title}>Atmospheric Analysis</Text></View><Ionicons name="analytics-outline" size={22} color={theme.colors.accent} /></View>
      <Text style={styles.context}>The surface analysis shows the broader pattern. Regional SPC diagnostics are withheld until their coverage is verified for your location.</Text>
      {loading && !analysis ? <View style={styles.state}><ActivityIndicator color={theme.colors.accent} /><Text style={styles.stateText}>Loading current analysis...</Text></View> : null}
      {error && !analysis ? <Text style={styles.stateText}>Atmospheric analysis is temporarily unavailable.</Text> : null}
      {surface ? <Pressable style={styles.surfaceProduct} onPress={surfaceImageFailed || surface.availability !== 'available' ? undefined : () => setSelectedProduct(surface)} disabled={surfaceImageFailed || surface.availability !== 'available'} accessibilityRole="button" accessibilityLabel={`Open ${surface.name}`}>
        {!surfaceImageFailed && surface.availability === 'available' ? <Image source={{ uri: surface.imageUrl }} resizeMode="contain" style={styles.surfaceImage} onError={() => setSurfaceImageFailed(true)} /> : <View style={styles.surfaceUnavailable}><Ionicons name="cloud-offline-outline" size={28} color="rgba(186,230,253,0.72)" /><Text style={styles.surfaceUnavailableText}>{surface.unavailableReason ?? 'Current product unavailable'}</Text></View>}
        <View style={styles.surfaceScrim} />
        <View style={styles.surfaceMeta}><View><Text style={styles.surfaceKicker}>{surface.source} · Original legend and units</Text><Text style={styles.surfaceName}>{surface.name}</Text><Text style={styles.surfaceTime}>{productTiming(surface)}</Text></View>{!surfaceImageFailed && surface.availability === 'available' ? <Ionicons name="expand-outline" size={19} color="#e0f2fe" /> : null}</View>
      </Pressable> : null}
      {featuredDiagnostics.length ? <View style={styles.grid}>{featuredDiagnostics.map((product) => <ProductTile key={product.id} product={product} onPress={() => setSelectedProduct(product)} />)}</View> : (analysis && !loading ? <Text style={styles.stateText}>No location-verified regional diagnostic maps are available right now.</Text> : null)}
      {remainingDiagnostics.length ? <View style={styles.moreDiagnostics}>
        <Pressable style={styles.moreDiagnosticsButton} onPress={() => setShowAllDiagnostics((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: showAllDiagnostics }} accessibilityLabel={`${showAllDiagnostics ? 'Hide' : 'Show'} ${remainingDiagnostics.length} additional atmospheric analysis products`}>
          <Text style={styles.moreDiagnosticsText}>{showAllDiagnostics ? 'Hide additional analyses' : `More analyses (${remainingDiagnostics.length})`}</Text><Ionicons name={showAllDiagnostics ? 'chevron-up' : 'chevron-down'} size={17} color={theme.colors.accent} />
        </Pressable>
        {showAllDiagnostics ? <View style={styles.grid}>{remainingDiagnostics.map((product) => <ProductTile key={product.id} product={product} onPress={() => setSelectedProduct(product)} />)}</View> : null}
      </View> : null}
    </Card>
    <ProductViewer product={selectedProduct} onClose={() => setSelectedProduct(null)} onOpenLearnTopic={onOpenLearnTopic} />
  </>;
}

const styles = StyleSheet.create({
  card: { marginVertical: theme.spacing.md, padding: theme.spacing.lg, gap: theme.spacing.md, borderRadius: theme.radius.xl, borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kicker: { fontSize: 11, letterSpacing: 1.6, fontWeight: '900', color: 'rgba(125,211,252,0.96)' },
  title: { marginTop: 3, fontSize: 22, lineHeight: 27, fontWeight: '900', color: theme.colors.textPrimary },
  state: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm }, stateText: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: 'rgba(226,232,240,0.7)' }, context: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: 'rgba(226,232,240,0.72)' },
  surfaceProduct: { height: 220, overflow: 'hidden', borderRadius: theme.radius.lg, backgroundColor: theme.semantic.glass.subtle }, surfaceImage: { width: '100%', height: '100%', backgroundColor: '#071327' }, surfaceUnavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm, backgroundColor: theme.semantic.glass.subtle }, surfaceUnavailableText: { fontSize: 12, fontWeight: '800', color: 'rgba(226,232,240,0.76)' }, surfaceScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(2,6,23,0.12)' }, surfaceMeta: { position: 'absolute', left: theme.spacing.md, right: theme.spacing.md, bottom: theme.spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: theme.spacing.sm }, surfaceKicker: { fontSize: 10, letterSpacing: 1.2, fontWeight: '900', color: 'rgba(186,230,253,0.92)' }, surfaceName: { marginTop: 2, fontSize: 16, lineHeight: 20, fontWeight: '900', color: '#fff' }, surfaceTime: { marginTop: 2, fontSize: 11, fontWeight: '800', color: 'rgba(248,250,252,0.86)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }, productTile: { width: '48.7%', aspectRatio: 1.18, overflow: 'hidden', borderRadius: theme.radius.md, backgroundColor: theme.semantic.glass.subtle }, productImage: { width: '100%', height: '100%', backgroundColor: '#071327' }, unavailableImage: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.semantic.glass.subtle }, productScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(2,6,23,0.28)' }, productMeta: { position: 'absolute', left: theme.spacing.sm, right: theme.spacing.sm, bottom: theme.spacing.sm }, productName: { fontSize: 12, lineHeight: 15, fontWeight: '900', color: '#f8fafc' }, productSource: { marginTop: 2, fontSize: 9, lineHeight: 11, fontWeight: '900', color: 'rgba(186,230,253,0.88)' }, productTime: { marginTop: 1, fontSize: 9, lineHeight: 12, fontWeight: '800', color: 'rgba(226,232,240,0.82)' }, moreDiagnostics: { gap: theme.spacing.sm }, moreDiagnosticsButton: { minHeight: 42, paddingHorizontal: theme.spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: theme.radius.md, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, moreDiagnosticsText: { fontSize: 12, fontWeight: '900', color: 'rgba(226,232,240,0.9)' },
  viewerRoot: { flex: 1, backgroundColor: '#020617' }, viewerHeader: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.md, backgroundColor: theme.semantic.glass.default }, viewerHeaderCopy: { flex: 1, minWidth: 0 }, viewerKicker: { fontSize: 10, letterSpacing: 1.2, fontWeight: '900', color: 'rgba(125,211,252,0.94)' }, viewerTitle: { marginTop: 2, fontSize: 20, lineHeight: 25, fontWeight: '900', color: theme.colors.textPrimary }, viewerMeta: { marginTop: 2, fontSize: 11, fontWeight: '800', color: 'rgba(226,232,240,0.7)' }, viewerClose: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.pill, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, viewerImageStage: { flex: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, viewerImage: { width: '100%', height: '100%' }, viewerFooter: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md, gap: theme.spacing.sm, backgroundColor: theme.semantic.glass.default }, viewerSource: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: 'rgba(226,232,240,0.7)' }, viewerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }, viewerLearn: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.pill, backgroundColor: theme.semantic.glass.subtle, borderWidth: 1, borderColor: theme.semantic.glass.border }, viewerLearnText: { fontSize: 12, fontWeight: '900', color: theme.colors.accent },
});
