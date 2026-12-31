/** Explicit domains: a one-point percentage is never a fractional score. */
export type Score100 = number & { readonly __domain: 'score-0-100' };
export type Fraction01 = number & { readonly __domain: 'fraction-0-1' };
export type NumericValue =
  | { status: 'valid'; value: number }
  | { status: 'missing' | 'invalid'; value: null };

export function numericValue(raw: unknown): NumericValue {
  if (raw == null) return { status: 'missing', value: null };
  if (typeof raw !== 'number' && typeof raw !== 'string') return { status: 'invalid', value: null };
  if (typeof raw === 'string' && !raw.trim()) return { status: 'invalid', value: null };
  const value = Number(raw);
  return Number.isFinite(value) ? { status: 'valid', value } : { status: 'invalid', value: null };
}

export function finiteNumber(raw: unknown): number | null { return numericValue(raw).value; }
export function score100(raw: unknown): Score100 | null {
  const value = finiteNumber(raw);
  return value != null && value >= 0 && value <= 100 ? value as Score100 : null;
}
export function fraction01(raw: unknown): Fraction01 | null {
  const value = finiteNumber(raw);
  return value != null && value >= 0 && value <= 1 ? value as Fraction01 : null;
}
export function fractionToScore(value: Fraction01 | null): Score100 | null {
  return value == null ? null : score100(value * 100);
}

/** NWS quantitative observations declare units; forecast wind prose stays raw. */
export function nwsWindMps(raw: unknown): number | null {
  if (raw == null || typeof raw !== 'object') return null;
  const field = raw as { value?: unknown; unitCode?: unknown };
  const value = finiteNumber(field.value);
  if (value == null || value < 0) return null;
  switch (field.unitCode) {
    case 'wmoUnit:m_s-1': return value;
    case 'wmoUnit:km_h-1': return value / 3.6;
    case 'wmoUnit:kn': return value * 0.5144444444444445;
    case 'wmoUnit:mi_h-1': return value * 0.44704;
    default: return null;
  }
}

/** Required weather inputs for a usable observing recommendation. Optional
 * aerosol/site/moon assumptions remain disclosed parts, not measured seeing. */
export function skyMissingInputs(p: {
  cloudTotal: number | null; cloudLow: number | null; cloudMid: number | null; cloudHigh: number | null;
  precipitationMm?: number | null; weatherCode?: number | null;
  visibilityM: number | null; humidityPct: number | null; windMps: number | null; gustMps: number | null;
}) {
  const valid = (n: unknown, max = Infinity) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
  return [
    ['cloud forecast', valid(p.cloudTotal, 100) || (p.cloudTotal == null && [p.cloudLow, p.cloudMid, p.cloudHigh].every(n => valid(n, 100)))],
    ['visibility', valid(p.visibilityM)], ['humidity', valid(p.humidityPct, 100)],
    ['surface wind', valid(p.windMps)], ['gust forecast', valid(p.gustMps)],
    ['precipitation forecast', valid(p.precipitationMm) || (p.precipitationMm == null && valid(p.weatherCode, 99))],
  ].filter(([, available]) => !available).map(([label]) => String(label));
}
