import { retryAfterSeconds, type WeatherPowerGatewayEnv } from './weatherPowerGatewayClient';
import { weatherPowerDimensions } from './weatherPowerMetrics';

// Pacing applies only to cold upstream work, never to cache hits or users.
// These defaults require staging validation; they are not a provider allowance.
// Every HTTP hop counts. There is deliberately no daily service cutoff.
export const WEATHERPOWER_BUDGET = { concurrent: 8, perSecond: 16, pending: 128, deadlineMs: 10_000, queueMs: 3_000 } as const;
const CACHE_BYTES = 512 * 1024 * 1024;
const CACHE_ROWS = 20_000;
const BODY_BYTES = 2_000_000;
function configuredLimit(value: string | undefined, fallback: number, maximum: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  // A malformed override must not disable protection.
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : 1;
}
type Cached = { body: ArrayBuffer; mime: string; expires: number; touched: number };
const errorResponse = (status: number, seconds: number, reason: string) => new Response(JSON.stringify({ ok: false, error: reason }), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': String(Math.max(1, Math.ceil(seconds))) },
});

export function allowedWeatherPowerTarget(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (!['https://weatherpower.app', 'https://render.weatherpower.app'].includes(u.origin) || u.username || u.password || u.hash) return null;
    if (u.pathname === '/wpcc-api/v1/sounding') {
      if (u.origin !== 'https://weatherpower.app' || [...u.searchParams.keys()].some(k => !['lat','lon','model'].includes(k))) return null;
      const lat=Number(u.searchParams.get('lat')),lon=Number(u.searchParams.get('lon'));
      if (!u.searchParams.has('lat') || !u.searchParams.has('lon') || !Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lon) || Math.abs(lon)>180 || !['hrrr','gfs'].includes(u.searchParams.get('model') ?? '')) return null;
    } else if (!/^\/(?:wpcc-render\/)?(?:v1|api)\/(?:radar|mrms)\/(?:history|products|tile\/[^/]{1,512}\/\d{1,2}\/\d{1,6}\/\d{1,6}\.png)$/.test(u.pathname)) return null;
    if (u.href.length > 1800) return null;
    u.searchParams.sort(); return u;
  } catch { return null; }
}

/** One namespace/name for all products, tiles, histories and diagnostic calls. */
export class WeatherPowerGateway {
  private sql: SqlStorage;
  private pending = new Map<string, Promise<Response>>();
  // Bounded, process-lifetime aggregates: diagnostic reads never expose tile
  // keys, sites, coordinates or credentials, and do not add SQL writes per hit.
  private diagnostics = { since: Date.now(), requests: 0, completed: 0, durationMs: 0, maxDurationMs: 0, cacheFailures: 0 };
  private dimensions: Record<string, number> = {};
  // Injectable only in local tests; callers cannot supply a fetch implementation.
  fetchProvider: typeof fetch = (input, init) => fetch(input, init);
  constructor(private ctx: DurableObjectState, private env: WeatherPowerGatewayEnv) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS control (key TEXT PRIMARY KEY, value REAL NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (at REAL NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS attempts_at ON attempts(at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS leases (key TEXT PRIMARY KEY, expires REAL NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY, body BLOB NOT NULL, mime TEXT NOT NULL, expires REAL NOT NULL, bytes INTEGER NOT NULL, touched REAL NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS responses_expiry ON responses(expires)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS responses_lru ON responses(touched)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS failures (key TEXT PRIMARY KEY, status INTEGER NOT NULL, expires REAL NOT NULL)');
    // Initialize once, including when upgrading a cache created by an older
    // gateway. Subsequent admissions must not scan every retained tile.
    if (!this.sql.exec<{key:string}>("SELECT key FROM control WHERE key='cache-rows'").toArray().length) {
      this.ctx.storage.transactionSync(() => {
        const totals=this.sql.exec<{bytes:number;rows:number}>('SELECT COALESCE(SUM(bytes),0) AS bytes,COUNT(*) AS rows FROM responses').one();
        this.set('cache-bytes',totals.bytes);this.set('cache-rows',totals.rows);
      });
    }
  }
  private value(key: string) { return this.sql.exec<{value:number}>('SELECT value FROM control WHERE key=?', key).toArray()[0]?.value ?? 0; }
  private set(key: string, value: number) { this.sql.exec('INSERT OR REPLACE INTO control VALUES (?,?)', key, value); }
  private count(name: string) { this.set('metric:'+name, this.value('metric:'+name)+1); }
  private cached(key: string, now: number) {
    const row=this.sql.exec<Cached>('SELECT body,mime,expires,touched FROM responses WHERE key=? AND expires>?', key, now).toArray()[0];
    if (!row) return null;
    // Repeated playback must not rewrite the BLOB row and LRU index every hit.
    // One-minute LRU precision affects eviction order, never content expiry.
    if (now - row.touched >= 60_000) this.sql.exec('UPDATE responses SET touched=? WHERE key=?',now,key);
    this.count('shared-hit');
    return new Response(row.body,{headers:{'Content-Type':row.mime,'x-omni-provider-cache':'shared-hit'}});
  }
  private put(key: string, body: ArrayBuffer, mime: string, ttl: number) {
    const now=Date.now();
    this.ctx.storage.transactionSync(() => {
      const expired=this.sql.exec<{bytes:number;rows:number}>('SELECT COALESCE(SUM(bytes),0) AS bytes,COUNT(*) AS rows FROM responses WHERE expires<=?',now).one();
      this.sql.exec('DELETE FROM responses WHERE expires<=?',now);
      const replaced=this.sql.exec<{bytes:number}>('SELECT bytes FROM responses WHERE key=?',key).toArray()[0];
      this.sql.exec('INSERT OR REPLACE INTO responses VALUES (?,?,?,?,?,?)',key,body,mime,now+ttl,body.byteLength,now);
      const totals={bytes:this.value('cache-bytes')-expired.bytes-(replaced?.bytes ?? 0)+body.byteLength,rows:this.value('cache-rows')-expired.rows+(replaced?0:1)};
      while(totals.bytes>CACHE_BYTES || totals.rows>CACHE_ROWS){
        const oldest=this.sql.exec<{key:string;bytes:number}>('SELECT key,bytes FROM responses ORDER BY touched LIMIT 1').one();
        this.sql.exec('DELETE FROM responses WHERE key=?',oldest.key);totals.bytes-=oldest.bytes;totals.rows--;
      }
      this.set('cache-bytes',totals.bytes);this.set('cache-rows',totals.rows);
    });
  }
  private cooldown(now: number) { return Math.max(0, this.value('cooldown-until')-now); }
  private async reserve(deadline: number): Promise<Response | null> {
    while (Date.now()<deadline) {
      const now=Date.now(),cooldown=this.cooldown(now);
      if(cooldown) {this.count('cooldown-rejected');return errorResponse(429,cooldown/1000,'weatherpower-cooldown');}
      const day=Math.floor(now/86400000);
      if(this.value('day')!==day){this.set('day',day);this.set('day-count',0);}
      this.sql.exec('DELETE FROM attempts WHERE at<=?',now-1000);
      const second=this.sql.exec<{n:number;oldest:number}>('SELECT COUNT(*) AS n,MIN(at) AS oldest FROM attempts WHERE at>?',now-1000).one();
      if(second.n<configuredLimit(this.env.WEATHERPOWER_REQUESTS_PER_SECOND,WEATHERPOWER_BUDGET.perSecond,128)){
        this.sql.exec('INSERT INTO attempts VALUES (?)',now);this.set('day-count',this.value('day-count')+1);this.count('upstream-attempt');return null;
      }
      await new Promise(resolve=>setTimeout(resolve,Math.max(1,Math.min(250,second.oldest+1001-now))));
    }
    this.count('budget-rejected');return errorResponse(429,2,'weatherpower-busy');
  }
  async fetch(request: Request): Promise<Response> {
    const measured = request.method === 'POST' && new URL(request.url).pathname === '/fetch';
    const started = Date.now();
    if (measured) this.diagnostics.requests++;
    try { return await this.handle(request); }
    catch {
      // Storage/control failures must fail closed, not bypass provider pacing.
      // Do not log exception text, which can contain SQL bindings or URLs.
      this.diagnostics.cacheFailures++;
      return errorResponse(503,15,'weatherpower-gateway-unavailable');
    } finally {
      if (measured) {
        const elapsed = Date.now() - started;
        this.diagnostics.completed++;
        this.diagnostics.durationMs += elapsed;
        this.diagnostics.maxDurationMs = Math.max(this.diagnostics.maxDurationMs, elapsed);
      }
    }
  }
  private async handle(request: Request): Promise<Response> {
    if(request.method==='GET' && new URL(request.url).pathname==='/stats') {
      const cache=this.sql.exec<{bytes:number;entries:number}>('SELECT COALESCE(SUM(bytes),0) AS bytes,COUNT(*) AS entries FROM responses WHERE expires>?',Date.now()).one();
      const counters=Object.fromEntries(this.sql.exec<{key:string;value:number}>("SELECT key,value FROM control WHERE key LIKE 'metric:%'").toArray().map(row=>[row.key.slice(7),row.value]));
      return Response.json({cache,counters,processDiagnostics:{...this.diagnostics, dimensions:this.dimensions},pending:this.pending.size,cooldownSeconds:Math.ceil(this.cooldown(Date.now())/1000),concurrentLimit:configuredLimit(this.env.WEATHERPOWER_MAX_CONCURRENT,WEATHERPOWER_BUDGET.concurrent,64),httpHopsPerSecond:configuredLimit(this.env.WEATHERPOWER_REQUESTS_PER_SECOND,WEATHERPOWER_BUDGET.perSecond,128)}, {headers:{'cache-control':'no-store'}});
    }
    if(request.method!=='POST' || new URL(request.url).pathname!=='/fetch') return errorResponse(404,60,'not-found');
    let raw: unknown; try {const text=await request.text();if(text.length>2200)return errorResponse(400,60,'invalid-target');raw=JSON.parse(text).url;} catch{return errorResponse(400,60,'invalid-target');}
    const target=typeof raw==='string'?allowedWeatherPowerTarget(raw):null;
    if(!target) return errorResponse(400,60,'invalid-target');
    const dimension=Object.values(weatherPowerDimensions(target)).join(':');
    this.dimensions[dimension]=(this.dimensions[dimension] ?? 0)+1;
    const key=target.href;
    const cached=this.cached(key,Date.now());if(cached)return cached;
    const failure=this.sql.exec<{status:number;expires:number}>('SELECT status,expires FROM failures WHERE key=? AND expires>?',key,Date.now()).toArray()[0];
    if(failure)return errorResponse(failure.status,(failure.expires-Date.now())/1000,'weatherpower-retry-later');
    const inflight=this.pending.get(key);if(inflight){this.count('coalesced');return (await inflight).clone();}
    if(this.pending.size>=WEATHERPOWER_BUDGET.pending){this.count('queue-rejected');return errorResponse(429,3,'weatherpower-busy');}
    const task=this.load(target).then(response=>{
      if(!response.ok){
        const now=Date.now();
        this.sql.exec('DELETE FROM failures WHERE expires<=?',now);
        this.sql.exec('INSERT OR REPLACE INTO failures VALUES (?,?,?)',key,response.status,now+retryAfterSeconds(response.headers.get('retry-after'),now,1)*1000);
        this.sql.exec('DELETE FROM failures WHERE key IN (SELECT key FROM failures ORDER BY expires DESC LIMIT -1 OFFSET 2000)');
      }
      return response;
    }).finally(()=>this.pending.delete(key));this.pending.set(key,task);
    return (await task).clone();
  }
  private async load(original: URL): Promise<Response> {
    const key=original.href,started=Date.now(),deadline=started+WEATHERPOWER_BUDGET.deadlineMs;
    const apiKey=this.env.WEATHERPOWER_API_KEY?.trim();if(!apiKey)return errorResponse(503,60,'weatherpower-not-configured');
    let acquired=false;
    while(Date.now()<Math.min(deadline,started+WEATHERPOWER_BUDGET.queueMs)){
      const now=Date.now(),cooldown=this.cooldown(now);if(cooldown)return errorResponse(429,cooldown/1000,'weatherpower-cooldown');
      this.sql.exec('DELETE FROM leases WHERE expires<=?',now);
      const existing=this.sql.exec<{expires:number}>('SELECT expires FROM leases WHERE key=?',key).toArray()[0];
      if(existing)return errorResponse(429,(existing.expires-now)/1000,'weatherpower-in-flight');
      const active=this.sql.exec<{n:number}>('SELECT COUNT(*) AS n FROM leases').one().n;
      if(active<configuredLimit(this.env.WEATHERPOWER_MAX_CONCURRENT,WEATHERPOWER_BUDGET.concurrent,64)){this.sql.exec('INSERT INTO leases VALUES (?,?)',key,deadline+1000);acquired=true;break;}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(!acquired){this.count('queue-rejected');return errorResponse(429,3,'weatherpower-busy');}
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),Math.max(1,deadline-Date.now()));
    let status=0,bytes=0;
    const family=original.pathname.includes('/mrms/')?'mrms':original.pathname.includes('/radar/')?'level3':'diagnostic';
    const kind=original.pathname.includes('/tile/')?'tile':original.pathname.endsWith('/history')?'history':'diagnostic';
    try {
      let target=original;
      for(let hop=0;hop<3;hop++){
        const blocked=await this.reserve(deadline);if(blocked)return blocked;
        const response=await this.fetchProvider(target.href,{headers:{'X-API-Key':apiKey,accept:kind==='tile'?'image/png':'application/json'},signal:controller.signal,redirect:'manual'});
        status=response.status;
        if([301,302,303,307,308].includes(status)){
          const location=response.headers.get('location');await response.body?.cancel();
          const redirected=location?allowedWeatherPowerTarget(new URL(location,target).href):null;
          const normalize=(u:URL)=>u.pathname.replace(/^\/wpcc-render/,'').replace(/^\/api\//,'/v1/');
          if(!redirected || normalize(redirected)!==normalize(original) || redirected.search!==original.search)return errorResponse(502,60,'weatherpower-invalid-redirect');
          target=redirected;continue;
        }
        if(!response.ok){
          const cool=status===429?60:status>=500?15:[401,403,402].includes(status)?300:0;
          const delay=retryAfterSeconds(response.headers.get('retry-after'),Date.now(),cool||30);
          await response.body?.cancel();
          if(cool)this.set('cooldown-until',Math.max(this.value('cooldown-until'),Date.now()+delay*1000));
          this.count('upstream-status-'+status);
          return errorResponse(status===429?429:502,delay,'weatherpower-upstream-unavailable');
        }
        const reader=response.body?.getReader();if(!reader)return errorResponse(502,30,'weatherpower-empty-body');
        const chunks:Uint8Array[]=[];
        while(true){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>BODY_BYTES){await reader.cancel();return errorResponse(502,30,'weatherpower-body-too-large');}chunks.push(next.value);}
        const body=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
        const mime=kind==='tile'?'image/png':'application/json';
        if(kind==='tile' && [137,80,78,71,13,10,26,10].some((b,i)=>body[i]!==b))return errorResponse(502,30,'weatherpower-invalid-png');
        if(kind!=='tile'){try{JSON.parse(new TextDecoder().decode(body));}catch{return errorResponse(502,30,'weatherpower-invalid-json');}}
        // A bounded persistent cache survives restarts and is shared across edge locations.
        this.put(key,body.buffer,mime,kind==='tile'?86400000:kind==='history'?60000:300000);
        this.count('upstream-status-200');return new Response(body,{headers:{'Content-Type':mime,'x-omni-provider-cache':'miss'}});
      }
      return errorResponse(502,60,'weatherpower-redirect-limit');
    } catch (error) {
      // Never log exception text: upstream errors can include request details.
      const failureKind=error instanceof TypeError?'type-error':error instanceof DOMException?'dom-error':'runtime-error';
      console.info(JSON.stringify({event:'weatherpower-gateway-failure',family,kind,failureKind}));
      this.set('cooldown-until',Math.max(this.value('cooldown-until'),Date.now()+15000));this.count('upstream-network-error');
      return errorResponse(503,15,'weatherpower-unavailable');
    } finally {
      clearTimeout(timer);this.sql.exec('DELETE FROM leases WHERE key=?',key);
      console.info(JSON.stringify({event:'weatherpower-gateway',family,...weatherPowerDimensions(original),status,bytes,durationMs:Date.now()-started}));
    }
  }
}
