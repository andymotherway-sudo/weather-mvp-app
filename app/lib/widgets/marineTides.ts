import { NativeModules, Platform } from 'react-native';

export type NativeTideStation = {
  id: string;
  name: string;
  enabled: boolean;
};

type NativeWidgetStateModule = {
  updateMarineTideStation?: (station: NativeTideStation) => Promise<boolean>;
};

const nativeWidgetState = NativeModules.OmniwxWidgetState as NativeWidgetStateModule | undefined;

// Widgets run outside React Native, so mirror the user-selected tide station
// when Nautical changes rather than guessing from the land-weather location.
export function syncNativeMarineTideStation(station: NativeTideStation) {
  if (Platform.OS !== 'android') return;
  nativeWidgetState?.updateMarineTideStation?.(station).catch(() => {});
}
