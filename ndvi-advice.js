// NDVI en langage d'éleveur : lecture d'une valeur, sens, tendance, confiance et liste
// « À regarder cette semaine ». Logique pure : pas de DOM, pas de réseau, pas d'écriture.
// Le NDVI mesure la vigueur verte du couvert, pas directement le rendement ni la quantité
// d'herbe : aucune biomasse n'est estimée ici.
import {ageDays, formatImageDate} from './ndvi-map.js';

const norm=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const decimal=value=>value.toFixed(2).replace('.',',');
const signed=value=>(value>=0?'+':'−')+decimal(Math.abs(value));

// Familles de cultures reconnues ; le reste est « autre » (règles génériques).
export function cultureFamily(culture){
  const k=norm(culture);
  if(/prairie|pature|herbe|luzerne|trefle|ray.?grass|dactyle|fetuque|sainfoin|rgh|rgi/.test(k))return'prairie';
  if(/\bble\b|orge|avoine|triticale|seigle|cereale/.test(k))return'cereale';
  if(/mais/.test(k))return'mais';
  if(/colza/.test(k))return'colza';
  return'autre';
}

// Saison de l'image (mois civil). Hiver et automne : un couvert plus clair est normal.
export function seasonOf(iso){
  const m=Number(String(iso||'').slice(5,7));
  if(m>=3&&m<=5)return'printemps';if(m>=6&&m<=8)return'ete';if(m>=9&&m<=11)return'automne';return'hiver';
}
export const SEASON_BOOST={hiver:.1,printemps:0,ete:0,automne:.05};

// Cinq niveaux de vigueur. La valeur est relevée de SEASON_BOOST avant classement.
export const VIGUEUR_BANDS=[
  {id:'sol',label:'Sol nu ou très faible',min:-Infinity,color:'#9c6b3e'},
  {id:'faible',label:'Faible',min:.2,color:'#c9a248'},
  {id:'moyenne',label:'Moyenne',min:.4,color:'#a9bd4f'},
  {id:'bonne',label:'Bonne',min:.6,color:'#5c9f45'},
  {id:'forte',label:'Très forte',min:.8,color:'#22703a'}
];
const SENS={
  sol:'Très peu de vert : sol nu, culture pas encore levée ou déjà récoltée.',
  faible:'Couvert clairsemé : pousse lente ou début de cycle.',
  moyenne:'Pousse correcte, sans être au maximum.',
  bonne:'Bonne vigueur : le couvert est bien installé.',
  forte:'Couvert très dense et vert : la végétation est au maximum.'
};

// Classe une valeur NDVI (null si absente). Tient compte de la culture et de la saison.
export function vigueurBand(ndvi,{culture='',date=null}={}){
  if(!Number.isFinite(ndvi))return null;
  const season=seasonOf(date),adjusted=ndvi+SEASON_BOOST[season];
  let band=VIGUEUR_BANDS[0];for(const b of VIGUEUR_BANDS)if(adjusted>=b.min)band=b;
  return{...band,value:ndvi,season,family:cultureFamily(culture)};
}

// Phrase de sens pour l'éleveur, adaptée à la famille de culture et à la saison.
export function vigueurSens(band){
  if(!band)return'';
  let text=SENS[band.id];
  if(band.family==='prairie'){
    if(band.id==='sol'||band.id==='faible')text+=' Peu d’herbe disponible : laisser repousser avant de faire pâturer.';
    else if(band.id==='bonne'||band.id==='forte')text+=' Herbe disponible : pâturage ou fauche possibles selon le stade.';
  }
  if(band.family==='mais'&&band.season==='printemps'&&band.id==='sol')text+=' Normal avant la levée du maïs.';
  if(band.family==='colza'&&band.season==='automne'&&band.id==='faible')text+=' Normal : le colza s’installe avant l’hiver.';
  return text;
}

// Confiance : une image nuageuse ou ancienne ne sert pas à conclure.
export function confiance(last,{now=Date.now()}={}){
  if(!last||!Number.isFinite(last.ndvi))return{niveau:'aucune',conclusion:false,texte:'Pas d’image exploitable.'};
  const age=ageDays(last.date,now),cloud=Number.isFinite(last.cloudCoverage)?last.cloudCoverage:100,valid=Number.isFinite(last.validFraction)?last.validFraction:0;
  const info=`image du ${formatImageDate(last.date)}, nuages ${Math.round(cloud)} %`;
  if(age===null||age>21||cloud>30)return{niveau:'faible',conclusion:false,texte:`Confiance faible : ${info}. Attendez une image plus récente avant de décider.`};
  if(age<=10&&cloud<=10&&valid>=.9)return{niveau:'bonne',conclusion:true,texte:`Confiance bonne : ${info}.`};
  return{niveau:'moyenne',conclusion:true,texte:`Confiance moyenne : ${info}.`};
}

export function tendanceTexte(trend){
  const t=trend||{kind:'unknown'};
  if(t.kind==='unknown')return{kind:'unknown',texte:'Pas assez d’images pour dire si ça monte ou baisse.'};
  const word=t.kind==='up'?'en hausse':t.kind==='down'?'en baisse':'stable';
  const delta=Number.isFinite(t.delta)&&t.reference?` (${signed(t.delta)} depuis le ${formatImageDate(t.reference.date).slice(0,5)})`:'';
  return{kind:t.kind,texte:`${word} sur 15 jours${delta}.`};
}

// Écart à la médiane des parcelles comparables (même famille de culture) de la ferme.
export function medianOf(values){
  const v=values.filter(Number.isFinite).sort((a,b)=>a-b);if(!v.length)return null;
  const m=Math.floor(v.length/2);return v.length%2?v[m]:(v[m-1]+v[m])/2;
}

// Analyse complète d'une parcelle. `summary` vient de ndviSummary(), `peerMedian` de la ferme.
export function analyseParcelle({parcel,summary,peerMedian=null,now=Date.now()}={}){
  const last=summary?.last||null,culture=parcel?.culture||'',conf=confiance(last,{now});
  if(!last)return{ok:false,confiance:conf,conseils:['Aucune donnée satellite en cache : ouvrez la parcelle et chargez-la.'],score:0,action:{type:'ouvrir',label:'Ouvrir la parcelle'}};
  const band=vigueurBand(last.ndvi,{culture,date:last.date}),trend=tendanceTexte(summary.trend),family=band.family;
  const signals=summary.signals||[],drop=signals.some(s=>/drop$/.test(s.id)),spread=signals.some(s=>/spread$/.test(s.id));
  const peerDelta=Number.isFinite(peerMedian)?Math.round((last.ndvi-peerMedian)*100)/100:null;
  const low=band.id==='sol'||band.id==='faible';
  const conseils=[];
  if(!conf.conclusion)return{ok:true,band,sens:vigueurSens(band),date:last.date,trend,peerDelta,confiance:conf,conseils:['Image trop ancienne ou trop nuageuse : pas de conclusion pour l’instant.'],score:0,action:{type:'attendre',label:'Attendre une image plus claire'}};
  if(drop)conseils.push('Forte baisse par rapport aux images précédentes : vérifiez une récolte, une fauche, un pâturage ou la sécheresse.');
  if(spread)conseils.push('Parcelle hétérogène : allez voir les zones claires à pied.');
  if(summary.trend?.kind==='down'&&!drop)conseils.push(family==='prairie'?'Herbe en baisse : vérifiez la sécheresse ou un pâturage trop fort.':'Valeur en baisse : vérifiez l’état de la culture sur le terrain.');
  if(peerDelta!==null&&peerDelta<=-.1)conseils.push(`Nettement sous les parcelles comparables de la ferme (${signed(peerDelta)}) : regardez le sol, l’eau et les dernières interventions.`);
  if(family==='prairie'&&low)conseils.push('Pas prête à pâturer : laissez repousser, ou déplacez le lot vers une autre parcelle.');
  if(family==='prairie'&&(band.id==='bonne'||band.id==='forte')&&summary.trend?.kind!=='down')conseils.push('Prête à pâturer ou à faucher selon les besoins du troupeau.');
  if(!conseils.length)conseils.push('Rien d’urgent à signaler.');
  const score=(signals.length?3:0)+(summary.trend?.kind==='down'?2:0)+(peerDelta!==null&&peerDelta<=-.1?2:0)+(family==='prairie'&&low?2:0)+(spread?1:0);
  let action={type:'ouvrir',label:'Ouvrir la parcelle'};
  if(family==='prairie'&&low)action={type:'deplacer-lot',label:'Déplacer le lot ou laisser repousser'};
  else if(drop||spread)action={type:'visiter',label:'Planifier une visite'};
  return{ok:true,band,sens:vigueurSens(band),date:last.date,trend,peerDelta,confiance:conf,conseils,score,action};
}

// Médiane du NDVI par famille de culture, sur les parcelles dont la valeur est fiable.
export function peerMedians(rows){
  const groups=new Map();
  for(const {parcel,summary} of rows||[]){
    const last=summary?.last;if(!last||!confiance(last).conclusion)continue;
    const key=cultureFamily(parcel?.culture)+'|'+norm(parcel?.culture);
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(last.ndvi);
  }
  return new Map([...groups].map(([k,v])=>[k,medianOf(v)]));
}
export function peerKey(parcel){return cultureFamily(parcel?.culture)+'|'+norm(parcel?.culture);}

// « À regarder cette semaine » : 5 parcelles au plus, classées par score, avec une raison.
export function watchList(rows,{max=5,now=Date.now()}={}){
  const medians=peerMedians(rows);
  return (rows||[]).map(({parcel,summary})=>({parcel,analysis:analyseParcelle({parcel,summary,peerMedian:medians.get(peerKey(parcel))??null,now})}))
    .filter(r=>r.analysis.ok&&r.analysis.score>0)
    .sort((a,b)=>b.analysis.score-a.analysis.score||String(a.parcel?.nom||'').localeCompare(String(b.parcel?.nom||''),'fr'))
    .slice(0,Math.min(5,max))
    .map(r=>({parcelId:r.parcel?.id,nom:r.parcel?.nom||'',raison:r.analysis.conseils[0],action:r.analysis.action}));
}

// Synthèse de la ferme : une phrase en français simple et des compteurs.
export function farmSynthese(rows,{now=Date.now()}={}){
  const list=(rows||[]).filter(Boolean),analyses=list.map(({parcel,summary})=>analyseParcelle({parcel,summary,peerMedian:null,now}));
  const fiables=analyses.filter(a=>a.ok&&a.confiance?.conclusion),bandes={sol:0,faible:0,moyenne:0,bonne:0,forte:0},confiances={bonne:0,moyenne:0,faible:0,aucune:0};
  let hausse=0,stable=0,baisse=0;
  for(const a of analyses){const niveau=a.confiance?.niveau||'aucune';confiances[niveau]=(confiances[niveau]||0)+1;}
  for(const a of fiables){bandes[a.band.id]++;if(a.trend.kind==='up')hausse++;else if(a.trend.kind==='down')baisse++;else if(a.trend.kind==='flat')stable++;}
  const sansImage=list.length-fiables.length,median=medianOf(fiables.map(a=>a.band.value));
  // Dates des images utilisées (la plus ancienne et la plus récente), pour la ligne « Images du … au … ».
  const days=fiables.map(a=>a.date).filter(Boolean).sort(),dates=days.length?{du:days[0],au:days.at(-1)}:null;
  const texte=list.length?`${fiables.length} parcelle${fiables.length>1?'s':''} sur ${list.length} avec une image fiable`+(median!==null?`, vigueur médiane ${decimal(median)}`:'')+(baisse?` · ${baisse} en baisse`:'')+(sansImage?` · ${sansImage} à actualiser`:'')+'.':'Aucune parcelle encore analysée.';
  return{total:list.length,fiables:fiables.length,sansImage,bandes,confiances,dates,hausse,stable,baisse,median,texte,watch:watchList(list,{now})};
}

// Écart à la médiane de la ferme, en phrase courte.
export function ecartTexte(delta){
  if(!Number.isFinite(delta))return'';
  return `Par rapport aux parcelles comparables de la ferme : ${delta>=0?'+':'−'}${decimal(Math.abs(delta))}.`;
}
