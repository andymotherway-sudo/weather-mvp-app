import type {
  MarineForecastContract,
  MarineForecastHour,
  MarineVector,
  MarineWaveComponent,
} from './marineForecastContract';

type NumericArray = (number | null | undefined)[];

export type OpenMeteoMarinePayload = {
  omni_sources?: MarineForecastContract["sourceGrids"];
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
  if (typeof value === 'number') {
    const date = new Date(value * 1000);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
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
  if (value == null || value < 0) return null;
  if (unit === 'm/s') return value * MS_TO_KTS;
  if (unit === 'km/h') return value * KPH_TO_KTS;
  if (unit === 'kn') return value;
  if (unit === 'mph') return value * 0.868976;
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
  if (!hours.length) return ['forecast'];
  const fields: [string, (h: MarineForecastHour) => unknown][] = [
    ['total wave', h=>h.totalWave.heightM], ['wind waves', h=>h.windWave.heightM],
    ['primary swell', h=>h.primarySwell.heightM], ['wind', h=>h.wind.speedKts],
    ['sea-surface temperature', h=>h.seaSurfaceTempC], ['secondary swell', h=>h.secondarySwell?.heightM],
    ['ocean current', h=>h.oceanCurrent?.speedKts],
  ];
  return fields.filter(([,get])=>hours.some(h=>get(h)==null)).map(([name])=>name);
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
  const valueAt = (field: keyof typeof hourly, index: number) => {
    const value = numberAt(hourly[field] as NumericArray | undefined, index);
    if (value == null) return null;
    const unit = units[field];
    if ((field.endsWith('_height') || field.endsWith('_period')) && value < 0) return null;
    if ((field.endsWith('_direction') || field === 'wind_direction_10m') && (value < 0 || value > 360)) return null;
    if (field.endsWith('_height')) return (unit === 'm' || unit === undefined) ? value : unit === 'ft' ? value * 0.3048 : null;
    if (field.endsWith('_period')) return (unit === 's' || unit === undefined) ? value : null;
    if (field.endsWith('_direction') || field === 'wind_direction_10m') return (unit === '\u00b0' || unit === undefined) ? value : null;
    if (field === 'sea_surface_temperature') return (unit === '\u00b0C' || unit === undefined) ? value : unit === '\u00b0F' ? (value-32)*5/9 : null;
    return value;
  };
  const gridPoint = Number.isFinite(payload.latitude) && Number.isFinite(payload.longitude)
    ? { lat: payload.latitude as number, lon: payload.longitude as number }
    : null;
  const hours = times.reduce((items: MarineForecastHour[], time, index) => {
    const validAt = isoTime(time, payload.utc_offset_seconds ?? 0);
    if (!validAt) return items;
    const secondaryHeight = valueAt('secondary_swell_wave_height', index);
    const currentSpeedKts = knots(valueAt('ocean_current_velocity', index), units.ocean_current_velocity);
    items.push({
      validAt,
      totalWave: wave(valueAt('wave_height', index), valueAt('wave_period', index), valueAt('wave_direction', index)),
      windWave: wave(valueAt('wind_wave_height', index), valueAt('wind_wave_period', index), valueAt('wind_wave_direction', index)),
      primarySwell: wave(valueAt('swell_wave_height', index), valueAt('swell_wave_period', index), valueAt('swell_wave_direction', index)),
      secondarySwell: secondaryHeight == null ? null : wave(secondaryHeight, valueAt('secondary_swell_wave_period', index), valueAt('secondary_swell_wave_direction', index)),
      wind: vector(knots(valueAt('wind_speed_10m', index), units.wind_speed_10m), valueAt('wind_direction_10m', index), 'from_true_north'),
      windGustKts: knots(valueAt('wind_gusts_10m', index), units.wind_gusts_10m),
      oceanCurrent: currentSpeedKts == null ? null : vector(currentSpeedKts, valueAt('ocean_current_direction', index), 'toward_true_north'),
      seaSurfaceTempC: valueAt('sea_surface_temperature', index),
    });
    return items;
  }, []);
  const missing = missingFields(hours);
  const displacement = gridDistanceKm(requestedPoint, gridPoint);
  const availability = !hours.some(h=>h.totalWave.heightM!=null || h.windWave.heightM!=null || h.primarySwell.heightM!=null || h.seaSurfaceTempC!=null || h.oceanCurrent!=null) ? 'out_of_coverage' : missing.length ? 'partial' : 'available';
  const notices = [
    ...(displacement != null && displacement > 10 ? [`Returned marine grid is ${displacement.toFixed(1)} km from the requested point.`] : []),
    ...(hours.some((hour) => hour.oceanCurrent) ? ['Model currents are not suitable for coastal navigation.'] : []),
  ];

  return {
    schemaVersion: 'marine-forecast-v1',
    availability,
    requestedPoint,
    gridPoint,
    sourceGrids: payload.omni_sources,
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
