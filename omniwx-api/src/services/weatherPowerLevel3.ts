import { protectedWeatherPowerFetch, type WeatherPowerGatewayEnv } from './weatherPowerGatewayClient';
/** Narrow WeatherPower Level III delivery; owned ingestion remains independent. */
const BASE = 'https://weatherpower.app/wpcc-render/v1/radar';
const ROUTE = '/v1/radar/weatherpower/level3';
const PRODUCTS = { N0B: { units: 'dBZ', label: 'Base reflectivity' }, N0G: { units: 'kt', label: 'Base radial velocity' }, N0C: { units: '', label: 'Correlation coefficient' }, N0X: { units: 'dB', label: 'Differential reflectivity' } } as const;
type Env = WeatherPowerGatewayEnv;
type Product = keyof typeof PRODUCTS;
type Selection = { site: string; product: Product; minutes: number };
const pending = new Map<string, Promise<Response>>();
const MAX_AGE_MS = 30 * 60_000;

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
function failure(error: string, status = 502) { return json({ ok: false, error }, status); }
function selection(url: URL): Selection | null {
  const raw = (url.searchParams.get('site') ?? '').trim().toUpperCase();
  const site = /^K[A-Z0-9]{3}$/.test(raw) ? raw.slice(1) : raw;
  const product = (url.searchParams.get('product') ?? '').trim().toUpperCase();
  const duration = url.searchParams.get('minutes') ?? '60';
  if (!/^[A-Z0-9]{3}$/.test(site) || !Object.hasOwn(PRODUCTS, product) || !['60', '120', '180'].includes(duration)) return null;
  return { site, product: product as Product, minutes: Number(duration) };
}
function frameTime(key: unknown, site: string, product: Product): number | null {
  if (typeof key !== 'string') return null;
  const parts = /^([A-Z0-9]{3})_(N0B|N0G|N0C|N0X)_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})$/.exec(key);
  if (!parts || parts[1] !== site || parts[2] !== product) return null;
  const iso = `${parts[3]}-${parts[4]}-${parts[5]}T${parts[6]}:${parts[7]}:${parts[8]}Z`;
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString() === iso.replace('Z', '.000Z') ? time : null;
}
async function upstream(env: Env, path: string, accept: string, fetchImpl: typeof fetch, consume: (response: Response) => Promise<Response>): Promise<Response> {
  const key = env.WEATHERPOWER_API_KEY?.trim();
  if (!key) return failure('weatherpower-not-configured', 503);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const options: RequestInit = { headers: { 'X-API-Key': key, accept }, signal: controller.signal, redirect: 'manual' };
    let target = new URL(BASE + path);
    let response = await fetchImpl(target.toString(), options);
    // The public front door redirects to the provider-owned render host. Never
    // forward a Worker secret to arbitrary Location hosts or unrelated paths.
    for (let hop = 0; hop < 2 && [301, 302, 303, 307, 308].includes(response.status); hop++) {
      const location = response.headers.get('location');
      if (!location) return failure('weatherpower-invalid-redirect');
      target = new URL(location, target);
      const expectedPath = path.split('?')[0];
      if (!['https://weatherpower.app', 'https://render.weatherpower.app'].includes(target.origin) || target.username || target.password ||
          !['/wpcc-render/v1/radar', '/v1/radar', '/api/radar'].some(prefix => target.pathname === prefix + expectedPath)) return failure('weatherpower-invalid-redirect');
      response = await fetchImpl(target.toString(), options);
    }
    if (!response.ok) {
      const failed = failure('weatherpower-upstream-unavailable', response.status === 429 ? 429 : 502);
      failed.headers.set('Retry-After', response.headers.get('Retry-After') ?? '30');
      return failed;
    }
    return await consume(response);
  } catch { return failure(controller.signal.aborted ? 'weatherpower-timeout' : 'weatherpower-invalid-response'); }
  finally { clearTimeout(timer); }
}
async function history(env: Env, args: Selection, fetchImpl: typeof fetch): Promise<Response> {
  const identity = `${args.site}:${args.product}:${args.minutes}`;
  let task = pending.get(identity);
  if (!task) {
    if (pending.size >= 32) return failure('weatherpower-busy', 503);
    task = upstream(env, `/history?site=${args.site}&product=${args.product}&minutes=${args.minutes}`, 'application/json', fetchImpl, async response => {
      const body = await response.json() as any;
      if (body.site !== args.site || body.product !== args.product || body.units !== PRODUCTS[args.product].units || !Array.isArray(body.frames)) return failure('weatherpower-identity-mismatch');
      if (!body.frames.length) return failure('weatherpower-no-scans', 503);
      if (body.frames.length > 512) return failure('weatherpower-invalid-response');
      const scans = new Map<string, { frame: string; validTime: string; site: string; product: Product; maxZoom: number }>();
      const now = Date.now();
      for (const item of body.frames) {
        const time = frameTime(item.key, args.site, args.product);
        if (time === null || time !== Date.parse(item.valid) || time > now + 60_000) return failure('weatherpower-frame-identity-mismatch');
        if (time >= now - args.minutes * 60_000) scans.set(item.key, { frame: item.key, validTime: new Date(time).toISOString(), site: args.site, product: args.product, maxZoom: 16 });
      }
      const frames = [...scans.values()].sort((a, b) => a.validTime.localeCompare(b.validTime)).slice(-60);
      if (!frames.length || now - Date.parse(frames.at(-1)!.validTime) > MAX_AGE_MS) return failure('weatherpower-stale-scans', 503);
      return json({ ok: true, source: 'weatherpower', attribution: 'Data: WeatherPower', site: args.site, product: args.product,
        units: PRODUCTS[args.product].units, productLabel: PRODUCTS[args.product].label, historyMinutes: args.minutes,
        maxFrameAgeMinutes: args.minutes, staleAfterMinutes: 30, maxZoom: 16, tileDelivery: 'weatherpower-immutable-frame', frames });
    }).finally(() => pending.delete(identity));
    pending.set(identity, task);
  }
  return (await task).clone();
}

export async function handleWeatherPowerLevel3(request: Request, env: Env, ctx: Pick<ExecutionContext, 'waitUntil'>, cache: Pick<Cache, 'match' | 'put'>, fetchImpl: typeof fetch = protectedWeatherPowerFetch(env)): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== 'GET') return failure('method-not-allowed', 405);
  const args = selection(url);
  if (!args) return failure('invalid-level3-site-product-or-duration', 400);
  if ((args.product === 'N0C' || args.product === 'N0X') && env.WEATHERPOWER_DUALPOL_ENABLED !== '1') return failure('weatherpower-product-not-enabled', 503);
  const timeline = url.pathname === `${ROUTE}/timeline`;
  const tile = new RegExp(`^${ROUTE}/tiles/(\\d+)/(\\d+)/(\\d+)\\.png$`).exec(url.pathname);
  if (!timeline && !tile) return failure('invalid-level3-route', 404);
  const key = url.searchParams.get('frame') ?? '';
  if (tile) {
    const [z, x, y] = tile.slice(1).map(Number);
    const scanTime = frameTime(key, args.site, args.product);
    if (scanTime === null || scanTime > Date.now() + 60_000 || scanTime < Date.now() - 6 * 3600_000 || z > 16 || x >= 2 ** z || y >= 2 ** z) return failure('invalid-level3-frame-or-tile', 400);
  }
  // Versioned canonical identities exclude arbitrary query strings and hosts.
  const identity = timeline ? `history/${args.site}/${args.product}/${args.minutes}` : `tile/${args.site}/${args.product}/${key}/${tile![1]}/${tile![2]}/${tile![3]}`;
  const cacheKey = new Request(`https://cache.omniwx.internal/weatherpower/level3/v1/${identity}`);
  const ttl = timeline ? 60 : 86400;
  const cached = await cache.match(cacheKey);
  if (cached) {
    const age = Math.max(0, Math.floor((Date.now() - Number(cached.headers.get('x-omni-cached-at'))) / 1000));
    const body = timeline ? await cached.clone().json() as any : null;
    const newest = body?.frames?.at(-1)?.validTime;
    if (age <= ttl && (!timeline || Date.now() - Date.parse(newest) <= MAX_AGE_MS)) {
      const headers = new Headers(cached.headers); headers.set('x-omni-cache-hit', '1'); headers.set('age', String(age));
      return new Response(cached.body, { headers });
    }
  }
  const fresh = timeline ? await history(env, args, fetchImpl) : await upstream(env, `/tile/${encodeURIComponent(key)}/${tile![1]}/${tile![2]}/${tile![3]}.png`, 'image/png', fetchImpl, async response => {
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length > 2_000_000 || [137,80,78,71,13,10,26,10].some((b, i) => bytes[i] !== b)) return failure('weatherpower-invalid-png');
    return new Response(buffer, { headers: { 'content-type': 'image/png', 'x-omni-radar-frame': key } });
  });
  if (!fresh.ok) return fresh;
  const headers = new Headers(fresh.headers);
  headers.set('cache-control', `public, max-age=${ttl}`);
  headers.set('x-omni-cached-at', String(Date.now())); headers.set('x-omni-cache-hit', '0');
  headers.set('x-omni-radar-source', 'weatherpower-level3'); headers.set('x-omni-attribution', 'Data: WeatherPower');
  const out = new Response(fresh.body, { headers });
  ctx.waitUntil(cache.put(cacheKey, out.clone()).catch(() => undefined));
  return out;
}
