import { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { Card } from '../layout/Card';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';
import type { MarineForecastContract } from '../../app/lib/nautical/marineForecastContract';

type Props = { forecast: MarineForecastContract };

const M_TO_FT = 3.28084;
const CHART_HEIGHT = 176;
const PAD = { left: 28, right: 12, top: 22, bottom: 30 };

function dayLabel(time: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(new Date(time));
}

function forecastLead(forecast: MarineForecastContract) {
  const values = forecast.hours.map((hour) => hour.totalWave.heightM).filter((value): value is number => value != null);
  if (values.length < 2) return 'Forecast trend unavailable';
  const lowest = Math.min(...values);
  const first = values[0];
  const last = values.at(-1) ?? first;
  if (lowest < first && last > lowest) return `Seas ease, then build late in the period`;
  if (last > first) return 'Seas build through the outlook';
  if (last < first) return 'Seas gradually ease through the outlook';
  return `Seas hold near ${Math.round(first * M_TO_FT)} ft through the outlook`;
}

function WaveTrendChart({ forecast }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const chart = useMemo(() => {
    const points = forecast.hours.filter((hour) => hour.totalWave.heightM != null);
    if (points.length < 2) return null;
    const width = Math.max(268, screenWidth - 84);
    const values = points.map((point) => point.totalWave.heightM as number);
    const min = Math.max(0, Math.floor(Math.min(...values) * M_TO_FT) - 1);
    const max = Math.ceil(Math.max(...values) * M_TO_FT) + 1;
    const span = Math.max(1, max - min);
    const plotW = width - PAD.left - PAD.right;
    const plotH = CHART_HEIGHT - PAD.top - PAD.bottom;
    const xFor = (index: number) => PAD.left + (index / (points.length - 1)) * plotW;
    const yFor = (heightM: number) => PAD.top + (1 - (heightM * M_TO_FT - min) / span) * plotH;
    const line = points.map((point, index) => `${index ? 'L' : 'M'} ${xFor(index).toFixed(1)} ${yFor(point.totalWave.heightM as number).toFixed(1)}`).join(' ');
    const area = `${line} L ${PAD.left + plotW} ${PAD.top + plotH} L ${PAD.left} ${PAD.top + plotH} Z`;
    return { width, points, min, max, plotW, plotH, xFor, yFor, line, area };
  }, [forecast.hours, screenWidth]);

  if (!chart) return <Text style={styles.unavailable}>Fixture trend is unavailable.</Text>;

  return <View>
    <Svg width={chart.width} height={CHART_HEIGHT} accessibilityLabel="Seven-day total wave height preview chart">
      {[chart.min, (chart.min + chart.max) / 2, chart.max].map((tick) => {
        const y = PAD.top + (1 - (tick - chart.min) / Math.max(1, chart.max - chart.min)) * chart.plotH;
        return <Line key={tick} x1={PAD.left} x2={PAD.left + chart.plotW} y1={y} y2={y} stroke="rgba(255,255,255,0.10)" />;
      })}
      <Path d={chart.area} fill="rgba(34,211,238,0.15)" />
      <Path d={chart.line} fill="none" stroke="#67E8F9" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <SvgText x={0} y={PAD.top + 4} fill="rgba(255,255,255,0.55)" fontSize={10}>{chart.max} ft</SvgText>
      <SvgText x={0} y={PAD.top + chart.plotH} fill="rgba(255,255,255,0.55)" fontSize={10}>{chart.min} ft</SvgText>
      {chart.points.map((point, index) => {
        const x = chart.xFor(index);
        const y = chart.yFor(point.totalWave.heightM as number);
        return <Circle key={`point-${point.validAt}`} cx={x} cy={y} r={3.5} fill="#BAE6FD" />;
      })}
      {chart.points.map((point, index) => (
        <SvgText key={`label-${point.validAt}`} x={chart.xFor(index)} y={CHART_HEIGHT - 8} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize={10}>
          {dayLabel(point.validAt)}
        </SvgText>
      ))}
    </Svg>
    <Text style={styles.chartCaption}>Total significant wave height · fixture timeline</Text>
  </View>;
}

function ComponentPanel({ label, value, detail, accent }: { label: string; value: string; detail: string; accent: string }) {
  const { chrome } = useAppChrome();
  return <View style={[styles.componentPanel, { backgroundColor: chrome.card, borderColor: chrome.border }]}>
    <Text style={[styles.componentLabel, { color: accent }]}>{label}</Text>
    <Text style={styles.componentValue}>{value}</Text>
    <Text style={styles.componentDetail}>{detail}</Text>
  </View>;
}

export function MarineOutlookPreview({ forecast }: Props) {
  const { chrome } = useAppChrome();
  const first = forecast.hours[0];
  if (!first) return null;
  const swellFt = first.primarySwell.heightM == null ? '--' : `${(first.primarySwell.heightM * M_TO_FT).toFixed(1)} ft`;
  const windWaveFt = first.windWave.heightM == null ? '--' : `${(first.windWave.heightM * M_TO_FT).toFixed(1)} ft`;

  return <Card style={styles.card}>
    <View style={styles.headerRow}>
      <View><Text style={styles.eyebrow}>MARINE OUTLOOK</Text><Text style={styles.title}>Seven-day preview</Text></View>
      <View style={[styles.fixturePill, { backgroundColor: chrome.pill, borderColor: chrome.border }]}><Text style={styles.fixturePillText}>FIXTURE DATA</Text></View>
    </View>
    <Text style={styles.location}>Southern California test waters · not your selected location</Text>
    <View style={[styles.leadPanel, { backgroundColor: chrome.card, borderColor: chrome.border }]}>
      <Text style={styles.leadLabel}>CONDITIONS TREND</Text>
      <Text style={styles.leadTitle}>{forecastLead(forecast)}</Text>
      <Text style={styles.leadCopy}>This design preview uses local fixture data only. Live model and buoy data are not connected here.</Text>
    </View>
    <View style={styles.daysRow}>
      {forecast.hours.slice(0, 3).map((hour) => <View key={hour.validAt} style={[styles.dayTile, { backgroundColor: chrome.card, borderColor: chrome.border }]}>
        <Text style={styles.dayLabel}>{dayLabel(hour.validAt)}</Text>
        <Text style={styles.dayValue}>{hour.totalWave.heightM == null ? '--' : `${(hour.totalWave.heightM * M_TO_FT).toFixed(1)} ft`}</Text>
        <Text style={styles.dayWind}>{hour.wind.speedKts == null ? '--' : `${Math.round(hour.wind.speedKts)} kt`}</Text>
      </View>)}
    </View>
    <Text style={styles.chartTitle}>Seven-day wave trend</Text>
    <WaveTrendChart forecast={forecast} />
    <View style={styles.componentsRow}>
      <ComponentPanel label="PRIMARY SWELL" value={swellFt} detail={`${first.primarySwell.directionDeg ?? '--'}° · ${first.primarySwell.periodS ?? '--'} sec`} accent="#67E8F9" />
      <ComponentPanel label="WIND WAVES" value={windWaveFt} detail={`${first.windWave.directionDeg ?? '--'}° · ${first.windWave.periodS ?? '--'} sec`} accent="#FBBF24" />
    </View>
    <Text style={styles.meta}>Grid {forecast.quality.gridDisplacementKm?.toFixed(1) ?? '--'} km from test point · Components remain separate</Text>
  </Card>;
}

const styles = StyleSheet.create({
  card: { marginTop: 20, marginBottom: 20 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  eyebrow: { color: '#67E8F9', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginTop: 3 },
  fixturePill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  fixturePillText: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  location: { color: 'rgba(255,255,255,0.60)', fontSize: 12, marginTop: 5 },
  leadPanel: { borderWidth: 1, borderRadius: 14, marginTop: 16, padding: 14 },
  leadLabel: { color: 'rgba(255,255,255,0.60)', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  leadTitle: { color: '#F8FAFC', fontSize: 19, fontWeight: '800', lineHeight: 25, marginTop: 5 },
  leadCopy: { color: 'rgba(255,255,255,0.70)', fontSize: 13, lineHeight: 18, marginTop: 7 },
  daysRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  dayTile: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 10 },
  dayLabel: { color: 'rgba(255,255,255,0.62)', fontSize: 11, fontWeight: '800' },
  dayValue: { color: '#67E8F9', fontSize: 17, fontWeight: '800', marginTop: 5 },
  dayWind: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '700', marginTop: 3 },
  chartTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800', marginTop: 20, marginBottom: 4 },
  chartCaption: { color: 'rgba(255,255,255,0.57)', fontSize: 11, marginTop: 2 },
  componentsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  componentPanel: { flex: 1, borderWidth: 1, borderRadius: 13, padding: 12 },
  componentLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  componentValue: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginTop: 7 },
  componentDetail: { color: 'rgba(255,255,255,0.70)', fontSize: 12, fontWeight: '700', marginTop: 4 },
  meta: { color: 'rgba(255,255,255,0.54)', fontSize: 11, lineHeight: 16, marginTop: 14 },
  unavailable: { color: 'rgba(255,255,255,0.62)', fontSize: 13 },
});
