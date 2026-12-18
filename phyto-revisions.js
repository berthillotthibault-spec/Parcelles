// Registre phytosanitaire 2027 : trace des corrections d'un traitement déjà enregistré.
// Module pur, importé statiquement par state.js : il n'importe ni phyto.js ni rien de lourd (pas de cycle).
// Le registre doit rester lisible et intègre (arrêté du 24 décembre 2025, art. 3) : chaque correction garde
// l'état d'avant, la date, l'auteur et le motif. Ce n'est pas une preuve inviolable : une écriture directe
// de l'API pourrait l'effacer ; la trace est déclarative.
import {normalize,uid} from './utils.js';

/** Champs qui composent le registre : leur changement sur un traitement enregistré crée une révision. */
export const REVISION_FIELDS=Object.freeze([
  'date','startTime','endTime','parcelId','culture','product','amm','dose','doseUnit','surfaceWorked','target',
  'stage','bbch','operator','equipmentId','applicationMode','sprayVolume','sprayVolumeUnit','earlyReentry',
  'mixId','status','phytoOverride','isPhytosanitary','kind'
]);
export const REVISION_LABELS=Object.freeze({
  date:'date',startTime:'heure de début',endTime:'heure de fin',parcelId:'parcelle',culture:'culture',product:'produit',
  amm:'n° AMM',dose:'dose',doseUnit:'unité de dose',surfaceWorked:'surface traitée',target:'cible',stage:'stade',bbch:'stade BBCH',
  operator:'opérateur',equipmentId:'matériel',applicationMode:'mode d’application',sprayVolume:'volume de bouillie',
  sprayVolumeUnit:'unité de bouillie',earlyReentry:'rentrée anticipée',mixId:'mélange',status:'statut',phytoOverride:'dérogation',
  isPhytosanitary:'nature',kind:'genre'
});
/** Années pendant lesquelles un traitement enregistré ne peut être supprimé définitivement. */
export const KEEP_YEARS=5;

const DONE=['Terminé','Terminée'];
const TREATMENT=/phyto|pulve|herbicide|fongicide|insecticide|desherb|traitement/;
// Copie de la règle de phyto.js isTreatment (phyto.js ne peut pas être importé ici).
const NOT_TREATMENT=/desherbage (mecanique|manuel|thermique)|nettoy|transport|retrait|entretien (de la |du |des |de )?pulve|reparation|reparer/;
const TEXT_MAX=300;

/** Même règle que isTreatment (phyto.js). */
export function isRegisterTreatment(work){
  if(!work||typeof work!=='object')return false;
  if(work.isPhytosanitary===true||work.kind==='spray')return true;
  if(work.kind)return false;
  const type=normalize(work.type);
  return TREATMENT.test(type)&&!NOT_TREATMENT.test(type);
}

/** Traitement enregistré : terminé (le statut vide vaut « Terminé », comme farm-memory.js). */
export function isRegisteredWork(work){
  return isRegisterTreatment(work)&&DONE.includes(work.status||'Terminé');
}

// Valeur comparable : vide, nul et objet sans clé sont équivalents.
function canon(value){
  if(value===undefined||value===null||value==='')return null;
  if(typeof value==='object'){
    if(!Array.isArray(value)&&!Object.keys(value).length)return null;
    return JSON.parse(JSON.stringify(value));
  }
  if(typeof value==='string')return value.slice(0,TEXT_MAX);
  return value;
}
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

/** Champs du registre qui diffèrent entre deux états d'un même traitement. */
export function changedRegisterFields(before,after){
  return REVISION_FIELDS.filter(field=>!same(before?.[field],after?.[field]));
}

/** État du registre (avant) : seulement les champs du registre, valeurs courtes. */
export function registerSnapshot(entity){
  const out={};
  for(const field of REVISION_FIELDS){const value=canon(entity?.[field]);if(value!==null)out[field]=value;}
  return out;
}

function validRevision(item){
  return item&&typeof item==='object'&&typeof item.id==='string'&&item.id&&Number.isFinite(Number(item.at));
}

/** Union par identifiant : jamais de perte d’une révision connue, ordre chronologique. */
export function unionRevisions(...lists){
  const byId=new Map();
  for(const list of lists){
    if(!Array.isArray(list))continue;
    for(const item of list){if(validRevision(item)&&!byId.has(item.id))byId.set(item.id,item);}
  }
  return[...byId.values()].sort((a,b)=>Number(a.at)-Number(b.at));
}

/** Motif automatique quand l'utilisateur n'en donne pas (annulation, restauration, fusion…). */
export function automaticReason(changed,label=''){
  const text=String(label||'').trim();
  if(text)return text.slice(0,200);
  const names=changed.map(field=>REVISION_LABELS[field]||field).join(', ');
  return names?`Modification : ${names}`.slice(0,200):'Modification';
}

/**
 * Applique la trace à un traitement avant écriture.
 * - existing : état stocké ; next : état qui va être écrit (peut être une vieille copie après undo ou restauration).
 * - La trace est l'union des révisions stockées et de celles du nouvel état : rien n'est jamais effacé.
 * - Une révision est ajoutée seulement si le traitement était enregistré (terminé, ou déjà révisé) et qu'un champ
 *   du registre change. Le motif vient de `reason`, sinon de `label`, sinon de la liste des champs.
 * @returns {object} next avec phytoRevisions à jour (absent si la trace est vide)
 */
export function withRevision(existing,next,{by='',reason='',label='',at=Date.now()}={}){
  const trail=unionRevisions(existing?.phytoRevisions,next?.phytoRevisions);
  const revisable=Boolean(existing)&&(isRegisteredWork(existing)||(isRegisterTreatment(existing)&&trail.length>0));
  let out=trail.length?trail:null;
  if(revisable&&next){
    const changed=changedRegisterFields(existing,next);
    if(changed.length){
      out=unionRevisions(trail,[{id:uid('rev'),at:Number(at),by:String(by||'').slice(0,120),reason:automaticReason(changed,reason||label),before:registerSnapshot(existing)}]);
    }
  }
  const result={...next};
  if(out)result.phytoRevisions=out;else delete result.phytoRevisions;
  return result;
}

/**
 * Un traitement enregistré doit encore être conservé (5 ans après l'enregistrement, date d'utilisation ou création,
 * la plus tardive retenue). Une date illisible reste conservée.
 */
export function registerKept(entity,now=Date.now()){
  if(!isRegisterTreatment(entity))return false;
  const dateMs=Date.parse(`${String(entity.date||entity.plannedDate||'').slice(0,10)}T00:00:00`);
  const recorded=Math.max(Number.isFinite(dateMs)?dateMs:Infinity,Number(entity.createdAt)||0);
  if(!Number.isFinite(recorded))return true;
  const until=new Date(recorded);until.setFullYear(until.getFullYear()+KEEP_YEARS);
  return now<until.getTime();
}
