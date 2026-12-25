// n° 137 (étape 2) : stockage de l’état par collection dans IndexedDB.
// Doublure IndexedDB en mémoire (fake-indexeddb n’est pas installé) : transactions sérialisées, copie à l’écriture
// et à la lecture, validation à la fin seulement (abandon = rien d’écrit), échec injectable au milieu d’une transaction.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {Store,emptyState,stateStamp,planCollections,collectionFingerprints,DEMO_WORKSPACE_ID} from './state.js';
import {StorageService,STATE_FORMAT,stateMetaKey,stateCollectionKey,assembleStateEntries,isStateMarker} from './storage.js';
import {APP_VERSION} from './utils.js';

const compare=(a,b)=>a<b?-1:a>b?1:0;
class FakeKeyRange{
  constructor(lower,upper,lowerOpen=false,upperOpen=false){Object.assign(this,{lower,upper,lowerOpen,upperOpen});}
  static bound(lower,upper,lowerOpen,upperOpen){return new FakeKeyRange(lower,upper,lowerOpen,upperOpen);}
  static upperBound(upper,open){return new FakeKeyRange(undefined,upper,false,open);}
  includes(key){
    if(this.lower!==undefined){const c=compare(key,this.lower);if(c<0||(c===0&&this.lowerOpen))return false;}
    if(this.upper!==undefined){const c=compare(key,this.upper);if(c>0||(c===0&&this.upperOpen))return false;}
    return true;
  }
}
const matches=(query,key)=>query instanceof FakeKeyRange?query.includes(key):compare(query,key)===0;
const sortedKeys=(map,query)=>[...map.keys()].filter(key=>query===undefined||query===null||matches(query,key)).sort(compare);

class FakeTransaction{
  constructor(db,names,mode){
    Object.assign(this,{db,names,mode,queue:[],started:false,finished:false,aborted:false,error:null,oncomplete:null,onerror:null,onabort:null});
    const previous=db.tail;db.tail=new Promise(resolve=>{this.release=resolve;});
    previous.then(()=>setTimeout(()=>this.start(),0));
  }
  objectStore(name){if(!this.names.includes(name))throw new Error(`NotFoundError: ${name}`);return new FakeObjectStore(this,name);}
  request(op){const request={result:undefined,error:null,onsuccess:null,onerror:null};this.queue.push({request,op});return request;}
  start(){
    if(this.aborted){this.release();return;}
    this.started=true;this.staged=new Map(this.names.map(name=>{const live=this.db.stores.get(name).data;return [name,this.mode==='readwrite'?new Map(live):live];}));
    this.pump();
  }
  pump(){
    if(this.aborted)return;
    const next=this.queue.shift();
    if(!next){this.commit();return;}
    setTimeout(()=>{
      if(this.aborted)return;
      try{next.request.result=next.op(this.staged);}
      catch(error){next.request.error=error;next.request.onerror?.({target:next.request,preventDefault(){}});this.error=error;this.abort();return;}
      next.request.onsuccess?.({target:next.request});
      this.pump();
    },0);
  }
  commit(){
    this.finished=true;
    if(this.mode==='readwrite'){for(const [name,data] of this.staged)this.db.stores.get(name).data=data;this.db.commits.push(this.writes||[]);}
    setTimeout(()=>{this.oncomplete?.();this.release();},0);
  }
  abort(){
    if(this.finished||this.aborted)return;
    this.aborted=true;this.staged=null;
    setTimeout(()=>{this.onabort?.();this.release();},0);
  }
}
class FakeObjectStore{
  constructor(tx,name){this.tx=tx;this.name=name;this.keyPath=tx.db.stores.get(name).keyPath;}
  data(staged){return staged.get(this.name);}
  get(key){return this.tx.request(staged=>{const value=this.data(staged).get(key);return value===undefined?undefined:structuredClone(value);});}
  getKey(query){return this.tx.request(staged=>sortedKeys(this.data(staged),query)[0]);}
  getAll(query){return this.tx.request(staged=>{const data=this.data(staged);return sortedKeys(data,query).map(key=>structuredClone(data.get(key)));});}
  getAllKeys(query){return this.tx.request(staged=>sortedKeys(this.data(staged),query));}
  put(value,key){
    // Copie synchrone, comme IndexedDB (DataCloneError levée tout de suite).
    const copy=structuredClone(value),id=this.keyPath?value[this.keyPath]:key,db=this.tx.db;
    return this.tx.request(staged=>{
      const failure=db.failPut?.(id,this.name);if(failure)throw failure;
      (this.tx.writes||=[]).push(id);this.data(staged).set(id,copy);return id;
    });
  }
  delete(query){return this.tx.request(staged=>{const data=this.data(staged);for(const key of sortedKeys(data,query))data.delete(key);});}
}
function fakeIndexedDB(){
  const databases=new Map();
  return {
    databases,
    open(name,version){
      const request={result:null,error:null,transaction:null};
      setTimeout(()=>{
        let db=databases.get(name);
        if(!db){db={version:0,stores:new Map(),tail:Promise.resolve(),commits:[],failPut:null};databases.set(name,db);}
        const connection={
          objectStoreNames:{contains:store=>db.stores.has(store)},
          createObjectStore(store,{keyPath=null}={}){db.stores.set(store,{data:new Map(),keyPath,indexes:new Set()});return upgradeStore(store);},
          transaction(names,mode='readonly'){return new FakeTransaction(db,Array.isArray(names)?names:[names],mode);},
          close(){},onversionchange:null
        };
        const upgradeStore=store=>{const meta=db.stores.get(store);return {indexNames:{contains:index=>meta.indexes.has(index)},createIndex(index){meta.indexes.add(index);}};};
        request.result=connection;
        if((version||1)>db.version){db.version=version||1;request.transaction={objectStore:upgradeStore,abort(){}};request.onupgradeneeded?.();}
        request.onsuccess?.();
      },0);
      return request;
    }
  };
}

globalThis.window??=globalThis;
globalThis.IDBKeyRange=FakeKeyRange;

// Un « onglet » : son propre StorageService sur la base partagée. Historique et base de fusion hors sujet ici.
async function openTab(idb,{autoBackup=false}={}){
  globalThis.indexedDB=idb;
  const storage=new StorageService();
  storage.hasHistory=()=>false;storage.hasSyncBase=()=>false;
  const store=new Store(storage);
  await store.init();
  if(store.state.preferences.autoBackup!==autoBackup)await store.setPreferences({autoBackup});
  return {storage,store};
}
const appData=idb=>idb.databases.get('parcelles-app').stores.get('app').data;
const dbOf=idb=>idb.databases.get('parcelles-app');
const assembled=(idb,base='state')=>{const data=appData(idb);return assembleStateEntries(base,key=>data.get(key));};
const lastCommit=idb=>dbOf(idb).commits.at(-1)||[];
function realisticState(parcels=60){
  const state=emptyState(),t=Date.now();
  state.preferences.autoBackup=false;
  for(let i=0;i<parcels;i++){
    const ring=[];for(let k=0;k<40;k++){const a=k/40*Math.PI*2;ring.push([4.5+i*0.01+Math.cos(a)*0.003,46.2+Math.sin(a)*0.002]);}ring.push(ring[0]);
    state.parcelles.push({id:`p${i}`,nom:`Parcelle ${i}`,surfaceHa:3+i%7,culture:'Blé tendre',geometry:{type:'Polygon',coordinates:[ring]},createdAt:t,updatedAt:t,version:1});
  }
  state.tasks.push({id:'t0',title:'Clôture',status:'À faire',createdAt:t,updatedAt:t,version:1});
  return state;
}
// Prépare une base contenant l’ancienne forme (un seul objet sous « state »), comme avant cette version.
async function legacyDatabase(state,key='state'){
  const idb=fakeIndexedDB();globalThis.indexedDB=idb;
  const storage=new StorageService();await storage.init();await storage.set(key,state);
  return idb;
}
const titles=state=>(state?.tasks||[]).filter(t=>!t.deletedAt).map(t=>t.title).sort();

test('plan d’écriture : tout sans référence, sinon seulement les collections modifiées (même modifiées sur place)',()=>{
  const state=realisticState(3),full=planCollections(state,null);
  assert.equal(full.changed,null);assert.deepEqual(full.keys,Object.keys(state));
  const reference=collectionFingerprints(state);
  assert.deepEqual(planCollections(state,reference).changed,[]);
  state.parcelles[1].nom='Renommée';state.metadata.updatedAt=1;
  assert.deepEqual(planCollections(state,reference).changed,['parcelles','metadata']);
  assert.equal(planCollections(state,new Map()).changed,null,'référence vide : écriture complète');
});

test('migration de l’ancienne forme : lecture en repli, conversion atomique, ancienne clé retirée, instantané conservé',async()=>{
  const legacy=realisticState(),idb=await legacyDatabase(legacy);
  const before=structuredClone(appData(idb).get('state'));
  const {store,storage}=await openTab(idb);
  assert.equal(store.state.parcelles.length,legacy.parcelles.length);
  assert.deepEqual(store.state.parcelles[5].geometry,legacy.parcelles[5].geometry);
  const data=appData(idb);
  assert.ok(isStateMarker(data.get('state')),'ancienne clé remplacée par un témoin après l’écriture réussie de la nouvelle forme');
  const meta=data.get(stateMetaKey('state'));
  assert.equal(meta.format,STATE_FORMAT);assert.deepEqual(meta.keys,Object.keys(store.state));
  assert.equal(stateStamp(meta),store.persistedStamp);
  assert.equal(JSON.stringify(assembled(idb)),JSON.stringify(store.state),'la nouvelle forme recompose exactement l’état');
  // Retour arrière : l’ancienne forme complète reste restaurable depuis les sauvegardes.
  const backups=await storage.backupList('local'),snapshot=backups.find(row=>row.id.startsWith('pre_collections_'));
  assert.ok(snapshot,'instantané avant conversion');assert.equal(snapshot.period,'migration');
  assert.deepEqual(snapshot.state,before);assert.equal(snapshot.verified,true);
  // Relance : lecture directe de la nouvelle forme, pas de nouvel instantané.
  const second=await openTab(idb);
  assert.equal(JSON.stringify(second.store.state.parcelles),JSON.stringify(store.state.parcelles));
  assert.equal((await storage.backupList('local')).filter(row=>row.id.startsWith('pre_collections_')).length,1);
});

test('conversion impossible (quota) : l’ancienne clé reste intacte, ouverture refusée puis reprise après libération',async()=>{
  const legacy=realisticState(),idb=await legacyDatabase(legacy);
  const quota=Object.assign(new Error('Quota dépassé'),{name:'QuotaExceededError'});
  dbOf(idb).failPut=(key,storeName)=>storeName==='app'&&String(key).startsWith('state/c/')?quota:null;
  const before=structuredClone(appData(idb).get('state'));
  await assert.rejects(openTab(idb),{name:'QuotaExceededError'});
  assert.deepEqual(appData(idb).get('state'),before,'ancienne clé conservée sans écriture de secours');
  assert.equal([...appData(idb).keys()].some(key=>String(key).startsWith('state/')),false,'aucune entrée partielle');
  dbOf(idb).failPut=null;
  const next=await openTab(idb);
  assert.deepEqual(titles(next.store.state),['Clôture']);
  assert.ok(isStateMarker(appData(idb).get('state')));
});

test('écriture partielle : seules les collections modifiées et la méta sont écrites, dans une seule transaction',async()=>{
  const idb=fakeIndexedDB(),{store}=await openTab(idb);
  await store.replaceState(realisticState(),'Import',{log:false});
  await store.upsert('tasks',{title:'Semis'});
  const written=lastCommit(idb);
  assert.ok(written.includes(stateCollectionKey('state','tasks')));
  assert.ok(written.includes(stateMetaKey('state')));
  assert.ok(!written.includes(stateCollectionKey('state','parcelles')),'les parcelles (géométries) ne sont pas réécrites');
  assert.ok(written.length<=6,`peu d’entrées écrites : ${written.join(', ')}`);
  // Modification sur place d’une fiche existante : détectée.
  await store.mutate('Renommer',state=>{state.parcelles[2].nom='Grand Champ';},{entity:'parcelles',entityId:'p2',queue:false});
  assert.ok(lastCommit(idb).includes(stateCollectionKey('state','parcelles')));
  assert.equal(assembled(idb).parcelles[2].nom,'Grand Champ');
  // Clé de premier niveau disparue : retirée du stockage et de la méta.
  await store.mutate('Nettoyage',state=>{delete state.vetTreatments;},{queue:false});
  assert.equal(appData(idb).has(stateCollectionKey('state','vetTreatments')),false);
  assert.ok(!appData(idb).get(stateMetaKey('state')).keys.includes('vetTreatments'));
  assert.equal(JSON.stringify(assembled(idb)),JSON.stringify(store.state));
});

test('conflit entre onglets : la révision porte sur toutes les collections, la saisie est rejouée sur la version la plus récente',async()=>{
  const idb=fakeIndexedDB(),a=await openTab(idb),b=await openTab(idb);
  await a.store.upsert('tasks',{title:'Saisie A'});
  await a.store.mutate('Parcelle',state=>{state.parcelles.push({id:'pA',nom:'Parcelle A',createdAt:1,updatedAt:1,version:1});},{queue:false});
  // B n’a pas rechargé : sa saisie (autre collection) est refusée puis rejouée sur la version de A.
  await b.store.upsert('interventions',{type:'Semis',date:'2026-04-01',parcelId:'pA',status:'Terminé'});
  const stored=assembled(idb);
  assert.deepEqual(titles(stored),['Saisie A']);
  assert.deepEqual(stored.parcelles.map(p=>p.id),['pA']);
  assert.equal(stored.interventions.length,1);
  assert.equal(JSON.stringify(stored),JSON.stringify(b.store.state),'B a rechargé avant d’écrire');
  // A est maintenant en retard : sa restauration est refusée sans rien écrire.
  const snapshot=structuredClone([...appData(idb)]);
  await assert.rejects(a.store.replaceState({...a.store.snapshot(),tasks:[]},'Restauration'),error=>error.name==='StaleStateError');
  assert.deepEqual([...appData(idb)],snapshot,'aucune collection écrite par l’écriture refusée');
  assert.equal(JSON.stringify(a.store.state),JSON.stringify(stored),'A affiche la version enregistrée');
  // Rechargement : rien à faire tant que l’empreinte ne change pas (seule la méta est lue).
  assert.equal(await a.store.reloadFromStorage(),false);
  await b.store.setPreferences({theme:'dark'});
  assert.equal(await a.store.reloadFromStorage(),true);
  assert.equal(a.store.state.preferences.theme,'dark');
  // Après rechargement, A n’écrit que ce qu’il modifie et rien n’est perdu.
  await a.store.upsert('tasks',{title:'Saisie A2'});
  assert.ok(!lastCommit(idb).includes(stateCollectionKey('state','preferences')));
  assert.equal(assembled(idb).preferences.theme,'dark');
  assert.deepEqual(titles(assembled(idb)),['Saisie A','Saisie A2']);
});

// Onglets rouverts ensemble par le navigateur, ou appli installée et onglet lancés d’affilée : personne ne doit rester à la porte.
function closedTab(idb){
  globalThis.indexedDB=idb;
  const storage=new StorageService();storage.hasHistory=()=>false;storage.hasSyncBase=()=>false;
  return new Store(storage);
}
test('ouvertures simultanées : chaque onglet démarre, sur les mêmes données, base vide, remplie ou à convertir',async()=>{
  const filled=fakeIndexedDB(),first=await openTab(filled);await first.store.upsert('tasks',{title:'Clôture'});
  const old=realisticState(5);old.version=APP_VERSION-1;
  for(const [name,idb,expected] of [['vide',fakeIndexedDB(),[]],['remplie',filled,['Clôture']],['à convertir',await legacyDatabase(old),['Clôture']]]){
    const tabs=[1,2,3].map(()=>closedTab(idb)),opened=await Promise.allSettled(tabs.map(tab=>tab.init()));
    assert.deepEqual(opened.map(r=>r.reason?.message||'ouvert'),['ouvert','ouvert','ouvert'],`base ${name}`);
    for(const tab of tabs){assert.equal(tab.startupFailed,false);assert.equal(tab.tabReadOnly,null);assert.deepEqual(titles(tab.state),expected,`base ${name}`);}
    assert.deepEqual(titles(assembled(idb)),expected,`base ${name}`);
    // Et chacun peut ensuite enregistrer.
    await tabs[0].upsert('tasks',{title:'Ajout'});assert.deepEqual(titles(assembled(idb)),['Ajout',...expected].sort());
  }
});
test('ouverture avec conversion : la sauvegarde retirée par un autre onglet est refaite ; toujours absente, rien n’est converti',async()=>{
  const old=realisticState(2);old.version=APP_VERSION-1;
  const migrations=idb=>[...dbOf(idb).stores.get('backups').data.values()].filter(row=>row.period==='migration');
  const once=await legacyDatabase(old),tab=closedTab(once);let lost=0;
  const drop=async(storage,times)=>{const prune=storage.pruneBackups.bind(storage);storage.pruneBackups=async policy=>{await prune(policy);if(policy.migration&&lost<times){lost++;for(const row of migrations(storage===tab.storage?once:never))await storage.backupDelete(row.id);}};};
  const never=await legacyDatabase(old),before=structuredClone(appData(never).get('state')),stuck=closedTab(never);
  globalThis.indexedDB=once;await drop(tab.storage,1);await tab.init();
  assert.equal(lost,1);assert.equal(tab.state.version,APP_VERSION);assert.ok(migrations(once).some(row=>row.verified&&row.state.version===APP_VERSION-1),'la sauvegarde d’avant conversion existe');
  lost=0;globalThis.indexedDB=never;await drop(stuck.storage,Infinity);
  await assert.rejects(stuck.init(),{name:'StaleStateError'});
  assert.deepEqual(appData(never).get('state'),before,'données d’origine intactes');
});
test('ouverture : une saisie faite entre-temps par un autre onglet est reprise, jamais écrasée',async()=>{
  const idb=fakeIndexedDB(),a=await openTab(idb),b=closedTab(idb),read=b.storage.readState.bind(b.storage);let reads=0;
  b.storage.readState=async(...args)=>{const result=await read(...args);if(++reads===1)await a.store.upsert('tasks',{title:'Pendant l’ouverture'});return result;};
  await b.init();
  assert.equal(reads,2,'une seule relecture');
  assert.deepEqual(titles(b.state),['Pendant l’ouverture']);assert.deepEqual(titles(assembled(idb)),['Pendant l’ouverture']);
});
test('ouverture : un stockage qui change sans arrêt finit par un refus clair, sans rien écrire',async()=>{
  const idb=fakeIndexedDB(),a=await openTab(idb),b=closedTab(idb),read=b.storage.readState.bind(b.storage);let reads=0;
  b.storage.readState=async(...args)=>{const result=await read(...args);await a.store.upsert('tasks',{title:`Saisie ${++reads}`});return result;};
  await assert.rejects(b.init(),error=>error.name==='StaleStateError'&&/pendant l’ouverture/.test(error.message));
  assert.ok(reads>1&&reads<=6,`${reads} lectures`);assert.equal(b.startupFailed,true);assert.ok(b.tabReadOnly);
  assert.equal(titles(assembled(idb)).length,reads,'toutes les saisies de l’autre onglet sont là');
});

test('échec au milieu de la transaction : rien n’est écrit, l’état en mémoire est rétabli et la suite reste exacte',async()=>{
  const idb=fakeIndexedDB(),{store}=await openTab(idb);
  await store.replaceState(realisticState(),'Import',{log:false});
  const snapshot=structuredClone([...appData(idb)]),stamp=store.persistedStamp;
  // Deuxième écriture de la transaction en échec (la première, la collection tasks, est déjà passée).
  let seen=0;const quota=Object.assign(new Error('Quota dépassé'),{name:'QuotaExceededError'});
  dbOf(idb).failPut=(key,storeName)=>storeName==='app'&&String(key).startsWith('state/')&&++seen===2?quota:null;
  await assert.rejects(store.upsert('tasks',{title:'Perdue ?'}),{name:'QuotaExceededError'});
  assert.deepEqual([...appData(idb)],snapshot,'transaction annulée en entier');
  assert.equal(store.persistedStamp,stamp);
  assert.deepEqual(titles(store.state),['Clôture'],'modification annulée en mémoire');
  dbOf(idb).failPut=null;
  await store.mutate('Parcelle',state=>{state.parcelles[0].nom='Après échec';},{queue:false});
  assert.equal(JSON.stringify(assembled(idb)),JSON.stringify(store.state),'stockage et mémoire identiques après l’échec');
  // Valeur non clonable dans une collection modifiée : refus synchrone, rien d’écrit non plus.
  const before=structuredClone([...appData(idb)]);
  await assert.rejects(store.mutate('Invalide',state=>{state.tasks[0].title='Modifiée';state.tasks[0].fn=()=>1;},{queue:false}),{name:'DataCloneError'});
  assert.deepEqual([...appData(idb)],before);
});

test('espaces de travail : clés séparées, ancienne forme d’un espace migrée, démonstration vidée à la sortie',async()=>{
  const legacyFarm=realisticState(4);legacyFarm.exploitation.nom='Ferme cloud';
  const idb=await legacyDatabase(legacyFarm,'state:workspace:ferme-1');
  const {store,storage}=await openTab(idb);
  await store.upsert('tasks',{title:'Local'});
  await store.switchWorkspace('ferme-1');
  assert.equal(store.storageKey,'state:workspace:ferme-1');
  assert.equal(store.state.exploitation.nom,'Ferme cloud');
  const data=appData(idb);
  assert.ok(isStateMarker(data.get('state:workspace:ferme-1')),'ancienne forme de l’espace convertie');
  assert.ok(data.get(stateMetaKey('state:workspace:ferme-1')));
  await store.upsert('tasks',{title:'Cloud'});
  assert.ok(lastCommit(idb).every(key=>String(key).startsWith('state:workspace:ferme-1/')));
  assert.deepEqual(titles(assembled(idb)),['Local'],'l’espace local est intact');
  assert.deepEqual(titles(assembled(idb,'state:workspace:ferme-1')),['Cloud','Clôture']);
  assert.equal((await storage.breakdown()).workspaceEntries,1);
  // Démonstration : écrite à part, jamais sauvegardée, entièrement retirée à la sortie.
  await store.enterDemo({...emptyState(),tasks:[{id:'d1',title:'Démo',status:'À faire',createdAt:1,updatedAt:1,version:1}],metadata:{...emptyState().metadata,demo:true}});
  assert.equal(store.workspaceId,DEMO_WORKSPACE_ID);
  await store.setPreferences({autoBackup:true});
  await store.upsert('tasks',{title:'Démo 2'});
  assert.ok([...appData(idb).keys()].some(key=>String(key).startsWith('state:workspace:demo/')));
  await store.exitDemo();
  assert.equal(store.workspaceId,'ferme-1');
  assert.equal([...appData(idb).keys()].some(key=>String(key).startsWith('state:workspace:demo')),false,'démonstration vidée');
  assert.equal((await storage.backupList()).some(row=>row.workspaceId===DEMO_WORKSPACE_ID),false);
  assert.deepEqual(titles(store.state),['Cloud','Clôture']);
  await store.upsert('tasks',{title:'Cloud 2'});
  assert.deepEqual(titles(assembled(idb,'state:workspace:ferme-1')),['Cloud','Cloud 2','Clôture']);
});

test('sauvegardes automatiques : toujours l’objet d’état complet',async()=>{
  const idb=fakeIndexedDB(),{store,storage}=await openTab(idb,{autoBackup:true});
  await store.upsert('tasks',{title:'Avec sauvegarde'});
  const rows=await storage.backupList('local');
  assert.deepEqual(rows.map(row=>row.period).sort(),['daily','monthly','weekly']);
  for(const row of rows){assert.deepEqual(Object.keys(row.state).sort(),Object.keys(store.state).sort());assert.equal(row.verified,true);}
  assert.equal(stateStamp(appData(idb).get(stateMetaKey('state'))),store.persistedStamp,'la date de sauvegarde est enregistrée');
});

test('ancienne clé réécrite par une version antérieure (retour arrière) : conservée en instantané puis retirée',async()=>{
  const idb=fakeIndexedDB(),{store,storage}=await openTab(idb);
  await store.upsert('tasks',{title:'Version récente'});
  const older=realisticState(2);older.tasks=[{id:'o1',title:'Saisie de l’ancienne version',status:'À faire',createdAt:1,updatedAt:1,version:1}];
  await storage.set('state',older);
  const next=await openTab(idb);
  assert.deepEqual(titles(next.store.state),['Version récente'],'la nouvelle forme reste la référence');
  assert.ok(isStateMarker(appData(idb).get('state')));
  const shadow=(await storage.backupList('local')).find(row=>row.id.startsWith('pre_legacy_'));
  assert.deepEqual(titles(shadow?.state),['Saisie de l’ancienne version'],'rien de perdu : restaurable');
});

test('retour arrière vers un build antérieur : le témoin sous l’ancienne clé le verrouille en lecture seule',async()=>{
  const idb=await legacyDatabase(realisticState(3)),{store}=await openTab(idb);
  await store.upsert('tasks',{title:'Version récente'});
  const marker=appData(idb).get('state');
  assert.ok(isStateMarker(marker));assert.ok(marker.version>APP_VERSION,'vu comme une version plus récente');
  // Build antérieur : il ne lit que l’ancienne clé (ni readState ni writeState).
  const storage=new StorageService();await storage.init();
  const older=new Store({init:()=>storage.init(),get:key=>storage.get(key),getStored:key=>storage.getStored(key),set:(key,value)=>storage.set(key,value),setIfCurrent:(key,value,isCurrent)=>storage.setIfCurrent(key,value,isCurrent),backupPut:()=>{throw new Error('aucun instantané attendu');},backupList:()=>storage.backupList(),pruneBackups:()=>storage.pruneBackups()});
  await older.init();
  assert.ok(older.schemaLock,'lecture seule au lieu d’une exploitation vide modifiable');
  await assert.rejects(older.upsert('tasks',{title:'Ancien build'}),{name:'SchemaVersionError'});
  assert.deepEqual(appData(idb).get('state'),marker,'témoin jamais réécrit');
  // Ce build ignore le témoin : la nouvelle forme reste la référence, sans instantané parasite.
  const next=await openTab(idb);
  assert.deepEqual(titles(next.store.state),['Clôture','Version récente']);
  assert.equal((await next.storage.backupList('local')).some(row=>row.id.startsWith('pre_legacy_')),false);
});

test('changement d’espace : instantanés de l’ancienne forme et enregistrement suivant par collection',async()=>{
  const farm=realisticState(2);farm.tasks=[{id:'f1',title:'Ferme',status:'À faire',createdAt:1,updatedAt:1,version:1}];
  const idb=await legacyDatabase(farm,'state:workspace:ferme-1'),{store,storage}=await openTab(idb);
  // Ancienne clé réécrite par une version antérieure à côté de la nouvelle forme, sur l’espace non actif.
  await store.switchWorkspace('ferme-1');await store.switchWorkspace('local');
  const older=realisticState(1);older.tasks=[{id:'o1',title:'Saisie de l’ancienne version',status:'À faire',createdAt:1,updatedAt:1,version:1}];
  await storage.set('state:workspace:ferme-1',older);
  await store.switchWorkspace('ferme-1');
  const rows=await storage.backupList('ferme-1');
  assert.ok(rows.some(row=>row.id.startsWith('pre_collections_')),'ancienne forme sauvegardée avant sa conversion');
  assert.deepEqual(titles(rows.find(row=>row.id.startsWith('pre_legacy_'))?.state),['Saisie de l’ancienne version'],'ancienne clé réécrite conservée');
  assert.deepEqual(titles(store.state),['Ferme']);
  // Quota au lancement : refus sans écriture de secours, puis ouverture normale après libération.
  const quota=Object.assign(new Error('Quota dépassé'),{name:'QuotaExceededError'});
  const idb2=await legacyDatabase(realisticState(2));
  dbOf(idb2).failPut=(key,storeName)=>storeName==='app'&&String(key).startsWith('state/c/')?quota:null;
  await assert.rejects(openTab(idb2),{name:'QuotaExceededError'});
  assert.equal(appData(idb2).has(stateMetaKey('state')),false);
  dbOf(idb2).failPut=null;
  const tab=await openTab(idb2);
  await tab.store.switchWorkspace('ferme-2');await tab.store.switchWorkspace('local');
  assert.equal(tab.store.legacyOnlyKeys.has('state'),false);
  let reloaded=false;tab.store.subscribe((_,event)=>{if(event?.kind==='external-reload')reloaded=true;});
  await tab.store.upsert('tasks',{title:'Après conversion'});
  assert.equal(reloaded,false);
  assert.deepEqual(titles(assembled(idb2)),['Après conversion','Clôture']);
  assert.ok(isStateMarker(appData(idb2).get('state')));
});

test('repli localStorage : un seul objet, écriture conditionnelle inchangée',async()=>{
  const saved={window:globalThis.window,localStorage:globalThis.localStorage};
  const memory=new Map();
  globalThis.window={};
  globalThis.localStorage={getItem:key=>memory.has(key)?memory.get(key):null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key),key:index=>[...memory.keys()][index]??null,get length(){return memory.size;}};
  try{
    const storage=new StorageService(),store=new Store(storage);await store.init();
    assert.equal(storage.usingFallback,true);
    await store.upsert('tasks',{title:'Repli'});
    assert.deepEqual(titles(JSON.parse(memory.get('parcelles:state'))),['Repli']);
    assert.equal([...memory.keys()].some(key=>key.includes('/')),false);
    const other=new Store(new StorageService());await other.init();
    await store.upsert('tasks',{title:'Repli 2'});
    await other.upsert('tasks',{title:'Autre'});
    assert.deepEqual(titles(JSON.parse(memory.get('parcelles:state'))),['Autre','Repli','Repli 2']);
  }finally{globalThis.window=saved.window;globalThis.localStorage=saved.localStorage;}
});

test('rappels du service worker : état recomposé depuis la nouvelle forme',async()=>{
  const idb=fakeIndexedDB(),{store}=await openTab(idb);
  await store.upsert('tasks',{title:'Rappel',dueDate:'2026-10-08'});
  const context={indexedDB:idb};vm.createContext(context);
  vm.runInContext(readFileSync(new URL('./sw-reminders.js',import.meta.url),'utf8'),context);
  const state=await context.ParcellesReminders.readState();
  assert.deepEqual(titles(state),['Rappel']);
  assert.equal(JSON.stringify(state),JSON.stringify(store.state));
});

import {createRestoreUI} from './restore-ui.js';
async function restoreFixture(){
  const idb=fakeIndexedDB(),{storage,store}=await openTab(idb);
  await store.switchWorkspace('fixture-cloud',{seed:emptyState()});
  await store.setPreferences({autoBackup:false,syncEnabled:true});
  await store.upsertMany('parcelles',[{id:'p1',nom:'Avant',surfaceHa:2,geometry:null}]);
  const context=store.workspaceContext(),baseline=store.snapshot(),data=structuredClone(baseline);
  data.parcelles[0].nom='Après';data.parcelles[0].updatedAt=1;
  await storage.blobPut('blob-fixture',new Blob(['original']));
  const backup={data,blobs:[{meta:{id:'blob-fixture'},blob:new Blob(['nouveau'])}],meta:{complete:true}};
  const makeUI=(role='owner',exportFn=async()=>true)=>createRestoreUI({store,sync:{role},modal(){},closeModal(){},toast(){},exportCompleteBackup:exportFn,restoreCompleteBackup:async()=>{}});
  return {idb,storage,store,context,baseline,backup,makeUI};
}
test('restauration cloud : état, file et pièce jointe dans une seule transaction réelle du service',async()=>{
  const {idb,storage,store,context,backup,makeUI}=await restoreFixture();
  const writes=dbOf(idb).commits.length;
  await makeUI().restoreAll(backup);
  const state=assembled(idb,context.key);
  assert.equal(state.parcelles[0].nom,'Après');
  assert.equal(state.queue.filter(x=>x.entity==='parcelles'&&x.entityId==='p1'&&x.status==='pending').length,1);
  assert.equal(state.queue.find(x=>x.entityId==='p1').payload.nom,'Après');
  assert.equal(await (await storage.blobGet('blob-fixture')).text(),'nouveau');
  assert.equal(dbOf(idb).commits.length,writes+1);
  assert.ok(lastCommit(idb).includes('blob-fixture'));
  assert.ok(lastCommit(idb).includes(stateCollectionKey(context.key,'queue')));
  assert.equal(store.snapshot().parcelles[0].nom,'Après');
});
for(const fail of ['blobs','app'])test('restauration : erreur '+fail+' annule état, file et pièces jointes',async()=>{
  const {idb,storage,store,context,baseline,backup,makeUI}=await restoreFixture();
  const disk=assembled(idb,context.key);
  dbOf(idb).failPut=(key,name)=>name===fail&&(fail==='blobs'||key===stateCollectionKey(context.key,'queue'))?new Error('fixture quota'):null;
  await assert.rejects(makeUI().restoreAll(backup),/fixture quota/);
  assert.deepEqual(assembled(idb,context.key),disk);
  assert.deepEqual(store.snapshot(),baseline);
  assert.equal(await (await storage.blobGet('blob-fixture')).text(),'original');
  dbOf(idb).failPut=null;
  await makeUI().restoreAll(backup);
  assert.equal(assembled(idb,context.key).parcelles[0].nom,'Après');
  assert.equal(assembled(idb,context.key).queue.filter(x=>x.entityId==='p1'&&x.status==='pending').length,1);
});
test('restauration : rôle non propriétaire refusé avant export et écriture',async()=>{
  const {store,baseline,backup,makeUI}=await restoreFixture();let exports=0;
  await assert.rejects(makeUI('editor',async()=>{exports++;return true}).restoreAll(backup),/propriétaire/);
  assert.equal(exports,0);assert.deepEqual(store.snapshot(),baseline);
});
test('restauration : mutation pendant sauvegarde empêche restauration',async()=>{
  const {store,backup,makeUI}=await restoreFixture();
  await assert.rejects(makeUI('owner',async()=>{await store.setPreferences({weatherDays:9});return true}).restoreAll(backup),/changé/);
  assert.equal(store.snapshot().parcelles[0].nom,'Avant');assert.equal(store.snapshot().preferences.weatherDays,9);
});
test('restauration : changement espace pendant sauvegarde interdit',async()=>{
  const {store,backup,makeUI}=await restoreFixture();
  await assert.rejects(makeUI('owner',async()=>{await store.switchWorkspace('autre');return true}).restoreAll(backup),/changé/);
  assert.equal(store.workspaceContext().id,'autre');assert.equal(store.snapshot().parcelles.length,0);
});
test('restauration : autre onglet interdit écrasement et pièce jointe',async()=>{
  const {idb,storage,store,context,backup,makeUI}=await restoreFixture();
  const tab=await openTab(idb);if(tab.store.workspaceContext().id!==context.id)await tab.store.switchWorkspace(context.id);
  await tab.store.setPreferences({weatherDays:12});
  await assert.rejects(makeUI().restoreAll(backup),/autre fenêtre|concurrent/);
  assert.equal(assembled(idb,context.key).preferences.weatherDays,12);
  assert.equal(assembled(idb,context.key).parcelles[0].nom,'Avant');
  assert.equal(await (await storage.blobGet('blob-fixture')).text(),'original');
});
test('restauration : stockage de repli refuse toute pièce jointe sans écrire',async()=>{
  const {storage,store,baseline,backup,makeUI}=await restoreFixture();storage.usingFallback=true;
  await assert.rejects(makeUI().restoreAll(backup),/atomique/);
  assert.deepEqual(store.snapshot(),baseline);
});
test('restauration : synchronisation désactivée ne promet pas une file vide',async()=>{
  const {store,backup,makeUI}=await restoreFixture();await store.setPreferences({syncEnabled:false});const baseline=store.snapshot();
  await assert.rejects(makeUI().restoreAll(backup),/synchronisation/);assert.deepEqual(store.snapshot(),baseline);
});
