// Registre phytosanitaire au format électronique 2027 : champs, lignes, « manquants » et exports (CSV, XML, JSON, PDF).
// Source des noms et formats : notice du ministère de l'agriculture pour l'enregistrement électronique des utilisations
// (version du 22 septembre 2026, fichiers 156242 et 156245 : tableau 3.1, traitement de surfaces), arrêté du 24 décembre 2025,
// règlement d'exécution (UE) 2023/564. Noms de champs repris tels quels, dans l'ordre de la notice. Logique pure, testée
// sous Node. Le registre historique (phyto.js, REGISTER_REQUIRED) reste inchangé : ce module ajoute une vue légale.
import {completed} from './farm-memory.js';
import {csvFormulaSafe} from './utils.js';
import {labelPoint} from './map-labels.js';
import {isTreatment,productFor} from './phyto.js';
import {oeppValueFor} from './oepp-codes.js';
import {registerKept} from './phyto-revisions.js';

export const LEGAL_SOURCE='Notice du ministère de l’agriculture (22/09/2026), arrêté du 24/12/2025, règlement (UE) 2023/564.';
export const LEGAL_FORMAT_DATE='2027-01-01';
export const LEGAL_STATUS_READY='Prêt pour 2027';
export const LEGAL_STATUS_TODO='À compléter';

/** Intitulés standard, dans l'ordre du tableau 3.1 (traitement de surfaces). Ne pas réordonner. */
export const LEGAL_COLUMNS=Object.freeze([
  'idTraitement','idIntervention','siretApplicateur','siretBeneficiaire','nomProduit','numeroAMMProduit','dateIntervention',
  'heureDebut','heureFin','delaiRentree','doseProduitValeur','doseProduitUnite','volumeDeBouillie','uniteBouillie','usageCible',
  'modeApplication','surfaceTraitee','surfaceUnite','numIlot','numParcelle','codeCommuneInsee','coordonneesGps','cultureOepp',
  'codeBbch','modeDeConduite','commentaire'
]);
const GPS_STRICT=/^-?\d{1,3}\.\d{5} , -?\d{1,3}\.\d{5}$/;
const CANCELLED_STATUS=['Annulé'];
const LABEL_LOCATION='localisation (îlot, parcelle et commune, ou point GPS)';
/** Manquants « essentiels » (produit, date, dose, lieu) : un traitement qui les oublie est signalé en rouge dans le contrôle. */
export const LEGAL_CORE_MISSING=Object.freeze(['nom du produit','date d’utilisation','dose',LABEL_LOCATION]);

const clean=value=>String(value??'').trim();
const digitsOnly=value=>clean(value).replace(/\s+/g,'');
const clock=value=>{const m=/^(\d{1,2}):(\d{2})/.exec(clean(value));return m?`${m[1].padStart(2,'0')}:${m[2]}`:'';};
const isoDate=value=>{const d=clean(value).slice(0,10);return/^\d{4}-\d{2}-\d{2}$/.test(d)?d:'';};
const frDate=iso=>iso?`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}`:'';
const number=value=>{if(value===''||value===null||value===undefined)return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;};

/** SIRET de l'exploitation (détenteur du registre) : facturation, seul endroit où il est saisi. */
export function holderSiret(state){
  const siret=digitsOnly(state?.exploitation?.invoicing?.siret);
  return/^\d{14}$/.test(siret)?siret:'';
}
// Référence RPG déjà présente dans une parcelle importée : « telepac:<ilot>.<parcelle> » (sourceId) ou
// « <ilot>-<parcelle> » (rpgId, à partir de 2025). Les rpgId d'avant 2025 sont des id_parcel : jamais utilisés ici.
function rpgReference(parcel){
  const source=/^telepac:(\d+)\.(\d+)$/.exec(clean(parcel?.sourceId));
  if(source)return{ilot:source[1],parcel:source[2]};
  const key=/^(\d+)-(\d+)$/.exec(clean(parcel?.rpgId));
  if(key&&Number(parcel?.rpgYear)>=2025)return{ilot:key[1],parcel:key[2]};
  return null;
}
/** Numéro de la parcelle dans son îlot, sur 3 caractères (notice : « numérique, 3 caractères »). */
export function parcelNumberOf(parcel){const v=digitsOnly(parcel?.numParcelle)||rpgReference(parcel)?.parcel||'';return/^\d{1,3}$/.test(v)?v.padStart(3,'0'):'';}
/** Numéro d'îlot, sur 4 caractères. */
export function ilotOf(parcel){const v=digitsOnly(parcel?.ilot)||rpgReference(parcel)?.ilot||'';return/^\d{1,4}$/.test(v)?v.padStart(4,'0'):'';}
/** Code commune INSEE (5 caractères, Corse : 2A/2B). */
export function inseeOf(parcel){
  for(const value of [parcel?.codeInsee,parcel?.cadastreInsee]){const v=clean(value).toUpperCase();if(/^(\d{5}|2[AB]\d{3})$/.test(v))return v;}
  return'';
}
/** Bio à la date du traitement : bioSince marque le début de la conduite biologique. null = non renseigné. */
export function bioAt(parcel,dateIso){
  if(parcel?.bio===null||parcel?.bio===undefined)return null;
  if(parcel.bio!==true)return parcel.bio===false?false:null;
  const since=isoDate(parcel.bioSince);
  if(since&&dateIso&&dateIso<since)return false;
  return true;
}

// Identifiant alphanumérique (notice : « code alphanumérique »).
const safeId=value=>clean(value).replace(/[^A-Za-z0-9]/g,'').slice(0,40);
function fnvHash(text){let h=2166136261;for(const ch of String(text)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return(h>>>0).toString(36).toUpperCase();}

/** Délai de rentrée anticipée, « HH:MM » depuis la fin d'utilisation ; '' si pas de rentrée anticipée. */
export function reentryDelay(work){
  const back=clean(work?.earlyReentry?.at),date=isoDate(work?.date),end=clock(work?.endTime);
  if(!back||!date||!end)return'';
  const endMs=Date.parse(`${date}T${end}:00`),backMs=Date.parse(back.length===16?`${back}:00`:back);
  if(!Number.isFinite(endMs)||!Number.isFinite(backMs))return'';
  const minutes=Math.round((backMs-endMs)/60000);
  if(minutes<=0)return'';
  return`${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
}

function clientOf(state,work,parcel){
  const id=parcel?.clientId||work?.clientId||'';
  return id?(state?.clients||[]).find(c=>c.id===id)||null:null;
}

/** Point représentatif WGS84 de la parcelle : géométrie (point intérieur) ou coordonnées saisies. */
function pointOf(parcel){
  const p=parcel?.geometry?labelPoint(parcel.geometry):null;
  const [lon,lat]=Array.isArray(p)?p:[parcel?.longitude,parcel?.latitude];
  const la=number(lat),lo=number(lon);
  if(la===null||lo===null||la<-90||la>90||lo<-180||lo>180)return null;
  return{lat:la,lon:lo};
}

/**
 * Lignes légales des traitements terminés de l'année civile donnée.
 * Traitements supprimés mais encore à conserver (5 ans) : inclus avec deleted:true.
 * @returns {Array<{id,work,parcel,client,cells,missing,ready,status,deleted,corrections,date}>}
 */
export function legalRows(state,{year=null,clientId='',catalog=null,now=Date.now()}={}){
  const holder=holderSiret(state);
  const rows=[];
  for(const work of state?.interventions||[]){
    if(!work||(work.deletedAt&&!registerKept(work,now)))continue;
    if(!isTreatment(work)||!completed(work)||CANCELLED_STATUS.includes(work.status))continue;
    const date=isoDate(work.date);
    if(year&&(!date||Number(date.slice(0,4))!==Number(year)))continue;
    const parcel=(state.parcelles||[]).find(p=>p.id===work.parcelId)||null;
    const client=clientOf(state,work,parcel);
    if(clientId&&(parcel?.clientId||work.clientId||'')!==clientId)continue;
    const sheet=productFor(state,work,{catalog})?.sheet||null;
    const missing=[];
    if(!holder)missing.push('SIRET de l’exploitation');
    const amm=digitsOnly(work.amm||sheet?.amm);
    if(!/^\d{7}$/.test(amm))missing.push('n° AMM (7 chiffres)');
    const product=clean(work.product||sheet?.name);
    if(!product)missing.push('nom du produit');
    if(!date)missing.push('date d’utilisation');
    const dose=number(work.dose);
    if(dose===null||dose<0)missing.push('dose');
    const doseUnit=clean(work.doseUnit||sheet?.doseUnit);
    if(!doseUnit)missing.push('unité de dose');
    const perVolume=/hl$/i.test(doseUnit.replace(/\s+/g,''));
    const sprayVolume=number(work.sprayVolume);
    if(perVolume&&(sprayVolume===null||sprayVolume<=0))missing.push('volume de bouillie');
    const surface=number(work.surfaceWorked??parcel?.surfaceHa);
    if(surface===null||surface<=0)missing.push('surface traitée');
    const culture=clean(work.culture||parcel?.culture);
    const cultureOepp=oeppValueFor(culture);
    if(!cultureOepp)missing.push('culture');
    const bio=bioAt(parcel,date);
    if(bio===null)missing.push('mode de conduite (bio ou non)');
    const ilot=ilotOf(parcel),numParcelle=parcelNumberOf(parcel),insee=inseeOf(parcel);
    const rpgRef=Boolean(ilot&&numParcelle&&insee);
    const point=rpgRef?null:pointOf(parcel);
    if(!rpgRef&&!point)missing.push(LABEL_LOCATION);
    const beneficiary=(parcel?.ownershipType==='service'||parcel?.ownershipType==='client')&&client&&/^\d{14}$/.test(digitsOnly(client.siren))?digitsOnly(client.siren):'';
    if(parcel?.ownershipType==='service'&&!beneficiary)missing.push('SIRET du client (prestation de service)');
    const reentry=reentryDelay(work);
    const notes=[work.earlyReentry?.reason?`Rentrée anticipée : ${clean(work.earlyReentry.reason)}`:'',clean(work.earlyReentry?.measures),clean(work.notes)].filter(Boolean).join(' ');
    const cells={
      idTraitement:`T${safeId(work.id)}`,
      idIntervention:safeId(work.mixId)||`I${fnvHash([work.parcelId,date,clock(work.startTime),work.operator,work.equipmentId].join('|'))}`,
      siretApplicateur:holder,siretBeneficiaire:beneficiary,nomProduit:product,numeroAMMProduit:/^\d{7}$/.test(amm)?amm:'',
      dateIntervention:frDate(date),heureDebut:clock(work.startTime),heureFin:clock(work.endTime),delaiRentree:reentry,
      doseProduitValeur:dose===null?'':dose.toFixed(4).replace(/\.?0+$/,''),doseProduitUnite:doseUnit,
      volumeDeBouillie:perVolume&&sprayVolume!==null?sprayVolume.toFixed(2):'',
      uniteBouillie:perVolume&&sprayVolume!==null?clean(work.sprayVolumeUnit)||'L/ha':'',
      usageCible:clean(work.target),modeApplication:clean(work.applicationMode),
      surfaceTraitee:surface===null?'':surface.toFixed(2),surfaceUnite:'ha',
      numIlot:rpgRef?ilot:'',numParcelle:rpgRef?numParcelle:'',codeCommuneInsee:rpgRef?insee:'',
      coordonneesGps:point?`${point.lat.toFixed(5)} , ${point.lon.toFixed(5)}`:'',
      cultureOepp,codeBbch:/^\d{2}$/.test(clean(work.bbch))?clean(work.bbch):'',
      modeDeConduite:bio===null?'':bio?'Oui':'Non',commentaire:notes.slice(0,500)
    };
    rows.push({
      id:work.id,work,parcel,client,cells,missing,ready:missing.length===0,status:missing.length?LEGAL_STATUS_TODO:LEGAL_STATUS_READY,
      deleted:Boolean(work.deletedAt),corrections:Array.isArray(work.phytoRevisions)?work.phytoRevisions:[],date
    });
  }
  return rows.sort((a,b)=>`${a.date} ${clock(a.work.startTime)||'99:99'}`.localeCompare(`${b.date} ${clock(b.work.startTime)||'99:99'}`));
}

/** Entrées au format de l'ancien registre de contrôle (work, parcel, missing) : une seule source, le registre légal. */
export function legalRegisterEntries(state){
  return legalRows(state,{}).map(r=>({work:r.work,parcel:r.parcel,missing:r.missing,complete:r.ready}));
}

/** Synthèse : totaux et, pour chaque élément manquant, le nombre de traitements concernés. */
export function legalSummary(rows){
  const byLabel=new Map();
  for(const row of rows)for(const label of row.missing)byLabel.set(label,(byLabel.get(label)||0)+1);
  return{
    total:rows.length,ready:rows.filter(r=>r.ready).length,toComplete:rows.filter(r=>!r.ready).length,
    deleted:rows.filter(r=>r.deleted).length,corrected:rows.filter(r=>r.corrections.length).length,
    missing:[...byLabel.entries()].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count)
  };
}

// ---- Exports ----------------------------------------------------------------------------------------------------

const quote=value=>`"${String(value??'').replace(/"/g,'""')}"`;
/** CSV : séparateur « ; », BOM, CRLF, tous les champs entre guillemets. Les coordonnées (format signé) sont validées et non préfixées. */
export function legalCsv(rows){
  const lines=[LEGAL_COLUMNS.map(quote).join(';')];
  for(const row of rows){
    lines.push(LEGAL_COLUMNS.map(column=>{
      const value=row.cells[column];
      if(column==='coordonneesGps')return quote(GPS_STRICT.test(value)?value:csvFormulaSafe(value));
      return quote(csvFormulaSafe(value));
    }).join(';'));
  }
  return`\uFEFF${lines.join('\r\n')}\r\n`;
}

// Caractères interdits en XML 1.0 et échappement des valeurs.
const xmlText=value=>String(value??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
/** XML : un élément <traitement> par utilisation, enfants nommés comme les champs officiels. */
export function legalXml(rows,{year=2027,exportedAt=''}={}){
  const out=[`<?xml version="1.0" encoding="UTF-8"?>`,`<registre annee="${xmlText(year)}" source="${xmlText(LEGAL_SOURCE)}" exporteLe="${xmlText(exportedAt)}">`];
  for(const row of rows){
    out.push(`  <traitement>`);
    for(const column of LEGAL_COLUMNS)out.push(`    <${column}>${xmlText(row.cells[column])}</${column}>`);
    if(row.corrections.length){
      out.push(`    <corrections>`);
      for(const rev of row.corrections)out.push(`      <correction at="${xmlText(new Date(Number(rev.at)).toISOString())}" par="${xmlText(rev.by)}" motif="${xmlText(rev.reason)}"/>`);
      out.push(`    </corrections>`);
    }
    out.push(`  </traitement>`);
  }
  out.push(`</registre>`,'');
  return out.join('\n');
}

/** JSON : mêmes noms de champs que le CSV et le XML. */
export function legalJson(rows,{year=2027,exportedAt=''}={}){
  return JSON.stringify({
    registre:{annee:Number(year),source:LEGAL_SOURCE,exporteLe:exportedAt,format:'json'},
    traitements:rows.map(row=>({
      ...Object.fromEntries(LEGAL_COLUMNS.map(column=>[column,row.cells[column]])),
      corrections:row.corrections.map(rev=>({at:new Date(Number(rev.at)).toISOString(),par:String(rev.by||''),motif:String(rev.reason||''),avant:rev.before||{}}))
    }))
  },null,2);
}

/** Blocs pour flowPdf (pdf-lite.js) : un bloc par traitement, lisible sur papier A4. */
export function legalPdfBlocks(rows,{year=2027,farm={},today=''}={}){
  const blocks=[
    {type:'h1',text:`Registre phytosanitaire ${year}`},
    {type:'p',text:`${clean(farm.nom)||'Exploitation'}${farm.commune?` · ${clean(farm.commune)}`:''}${holderSiret({exploitation:farm})?` · SIRET ${holderSiret({exploitation:farm})}`:''} · édité le ${frDate(today)||today}`,muted:true},
    {type:'note',text:`Utilisations de produits phytopharmaceutiques, présentées selon les intitulés de la notice ministérielle. Conservation : 5 ans. ${rows.length} utilisation${rows.length>1?'s':''}.`}
  ];
  if(!rows.length)blocks.push({type:'p',text:'Aucune utilisation pour cette période.'});
  for(const row of rows){
    const c=row.cells;
    const lines=[
      `${c.nomProduit||'Produit non renseigné'}${c.numeroAMMProduit?` · AMM ${c.numeroAMMProduit}`:''}`,
      `Culture : ${c.cultureOepp||'—'}${c.codeBbch?` · stade BBCH ${c.codeBbch}`:''} · Cible : ${c.usageCible||'—'} · Mode : ${c.modeApplication||'—'}`,
      `Dose : ${c.doseProduitValeur?`${c.doseProduitValeur} ${c.doseProduitUnite}`:'—'}${c.volumeDeBouillie?` · bouillie ${c.volumeDeBouillie} ${c.uniteBouillie}`:''} · Surface : ${c.surfaceTraitee||'—'} ${c.surfaceUnite}`,
      `Lieu : ${c.numIlot?`îlot ${c.numIlot}, parcelle ${c.numParcelle}, commune ${c.codeCommuneInsee}`:c.coordonneesGps?`GPS ${c.coordonneesGps}`:'—'}`,
      `Mode de conduite : ${c.modeDeConduite||'—'} · Heures : ${c.heureDebut||'—'} à ${c.heureFin||'—'}${c.delaiRentree?` · Rentrée anticipée : ${c.delaiRentree}`:''}`,
      c.siretBeneficiaire?`SIRET bénéficiaire : ${c.siretBeneficiaire}`:'',
      c.commentaire?`Remarque : ${c.commentaire}`:'',
      row.corrections.length?`Corrigé ${row.corrections.length} fois, dernière fois le ${frDate(new Date(Number(row.corrections.at(-1).at)).toISOString().slice(0,10))} : ${row.corrections.at(-1).reason}`:'',
      row.missing.length?`À compléter : ${row.missing.join(', ')}`:''
    ].filter(Boolean);
    blocks.push({type:'h3',text:`${c.dateIntervention} · ${c.idTraitement}${row.deleted?' · supprimé, conservé':''}`},...lines.map(text=>({type:'p',text,small:true})));
  }
  return blocks;
}
