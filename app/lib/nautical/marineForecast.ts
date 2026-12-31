// app/lib/nautical/marineForecast.ts
import { useEffect, useState } from 'react';

export interface MarineForecastPeriod {
  name: string;
  summary: string;
  validFrom: string | null;
  validUntil: string | null;
}

export interface MarineForecast {
  id: string;
  headline: string;
  periods: MarineForecastPeriod[];
  issuedAt: string | null;
  validUntil: string | null;
  fetchedAt: string;
  source: string;
}

interface UseMarineForecastResult {
  forecast: MarineForecast | null;
  loading: boolean;
  error: string | null;  // Let the UI distinguish unsupported official products from provider failures.
  status?: 'ok' | 'stale' | 'not_available' | 'error';
}

const NWS_API = 'https://api.weather.gov';
const NOAA_USER_AGENT = 'OMNIwx/1.0 (contact: admin@omni-wx.com)';

function shortBody(body: string, max = 240) {
  const s = (body ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

async function fetchZoneForecastJson(path: string, zoneId: string) {
  const url = `${NWS_API}${path}/${encodeURIComponent(zoneId)}/forecast`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': NOAA_USER_AGENT,
      Accept: 'application/geo+json, application/json',
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`NWS ${res.status} ${path}: ${shortBody(body) || res.statusText}`);
  }

  const json: any = await res.json();
  const props = json?.properties ?? {};

  const periodsSrc: any[] = Array.isArray(props?.periods)
    ? props.periods
    : Array.isArray(props?.forecast)
      ? props.forecast
      : [];

  const periods: MarineForecastPeriod[] = periodsSrc.map((p) => ({
    name: p?.name ?? 'Period',
    summary: p?.detailedForecast ?? p?.text ?? p?.summary ?? '',
    validFrom: isoOrNull(p?.startTime),
    validUntil: isoOrNull(p?.endTime),
  }));

  if (!periods.length) throw new Error('NWS returned no forecast periods');

  const headline: string = props?.name ?? props?.headline ?? `Marine forecast for ${zoneId}`;
  // Unknown issuance time must stay unknown. Stamping it with device time
  // would make an unverified forecast appear freshly issued.
  const issuedAt = isoOrNull(props?.updated ?? props?.issuanceTime ?? props?.issued);
  const validUntil = periods
    .map((period) => period.validUntil)
    .filter((value): value is string => !!value)
    .sort()
    .at(-1) ?? null;

  // NWS marine-zone forecast responses commonly include an `updated` issue
  // time and official period wording, but omit `startTime`/`endTime` on each
  // period. Do not discard an otherwise current bulletin just because that
  // optional validity metadata is absent. We can preserve the source text and
  // show the issue time while leaving the validity window explicitly unknown.
  if (!issuedAt) {
    const error = new Error('The official forecast did not include a verifiable issue time.');
    (error as any).code = 'NOT_AVAILABLE';
    throw error;
  }
  if (validUntil && Date.parse(validUntil) <= Date.now()) {
    const error = new Error('The latest official marine forecast has expired.');
    (error as any).code = 'STALE';
    throw error;
  }

  return { headline, issuedAt, validUntil, periods };
}

export function useMarineForecast(zoneId?: string, wfo?: string, enabled = true): UseMarineForecastResult {
  const [forecast, setForecast] = useState<MarineForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'ok' | 'stale' | 'not_available' | 'error'>('ok');

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setError(null);
      return;
    }

    if (!zoneId) {
      setForecast(null);
      setLoading(false);
      setError(null);
      setStatus('not_available');
      return;
    }

    const id = zoneId.trim().toUpperCase();
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);
        setStatus('ok');

        // 1) Try NWS marine zones first (US waters)
        try {
          const nws = await fetchZoneForecastJson('/zones/marine', id);
          if (cancelled) return;

          setForecast({
            id,
            headline: nws.headline,
            periods: nws.periods,
            issuedAt: nws.issuedAt,
            validUntil: nws.validUntil,
            fetchedAt: new Date().toISOString(),
            source: 'NOAA / NWS (api.weather.gov · zones/marine)',
          });
          setLoading(false);
          setStatus('ok');
          return;
        } catch (error: any) {
          if (error?.code === 'STALE') throw error;
          // fall through
        }

        // 2) Fallback: forecast zones (rare)
        try {
          const nws = await fetchZoneForecastJson('/zones/forecast', id);
          if (cancelled) return;

          setForecast({
            id,
            headline: nws.headline,
            periods: nws.periods,
            issuedAt: nws.issuedAt,
            validUntil: nws.validUntil,
            fetchedAt: new Date().toISOString(),
            source: 'NOAA / NWS (api.weather.gov · zones/forecast)',
          });
          setLoading(false);
          setStatus('ok');
          return;
        } catch (error: any) {
          if (error?.code === 'STALE') throw error;
          // fall through
        }
        const error = new Error('No current official marine forecast is available for this zone.');
        (error as any).code = 'NOT_AVAILABLE';
        throw error;
      } catch (e: any) {
        if (cancelled) return;        // NOT_AVAILABLE is a normal unsupported-zone state, not a system error.
        if (e?.code === 'NOT_AVAILABLE') {
          setForecast(null);
          setLoading(false);
          setError(null);
          setStatus('not_available');
          return;
        }

        if (e?.code === 'STALE') {
          setForecast(null);
          setLoading(false);
          setError(null);
          setStatus('stale');
          return;
        }

        setForecast(null);
        setLoading(false);
        setError(e?.message ?? 'Unable to load marine forecast.');
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, zoneId, wfo]);

  return { forecast, loading, error, status };
}
