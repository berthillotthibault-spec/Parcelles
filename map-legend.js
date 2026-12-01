// Légende interactive de la carte (n° 53) : totaux par catégorie et isolement d'une catégorie.
// Logique pure : aucun accès à Leaflet ni au DOM, aucune écriture.
import {geometryAreaHa} from './utils.js';
import {NDVI_CLASSES,NDVI_NO_DATA,ageDays,ageLabel,ageRange,formatImageDate} from './ndvi-map.js';
import {VIGUEUR_BANDS,SEASON_BOOST,confiance,seasonOf,vigueurBand} from './ndvi-advice.js';

export const DIMMED_OPACITY=.15;

// Regroupe les parcelles par libellé de légende, dans l'ordre d'apparition.
export function legendGroups(parcels,infoFor){
  const groups=new Map();
  for(const parcel of parcels||[]){
    if(!parcel||parcel.deletedAt)continue;
    const info=infoFor(parcel)||{};const label=String(info.label??'');
    if(!groups.has(label))groups.set(label,{label,color:info.color||'#778579',count:0,ha:0,ids:[]});
    const group=groups.get(label);group.count+=1;group.ids.push(parcel.id);
    let surface=Number(parcel.surfaceHa);if(!(surface>0)&&parcel.geometry){try{surface=geometryAreaHa(parcel.geometry);}catch{surface=0;}}
    group.ha+=Number.isFinite(surface)&&surface>0?surface:0;
  }
  return [...groups.values()].map(group=>({...group,ha:Math.round(group.ha*10)/10}));
}

const haText=value=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:value%1?1:0,maximumFractionDigits:1}).format(value);
export function legendLine(group){
  return `${group.label} · ${group.count} parcelle${group.count>1?'s':''} · ${haText(group.ha)} ha`;
}

// Style d'une parcelle quand une catégorie est isolée : les autres passent à 15 % d'opacité.
export function legendStyle(style,{focus=null,label=''}={}){
  if(focus===null||focus===undefined||focus===label)return style;
  return {...style,opacity:(style.opacity??1)*DIMMED_OPACITY,fillOpacity:(style.fillOpacity??.3)*DIMMED_OPACITY};
}

// Emprise [[sud, ouest], [nord, est]] des géométries d'une catégorie, pour cadrer la carte.
export function groupBounds(parcels,ids){
  const keep=new Set(ids||[]);let s=Infinity,w=Infinity,n=-Infinity,e=-Infinity;
  const visit=c=>{if(typeof c?.[0]==='number'){w=Math.min(w,c[0]);e=Math.max(e,c[0]);s=Math.min(s,c[1]);n=Math.max(n,c[1]);}else if(Array.isArray(c))c.forEach(visit);};
  for(const parcel of parcels||[])if(keep.has(parcel.id))visit(parcel.geometry?.coordinates);
  return Number.isFinite(s)?[[s,w],[n,e]]:null;
}

// Ordre des groupes du mode « État » (rep-figma-A §8 et rep-figma-B §5). Libellés = ETAT_PALETTE de map-render.js
// (un test les compare). En A, « À jour » ferme la liste ; en B, « À jour » ouvre la liste et « Au pré » la ferme.
export const ETAT_LEGEND_ORDER={
  terroir:['Travail prévu','À éviter','En retard','Au pré','À jour'],
  champ:['À jour','Travail prévu','À éviter','En retard','Au pré']
};

// Trie les groupes d'état selon le style visuel ; un libellé inconnu part en fin, ordre d'origine conservé (tri stable).
export function sortEtatLegend(groups,style='terroir'){
  const order=ETAT_LEGEND_ORDER[style]??ETAT_LEGEND_ORDER.terroir;
  const rank=label=>{const index=order.indexOf(label);return index<0?order.length:index;};
  return [...(groups||[])].sort((a,b)=>rank(a.label)-rank(b.label));
}

const decimalText=value=>Number(value).toFixed(2).replace('.',',');
export const NOT_LOADED_LABEL='Pas encore chargée';
export const TOO_OLD_LABEL='Image trop ancienne';
export const TOO_CLOUDY_LABEL='Image trop nuageuse';
const MISSING=[TOO_OLD_LABEL,TOO_CLOUDY_LABEL,NOT_LOADED_LABEL];
export const isVigueurMissing=label=>MISSING.includes(label);
export const VIGUEUR_LEGEND=VIGUEUR_BANDS.map((band,i)=>({label:NDVI_CLASSES[i].label,color:NDVI_CLASSES[i].color,word:band.label,id:band.id}));
const SEASON_TEXT={hiver:'En hiver',automne:'En automne'};
export function vigueurWord(label){const row=VIGUEUR_LEGEND.find(r=>r.label===label);return row?row.word:null;}
export function vigueurRank(label){const index=VIGUEUR_LEGEND.findIndex(row=>row.label===label);return index>=0?index:VIGUEUR_LEGEND.length+Math.max(0,MISSING.indexOf(label));}
export function vigueurColorInfo(summary,{culture='',now=Date.now()}={}){
  const missing=(label,detail,short)=>({label,color:NDVI_NO_DATA.color,hatch:true,detail,short,alert:false,word:label});
  if(!summary)return missing(NOT_LOADED_LABEL,'Pas de donnée satellite en cache : chargez les images.','Pas chargée');
  const last=summary.last;
  if(!last)return missing(TOO_CLOUDY_LABEL,'Aucune image exploitable en cache (nuages ou qualité insuffisante).','Image trop nuageuse');
  if(!confiance(last,{now}).conclusion){const age=ageDays(last.date,now);return age===null||age>21?missing(TOO_OLD_LABEL,`Dernière image valide du ${formatImageDate(last.date)} : plus de 21 jours.`,'Image trop ancienne'):missing(TOO_CLOUDY_LABEL,`Image du ${formatImageDate(last.date)} trop nuageuse.`,'Image trop nuageuse');}
  const band=vigueurBand(last.ndvi,{culture,date:last.date}),row=VIGUEUR_LEGEND[VIGUEUR_BANDS.findIndex(b=>b.id===band.id)];
  const age=summary.ageLabel||ageLabel(last.date,now),value=decimalText(last.ndvi);
  return{label:row.label,color:row.color,word:row.word,short:`NDVI ${value} · ${age}`,detail:`${row.word} · NDVI ${value} · image du ${formatImageDate(last.date)} · ${age}`,alert:Boolean(summary.signals?.length)};
}
export function vigueurFarmSeason(summaries,{now=Date.now()}={}){
  const seasons=new Set();
  for(const summary of summaries||[]){const last=summary?.last;if(last&&confiance(last,{now}).conclusion)seasons.add(seasonOf(last.date));}
  return seasons.size===1?[...seasons][0]:null;
}
export function vigueurLegendLine(group){return `${vigueurWord(group.label)??group.label} · ${group.count} · ${haText(group.ha)} ha`;}
export function vigueurLegendNoteHtml({summaries=[],alerts=0,offline=false,now=Date.now(),open=false}={}){
  const list=(summaries||[]).filter(Boolean),withImage=list.filter(s=>s.last),lines=['Chiffres : parcelles · hectares.'];
  if(!list.length)lines.push('Aucune valeur en cache : chargez les images.');
  else{
    const newest=withImage.map(s=>s.last.date).sort().at(-1);
    lines.push(newest?`Image la plus récente : ${formatImageDate(newest)} · ${ageRange(list)}`:'Aucune image exploitable en cache.');
    const season=vigueurFarmSeason(list,{now}),boost=season?SEASON_BOOST[season]:0;
    if(season&&boost>0)lines.push(`${SEASON_TEXT[season]||'Cette saison'} : un couvert un peu plus clair est normal, les niveaux sont relevés de ${decimalText(boost)}.`);
    else if(!season&&withImage.some(s=>SEASON_BOOST[seasonOf(s.last.date)]>0))lines.push('Les niveaux tiennent compte de la saison de chaque image.');
    if(alerts)lines.push(`<span class="ndvi-alert is-inline" aria-hidden="true">!</span> ${alerts} à vérifier`);
  }
  lines.push('Le NDVI mesure la vigueur du vert, pas le rendement.');
  if(offline)lines.push('hors connexion');
  return `<div class="ndvi-legend-note-block" id="ndvi-legend-note"${open?'':' hidden'}>${lines.map(line=>`<p class="ndvi-legend-note">${line}</p>`).join('')}</div>`;
}
// Note repliable : « Détails ».
export const vigueurDetailsHtml=({open=false}={})=>`<button type="button" class="ndvi-legend-more" data-legend-more aria-expanded="${open}" aria-controls="ndvi-legend-note">Détails</button>`;
export const vigueurFooterHtml=({notLoaded=0,blocker=''}={})=>{
  const load=notLoaded>0?`<button type="button" class="ndvi-legend-load" data-sat="ndvi-refresh"${blocker?' disabled':''}>Charger les images</button>`:'';
  return `<div class="ndvi-legend-foot${load?'':' ndvi-legend-foot-empty'}">${load}<p class="ndvi-legend-why" id="ndvi-legend-status" role="status" aria-live="polite">${notLoaded>0?blocker:''}</p></div>`;
};
