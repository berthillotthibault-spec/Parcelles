import {SatelliteService,geometryBounds,anomalies,rasterView} from './satellite.js';
import {escapeHtml as esc} from './utils.js';
import {icon as uiIcon} from './ui.js';
import {skeletonHtml} from './skeletons.js';
import {idleTask} from './performance.js';
import {ndviPeerComparison,publishNdviPeers} from './ndvi-peers.js';import {publishNdviSeries} from './ndvi-phenology.js';
import {analyseParcelle,peerMedians,peerKey,ecartTexte,farmSynthese} from './ndvi-advice.js';
import {NDVI_REFRESH_KEY,NDVI_REFRESH_PERIOD,NDVI_CONCURRENCY,ndviSummary,refreshDue,refreshOrder,runQueue,queueOrder,retryPlan,pruneRetryMemo,rasterFrames,timelineDates,formatImageDate} from './ndvi-map.js';
const date=value=>new Date(value).toLocaleDateString('fr-FR');
const number=value=>value===null||value===undefined?'Non disponible':value.toFixed(2);
const button=(action,label,extra='')=>`<button type="button" class="button secondary" data-sat="${action}" ${extra}>${label}</button>`;
export function createSatelliteUI({store,sync,map,openParcel,showMap,observe,modal,closeModal,toast=()=>{},writable=()=>true,idle=idleTask}){
  const service=new SatelliteService({storage:store.storage,scope:()=>[store.workspaceContext().key,sync.user?.uid||'local'],endpoint:()=>globalThis.PARCELLES_SATELLITE_ENDPOINT||'',token:()=>sync.user?.getIdToken?.()});
  let peers=[],sequence=0,controller=null,current=null,overlaySequence=0,bulk=null,stamps={},ready=false,autoRunning=false;const rasters=new Map(),autoTried={};const NDVI_RETRY_KEY='ndvi-retry-v1',retryMemo={};let retryTimer=null;
  // v9 n° 43 : carte « État des cultures » — résumés NDVI de toutes les parcelles depuis le cache.
  const activeParcels=()=>(store.view?.()??store.snapshot()).parcelles.filter(p=>!p.deletedAt&&p.geometry);
  const scopeKey=()=>JSON.stringify(service.scope());
  function publishNdvi(render=true){const data=new Map();for(const p of activeParcels()){const summary=ndviSummary(service.entriesFor(p));if(summary)data.set(p.id,summary);}map.setNdviData?.(data,{render,blocker:bulkBlockerShort()});
    // Idée 10 : comparaison à culture égale (même cache), publiée pour le fil « À décider ».
    try{peers=ndviPeerComparison(activeParcels(),p=>data.get(p.id)?.series||[]);}catch{peers=[];}publishNdviPeers(peers);
    // Séries NDVI pour la phénologie : levée vue par satellite (ndvi-phenology.js).
    publishNdviSeries(new Map([...data].map(([id,summary])=>[id,summary.series||[]])));
  }
  function bulkBlockerShort(){return bulk?'Mise à jour en cours…':!bulkBlocker()?'':!navigator.onLine?'Hors connexion':!service.endpoint()?'Configuration nécessaire':!sync.user?'Compte cloud requis':'Déjà mise à jour aujourd’hui';}
  function peerHtml(p){const r=peers.find(x=>x.parcelId===p.id);if(!r)return'';
    const head=r.lagging?'Plus faible que les parcelles de même culture':'Dans la moyenne des parcelles de même culture';
    return`<article class="satellite-signal ndvi-peer${r.lagging?' is-lagging':''}"><strong>${esc(head)}</strong><p>${esc(r.text)}.</p>`+
      `<small>${esc(r.lagging?r.why[1]:`${r.peers.length} parcelles comparées à ± 5 jours, sans écart marqué.`)} Signal à vérifier sur le terrain.</small></article>`;}
  // retry : reprise d'échecs (même jour) ; le tampon « déjà mis à jour aujourd’hui » ne la bloque pas.
  function bulkBlocker({retry=false}={}){if(!navigator.onLine)return 'Hors connexion : la carte utilise seulement les valeurs déjà en cache.';if(!service.endpoint())return 'Configuration nécessaire : aucun proxy satellite configuré.';if(!sync.user)return 'Connectez-vous au compte cloud autorisé pour interroger le satellite. Les valeurs déjà en cache restent affichées.';const last=stamps[scopeKey()];if(!retry&&!refreshDue(last))return `Déjà mise à jour aujourd’hui à ${new Date(last).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}. Prochaine mise à jour possible demain (quota du service).`;return '';}
  function ndviStatusHtml(message=''){
    const parcels=activeParcels(),withValue=parcels.filter(p=>ndviSummary(service.entriesFor(p))?.last).length,last=stamps[scopeKey()],blocker=bulk?'':bulkBlocker();
    const head=`<div class="ly-row"><span><strong>État des cultures (satellite)</strong><small>${withValue} / ${parcels.length} parcelle${parcels.length>1?'s':''} avec une valeur NDVI en cache${last?` · mise à jour globale le ${new Date(last).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}`:''}</small></span></div>`;
    if(bulk)return `${head}<progress max="${bulk.total}" value="${bulk.done}" aria-label="Mise à jour satellite"></progress><p class="ly-note" role="status" aria-live="polite">${bulk.cancelling?'Annulation…':`${bulk.done} / ${bulk.total} parcelles${bulk.failed?` · ${bulk.failed} échec${bulk.failed>1?'s':''}`:''} · ${NDVI_CONCURRENCY} requêtes à la fois`}</p><button type="button" class="button secondary" data-sat="ndvi-cancel"${bulk.cancelling?' disabled':''}>Annuler</button>${synthesisHtml()}`;
    return `${head}<button type="button" class="button secondary" data-sat="ndvi-refresh"${blocker||!parcels.length?' disabled':''}>Mettre à jour toutes les parcelles</button><p class="ly-note" role="status" aria-live="polite">${esc(message||blocker||`${parcels.length} requête${parcels.length>1?'s':''}, ${NDVI_CONCURRENCY} à la fois, au plus une fois par jour. Hors connexion, seul le cache est utilisé.`)}</p>${synthesisHtml()}`;
  }
  function paintBulk(message=''){const root=document.querySelector('#ndvi-refresh');if(root)root.innerHTML=ndviStatusHtml(message);const status=document.querySelector('#ndvi-legend-status');if(status)status.textContent=bulk?`${bulk.done} / ${bulk.total}`:message;}
  function ndviControls(){return `<section class="ly-ndvi" id="ndvi-refresh">${ndviStatusHtml()}</section>`;}
  // silent (actualisation automatique) : pas de toast de succès, seulement sur un refus d'autorisation.
  // only : liste d'ids à reprendre (échecs), sans la règle « une fois par jour ».
  async function refreshAll({silent=false,only=null}={}){
    if(bulk)return null;const retry=Array.isArray(only);const blocker=bulkBlocker({retry});if(blocker){paintBulk(blocker);return null;}
    await service.init();const scope=scopeKey(),newest=p=>Math.max(0,...service.entriesFor(p).filter(e=>e.period===NDVI_REFRESH_PERIOD).map(e=>e.savedAt||0));
    const valid=refreshOrder(activeParcels(),newest).filter(p=>{try{geometryBounds(p.geometry);return true;}catch{return false;}}),items=retry?valid.filter(p=>only.includes(p.id)):valid.filter(p=>refreshDue(newest(p)));
    // Après une annulation, on reprend seulement les parcelles pas encore actualisées aujourd’hui.
    if(!items.length){paintBulk(retry?'Aucune parcelle en échec à réessayer.':valid.length?'Toutes les parcelles sont déjà à jour aujourd’hui.':'Aucune parcelle avec un contour exploitable.');return null;}
    const run=bulk={controller:new AbortController(),done:0,total:items.length,failed:0,scope};paintBulk();
    const ordered=queueOrder(items,current?.p?.id);const result=await runQueue(ordered,async(p,signal)=>{const local=new AbortController(),abort=()=>local.abort();let late=false;const timer=setTimeout(()=>{late=true;local.abort();},45000);signal.addEventListener('abort',abort);try{return await service.load(p,NDVI_REFRESH_PERIOD,{refresh:true,fallback:false,signal:local.signal});}catch(error){if(late&&!signal.aborted)throw Error('Délai satellite dépassé.');throw error;}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}},
      {concurrency:NDVI_CONCURRENCY,retries:2,signal:run.controller.signal,stopOn:error=>/autoris|Connectez|Configuration|Hors connexion/.test(error.message),onProgress:({done,failed})=>{run.done=done;run.failed=failed;publishNdvi();paintBulk();}});
    bulk=null;
    recordRetries(scope,result,ordered);
    if(!retry&&result.ok&&!result.cancelled&&!result.stopped&&scope===scopeKey()){stamps={...stamps,[scope]:Date.now()};try{await store.storage.set(NDVI_REFRESH_KEY,stamps);}catch{}}
    publishNdvi();
    const summary=result.cancelled?`Mise à jour annulée : ${result.ok} parcelle${result.ok>1?'s':''} actualisée${result.ok>1?'s':''} sur ${result.total}. Relancer reprend les parcelles restantes.`:result.stopped?result.stopped.message:`${result.ok} parcelle${result.ok>1?'s':''} actualisée${result.ok>1?'s':''} sur ${result.total}${result.failed?` · ${result.failed} échec${result.failed>1?'s':''}`:''}.`;
    paintBulk(summary);
    if(!silent)toast(summary,result.stopped||(!result.ok&&!result.cancelled)?'error':'success');
    else if(result.stopped&&/autoris|Connectez/.test(result.stopped.message||''))toast(`Indices satellite non actualisés : ${result.stopped.message}`,'error');
    return result;
  }
  // Parcelles à reprendre : en échec aujourd’hui (reprise manuelle) ou, en automatique, celles dont la reprise est due ;
  // plus celles bloquées par « Hors connexion » (repartent au retour en ligne).
  function retryIds({auto=false}={}){const plan=retryPlan(retryMemo[scopeKey()]||{}),live=new Set(activeParcels().map(p=>p.id));return [...new Set([...(auto?plan.due:plan.ids),...plan.offline])].filter(id=>live.has(id));}
  // Mémorise les échecs (heure, nombre d'essais) et les parcelles bloquées hors connexion ; replanifie la reprise du jour.
  function recordRetries(scope,result,ordered){
    const memo=retryMemo[scope]||(retryMemo[scope]={});
    if(!result.cancelled)ordered.forEach((item,i)=>{const id=item?.id,r=result.results[i];if(!id)return;
      if(!r){if(result.stopped&&/Hors connexion/.test(result.stopped.message||''))memo[id]={...memo[id],offline:true};return;}
      if(r.ok){delete memo[id];return;}
      const message=r.error?.message||'';
      if(/Hors connexion/.test(message))memo[id]={...memo[id],offline:true};
      else if(!/autoris|Connectez|Configuration/.test(message))memo[id]={at:Date.now(),attempts:(memo[id]?.attempts||0)+1};});
    retryMemo[scope]=pruneRetryMemo(memo);
    scheduleRetries();
    Promise.resolve().then(()=>store.storage.set(NDVI_RETRY_KEY,retryMemo)).catch(()=>{});
  }
  // Un seul minuteur : la prochaine reprise du jour (15 min, 30 min, 1 h…). Jamais le lendemain.
  function scheduleRetries({minDelay=0}={}){
    clearTimeout(retryTimer);retryTimer=null;
    const plan=retryPlan(retryMemo[scopeKey()]||{});
    if(!Number.isFinite(plan.next))return;
    retryTimer=setTimeout(()=>{retryTimer=null;autoRefresh({retry:true});},Math.max(minDelay,plan.next-Date.now()));
  }
  // Synthèse de la ferme (ndvi-advice.js) : une phrase, compteurs par niveau, « À regarder cette semaine », reprises.
  function synthesisHtml(){
    const rows=activeParcels().map(p=>({parcel:p,summary:ndviSummary(service.entriesFor(p))}));if(!rows.length)return'';
    const s=farmSynthese(rows,{now:Date.now()}),ids=retryIds(),blocker=bulk?'':bulkBlocker({retry:true}),c=s.confiances;
    const names=ids.map(id=>rows.find(r=>r.parcel.id===id)?.parcel.nom||'Parcelle');
    const counter=(label,value)=>`<div class="metric-card"><small>${label}</small><strong>${value}</strong></div>`;
    const watch=s.watch.length?s.watch.map(w=>`<article class="satellite-signal"><strong>${esc(w.nom)}</strong><p>${esc(w.raison)}</p><div class="satellite-actions">${button('open','Ouvrir la parcelle',`data-parcel="${esc(w.parcelId)}"`)}</div></article>`).join(''):'<p class="form-note">Rien d’urgent à signaler cette semaine.</p>';
    const retry=ids.length?`<article class="satellite-signal"><strong>${ids.length} parcelle${ids.length>1?'s':''} en échec</strong><p>${esc(names.slice(0,3).join(', '))}${names.length>3?' et d’autres':''}.</p><div class="satellite-actions">${button('retry-failed',ids.length>1?`Réessayer les ${ids.length} parcelles`:'Réessayer la parcelle',blocker?'disabled':'')}</div>${blocker?`<p class="form-note">${esc(blocker)}</p>`:''}</article>`:'';
    return `<section class="ndvi-synthese" aria-label="Synthèse de la ferme"><p><strong>${esc(s.texte)}</strong></p><div class="detail-grid">${counter('Sol nu',s.bandes.sol)}${counter('Faible',s.bandes.faible)}${counter('Moyenne',s.bandes.moyenne)}${counter('Bonne',s.bandes.bonne)}${counter('Très forte',s.bandes.forte)}${counter('Pas d’image récente',s.sansImage)}</div><p class="form-note">${s.dates?`Images du ${formatImageDate(s.dates.du)} au ${formatImageDate(s.dates.au)}`:'Aucune image exploitable'} · confiance : bonne ${c.bonne}, moyenne ${c.moyenne}, faible ${c.faible}.</p><h4>À regarder cette semaine</h4>${watch}${retry}</section>`;
  }
  // Actualisation automatique : au plus une tentative par jour et par scope (même après un échec,
  // pour ne pas boucler), seulement dans l'onglet écrivain, en ligne, hors économie de données.
  function autoBlocker({retry=false}={}){
    if(!ready)return 'not-ready';if(autoRunning||bulk)return 'running';
    if(globalThis.navigator?.connection?.saveData===true)return 'save-data';
    // Mode démonstration : parcelles fictives, on ne consomme pas le quota du compte.
    if(store.isDemo||store.workspaceContext?.()?.demo||(store.view?.()??store.snapshot()).metadata?.demo)return 'demo';
    if((store.view?.()??store.snapshot()).preferences?.ndviAutoRefresh===false)return 'preference';
    if(!writable())return 'read-only';
    if(!activeParcels().length)return 'no-parcel';
    if(bulkBlocker({retry}))return 'blocked';
    if(!retry&&!refreshDue(autoTried[scopeKey()]))return 'tried-today';
    return '';
  }
  async function autoRefresh({retry=false}={}){
    if(autoBlocker({retry}))return null;
    const scope=scopeKey();autoTried[scope]=Date.now();autoRunning=true;
    try{
      // Un autre onglet a pu actualiser depuis le chargement : on relit les tampons du jour.
      try{const saved=await store.storage.get(NDVI_REFRESH_KEY);if(saved&&typeof saved==='object')for(const [key,at] of Object.entries(saved))if(Number.isFinite(at)&&!(stamps[key]>=at))stamps={...stamps,[key]:at};}catch{}
      if(bulk||bulkBlocker({retry}))return null;
      return await refreshAll({silent:true,...(retry?{only:retryIds({auto:true})}:{})});
    }catch{return null;}finally{autoRunning=false;}
  }
  function cancelAll(){if(!bulk)return;bulk.cancelling=true;bulk.controller.abort();paintBulk();}
  const parcel=id=>store.snapshot().parcelles.find(p=>p.id===id&&!p.deletedAt);
  const signals=e=>[...anomalies(e.series),...(e.zones||[])].filter(x=>!(e.ignored||[]).includes(x.id));
  function valid(ticket,root){return ticket===sequence&&root.isConnected&&current?.scope===JSON.stringify(service.scope());}
  function cancel(){sequence++;overlaySequence++;controller?.abort();current=null;}
  function mount(p){cancel();const root=document.querySelector('#satellite-panel');if(!root)return;const ticket=sequence;current={p,period:'30',root,scope:JSON.stringify(service.scope()),entry:null,failed:false};render();service.init().then(()=>{if(valid(ticket,root)){current.entry=service.peek(p,'30');render();}}).catch(()=>{if(valid(ticket,root))render('Le cache satellite est indisponible.');});}
  function render(message='',busy=false){if(!current)return;const{p,period,root,entry}=current,failed=Boolean(current.failed);let geometryError='';try{geometryBounds(p.geometry);}catch(e){geometryError=e.message;}
    const usable=entry?.series.filter(r=>r.usable)||[],last=usable.at(-1),previous=usable.at(-2),all=entry?.series||[],alerts=entry?signals(entry):[];
    root.innerHTML=`<section class="panel satellite-panel"><div class="panel-heading"><h2>Satellite</h2>${button('connection','Connexion')}</div><p class="form-note">Sentinel-2 L2A · données à la demande · signal à vérifier sur le terrain.</p><label>Période<select id="satellite-period" ${busy?'disabled':''}>${[['latest','Dernière image (60 jours)'],['7','7 jours'],['14','14 jours'],['30','30 jours'],['campaign','Campagne (depuis août)']].map(([key,label])=>`<option value="${key}" ${period===key?'selected':''}>${label}</option>`).join('')}</select></label><div class="satellite-actions">${button('load',busy?'Chargement…':entry?'Actualiser':'Charger les données',busy||geometryError?'disabled':'')}</div><p role="status" aria-live="polite">${esc(geometryError||message||(busy?'Chargement satellite…':!navigator.onLine?'Hors connexion · consultation du cache uniquement.':!service.endpoint()?'Configuration nécessaire : aucun proxy satellite configuré.':!entry?'Données non chargées.':''))}</p>${failed?`<div class="satellite-actions">${button('retry',busy?'Chargement…':'Réessayer',busy?'disabled':'')}</div>`:''}${busy?skeletonHtml('chart',{label:'Chargement des images satellite…'}):''}${entry?`<p class="form-note">Cache mis à jour le ${new Date(entry.savedAt).toLocaleString('fr-FR')}${Date.now()-entry.savedAt>86400000?' · à actualiser':''}${navigator.onLine?'':' · hors connexion'}${entry.cacheWarning?' · '+esc(entry.cacheWarning):''}</p>`:''}${entry&&!last?`<p><strong>Aucune image exploitable sur cette période.</strong><br>${all.some(r=>r.cloudCoverage>30)?'Couverture nuageuse trop importante.':all.length?'Moins de 70 % de pixels exploitables ou qualité inconnue.':'Aucune acquisition disponible pour ce contour et ces dates.'}</p>`:''}${last?`${adviceHtml(p)}<p>Dernière image exploitable : <strong>${date(last.date)}</strong></p><div class="detail-grid"><div class="metric-card"><small>NDVI moyen</small><strong>${number(last.ndvi)}</strong></div><div class="metric-card"><small>Nuages · pixels observés</small><strong>${number(last.cloudCoverage)} %</strong></div><div class="metric-card"><small>Évolution depuis ${previous?date(previous.date):'—'}</small><strong>${previous?(last.ndvi-previous.ndvi>=0?'+':'')+(last.ndvi-previous.ndvi).toFixed(2):'Historique insuffisant'}</strong></div>${last.ndmi!==null?`<div class="metric-card"><small>NDMI moyen</small><strong>${number(last.ndmi)}</strong></div>`:''}</div>${peerHtml(p)}${history(all)}${frise(p)}<div class="satellite-actions">${button('layer','Image satellite','data-kind="rgb"')}${button('layer','NDVI','data-kind="ndvi"')}${last.ndmi!==null?button('layer','NDMI','data-kind="ndmi"'):''}${button('layer','Anomalies','data-kind="anomalies"')}</div><p class="form-note">NDVI : végétation ; NDMI : humidité de la végétation. Une couverture partielle peut subsister en bord de scène. Ces indices ne déterminent pas la cause d’un changement.</p>${alerts.map(a=>`<article class="satellite-signal"><strong>${uiIcon('alert',{size:16,className:'ui-icon inline-icon'})}${esc(a.title)}</strong><p>${esc(a.detail)}</p><small>Signal à vérifier · image du ${date(last.date)}</small><div class="satellite-actions">${button('layer','Voir sur carte','data-kind="anomalies"')}${button('observe','Ajouter observation',`data-signal="${esc(a.id)}"`)}${button('ignore','Ignorer',`data-signal="${esc(a.id)}"`)}</div></article>`).join('')}`:''}</section>`;
    root.querySelector('#satellite-period').onchange=e=>{controller?.abort();sequence++;current.period=e.target.value;current.entry=service.peek(p,current.period);render();};
  }
  // Lecture en langage d'éleveur : sens de la valeur, évolution, écart à la ferme, conseil.
  function adviceHtml(p){const rows=activeParcels().map(q=>({parcel:q,summary:ndviSummary(service.entriesFor(q))})),mine=rows.find(r=>r.parcel.id===p.id)?.summary||null,a=analyseParcelle({parcel:p,summary:mine,peerMedian:peerMedians(rows).get(peerKey(p))??null});if(!a.ok)return'';return `<section class="ndvi-advice" aria-label="Lecture de la vigueur"><h3>Ce que cela veut dire</h3><p><strong>${esc(a.band.label)}</strong> : ${esc(a.sens)}</p><p>Évolution : ${esc(a.trend.texte)}</p>${a.peerDelta!==null?`<p>${esc(ecartTexte(a.peerDelta))}</p>`:''}<p class="form-note">${esc(a.confiance.texte)}</p><h4>Conseil</h4><ul>${a.conseils.map(c=>`<li>${esc(c)}</li>`).join('')}</ul></section>`;}
  function frise(p){const dates=timelineDates(service.entriesFor(p));if(!dates.length)return'';const cached=dates.filter(d=>d.cached).length;return`<figure class="satellite-frise"><figcaption>Frise des images NDVI · ${cached} en cache sur ${dates.length} date${dates.length>1?'s':''} exploitable${dates.length>1?'s':''}</figcaption><div class="satellite-frise-row">${dates.map(d=>`<button type="button" class="satellite-frise-date${d.cached?' is-cached':''}" data-sat="frame" data-parcel="${esc(p.id)}" data-date="${d.date}"${!d.cached&&!navigator.onLine?' disabled':''} aria-label="${d.label} · ${d.cached?'image en cache : afficher sur la carte':'charger l’image NDVI de cette date (une requête)'}"><i aria-hidden="true"></i><span>${d.label.slice(0,5)}</span></button>`).join('')}</div><small>Plein : image en cache, affichée sur la carte avec un curseur de dates · vide : à charger${navigator.onLine?'':' (hors connexion)'}.</small></figure>`;}
  function history(rows){const good=rows.filter(r=>r.usable);if(!good.length)return'';const min=Date.parse(rows[0].date),span=Math.max(86400000,Date.parse(rows.at(-1).date)-min),points=good.map(r=>`${20+(Date.parse(r.date)-min)/span*280},${110-(r.ndvi+1)*45}`).join(' ');return`<figure class="satellite-history"><figcaption>Historique NDVI · −1 à 1</figcaption><svg viewBox="0 0 320 130" role="img" aria-label="Évolution NDVI ; valeurs détaillées dans le tableau"><path d="M20 20V110H300" fill="none" stroke="currentColor" opacity=".3"/><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2"/>${good.map(r=>`<circle cx="${20+(Date.parse(r.date)-min)/span*280}" cy="${110-(r.ndvi+1)*45}" r="3" fill="currentColor"/>`).join('')}<text x="1" y="23" font-size="10">1</text><text x="1" y="112" font-size="10">−1</text></svg><details><summary>Dates, indices et qualité (${rows.length})</summary><div class="satellite-table"><table><thead><tr><th>Date</th><th>NDVI</th><th>Nuages</th><th>Qualité</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${date(r.date)}</td><td>${number(r.ndvi)}</td><td>${r.cloudCoverage===null?'—':r.cloudCoverage.toFixed(0)+' %'}</td><td>${r.usable?'Exploitable':'Écartée'}</td></tr>`).join('')}</tbody></table></div></details></figure>`;}
  async function load(){if(!current)return;const ctx=current,ticket=++sequence;controller?.abort();controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),45000);render('',true);try{const entry=await service.load(ctx.p,ctx.period,{refresh:true,signal:controller.signal});publishNdvi();if(valid(ticket,ctx.root)){current.entry=entry;current.failed=false;render();}}catch(e){if(valid(ticket,ctx.root)){current.failed=true;render(e.name==='AbortError'?'Chargement interrompu ou délai dépassé. Réessayez.':e.message);}}finally{clearTimeout(timeout);}}
  async function layer(kind,p=current?.p,entry=current?.entry,at=null){if(!p||!entry)throw Error('Ouvrez Satellite sur une parcelle et chargez ses données.');const ticket=++overlaySequence,scope=JSON.stringify(service.scope()),bounds=geometryBounds(p.geometry),last=entry.series.filter(r=>r.usable).at(-1);if(!last)throw Error('Aucune image exploitable.');const day=kind==='anomalies'?last.date:at||last.date;const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),45000);try{render('Chargement de la couche…');let url='',zones=entry.zones||[];if(kind!=='anomalies'||!entry.zones){const raw=await service.image(p,entry,kind==='rgb'?'rgb':'indices',abort.signal,day);if(kind==='rgb')url=raw;else{const raster=await rasterView(raw,kind,bounds);url=raster.url;rasters.set(`${kind}:${day}:${raw.length}`,url);if(day===last.date){zones=raster.zones.map(z=>({...z,id:last.date+'-'+z.id}));entry.zones=zones;await service.save(entry);}}}publishNdvi(false);
    if(ticket!==overlaySequence||scope!==JSON.stringify(service.scope()))return;
    closeModal();showMap(p.id);map.setSatelliteOverlay({url:kind==='anomalies'?'':url,bounds,geometry:p.geometry,zones:kind==='anomalies'?zones.filter(z=>!entry.ignored?.includes(z.id)):[],label:`${p.nom} · ${kind.toUpperCase()} · ${date(day)}${navigator.onLine?'':' · hors connexion'}`,timeline:kind==='anomalies'?null:timeline(kind,p,bounds,day)});render();
  }finally{clearTimeout(timeout);}}
  // Frise de la carte : uniquement les images déjà en cache pour cette parcelle (aucune requête).
  function timeline(kind,p,bounds,day){const frames=rasterFrames(service.entriesFor(p),kind==='rgb'?'rgb':'indices').map(f=>({...f,label:formatImageDate(f.date)}));if(!frames.length)return null;const index=Math.max(0,frames.findIndex(f=>f.date===day));
    return{frames,index,labelFor:i=>`${p.nom} · ${kind.toUpperCase()} · ${frames[i].label}${navigator.onLine?'':' · hors connexion'}`,load:async i=>{const f=frames[i],raw=f?.entry.images?.[f.key];if(!raw)throw Error('Image absente du cache.');if(kind==='rgb')return raw;const k=`${kind}:${f.date}:${raw.length}`;if(!rasters.has(k)){if(rasters.size>24)rasters.delete(rasters.keys().next().value);rasters.set(k,(await rasterView(raw,kind,bounds)).url);}return rasters.get(k);}};}
  function connection(){modal('Connexion satellite','Sentinel-2 via un proxy sécurisé',`<p>${service.endpoint()?'Proxy configuré. La connexion sera vérifiée lors du chargement d’une parcelle.':'Configuration nécessaire.'}</p><p>${sync.user?'Compte cloud connecté ; son autorisation est vérifiée par le proxy.':'Connectez-vous au cloud pour accéder au service.'}</p>${service.endpoint()?'':'<p>Le service satellite n’est pas encore configuré pour cette installation.</p>'}`,`${sync.user?'':'<button class="button primary" data-action="open-account">Se connecter</button>'}<button class="button secondary" data-action="close-modal">Fermer</button>`);}
  function mapControls(){const p=parcel(map.selectedId);return`<section class="form-section"><h3>Satellite agricole</h3><p>${p?esc(p.nom):'Sélectionnez une parcelle pour charger ses données.'}</p>${p?button('open','Ouvrir Satellite',`data-parcel="${esc(p.id)}"`):''}${p&&service.peek(p)?.series.some(r=>r.usable)?`<div class="satellite-actions">${[['rgb','Image satellite'],['ndvi','NDVI'],...(service.peek(p).series.some(r=>r.usable&&r.ndmi!==null)?[['ndmi','NDMI']]:[]),['anomalies','Anomalies']].map(([kind,label])=>button('layer',label,`data-kind="${kind}" data-parcel="${esc(p.id)}"`)).join('')}</div>`:''}${map.satelliteOverlay?`<p>${esc(map.satelliteLabel)}</p><label>Opacité<input data-sat-opacity type="range" min="0" max="1" step=".05" value="${map.satelliteOpacity??.7}"></label>${button('clear','Désactiver la couche')}`:''}</section>`;}
  document.addEventListener('input',e=>{if(e.target.matches('[data-sat-opacity]'))map.setSatelliteOpacity(Number(e.target.value));});
  document.addEventListener('click',async e=>{const b=e.target.closest('[data-sat]');if(!b)return;try{const action=b.dataset.sat;if(action==='open'){closeModal();openParcel(b.dataset.parcel,'satellite');}else if(action==='connection')connection();else if(action==='load')await load();else if(action==='layer'){b.disabled=true;const p=b.dataset.parcel?parcel(b.dataset.parcel):current?.p;await layer(b.dataset.kind,p,b.dataset.parcel?service.peek(p):current?.entry);}else if(action==='clear'){overlaySequence++;map.clearSatelliteOverlay();closeModal();}else if(action==='observe'&&current?.entry){const s=signals(current.entry).find(a=>a.id===b.dataset.signal);if(s)observe(current.p.id,`${s.title} — image du ${current.entry.series.filter(r=>r.usable).at(-1).date}. Signal satellite à vérifier. ${s.detail}`);}else if(action==='ignore'&&current?.entry){await service.ignore(current.entry,b.dataset.signal);render();publishNdvi();}else if(action==='ndvi-refresh')await refreshAll();else if(action==='retry-failed')await refreshAll({only:retryIds()});else if(action==='retry')await load();else if(action==='ndvi-cancel')cancelAll();else if(action==='frame'){const p=current?.p||parcel(b.dataset.parcel),date=b.dataset.date,entries=service.entriesFor(p),frame=rasterFrames(entries).find(f=>f.date===date),entry=frame?.entry||[current?.entry,...entries].find(e=>e?.series.some(r=>r.usable&&r.date===date));if(!entry)throw Error('Image indisponible pour cette date.');await layer('ndvi',p,entry,date);}}catch(error){if(current?.root.isConnected)render(error.name==='AbortError'?'Délai satellite dépassé.':error.message);else modal('Satellite','',`<p>${esc(error.message)}</p>`);}finally{b.disabled=false;}});
  for(const event of ['online','offline'])window.addEventListener(event,()=>{if(current?.root.isConnected)render();if(event==='online')idle(()=>autoRefresh({retry:retryPlan(retryMemo[scopeKey()]||{}).offline.length>0}),{timeout:3000});});
  // Onglet redevenu écrivain (« Utiliser ici ») : l'actualisation automatique est retentée, comme à la connexion.
  let lastUid=sync.user?.uid||null,lastReadOnly=Boolean(store.tabReadOnly);
  store.subscribe(()=>{const uid=sync.user?.uid||null,readOnly=Boolean(store.tabReadOnly);if((uid&&uid!==lastUid)||(lastReadOnly&&!readOnly))idle(()=>autoRefresh(),{timeout:3000});lastUid=uid;lastReadOnly=readOnly;overlaySequence++;map.clearSatelliteOverlay();if(current&&current.scope!==JSON.stringify(service.scope()))cancel();if(bulk&&bulk.scope!==scopeKey())cancelAll();publishNdvi(false);});
  service.init().then(async()=>{try{stamps=await store.storage.get(NDVI_REFRESH_KEY)||{};}catch{stamps={};}try{Object.assign(retryMemo,await store.storage.get(NDVI_RETRY_KEY)||{});for(const key of Object.keys(retryMemo))retryMemo[key]=pruneRetryMemo(retryMemo[key]);}catch{}ready=true;publishNdvi();idle(()=>autoRefresh(),{timeout:3000});scheduleRetries({minDelay:8000});}).catch(()=>{});
  return{mount,source:{service,ready:()=>Boolean(navigator.onLine&&sync.user&&service.endpoint())},cancel,mapControls,connection,ndviControls,refreshAll,autoRefresh,autoBlocker,cancelAll,publishNdvi};
}
