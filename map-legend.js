// Légende interactive de la carte (n° 53) : totaux par catégorie et isolement d'une catégorie.
// Logique pure : aucun accès à Leaflet ni au DOM, aucune écriture.
import {geometryAreaHa} from './utils.js';
import {NDVI_CLASSES,NDVI_NO_DATA,ageLabel,ageRange,formatImageDate} from './ndvi-map.js';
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

// Vigueur (NDVI) en mots : légende et valeur de la fiche. Logique pure (chantier NDVI).
// Mêmes seuils que ndvi-advice.js (VIGUEUR_BANDS) ; la nuance de saison s'applique par image.
const decimalText=value=>Number(value).toFixed(2).replace('.',',');
export const PAS_IMAGE_LABEL='Pas d’image récente';
export const PAS_IMAGE={label:PAS_IMAGE_LABEL,color:NDVI_NO_DATA.color,hatch:true};
// Un niveau par ligne, du plus faible au plus fort (même ordre que VIGUEUR_BANDS et NDVI_CLASSES).
export const VIGUEUR_LEGEND=VIGUEUR_BANDS.map((band,i)=>({label:NDVI_CLASSES[i].label,color:NDVI_CLASSES[i].color,word:band.label,id:band.id}));
const WORD_BY_LABEL=new Map([...VIGUEUR_LEGEND.map(row=>[row.label,row.word]),[PAS_IMAGE_LABEL,PAS_IMAGE_LABEL],[NDVI_NO_DATA.label,PAS_IMAGE_LABEL]]);
const SEASON_TEXT={hiver:'En hiver',automne:'En automne'};

// Mot de niveau pour une clé de légende (null si la clé ne relève pas de la vigueur).
export function vigueurWord(label){return WORD_BY_LABEL.get(label)??null;}

// Ordre de légende : du sol nu à très forte, puis « pas d’image récente ».
export function vigueurRank(label){
  const index=VIGUEUR_LEGEND.findIndex(row=>row.label===label);
  if(index>=0)return index;
  return label===PAS_IMAGE_LABEL||label===NDVI_NO_DATA.label?VIGUEUR_LEGEND.length:VIGUEUR_LEGEND.length+1;
}

// Couleur, clé, mot et détail d'une parcelle en mode Vigueur. Une image trop ancienne ou trop
// nuageuse ne classe pas la parcelle : elle part en « Pas d’image récente » (hachurée).
export function vigueurColorInfo(summary,{culture='',now=Date.now()}={}){
  const last=summary?.last;
  if(!last)return{...PAS_IMAGE,detail:summary?'Aucune image exploitable en cache (nuages ou qualité insuffisante).':'Aucune donnée satellite en cache pour cette parcelle.',short:'Pas d’image',alert:false,word:PAS_IMAGE_LABEL};
  if(!confiance(last,{now}).conclusion)return{...PAS_IMAGE,detail:`Image du ${formatImageDate(last.date)} trop ancienne ou trop nuageuse : pas de niveau pour l’instant.`,short:'Pas d’image récente',alert:false,word:PAS_IMAGE_LABEL};
  const band=vigueurBand(last.ndvi,{culture,date:last.date}),row=VIGUEUR_LEGEND[VIGUEUR_BANDS.findIndex(b=>b.id===band.id)];
  const age=summary.ageLabel||ageLabel(last.date,now),value=decimalText(last.ndvi);
  return{label:row.label,color:row.color,word:row.word,short:`NDVI ${value} · ${age}`,detail:`${row.word} · NDVI ${value} · image du ${formatImageDate(last.date)} · ${age}`,alert:Boolean(summary.signals?.length)};
}

// Saison commune à toutes les images exploitables de la ferme, ou null si elles diffèrent.
export function vigueurFarmSeason(summaries,{now=Date.now()}={}){
  const seasons=new Set();
  for(const summary of summaries||[]){const last=summary?.last;if(last&&confiance(last,{now}).conclusion)seasons.add(seasonOf(last.date));}
  return seasons.size===1?[...seasons][0]:null;
}

// Ligne de légende : mot de niveau, nombre de parcelles, surface (sans plage NDVI, qui dépend de la saison).
export function vigueurLegendLine(group){
  return legendLine({...group,label:vigueurWord(group.label)??group.label});
}

// Note sous la légende : image la plus récente, nuance de saison, alertes, et ce que mesure le NDVI.
export function vigueurLegendNoteHtml({summaries=[],alerts=0,offline=false,now=Date.now()}={}){
  const list=(summaries||[]).filter(Boolean),withImage=list.filter(s=>s.last);
  const lines=[];
  if(!list.length)lines.push('Aucune valeur en cache : Couches › Mettre à jour toutes les parcelles.');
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
  // Un seul bloc : dans la légende en ligne (style A), chaque <p> deviendrait une colonne.
  return `<div class="ndvi-legend-note-block">${lines.map(line=>`<p class="ndvi-legend-note">${line}</p>`).join('')}</div>`;
}
