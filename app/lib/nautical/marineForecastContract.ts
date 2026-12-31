/**
 * Provider-neutral contract for the approved seven-day Marine Outlook spike.
 * This is deliberately not wired into the live Nautical screen until a
 * commercial provider, coverage policy, and device acceptance are approved.
 */

export type MarineDataAvailability = 'available' | 'partial' | 'out_of_coverage' | 'stale' | 'unavailable';
export type MarineDirectionConvention = 'from_true_north' | 'toward_true_north';

export type MarineVector = {
  speedKts: number | null;
  directionDeg: number | null;
  directionConvention: MarineDirectionConvention;
};

export type MarineWaveComponent = {
  heightM: number | null;
  periodS: number | null;
  directionDeg: number | null;
  /** Waves are expressed as the direction they come from. */
  directionConvention: 'from_true_north';
};

export type MarineForecastHour = {
  validAt: string;
  totalWave: MarineWaveComponent;
  windWave: MarineWaveComponent;
  primarySwell: MarineWaveComponent;
  secondarySwell: MarineWaveComponent | null;
  wind: MarineVector;
  windGustKts: number | null;
  oceanCurrent: MarineVector | null;
  seaSurfaceTempC: number | null;
};

export type MarineForecastQuality = {
  /** Great-circle distance from the requested point to the returned model grid point. */
  gridDisplacementKm: number | null;
  /** Component names withheld because the selected model did not return them. */
  missingFields: string[];
  /** A provider/model caveat that affects interpretation, not a navigation risk score. */
  notices: string[];
};

export type MarineForecastContract = {
  schemaVersion: 'marine-forecast-v1';
  availability: MarineDataAvailability;
  requestedPoint: { lat: number; lon: number };
  gridPoint: { lat: number; lon: number } | null;
  /** Marine and atmospheric model grids remain distinct after the UTC join. */
  sourceGrids?: Record<string, { endpoint: string; model: string; latitude: number | null; longitude: number | null; fetchedAt: string | null; sourceUpdatedAt: string | null }>;
  timezone: string | null;
  generatedAt: string;
  fetchedAt: string;
  source: {
    provider: string;
    model: string | null;
    license: 'commercial_required' | 'commercial_licensed' | 'official_public';
    attribution: string | null;
    sourceUrl: string | null;
  };
  freshness: {
    validFrom: string | null;
    validUntil: string | null;
    sourceUpdatedAt: string | null;
    maxAgeMinutes: number;
  };
  quality: MarineForecastQuality;
  limitations: string[];
  hours: MarineForecastHour[];
};

export function isUsableMarineForecast(contract: MarineForecastContract) {
  return (
    (contract.availability === 'available' || contract.availability === 'partial') &&
    contract.hours.length > 0 &&
    contract.freshness.validUntil != null &&
    Date.parse(contract.freshness.validUntil) > Date.now()
  );
}
