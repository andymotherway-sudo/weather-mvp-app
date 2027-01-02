export type ChartPhase = 'daylight' | 'night' | 'twilight' | 'true-dark';

export function snapHourIndex(offset: number, labelWidth: number, columnWidth: number, count: number) {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round((offset - labelWidth) / columnWidth)));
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
