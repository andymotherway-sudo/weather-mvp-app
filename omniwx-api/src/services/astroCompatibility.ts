/** Installed legacy maps turn null cells into 100. Never send them a partial
 * grid. Keep the canonical cached payload shared; negotiate only at delivery. */
export async function protectLegacySkyGrid(response: Response, supportsMissing: boolean): Promise<Response> {
  if (supportsMissing || !response.ok) return response;
  const payload = await response.clone().json() as { scores?: unknown[] };
  if (Array.isArray(payload.scores) && payload.scores.length && payload.scores.every(
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100,
  )) return response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Type', 'application/json');
  headers.set('Retry-After', '300');
  headers.delete('Content-Length');
  headers.delete('ETag');
  await response.body?.cancel();
  return Response.json({ ok: false, error: 'sky-grid-insufficient-data', message: 'Sky Score unavailable; update OMNIwx to display partial coverage.' }, { status: 503, headers });
}
