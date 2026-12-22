import { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';

import type { TidePrediction, TideSeriesPoint } from '../../app/lib/nautical/types';

type Props = { series: TideSeriesPoint[]; events: TidePrediction[] };

const HEIGHT = 172;
const PAD = { left: 34, right: 12, top: 18, bottom: 30 };

export function TidePredictionChart({ series, events }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.max(250, screenWidth - 88);
  const model = useMemo(() => {
    if (series.length < 2) return null;
    const values = series.map((point) => point.height);
    const min = Math.floor(Math.min(...values) - 0.5);
    const max = Math.ceil(Math.max(...values) + 0.5);
    const span = Math.max(1, max - min);
    const start = Date.parse(series[0].time);
    const end = Date.parse(series[series.length - 1].time);
    const plotW = width - PAD.left - PAD.right;
    const plotH = HEIGHT - PAD.top - PAD.bottom;
    const xFor = (time: string) => PAD.left + ((Date.parse(time) - start) / Math.max(1, end - start)) * plotW;
    const yFor = (height: number) => PAD.top + (1 - (height - min) / span) * plotH;
    const line = series.map((point, index) => `${index ? 'L' : 'M'} ${xFor(point.time).toFixed(1)} ${yFor(point.height).toFixed(1)}`).join(' ');
    const area = `${line} L ${(PAD.left + plotW).toFixed(1)} ${(PAD.top + plotH).toFixed(1)} L ${PAD.left} ${(PAD.top + plotH).toFixed(1)} Z`;
    const visibleEvents = events
      .filter((event) => {
        const eventTime = Date.parse(event.time);
        return Number.isFinite(eventTime) && eventTime >= start && eventTime <= end;
      })
      .slice(0, 4);
    return { min, max, plotW, plotH, xFor, yFor, line, area, visibleEvents };
  }, [events, series, width]);

  if (!model) return <Text style={styles.unavailable}>Interval tide predictions are unavailable for this station.</Text>;

  return (
    <View>
      <Svg width={width} height={HEIGHT} accessibilityLabel="48-hour NOAA tide prediction chart">
        {[model.min, (model.min + model.max) / 2, model.max].map((value) => {
          const y = model.yFor(value);
          return <Line key={value} x1={PAD.left} x2={PAD.left + model.plotW} y1={y} y2={y} stroke="rgba(186,230,253,0.16)" />;
        })}
        <Path d={model.area} fill="rgba(34,211,238,0.15)" />
        <Path d={model.line} fill="none" stroke="#67E8F9" strokeWidth={2.6} />
        <SvgText x={2} y={PAD.top + 4} fill="rgba(226,232,240,0.72)" fontSize={10}>{model.max.toFixed(0)} ft</SvgText>
        <SvgText x={2} y={PAD.top + model.plotH} fill="rgba(226,232,240,0.72)" fontSize={10}>{model.min.toFixed(0)} ft</SvgText>
        {model.visibleEvents.map((event) => (
          <SvgText key={`${event.time}-${event.type}`} x={model.xFor(event.time)} y={model.yFor(event.height) - 8} textAnchor="middle" fill="#E2E8F0" fontSize={10}>
            {`${event.type === 'H' ? 'H' : 'L'} ${event.height.toFixed(1)}`}
          </SvgText>
        ))}
      </Svg>
      <View style={styles.axis}><Text style={styles.axisText}>{new Date(series[0].time).toLocaleDateString([], { weekday: 'short', hour: 'numeric' })}</Text><Text style={styles.axisText}>{new Date(series[series.length - 1].time).toLocaleDateString([], { weekday: 'short', hour: 'numeric' })}</Text></View>
      <Text style={styles.note}>48-hour NOAA interval predictions · MLLW</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  unavailable: { color: 'rgba(226,232,240,0.68)', fontSize: 13, lineHeight: 19 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: PAD.left, marginTop: -3 },
  axisText: { color: 'rgba(226,232,240,0.62)', fontSize: 10 },
  note: { color: 'rgba(186,230,253,0.72)', fontSize: 11, marginTop: 8 },
});
