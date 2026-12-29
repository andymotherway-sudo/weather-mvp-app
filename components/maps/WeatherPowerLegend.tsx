import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Text, View } from 'react-native';
import type { WeatherPowerScale } from '../../app/lib/maps/radar/weatherPowerScales';

export function WeatherPowerLegend({ scale }: { scale: WeatherPowerScale }) {
  const min = scale.stops[0][0];
  const max = scale.stops[scale.stops.length - 1][0];
  const colors = scale.stops.map((stop) => stop[1]) as [string, string, ...string[]];
  const locations = scale.stops.map((stop) => (stop[0] - min) / (max - min)) as [number, number, ...number[]];
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${scale.title}. ${scale.detail}. Scale ${min} to ${max} ${scale.units}. Data: WeatherPower.`}>
      <Text style={{ color: 'white', fontWeight: '900', fontSize: 12 }}>{scale.title}</Text>
      <LinearGradient
        colors={colors}
        locations={locations}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ height: 18, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {scale.ticks.map((value) => (
          <Text key={value} style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: '800' }}>{value} {scale.units}</Text>
        ))}
      </View>
      <Text style={{ color: 'rgba(255,255,255,0.68)', fontSize: 10 }}>{scale.detail}</Text>
    </View>
  );
}
