import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve as resolvePath,dirname,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {webkit,devices} from 'playwright';

const root=resolvePath(dirname(fileURLToPath(import.meta.url)),'..');
const project='demo-parcelles', workspace='recette-qr', user='gestion-qr', originPattern=/^127\.0\.0\.1:\d+$/;
const nativeFetch=globalThis.fetch;
const listen=async handler=>{
  const server=createServer((req,res)=>handler(req,res).catch(()=>{
    if (!res.headersSent) res.statusCode=500;
    res.end();
  }));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
};

test('recette QR WebKit : création et remplacement, accusé perdu, récupération sans réémission',async()=>{
  const host=process.env.FIRESTORE_EMULATOR_HOST;
  assert.ok(originPattern.test(host),'Cet essai exige un émulateur exclusivement sur 127.0.0.1.');
  const fsRoot=`/v1/projects/${project}/databases/(default)/documents`;
  const name=path=>fsRoot.slice(4)+'/'+path;
  const seed=await nativeFetch(`http://${host}${fsRoot}:commit`,{method:'POST',
    headers:{authorization:'Bearer owner','content-type':'application/json'},
    body:JSON.stringify({writes:[
      {update:{name:name(`workspaces/${workspace}`),fields:{name:{stringValue:'Ferme fictive'}}}},
      {update:{name:name(`workspaces/${workspace}/members/${user}`),fields:{uid:{stringValue:user},role:{stringValue:'owner'}}}}
    ]})});
  assert.equal(seed.status,200,await seed.text());
  const worker=await import(process.env.PARCELLES_RECETTE_WORKER
    ? pathToFileURL(process.env.PARCELLES_RECETTE_WORKER).href : './worker-passkeys.example.js');
  const enc=new TextEncoder(), kid='recette-locale', now=Math.floor(Date.now()/1000);
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...(await crypto.subtle.exportKey('jwk',keys.publicKey)),kid};
  const encode=data=>worker.b64urlEncode(enc.encode(JSON.stringify(data)));
  const head=encode({alg:'RS256',kid}), claims=encode({iss:`https://securetoken.google.com/${project}`,aud:project,sub:user,iat:now,exp:now+300});
  const message=`${head}.${claims}`, sign=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,enc.encode(message));
  const signed=message+'.'+worker.b64urlEncode(new Uint8Array(sign));
  let app, relay, browser, lost=false;
  const posts=[];
  const external=[];
  globalThis.fetch=async (url,init)=>{
    const target=new URL(url);
    assert.equal(target.origin,'https://firestore.googleapis.com');
    assert.ok(['beginTransaction','batchGet','commit','rollback'].some(verb=>target.pathname===fsRoot+':'+verb));
    return nativeFetch(`http://${host}${target.pathname}`,init);
  };
  try {
    relay=await listen(async(req,res)=>{
      if (!['OPTIONS','POST'].includes(req.method) || req.url!=='/sheets/publish') {res.writeHead(404).end();return;}
      const chunks=[]; if (req.method==='POST') for await(const chunk of req) chunks.push(chunk);
      const body=chunks.length?Buffer.concat(chunks):undefined;
      const response=await worker.default.fetch(new Request(relay.url+req.url,{method:req.method,headers:req.headers,body}),{
        ALLOWED_ORIGINS:app.url,FIREBASE_PROJECT_ID:project,PASSKEYS:{},__testKeys:[jwk],__accessToken:'owner'
      });
      const result=await response.text();
      if (req.method==='POST') {
        const input=JSON.parse(body);
        posts.push({action:input.action,token:input.token,status:response.status});
        if (input.action==='rotate' && response.status===200 && !lost) {lost=true;res.destroy();return;}
      }
      res.writeHead(response.status,Object.fromEntries(response.headers)).end(result);
    });
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
    const preview=JSON.parse(await readFile(resolvePath(root,'firebase.hardening.preview.json'),'utf8'));
    const headers=Object.fromEntries(preview.hosting.headers[0].headers.map(({key,value})=>[key,value]));
    app=await listen(async(req,res)=>{
      if (req.url==='/gestion-recette') {
        const init={project,signed,workspace,user,endpoint:relay.url};
        res.writeHead(200,{'content-type':'text/html; charset=utf-8',...headers}).end(`<!doctype html><meta charset="utf-8"><main id="dialog"></main><p id="statut"></p><script type="module">
          import {initContext} from '/app-context.js';
          import {openMachineSheets} from '/machine-sheets-ui.js';
          const fixture=${JSON.stringify(init)};
          globalThis.PARCELLES_FIREBASE_CONFIG={projectId:fixture.project,apiKey:'local'};
          globalThis.PARCELLES_PASSKEY_ENDPOINT=fixture.endpoint;
          let machine={id:'eq1',nom:'Engin de recette'};
          const sheet={id:'fiche-1',farmKind:'machineSheet',equipmentId:'eq1',topic:'reglages',title:'Contrôle de recette',body:'Consigne de recette 🌱',published:true,version:1,updatedAt:1};
          initContext({
            state:()=>({exploitation:{nom:'Ferme fictive'},integrationImports:[sheet]}),
            store:{get:()=>machine,upsert:async (_entity,data)=>{machine=data;return data;}},
            sync:{workspaceId:fixture.workspace,user:{uid:fixture.user,getIdToken:async()=>fixture.signed},db:{},role:'owner'},
            modal:(_title,_description,body,footer)=>{document.querySelector('#dialog').innerHTML=body+footer;},
            toast:message=>{document.querySelector('#statut').textContent=message;}
          });
          await openMachineSheets('eq1');
        </script>`);
        return;
      }
      const path=resolvePath(root,'.'+new URL(req.url,app.url).pathname), type=types[extname(path)];
      if (!path.startsWith(root+sep) || !type) {res.writeHead(404).end();return;}
      try {res.writeHead(200,{'content-type':type+'; charset=utf-8',...headers}).end(await readFile(path));}
      catch {res.end();}
    });
    browser=await webkit.launch();
    const context=await browser.newContext({...devices['iPhone 14'],serviceWorkers:'block'});
    try {
      await context.route('**/*',async r=>{
        const target=new URL(r.request().url());
        if ([app.url,relay.url].includes(target.origin)) return r.continue();
        if (target.origin==='https://firestore.googleapis.com' && target.pathname.startsWith(fsRoot+'/publicSheets/')
          && /^[A-Za-z0-9]{24}$/.test(target.pathname.split('/').at(-1))) {
          const resp=await nativeFetch(`http://${host}${target.pathname}`);
          return r.fulfill({status:resp.status,body:await resp.text(),headers:{'content-type':'application/json','access-control-allow-origin':app.url}});
        }
        external.push(target.origin);
        return r.abort();
      });
      await context.addInitScript(projectId=>{globalThis.PARCELLES_FIREBASE_CONFIG={projectId,apiKey:'local'};},project);
      await context.route(app.url+'/config.js',r=>r.fulfill({contentType:'text/javascript',body:'/* Configuration fictive injectée. */'}));
      const manager=await context.newPage();
      manager.setDefaultTimeout(7500);
      const pageResponse=await manager.goto(app.url+'/gestion-recette');
      assert.match(pageResponse.headers()['content-security-policy'],/frame-ancestors 'none'/);
      assert.equal(pageResponse.headers()['x-frame-options'],'DENY');
      await manager.getByRole('button',{name:'Page pour le QR'}).click();
      await manager.getByRole('button',{name:'Créer la page'}).click();
      await manager.locator('#ms-url').waitFor();
      const old=await manager.locator('#ms-url').inputValue();
      assert.equal(posts.length,1);
      const publicPage=await context.newPage();
      await publicPage.goto(old);
      await publicPage.getByText('Consigne de recette 🌱').waitFor();
      await manager.getByRole('button',{name:'Nouveau lien',exact:true}).click();
      await manager.getByRole('button',{name:'Vérifier le nouveau QR'}).waitFor();
      assert.equal(lost,true);
      assert.equal(posts.length,2);
      await publicPage.reload();
      await publicPage.getByRole('heading',{name:'Fiche introuvable'}).waitFor();
      await manager.getByRole('button',{name:'Vérifier le nouveau QR'}).click();
      await manager.locator('#ms-url').waitFor();
      assert.equal(posts.length,2,'La récupération lit uniquement le résultat et ne republie pas.');
      const current=await manager.locator('#ms-url').inputValue();
      assert.equal(current.split('/').at(-1),posts[1].token);
      await publicPage.goto(current);
      await publicPage.getByText('Consigne de recette 🌱').waitFor();
      assert.equal(external.filter(x=>x.startsWith('http:')).length,0);
    } finally {await context.close();}
  } finally {globalThis.fetch=nativeFetch; await browser?.close(); await app?.close(); await relay?.close();}
});
