import type { MarineForecastHour } from './marineForecastContract';

export type MarineWindowTimePreference = 'any' | 'daytime' | 'morning' | 'afternoon';

export type MarineWeatherWindowPreferences = {
  maxWindKts: number;
  maxWaveHeightM: number;
  minWavePeriodS: number;
  timePreference: MarineWindowTimePreference;
};

export const DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES: MarineWeatherWindowPreferences = {
  maxWindKts: 15,
  maxWaveHeightM: 1.2,
  minWavePeriodS: 8,
  timePreference: 'any',
};

export type MarineWeatherWindowAssessment = {
  validAt: string;
  status: 'lower_demand' | 'exceeds_preferences' | 'incomplete' | 'outside_time_preference';
  summary: string;
  contributors: string[];
  windWaveAngleDeg: number | null;
};

function angleDifference(first: number, second: number) {
  const raw = Math.abs(((first - second + 540) % 360) - 180);
  return Number.isFinite(raw) ? raw : null;
}

function matchesTimePreference(validAt: string, timezone: string | null, preference: MarineWindowTimePreference) {
  if (preference === 'any') return true;
  const date = new Date(validAt);
  if (Number.isNaN(date.getTime())) return false;
  let hour = date.getHours();
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone ?? undefined, hour: 'numeric', hourCycle: 'h23' }).formatToParts(date);
    hour = Number(parts.find((part) => part.type === 'hour')?.value ?? hour);
  } catch {
    // Local-device hour is a conservative fallback when a provider timezone is invalid.
  }
  if (preference === 'daytime') return hour >= 6 && hour < 18;
  if (preference === 'morning') return hour >= 6 && hour < 12;
  return hour >= 12 && hour < 18;
}

export function assessMarineWeatherWindow(
  hour: MarineForecastHour,
  preferences: MarineWeatherWindowPreferences,
  timezone: string | null,
): MarineWeatherWindowAssessment {
  if (!matchesTimePreference(hour.validAt, timezone, preferences.timePreference)) {
    return {
      validAt: hour.validAt,
      status: 'outside_time_preference',
      summary: 'Outside your selected time window.',
      contributors: [],
      windWaveAngleDeg: null,
    };
  }

  const required = [
    hour.wind.speedKts,
    hour.windGustKts,
    hour.wind.directionDeg,
    hour.totalWave.heightM,
    hour.totalWave.directionDeg,
    hour.primarySwell.periodS,
    hour.primarySwell.directionDeg,
  ];
  if (required.some((value) => value == null || !Number.isFinite(value))) {
    return {
      validAt: hour.validAt,
      status: 'incomplete',
      summary: 'Forecast details are incomplete for this interval.',
      contributors: ['Missing wind, gust, wave, period, or direction data is not treated as favorable.'],
      windWaveAngleDeg: null,
    };
  }

  const contributors: string[] = [];
  const windKts = hour.wind.speedKts as number;
  const gustKts = hour.windGustKts as number;
  const waveHeightM = hour.totalWave.heightM as number;
  const periodS = hour.primarySwell.periodS as number;
  if (windKts > preferences.maxWindKts) contributors.push(`Sustained wind ${Math.round(windKts)} kt exceeds your ${Math.round(preferences.maxWindKts)} kt preference.`);
  if (gustKts > preferences.maxWindKts) contributors.push(`Gusts reach ${Math.round(gustKts)} kt, above your selected wind preference.`);
  if (waveHeightM > preferences.maxWaveHeightM) contributors.push(`Wave height ${(waveHeightM * 3.28084).toFixed(1)} ft exceeds your ${(preferences.maxWaveHeightM * 3.28084).toFixed(1)} ft preference.`);
  if (periodS < preferences.minWavePeriodS) contributors.push(`Primary swell period ${periodS.toFixed(0)} s is shorter than your ${preferences.minWavePeriodS.toFixed(0)} s preference.`);

  const windWaveAngleDeg =
    hour.wind.directionDeg != null && hour.totalWave.directionDeg != null
      ? angleDifference(hour.wind.directionDeg, hour.totalWave.directionDeg)
      : null;
  if (windWaveAngleDeg != null && windWaveAngleDeg >= 135) contributors.push('Wind and dominant waves are opposed.');
  if (hour.oceanCurrent?.speedKts != null) contributors.push(`Current ${hour.oceanCurrent.speedKts.toFixed(1)} kt is available for context.`);
  else contributors.push('Current forecast is unavailable.');

  if (contributors.some((line) => /exceeds|above your|shorter than|opposed/.test(line))) {
    return { validAt: hour.validAt, status: 'exceeds_preferences', summary: 'Conditions exceed one or more selected preferences.', contributors, windWaveAngleDeg };
  }

  return {
    validAt: hour.validAt,
    status: 'lower_demand',
    summary: 'Lower forecast winds and seas for your selected preferences.',
    contributors: [`Wind ${Math.round(windKts)} kt, waves ${(waveHeightM * 3.28084).toFixed(1)} ft, and ${periodS.toFixed(0)} s primary swell are within your selected preferences.`, ...contributors],
    windWaveAngleDeg,
  };
}

export function assessMarineWeatherWindows(
  hours: MarineForecastHour[],
  preferences: MarineWeatherWindowPreferences,
  timezone: string | null,
) {
  return hours.map((hour) => assessMarineWeatherWindow(hour, preferences, timezone));
}
