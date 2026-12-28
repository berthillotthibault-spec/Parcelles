import {BUILD_ID,localIso} from './utils.js';
import {WRITER_LOCK} from './tab-coordinator.js';

const REQUIRED_ASSETS = [
 /* n° 161 */'./apps.js','./apps-ui.js','./app-refonte.js','./gestion-refonte-model.js','./reglementaire-refonte-registre.js','./reglementaire-refonte-space.js','./plus-hold.js','./selection-hold.js',
 /* n° 160 */'./selectors.js','./assistant-summary.js','./ndvi-peers.js','./soil-water.js','./templates.js','./templates-ui.js','./nav-model.js','./profile-menu.js','./profile-menu-ui.js','./quick-work.js','./quick-work-ui.js','./quick-grazing.js','./quick-grazing-ui.js','./home-view.js','./home-model.js','./home-agenda-ui.js','./home-more-ui.js', './header-model.js', './quick-start.js','./herd-home.js','./herd-home-ui.js','./sheet-swipe.js',
 /* n° 147 */'./app-context.js','./actions.js','./work-actions.js','./parcel-actions.js','./today-actions.js','./map-actions.js','./field-actions.js','./farm-actions.js','./modules-actions.js','./data-actions.js','./work-form-ui.js','./account-ui.js','./account-auth-ui.js','./passkeys.js','./sync-auth.js','./diagnostic-ui.js',
 /* n° 20 */'./public-works-day.js','./public-works-day-ui.js','./tp-refonte-home.js',
 /* v7c */'./habits.js','./habits-ui.js','./agro-weather.js','./phenology.js','./phenology-ui.js','./agro-assistant.js','./agro-risk.js','./agro-risk-ui.js','./sowing.js','./sowing-ui.js','./rotation-advice.js','./rotation-advice-ui.js','./stock-capture.js','./stock-capture-ui.js','./share-target.js','./share-target-ui.js',
 /* v6c */'./activity-modules.js','./activity-modules-ui.js','./getting-started.js','./getting-started-ui.js','./whats-new.js','./whats-new-ui.js','./whatsnew.json','./friendly-errors.js','./friendly-errors-ui.js','./help.js','./help-ui.js','./theme.js','./theme-ui.js','./count-up.js','./count-up-ui.js',
 './geometry-ops.js','./contour-edit.js','./contour-edit-ui.js','./snap.js','./snap-ui.js','./walk-measure.js','./walk-measure-ui.js','./parcel-split.js','./parcel-split-ui.js','./approach.js','./approach-ui.js', // v6a
  './machine-export.js','./application-coverage.js','./spatial-analysis.js','./spatial-ui.js','./work-effects.js','./work-effects-ui.js','./farm-context.js','./weather-decision.js','./weather-freshness.js','./work-weather.js','./day-route-ui.js','./qr.js','./qr-labels.js','./equipment-qr-ui.js','./materiel-refonte-model.js','./materiel-refonte-ui.js','./farm-memory.js','./farm-planner.js','./farm-ui.js','./farm-extension-ui.js','./management-zones.js','./prescriptions.js','./farm-records.js','./advanced-economics.js','./connections.js','./scanner.js','./precision-ui.js','./application-map.js','./application-ui.js','./operations-ui.js','./connections-ui.js','./farm-agent.js','./economic-ui.js','./harvest-traceability.js','./harvest-ui.js','./yield.js','./yield-ui.js','./satellite.js','./satellite-ui.js','./motion.css','./motion.js','./home-priorities.js','./personalization.js','./personalization-ui.js','./personalization.css','./style-champ.css','./style-epure.css','./design-v3.css',
  './index.html',
  './tokens.css','./base.css','./components.css','./map.css','./shell.css','./screens.css','./responsive.css','./accessibility.css','./assistant-launcher.css','./grazing.css','./public-works.css',
  './app.js','./ui.js','./platform.js','./integrations.js','./intelligence.js','./security.js','./diagnostics.js','./state.js','./storage.js','./map.js','./import-export.js',
  './shapefile-fallback.js','./zip-lite.js','./tab-coordinator.js','./sync.js','./permissions.js','./utils.js','./runtime.js','./performance.js','./field-ops.js','./traceability.js','./native.js','./automations.js','./insights.js','./notifications.js','./reports.js','./statistics.js','./pilotage.js','./remote-ai.js',
  './text-encoding.js','./text-repair.js','./rpg.js','./map-records.js','./cadastre-owners.js','./map-buildings.js','./markets-ui.js','./pricing.js','./pricing-ui.js','./pricing.css','./help-art.js','./help-center.js','./help-center-ui.js','./help-center.css','./discovery.js','./discovery-ui.js','./markets.js','./markets-data.js','./veille.js','./veille-calendar.js','./forum.js','./forum-ui.js','./markets.css','./map-refonte-controls.js','./basemaps.js','./field-tracker.js','./field-tracker-ui.js','./field-coverage.js','./field-coverage-ui.js','./photo-geo.js','./photo-geo-ui.js','./neighbors.js','./neighbors-ui.js','./parcel-silhouette.js','./next-action.js','./next-action-ui.js','./parcel-hero-ui.js','./work-list.js','./work-swipe-ui.js','./voice-notes.js','./voice-notes-ui.js','./form-chips.js','./form-chips-ui.js','./work-subviews.js','./work-subviews-ui.js','./query-engine.js','./query-engine-ui.js','./week-planner.js','./week-planner-ui.js','./charts.js','./charts-ui.js','./view-transitions.js','./view-transitions-ui.js','./offline-map.js','./offline-map-ui.js','./map-modes.js','./sync-status.js','./sync-status-ui.js','./sync-conflict.js','./sync-conflict-ui.js','./sync-merge.js','./restore-preview.js','./restore-ui.js','./open-export.js','./render-scheduler.js','./vendor-loader.js','./install-prompt.js','./install-ui.js','./costs.js','./costs-ui.js','./sales.js','./sales-ui.js','./dossier.js','./dossier-ui.js','./invoices-core.js','./invoices.js','./invoices-ui.js','./billing.js','./billing-insights.js','./billing-export.js','./billing-messages.js','./lazy-modules.js','./machine-mission-ui.js','./invoice-pdf.js','./pdf-lite.js','./grazing.js','./grazing-ui.js','./history.js','./history-ui.js','./form-drafts.js','./grazing-records.js','./celebration.js','./celebration-ui.js','./quick-entry.js','./quick-entry-ui.js','./soil-water.js','./soil-water-ui.js','./parcel-detail-ui.js','./team-work.js','./team-work-ui.js','./team-roles.js','./team-roles-ui.js','./messaging.js','./messaging-ui.js','./home-story.js','./home-story-ui.js','./rpg-onboarding.js','./rpg-onboarding-ui.js','./compliance.js','./compliance-ui.js','./phyto.js','./phyto-ui.js','./phyto-catalog.js','./phyto-catalog-ui.js','./ift.js','./ift-ui.js','./spray-window.js','./nitrogen.js','./nitrogen-ui.js','./herd-health.js','./herd-health-ui.js','./margin-ui.js','./campaign-card.js','./campaign-card-ui.js','./simulator.js','./simulator-ui.js','./pac.js','./pac-ui.js','./covers.js','./covers-ui.js','./public-works.js','./public-works-ui.js','./wide-layout.js','./wide-layout-ui.js','./ics.js','./ics-ui.js','./sw-reminders.js','./map-labels.js','./map-legend.js','./parcel-formats.js','./parcel-formats-ui.js','./shortcuts.js','./shortcut-field-96.png','./shortcut-work-96.png','./shortcut-photo-96.png','./shortcut-voice-96.png',
  './manifest.webmanifest','./parcelles.svg','./config.js'
  ,'./leaflet.min.css','./leaflet.min.js','./xlsx.full.min.js','./shp.min.js','./safe-html.js','./live-sync.js','./live-sync-ui.js','./activity.js','./activity-ui.js','./app-lock.js','./app-lock-ui.js','./trash.js','./trash-ui.js','./spotlight.js','./search-deep.js','./storage-care.js','./storage-care-ui.js','./skeletons.js','./privacy.js','./privacy-ui.js','./save-feedback.js','./save-feedback-ui.js'
 ,'./crop-margins.js','./crop-margins-ui.js','./grain-stock.js','./grain-stock-ui.js','./stock-lots.js','./stock-lots-ui.js','./herd-economics.js','./herd-economics-ui.js','./backup-vault.js','./backup-vault-ui.js','./history-import.js','./history-import-ui.js','./assistant-actions.js','./assistant-remote-ui.js','./herd.js','./herd-ui.js','./parcel-comments.js','./parcel-comments-ui.js','./land.js','./land-ui.js','./claims.js','./claims-ui.js','./fuel.js','./fuel-ui.js' // v7b
 ,'./machine-costs.js','./machine-costs-ui.js','./cuma-rates.js','./net-margin.js','./net-margin-ui.js','./accounting-export.js','./accounting-export-ui.js','./campaign-history.js','./campaign-history-ui.js' // v8c
 ,'./forage.js','./forage-ui.js','./seeds.js','./seeds-ui.js','./soil-analysis.js','./soil-analysis-ui.js','./hedges.js','./hedges-ui.js' // v8b
 ,'./telepac.js','./telepac-ui.js','./parcel-check.js','./parcel-check-ui.js','./regulatory.js','./regulatory-ui.js','./regulated-ops.js','./regulated-ops-ui.js' // v8a
  ,/* release */'./apple-touch-icon.png','./instrument-sans-latin.woff2','./instrument-serif-latin.woff2','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./layers.png','./layers-2x.png','./marker-icon.png','./instrument-sans-latin-ext.woff2','./instrument-serif-latin-ext.woff2'
  ,/* release */'./measured-yield-ui.js','./measured-yield.js','./day-review.js','./day-review-ui.js','./demo-farm.js','./ndvi-map.js'
  ,/* release */'./treasury-ui.js','./treasury.js','./isoxml-import.js','./settings-ui.js','./automations-ui.js','./tech-centers-ui.js','./map-layers-ui.js','./share-ui.js','./share-text.js','./explain-ui.js','./explain-model.js','./here-ui.js','./gloves.js','./gloves-ui.js','./here-context.js'
  ,/* release */'./green-indicators-ui.js','./green-indicators.js','./farm-plan-ui.js','./map-render.js','./map-sheet-ui.js','./farm-plan.js','./voice-intents-ui.js','./voice-grammar.js'
  ,'./billing-docs-ui.js','./billing-docs-view.js','./company-lookup.js','./billing-docs-editor.js','./billing-docs-actions.js','./billing-docs.css' // v13 : documents de facturation (chantier A)
 ,'./auto-update.js','./reference-status-ui.js','./rpg-culture-labels.js','./phyto-catalog-auto.js','./zv-detect.js','./reference-age.js','./fuel-price-ref.js','./doc-text.js','./conseils.js','./input-needs.js','./decision-feed.js','./decision-feedback.js','./grass-growth.js','./entry-guard.js','./margin-gap.js','./herd-watch.js','./cost-drift.js','./grazing-rotation.js','./smart-defaults.js','./gesture-rules.js','./weather-race.js','./gps-rates.js','./disease-window.js','./ndvi-peers.js','./billing-actions.js' // mises à jour automatiques et conseils (A0-A9, I1-I7)
 ,'./billing-hub.js','./billing-hub-ui.js','./billing-hub-catalog-ui.js','./billing-hub-settings-ui.js','./billing-hub.css','./billing-refonte-model.js','./lazy-styles.js' // v13 : centre Facturation, feuilles des écrans différés
  ,/* release */'./payment-habits.js','./vat-advisor.js','./price-anomaly.js','./zv-calendar.js','./learning.js','./agro-knowledge.js','./morning-brief.js','./home-weather-strip.js','./billing-assistant.js','./vat-balance.js','./assistant-followup.js'
  ,/* release */'./ndvi-phenology.js','./ndvi-advice.js','./placement-rules.js','./facturx.js','./itinerary-ui.js','./campaign-itinerary.js','./yield-forecast.js'
  ,/* release */'./style-carte.css','./herd-terroir.css','./materiel-terroir.css','./gestion-terroir.css','./reglementaire-terroir.css','./tp-terroir.css','./modal-page.css','./facturation-terroir.css','./reglages-terroir.css','./troupeau-champ.css','./facturation-champ.css','./materiel-champ.css','./gestion-champ.css','./reglementaire-champ.css','./tp-champ.css','./reglages-champ.css','./app-refonte-troupeau.js','./app-refonte-facturation.js','./app-refonte-materiel.js','./app-refonte-gestion.js','./app-refonte-reglementaire.js','./app-refonte-tp.js','./app-refonte-reglages.js','./reglages-refonte-model.js','./herd-refonte-model.js','./invoice-models.js','./space-grotesk-latin-500.woff2','./space-grotesk-latin-700.woff2','./space-grotesk-latin-ext-500.woff2','./space-grotesk-latin-ext-700.woff2','./ibm-plex-mono-latin-500.woff2','./ibm-plex-mono-latin-ext-500.woff2'
  ,/* release */'./exploitation-transfer-ui.js','./exploitation-sync.js','./sync-exploitation.js'
  ,/* release */'./selection-ui.js','./selection.js','./places-share-ui.js','./map-points.js','./client-requests.js','./client-requests-ui.js','./client-requests.css','./team-plan.js','./team-plan-ui.js','./team-plan.css'
  ,/* release */'./mcp-bridge.css','./mcp-bridge-ui.js','./mcp-tools.js'
  ,/* release */'./bale-stacks.css','./herd-lot.css','./herd-lot-ui.js','./bale-stacks-ui.js','./bale-stacks.js','./maintenance-ui.js','./rpg-live.js','./team-push.js','./account-presence.js','./support-access-ui.js','./support-access.js','./site-links.js','./announcements.js'
  ,/* release */'./herd-lot.js'
  ,/* release */'./crop-colors.js'
  ,/* release */'./phyto-register.css','./field-access.css','./machine-sheets.css','./duer.css','./live-site.css','./bsv.css','./phyto-revisions.js','./phyto-register.js','./oepp-codes.js','./phyto-register-ui.js','./field-access-ui.js','./field-access.js','./machine-sheets.js','./duer.js','./read-acks.js','./machine-sheets-ui.js','./duer-ui.js','./live-site-ui.js','./live-site.js','./live-site-backend.js','./live-site-view.js','./bsv-ui.js','./bsv.js'
  ,/* release */'./terrain-board-schema.js','./machine-sheet-page.js','./machine-sheet-publisher.js','./terrain-fiche.js'
  ,/* release */'./onboarding-ui.js'
  ,/* release */'./saved-parcel.js'
  ,/* release */'./pilotage-ui.js','./campaign-replay.js','./campaign-replay-draw.js','./campaign-replay-ui.js','./campaign-review.js','./campaign-replay.css','./result-first.js'
  ,/* release */'./first-work.js','./client-detail-ui.js','./parcel-photo-ui.js','./parcel-photo.js','./register-gaps.js','./home-notice.js','./sowing-check.js','./sowing-check-ui.js','./register-catchup.js','./register-catchup-ui.js','./morning-listen-ui.js','./morning-listen.js','./register-home-ui.js'
];

function sameOriginUrl(path){return new URL(path, location.href).href;}
function sessionRemove(key){try{sessionStorage.removeItem(key);return true;}catch{return false;}}
function timeoutSignal(ms){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  return {signal:controller.signal,cancel:()=>clearTimeout(timer)};
}

export async function verifyDeployment({timeoutMs=7000,parallel=6}={}){
  const queue=[...REQUIRED_ASSETS],results=[];
  async function worker(){
    while(queue.length){
      const path=queue.shift();if(!path)break;
      const {signal,cancel}=timeoutSignal(timeoutMs);
      const started=performance.now();
      try{
        const response=await fetch(sameOriginUrl(path),{cache:'no-store',signal});
        const type=response.headers.get('content-type')||'';
        results.push({path,ok:response.ok,status:response.status,type,durationMs:Math.round(performance.now()-started)});
      }catch(error){results.push({path,ok:false,status:0,error:error?.name==='AbortError'?'Délai dépassé':error?.message||String(error),durationMs:Math.round(performance.now()-started)});}
      finally{cancel();}
    }
  }
  await Promise.all(Array.from({length:Math.max(1,Math.min(parallel,REQUIRED_ASSETS.length))},()=>worker()));
  results.sort((a,b)=>REQUIRED_ASSETS.indexOf(a.path)-REQUIRED_ASSETS.indexOf(b.path));
  return {buildId:BUILD_ID,ok:results.every(x=>x.ok),results,failed:results.filter(x=>!x.ok),slow:results.filter(x=>x.durationMs>1500),checkedAt:Date.now()};
}

// Première visite : le cache hors connexion (3 Mo) et le préchargement attendent que le premier écran soit affiché.
// Ils prenaient le réseau à la carte PAC. L'installation du cache vérifie déjà chaque fichier du déploiement.
export const isFirstVisit=()=>'serviceWorker'in navigator&&!navigator.serviceWorker.controller;
export const firstScreen=(()=>{let shown;const ready=new Promise(resolve=>shown=resolve);return {ready,shown:()=>shown()};})();

export function markAppReady(){
  document.documentElement.dataset.appReady='1';
  const bootError=document.querySelector('#boot-error');
  if(bootError){bootError.className='sr-only';bootError.textContent='';}
  window.dispatchEvent(new CustomEvent('parcelles:ready',{detail:{buildId:BUILD_ID}}));
}

// A3 : contrôle de version au premier plan, au retour du réseau et toutes les 30 min (onglet visible).
export const UPDATE_CHECK_MIN_MS=15*60*1000,UPDATE_CHECK_INTERVAL_MS=30*60*1000;
let lastUpdateCheckAt=null;
// Horodatage (ms) du dernier contrôle de version lancé, en mémoire ; null avant le premier.
export function lastUpdateCheck(){return lastUpdateCheckAt;}

// Autre onglet de Parcelles ouvert : il tient ou attend le verrou d'écriture. Sans Web Locks, on suppose que non.
async function otherTabsOpen(locks){
  try{if(typeof locks?.query!=='function')return false;const snap=await locks.query();return [...(snap?.held||[]),...(snap?.pending||[])].filter(lock=>lock?.name===WRITER_LOCK).length>1;}
  catch{return false;}
}

// Version annoncée par un service worker ; null s’il ne répond pas en 1 s.
function askWorker(worker){
  return new Promise(resolve=>{
    const {port1,port2}=new MessageChannel(),done=value=>{clearTimeout(timer);port1.close();resolve(value);};
    const timer=setTimeout(()=>done(null),1000);
    port1.onmessage=event=>done(event.data||null);
    try{worker.postMessage({type:'GET_STATUS'},[port2]);}catch{done(null);}
  });
}

export async function registerAppServiceWorker({onUpdate,onMessage,autoActivateOnBoot=true,now=()=>Date.now(),setIntervalFn=(fn,ms)=>setInterval(fn,ms),clearIntervalFn=id=>clearInterval(id),locks=globalThis.navigator?.locks}={}){
  if(!('serviceWorker'in navigator))return {supported:false};
  // Lu avant le premier await : app.js appelle markAppReady() juste après, sans attendre l'enregistrement.
  const booting=document.documentElement?.dataset?.appReady!=='1';
  const hadController=Boolean(navigator.serviceWorker.controller);
  let reloading=false,activationRequested=false;
  // Observe before registration/update: a fast cached install can activate immediately.
  const onControllerChange=()=>{
    if(reloading||(!hadController&&!activationRequested))return;
    reloading=true;
    location.reload();
  };
  const onSwMessage=event=>onMessage?.(event.data);
  navigator.serviceWorker.addEventListener('controllerchange',onControllerChange);
  navigator.serviceWorker.addEventListener('message',onSwMessage);
  // Version déjà active, enregistrée sous l’adresse d’une version d’avant : la réenregistrer la réinstallerait en entier.
  const current=await navigator.serviceWorker.getRegistration?.().catch(()=>null);
  const kept=current?.active&&(await askWorker(current.active))?.build===BUILD_ID;
  const registration=kept?current:await navigator.serviceWorker.register(`./sw.js?build=${encodeURIComponent(BUILD_ID)}`,{updateViaCache:'none'});

  const announceWaiting=worker=>{
    if(!worker)return;
    onUpdate?.({registration,worker,buildId:BUILD_ID,activate:()=>{activationRequested=true;worker.postMessage({type:'SKIP_WAITING'});}});
  };
  const observeInstalling=()=>{
    const worker=registration.installing;
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='installed'&&navigator.serviceWorker.controller)announceWaiting(worker);
    });
  };
  registration.addEventListener('updatefound',observeInstalling);
  observeInstalling();
  const waiting=registration.waiting;
  if(waiting){
    // Démarrage à froid : aucune saisie n'est encore ouverte, la nouvelle version s'active tout de suite (un seul rechargement).
    // Pas si un autre onglet est ouvert : SKIP_WAITING le rechargerait aussi, saisie comprise.
    if(booting&&autoActivateOnBoot!==false&&!(await otherTabsOpen(locks))){activationRequested=true;try{waiting.postMessage({type:'SKIP_WAITING'});}catch{activationRequested=false;announceWaiting(waiting);}}
    else announceWaiting(waiting);
  }
  // Au plus une fois toutes les 15 min, jamais hors ligne ; un échec reste silencieux.
  const checkForUpdate=({force=false}={})=>{
    if(navigator.onLine===false)return false;
    const t=now();
    if(!force&&lastUpdateCheckAt!=null&&t-lastUpdateCheckAt<UPDATE_CHECK_MIN_MS)return false;
    lastUpdateCheckAt=t;
    try{Promise.resolve(registration.update()).catch(()=>{});}catch{}
    return true;
  };
  const onVisible=()=>{if(document.visibilityState==='visible')checkForUpdate();};
  const onOnline=()=>checkForUpdate();
  document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('online',onOnline);
  const timer=setIntervalFn(()=>{if(document.visibilityState==='visible')checkForUpdate();},UPDATE_CHECK_INTERVAL_MS);
  const stop=()=>{document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('online',onOnline);clearIntervalFn(timer);navigator.serviceWorker.removeEventListener('controllerchange',onControllerChange);navigator.serviceWorker.removeEventListener('message',onSwMessage);};
  // Checking for an update must not delay readiness or lose updatefound events.
  checkForUpdate({force:true});
  return {supported:true,registration,checkForUpdate,lastUpdateCheck,stop};
}

export async function serviceWorkerStatus(){
  if(!('serviceWorker'in navigator))return {supported:false};
  const registration=await navigator.serviceWorker.getRegistration();
  if(!registration)return {supported:true,registered:false};
  const worker=registration.active||registration.waiting||registration.installing;
  const reported=worker?await askWorker(worker):null;
  return {supported:true,registered:true,scope:registration.scope,controller:Boolean(navigator.serviceWorker.controller),state:worker?.state||null,reported};
}

export async function clearAppCaches(){
  if(!('caches'in window))return [];
  const keys=await caches.keys();
  const prefix=`parcelles-${encodeURIComponent(new URL('./',location.href).pathname)}-`;
  const targets=keys.filter(key=>key.startsWith(prefix)||/^parcelles-(static|runtime)-/.test(key));
  await Promise.all(targets.map(key=>caches.delete(key)));
  return targets;
}

export async function resetRuntimeAndReload(){
  await clearAppCaches().catch(()=>[]);
  if('serviceWorker'in navigator){
    const registrations=await navigator.serviceWorker.getRegistrations().catch(()=>[]);
    const appScope=new URL('./',location.href).href;
    await Promise.all(registrations.filter(r=>r.scope===appScope).map(r=>r.unregister().catch(()=>false)));
  }
  sessionRemove('parcelles:sw-reloading');
  location.reload();
}

export async function storageHealth(){
  const estimate=await navigator.storage?.estimate?.().catch?.(()=>null) || null;
  const persisted=await navigator.storage?.persisted?.().catch?.(()=>false) || false;
  return {estimate,persisted};
}

export async function requestPersistentStorage(){
  if(!navigator.storage?.persist)return false;
  try{return await navigator.storage.persist();}catch{return false;}
}

export async function emergencyReadState(){
  if(!('indexedDB'in window))return null;
  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;resolve(value);};
    try{
      const request=indexedDB.open('parcelles-app');
      request.onerror=()=>finish(null);
      request.onsuccess=()=>{
        const db=request.result;
        if(!db.objectStoreNames.contains('app')){db.close();finish(null);return;}
        const tx=db.transaction('app','readonly'),store=tx.objectStore('app');
        const keysReq=store.getAllKeys(),valuesReq=store.getAll();let keys=null,values=null;
        const resolveState=()=>{if(!keys||!values)return;const map=new Map(keys.map((key,index)=>[String(key),values[index]]));const active=map.get('active-workspace');const id=String(active?.id||'local');const key=id&&id!=='local'?`state:workspace:${id.replace(/[^a-zA-Z0-9_-]/g,'_')}`:'state';const assemble=base=>{const meta=map.get(`${base}/meta`);if(!meta||!Array.isArray(meta.keys))return map.get(base)||null;const value={};for(const name of meta.keys){const part=map.get(`${base}/c/${name}`);if(part!==undefined)value[name]=part;}return value;};const value=assemble(key)||assemble('state');db.close();finish(value);};
        keysReq.onsuccess=()=>{keys=keysReq.result||[];resolveState();};valuesReq.onsuccess=()=>{values=valuesReq.result||[];resolveState();};
        keysReq.onerror=valuesReq.onerror=()=>{db.close();finish(null);};
      };
      setTimeout(()=>finish(null),2500);
    }catch{finish(null);}
  });
}

export async function downloadEmergencyState(){
  const data=await emergencyReadState();
  if(!data)throw new Error('Aucune donnée locale récupérable.');
  const blob=new Blob([JSON.stringify({format:'parcelles-emergency-state',buildId:BUILD_ID,createdAt:Date.now(),data},null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`parcelles-secours-${localIso()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  return true;
}

// n° 117 : installation sur l’écran d’accueil. L’invite Android (beforeinstallprompt) est mise
// de côté dès le chargement du module pour être proposée au bon moment.
let deferredInstallPrompt=null;
const installListeners=new Set();
function notifyInstall(){for(const listener of installListeners){try{listener(detectInstallState());}catch{}}}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstallPrompt=event;notifyInstall();});
  window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;notifyInstall();});
}
export function onInstallStateChange(listener){installListeners.add(listener);return()=>installListeners.delete(listener);}

// « standalone » (déjà installé), « installable » (invite Android disponible),
// « ios-safari » (Partager › Sur l’écran d’accueil) ou « unsupported ».
export function detectInstallState({nav=globalThis.navigator,media=globalThis.matchMedia,prompt=deferredInstallPrompt}={}){
  try{
    if(nav?.standalone===true)return 'standalone';
    if(typeof media==='function'&&['standalone','fullscreen','minimal-ui'].some(mode=>media.call(globalThis,`(display-mode: ${mode})`)?.matches))return 'standalone';
  }catch{}
  if(prompt)return 'installable';
  const ua=String(nav?.userAgent||''),ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&Number(nav?.maxTouchPoints)>1);
  if(ios&&/Safari\//.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua))return 'ios-safari';
  return 'unsupported';
}

// Affiche l’invite native mise de côté ; renvoie « accepted », « dismissed » ou « unavailable ».
export async function promptInstall(){
  const event=deferredInstallPrompt;if(!event?.prompt)return 'unavailable';
  deferredInstallPrompt=null;
  try{await event.prompt();const choice=await event.userChoice;notifyInstall();return choice?.outcome==='accepted'?'accepted':'dismissed';}
  catch{notifyInstall();return 'unavailable';}
}

export {REQUIRED_ASSETS};
