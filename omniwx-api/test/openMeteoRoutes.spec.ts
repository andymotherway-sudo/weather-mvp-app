import {SELF} from 'cloudflare:test';
import {afterEach,expect,it,vi} from 'vitest';
afterEach(()=>vi.restoreAllMocks());
it('Android Auto fixed Worker route preserves its commercial forecast JSON contract',async()=>{
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async(input,init)=>{
  const u=new URL(String(input));expect(u.hostname).toBe('customer-api.open-meteo.com');expect(u.searchParams.get('forecast_days')).toBe('5');expect(u.searchParams.get('temperature_unit')).toBe('fahrenheit');expect(u.searchParams.get('wind_speed_unit')).toBe('mph');expect(new Headers(init?.headers).get('x-api-key')).toBe('fixture-test-only');
  return Response.json({current:{temperature_2m:0,wind_speed_10m:null},hourly:{time:[],precipitation_probability:[]},daily:{time:[]}});
 });
 const r=await SELF.fetch('https://phase2c.test/api/openmeteo/car?lat=34.1001&lon=-112.2001');expect(r.status).toBe(200);expect((await r.json() as any).current).toEqual({temperature_2m:0,wind_speed_10m:null});expect(spy).toHaveBeenCalledTimes(1);
});
it('historical day route rejects invalid dates and retains archive units and missing values',async()=>{
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{
  const u=new URL(String(input));expect(u.hostname).toBe('customer-archive-api.open-meteo.com');expect(u.searchParams.get('start_date')).toBe('2025-01-01');expect(u.searchParams.get('end_date')).toBe('2025-01-01');expect(u.searchParams.get('timezone')).toBe('auto');
  return Response.json({hourly:{time:['2025-01-01T00:00'],temperature_2m:[0],precipitation:[null]},hourly_units:{temperature_2m:'°F',precipitation:'mm'}});
 });
 const invalid=await SELF.fetch('https://phase2c.test/api/openmeteo/day-context?lat=32&lon=-112&date=2025-02-30');expect(invalid.status).toBe(400);await invalid.text();expect(spy).not.toHaveBeenCalled();
 const r=await SELF.fetch('https://phase2c.test/api/openmeteo/day-context?lat=32&lon=-112&date=2025-01-01');expect(r.status).toBe(200);expect((await r.json() as any).hourly.precipitation).toEqual([null]);
});
it('Land and Hourly full existing variable set remains compatible',async()=>{
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>Response.json({hourly:{time:[]},daily:{time:[]}}));
 const daily='temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,wind_gusts_10m_max,wind_speed_10m_max,wind_direction_10m_dominant,cloud_cover_mean,dew_point_2m_max,weather_code,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max';
 const hourly='temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,cloud_cover,precipitation_probability,visibility,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,uv_index';
 const r=await SELF.fetch(`https://phase2c.test/api/openmeteo/hourly?lat=33.999&lon=-112.999&daily=${daily}&hourly=${hourly}&units=imperial`);expect(r.status).toBe(200);await r.text();expect(spy).toHaveBeenCalledTimes(1);
});
it('legacy marine conditions join UTC wind and convert current m/s without relabeling total waves as swell',async()=>{
 const t=new Date(Math.round(Date.now()/3600000)*3600000);const first=t.toISOString().slice(0,16),second=new Date(t.getTime()+3600000).toISOString().slice(0,16);
 vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{
  const u=new URL(String(input));expect(u.searchParams.get('timezone')).toBe('GMT');
  if(u.hostname==='customer-marine-api.open-meteo.com'){
   expect(u.searchParams.get('hourly')).not.toContain('wind_speed_10m');return Response.json({hourly:{time:[first,second],wave_height:[1,2],wave_period:[8,10],ocean_current_velocity:[1,1]}});
  }
  return Response.json({hourly:{time:[second,first],wind_speed_10m:[10,0],wind_gusts_10m:[12,0],wind_direction_10m:[90,0]}});
 });
 const r=await SELF.fetch('https://phase2c.test/api/marine/conditions?lat=35.127&lon=-125.127');expect(r.status).toBe(200);const p:any=await r.json();expect(p.conditions.windSpeedKts).toBe(0);expect(p.conditions.oceanCurrentKts).toBeCloseTo(1.94384);expect(p.conditions.primarySwellPeriodS).toBeNull();
});


it('concurrent Worker requests share plain data without cross-request stream ownership',async()=>{
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>{await new Promise(r=>setTimeout(r,15));return Response.json({current:{temperature_2m:42},hourly:{time:[]},daily:{time:[]}});});
 const url='https://phase2c.test/api/openmeteo/car?lat=35.194&lon=-113.194';
 const responses=await Promise.all([SELF.fetch(url),SELF.fetch(url)]);
 for(const response of responses){expect(response.status).toBe(200);expect((await response.json() as any).current.temperature_2m).toBe(42);}
 expect(spy).toHaveBeenCalledTimes(1);
});
