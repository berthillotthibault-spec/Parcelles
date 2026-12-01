import test from 'node:test';
import assert from 'node:assert/strict';
import {runQueue,retryDelay,queueOrder} from './ndvi-map.js';

test('délai de nouvelle tentative croissant et plafonné', ()=>{
  assert.equal(retryDelay(0),2000);assert.equal(retryDelay(1),4000);assert.equal(retryDelay(2),8000);assert.equal(retryDelay(10),30000);
});

test('file : une erreur transitoire est relancée puis réussit', async()=>{
  const calls=new Map(),waits=[];
  const r=await runQueue(['a','b'],async item=>{const n=(calls.get(item)||0)+1;calls.set(item,n);if(item==='a'&&n<3)throw Error('HTTP 503');return item;},
    {concurrency:2,retries:2,sleep:async ms=>{waits.push(ms);}});
  assert.equal(r.ok,2);assert.equal(r.failed,0);assert.equal(r.retried,2);
  assert.deepEqual(waits,[2000,4000]);
});

test('file : au-delà du nombre de tentatives, un seul échec compté', async()=>{
  const r=await runQueue(['a'],async()=>{throw Error('HTTP 500');},{retries:2,sleep:async()=>{}});
  assert.equal(r.ok,0);assert.equal(r.failed,1);assert.equal(r.results[0].attempts,3);
});

test('file : une erreur fatale (autorisation) n est pas relancée et arrête la file', async()=>{
  let calls=0;
  const r=await runQueue(['a','b','c'],async()=>{calls++;throw Error('Compte non autorisé pour ce service satellite.');},
    {concurrency:1,retries:2,stopOn:e=>/autoris/.test(e.message),sleep:async()=>{}});
  assert.equal(calls,1);assert.ok(r.stopped);
});

test('file : annulation pendant l attente, pas de nouvelle tentative', async()=>{
  const ctrl=new AbortController();let calls=0;
  const r=await runQueue(['a'],async()=>{calls++;throw Error('HTTP 503');},{signal:ctrl.signal,retries:3,sleep:async()=>{ctrl.abort();}});
  assert.equal(calls,1);assert.equal(r.cancelled,true);
});

test('ordre : la parcelle affichée passe en tête, sans changer le reste', ()=>{
  const items=[{id:'1'},{id:'2'},{id:'3'}];
  assert.deepEqual(queueOrder(items,'3').map(p=>p.id),['3','1','2']);
  assert.deepEqual(queueOrder(items,'9').map(p=>p.id),['1','2','3']);
  assert.deepEqual(queueOrder(items,'1').map(p=>p.id),['1','2','3']);
});

import {nextRetryAt} from './ndvi-map.js';
test('reprise le même jour : 15 min, 30 min, 1 h puis abandon', ()=>{
  const day=new Date(2026,5,10,8,0,0).getTime(),min=60000;
  const f1={at:day,attempts:1};
  assert.equal(nextRetryAt(f1,day),day+15*min);
  assert.equal(nextRetryAt({at:day,attempts:2},day),day+30*min);
  assert.equal(nextRetryAt({at:day,attempts:3},day),day+60*min);
  assert.equal(nextRetryAt({at:day,attempts:4},day),null);
});
test('reprise jamais le lendemain', ()=>{
  const late=new Date(2026,5,10,23,50,0).getTime();
  assert.equal(nextRetryAt({at:late,attempts:1},late),null);
  assert.equal(nextRetryAt(null,late),null);
});

// Reprises du jour : plan (en échec, dues, hors connexion) et nettoyage des échecs d'un autre jour.
test('plan de reprise : échecs du jour, dus, bloqués hors connexion', async()=>{
  const {retryPlan,pruneRetryMemo}=await import('./ndvi-map.js');
  const t0=new Date(2026,5,10,9,0,0).getTime(),now=t0+60000;
  const memo={a:{at:t0,attempts:1},b:{at:t0,attempts:4},c:{offline:true},d:{at:t0-86400000,attempts:1}};
  const plan=retryPlan(memo,{now});
  assert.deepEqual(plan.ids,['a','b']);
  assert.deepEqual(plan.due,['a'],'b a épuisé ses essais, a reste à reprendre');
  assert.deepEqual(plan.offline,['c']);
  assert.equal(plan.next,t0+15*60000);
  assert.deepEqual(Object.keys(pruneRetryMemo(memo,now)).sort(),['a','b','c']);
  assert.deepEqual(retryPlan({},{now}),{ids:[],due:[],offline:[],next:null});
});
