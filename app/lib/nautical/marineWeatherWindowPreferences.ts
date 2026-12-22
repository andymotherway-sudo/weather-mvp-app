import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES,
  type MarineWeatherWindowPreferences,
} from './marineWeatherWindow';

const STORAGE_KEY = 'omniwx:nautical:weather-window-preferences:v1';

export async function loadMarineWeatherWindowPreferences(): Promise<MarineWeatherWindowPreferences> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<MarineWeatherWindowPreferences>;
    return {
      maxWindKts: Number.isFinite(parsed.maxWindKts) ? Math.max(1, Math.min(80, Number(parsed.maxWindKts))) : DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES.maxWindKts,
      maxWaveHeightM: Number.isFinite(parsed.maxWaveHeightM) ? Math.max(0.1, Math.min(15, Number(parsed.maxWaveHeightM))) : DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES.maxWaveHeightM,
      minWavePeriodS: Number.isFinite(parsed.minWavePeriodS) ? Math.max(1, Math.min(30, Number(parsed.minWavePeriodS))) : DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES.minWavePeriodS,
      timePreference: parsed.timePreference === 'daytime' || parsed.timePreference === 'morning' || parsed.timePreference === 'afternoon' ? parsed.timePreference : 'any',
    };
  } catch {
    return DEFAULT_MARINE_WEATHER_WINDOW_PREFERENCES;
  }
}

export function saveMarineWeatherWindowPreferences(preferences: MarineWeatherWindowPreferences) {
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(preferences)).catch(() => undefined);
}
