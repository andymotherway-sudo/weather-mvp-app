import type { LocationAstroForecast, AstroHourRow } from './locationAstro';

export type AstroForecastMode = 'tonight' | 'hourly';

/** Selects the already-fetched rows for a chart; changing tabs never fetches or reshapes data. */
export function selectAstroForecastHours(forecast: Pick<LocationAstroForecast, 'hours' | 'tonightHours'>, mode: AstroForecastMode): AstroHourRow[] {
  return mode === 'hourly' ? forecast.hours : forecast.tonightHours;
}

export function astroForecastTitle(mode: AstroForecastMode) {
  return mode === 'hourly' ? '72-Hour Night Sky Forecast' : "Tonight's Hourly Forecast";
}
