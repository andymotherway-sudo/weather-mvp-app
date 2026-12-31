import assert from 'node:assert/strict';
import test from 'node:test';
import {loadTs} from './helpers/load-ts.mjs';
const {adaptOpenMeteoMarineForecast:adapt}=loadTs('app/lib/nautical/openMeteoMarineAdapter.ts');
const convert=payload=>adapt({payload,requestedPoint:{lat:32,lon:-125},fetchedAt:'2026-01-01T00:00:00Z'});
test('marine conversion preserves zero, null, UTC and component identity',()=>{
 const p=convert({timezone:'GMT',hourly:{time:['2026-11-01T08:00','2026-11-01T09:00'],wave_height:[0,3],swell_wave_height:[null,null],wind_speed_10m:[0,null],ocean_current_velocity:[1,0]},hourly_units:{wave_height:'m',wind_speed_10m:'m/s',ocean_current_velocity:'m/s'}});
 assert.equal(p.hours[0].totalWave.heightM,0);assert.equal(p.hours[0].primarySwell.heightM,null);assert.equal(p.hours[0].wind.speedKts,0);assert.equal(p.hours[1].wind.speedKts,null);assert.equal(p.hours[0].oceanCurrent.speedKts,1.943844);assert.equal(p.hours[1].validAt,'2026-11-01T09:00:00.000Z');assert(p.quality.missingFields.includes('wind'));
});
test('marine handles feet, Fahrenheit and invalid units without invented values',()=>{
 const p=convert({hourly:{time:['2026-01-01T00:00'],wave_height:[10],sea_surface_temperature:[32],wind_speed_10m:[10],wave_period:[5]},hourly_units:{wave_height:'ft',sea_surface_temperature:'°F',wind_speed_10m:'mph',wave_period:'unknown'}});
 assert.equal(p.hours[0].totalWave.heightM,3.048);assert.equal(p.hours[0].totalWave.periodS,null);assert.equal(p.hours[0].seaSurfaceTempC,0);assert.equal(p.hours[0].wind.speedKts,8.68976);
});
test('all-null marine coverage remains unavailable even with atmospheric wind',()=>{
 const p=convert({hourly:{time:['2026-01-01T00:00'],wind_speed_10m:[0],wave_height:[null]},hourly_units:{wind_speed_10m:'m/s',wave_height:'m'}});assert.equal(p.availability,'out_of_coverage');
});

test('marine rejects invalid time, negative speed/height and impossible directions',()=>{
 const p=convert({hourly:{time:[Infinity,'2026-01-01T00:00'],wave_height:[1,-1],wind_speed_10m:[0,-2],wind_direction_10m:[0,400]},hourly_units:{wind_speed_10m:'m/s'}});
 assert.equal(p.hours.length,1);assert.equal(p.hours[0].totalWave.heightM,null);assert.equal(p.hours[0].wind.speedKts,null);assert.equal(p.hours[0].wind.directionDeg,null);assert.equal(p.availability,'out_of_coverage');
});
