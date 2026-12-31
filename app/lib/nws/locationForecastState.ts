export function forecastLocationKey(lat: number, lon: number): string | null {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    ? `${lat.toFixed(4)},${lon.toFixed(4)}` : null;
}

/** Abort remains useful for transport, but request identity guards async JSON
 * completion even when a transport ignores abort. */
export function createForecastRequestGate() {
  let revision = 0;
  return {
    begin() { const id = ++revision; return () => revision === id; },
    cancel() { revision++; },
  };
}

export function forecastIsCurrent(data: { updatedAt: string | null; periods: { endTime: string | null }[] }, now = Date.now()) {
  const issued = Date.parse(data.updatedAt ?? '');
  return Number.isFinite(issued) && issued <= now + 5 * 60_000 && now - issued <= 24 * 3600_000 &&
    data.periods.some(p => Date.parse(p.endTime ?? '') > now);
}
