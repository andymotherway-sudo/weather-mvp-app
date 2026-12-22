import type { MarineForecastContract, MarineForecastHour } from './marineForecastContract';

const rows: {
  validAt: string;
  totalWaveM: number;
  windWaveM: number;
  primarySwellM: number;
  windKts: number;
  gustKts: number;
}[] = [
  { validAt: '2026-12-20T20:00:00.000Z', totalWaveM: 1.8, windWaveM: 0.8, primarySwellM: 1.5, windKts: 17, gustKts: 23 },
  { validAt: '2026-12-21T20:00:00.000Z', totalWaveM: 1.5, windWaveM: 0.6, primarySwellM: 1.3, windKts: 13, gustKts: 18 },
  { validAt: '2026-12-22T20:00:00.000Z', totalWaveM: 1.2, windWaveM: 0.4, primarySwellM: 1.0, windKts: 9, gustKts: 14 },
  { validAt: '2026-12-23T20:00:00.000Z', totalWaveM: 1.1, windWaveM: 0.4, primarySwellM: 0.9, windKts: 8, gustKts: 12 },
  { validAt: '2026-12-24T20:00:00.000Z', totalWaveM: 1.4, windWaveM: 0.6, primarySwellM: 1.1, windKts: 12, gustKts: 17 },
  { validAt: '2026-12-25T20:00:00.000Z', totalWaveM: 1.8, windWaveM: 0.8, primarySwellM: 1.4, windKts: 16, gustKts: 22 },
  { validAt: '2026-12-26T20:00:00.000Z', totalWaveM: 2.2, windWaveM: 1.0, primarySwellM: 1.7, windKts: 20, gustKts: 27 },
];

const hours: MarineForecastHour[] = rows.map((row) => ({
  validAt: row.validAt,
  totalWave: { heightM: row.totalWaveM, periodS: 10, directionDeg: 285, directionConvention: 'from_true_north' },
  windWave: { heightM: row.windWaveM, periodS: 5, directionDeg: 300, directionConvention: 'from_true_north' },
  primarySwell: { heightM: row.primarySwellM, periodS: 13, directionDeg: 280, directionConvention: 'from_true_north' },
  secondarySwell: null,
  wind: { speedKts: row.windKts, directionDeg: 305, directionConvention: 'from_true_north' },
  windGustKts: row.gustKts,
  oceanCurrent: { speedKts: 0.7, directionDeg: 145, directionConvention: 'toward_true_north' },
  seaSurfaceTempC: 16.1,
}));

/**
 * Design-review-only data. It is never fetched, cached, or presented as a
 * forecast for the active marine selection.
 */
export const MARINE_OUTLOOK_PREVIEW_FIXTURE: MarineForecastContract = {
  schemaVersion: 'marine-forecast-v1',
  availability: 'partial',
  requestedPoint: { lat: 32.866, lon: -117.257 },
  gridPoint: { lat: 32.875, lon: -117.25 },
  timezone: 'America/Los_Angeles',
  generatedAt: '2026-12-20T20:00:00.000Z',
  fetchedAt: '2026-12-20T20:00:01.000Z',
  source: {
    provider: 'Fixture data',
    model: 'Design preview only',
    license: 'official_public',
    attribution: null,
    sourceUrl: null,
  },
  freshness: {
    validFrom: rows[0].validAt,
    validUntil: rows.at(-1)?.validAt ?? null,
    sourceUpdatedAt: null,
    maxAgeMinutes: 60,
  },
  quality: {
    gridDisplacementKm: 1.3,
    missingFields: ['secondary swell'],
    notices: ['Preview data only; no live provider request was made.'],
  },
  limitations: ['Design-review fixture only. Do not use for weather decisions.'],
  hours,
};
