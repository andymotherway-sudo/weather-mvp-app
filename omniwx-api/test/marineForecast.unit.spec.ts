import { describe, expect, it, vi } from 'vitest';
import {buildOpenMeteoMarineForecastUrl, configuredMarineForecastProvider, fetchOpenMeteoMarineForecast, joinMarineWind, OPEN_METEO_MARINE_HOURLY_FIELDS} from '../src/services/marineForecast';
const env={OPEN_METEO_MODE:'commercial',OPEN_METEO_API_KEY:'fixture-credential',OPEN_METEO_PLAN:'professional'};
describe('commercial marine forecast gateway',()=>{
 it('requires the provider switch and central commercial credential',()=>{
  expect(configuredMarineForecastProvider({})).toBeNull();
  expect(configuredMarineForecastProvider({...env})).toBeNull();
  expect(configuredMarineForecastProvider({...env,MARINE_FORECAST_PROVIDER:'open-meteo'})).toBe('open-meteo');
  expect(configuredMarineForecastProvider({MARINE_FORECAST_PROVIDER:'open-meteo',OPEN_METEO_MARINE_API_KEY:'legacy'})).toBeNull();
 });
 it('uses verified marine host, UTC and no atmospheric variables or key in URL',()=>{
  const u=buildOpenMeteoMarineForecastUrl({lat:32,lon:-125});
  expect(u.hostname).toBe('customer-marine-api.open-meteo.com');expect(u.searchParams.get('timezone')).toBe('GMT');
  expect(u.searchParams.get('forecast_days')).toBe('7');expect(u.searchParams.has('apikey')).toBe(false);
  expect(u.searchParams.get('hourly')).toBe(OPEN_METEO_MARINE_HOURLY_FIELDS.join(','));expect(u.search).not.toContain('wind_speed_10m');
 });
 it('joins separate model grids by UTC time, retaining null and valid zero',()=>{
  const result=joinMarineWind({latitude:32,hourly:{time:['2026-11-01T08:00','2026-11-01T09:00','2026-11-01T10:00'],wave_height:[0,null,2]}},{latitude:33,hourly:{time:['2026-11-01T09:00','2026-11-01T08:00'],wind_speed_10m:[5,0]}},'marine-time','wind-time');
  expect(result.hourly.wind_speed_10m).toEqual([0,5,null]);expect(result.hourly.wave_height).toEqual([0,null,2]);
  expect(result.omni_sources.marine.latitude).toBe(32);expect(result.omni_sources.atmosphere.latitude).toBe(33);
 });
 it('withholds duplicate timestamps and missing atmospheric payload',()=>{
  const marine={hourly:{time:['2026-01-01T00:00']}};
  expect(joinMarineWind(marine,{hourly:{time:['2026-01-01T00:00','2026-01-01T00:00'],wind_speed_10m:[1,2]}},null,null).hourly.wind_speed_10m).toEqual([null]);
  expect(joinMarineWind(marine,null,null,null).hourly.wind_speed_10m).toEqual([null]);
 });
 it('authenticates both endpoints only with headers and preserves partial marine data',async()=>{
  const calls:any[]=[];const transport=vi.fn(async(u:any,init:any)=>{calls.push([String(u),init]);return Response.json({hourly:{time:['2026-01-01T00:00'],wave_height:[0]}});});
  const r=await fetchOpenMeteoMarineForecast({...env},{lat:32,lon:-125},transport as typeof fetch);
  const p:any=await r.json();expect(calls).toHaveLength(2);expect(calls.every(([u,i])=>!u.includes('fixture-credential')&&i.headers['x-api-key']==='fixture-credential')).toBe(true);
  expect(p.hourly.wave_height).toEqual([0]);expect(p.hourly.wind_speed_10m).toEqual([null]);
 });
 it('sanitizes failures and does not issue a wind call after marine failure',async()=>{
  const transport=vi.fn(async()=>new Response('private provider error',{status:503}));
  const r=await fetchOpenMeteoMarineForecast({...env},{lat:32,lon:-125},transport as typeof fetch);
  expect(r.status).toBe(503);expect(await r.text()).not.toContain('private provider');expect(transport).toHaveBeenCalledTimes(1);
 });
});
