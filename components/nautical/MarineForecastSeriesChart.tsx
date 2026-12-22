import React, { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

export type MarineSeriesPoint = { validAt: string; value: number | null };

type Props = { title: string; unit: string; points: MarineSeriesPoint[]; accent?: string };

const HEIGHT = 112;
const PAD = { left: 30, right: 10, top: 12, bottom: 22 };

export function MarineForecastSeriesChart({ title, unit, points, accent = '#67E8F9' }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const chart = useMemo(() => {
    const usable = points.filter((point): point is MarineSeriesPoint & { value: number } => Number.isFinite(point.value));
    if (usable.length < 2) return null;
    const width = Math.max(250, screenWidth - 76);
    const values = usable.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max(0.25, (max - min) * 0.18);
    const low = Math.max(0, min - padding);
    const high = max + padding;
    const plotW = width - PAD.left - PAD.right;
    const plotH = HEIGHT - PAD.top - PAD.bottom;
    const xFor = (index: number) => PAD.left + (index / Math.max(1, usable.length - 1)) * plotW;
    const yFor = (value: number) => PAD.top + (1 - (value - low) / Math.max(0.01, high - low)) * plotH;
    const line = usable.map((point, index) => `${index ? 'L' : 'M'} ${xFor(index).toFixed(1)} ${yFor(point.value).toFixed(1)}`).join(' ');
    return { width, usable, low, high, plotW, plotH, xFor, yFor, line };
  }, [points, screenWidth]);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {chart ? (
        <Svg width={chart.width} height={HEIGHT} accessibilityLabel={`${title} forecast chart in ${unit}`}>
          {[chart.low, (chart.low + chart.high) / 2, chart.high].map((tick) => {
            const y = chart.yFor(tick);
            return <Line key={tick} x1={PAD.left} x2={PAD.left + chart.plotW} y1={y} y2={y} stroke="rgba(255,255,255,0.10)" />;
          })}
          <Path d={chart.line} fill="none" stroke={accent} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          {chart.usable.map((point, index) => <Circle key={point.validAt} cx={chart.xFor(index)} cy={chart.yFor(point.value)} r={2.8} fill="#e0f2fe" />)}
          <SvgText x={0} y={PAD.top + 4} fill="rgba(255,255,255,0.56)" fontSize={9}>{chart.high.toFixed(1)}</SvgText>
          <SvgText x={0} y={PAD.top + chart.plotH} fill="rgba(255,255,255,0.56)" fontSize={9}>{chart.low.toFixed(1)}</SvgText>
          {chart.usable.map((point, index) => <SvgText key={`time-${point.validAt}`} x={chart.xFor(index)} y={HEIGHT - 6} textAnchor="middle" fill="rgba(255,255,255,0.52)" fontSize={9}>{new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(point.validAt))}</SvgText>)}
        </Svg>
      ) : <Text style={styles.unavailable}>Not enough compatible forecast values for a chart.</Text>}
      <Text style={styles.caption}>Forecast valid time · {unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 3 },
  title: { color: 'rgba(248,250,252,0.93)', fontSize: 13, fontWeight: '900' },
  caption: { color: 'rgba(203,213,225,0.56)', fontSize: 9, fontWeight: '700' },
  unavailable: { color: 'rgba(203,213,225,0.64)', fontSize: 11, fontWeight: '700', paddingVertical: 14 },
});
