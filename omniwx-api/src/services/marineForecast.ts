import type { OmniwxEnv } from '../types/env';
import { fetchOpenMeteo, openMeteoContextOptions } from './openMeteoProvider';

export const OPEN_METEO_MARINE_HOURLY_FIELDS = [
  'wave_height', 'wave_period', 'wave_direction',
  'wind_wave_height', 'wind_wave_period', 'wind_wave_direction',
  'swell_wave_height', 'swell_wave_period', 'swell_wave_direction',
  'secondary_swell_wave_height', 'secondary_swell_wave_period', 'secondary_swell_wave_direction',
  'ocean_current_velocity', 'ocean_current_direction', 'sea_surface_temperature',
] as const;
const windFields = ['wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m'];
export type MarineForecastProvider = 'open-meteo';
export function configuredMarineForecastProvider(env: OmniwxEnv): MarineForecastProvider | null {
  return env.MARINE_FORECAST_PROVIDER === 'open-meteo' && env.OPEN_METEO_MODE === 'commercial' && env.OPEN_METEO_API_KEY?.trim() ? 'open-meteo' : null;
}

export function buildOpenMeteoMarineForecastUrl(point: {lat:number;lon:number}) {
  const url = new URL('https://customer-marine-api.open-meteo.com/v1/marine');
  url.search = new URLSearchParams({latitude:String(point.lat),longitude:String(point.lon),hourly:OPEN_METEO_MARINE_HOURLY_FIELDS.join(','),forecast_days:'7',timezone:'GMT',wind_speed_unit:'ms'}).toString();
  return url;
}

/** Both inputs must have been requested in UTC. Duplicate/invalid times are withheld. */
export function joinMarineWind(marine: any, atmosphere: any, marineFetchedAt: string | null, windFetchedAt: string | null) {
  const epoch = (time: unknown) => typeof time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?Z?$/.test(time) ? Date.parse(time.endsWith('Z') ? time : `${time}Z`) : NaN;
  const index = new Map<number, number>();
  const duplicate = new Set<number>();
  (atmosphere?.hourly?.time ?? []).forEach((time: unknown, i: number) => {
    const at = epoch(time); if (!Number.isFinite(at)) return;
    if (index.has(at)) duplicate.add(at); else index.set(at,i);
  });
  const hourly = {...marine.hourly};
  for (const field of windFields) hourly[field] = (hourly.time ?? []).map((time:unknown) => {
    const at=epoch(time), i=index.get(at);
    const value=i===undefined || duplicate.has(at) ? null : atmosphere?.hourly?.[field]?.[i];
    return typeof value==='number' && Number.isFinite(value) ? value : null;
  });
  const source = (payload:any, endpoint:string, fetchedAt:string|null) => ({
    endpoint, model:'best_match', latitude:typeof payload?.latitude==='number'?payload.latitude:null,
    longitude:typeof payload?.longitude==='number'?payload.longitude:null, fetchedAt, sourceUpdatedAt:null,
  });
  return {...marine, timezone:'GMT', utc_offset_seconds:0, hourly,
    hourly_units:{...marine.hourly_units,...Object.fromEntries(windFields.map(f=>[f,atmosphere?.hourly_units?.[f]]))},
    omni_sources:{marine:source(marine,'marine',marineFetchedAt),atmosphere:source(atmosphere,'forecast',windFetchedAt)},
  };
}

export async function fetchOpenMeteoMarineForecast(env:OmniwxEnv, point:{lat:number;lon:number}, fetchImpl:typeof fetch=globalThis.fetch) {
  const marineUrl=buildOpenMeteoMarineForecastUrl(point);
  const windUrl=new URL('https://api.open-meteo.com/v1/forecast');
  windUrl.search=marineUrl.search;
  windUrl.searchParams.set('hourly',windFields.join(','));
  windUrl.searchParams.set('cell_selection','nearest');
  const options={...openMeteoContextOptions(),fetchImpl};
  const marineResponse=await fetchOpenMeteo(marineUrl,env,options);
  if(!marineResponse.ok) return marineResponse;
  const marine:any=await marineResponse.json();
  if(!Array.isArray(marine?.hourly?.time)) return new Response(JSON.stringify({ok:false,error:'marine-invalid-response'}),{status:502});
  const windResponse=await fetchOpenMeteo(windUrl,env,options);
  const atmosphere=windResponse.ok?await windResponse.json():null;
  return new Response(JSON.stringify(joinMarineWind(marine,atmosphere,marineResponse.headers.get('x-omni-fetched-at'),windResponse.ok?windResponse.headers.get('x-omni-fetched-at'):null)),{headers:marineResponse.headers});
}
