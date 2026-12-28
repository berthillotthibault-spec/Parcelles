// Premier lancement « carte d’abord » : je retrouve mes parcelles PAC en 3 touches.
// Commune → carte PAC (RPG IGN) → je touche mes îlots → « Ajouter ces parcelles ».
import {escapeHtml,formatNumber} from './utils.js';
import {fetchRpgFeatures,rpgFeatureId} from './rpg.js';
import {baseLayerDefinition} from './basemaps.js';
import {DUR,haptic} from './motion.js';
import {cultureColor} from './crop-colors.js';
import {html,raw} from './safe-html.js';
import {asksFirstWork,firstWorkTypes} from './first-work.js';
import {typeBadge} from './quick-work.js';
import {GLYPHS} from './quick-entry-ui.js';
import {localDay} from './home-priorities.js';
import {
  ONBOARDING_RPG_RADIUS_KM,BATCH_LIMIT,addRpgParcelsBatch,countLabel,cropLegend,farmSummary,farmSummaryLabel,featureCrop,
  geocodeUrl,onboardingRpgYears,parseGeocode,selectionSummary
} from './rpg-onboarding.js';

const DEFAULT_CENTER=[46.6,2.4];
const STYLE={color:'#805000',weight:2,opacity:.95,fillColor:'#f6ce59',fillOpacity:.22};
// 10.62.16 : une parcelle choisie prend la couleur de sa culture (crop-colors.js) ; le liseré blanc la détache de la photo.
const selectedStyle=color=>({color:'#ffffff',weight:3,opacity:1,fillColor:color,fillOpacity:.78});
const ownedStyle=color=>({color:'#ffffff',weight:2,opacity:.9,fillColor:color,fillOpacity:.45,dashArray:'4 3'});
const still=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;

function bboxSquare(lat,lon,radiusKm){
  const dLat=radiusKm/111.32,dLon=radiusKm/(111.32*Math.max(.2,Math.cos(lat*Math.PI/180)));
  return{type:'Polygon',coordinates:[[[lon-dLon,lat-dLat],[lon+dLon,lat-dLat],[lon+dLon,lat+dLat],[lon-dLon,lat+dLat],[lon-dLon,lat-dLat]]]};
}
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
// L’IGN ne répond pas (rpg.js) : inutile d’attendre 20 s de plus par millésime.
const noAnswer=error=>/réseau|Connexion impossible|trop de temps|indisponible|trop de demandes/i.test(String(error?.message||''));
const GEOCODE_TIMEOUT_MS=10000;
const FAILURES={
  offline:['Pas de connexion.','La carte PAC et les contours viennent de l’IGN. Réessayez avec du réseau, ou importez un fichier (telepac, SHP, Excel…).'],
  silent:['L’IGN ne répond pas.','Son service est occupé ou en panne, ou votre réseau est faible. Réessayez dans un instant, ou importez un fichier (telepac, SHP, Excel…).']
};

// « Et hier, qu'avez-vous fait ? » : les travaux de saison de first-work.js, en tuiles comme dans « + ».
function firstWorkHTML(state){
  const tile=(type,label,family)=>html`<button type="button" class="qw-tile" data-first-work="${type}"><span class="wk-badge" data-family="${family}" aria-hidden="true">${raw(GLYPHS[family]||GLYPHS.other)}</span><b>${label}</b></button>`;
  return String(html`<section class="rpg-first" aria-labelledby="rpg-first-title"><h3 id="rpg-first-title">Et hier, qu’avez-vous fait ?</h3>
    <div class="qw-tiles">${firstWorkTypes(state,localDay()).map(type=>tile(type,type,typeBadge(type).family))}${tile('','Autre travail','other')}</div></section>`);
}

export function createRpgOnboardingUI({store,modal,closeModal,toast,importFile,otherWays=importFile,onChanged,showMap,noteWork=null}){
  let pickMap=null,doneMap=null,controller=null,year=null,welcome=null,place='',shownHa=0,climbing=0,again=null;
  const selected=new Map();let loaded=new Map(),layer=null;
  const $=selector=>document.querySelector(selector);
  const alive=()=>Boolean(pickMap&&pickMap.getContainer()?.isConnected);

  function dispose(){
    controller?.abort();controller=null;
    try{pickMap?.remove();}catch{}pickMap=null;layer=null;
    try{doneMap?.remove();}catch{}doneMap=null;
  }
  function setStatus(text,kind=''){
    const node=$('#rpg-pick-status');if(!node)return;node.textContent=text;node.className=`rpg-pick-status${kind?` is-${kind}`:''}`;
    $('#rpg-pick-offline').hidden=true;
  }
  // `again` = ce que « Réessayer » relance : la même recherche ou le même endroit.
  function showFailure(kind){
    const [title,text]=FAILURES[kind];setStatus(title,'error');
    const box=$('#rpg-pick-offline');if(!box)return;
    $('#rpg-pick-why').textContent=text;box.hidden=false;box.scrollIntoView({block:'nearest'});
  }
  function updateCount(){
    const summary=selectionSummary([...selected.values()],year||undefined),count=$('#rpg-pick-count'),add=$('#rpg-pick-add'),clear=$('#rpg-pick-clear');
    if(count)climb(count,summary);
    const legend=$('#rpg-pick-crops');
    if(legend)legend.innerHTML=cropLegend([...selected.values()],year||undefined).map(row=>`<li><i${row.color?` style="background:${row.color}"`:''}></i>${escapeHtml(row.label)} ${formatNumber(Math.round(row.surfaceHa*10)/10)} ha</li>`).join('');
    if(add){add.hidden=Boolean(welcome)&&!summary.count;add.disabled=!summary.count;add.textContent=summary.count?`Ajouter ces parcelles (${summary.count})`:'Ajouter ces parcelles';}
    if(clear)clear.hidden=!summary.count;
  }
  // Le total monte jusqu’à sa valeur ; d’un coup si l’appareil demande moins de mouvement.
  function climb(node,{count,surfaceHa}){
    cancelAnimationFrame(climbing);
    const from=shownHa,start=performance.now();
    const step=now=>{
      const k=still()?1:Math.min(1,Math.max(0,now-start)/DUR.slow);
      shownHa=from+(surfaceHa-from)*(1-(1-k)**3);node.textContent=countLabel(count,shownHa);
      if(k<1)climbing=requestAnimationFrame(step);
    };
    step(start);
  }
  function ownedIds(){return new Set(store.state.parcelles.filter(parcel=>!parcel.deletedAt).map(parcel=>parcel.sourceId).filter(Boolean));}
  function styleFor(id,feature,owned){
    if(!selected.has(id)&&!owned.has(id))return STYLE;
    return(selected.has(id)?selectedStyle:ownedStyle)(featureCrop(feature,year||undefined).color);
  }

  function render(){
    if(!pickMap||typeof L==='undefined')return;
    if(layer){pickMap.removeLayer(layer);layer=null;}
    const owned=ownedIds(),features=new Map(loaded);
    for(const [id,feature] of selected)if(!features.has(id))features.set(id,feature);
    layer=L.geoJSON({type:'FeatureCollection',features:[...features.values()]},{
      style:feature=>styleFor(rpgFeatureId(feature,{year}),feature,owned),
      onEachFeature:(feature,path)=>{
        const id=rpgFeatureId(feature,{year});
        path.on('click',()=>{
          if(owned.has(id)){setStatus('Cette parcelle est déjà dans votre exploitation.','info');return;}
          if(selected.has(id))selected.delete(id);
          else{if(selected.size>=BATCH_LIMIT){setStatus(`Au plus ${BATCH_LIMIT} parcelles par ajout : validez celles-ci, puis continuez.`,'warn');return;}selected.set(id,feature);}
          path.setStyle(styleFor(id,feature,owned));updateCount();haptic('tick',{enabled:store.state.preferences?.nativeHaptics!==false}).catch(()=>{});
        });
      }
    }).addTo(pickMap);
  }

  async function loadAround(latitude,longitude){
    again=()=>loadAround(latitude,longitude);
    if(offline()){showFailure('offline');return;}
    controller?.abort();const local=new AbortController();controller=local;
    const geometry=bboxSquare(latitude,longitude,ONBOARDING_RPG_RADIUS_KM),years=onboardingRpgYears();
    for(const candidate of years){
      setStatus(`Chargement des parcelles PAC ${candidate}…`,'busy');
      try{
        const data=await fetchRpgFeatures({geometry,year:candidate,signal:local.signal,requestTimeoutMs:20000,onProgress:detail=>{
          if(controller===local&&detail.loaded)setStatus(`Chargement des parcelles PAC ${candidate}… ${detail.loaded}${detail.total!=null?` / ${detail.total}`:''}`,'busy');
        }});
        if(controller!==local||!alive())return;
        if(!data.features.length&&candidate!==years[years.length-1])continue;
        if(year!==null&&year!==candidate&&selected.size){selected.clear();}
        year=candidate;loaded=new Map(data.features.map(feature=>[rpgFeatureId(feature,{year}),feature]));
        $('.rpg-pick')?.classList.replace('is-start','is-loaded');pickMap.invalidateSize();
        render();updateCount();
        const note=$('#rpg-pick-year');if(note)note.textContent=String(year);
        setStatus(loaded.size?`${loaded.size} parcelle${loaded.size>1?'s':''} PAC ${year} : touchez les vôtres.`:'Aucune parcelle PAC déclarée autour de ce point. Déplacez la carte puis « Charger ici ».',loaded.size?'ok':'warn');
        return;
      }catch(error){
        if(error?.name==='AbortError'||controller!==local)return;
        if(noAnswer(error))break;
      }
    }
    if(controller===local&&alive())showFailure('silent');
  }

  async function searchCommune(commune){
    const url=geocodeUrl(commune);
    if(!url){setStatus('Champ obligatoire : commune (ou touchez « Autour de moi »).','error');$('#rpg-pick-commune')?.focus();return;}
    again=()=>searchCommune(commune);
    if(offline()){showFailure('offline');return;}
    controller?.abort();const local=new AbortController(),timer=setTimeout(()=>local.abort(),GEOCODE_TIMEOUT_MS);controller=local;
    setStatus('Recherche de la commune…','busy');
    let places=null;
    try{
      const response=await fetch(url,{headers:{accept:'application/json'},signal:local.signal});
      if(response.ok)places=parseGeocode(await response.json());
    }catch{}finally{clearTimeout(timer);}
    if(controller!==local||!alive())return; // une recherche plus récente a pris la main
    if(!places){showFailure('silent');return;}
    if(!places.length){setStatus(`Commune introuvable : « ${commune} ». Vérifiez l’orthographe ou touchez « Autour de moi ».`,'error');return;}
    const {name,latitude,longitude}=places[0];place=name;
    pickMap.setView([latitude,longitude],14);
    await loadAround(latitude,longitude);
  }

  function locate(){
    if(!navigator.geolocation){setStatus('La localisation n’est pas disponible sur cet appareil.','error');return;}
    controller?.abort();controller=null;setStatus('Localisation en cours…','busy');
    navigator.geolocation.getCurrentPosition(position=>{
      if(!alive())return;const {latitude,longitude}=position.coords;place='';pickMap.setView([latitude,longitude],15);loadAround(latitude,longitude);
    },()=>{
      setStatus('Position refusée ou introuvable : donnez votre commune.','error');
      $('#rpg-pick-locate')?.classList.replace('primary','secondary');$('#rpg-pick-search [type="submit"]')?.classList.replace('secondary','primary');$('#rpg-pick-commune')?.focus();
    },{enableHighAccuracy:false,timeout:15000,maximumAge:300000});
  }

  /**
   * `first` : premier écran de l’appli (onboarding-ui.js) ; `first.leave(commune)` est attendu avant toute sortie vers la suite.
   */
  function open({commune='',welcome:first=null}={}){
    dispose();selected.clear();loaded=new Map();year=null;welcome=first;place='';shownHa=0;again=null;
    const leave=async()=>{const name=place||$('#rpg-pick-commune')?.value.trim()||'';dispose();await first?.leave(name);};
    // Au téléphone, la position suffit : c'est l'action principale. À l'ordinateur, elle tombe souvent à côté : la commune d'abord.
    const here=!commune.trim()&&Boolean(globalThis.matchMedia?.('(pointer:coarse)').matches),locateButton=`<button class="button ${here?'primary':'secondary'}" type="button" id="rpg-pick-locate"><svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>Autour de moi</button>`;
    modal(first?'Bienvenue dans Parcelles':'Retrouver mes parcelles PAC',first?'Trouvez l’endroit, puis touchez vos parcelles : elles se colorent.':'Touchez vos parcelles sur la carte : elles se colorent. Rien n’est enregistré avant de valider.',
      `<div class="rpg-pick is-start">
        <form id="rpg-pick-search" class="rpg-pick-search${here?' is-here':''}" novalidate>
          ${here?locateButton:''}
          <label class="rpg-pick-field field-label"><span>${here?'Ou votre commune':'Commune *'}</span><input id="rpg-pick-commune" name="commune" value="${escapeHtml(commune)}" autocomplete="address-level2" placeholder="Ex. : Louhans" maxlength="120"></label>
          <button class="button ${here?'secondary':'primary'}" type="submit">Chercher</button>${here?'':locateButton}
        </form>
        <p id="rpg-pick-status" class="rpg-pick-status" role="status" aria-live="polite"></p>
        <div id="rpg-pick-offline" class="rpg-pick-offline" hidden><p id="rpg-pick-why"></p><div class="rpg-pick-offline-actions"><button class="button secondary" type="button" id="rpg-pick-retry">Réessayer</button><button class="button secondary" type="button" data-rpg-import>Importer un fichier</button>${first?'<button class="button secondary" type="button" data-action="open-demo">Ferme d’exemple</button>':''}</div></div>
        <div class="rpg-pick-bar"><strong id="rpg-pick-count" class="rpg-pick-count">0 parcelle · 0 ha</strong><button class="text-button" type="button" id="rpg-pick-here" title="Charger les parcelles PAC de la zone affichée">Charger ici</button></div>
        <div id="rpg-pick-map" class="rpg-pick-map" role="application" aria-label="Carte des parcelles PAC : touchez une parcelle pour la sélectionner"></div>
        <div class="rpg-pick-legend"><ul id="rpg-pick-crops" class="rpg-pick-crops" aria-label="Cultures choisies"></ul><button class="text-button" type="button" id="rpg-pick-clear" title="Tout désélectionner" hidden>Effacer</button></div>
        <p class="form-note rpg-pick-note">Registre parcellaire graphique <span id="rpg-pick-year">${onboardingRpgYears()[0]}</span> publié par l’IGN, anonyme. Surfaces et cultures indicatives, à vérifier avec votre déclaration.</p>
      </div>`,
      `<button class="button primary rpg-pick-add" id="rpg-pick-add" disabled${first?' hidden':''}>Ajouter ces parcelles</button><button class="text-button rpg-pick-alt" type="button" data-rpg-other>Autre façon</button>${first?'<button class="text-button rpg-pick-alt" type="button" id="onboarding-skip">Plus tard</button>':''}`,
      'large rpg-pick-modal');
    const el=$('#rpg-pick-map');
    for(const button of document.querySelectorAll('[data-rpg-import]'))button.onclick=()=>{leave();closeModal();importFile?.();}; // sans attendre : le sélecteur de fichier veut le geste
    $('[data-rpg-other]').onclick=async()=>{await leave();otherWays?.();};
    if(first)$('#onboarding-skip').onclick=async()=>{await leave();closeModal();};
    $('#rpg-pick-search').onsubmit=event=>{event.preventDefault();searchCommune($('#rpg-pick-commune').value);};
    $('#rpg-pick-locate').onclick=locate;
    $('#rpg-pick-retry').onclick=()=>(again||(()=>searchCommune($('#rpg-pick-commune').value)))();
    $('#rpg-pick-here').onclick=()=>{if(!pickMap)return;const center=pickMap.getCenter();loadAround(center.lat,center.lng);};
    $('#rpg-pick-clear').onclick=()=>{selected.clear();render();updateCount();setStatus('Sélection vidée.','info');};
    $('#rpg-pick-add').onclick=save;
    if(typeof L==='undefined'||!el){setStatus('La carte n’est pas disponible sur cet appareil. Importez plutôt un fichier.','error');return;}
    pickMap=L.map(el,{zoomControl:false,doubleClickZoom:false,attributionControl:true}).setView(DEFAULT_CENTER,6);L.control.zoom({zoomInTitle:'Zoom avant',zoomOutTitle:'Zoom arrière'}).addTo(pickMap);
    const base=baseLayerDefinition('ign-photo');
    L.tileLayer(base.url,{maxNativeZoom:base.maxNativeZoom,maxZoom:base.maxZoom,attribution:base.attribution}).addTo(pickMap);
    setTimeout(()=>pickMap?.invalidateSize(),60);
    updateCount();
    if(offline())showFailure('offline');
    else if(commune.trim())searchCommune(commune);
    else if(!first)setStatus('Saisissez votre commune, ou touchez « Autour de moi ».','info');
  }

  async function save(){
    const button=$('#rpg-pick-add');if(!button||button.disabled)return;
    button.disabled=true;button.textContent='Enregistrement…';
    try{
      await welcome?.leave(place||$('#rpg-pick-commune')?.value.trim()||'');
      const result=await addRpgParcelsBatch(store,[...selected.values()],{year:year||undefined});
      dispose();selected.clear();
      if(!result.created){closeModal();toast('Ces parcelles sont déjà dans votre exploitation.','success');onChanged?.();return;}
      onChanged?.();
      showDone(result);
      toast(`${result.created} parcelle${result.created>1?'s':''} PAC ajoutée${result.created>1?'s':''}.`,'success',{label:'Annuler',run:()=>undo(result.sessionId)});
    }catch(error){
      if(button.isConnected){button.disabled=false;updateCount();}
      setStatus(error.message,'error');toast(error.message,'error');
    }
  }

  async function undo(sessionId){
    if(!sessionId)return;
    try{const {rollbackImportSession}=await import('./import-export.js');await rollbackImportSession(store,sessionId);dispose();closeModal();onChanged?.();toast('Ajout annulé : l’état précédent a été restauré.');}
    catch(error){toast(error.message,'error');}
  }

  function showDone(result){
    // Premier travail dans la foulée : la surface de la ferme est à l'écran, il ne manque qu'un geste pour ouvrir le carnet.
    const first=noteWork&&asksFirstWork(store.state)?firstWorkHTML(store.state):'';
    const summary=farmSummary(store.state.parcelles),farm=store.state.exploitation,unnamed=!farm?.nom||farm.nom==='Mon exploitation';
    modal('Votre exploitation est sur la carte',first?`${farmSummaryLabel(summary)}.`:`${result.created} parcelle${result.created>1?'s':''} ajoutée${result.created>1?'s':''} depuis la carte PAC${result.skipped?` · ${result.skipped} déjà présente${result.skipped>1?'s':''}`:''}.`,
      `<div class="rpg-done">${first?'':`<p class="rpg-done-title">Votre exploitation : <strong>${escapeHtml(farmSummaryLabel(summary))}</strong></p>`}<div id="rpg-done-map" class="rpg-done-map" role="img" aria-label="Aperçu de vos parcelles sur la carte"></div>${first}${unnamed?'<label class="field-label">Nom de l’exploitation (facultatif)<input id="rpg-done-nom" name="nom" maxlength="120" placeholder="Mon exploitation" autocomplete="organization"></label>':''}<p class="form-note">Noms provisoires et cultures déduites du code PAC : ouvrez une fiche pour les corriger.</p></div>`,
      `<button class="button ${first?'secondary':'primary rpg-pick-add'}" id="rpg-done-map-button">Voir sur la carte</button><button class="text-button${first?'':' rpg-pick-alt'}" type="button" id="rpg-done-undo">Annuler cet ajout</button>`,'small rpg-done-modal');
    const nom=$('#rpg-done-nom');
    if(nom){nom.onchange=()=>{if(nom.value.trim())store.setExploitation({nom:nom.value.trim()}).catch(error=>toast(error.message,'error'));};nom.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('#rpg-done-map-button').focus();}};}
    $('#rpg-done-map-button').onclick=()=>{dispose();closeModal();showMap?.();};
    for(const tile of document.querySelectorAll('#modal-root [data-first-work]'))tile.onclick=()=>{dispose();closeModal();noteWork({type:tile.dataset.firstWork,date:tile.dataset.firstWork?'yesterday':'today'});};
    $('#rpg-done-undo').onclick=()=>undo(result.sessionId);
    const el=$('#rpg-done-map');if(!el||typeof L==='undefined')return;
    try{
      doneMap=L.map(el,{zoomControl:false,attributionControl:false,dragging:false,scrollWheelZoom:false,doubleClickZoom:false,boxZoom:false,keyboard:false,touchZoom:false});
      const base=baseLayerDefinition('ign-photo');L.tileLayer(base.url,{maxNativeZoom:base.maxNativeZoom,maxZoom:base.maxZoom}).addTo(doneMap);
      const shapes=L.geoJSON({type:'FeatureCollection',features:store.state.parcelles.filter(p=>!p.deletedAt&&p.geometry).map(p=>({type:'Feature',properties:{culture:p.culture},geometry:p.geometry}))},{style:shape=>selectedStyle(cultureColor(shape.properties.culture))}).addTo(doneMap);
      const bounds=shapes.getBounds();if(bounds.isValid())doneMap.fitBounds(bounds,{padding:[12,12]});else doneMap.setView(DEFAULT_CENTER,6);
      setTimeout(()=>{if(doneMap&&bounds.isValid()){doneMap.invalidateSize();doneMap.fitBounds(bounds,{padding:[12,12]});}},60);
    }catch{}
  }

  return{open,dispose};
}
