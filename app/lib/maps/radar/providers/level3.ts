import { API_BASE } from '../../../net/apiBase';
import type { RadarProductId } from '../../radarIem';

export type Level3RadarFrame = {
  iso: string; template: string; maxZ: number; label: string;
  site: string; product: RadarProductId; historyMinutes: number;
  tileDelivery: string; source: 'weatherpower';
};

// N0U is the existing app's base-velocity selection; WeatherPower delivers N0G.
export function weatherPowerLevel3Product(product: RadarProductId): 'N0B' | 'N0G' | 'N0C' | 'N0X' | null {
  return product === 'N0B' ? 'N0B' : product === 'N0U' ? 'N0G' : product === 'N0C' || product === 'N0X' ? product : null;
}
export function supportsLevel3Product(product: RadarProductId) {
  return weatherPowerLevel3Product(product) !== null;
}
const cache = new Map<string, { expires: number; frames: Level3RadarFrame[] }>();
const pending = new Map<string, Promise<Level3RadarFrame[]>>();
const STALE_MS = 30 * 60_000;

export async function fetchLevel3Frames(args: {
  site: string | null | undefined; product: RadarProductId; minutes?: number;
}): Promise<Level3RadarFrame[]> {
  const site = String(args.site ?? '').trim().toUpperCase().replace(/^K(?=.{3}$)/, '');
  const providerProduct = weatherPowerLevel3Product(args.product);
  if (!/^[A-Z0-9]{3}$/.test(site)) throw new Error('Radar site unavailable');
  if (!providerProduct) throw new Error('WeatherPower product unavailable');
  const minutes = [60, 120, 180].includes(args.minutes ?? 60) ? args.minutes ?? 60 : 60;
  const key = `${site}:${providerProduct}:${minutes}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now && now - Date.parse(hit.frames.at(-1)!.iso) <= STALE_MS) return hit.frames;
  const inflight = pending.get(key);
  if (inflight) return inflight;
  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const url = new URL(`${API_BASE.replace(/\/+$/, '')}/v1/radar/weatherpower/level3/timeline`);
      url.search = new URLSearchParams({ site, product: providerProduct, minutes: String(minutes) }).toString();
      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) throw new Error(`WeatherPower timeline unavailable (${res.status})`);
      const json = JSON.parse(await res.text());
      if (json.ok !== true || json.source !== 'weatherpower' || json.site !== site || json.product !== providerProduct ||
          json.units !== ({ N0B: 'dBZ', N0G: 'kt', N0C: '', N0X: 'dB' }[providerProduct]) || !Array.isArray(json.frames)) {
        throw new Error('WeatherPower timeline identity unavailable');
      }
      const received = Date.now();
      const frames: Level3RadarFrame[] = [];
      const seen = new Set<string>();
      for (const frame of json.frames) {
        const ms = Date.parse(frame.validTime);
        if (!Number.isFinite(ms) || ms > received + 60_000 || ms < received - minutes * 60_000 - 60_000 ||
            frame.site !== site || frame.product !== providerProduct) continue;
        const iso = new Date(ms).toISOString();
        const expectedKey = `${site}_${providerProduct}_${iso.slice(0, 19).replace(/[-T:]/g, '_')}`;
        if (frame.frame !== expectedKey || seen.has(iso)) continue;
        seen.add(iso);
        const params = new URLSearchParams({ site, product: providerProduct, frame: frame.frame });
        frames.push({ iso, site, product: args.product, historyMinutes: minutes, source: 'weatherpower',
          template: `${API_BASE.replace(/\/+$/, '')}/v1/radar/weatherpower/level3/tiles/{z}/{x}/{y}.png?${params}`,
          maxZ: Math.min(16, Math.max(0, Number.isFinite(frame.maxZoom) ? Math.floor(frame.maxZoom) : 16)),
          label: `WeatherPower ${site} ${providerProduct} ${iso}`, tileDelivery: 'weatherpower-immutable-frame' });
      }
      frames.sort((a, b) => Date.parse(a.iso) - Date.parse(b.iso));
      const bounded = frames.slice(-60);
      if (!bounded.length || received - Date.parse(bounded.at(-1)!.iso) > STALE_MS) throw new Error('WeatherPower scans unavailable or stale');
      cache.delete(key);
      cache.set(key, { expires: received + 60_000, frames: bounded });
      while (cache.size > 8) cache.delete(cache.keys().next().value!);
      return bounded;
    } finally { clearTimeout(timeout); }
  })();
  pending.set(key, request);
  try { return await request; } finally { pending.delete(key); }
}
