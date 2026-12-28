const BUILD='2026.12.28-v10.69.0';
// Separate installations on the same host must not evict each other's files.
const SCOPE=new URL(self.registration.scope).pathname;
const PREFIX=`parcelles-${encodeURIComponent(SCOPE)}-`;
const STATIC=`${PREFIX}static-${BUILD}`;
const RUNTIME=`${PREFIX}runtime-${BUILD}`;
// Carte hors connexion : cache des tuiles IGN indépendant de BUILD (une mise à jour ne le vide pas),
// rempli par la page (offline-map-ui.js) et jamais listé dans CORE.
const TILES=`${PREFIX}tiles-v1`;
// Rappels en arrière-plan (n° 17) : une erreur de chargement ne doit jamais empêcher le cache de fonctionner.
try{importScripts('./sw-reminders.js');}catch(error){console.warn('[Parcelles] rappels en arrière-plan indisponibles.',error);}
const CORE=[
 /* n° 161 */'./apps.js','./apps-ui.js','./app-refonte.js','./app-refonte-troupeau.js','./app-refonte-facturation.js','./app-refonte-materiel.js','./app-refonte-gestion.js','./app-refonte-reglementaire.js','./app-refonte-tp.js','./app-refonte-reglages.js',
 /* n° 160 */'./selectors.js','./placement-rules.js','./assistant-summary.js','./facturx.js','./yield-forecast.js','./campaign-itinerary.js','./itinerary-ui.js','./ndvi-phenology.js','./ndvi-advice.js','./templates.js','./templates-ui.js','./nav-model.js','./profile-menu.js','./profile-menu-ui.js','./quick-work.js','./quick-work-ui.js','./quick-grazing.js','./quick-grazing-ui.js','./home-view.js','./home-model.js','./home-agenda-ui.js','./home-more-ui.js','./home-weather-strip.js', './header-model.js', './quick-start.js','./herd-home.js','./herd-home-ui.js','./sheet-swipe.js',
 /* n° 147 */'./app-context.js','./actions.js','./work-actions.js','./parcel-actions.js','./today-actions.js','./map-actions.js','./field-actions.js','./farm-actions.js','./modules-actions.js','./data-actions.js','./work-form-ui.js','./account-ui.js','./diagnostic-ui.js',
 /* v7c */'./habits.js','./habits-ui.js','./agro-weather.js','./phenology.js','./phenology-ui.js','./agro-assistant.js','./agro-risk.js','./agro-risk-ui.js','./sowing.js','./sowing-ui.js','./rotation-advice.js','./rotation-advice-ui.js','./stock-capture.js','./stock-capture-ui.js','./share-target.js','./share-target-ui.js',
 /* v6c */'./activity-modules.js','./activity-modules-ui.js','./getting-started.js','./getting-started-ui.js','./whats-new.js','./whats-new-ui.js','./whatsnew.json','./friendly-errors.js','./friendly-errors-ui.js','./help.js','./help-ui.js','./theme.js','./theme-ui.js','./count-up.js','./count-up-ui.js',
 './geometry-ops.js','./contour-edit.js','./contour-edit-ui.js','./snap.js','./snap-ui.js','./walk-measure.js','./walk-measure-ui.js','./parcel-split.js','./client-detail-ui.js','./parcel-photo.js','./parcel-photo-ui.js','./parcel-split-ui.js','./approach.js','./approach-ui.js', // v6a
 './machine-export.js','./application-coverage.js','./spatial-analysis.js','./spatial-ui.js','./work-effects.js','./work-effects-ui.js','./costs.js','./costs-ui.js','./sales.js','./sales-ui.js','./dossier.js','./dossier-ui.js','./invoices-core.js','./invoices.js','./invoice-models.js','./invoices-ui.js','./billing.js','./billing-insights.js','./vat-advisor.js','./billing-assistant.js','./vat-balance.js','./price-anomaly.js','./payment-habits.js','./learning.js','./assistant-followup.js','./zv-calendar.js','./morning-brief.js','./billing-export.js','./billing-messages.js','./lazy-modules.js','./machine-mission-ui.js','./settings-ui.js','./reglages-refonte-model.js','./map-layers-ui.js','./automations-ui.js','./tech-centers-ui.js','./invoice-pdf.js','./pdf-lite.js','./farm-context.js','./weather-decision.js','./work-weather.js','./day-route-ui.js','./qr.js','./qr-labels.js','./here-context.js','./here-ui.js','./gloves.js','./gloves-ui.js','./equipment-qr-ui.js','./farm-memory.js','./farm-planner.js','./farm-ui.js','./farm-extension-ui.js','./management-zones.js','./prescriptions.js','./farm-records.js','./advanced-economics.js','./connections.js','./scanner.js','./precision-ui.js','./application-map.js','./application-ui.js','./operations-ui.js','./connections-ui.js','./farm-agent.js','./economic-ui.js','./harvest-traceability.js','./harvest-ui.js','./yield.js','./yield-ui.js','./measured-yield.js','./measured-yield-ui.js','./share-text.js','./share-ui.js','./explain-ui.js','./explain-model.js','./farm-plan.js','./farm-plan-ui.js','./day-review.js','./day-review-ui.js','./satellite.js','./satellite-ui.js','./motion.css','./motion.js','./home-priorities.js','./personalization.js','./personalization-ui.js','./personalization.css','./design-v3.css','./ndvi-map.js',
 './','./index.html','./manifest.webmanifest','./parcelles.svg','./config.js',
 './tokens.css','./base.css','./components.css','./map.css','./shell.css','./screens.css','./responsive.css','./accessibility.css','./assistant-launcher.css','./herd-terroir.css','./materiel-terroir.css','./gestion-terroir.css','./reglementaire-terroir.css','./tp-terroir.css','./modal-page.css','./facturation-terroir.css','./reglages-terroir.css','./troupeau-champ.css','./facturation-champ.css','./materiel-champ.css','./gestion-champ.css','./reglementaire-champ.css','./tp-champ.css','./reglages-champ.css','./grazing.css','./public-works.css',
 './app.js','./ui.js','./platform.js','./integrations.js','./intelligence.js','./agro-knowledge.js','./security.js','./diagnostics.js','./state.js','./storage.js','./map.js','./import-export.js','./sync.js','./permissions.js','./utils.js','./runtime.js','./performance.js','./field-ops.js','./traceability.js','./native.js','./automations.js','./insights.js','./notifications.js','./reports.js','./statistics.js','./pilotage.js','./remote-ai.js','./zip-lite.js','./shapefile-fallback.js','./tab-coordinator.js',
 './text-encoding.js','./text-repair.js','./rpg.js','./map-records.js','./cadastre-owners.js','./map-buildings.js','./markets-ui.js','./markets.js','./pricing.js','./pricing-ui.js','./pricing.css','./help-art.js','./help-center.js','./help-center-ui.js','./help-center.css','./account-presence.js','./announcements.js','./site-links.js','./support-access.js','./support-access-ui.js','./discovery.js','./discovery-ui.js','./markets-data.js','./veille.js','./veille-calendar.js','./forum.js','./forum-ui.js','./markets.css','./map-refonte-controls.js','./basemaps.js','./field-tracker.js','./field-tracker-ui.js','./field-coverage.js','./field-coverage-ui.js','./photo-geo.js','./photo-geo-ui.js','./neighbors.js','./neighbors-ui.js','./parcel-silhouette.js','./saved-parcel.js','./parcel-hero-ui.js','./work-list.js','./work-swipe-ui.js','./voice-notes.js','./voice-notes-ui.js','./voice-grammar.js','./voice-intents-ui.js','./form-chips.js','./form-chips-ui.js','./work-subviews.js','./work-subviews-ui.js','./query-engine.js','./query-engine-ui.js','./week-planner.js','./week-planner-ui.js','./charts.js','./charts-ui.js','./view-transitions.js','./view-transitions-ui.js','./offline-map.js','./offline-map-ui.js','./map-modes.js','./sync-status.js','./sync-status-ui.js','./sync-conflict.js','./sync-conflict-ui.js','./sync-merge.js','./exploitation-sync.js','./sync-exploitation.js','./exploitation-transfer-ui.js','./restore-preview.js','./restore-ui.js','./open-export.js','./render-scheduler.js','./vendor-loader.js','./install-prompt.js','./install-ui.js','./grazing.js','./grazing-ui.js','./history.js','./history-ui.js','./form-drafts.js','./grazing-records.js','./celebration.js','./celebration-ui.js','./quick-entry.js','./quick-entry-ui.js','./soil-water.js','./parcel-detail-ui.js','./soil-water-ui.js','./team-work.js','./team-work-ui.js','./team-plan.js','./team-plan-ui.js','./team-plan.css','./team-roles.js','./team-roles-ui.js','./messaging.js','./messaging-ui.js','./home-story.js','./home-story-ui.js','./first-work.js','./rpg-onboarding.js','./rpg-onboarding-ui.js','./onboarding-ui.js','./compliance.js','./compliance-ui.js','./phyto.js','./phyto-ui.js','./phyto-catalog.js','./phyto-catalog-ui.js','./ift.js','./ift-ui.js','./spray-window.js','./nitrogen.js','./nitrogen-ui.js','./herd-health.js','./herd-health-ui.js','./margin-ui.js','./campaign-card.js','./campaign-card-ui.js','./simulator.js','./simulator-ui.js','./pac.js','./pac-ui.js','./covers.js','./covers-ui.js','./public-works.js','./public-works-ui.js','./public-works-day.js','./public-works-day-ui.js','./tp-refonte-home.js','./demo-farm.js','./wide-layout.js','./wide-layout-ui.js','./ics.js','./ics-ui.js','./sw-reminders.js','./map-labels.js','./map-legend.js','./map-render.js','./map-sheet-ui.js','./parcel-formats.js','./parcel-formats-ui.js','./shortcuts.js','./shortcut-field-96.png','./shortcut-work-96.png','./shortcut-photo-96.png','./shortcut-voice-96.png','./next-action.js','./next-action-ui.js','./isoxml-import.js',
 './icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png',
 './leaflet.min.css','./leaflet.min.js','./marker-icon.png','./marker-icon-2x.png','./marker-shadow.png','./layers.png','./layers-2x.png','./xlsx.full.min.js','./shp.min.js',
 './instrument-sans-latin.woff2','./instrument-sans-latin-ext.woff2','./instrument-serif-latin.woff2','./instrument-serif-latin-ext.woff2','./space-grotesk-latin-500.woff2','./space-grotesk-latin-700.woff2','./space-grotesk-latin-ext-500.woff2','./space-grotesk-latin-ext-700.woff2','./ibm-plex-mono-latin-500.woff2','./ibm-plex-mono-latin-ext-500.woff2','./space-plex-fonts-LICENSE.txt','./style-champ.css','./style-epure.css','./style-carte.css','./plus-hold.js','./selection-hold.js','./passkeys.js','./account-auth-ui.js','./sync-auth.js','./selection.js','./selection-ui.js','./places-share-ui.js','./client-requests.js','./client-requests-ui.js','./client-requests.css','./map-points.js','./safe-html.js','./live-sync.js','./live-sync-ui.js','./activity.js','./activity-ui.js','./app-lock.js','./app-lock-ui.js','./trash.js','./trash-ui.js','./spotlight.js','./search-deep.js','./storage-care.js','./storage-care-ui.js','./skeletons.js','./privacy.js','./privacy-ui.js','./save-feedback.js','./save-feedback-ui.js'
 ,'./crop-margins.js','./crop-margins-ui.js','./grain-stock.js','./grain-stock-ui.js','./stock-lots.js','./stock-lots-ui.js','./herd-refonte-model.js','./materiel-refonte-model.js','./materiel-refonte-ui.js','./gestion-refonte-model.js','./reglementaire-refonte-registre.js','./reglementaire-refonte-space.js','./herd-economics.js','./herd-economics-ui.js','./backup-vault.js','./backup-vault-ui.js','./history-import.js','./history-import-ui.js','./assistant-actions.js','./assistant-remote-ui.js','./herd.js','./herd-ui.js','./parcel-comments.js','./parcel-comments-ui.js','./land.js','./land-ui.js','./claims.js','./claims-ui.js','./fuel.js','./fuel-ui.js' // v7b
 ,'./machine-costs.js','./machine-costs-ui.js','./cuma-rates.js','./cuma-rates.json','./net-margin.js','./net-margin-ui.js','./pilotage-ui.js','./campaign-replay.js','./campaign-replay-draw.js','./campaign-replay-ui.js','./campaign-review.js','./campaign-replay.css','./result-first.js','./treasury.js','./treasury-ui.js','./accounting-export.js','./accounting-export-ui.js','./campaign-history.js','./campaign-history-ui.js' // v8c
 ,'./forage.js','./forage-ui.js','./seeds.js','./seeds-ui.js','./soil-analysis.js','./soil-analysis-ui.js','./hedges.js','./hedges-ui.js' // v8b
 ,'./telepac.js','./telepac-ui.js','./parcel-check.js','./parcel-check-ui.js','./regulatory.js','./regulatory-ui.js','./regulated-ops.js','./regulated-ops-ui.js','./green-indicators.js','./green-indicators-ui.js' // v8a, v11 n° 71
 ,'./billing-docs-ui.js','./billing-docs-view.js','./company-lookup.js','./billing-docs-editor.js','./billing-docs-actions.js','./billing-docs.css' // v13 : documents de facturation (chantier A)
 ,'./auto-update.js','./reference-status-ui.js','./rpg-culture-labels.js','./phyto-catalog-auto.js','./weather-freshness.js','./zv-detect.js','./reference-age.js','./fuel-price-ref.js','./doc-text.js','./conseils.js','./input-needs.js','./decision-feed.js','./decision-feedback.js','./grass-growth.js','./entry-guard.js','./margin-gap.js','./herd-watch.js','./cost-drift.js','./grazing-rotation.js','./smart-defaults.js','./gesture-rules.js','./weather-race.js','./gps-rates.js','./disease-window.js','./ndvi-peers.js','./billing-actions.js' // mises à jour automatiques et conseils (A0-A9, I1-I7)
 ,'./billing-hub.js','./billing-hub-ui.js','./billing-hub-catalog-ui.js','./billing-hub-settings-ui.js','./billing-hub.css','./billing-refonte-model.js','./lazy-styles.js' // v13 : centre Facturation, feuilles des écrans différés
 ,/* release */'./mcp-bridge.css','./mcp-bridge-ui.js','./mcp-tools.js'
 ,/* release */'./bale-stacks.css','./herd-lot.css','./herd-lot-ui.js','./bale-stacks-ui.js','./bale-stacks.js','./maintenance-ui.js','./rpg-live.js','./team-push.js'
 ,/* release */'./herd-lot.js'
 ,/* release */'./crop-colors.js'
 ,/* release */'./phyto-register.css','./field-access.css','./machine-sheets.css','./duer.css','./live-site.css','./bsv.css','./phyto-revisions.js','./phyto-register.js','./oepp-codes.js','./phyto-register-ui.js','./register-gaps.js','./home-notice.js','./sowing-check.js','./sowing-check-ui.js','./register-catchup.js','./register-catchup-ui.js','./morning-listen.js','./morning-listen-ui.js','./register-home-ui.js','./field-access-ui.js','./field-access.js','./terrain-board-schema.js','./machine-sheet-page.js','./machine-sheet-publisher.js','./terrain-fiche.js','./machine-sheets.js','./duer.js','./read-acks.js','./machine-sheets-ui.js','./duer-ui.js','./live-site-ui.js','./live-site.js','./live-site-backend.js','./live-site-view.js','./bsv-ui.js','./bsv.js'
];

async function fetchWithTimeout(request,ms=4500){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(request,{signal:controller.signal,cache:'no-store'});}finally{clearTimeout(timer);}
}

// Le CDN de GitHub Pages garde ses copies une dizaine de minutes : sans ce paramètre, une installation juste
// après une publication pouvait mettre en cache un ancien app.js à côté de fichiers neufs (versions mélangées).
// Le paramètre change à chaque build, la copie du CDN est donc toujours neuve ; le cache garde le chemin sans paramètre.
function buildUrl(path){const url=new URL(path,self.registration.scope);url.searchParams.set('build',BUILD);return url;}

// Les polices ont un repli natif ; leur absence ne doit pas bloquer toute la mise à jour.
const optionalCore=path=>/\.woff2$/i.test(path);
// Un fichier en panne est redemandé deux fois : sur un réseau faible, une seule coupure annulait toute l'installation,
// et la nouvelle version n'était pas proposée avant la vérification suivante (15 minutes au moins).
async function coreFile(path){
 for(let attempt=1;;attempt++){
   try{const response=await fetchWithTimeout(new Request(buildUrl(path)),20000);
     if(!response.ok)throw new Error(`HTTP ${response.status}`);
     return response;
   }catch(error){if(attempt>2)throw error;await new Promise(resolve=>setTimeout(resolve,attempt*1500));}
 }
}
async function warmCore(){
 const cache=await caches.open(STATIC), failures=[];
 for(let index=0;index<CORE.length;index+=12){
   const paths=CORE.slice(index,index+12);
   await Promise.all(paths.map(async path=>{
     try{await cache.put(path,await coreFile(path));
     }catch(error){if(!optionalCore(path))failures.push(path);}
   }));
   if(failures.length)throw new Error(`Cache essentiel incomplet : ${failures.join(', ')}`);
 }
}

self.addEventListener('install',event=>event.waitUntil(warmCore()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&!([STATIC,RUNTIME,TILES].includes(k))).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));

self.addEventListener('message',event=>{
 if(event.data?.type==='SKIP_WAITING'){self.skipWaiting();return;}
 if(event.data?.type==='GET_STATUS'){
   const reply={type:'STATUS',build:BUILD,staticCache:STATIC,runtimeCache:RUNTIME,at:Date.now()};
   if(event.ports?.[0])event.ports[0].postMessage(reply);else event.source?.postMessage?.(reply);
 }
});

async function navigationResponse(request){
 // Pages autonomes (partage.html, cgu.html, confidentialite.html…) : jamais remplacées par l'appli.
 const page=new URL(request.url).pathname.split('/').pop();
 if(/\.html$/i.test(page)&&page!=='index.html'){try{const network=await fetchWithTimeout(request,8000);if(network)return network;}catch{}const kept=await caches.match(request);if(kept)return kept;}
 // HTML and modules must come from the same installed release. An update is
 // installed atomically and activated through the application's update button.
 const cache=await caches.open(STATIC);
 const installed=await cache.match('./index.html');
 if(installed)return installed;
 try{
   const network=await fetchWithTimeout(request,4500);
   if(network?.ok)return network;
 }catch{}
 return new Response('<h1>Parcelles hors connexion</h1><p>Le cache de l’application n’est pas disponible.</p>',{headers:{'content-type':'text/html;charset=utf-8'},status:503});
}

async function staleWhileRevalidate(request,event){
 const cache=await caches.open(RUNTIME);
 const cached=await cache.match(request);
 const refresh=fetch(request).then(async response=>{if(response?.ok)await cache.put(request,response.clone()).catch(()=>{});return response;}).catch(()=>null);
 event.waitUntil(refresh);
 return cached||await refresh||new Response('',{status:504,statusText:'Offline'});
}

// Tuiles de plus de 30 jours : servies tout de suite depuis le cache, puis renouvelées en tâche de
// fond si le réseau est là (hors économiseur de données). Même règle que tileNeedsRefresh dans
// offline-map.js : un service worker classique ne peut pas importer ce module.
const TILE_REFRESH_MS=30*24*3600*1000;
const refreshingTiles=new Set();
function tileNeedsRefresh(headers,now=Date.now(),maxAgeMs=TILE_REFRESH_MS){
 const raw=typeof headers?.get==='function'?headers.get('x-parcelles-cached-at'):headers?.['x-parcelles-cached-at'];
 const at=Number(raw);
 if(raw==null||raw===''||!Number.isFinite(at)||at<=0)return true;
 return Number(now)-at>maxAgeMs;
}
async function refreshTile(request){
 const url=request.url;if(refreshingTiles.has(url))return;refreshingTiles.add(url);
 try{
   const response=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-cache'});
   if(!response.ok)return;
   const blob=await response.blob();
   await (await caches.open(TILES)).put(url,new Response(blob,{status:200,headers:{'content-type':response.headers.get('content-type')||blob.type||'image/png','x-parcelles-cached-at':String(Date.now()),'x-parcelles-size':String(blob.size)}}));
 }catch{/* échec : l'ancienne tuile reste en cache */}
 finally{refreshingTiles.delete(url);}
}
async function tileResponse(request,event){
 try{
   const cached=await (await caches.open(TILES)).match(request.url);
   if(cached){
     // try séparé : si waitUntil échoue, la tuile en cache doit quand même être servie.
     if(self.navigator?.onLine&&self.navigator?.connection?.saveData!==true&&tileNeedsRefresh(cached.headers)){try{event?.waitUntil(refreshTile(request));}catch{}}
     return cached;
   }
 }catch{}
 return fetch(request).catch(()=>new Response('',{status:504,statusText:'Offline'}));
}

async function coreAssetResponse(request){
 const cache=await caches.open(STATIC);
 const cached=await cache.match(request,{ignoreSearch:true});
 if(cached)return cached;
 const network=await fetch(request,{cache:'no-store'});
 if(network?.ok)await cache.put(request,network.clone()).catch(()=>{});
 return network;
}

// n° 121 — Partage depuis une autre application (Android/Chrome) : fichiers validés puis mis en
// IndexedDB ; app.js les ouvre ensuite dans le tri « C'est quoi ? ». Listes identiques à share-target.js.
const SHARE_EXTENSIONS=['zip','shp','kml','kmz','gpx','xml','pdf','jpg','jpeg'],SHARE_MAX_BYTES=25*1024*1024,SHARE_MAX_FILES=10;
function inboxDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('parcelles-inbox',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('files'))r.result.createObjectStore('files',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function receiveShare(req){
  let stored=0,rejected=0;
  try{
    const form=await req.formData(),files=form.getAll('files').filter(f=>f&&typeof f==='object'&&'size' in f);
    const db=await inboxDb(),receivedAt=Date.now();
    const rows=[];for(const f of files){const ext=(/\.([a-z0-9]+)$/i.exec(f.name||'')||[])[1]?.toLowerCase()||'';if(!SHARE_EXTENSIONS.includes(ext)||!(f.size>0)||f.size>SHARE_MAX_BYTES||rows.length>=SHARE_MAX_FILES){rejected++;continue;}rows.push({id:`share_${receivedAt}_${rows.length}`,name:f.name,type:f.type||'',size:f.size,blob:f,receivedAt});}
    await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');for(const row of rows)tx.objectStore('files').put(row);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
    stored=rows.length;db.close();
  }catch(error){console.warn('[Parcelles] partage reçu',error);}
  return Response.redirect(new URL(`./?inbox=1&n=${stored}&rejected=${rejected}`,self.registration.scope).href,303);
}
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method==='POST'&&url.origin===location.origin&&url.pathname===new URL('./share-target',self.registration.scope).pathname){event.respondWith(receiveShare(req));return;}
 if(req.method!=='GET')return;
 // 10.59 : le site vitrine (site/) n'est pas l'appli : toujours le réseau, jamais index.html à sa place.
 if(url.origin===location.origin&&url.pathname.startsWith(`${SCOPE}site/`))return;
 if(req.mode==='navigate'){event.respondWith(navigationResponse(req));return;}
 if(url.origin===location.origin){
   const isCore=CORE.some(path=>url.pathname===new URL(path,self.registration.scope).pathname);
   event.respondWith(isCore?coreAssetResponse(req):staleWhileRevalidate(req,event));return;
 }
 if(url.hostname==='data.geopf.fr'&&url.pathname==='/wmts'&&url.searchParams.get('REQUEST')==='GetTile'){event.respondWith(tileResponse(req,event));return;}
 const dependencyHost=['cdnjs.cloudflare.com','unpkg.com','www.gstatic.com'].includes(url.hostname);
 if(dependencyHost){event.respondWith(staleWhileRevalidate(req,event));return;}
 // Le reste (synchronisation, météo, fonds de carte) va droit au réseau. Le service worker n'en garde rien, et chaque requête
 // qu'il prend retient l'ancienne version : une écoute en temps réel rendait « Mettre à jour » sans effet.
});

// Periodic Background Sync (Android, application installée) : rappel des travaux et tâches du jour.
self.addEventListener('periodicsync',event=>{
 if(event.tag!=='parcelles-rappels'||!self.ParcellesReminders)return;
 event.waitUntil(self.ParcellesReminders.notifyReminders(self.registration).catch(error=>console.warn('[Parcelles] rappel impossible.',error)));
});
// 10.55 : demande d'un client d'ETA annoncée par le Worker (Web Push), même appli fermée.
self.addEventListener('push',event=>{
 let d;try{d=event.data?.json()||{};}catch{d={title:'Parcelles',body:event.data?.text?.()||''};}
 event.waitUntil(self.registration.showNotification(String(d.title||'Parcelles').slice(0,120),{body:String(d.body||'').slice(0,200),tag:String(d.tag||'parcelles'),icon:'./icon-192.png',badge:'./icon-192.png',data:{url:d.url||'./index.html#demandes'}}));
});
function notificationTarget(value,registrationScope){
 const scope=new URL(registrationScope),fallback=new URL('./index.html#today',scope);
 try{const candidate=new URL(value||fallback.href,scope);
   if(candidate.origin===scope.origin&&candidate.pathname.startsWith(scope.pathname)&&!candidate.username&&!candidate.password)return candidate.href;
 }catch{/* une destination illisible ramène à l'accueil */}
 return fallback.href;
}
self.addEventListener('notificationclick',event=>{
 const target=notificationTarget(event.notification?.data?.url,self.registration.scope);event.notification.close();
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const open=windows.find(c=>c.url.startsWith(self.registration.scope));if(open){await open.focus();if('navigate'in open)await open.navigate(target).catch(()=>{});return;}await self.clients.openWindow(target);})());
});
