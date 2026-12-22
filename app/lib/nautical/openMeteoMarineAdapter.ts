import type {
  MarineForecastContract,
  MarineForecastHour,
  MarineVector,
  MarineWaveComponent,
} from './marineForecastContract';

type NumericArray = (number | null | undefined)[];

export type OpenMeteoMarinePayload = {
  latitude?: number;
  longitude?: number;
  timezone?: string;
  /** Offset for local hourly timestamps when the provider is queried with timezone=auto. */
  utc_offset_seconds?: number;
  hourly?: {
    time?: (string | number | null | undefined)[];
    wave_height?: NumericArray;
    wave_period?: NumericArray;
    wave_direction?: NumericArray;
    wind_wave_height?: NumericArray;
    wind_wave_period?: NumericArray;
    wind_wave_direction?: NumericArray;
    swell_wave_height?: NumericArray;
    swell_wave_period?: NumericArray;
    swell_wave_direction?: NumericArray;
    secondary_swell_wave_height?: NumericArray;
    secondary_swell_wave_period?: NumericArray;
    secondary_swell_wave_direction?: NumericArray;
    wind_speed_10m?: NumericArray;
    wind_gusts_10m?: NumericArray;
    wind_direction_10m?: NumericArray;
    ocean_current_velocity?: NumericArray;
    ocean_current_direction?: NumericArray;
    sea_surface_temperature?: NumericArray;
  };
  hourly_units?: Record<string, string | undefined>;
};

const KPH_TO_KTS = 0.539957;
const MS_TO_KTS = 1.943844;

function numberAt(values: NumericArray | undefined, index: number) {
  const value = values?.[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isoTime(value: string | number | null | undefined, utcOffsetSeconds = 0) {
  if (typeof value === 'number') return new Date(value * 1000).toISOString();
  if (typeof value !== 'string') return null;
  if (value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value)) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  }

  // Open-Meteo returns local wall-clock strings for timezone=auto. Convert
  // through the response offset instead of mislabeling them as UTC.
  const localUtc = Date.parse(`${value}Z`);
  const parsed = localUtc - utcOffsetSeconds * 1000;
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function knots(value: number | null, unit: string | undefined) {
  if (value == null) return null;
  if (unit === 'm/s') return value * MS_TO_KTS;
  if (unit === 'km/h') return value * KPH_TO_KTS;
  if (unit === 'kn') return value;
  return null;
}

function wave(
  height: number | null,
  period: number | null,
  direction: number | null,
): MarineWaveComponent {
  return { heightM: height, periodS: period, directionDeg: direction, directionConvention: 'from_true_north' };
}

function vector(
  speedKts: number | null,
  directionDeg: number | null,
  directionConvention: MarineVector['directionConvention'],
): MarineVector {
  return { speedKts, directionDeg, directionConvention };
}

function gridDistanceKm(requested: { lat: number; lon: number }, grid: { lat: number; lon: number } | null) {
  if (!grid) return null;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(grid.lat - requested.lat);
  const dLon = toRadians(grid.lon - requested.lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(requested.lat)) * Math.cos(toRadians(grid.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function missingFields(hours: MarineForecastHour[]) {
  const first = hours[0];
  if (!first) return ['forecast'];
  const fields: [string, unknown][] = [
    ['total wave', first.totalWave.heightM],
    ['wind waves', first.windWave.heightM],
    ['primary swell', first.primarySwell.heightM],
    ['wind', first.wind.speedKts],
    ['sea-surface temperature', first.seaSurfaceTempC],
  ];
  if (!first.secondarySwell) fields.push(['secondary swell', null]);
  if (!first.oceanCurrent) fields.push(['ocean current', null]);
  return fields.filter(([, value]) => value == null).map(([name]) => name);
}

export function adaptOpenMeteoMarineForecast({
  payload,
  requestedPoint,
  fetchedAt,
  sourceUpdatedAt = null,
}: {
  payload: OpenMeteoMarinePayload;
  requestedPoint: { lat: number; lon: number };
  fetchedAt: string;
  sourceUpdatedAt?: string | null;
}): MarineForecastContract {
  const hourly = payload.hourly ?? {};
  const units = payload.hourly_units ?? {};
  const times = hourly.time ?? [];
  const gridPoint = Number.isFinite(payload.latitude) && Number.isFinite(payload.longitude)
    ? { lat: payload.latitude as number, lon: payload.longitude as number }
    : null;
  const hours = times.reduce((items: MarineForecastHour[], time, index) => {
    const validAt = isoTime(time, payload.utc_offset_seconds ?? 0);
    if (!validAt) return items;
    const secondaryHeight = numberAt(hourly.secondary_swell_wave_height, index);
    const currentSpeedKts = knots(numberAt(hourly.ocean_current_velocity, index), units.ocean_current_velocity);
    items.push({
      validAt,
      totalWave: wave(numberAt(hourly.wave_height, index), numberAt(hourly.wave_period, index), numberAt(hourly.wave_direction, index)),
      windWave: wave(numberAt(hourly.wind_wave_height, index), numberAt(hourly.wind_wave_period, index), numberAt(hourly.wind_wave_direction, index)),
      primarySwell: wave(numberAt(hourly.swell_wave_height, index), numberAt(hourly.swell_wave_period, index), numberAt(hourly.swell_wave_direction, index)),
      secondarySwell: secondaryHeight == null ? null : wave(secondaryHeight, numberAt(hourly.secondary_swell_wave_period, index), numberAt(hourly.secondary_swell_wave_direction, index)),
      wind: vector(knots(numberAt(hourly.wind_speed_10m, index), units.wind_speed_10m), numberAt(hourly.wind_direction_10m, index), 'from_true_north'),
      windGustKts: knots(numberAt(hourly.wind_gusts_10m, index), units.wind_gusts_10m),
      oceanCurrent: currentSpeedKts == null ? null : vector(currentSpeedKts, numberAt(hourly.ocean_current_direction, index), 'toward_true_north'),
      seaSurfaceTempC: numberAt(hourly.sea_surface_temperature, index),
    });
    return items;
  }, []);
  const missing = missingFields(hours);
  const displacement = gridDistanceKm(requestedPoint, gridPoint);
  const availability = hours.length === 0 ? 'out_of_coverage' : missing.length ? 'partial' : 'available';
  const notices = [
    ...(displacement != null && displacement > 10 ? [`Returned marine grid is ${displacement.toFixed(1)} km from the requested point.`] : []),
    ...(hours.some((hour) => hour.oceanCurrent) ? ['Model currents are not suitable for coastal navigation.'] : []),
  ];

  return {
    schemaVersion: 'marine-forecast-v1',
    availability,
    requestedPoint,
    gridPoint,
    timezone: payload.timezone ?? null,
    generatedAt: fetchedAt,
    fetchedAt,
    source: {
      provider: 'Open-Meteo Marine',
      model: 'best_match',
      license: 'commercial_required',
      attribution: 'Weather data by Open-Meteo.com',
      sourceUrl: 'https://open-meteo.com/en/docs/marine-weather-api',
    },
    freshness: {
      validFrom: hours[0]?.validAt ?? null,
      validUntil: hours.at(-1)?.validAt ?? null,
      sourceUpdatedAt,
      maxAgeMinutes: 60,
    },
    quality: { gridDisplacementKm: displacement, missingFields: missing, notices },
    limitations: [
      'Forecast values are model guidance, not buoy observations.',
      'Coastal grid representation can differ from local conditions.',
      ...notices,
    ],
    hours,
  };
}
