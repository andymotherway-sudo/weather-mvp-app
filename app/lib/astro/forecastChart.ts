export type ChartPhase = 'daylight' | 'night' | 'twilight' | 'true-dark';

/** Convert the ScrollView content offset to the data column nearest the viewport.
 * The date/row label is part of the content, so it must not participate in the
 * snap origin. Keeping one origin here avoids the old label-width subtraction
 * mismatch between taps and native scrolling.
 */
export function snapHourIndex(offset: number, columnWidth: number, count: number) {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offset / columnWidth)));
}

export function chartOffsetForHour(index: number, columnWidth: number, count: number) {
  return Math.max(0, Math.min(Math.max(0, count - 1) * columnWidth, index * columnWidth));
}

export function preserveSelectedIndex(times: string[], selectedTimestamp: string | null | undefined, fallbackIndex: number) {
  if (!times.length) return 0;
  const preserved = selectedTimestamp ? times.indexOf(selectedTimestamp) : -1;
  return Math.max(0, Math.min(times.length - 1, preserved >= 0 ? preserved : fallbackIndex));
}

export function chartPhase(hour: { isNight: boolean; isTrueDark: boolean; isCivilTwilight: boolean; isNauticalTwilight: boolean; isAstronomicalTwilight: boolean }): ChartPhase {
  if (hour.isTrueDark) return 'true-dark';
  if (hour.isNight && !hour.isCivilTwilight && !hour.isNauticalTwilight && !hour.isAstronomicalTwilight) return 'night';
  if (hour.isCivilTwilight || hour.isNauticalTwilight || hour.isAstronomicalTwilight) return 'twilight';
  return 'daylight';
}

export function bestWindowContains(time: string, start?: string | null, end?: string | null) {
  const value = Date.parse(time);
  const from = start ? Date.parse(start) : NaN;
  const to = end ? Date.parse(end) : NaN;
  return Number.isFinite(value) && Number.isFinite(from) && Number.isFinite(to) && value >= from && value < to;
}
