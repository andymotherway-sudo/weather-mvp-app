import { useEffect, useState } from 'react';

import { apiUrl } from '../net/apiBase';
import { fetchWithTimeout } from '../net/fetchWithTimeout';

export type AtmosphericAnalysisProductId =
  | 'wpc-surface-analysis'
  | 'spc-precipitable-water'
  | 'spc-surface-cape'
  | 'spc-pressure-tendency'
  | 'spc-mid-level-lapse-rates';

export type AtmosphericAnalysisProduct = {
  id: AtmosphericAnalysisProductId;
  name: string;
  shortName: string;
  group: 'surface' | 'diagnostic';
  source: string;
  sourceUrl: string;
  imageUrl: string;
  validAt: string | null;
  fetchedAt: string;
  stale: boolean;
  coverage: 'north-america' | 'continental-us' | 'regional-sector';
  availability: 'available' | 'unavailable';
  unavailableReason: string | null;
  learnTopicId: string;
  afdKeywords: string[];
};

export type AtmosphericAnalysis = {
  ok: boolean;
  version: string;
  generatedAt: string;
  products: AtmosphericAnalysisProduct[];
};

export function useAtmosphericAnalysis({ lat, lon, enabled = true }: { lat: number; lon: number; enabled?: boolean }) {
  const [data, setData] = useState<AtmosphericAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!enabled || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ lat: lat.toFixed(3), lon: lon.toFixed(3) });

    fetchWithTimeout(apiUrl(`/api/nws/atmospheric-analysis?${params.toString()}`), 15000, { signal: controller.signal })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${response.status}`);
        if (!controller.signal.aborted) {
          const payload = json as AtmosphericAnalysis;
          const ageMs = Date.now() - Date.parse(payload.generatedAt);
          const stale = Number.isFinite(ageMs) && ageMs > 10 * 60 * 1000;
          setData({ ...payload, products: payload.products.map((product) => ({ ...product, stale: product.stale || stale })) });
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(String(reason?.message ?? reason ?? 'Atmospheric analysis unavailable'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [enabled, lat, lon, refreshToken]);

  return { data, loading, error, refresh: () => setRefreshToken((value) => value + 1) };
}
