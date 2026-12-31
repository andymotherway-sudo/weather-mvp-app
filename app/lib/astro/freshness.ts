export const ASTRO_MAX_AGE_MS = 90 * 60_000;
export function astroForecastIsCurrent(generatedAt: string | null | undefined, now = Date.now()) {
  const timestamp = Date.parse(generatedAt ?? '');
  return Number.isFinite(timestamp) && timestamp <= now + 5 * 60_000 && now - timestamp <= ASTRO_MAX_AGE_MS;
}
