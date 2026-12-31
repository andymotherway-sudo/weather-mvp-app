// Read-only Cloudflare aggregate queries using the existing WSL Wrangler session.
// No provider calls, no token output, no configuration changes or token refresh.
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const account = 'a1561bb2f8e98807e19f7ba727a55612';
const script = 'omniwx-api-production';
const output = process.argv[2];
if (!output) throw Error('Pass an output JSON file path');
try {
  const config = readFileSync(resolve(homedir(), '.config/.wrangler/config/default.toml'), 'utf8');
  const token = /^oauth_token\s*=\s*"([^"]+)"/m.exec(config)?.[1];
  if (!token) throw Error('No session');
  const request = async (path, body) => {
    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    return { http: response.status, data: result.data, result: result.result, errorCount: result.errors?.length ?? 0 };
  };
  const end = new Date().toISOString();
  const records = { collectedAt: end, evidence: 'Live read-only adaptive aggregate estimates; not unique users/tiles', windows: [] };
  for (const hours of [2,24]) {
    const start = new Date(Date.parse(end)-hours*3600000).toISOString();
    const variables = { account, start, end };
    const invocations = await request('/graphql', { variables, query: `query($account:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$account}){workersInvocationsAdaptive(limit:100,filter:{scriptName:"${script}",datetime_geq:$start,datetime_leq:$end}){sum{requests subrequests errors} dimensions{status}}}}}` });
    const provider = await request('/graphql', { variables, query: `query($account:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$account}){workersSubrequestsAdaptiveGroups(limit:1000,filter:{scriptName:"${script}",hostname_in:["weatherpower.app","render.weatherpower.app"],datetime_geq:$start,datetime_leq:$end}){avg{sampleInterval} sum{subrequests responseBodySize} dimensions{hostname httpResponseStatus scriptVersion}}}}}` });
    records.windows.push({ hours, start, end, invocations, provider });
  }
  const deployment = await request(`/accounts/${account}/workers/scripts/${script}/deployments`);
  const start=new Date(Date.parse(end)-24*3600000).toISOString();
  records.cpu=await request('/graphql',{variables:{account,start,end},query:`query($account:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$account}){workersInvocationsAdaptive(limit:20,filter:{scriptName:"${script}",datetime_geq:$start,datetime_leq:$end}){quantiles{cpuTimeP50 cpuTimeP99} sum{requests}}}}}`});
  // Account-wide totals: do not attribute other namespaces to WeatherPower.
  records.durableObjects=await request('/graphql',{variables:{account,start,end},query:`query($account:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$account}){durableObjectsInvocationsAdaptiveGroups(limit:100,filter:{datetime_geq:$start,datetime_leq:$end}){sum{requests responseBodySize}} durableObjectsPeriodicGroups(limit:100,filter:{datetime_geq:$start,datetime_leq:$end}){sum{cpuTime}} durableObjectsStorageGroups(limit:100,filter:{datetime_geq:$start,datetime_leq:$end}){max{storedBytes}}}}}`});
  records.sql=await request('/graphql',{variables:{account,start,end},query:`query($account:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$account}){durableObjectsSqlStorageGroups(limit:100,filter:{datetime_geq:$start,datetime_leq:$end}){sum{rowsRead rowsWritten}}}}}`});
  if(records.sql.errorCount)records.sqlSchema=await request('/graphql',{query:'{__type(name:"AccountDurableObjectsSqlStorageGroupsSum"){fields{name}}}'});
  records.deployments = { http: deployment.http, errorCount: deployment.errorCount, deployments: deployment.result?.deployments?.map(d=>({ created_on:d.created_on, versions:d.versions })) };
  const subscriptions = await request(`/accounts/${account}/subscriptions`);
  records.billingAccess = { http:subscriptions.http, errorCount:subscriptions.errorCount }; // Never dump billing/account records.
  records.probeTokenAvailable = Boolean(process.env.WEATHERPOWER_PROBE_TOKEN);
  if (process.env.WEATHERPOWER_PROBE_TOKEN) {
    const response = await fetch('https://omniwx-api-production.omniwx.workers.dev/internal/weatherpower/gateway-stats', {
      headers:{ authorization:`Bearer ${process.env.WEATHERPOWER_PROBE_TOKEN}` }, signal:AbortSignal.timeout(15000),
    });
    records.gateway = { http:response.status, ...(response.ok ? { aggregates:await response.json() } : {}) };
  }
  writeFileSync(output, JSON.stringify(records,null,2)+'\n');
  console.log(JSON.stringify(records));
} catch {
  console.error('Read-only telemetry unavailable; no credentials or upstream errors printed.');
  process.exitCode = 1;
}
