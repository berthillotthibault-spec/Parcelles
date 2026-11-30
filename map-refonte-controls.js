// Refonte carte (unité « carte ») : emplacement de « Ma position » et pastille « animaux au pré ».
// Partie pure (sans DOM) testée par test-map-refonte-controls.mjs ; les fonctions *Dom reçoivent le document en argument.
import {filterGrazingSessions, grazingTotal} from './grazing.js';

// Style B « Plein champ » : « Ma position » rejoint la barre flottante (recherche, couches). Style A : colonne de droite.
export function locateSlot(style){
  return style==='champ'?'topbar':'controls';
}

// Nombre d'animaux présents au pré à la date donnée (sessions en cours, parcelles supprimées exclues).
export function grazingPillCount(sessions,date=new Date()){
  let total=0;
  for(const session of filterGrazingSessions(Array.isArray(sessions)?sessions:[],{date})){
    const value=Number(grazingTotal(session));
    if(Number.isFinite(value)&&value>0)total+=value;
  }
  return total;
}

export function currentStyle(doc=globalThis.document){
  return doc?.documentElement?.dataset?.style==='champ'?'champ':'terroir';
}

// Déplace le bouton « locate » dans la barre ou la colonne selon le style. Sans effet si un élément manque.
export function syncLocateSlot(doc=globalThis.document,style=currentStyle(doc)){
  const button=doc?.querySelector?.('[data-action="locate"]');
  const bar=doc?.querySelector?.('.map-topbar');
  const controls=doc?.querySelector?.('.map-controls');
  if(!button||!bar||!controls)return null;
  const slot=locateSlot(style);
  if(slot==='topbar'){
    if(button.parentElement!==bar)bar.append(button);
  }else if(button.parentElement!==controls){
    controls.insertBefore(button,controls.querySelector('.map-tools-launcher'));
  }
  return slot;
}

// Crée (une seule fois) la pastille « animaux au pré » dans la scène de la carte.
export function ensureGrazingPill(doc=globalThis.document){
  const existing=doc?.getElementById?.('map-grazing-pill');
  if(existing)return existing;
  const stage=doc?.querySelector?.('.map-stage');
  if(!stage)return null;
  const pill=doc.createElement('div');
  pill.id='map-grazing-pill';
  pill.className='map-grazing-pill';
  pill.title='Animaux au pré';
  pill.hidden=true;
  pill.innerHTML='<svg class="ui-icon" width="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="9" r="2"/><circle cx="10" cy="5.5" r="2"/><circle cx="14" cy="5.5" r="2"/><circle cx="18" cy="9" r="2"/><path d="M7.5 19c0-3.2 2-5.5 4.5-5.5s4.5 2.3 4.5 5.5c0 1-.8 1.5-1.8 1.5h-5.4c-1 0-1.8-.5-1.8-1.5z"/></svg><span class="map-grazing-pill-count">0</span><span class="sr-only"> animaux au pré</span>';
  stage.append(pill);
  return pill;
}

// Affiche la pastille seulement en style B et quand au moins un animal est au pré.
export function renderGrazingPill(doc=globalThis.document,{count=0,style=currentStyle(doc)}={}){
  const pill=ensureGrazingPill(doc);
  if(!pill)return false;
  const shown=style==='champ'&&count>0;
  pill.querySelector('.map-grazing-pill-count').textContent=String(count);
  pill.hidden=!shown;
  return shown;
}
