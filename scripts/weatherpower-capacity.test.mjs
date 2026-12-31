import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults,model,simulate,economics } from './weatherpower-capacity.mjs';

test('capacity separates MAU, DAU, concurrency, sessions and upstream HTTP hops',()=>{
  const row=model(1000,'expected');
  assert.equal(row.dau,300);
  assert.equal(row.peakConcurrent,30);
  assert.equal(row.sessionsPerDay,600);
  assert.equal(row.appTilesPerDay,288000);
  assert.ok(Math.abs(row.workerPerDay-104400)<1e-7);
  assert.ok(row.upstreamHopsPerDay<row.doPerDay);
  assert.equal(row.incrementalProviderUsd,null);
});
test('shared cache coalesces one thousand simultaneous identical tiles',()=>{
  const result=simulate({users:1000,frames:1,tiles:1,loops:1});
  assert.equal(result.origin,1);assert.equal(result.coalesced,999);
  assert.equal(result.gateway,1000);
});
test('shared warm cache avoids upstream across edge locations and loops reuse device tiles',()=>{
  const result=simulate({users:100,edges:10,frames:2,tiles:2,loops:2,warm:true});
  assert.equal(result.origin,0);assert.equal(result.deviceHits,400);
  assert.equal(result.sharedHits,40);assert.equal(result.edgeHits,360);
});
test('distributed coverage increases cold requests and bounded storage evicts',()=>{
  const shared=simulate({users:100,regions:1,frames:2,tiles:2,loops:1});
  const distributed=simulate({users:100,regions:100,frames:2,tiles:2,loops:1,capacity:20});
  assert.equal(shared.origin,4);assert.equal(distributed.origin,400);
  assert.equal(distributed.evictions,380);
});
test('overload flags do not turn offered demand into tested capacity',()=>{
  assert.equal(model(100000,'heavy').hopBudgetExceeded,true);
  assert.equal(model(100000,'heavy').retentionPressure,true);
  assert.equal(model(100,'conservative').hopBudgetExceeded,false);
});
test('subscription model never treats all active users as subscribers',()=>{
  const result=economics(model(1000,'expected'),0.02);
  assert.equal(result.subscribers,20);
  assert.equal(result.gross,119.80000000000001);
  assert.ok(Math.abs(result.remaining-(119.8*.85-result.radarUsd))<1e-9);
});
test('all modeled costs include a base floor and account allowance sensitivity',()=>{
  for(const profile of Object.keys(defaults.profiles)) for(const mau of defaults.mau) {
    const row=model(mau,profile);
    assert.ok(row.costUsd>=5);
    assert.ok(row.costAllowancesConsumedUsd>=row.costUsd);
    assert.ok(Number.isFinite(row.costPerMau));
    assert.ok(row.workerTileOriginAvoidance>=0 && row.workerTileOriginAvoidance<=1);
  }
});
