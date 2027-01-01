import type { AstroHourRow, LocationAstroForecast } from './locationAstro';

export type DewRiskLevel = 'low' | 'moderate' | 'high' | 'very-high' | 'insufficient';
export type WindStability = 'favorable' | 'minor-vibration' | 'increasing-risk' | 'significant-concern' | 'insufficient';

export type DewAssessment = {
  level: DewRiskLevel;
  spreadC: number | null;
  frostPotential: boolean | null;
  increasesAfter: string | null;
  guidance: string | null;
};

export type WindAssessment = {
  condition: WindStability;
  sustainedMps: number | null;
  gustMps: number | null;
  variabilityMps: number | null;
  increasing: boolean | null;
  guidance: string | null;
};

export type TemperatureOutlook = {
  startC: number | null;
  peakC: number | null;
  endC: number | null;
  minimumC: number | null;
  changeC: number | null;
  rapidCooling: boolean;
  freezingCrossing: boolean;
  availableHours: number;
};

export type PracticalWindow = {
  start: string;
  end: string;
  durationHours: number;
  reason?: string;
} | null;

export type PracticalWindowOptions = {
  minimumHours?: number;
  maxSustainedMps?: number;
  maxGustMps?: number;
  allowDaylight?: boolean;
};

export function formatTemperatureDelta(changeC: number | null, units: 'imperial' | 'metric' = 'imperial'): string {
  if (changeC == null || !Number.isFinite(changeC)) return 'Insufficient data';
  const magnitude = units === 'imperial' ? Math.abs(changeC) * 9 / 5 : Math.abs(changeC);
  return `${changeC <= 0 ? 'Falls' : 'Rises'} ${magnitude.toFixed(0)}°${units === 'imperial' ? 'F' : 'C'}`;
}

export type ObservingPeriod = {
  hours: AstroHourRow[];
  dew: DewAssessment;
  wind: WindAssessment;
  temperature: TemperatureOutlook;
};

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function assessDewRisk(row: Pick<AstroHourRow, 'temperatureC' | 'dewPointC' | 'humidityPct' | 'cloudTotal' | 'windMps' | 'gustMps' | 'precipitationMm'>): DewAssessment {
  const temp = row.temperatureC;
  const dew = row.dewPointC;
  const spread = finite(temp) && finite(dew) ? temp - dew : null;
  if (spread == null && row.humidityPct == null) return { level: 'insufficient', spreadC: null, frostPotential: null, increasesAfter: null, guidance: null };
  const rh = finite(row.humidityPct) ? row.humidityPct : null;
  let level: DewRiskLevel = spread != null && spread <= 1.5 ? 'very-high' : spread != null && spread <= 3 ? 'high' : spread != null && spread <= 5 ? 'moderate' : rh != null && rh >= 90 ? 'high' : 'low';
  const clear = row.cloudTotal != null && row.cloudTotal <= 35;
  const calm = row.windMps != null && row.windMps <= 3 && (row.gustMps == null || row.gustMps <= 5);
  if (clear && calm && (level === 'moderate' || level === 'high')) level = level === 'moderate' ? 'high' : 'very-high';
  const frostPotential = finite(temp) ? temp <= 0 && (spread == null || spread <= 3) : null;
  return {
    level,
    spreadC: spread,
    frostPotential,
    increasesAfter: null,
    guidance: level === 'very-high' ? (frostPotential ? 'Frost is possible; protect exposed optics.' : 'Use a dew shield and be ready for a dew heater.') : level === 'high' ? 'A dew shield is advisable; monitor exposed optics.' : null,
  };
}

export function assessWindStability(rows: Array<Pick<AstroHourRow, 'windMps' | 'gustMps'>>): WindAssessment {
  const winds = rows.map((r) => r.windMps).filter(finite);
  const gusts = rows.map((r) => r.gustMps).filter(finite);
  if (!winds.length && !gusts.length) return { condition: 'insufficient', sustainedMps: null, gustMps: null, variabilityMps: null, increasing: null, guidance: null };
  const sustainedMps = winds.length ? Math.max(...winds) : null;
  const gustMps = gusts.length ? Math.max(...gusts) : null;
  const variabilityMps = winds.length > 1 ? Math.max(...winds) - Math.min(...winds) : null;
  const increasing = winds.length >= 2 ? winds[winds.length - 1] > winds[0] + 1 : null;
  // Sustained wind and gust thresholds are separate. A 12 m/s gust is not
  // equivalent to a 12 m/s sustained flow; long-exposure concern begins at
  // 12 m/s sustained or 15 m/s gust, while lower values are reported as risk.
  const condition: WindStability = (sustainedMps != null && sustainedMps >= 12) || (gustMps != null && gustMps >= 15)
    ? 'significant-concern'
    : increasing || (sustainedMps != null && sustainedMps >= 8) || (gustMps != null && gustMps >= 10)
      ? 'increasing-risk'
      : (sustainedMps != null && sustainedMps >= 5) || (gustMps != null && gustMps >= 7)
        ? 'minor-vibration' : 'favorable';
  return { condition, sustainedMps, gustMps, variabilityMps, increasing, guidance: condition === 'significant-concern' ? 'Expect substantial vibration risk for long exposures.' : condition === 'increasing-risk' ? 'Gusts or increasing wind may affect long exposures.' : condition === 'minor-vibration' ? 'Minor vibration potential for sensitive equipment.' : null };
}

function insufficientDew(): DewAssessment {
  return { level: 'insufficient', spreadC: null, frostPotential: null, increasesAfter: null, guidance: null };
}

/** Summarize condensation over the requested period, rather than its first hour. */
export function summarizeDewRisk(rows: AstroHourRow[]): DewAssessment {
  if (!rows.length) return insufficientDew();
  const assessments = rows.map(assessDewRisk);
  const rank: Record<DewRiskLevel, number> = { insufficient: -1, low: 0, moderate: 1, high: 2, 'very-high': 3 };
  const worst = assessments.reduce((a, b) => rank[b.level] > rank[a.level] ? b : a, assessments[0]);
  const firstHigh = assessments.findIndex((d) => d.level === 'high' || d.level === 'very-high');
  return {
    ...worst,
    increasesAfter: firstHigh > 0 ? rows[firstHigh].time : null,
  };
}

export function summarizeTemperature(rows: Array<Pick<AstroHourRow, 'temperatureC' | 'time'>>): TemperatureOutlook {
  const values = rows.map((r) => r.temperatureC).filter(finite);
  const first = values[0] ?? null;
  const last = values.length ? values[values.length - 1] : null;
  const minimumC = values.length ? Math.min(...values) : null;
  const rapidCooling = values.some((v, i) => i > 0 && values[i - 1] - v >= 3);
  const freezingCrossing = values.some((v, i) => i > 0 && ((values[i - 1] > 0 && v <= 0) || (values[i - 1] <= 0 && v > 0)));
  return { startC: first, peakC: values.length ? Math.max(...values) : null, endC: last, minimumC, changeC: first != null && last != null ? last - first : null, rapidCooling, freezingCrossing, availableHours: values.length };
}

function contiguous(rows: AstroHourRow[]): AstroHourRow[][] {
  const groups: AstroHourRow[][] = [];
  for (const row of rows) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    const adjacent = previous && Date.parse(row.time) - Date.parse(previous.time) <= 90 * 60 * 1000;
    if (group && adjacent) group.push(row); else groups.push([row]);
  }
  return groups;
}

function endOfHourlyInterval(value: string): string {
  // Preserve provider wall-clock timestamps without shifting them to UTC.
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (match) {
      const next = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0)) + 60 * 60 * 1000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}T${pad(next.getUTCHours())}:${pad(next.getUTCMinutes())}`;
    }
  }
  return new Date(Date.parse(value) + 60 * 60 * 1000).toISOString();
}

export function selectPracticalWindow(hours: AstroHourRow[], options: PracticalWindowOptions = {}): PracticalWindow {
  const minimumHours = options.minimumHours ?? 2;
  const maxSustained = options.maxSustainedMps ?? 12;
  const maxGust = options.maxGustMps ?? 15;
  const candidates = hours.filter((hour) => hour.score != null && hour.precipitationMm != null && hour.precipitationMm <= 0 && hour.windMps != null && hour.gustMps != null
    && (options.allowDaylight || hour.isNight !== false) && assessDewRisk(hour).level !== 'very-high'
    && hour.windMps <= maxSustained && hour.gustMps <= maxGust);
  const groups = contiguous(candidates).filter((group) => group.length >= minimumHours);
  const best = groups.sort((a, b) => b.reduce((s, h) => s + (h.score ?? 0), 0) - a.reduce((s, h) => s + (h.score ?? 0), 0))[0];
  if (!best) return null;
  const final = best.at(-1)!;
  const next = endOfHourlyInterval(final.time);
  return { start: best[0].time, end: next, durationHours: best.length, reason: 'Continuous hours with usable sky, dry conditions, wind and equipment-condensation inputs.' };
}

export function buildObservingOutlook(hours: AstroHourRow[]): string[] {
  const findings: string[] = [];
  if (!hours.length) return findings;
  const dew = summarizeDewRisk(hours);
  const firstHigh = dew.increasesAfter ? hours.findIndex((h) => h.time === dew.increasesAfter) : -1;
  if (firstHigh > 0) findings.push(`Dew risk increases after ${hours[firstHigh].time.slice(11, 16)}.`);
  const wind = assessWindStability(hours);
  if (wind.condition === 'increasing-risk' || wind.condition === 'significant-concern') findings.push('Gusty or increasing wind may affect long exposures.');
  const temp = summarizeTemperature(hours);
  if (temp.changeC != null && Math.abs(temp.changeC) >= 5) findings.push(`Temperatures change approximately ${Math.round(Math.abs(temp.changeC))}° during the observing window.`);
  if (temp.freezingCrossing) findings.push('The forecast crosses the freezing threshold; frost protection may be needed.');
  return findings.slice(0, 3);
}

function periodFor(hours: AstroHourRow[]): ObservingPeriod {
  return { hours, dew: summarizeDewRisk(hours), wind: assessWindStability(hours), temperature: summarizeTemperature(hours) };
}

/**
 * Build general and selected-period conditions. `selectedWindow` is intentionally
 * nullable: null means the profile has no eligible session and must not fall back
 * to the generic practical window.
 */
export function buildObservingConditions(forecast: LocationAstroForecast, selectedWindow?: PracticalWindow) {
  const hours = forecast.tonightHours;
  const practicalWindow = selectPracticalWindow(hours);
  const selected = selectedWindow === undefined ? practicalWindow : selectedWindow;
  const inWindow = selected ? hours.filter((hour) => Date.parse(hour.time) >= Date.parse(selected.start) && Date.parse(hour.time) < Date.parse(selected.end)) : [];
  const outside = selected ? hours.filter((hour) => !inWindow.includes(hour)) : hours;
  const session = periodFor(inWindow);
  const overnight = periodFor(outside);
  return {
    astronomicalWindow: forecast.bestStartTime && forecast.bestEndTime ? { start: forecast.bestStartTime, end: forecast.bestEndTime } : null,
    practicalWindow,
    selectedWindow: selected,
    session,
    overnight,
    // Backward-compatible aliases now refer to the selected session.
    dew: session.dew,
    wind: session.wind,
    temperature: session.temperature,
    outlook: buildObservingOutlook(inWindow),
    overnightOutlook: buildObservingOutlook(outside),
  };
}
