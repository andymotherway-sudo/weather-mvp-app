import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Line,
  Path,
  Polyline,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import type { AstroHourRow } from '../../app/lib/astro/locationAstro';
import { useAppChrome } from '../../app/lib/theme/useAppChrome';

type Props = {
  hours: AstroHourRow[];
  title?: string;
};

function scoreColor(score: number | null) {
  if (score == null) return '#94A3B8';
  if (score >= 85) return '#22C55E';
  if (score >= 70) return '#84CC16';
  if (score >= 55) return '#FACC15';
  if (score >= 35) return '#FB923C';
  return '#EF4444';
}

function hourVisualOpacity(hour: AstroHourRow) {
  if (hour.isNight || hour.isTrueDark) return 0.94;
  return 0.22;
}

function backgroundFillForHour(hour: AstroHourRow) {
  if (hour.isNight || hour.isTrueDark) return 'rgba(30,41,86,0.28)';
  return 'rgba(100,116,139,0.08)';
}

function lineTickColorForHour(hour: AstroHourRow) {
  if (hour.isNight || hour.isTrueDark) return 'rgba(191,219,254,0.24)';
  return 'rgba(226,232,240,0.18)';
}

function hourLabel(hour: AstroHourRow, index: number, total: number) {
  const shouldShow =
    total <= 16 ||
    index === 0 ||
    index === total - 1 ||
    index % 2 === 0;

  return shouldShow ? hour.timeLabel : '';
}

function dateKeyFromIso(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})[T\s]/);
  return match ? match[1] : value.slice(0, 10);
}

function dayLabelFromIso(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function SkyScoreChart({
  hours,
  title,
}: Props) {
  const { chrome } = useAppChrome();
  const chart = useMemo(() => {
    if (!hours.length) return null;

    const is72h = hours.length > 18;
    const colW = is72h ? 34 : 44;
    const width = Math.max(320, hours.length * colW);
    const height = 206;
    const padL = 30;
    const padR = 16;
    const padT = 18;
    const padB = 38;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const stepX = hours.length <= 1 ? 0 : plotW / (hours.length - 1);

    const xFor = (i: number) =>
      padL + (hours.length <= 1 ? plotW / 2 : (i / (hours.length - 1)) * plotW);

    const yFor = (score: number | null) => padT + (1 - (score ?? 0) / 100) * plotH;

    const linePoints = hours.map((h, i) => h.score == null ? '' : ((i === 0 || hours[i - 1].score == null) ? 'M ' : 'L ') + xFor(i) + ' ' + yFor(h.score)).join(' ');
    const areaPath = '';
    const best = hours.filter(h => h.score != null).sort((a, b) => b.score! - a.score!)[0];
    const bestIndex = hours.findIndex((h) => h.time === best?.time);
    const dayMarkers = hours
      .map((h, i) => ({
        i,
        time: h.time,
        dayKey: dateKeyFromIso(h.time),
      }))
      .filter((entry, i, arr) => i === 0 || entry.dayKey !== arr[i - 1].dayKey)
      .map((entry) => ({
        ...entry,
        x: xFor(entry.i),
        label: dayLabelFromIso(entry.time),
      }));

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      stepX,
      xFor,
      yFor,
      linePoints,
      areaPath,
      best,
      bestIndex,
      dayMarkers,
      is72h,
    };
  }, [hours]);

  if (!chart || !hours.length) return null;

  const effectiveTitle = title ?? `Sky Score Trend (${hours.length}h)`;

  return (
    <View style={[styles.card, { backgroundColor: chrome.cardStrong, borderColor: chrome.border }]}>
      <Text style={styles.title}>{effectiveTitle}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Svg width={chart.width} height={chart.height}>
          <Rect
            x={0}
            y={0}
            width={chart.width}
            height={chart.height}
            fill="transparent"
          />

          {hours.map((h, i) => {
            const x = chart.xFor(i);
            const left =
              i === 0 ? chart.padL : x - chart.stepX / 2;
            const right =
              i === hours.length - 1
                ? chart.width - chart.padR
                : x + chart.stepX / 2;

            return (
              <Rect
                key={`bg-${h.time}`}
                x={left}
                y={chart.padT}
                width={Math.max(0, right - left)}
                height={chart.plotH}
                fill={backgroundFillForHour(h)}
              />
            );
          })}

          {[0, 25, 50, 75, 100].map((tick) => {
            const y = chart.yFor(tick);
            return (
              <React.Fragment key={tick}>
                <Line
                  x1={chart.padL}
                  y1={y}
                  x2={chart.width - chart.padR}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={1}
                />
                <SvgText
                  x={4}
                  y={y + 4}
                  fill="rgba(255,255,255,0.45)"
                  fontSize="10"
                >
                  {tick}
                </SvgText>
              </React.Fragment>
            );
          })}

          {chart.dayMarkers.map((marker, idx) => (
            <React.Fragment key={`day-marker-${marker.dayKey}`}>
              {idx > 0 ? (
                <Line
                  x1={marker.x}
                  y1={chart.padT}
                  x2={marker.x}
                  y2={chart.padT + chart.plotH}
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth={1.5}
                />
              ) : null}
              <Rect
                x={Math.max(chart.padL + 2, marker.x - 28)}
                y={2}
                width={56}
                height={14}
                rx={7}
                fill="rgba(15,23,42,0.72)"
              />
              <SvgText
                x={Math.max(chart.padL + 30, marker.x)}
                y={12}
                fill="rgba(255,255,255,0.72)"
                fontSize="9"
                fontWeight="700"
                textAnchor="middle"
              >
                {marker.label}
              </SvgText>
            </React.Fragment>
          ))}

          <Path d={chart.areaPath} fill="rgba(59,130,246,0.10)" />
          <Path
            d={chart.linePoints}
            fill="none"
            stroke="#60A5FA"
            strokeWidth={3}
          />

          {hours.map((h, i) => {
            const x = chart.xFor(i);
            const y = chart.yFor(h.score);
            if (h.score == null) return null;
            const isBest = i === chart.bestIndex;
            const fill = isBest ? '#FBBF24' : scoreColor(h.score);
            const opacity = hourVisualOpacity(h);

            return (
              <React.Fragment key={h.time}>
                <Line
                  x1={x}
                  y1={chart.padT + chart.plotH}
                  x2={x}
                  y2={chart.padT + chart.plotH + 6}
                  stroke={lineTickColorForHour(h)}
                  strokeWidth={1}
                />
                {!!hourLabel(h, i, hours.length) && (
                  <SvgText
                    x={x - 9}
                    y={chart.height - 10}
                    fill={`rgba(255,255,255,${0.30 + opacity * 0.35})`}
                    fontSize="10"
                  >
                    {hourLabel(h, i, hours.length)}
                  </SvgText>
                )}
                <Rect
                  x={x - (isBest ? 4 : 3)}
                  y={y - (isBest ? 4 : 3)}
                  width={isBest ? 8 : 6}
                  height={isBest ? 8 : 6}
                  rx={999}
                  ry={999}
                  fill={fill}
                  opacity={opacity}
                />
              </React.Fragment>
            );
          })}
        </Svg>
      </ScrollView>

      <Text style={styles.caption}>
        Peak {chart.best?.score ?? '—'} at {chart.best?.timeLabel ?? 'Unavailable'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    paddingVertical: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  caption: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 8,
    paddingHorizontal: 16,
  },
});
