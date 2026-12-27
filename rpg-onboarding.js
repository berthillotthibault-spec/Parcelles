// Premier lancement « carte d’abord » : logique pure (testable sous Node) et écriture
// groupée des parcelles choisies sur la couche PAC/RPG. Aucune donnée nominative :
// le RPG publié par l’IGN est anonyme, c’est l’utilisateur qui désigne ses îlots.
import {clone,formatNumber,normalize,uid,validateParcel} from './utils.js';
import {CROP_COLORS,cultureColor} from './crop-colors.js';
import {normalizeEntity} from './state.js';
import {rpgFeatureId,rpgFeatureToParcel,rpgCultureLabel,isRpgYearUnavailable,getRpgLatestYear,RPG_OLDEST_YEAR} from './rpg.js';

export const GEOCODE_URL='https://data.geopf.fr/geocodage/search';
export const RPG_FALLBACK_YEAR=2024;
export const ONBOARDING_RPG_RADIUS_KM=2.5;
export const BATCH_LIMIT=300;

// Nomenclature des cultures PAC déplacée dans rpg.js (réexportée ici pour telepac.js et les tests).
export {RPG_CULTURE_LABELS,rpgCultureLabel} from './rpg.js';

export const ONBOARDING_RPG_MAX_YEARS=3;
export function onboardingRpgYears(now=new Date(),latest=getRpgLatestYear(),{limit=ONBOARDING_RPG_MAX_YEARS}={}){
  // Mise à jour automatique : le dernier millésime publié (RPG.LATEST, vérifié chaque semaine) s’il est
  // connu, sinon l’année en cours, puis les précédentes jusqu’à 2015. Un millésime pas encore publié
  // (réponse « inconnu » du WFS, gardée 30 jours) est écarté ; le dernier connu reste servi par RPG.LATEST.
  // Au plus `limit` millésimes : la carte et l’accueil essaient chaque année de la liste quand une zone est
  // vide ou que le service échoue ; sans plafond, une panne coûterait jusqu’à 11 essais de 30 s.
  const top=Number.isSafeInteger(latest)&&latest>=RPG_OLDEST_YEAR?latest:now.getFullYear();
  const max=Number.isSafeInteger(limit)&&limit>0?limit:Infinity;
  const out=[];for(let year=top;year>=RPG_OLDEST_YEAR&&out.length<max;year--)if(year===latest||!isRpgYearUnavailable(year))out.push(year);
  return out.length?out:[RPG_FALLBACK_YEAR];
}

export function geocodeUrl(commune){
  const query=String(commune??'').replace(/\s+/g,' ').trim();
  if(query.length<2)return null;
  const url=new URL(GEOCODE_URL);
  url.search=new URLSearchParams({q:query.slice(0,120),index:'address',type:'municipality',limit:'5'}).toString();
  return url.href;
}

// Réponse GeoJSON de la Géoplateforme → premières communes exploitables.
export function parseGeocode(data){
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))return[];
  return data.features.map(feature=>{
    const [longitude,latitude]=Array.isArray(feature?.geometry?.coordinates)?feature.geometry.coordinates:[];
    const p=feature?.properties||{};
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
    const name=String(p.city||p.name||p.label||'').trim();
    return name?{name,postcode:String(p.postcode||'').trim(),latitude,longitude}:null;
  }).filter(Boolean);
}

/** Ce que la carte montre d’une parcelle PAC touchée : sa culture, la couleur de celle-ci et sa surface. */
export function featureCrop(feature,year=RPG_FALLBACK_YEAR){
  try{
    const {surfaceHa,rpgCodeCulture,culture:source}=rpgFeatureToParcel(feature,{year}),culture=rpgCultureLabel(rpgCodeCulture,source);
    return{culture,color:cultureColor(culture),surfaceHa:surfaceHa||0};
  }catch{return{culture:'',color:cultureColor(),surfaceHa:0};}
}
export const featureSurfaceHa=(feature,year=RPG_FALLBACK_YEAR)=>featureCrop(feature,year).surfaceHa;

// Légende de la sélection : une entrée par couleur, la plus grande surface d’abord. Au-delà de quatre, trois et « Autres ».
export function cropLegend(features,year=RPG_FALLBACK_YEAR){
  const byColor=new Map();
  for(const feature of features||[]){
    const {culture,color,surfaceHa}=featureCrop(feature,year),key=normalize(culture);
    const row=byColor.get(color)||{label:CROP_COLORS.find(([,rule])=>rule.test(key))?.[0]||culture||'Culture inconnue',color,surfaceHa:0};
    row.surfaceHa+=surfaceHa;byColor.set(color,row);
  }
  const rows=[...byColor.values()].sort((a,b)=>b.surfaceHa-a.surfaceHa),rest=rows.length>4?rows.splice(3):[];
  if(rest.length)rows.push({label:'Autres',color:'',surfaceHa:rest.reduce((sum,row)=>sum+row.surfaceHa,0)});
  return rows.map(row=>({...row,surfaceHa:Math.round(row.surfaceHa*100)/100}));
}

export function selectionSummary(features,year=RPG_FALLBACK_YEAR){
  const list=Array.isArray(features)?features:[];
  const surfaceHa=list.reduce((sum,feature)=>sum+featureSurfaceHa(feature,year),0);
  return{count:list.length,surfaceHa:Math.round(surfaceHa*100)/100};
}

// « 0 parcelle · 0 ha », « 1 parcelle · 4,2 ha », « 12 parcelles · 84,3 ha ».
export function countLabel(count,surfaceHa){
  const n=Number(count)||0;
  return `${formatNumber(n)} parcelle${n>1?'s':''} · ${formatNumber(Math.round((Number(surfaceHa)||0)*10)/10)} ha`;
}

// Noms provisoires : « Îlot 3 - P2 » quand le RPG fournit l’îlot, sinon « Parcelle PAC 4 ».
// La numérotation reprend après les noms déjà présents pour ne jamais créer d’homonyme.
function provisionalNamer(parcels){
  const used=new Map();let generic=0;
  for(const parcel of parcels||[]){
    const name=String(parcel?.nom||'');
    const pac=/^Parcelle PAC (\d+)$/.exec(name);if(pac){generic=Math.max(generic,Number(pac[1]));continue;}
    const ilot=/^Îlot (.+) - P(\d+)$/.exec(name);if(ilot)used.set(ilot[1],Math.max(used.get(ilot[1])||0,Number(ilot[2])));
  }
  return ilot=>{
    const key=String(ilot||'').trim();
    if(!key){generic+=1;return `Parcelle PAC ${generic}`;}
    const next=(used.get(key)||0)+1;used.set(key,next);return `Îlot ${key} - P${next}`;
  };
}

/** Conversion pure d’un lot : noms provisoires, culture lisible, doublons écartés. */
export function rpgBatchParcels(features,{year=RPG_FALLBACK_YEAR,existing=[]}={}){
  const known=new Set((existing||[]).map(parcel=>parcel?.sourceId).filter(Boolean));
  const parcels=[],skipped=[],nameFor=provisionalNamer(existing);
  for(const feature of features||[]){
    let base,sourceId;
    try{base=rpgFeatureToParcel(feature,{year});sourceId=rpgFeatureId(feature,{year});}
    catch{skipped.push({reason:'invalid'});continue;}
    if(known.has(sourceId)){skipped.push({reason:'duplicate',sourceId});continue;}
    known.add(sourceId);
    parcels.push({...base,sourceId,nom:nameFor(base.ilot),culture:rpgCultureLabel(base.rpgCodeCulture,base.culture),ownershipType:'own',clientId:null,status:'À jour'});
  }
  return{parcels,skipped};
}

export function farmSummary(parcels){
  const list=(parcels||[]).filter(parcel=>parcel&&!parcel.deletedAt);
  const surfaceHa=list.reduce((sum,parcel)=>sum+(Number(parcel.surfaceHa)||0),0);
  return{count:list.length,surfaceHa:Math.round(surfaceHa*10)/10};
}

export function farmSummaryLabel({count,surfaceHa}){
  return `${formatNumber(count)} parcelle${count>1?'s':''}, ${formatNumber(surfaceHa)} ha`;
}

/**
 * Écrit le lot en une seule mutation, après un point de restauration local :
 * l’import apparaît dans l’historique et s’annule via rollbackImportSession.
 */
export function addRpgParcelsBatch(store,features,{year=RPG_FALLBACK_YEAR}={}){
  const input=clone(features||[]);
  if(!input.length)return Promise.reject(new Error('Touchez au moins une parcelle sur la carte.'));
  if(input.length>BATCH_LIMIT)return Promise.reject(new Error(`Sélectionnez au plus ${BATCH_LIMIT} parcelles à la fois.`));
  return store.enqueueWrite(async()=>{
    if(store.writeGuard&&!store.writeGuard({entity:'parcelles',action:'create'}))throw new Error('Votre rôle ne permet pas cette modification.');
    const {parcels:rows,skipped}=rpgBatchParcels(input,{year,existing:store.state.parcelles});
    if(!rows.length)return{created:0,skipped:skipped.length,surfaceHa:0,sessionId:null,parcels:[]};
    const parcels=rows.map(row=>normalizeEntity('parcelles',row));
    for(const parcel of parcels){const errors=validateParcel(parcel);if(errors.length)throw new Error(`${parcel.nom} : ${errors.join(' — ')}`);}
    const timestamp=Date.now(),sessionId=uid('import_session'),rollbackBackupId=`preimport_${sessionId}`;
    await store.storage.backupPut({id:rollbackBackupId,workspaceId:store.workspaceId||'local',period:'preimport',createdAt:timestamp,state:store.snapshot()});
    const surfaceHa=Math.round(parcels.reduce((sum,parcel)=>sum+(Number(parcel.surfaceHa)||0),0)*100)/100;
    const session=normalizeEntity('importSessions',{id:sessionId,fileNames:[`Carte PAC (RPG ${year})`],created:parcels.length,updated:0,skipped:skipped.length,interventions:0,surface:surfaceHa,strategy:'rpg-onboarding',rollbackBackupId,source:'local'});
    await store._mutate(`Parcelles PAC ajoutées : ${parcels.length}`,state=>{
      for(const parcel of parcels){state.parcelles.push(parcel);store.queue({entity:'parcelles',entityId:parcel.id,action:'create',payload:clone(parcel)});}
      state.importSessions.push(session);state.metadata.lastImportAt=timestamp;
    },{entity:'parcelles',action:'create',kind:'import',queue:false});
    return{created:parcels.length,skipped:skipped.length,surfaceHa,sessionId,parcels:clone(parcels)};
  });
}
