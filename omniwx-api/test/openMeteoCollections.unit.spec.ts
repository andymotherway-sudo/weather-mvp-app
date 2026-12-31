import {afterEach,expect,it,vi} from 'vitest';
import {fetchOpenMeteoPointBatch,fetchOpenMeteoCollection,withOpenMeteoContext} from '../src/services/openMeteoProvider';
afterEach(()=>vi.restoreAllMocks());
function fixture(){
 const data=new Map<string,Response>();
 const cache={match:async(r:Request)=>data.get(r.url)?.clone(),put:async(r:Request,v:Response)=>{data.set(r.url,v.clone());}};
 const env={OPEN_METEO_MODE:'commercial',OPEN_METEO_API_KEY:'test-only-key'};
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async(input)=>{
  const url=new URL(String(input));
  const rows=url.searchParams.get('latitude')!.split(',').map(latitude=>({latitude:Number(latitude),hourly:{time:['2026-12-30T00:00','2026-12-30T01:00'],cloud_cover:[null,0]}}));
  return Response.json(rows.length===1?rows[0]:rows);
 });
 return {cache,env,spy,data};
}
const url=(lat:string,lon:string)=>`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=cloud_cover&start_hour=2026-12-30T00:00&end_hour=2026-12-30T23:00&timezone=GMT`;
it('reuses overlapping exact points across differently ordered batches without losing null or zero',async()=>{
 const f=fixture();const signal=new AbortController().signal;
 await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(url('32,33','-110,-111'),signal));
 const next=await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(url('34,32','-112,-110'),signal));
 expect(f.spy).toHaveBeenCalledTimes(2);
 expect(new URL(String(f.spy.mock.calls[1][0])).searchParams.get('latitude')).toBe('34');
 const rows:any=await next.json();expect(rows.map((r:any)=>r.latitude)).toEqual([34,32]);expect(rows[1].hourly.cloud_cover).toEqual([null,0]);
 await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(url('32,34','-110,-112'),signal));expect(f.spy).toHaveBeenCalledTimes(2);
});
it('does not reuse a different day, model, coordinate or namespace',async()=>{
 const f=fixture();const signal=new AbortController().signal;const base=url('32','-110');
 for(const u of [base,base.replaceAll('2026-12-30','2026-12-31'),base+'&models=gfs_seamless',url('32.001','-110')])await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(u,signal));
 await withOpenMeteoContext({...f,env:{...f.env,OPEN_METEO_CACHE_NAMESPACE:'v2'}},()=>fetchOpenMeteoPointBatch(base,signal));
 expect(f.spy).toHaveBeenCalledTimes(5);
});
it('rejects incomplete batches and cannot serve cached points after disabling the provider',async()=>{
 const f=fixture();const signal=new AbortController().signal;
 f.spy.mockResolvedValueOnce(Response.json({hourly:{time:[]}}));
 expect((await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(url('32,33','-110,-111'),signal))).status).toBe(502);
 expect([...f.data.keys()].filter(k=>k.includes('/points/'))).toHaveLength(0);
 expect((await withOpenMeteoContext({...f,env:{...f.env,OPEN_METEO_MODE:'disabled'}},()=>fetchOpenMeteoPointBatch(url('32','-110'),signal))).status).toBe(503);
});
it('fixed collection policy caches for 15 minutes while ordinary requests remain separate',async()=>{
 const f=fixture();const signal=new AbortController().signal;
 const a=await withOpenMeteoContext(f,()=>fetchOpenMeteoCollection(url('32','-110'),signal,900));expect(a.headers.get('cache-control')).toContain('900');
 await withOpenMeteoContext(f,()=>fetchOpenMeteoCollection(url('32','-110'),signal,900));expect(f.spy).toHaveBeenCalledTimes(1);
 const b=await withOpenMeteoContext(f,()=>fetchOpenMeteoCollection(url('32','-110'),signal,120));expect(b.headers.get('cache-control')).toContain('120');expect(f.spy).toHaveBeenCalledTimes(2);
});
it('point promotion cannot restart the age of an existing raw response',async()=>{
 const f=fixture();const signal=new AbortController().signal;const u=url('32','-110');
 await withOpenMeteoContext(f,()=>fetchOpenMeteoCollection(u,signal,120));
 for(const [key,response] of f.data){
  const headers=new Headers(response.headers);headers.set('x-omni-fetched-at',new Date(Date.now()-60_000).toISOString());
  f.data.set(key,new Response(await response.text(),{headers}));
 }
 await withOpenMeteoContext(f,()=>fetchOpenMeteoPointBatch(u,signal));
 expect(f.spy).toHaveBeenCalledTimes(1);
 const point=[...f.data].find(([key])=>key.includes('/points/'))![1];
 const ttl=Number(point.headers.get('cache-control')!.split('=')[1]);expect(ttl).toBeGreaterThan(0);expect(ttl).toBeLessThanOrEqual(60);
});
