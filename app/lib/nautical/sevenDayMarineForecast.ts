import { apiUrl } from '../net/apiBase';
import type { MarineForecastContract } from './marineForecastContract';
import { adaptOpenMeteoMarineForecast, type OpenMeteoMarinePayload } from './openMeteoMarineAdapter';

type MarineForecastWorkerEnvelope = {
  ok: true;
  provider: 'open-meteo';
  requestedPoint: { lat: number; lon: number };
  fetchedAt: string;
  sourceUpdatedAt: string | null;
  payload: OpenMeteoMarinePayload;
};

/** Dormant bridge for the existing Marine Outlook until commercial approval. */
export async function fetchSevenDayMarineForecast(point: { lat: number; lon: number }): Promise<MarineForecastContract> {
  const params = new URLSearchParams({ lat: String(point.lat), lon: String(point.lon) });
  const response = await fetch(apiUrl(`/api/marine/forecast?${params.toString()}`));
  if (!response.ok) throw new Error(`Marine forecast is unavailable (${response.status})`);
  const body = await response.json() as MarineForecastWorkerEnvelope;
  if (!body.ok || body.provider !== 'open-meteo') throw new Error('Marine forecast response is invalid');

  return adaptOpenMeteoMarineForecast({
    payload: body.payload,
    requestedPoint: body.requestedPoint,
    fetchedAt: body.fetchedAt,
    sourceUpdatedAt: body.sourceUpdatedAt,
  });
}
