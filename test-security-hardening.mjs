import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {assistantEndpoint,buildRemoteRequest} from './remote-ai.js';
import {cleanDataKeys} from './utils.js';
import {createZip,readZip} from './zip-lite.js';

test('archives ordinaires : plafonds locaux de taille/quantité explicites sans perte silencieuse',async()=>{
  const zip=await createZip([{name:'legende.txt',data:'ble'},{name:'notice.txt',data:'mais'}]);
  assert.deepEqual((await readZip(zip)).map(r=>r.name),['legende.txt','notice.txt']);
  await assert.rejects(readZip(zip,{budget:{entry:3}}),/limite de décompression/);
  await assert.rejects(readZip(zip,{budget:{count:1}}),/trop d’entrées/);
  await assert.rejects(readZip(zip,{budget:{input:zip.size-1}}),/trop volumineux/);
  await assert.rejects(readZip(zip,{budget:{total:6}}),/limite de décompression/);
  assert.deepEqual((await readZip(zip,{budget:{entry:3},only:/legende/})).map(r=>r.name),['legende.txt']);
});

test('notifications : naviguer uniquement dans le périmètre de l’application',()=>{
  const code=readFileSync(new URL('./sw.js',import.meta.url),'utf8');
  const scope='https://parcelles.example/application/';
  const context={self:{registration:{scope},addEventListener(){}},URL};
  const resolve=runInNewContext(code+'\nnotificationTarget',context);
  assert.equal(resolve('./index.html#parcels',scope),scope+'index.html#parcels');
  assert.equal(resolve('https://aide.example/notice',scope),scope+'index.html#today');
  assert.equal(resolve('/documentation/',scope),scope+'index.html#today');
  assert.equal(resolve(undefined,scope),scope+'index.html#today');
});

test('assistant : endpoint HTTPS et contexte minimal par défaut',()=>{
  assert.equal(assistantEndpoint('https://assistant.example/v1').origin,'https://assistant.example');
  assert.throws(()=>assistantEndpoint('http://assistant.example/v1'),/HTTPS/);
  assert.throws(()=>assistantEndpoint('https://user@example.com/v1'),/identifiants/);
  const state={parcelles:[{id:'p',nom:'Prairie fictive',commune:'Commune du Test'}],assistantMessages:[{role:'user',text:'Note de démonstration privée'}]};
  const {body}=buildRemoteRequest({question:'Prairie fictive',state,context:{summary:{test:'ne doit pas être joint'}}});
  assert.equal(body.question,'Parcelle #1');assert.equal(body.context.summary,null);
  assert.equal(JSON.stringify(body).includes('Commune du Test'),false);
  assert.deepEqual(body.context.conversation,[]);
});

test('données importées : retirer les clés structurelles sans altérer la fiche',()=>{
  const obj=JSON.parse('{"nom":"Prairie","items":[{"constructor":"métadonnée","titre":"Blé"}],"metadata":{"prototype":"structure"}}');
  assert.deepEqual(cleanDataKeys(obj),{nom:'Prairie',items:[{titre:'Blé'}],metadata:{}});
  assert.equal(obj.items[0].constructor,'métadonnée');
});


test('copie d’assistance : lecture authentifiée sans lien nu, redirection ou secret dans l’URL',async()=>{
  const {readSupportCopy}=await import('./support-access.js');
  const sample=await readSupportCopy({bucket:'demo.appspot.com',uid:'compte-fictif',
    user:{getIdToken:async()=> 'jeton-de-test'},
    fetchImpl:async(url,request)=>{
      const parsed=new URL(url);
      assert.equal(parsed.origin,'https://firebasestorage.googleapis.com');
      assert.equal(parsed.searchParams.get('alt'),'media');
      assert.equal(parsed.searchParams.has('token'),false);
      assert.equal(request.headers.Authorization,'Firebase jeton-de-test');
      assert.equal(request.redirect,'error');
      return {ok:true,json:async()=>({ok:true})};
    }});
  assert.deepEqual(sample,{ok:true});
});


test('fiches machine en cache : pas après expiration serveur, ni après sept jours hors ligne',async()=>{
  const {cachedSheet}=await import('./terrain-fiche.js');
  const day=86400000, updatedAt=1200000000000, now=updatedAt+365*day;
  const doc={active:true,updatedAt}, at=now-day;
  assert.equal(cachedSheet({doc,at},now-1),doc);
  assert.equal(cachedSheet({doc,at},now),null);
  assert.equal(cachedSheet({doc,at:updatedAt},updatedAt+7*day),null);
  assert.equal(cachedSheet({doc,at:now+1},now),null);
  assert.equal(cachedSheet({doc:{...doc,active:false},at},now-1),null);
  assert.equal(cachedSheet({doc:{active:true},at},now-1),null);
});

test('purge des chantiers : plan atomique à version fixée, jamais sur une cible ouverte, hors périmètre ou trop grosse',async()=>{
  const {closedSitePurgeWrites}=await import('./tools/worker-passkeys.example.js');
  const env={FIREBASE_PROJECT_ID:'demo-parcelles'};
  const path='workspaces/demo/liveSites/banc', revision='2026-12-01T10:00:00.123456Z';
  const site={path,revision,status:'closed',purgeAt:100}; const now=150;
  const event=path+'/events/ev1';
  const writes=closedSitePurgeWrites(env,site,[event],now);
  assert.equal(writes.length,2);
  assert.deepEqual(writes[0].currentDocument,{updateTime:revision});
  assert.equal(writes[1].delete.endsWith(event),true);
  assert.equal(closedSitePurgeWrites(env,site,Array.from({length:399},(_,i)=>path+'/tickets/'+i),now).length,400);
  for (const [source,children] of [
    [{...site,status:'open'},[event]],[{...site,purgeAt:now},[event]],[{...site,revision:''},[event]],
    [site,['workspaces/autre/liveSites/banc/tickets/t']],[site,[event,event]],
    [site,Array.from({length:400},(_,i)=>path+'/tickets/'+i)]
  ]) assert.equal(closedSitePurgeWrites(env,source,children,now),null);
});
