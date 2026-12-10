import { NativeModules, Platform } from 'react-native';

export type NativeAviationAirport = {
  station: string;
  name: string;
  lat?: number;
  lon?: number;
  savedAt: number;
};

export type NativeAviationRoute = {
  title: string;
  category: string;
  summary: string;
  hazards: string;
  altitudeFt: number;
  departureIso: string;
  flightCategory?: string;
  counts: Record<string, number>;
  savedAt: number;
};

type NativeWidgetStateModule = {
  updateAviationAirport?: (airport: NativeAviationAirport) => Promise<boolean>;
  updateAviationRoute?: (route: NativeAviationRoute) => Promise<boolean>;
};

const nativeWidgetState = NativeModules.OmniwxWidgetState as NativeWidgetStateModule | undefined;

// Keep aviation pins in native atomic storage. Launcher widgets run in a
// separate process and must not depend on AsyncStorage's SQLite schema.
export async function syncNativeAviationAirport(airport: NativeAviationAirport) {
  if (Platform.OS !== 'android') return false;
  try {
    return (await nativeWidgetState?.updateAviationAirport?.(airport)) ?? false;
  } catch {
    return false;
  }
}

export async function syncNativeAviationRoute(route: NativeAviationRoute) {
  if (Platform.OS !== 'android') return false;
  try {
    return (await nativeWidgetState?.updateAviationRoute?.(route)) ?? false;
  } catch {
    return false;
  }
}
