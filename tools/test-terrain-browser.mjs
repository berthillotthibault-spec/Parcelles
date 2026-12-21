import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve as resolvePath,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {webkit,devices} from 'playwright';
const root=resolvePath(dirname(fileURLToPath(import.meta.url)),'..');
const accessId='TestTerrain0000000000001';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
test('Terrain sur WebKit : changement de périmètre, refus serveur et séparation des caches',async()=>{
  const server=createServer(async(req,res)=>{
    const path=resolvePath(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
    if (!path.startsWith(root+sep) || !mime[extname(path)]) { res.writeHead(404).end(); return; }
    try { res.writeHead(200,{'content-type':mime[extname(path)]}).end(await readFile(path)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await webkit.launch();
    const base=`http://127.0.0.1:${server.address().port}`;
    const url=`${base}/terrain.html#acces/${accessId}`;
    for (const mismatch of [false,true]) {
      const context=await browser.newContext({...devices['iPhone 14'],serviceWorkers:'block'});
      try {
        await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
        await context.addInitScript(({accessId:fixtureId,mismatch:wrongFixture})=>{
          const uid='faux-uid',workspaceId='demo-ferme',now=Date.now();
          const doc={label:'Accès de Camille',active:true,expiresAt:now+3600000,scopes:['board','site'],siteId:'t1',board:{
            farmName:'Ferme fictive',day:'2026-12-20',publishedAt:now,sheets:[],docs:[],items:[
              {ref:'tasks:f1',title:'Vérifier le matériel fictif',parcel:'Pré',lat:null,lng:null,date:'2026-12-20',note:''}
            ]
          }};
          localStorage.setItem('parcelles.terrain.session:'+fixtureId,JSON.stringify({uid,workspaceId,expiresAt:doc.expiresAt,name:'Camille'}));
          localStorage.setItem('parcelles.terrain.board:'+fixtureId,JSON.stringify({uid:wrongFixture?'ancienne-session':uid,workspaceId,at:now,doc}));
          let event,err;
          const ref={collection:()=>ref,doc:()=>ref,onSnapshot:(_options,next,error)=>{
            event=next;err=error;
            if (!wrongFixture) queueMicrotask(()=>next({exists:true,metadata:{fromCache:false},data:()=>doc}));
            return ()=>{};
          }};
          const auth={currentUser:{uid},signOut:async()=>{}};
          globalThis.firebase={apps:[],initializeApp:()=>({auth:()=>auth,firestore:()=>ref})};
          globalThis.fixtureReady=()=>typeof event==='function';
          globalThis.fixtureScopes=()=>event({exists:true,metadata:{fromCache:false},data:()=>({...doc,scopes:['site'],board:{}})});
          globalThis.fixtureStop=()=>err({code:'permission-denied'});
        },{accessId,mismatch});
        const page=await context.newPage();
        await page.goto(url);
        await page.waitForFunction(()=>globalThis.fixtureReady?.());
        if (mismatch) {
          assert.equal(await page.getByText('Vérifier le matériel fictif').count(),0);
          assert.equal(await page.evaluate(id=>localStorage.getItem('parcelles.terrain.board:'+id),accessId),null);
        } else {
          await page.getByText('Vérifier le matériel fictif').waitFor();
          await page.evaluate(()=>globalThis.fixtureScopes());
          await page.getByRole('tab',{name:'Chantier'}).waitFor();
          assert.equal(await page.getByRole('tab',{name:'Mon travail'}).count(),0);
          assert.equal(await page.getByText('Vérifier le matériel fictif').count(),0);
          await page.evaluate(()=>globalThis.fixtureStop());
          await page.getByRole('heading',{name:'Accès arrêté'}).waitFor();
          assert.equal(await page.evaluate(id=>localStorage.getItem('parcelles.terrain.board:'+id),accessId),null);
        }
      } finally { await context.close(); }
    }
  } finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
});

test('QR historique puis retrait : WebKit efface la copie locale au refus de lecture',async()=>{
  const server=createServer(async(req,res)=>{
    const path=resolvePath(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
    if (!path.startsWith(root+sep) || !mime[extname(path)]) { res.writeHead(404).end(); return; }
    try { res.writeHead(200,{'content-type':mime[extname(path)]}).end(await readFile(path)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await webkit.launch();
    const base=`http://127.0.0.1:${server.address().port}`;
    const token='Z'.repeat(24), url=`${base}/terrain.html#fiche/${token}`;
    const context=await browser.newContext({...devices['iPhone 14'],serviceWorkers:'block'});
    let retired=false, reads=0;
    try {
      await context.route('**/*',route=>{
        const target = new URL(route.request().url());
        if (target.origin === base) return route.continue();
        if (target.hostname!=='firestore.googleapis.com' || !target.pathname.endsWith('/publicSheets/'+token)) return route.abort();
        reads++;
        const headers={'access-control-allow-origin':base};
        const string=stringValue=>({stringValue});
        return route.fulfill({status:retired?403:200,headers,json: retired?{}:{fields:{
          active:{booleanValue:true},updatedAt:{timestampValue:new Date().toISOString()},
          machineName:string('Engin fictif'),farmName:string('Ferme fictive'),sheets:{arrayValue:{values:[
            {mapValue:{fields:{title:string('Contrôle ancien QR'),body:string('Texte de la fiche historique')}}}
          ]}}
        }}});
      });
      const page=await context.newPage();
      await page.goto(url);
      await page.getByText('Texte de la fiche historique').waitFor();
      assert.ok(await page.evaluate(value=>localStorage.getItem('parcelles.terrain.sheet:'+value),token));
      retired=true;
      await page.reload();
      await page.getByRole('heading',{name:'Fiche introuvable'}).waitFor();
      assert.equal(await page.getByText('Texte de la fiche historique').count(),0);
      assert.equal(await page.evaluate(value=>localStorage.getItem('parcelles.terrain.sheet:'+value),token),null);
      assert.equal(reads,2);
    } finally { await context.close(); }
  } finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
});
