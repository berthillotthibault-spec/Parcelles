import {APP_VERSION, BUILD_ID, ENTITY_TYPES, campaignFor, checksum, clone, csvFormulaSafe, escapeHtml, geometryBbox, normalize, pointInGeometry, parseImportDate, toNullableNumber, uid, validateGeometry, validateIntervention, validateParcel} from './utils.js';
import {migrateData, newerSchemaError, normalizeEntity, storedSchemaVersion} from './state.js';
import {assertShpDbfAlignment, dbfEncoding, parseDbf, parseShpDbf} from './shapefile-fallback.js';
import {html} from './safe-html.js';
import {readImportText} from './text-encoding.js';
import {createZip, readZip} from './zip-lite.js';
import {kmlToGeoJson} from './parcel-formats.js';
import {isTelepacHeaders, telepacComparison, telepacHeaders, telepacPreviewHtml, telepacRows} from './telepac.js';
import {readableEntries} from './open-export.js';
import {loadVendor} from './vendor-loader.js';
import {attachmentBlob} from './storage-care.js';
import {isTaskDataXml, isoxmlImportRows, isoxmlInterventionFields, parseTaskData} from './isoxml-import.js';

const IMPORT_ENGINE_BUILD=`import-${BUILD_ID}`;

async function checksumBlob(blob){
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
// 10.45.3 : plus de console.info au chargement (console de production silencieuse) ; la version de l'importeur reste notée dans chaque import (engineBuild).

export const FIELD_ALIASES={
  name:['NOM_PARCEL','NOM_PARCELLE','nom','name','parcelle','parcel','libelle','désignation','designation'],
  sourceId:['GUID_PARC','ID_EXTERNE','COD_PARCEL','CODE_TRACA','id','guid','identifiant','code','numero','numéro','id parcelle','id_parcelle'],
  surfaceHa:['SURFACE','surface','surface ha','surface_ha','ha','superficie','area'],
  culture:['CP_CULTU','CP_CODCULT','culture','cultures','crop','espece','espèce'],
  commune:['LIB_COMMUN','commune','ville','municipalité','municipalite'],
  ilot:['NUM_ILOT','ilot','îlot','bloc'],
  exploitant:['RAIS_SOCIA','exploitant','client','raison sociale','raison_sociale'],
  status:['statut','status','a faire','à faire'],
  type:['type','operation','opération','intervention','travail','type intervention','type d intervention','libelle intervention','nature intervention'],
  date:['date','date intervention','date_intervention','date d intervention','date de debut','date debut','date realisation','date de realisation'],
  product:['produit','product','intrant','produit utilise','nom produit','intrant utilise'],
  dose:['dose','quantite','quantité','dose ha','dose/ha','dose appliquee','quantite/ha','quantite ha'],
  doseUnit:['unite dose','unité dose','dose_unit','doseunit','unite','unité','unit'],
  workId:['n intervention','numero intervention','id intervention','identifiant intervention','code intervention','ref intervention'],
  workSurface:['surface travaillee','surface traitee','surface realisee','surface intervention','surf travaillee'],
  cost:['cout','coût','cost','prix','montant'],
  pacCode:['CODE_CULTU'],
  declaredSurfaceHa:['SURF_ADM']
};

function normalizedKey(value=''){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'').trim();}
function findField(headers,key,mapping={}){
  if(mapping[key]&&headers.includes(mapping[key]))return mapping[key];
  const byKey=new Map((headers||[]).map(header=>[normalizedKey(header),header]));
  for(const alias of FIELD_ALIASES[key]||[]){const found=byKey.get(normalizedKey(alias));if(found)return found;}
  return null;
}
function valueFromRow(row,key,headers=[],mapping={}){
  const header=findField(headers,key,mapping);if(header&&Object.prototype.hasOwnProperty.call(row,header))return row[header];
  const byKey=new Map(Object.keys(row||{}).map(k=>[normalizedKey(k),k]));
  for(const alias of FIELD_ALIASES[key]||[]){const actual=byKey.get(normalizedKey(alias));if(actual)return row[actual];}
  return undefined;
}
function objectFromRow(row,headers,mapping={}){
  const field=key=>valueFromRow(row,key,headers,mapping);
  return{
    nom:String(field('name')??'').trim(),sourceId:String(field('sourceId')??'').trim()||null,
    surfaceHa:toNullableNumber(field('surfaceHa')),culture:String(field('culture')??'').trim(),
    commune:String(field('commune')??'').trim(),ilot:String(field('ilot')??'').trim(),exploitant:String(field('exploitant')??'').trim(),
    status:String(field('status')??'').trim(),type:String(field('type')??'').trim(),date:field('date'),
    product:String(field('product')??'').trim(),dose:toNullableNumber(field('dose')),doseUnit:String(field('doseUnit')??'').trim(),cost:toNullableNumber(field('cost')),workSurfaceHa:toNullableNumber(field('workSurface')),workId:String(field('workId')??'').trim(),
    pacCode:String(field('pacCode')??'').trim().toUpperCase(),declaredSurfaceHa:toNullableNumber(field('declaredSurfaceHa')),
    raw:row
  };
}

function detectCsvDelimiter(line=''){const counts={';':0,',':0,'\t':0};let quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){i++;continue;}quoted=!quoted;continue;}if(!quoted&&Object.prototype.hasOwnProperty.call(counts,ch))counts[ch]++;}return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0]||';';}
function parseCsvInternal(text){const input=String(text||'').replace(/^\uFEFF/,'');const delimiter=detectCsvDelimiter(input.split(/\r?\n/,1)[0]||'');const matrix=[];let row=[],field='',quoted=false;for(let i=0;i<input.length;i++){const ch=input[i];if(ch==='"'){if(quoted&&input[i+1]==='"'){field+='"';i++;}else quoted=!quoted;continue;}if(!quoted&&ch===delimiter){row.push(field);field='';continue;}if(!quoted&&(ch==='\n'||ch==='\r')){if(ch==='\r'&&input[i+1]==='\n')i++;row.push(field);field='';if(row.some(v=>String(v).trim()!==''))matrix.push(row);row=[];continue;}field+=ch;}row.push(field);if(row.some(v=>String(v).trim()!==''))matrix.push(row);if(!matrix.length)return{rows:[],headers:[]};const headers=matrix.shift().map(h=>String(h).trim());const rows=matrix.map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]??''])));return{rows,headers};}
function csvRows(text){
  if(window.Papa){const parsed=window.Papa.parse(text,{header:true,skipEmptyLines:'greedy',transformHeader:h=>h.trim()});const serious=parsed.errors.find(error=>error.type!=='FieldMismatch');if(serious)throw new Error(`CSV invalide : ${serious.message}`);return[{sheet:'CSV',rows:parsed.data,headers:parsed.meta.fields||[]}];}
  const parsed=parseCsvInternal(text);if(!parsed.headers.length)throw new Error('CSV vide ou sans en-tête.');return[{sheet:'CSV',rows:parsed.rows,headers:parsed.headers}];
}
function excelColumnIndex(ref='A1'){const letters=String(ref).match(/^[A-Z]+/i)?.[0]?.toUpperCase()||'A';let n=0;for(const ch of letters)n=n*26+(ch.charCodeAt(0)-64);return n-1;}
function xmlDocument(text,label='XML'){const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))throw new Error(`${label} invalide.`);return doc;}
function bestHeaderRow(matrix){let best=0,bestScore=-1;for(let i=0;i<Math.min(20,matrix.length);i++){const vals=(matrix[i]||[]).map(v=>String(v??'').trim()).filter(Boolean);if(!vals.length)continue;const aliases=new Set(Object.values(FIELD_ALIASES).flat().map(normalizedKey));const score=vals.reduce((n,v)=>n+(aliases.has(normalizedKey(v))?5:0),0)+Math.min(vals.length,10);if(score>bestScore){best=i;bestScore=score;}}return best;}
async function spreadsheetRowsInternal(buffer){
  const entries=await readZip(buffer),byName=new Map(entries.map(e=>[e.name.replace(/^\//,''),e]));const workbookEntry=byName.get('xl/workbook.xml'),relsEntry=byName.get('xl/_rels/workbook.xml.rels');if(!workbookEntry||!relsEntry)throw new Error('Classeur Excel incomplet.');
  const shared=[];const sharedEntry=byName.get('xl/sharedStrings.xml');if(sharedEntry){const doc=xmlDocument(await sharedEntry.text(),'Table des chaînes Excel');for(const si of [...doc.getElementsByTagName('si')])shared.push([...si.getElementsByTagName('t')].map(t=>t.textContent||'').join(''));}
  const wb=xmlDocument(await workbookEntry.text(),'Classeur Excel'),rels=xmlDocument(await relsEntry.text(),'Relations Excel');const relMap=new Map([...rels.getElementsByTagName('Relationship')].map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));const sources=[];
  for(const sheet of [...wb.getElementsByTagName('sheet')]){const name=sheet.getAttribute('name')||'Feuille',rid=sheet.getAttribute('r:id')||sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'),target=relMap.get(rid);if(!target)continue;let path=target.replace(/^\//,'');if(!path.startsWith('xl/'))path=`xl/${path.replace(/^\.\//,'')}`;const entry=byName.get(path);if(!entry)continue;const doc=xmlDocument(await entry.text(),`Feuille ${name}`),matrix=[];
    for(const rowEl of [...doc.getElementsByTagName('row')]){const r=Math.max(0,Number(rowEl.getAttribute('r')||matrix.length+1)-1);const row=matrix[r]||[];for(const cell of [...rowEl.getElementsByTagName('c')]){const ci=excelColumnIndex(cell.getAttribute('r')),type=cell.getAttribute('t')||'',v=cell.getElementsByTagName('v')[0]?.textContent??'',inline=[...cell.getElementsByTagName('t')].map(t=>t.textContent||'').join('');let value;if(type==='s')value=shared[Number(v)]??'';else if(type==='inlineStr'||type==='str')value=inline||v;else if(type==='b')value=v==='1';else value=v===''?'':Number.isFinite(Number(v))?Number(v):v;row[ci]=value;}matrix[r]=row;}
    const nonEmpty=matrix.filter(row=>row?.some(v=>String(v??'').trim()!==''));if(!nonEmpty.length)continue;const headerIndex=bestHeaderRow(nonEmpty),headers=(nonEmpty[headerIndex]||[]).map((v,i)=>String(v??'').trim()||`Colonne ${i+1}`),rows=nonEmpty.slice(headerIndex+1).map(values=>Object.fromEntries(headers.map((h,i)=>[h,values?.[i]??'']))).filter(row=>Object.values(row).some(v=>String(v??'').trim()!==''));if(rows.length)sources.push({sheet:name,rows,headers});
  }
  if(!sources.length)throw new Error('Le classeur ne contient aucune ligne exploitable.');return sources;
}
async function spreadsheetRows(buffer){
  // n° 144 : SheetJS chargé seulement au premier import de tableur ; sinon lecteur interne.
  const XLSX=await loadVendor('xlsx').catch(()=>null);
  if(XLSX){const workbook=XLSX.read(buffer,{type:'array',cellDates:true});const sources=[];for(const name of workbook.SheetNames){const rows=XLSX.utils.sheet_to_json(workbook.Sheets[name],{defval:'',raw:true});if(rows.length)sources.push({sheet:name,rows,headers:Object.keys(rows[0]||{})});}if(sources.length)return sources;}
  return spreadsheetRowsInternal(buffer);
}
function xmlRows(text){
  const xml=new DOMParser().parseFromString(text,'application/xml');
  const parseError=xml.querySelector('parsererror');if(parseError)throw new Error('XML invalide.');
  const candidates=[...xml.querySelectorAll('row,Row,record,Record,parcelle,Parcelle,intervention,Intervention')];
  const rows=(candidates.length?candidates:[...xml.documentElement.children]).map(node=>{
    const row={};[...node.children].forEach(child=>{row[child.localName||child.nodeName]=child.textContent?.trim()??'';});
    [...node.attributes||[]].forEach(attr=>{row[attr.name]=attr.value;});return row;
  }).filter(row=>Object.keys(row).length);
  if(!rows.length)throw new Error('Aucune ligne reconnue dans le XML.');
  return[{sheet:'XML',rows,headers:Object.keys(rows[0])}];
}
function flattenGeoJson(data){
  if(Array.isArray(data))return data.flatMap(flattenGeoJson);if(!data||typeof data!=='object')return[];
  const features=data.type==='FeatureCollection'?(data.features||[]):data.type==='Feature'?[data]:[];
  return features.map(feature=>({...feature.properties,geometry:feature.geometry||null,_feature:feature}));
}
function extensionOf(name=''){const match=String(name).toLowerCase().match(/\.[^.]+$/);return match?match[0]:'';}
function baseNameOf(name=''){return String(name).normalize('NFC').replace(/\.(shp|shx|dbf|prj|cpg)$/i,'');}
function groupLooseShapefiles(files){
  const groups=new Map();for(const file of files){const ext=extensionOf(file.name);if(!['.shp','.shx','.dbf','.prj','.cpg'].includes(ext))continue;const base=baseNameOf(file.name),key=normalize(base);if(!groups.has(key))groups.set(key,{base,files:{}});groups.get(key).files[ext.slice(1)]=file;}return[...groups.values()];
}

async function tryShpJs(payload){
  const shp=await loadVendor('shp').catch(()=>null);if(!shp)return null;
  try{return typeof payload==='object'&&!(payload instanceof ArrayBuffer)?await shp(payload):(shp.parseZip?await shp.parseZip(payload):await shp(payload));}
  catch(error){console.warn('[Parcelles] shpjs a échoué, bascule vers le lecteur interne.',error);return null;}
}
async function parseShapefileParts({name,shp,dbf,prj='',cpg=''}){
  cpg=dbfEncoding(dbf,{cpg});
  // shpjs defaults to non-fatal UTF-8 and otherwise silently produces U+FFFD.
  // Validate the declared encoding before handing the same label to either engine.
  const attributes=parseDbf(dbf,{cpg});
  assertShpDbfAlignment(shp,attributes.recordCount);
  // Le lecteur tiers ne doit pas recevoir un DBF qui contient des lignes supprimées :
  // il ne permet pas de vérifier les ordinaux, même si les noms ont l'air plausibles.
  let result=attributes.deletedCount===0?await tryShpJs({shp,dbf,prj,cpg}):null;
  let engine='shpjs',diagnostic={encoding:cpg};
  if(!result){const fallback=parseShpDbf({shp,dbf,prj,cpg},attributes);result=fallback.geojson;diagnostic=fallback.diagnostic;engine='interne';}
  const rows=flattenGeoJson(result);if(!rows.length)throw new Error('Aucune géométrie n’a été produite.');
  return{name,type:'geojson',value:result,engine,diagnostic};
}

async function readZipEntries(file){
  try{return await readZip(file);}catch(internalError){
    // Keep JSZip only as a compatibility fallback for unusual ZIP variants.
    if(!window.JSZip)throw new Error(`ZIP illisible : ${internalError.message}`);
    try{
      const zip=await window.JSZip.loadAsync(file);
      return Object.values(zip.files).filter(entry=>!entry.dir).map(entry=>({
        name:entry.name,
        arrayBuffer:()=>entry.async('arraybuffer'),
        text:()=>entry.async('text'),
        blob:(type='application/octet-stream')=>entry.async('blob').then(blob=>blob.type?blob:new Blob([blob],{type}))
      }));
    }catch(error){throw new Error(`ZIP illisible : ${error.message}`);}
  }
}
async function zipContent(file){
  const entries=await readZipEntries(file);
  const task=entries.find(entry=>/(^|\/)TASKDATA\.XML$/i.test(entry.name));if(task)return[{name:task.name,type:'isoxml',value:await readImportText(task)}]; // n° 124
  const geo=entries.find(entry=>/\.(geo)?json$/i.test(entry.name));if(geo)return[{name:geo.name,type:'geojson',value:parseJsonText(await readImportText(geo),geo.name),engine:'json'}];
  const csv=entries.find(entry=>/\.csv$/i.test(entry.name));if(csv)return[{name:csv.name,type:'csv',value:await readImportText(csv),engine:'csv'}];
  const groups=new Map();
  for(const entry of entries){const ext=extensionOf(entry.name);if(!['.shp','.shx','.dbf','.prj','.cpg'].includes(ext))continue;const base=baseNameOf(entry.name.split('/').pop()),key=normalize(base);if(!groups.has(key))groups.set(key,{base,parts:{}});groups.get(key).parts[ext.slice(1)]=entry;}
  if(!groups.size)throw new Error('Aucun jeu SHP, GeoJSON ou CSV reconnu dans le ZIP.');
  const outputs=[];
  for(const group of groups.values()){
    if(!group.parts.shp||!group.parts.dbf)throw new Error(`ZIP SHP incomplet « ${group.base} » : .shp et .dbf sont obligatoires.`);
    const shp=await group.parts.shp.arrayBuffer(),dbf=await group.parts.dbf.arrayBuffer();
    const prj=group.parts.prj?await group.parts.prj.text():'';const cpg=group.parts.cpg?await group.parts.cpg.text():'';
    outputs.push(await parseShapefileParts({name:`${group.base}.shp`,shp,dbf,prj,cpg}));
  }
  return outputs;
}
// KML ou KMZ (ZIP contenant doc.kml) : seuls les polygones sont proposés comme parcelles.
async function kmlContent(file,ext){
  let text;
  if(ext==='.kmz'){const entries=await readZipEntries(file);const entry=entries.find(e=>/(^|\/)doc\.kml$/i.test(e.name))||entries.find(e=>/\.kml$/i.test(e.name));if(!entry)throw new Error('Aucun fichier KML dans ce KMZ.');text=await readImportText(entry);}
  else text=await readImportText(file);
  const value=kmlToGeoJson(text);
  if(!value.features.length)throw new Error('Aucun polygone dans ce KML. Pour une trace GPS ou des points, utilisez Menu › Intégrations agricoles.');
  return value;
}
async function looseShapefileContent(group){
  const {shp,dbf,prj,cpg}=group.files;if(!shp||!dbf)throw new Error(`Jeu SHP incomplet « ${group.base} » : .shp et .dbf sont obligatoires.`);
  return parseShapefileParts({name:`${group.base}.shp`,shp:await shp.arrayBuffer(),dbf:await dbf.arrayBuffer(),prj:prj?await prj.text():'',cpg:cpg?await cpg.text():''});
}

// Traduit l’erreur du parseur (en anglais) ; le détail technique reste dans « cause ».
function parseJsonText(text,name,message){try{return JSON.parse(text);}catch(error){throw new Error(message||`Fichier illisible : ${name} n’est pas un JSON valide (contenu incomplet ou abîmé).`,{cause:error});}}
function classifyRows(rows,state){
  const existing=state.parcelles.filter(item=>!item.deletedAt);let duplicates=0,newRows=0,changed=0;const duplicateDetails=[];
  rows.filter(row=>row.nom&&!row.type).forEach(row=>{
    const match=parcelMatch(row,existing);
    if(match){duplicates++;const differs=['culture','surfaceHa','commune','ilot','geometry'].some(key=>JSON.stringify(match[key]??null)!==JSON.stringify(row[key]??null));if(differs)changed++;duplicateDetails.push({row,match,reason:row.sourceId&&match.sourceId===row.sourceId?'Identifiant source':'Nom + commune'});}else newRows++;
  });
  return{duplicates,newRows,changed,duplicateDetails};
}

function normalizeSources(parsed,mapping={}){
  const all=[];
  for(const source of parsed){
    for(const row of source.rows){
      const normalized={...(source.prenormalized?row:objectFromRow(row,source.headers,mapping)),geometry:row.geometry||null,_source:source.file,_sheet:source.sheet||null};
      all.push(normalized);
    }
  }
  return all;
}

// n° 124 : TASKDATA ISOXML, lignes déjà normalisées (travaux terminés et parcelles proposées).
function isoxmlSource(file,text,state,warnings){const result=isoxmlImportRows(parseTaskData(text),state);warnings.push(...result.warnings.map(w=>`${file} : ${w}`));return{file,type:'isoxml',sheet:null,rows:[...result.parcelRows,...result.workRows],headers:[],hasGeometry:result.parcelRows.some(r=>r.geometry),engine:'ISOXML',prenormalized:true};}

const HERD_HEADER=/^(n(umero)?|no)? ?(national|identification|ipg|bovin)$|^numero national|^n ?national|^ipg|^copaip/;
const HERD_HINT=/^(sexe?|race|type racial|date (de )?naissance|n ?mere|numero (de la )?mere)$/;
/** Fichiers dont les en-têtes décrivent des animaux (numéro national + sexe, race ou naissance). */
export function herdLikeSources(sources=[]){
  const fold=h=>String(h||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const hits=sources.filter(s=>{const h=(s.headers||[]).map(fold);return h.some(x=>HERD_HEADER.test(x))&&h.some(x=>HERD_HINT.test(x));});
  return hits.length?[...new Set(hits.map(s=>s.file))].join(', '):'';
}
export async function inspectFiles(files,state,mapping={}){
  const started=performance?.now?.()??Date.now();const yieldMain=()=>new Promise(resolve=>setTimeout(resolve,0));
  const parsed=[],warnings=[],invalid=[];const list=[...files];const groups=groupLooseShapefiles(list),consumed=new Set();
  for(const group of groups){Object.values(group.files).forEach(file=>consumed.add(file));await yieldMain();try{const input=await looseShapefileContent(group);const rows=flattenGeoJson(input.value),headers=Object.keys(rows[0]||{}).filter(k=>!['_feature','geometry'].includes(k));parsed.push({file:input.name,sheet:null,rows,headers,hasGeometry:true,type:'geojson',engine:input.engine,diagnostic:input.diagnostic});if(!group.files.prj)warnings.push(`${input.name} : aucun .prj fourni ; projection détectée automatiquement.`);}catch(error){invalid.push({file:`${group.base}.shp`,message:error.message});}}
  for(const file of list){
    if(consumed.has(file))continue;
    await yieldMain();
    try{
      const ext=extensionOf(file.name);let sources=[];
      if(ext==='.csv'){const sets=csvRows(await readImportText(file));sources=sets.map(s=>({file:file.name,type:'csv',...s,hasGeometry:false,engine:'PapaParse'}));}
      else if(['.xlsx','.xls'].includes(ext)){const sets=await spreadsheetRows(await file.arrayBuffer());sources=sets.map(s=>({file:file.name,type:'sheet',...s,hasGeometry:false,engine:'SheetJS'}));}
      else if(['.json','.geojson'].includes(ext)){const value=parseJsonText(await readImportText(file),file.name),rows=flattenGeoJson(value);sources=[{file:file.name,type:'geojson',sheet:null,rows,headers:Object.keys(rows[0]||{}).filter(k=>!['_feature','geometry'].includes(k)),hasGeometry:rows.some(r=>r.geometry),engine:'JSON'}];}
      else if(ext==='.xml'){const text=await readImportText(file);if(isTaskDataXml(text))sources=[isoxmlSource(file.name,text,state,warnings)];else{const sets=xmlRows(text);sources=sets.map(s=>({file:file.name,type:'xml',...s,hasGeometry:false,engine:'DOMParser'}));}}
      else if(ext==='.kml'||ext==='.kmz'){const value=await kmlContent(file,ext),rows=flattenGeoJson(value);sources=[{file:file.name,type:'geojson',sheet:null,rows,headers:Object.keys(rows[0]||{}).filter(k=>!['_feature','geometry'].includes(k)),hasGeometry:true,engine:'KML'}];}
      else if(ext==='.zip'){const inputs=await zipContent(file);for(const input of inputs){if(input.type==='isoxml')sources.push(isoxmlSource(`${file.name}/${input.name}`,input.value,state,warnings));else if(input.type==='csv'){const sets=csvRows(input.value);sources.push(...sets.map(s=>({file:`${file.name}/${input.name}`,type:'csv',...s,hasGeometry:false,engine:'PapaParse'})));}else{const rows=flattenGeoJson(input.value);sources.push({file:`${file.name}/${input.name}`,type:'geojson',sheet:null,rows,headers:Object.keys(rows[0]||{}).filter(k=>!['_feature','geometry'].includes(k)),hasGeometry:true,engine:input.engine,diagnostic:input.diagnostic});}}}
      else throw new Error(`Format ${ext||'sans extension'} non pris en charge.`);
      parsed.push(...sources);
    }catch(error){invalid.push({file:file.name,message:error.message});}
  }

  // n° 115 : export telepac reconnu d'après les colonnes ; PACAGE retiré avant toute autre étape.
  for(const source of parsed)if(isTelepacHeaders(source.headers)){source.rows=telepacRows(source.rows,source.headers);source.headers=telepacHeaders(source.headers);source.telepac=true;}
  // n° 124 : historique d'un autre logiciel ; seules les lignes d'intervention comptent, jamais de parcelle créée.
  const history=isHistoryMapping(mapping),all=normalizeSources(parsed,mapping),normalized=history?all.filter(row=>row.type):all;const parcelCandidates=normalized.filter(row=>row.nom&&!row.type);
  const validParcels=parcelCandidates.filter(row=>!validateParcel(row).length);for(const row of parcelCandidates){const errors=validateParcel(row);if(errors.length)warnings.push(`Ligne « ${row.nom} » ignorée : ${errors.join(', ')}.`);}const probableInterventions=normalized.filter(row=>row.type&&(row.date||row.product));
  const invalidGeometry=normalized.filter(row=>row.geometry&&validateGeometry(row.geometry).length).length;
  if(history)warnings.push(...historyWarnings(normalized,state,all.length-normalized.length));
  const hc=history?historyCounts(normalized,state):null;
  parsed.forEach(source=>{
    if(!source.rows.length||source.prenormalized||history)return;const sample=source.rows[0],h=source.headers||Object.keys(sample||{}),missing=[];
    if(valueFromRow(sample,'name',h,mapping)===undefined)missing.push('nom (NOM_PARCEL)');
    if(valueFromRow(sample,'surfaceHa',h,mapping)===undefined)missing.push('surface (SURFACE)');
    if(source.hasGeometry&&valueFromRow(sample,'sourceId',h,mapping)===undefined)missing.push('identifiant (GUID_PARC)');
    if(missing.length)warnings.push(`${source.file}${source.sheet?` / ${source.sheet}`:''} : champs utiles absents : ${missing.join(', ')}.`);
  });
  if(parsed.length&&!history&&!parcelCandidates.length&&!parsed.every(s=>s.prenormalized)){const keys=[...new Set(parsed.flatMap(s=>s.headers))].slice(0,40);warnings.unshift(`Aucune parcelle nommée détectée. Utilisez la correspondance manuelle des colonnes. Champs reçus : ${keys.join(', ')||'aucun'}.`);}
  const classification=classifyRows(validParcels,state);
  const surface=validParcels.reduce((sum,row)=>sum+(row.surfaceHa||0),0);
  return{
    engineBuild:IMPORT_ENGINE_BUILD,mapping,history,suggestedMapping:suggestMapping(parsed.flatMap(s=>s.headers||[]),mapping),sources:parsed.map(s=>({file:s.file,sheet:s.sheet,rows:s.rows.length,type:s.type,hasGeometry:s.hasGeometry,headers:s.headers,engine:s.engine,diagnostic:s.diagnostic,telepac:Boolean(s.telepac)})),
    telepac:parsed.some(s=>s.telepac)?{comparison:telepacComparison(state?.parcelles,normalized.filter(row=>row.nom&&!row.type))}:null,
    herdLike:herdLikeSources(parsed),rows:normalized,durationMs:Math.round((performance?.now?.()??Date.now())-started),summary:{parcels:validParcels.length,interventions:probableInterventions.length,surface,cultures:[...new Set(validParcels.map(r=>r.culture).filter(Boolean))],communes:[...new Set(validParcels.map(r=>r.commune).filter(Boolean))],geometryValid:normalized.filter(r=>r.geometry&&!validateGeometry(r.geometry).length).length,geometryInvalid:invalidGeometry,ignored:normalized.filter(r=>!r.nom&&!r.type).length,...classification,...(hc?{historyNew:hc.fresh,historyDuplicates:hc.dup,historyMissing:[...hc.missing.values()].reduce((a,b)=>a+b,0),historyUndated:hc.undated}:{})},warnings,invalid
  };
}

export function previewNeedsMapping(preview){if(preview.history)return preview.sources.length>0&&!preview.mapping?.confirmed;return preview.sources.length>0&&preview.summary.parcels===0&&preview.sources.some(s=>s.headers?.length);}

// n° 124 — Reprise d'un historique de travaux (Mes Parcelles, Smag, Geofolia ou autre tableur exporté en CSV/XLSX).
export const isHistoryMapping=mapping=>Boolean(mapping?.historyOnly);
export const PARCEL_MAPPING_FIELDS=Object.freeze([['name','Nom de parcelle'],['sourceId','Identifiant source'],['surfaceHa','Surface'],['culture','Culture'],['commune','Commune'],['ilot','Îlot']]);
export const WORK_MAPPING_FIELDS=Object.freeze([['date','Date'],['type','Type d’intervention'],['product','Produit'],['dose','Dose'],['doseUnit','Unité'],['workSurface','Surface travaillée'],['workId','N° d’intervention']]);
/** Colonne reconnue pour chaque champ (choix manuel d'abord, sinon alias) : pré-remplit l'écran de correspondance. */
export function suggestMapping(headers=[],mapping={}){
  const list=[...new Set(headers)],out={};
  for(const [key] of [...PARCEL_MAPPING_FIELDS,...WORK_MAPPING_FIELDS]){const found=findField(list,key,mapping);if(found)out[key]=found;}
  // Historique : la surface de parcelle n'est pas proposée, une colonne « Surface » est la surface travaillée.
  if(isHistoryMapping(mapping)&&!out.workSurface&&out.surfaceHa){out.workSurface=out.surfaceHa;delete out.surfaceHa;}
  return out;
}
/** Champs obligatoires de la correspondance : nom de parcelle, et pour un historique date et type. */
export function mappingErrors(mapping={},{history=false}={}){
  const missing=[];if(!mapping.name)missing.push('le nom de parcelle');
  if(history){if(!mapping.date)missing.push('la date');if(!mapping.type)missing.push('le type d’intervention');}
  return missing.length?`Associez ${missing.join(', ').replace(/, ([^,]*)$/,' et $1')}.`:'';
}
// Empreinte stable d'une ligne de travail importée (FNV-1a) : le ré-import du même fichier ne crée pas de doublon.
// Avec un n° d'intervention, la clé garde la parcelle, la date et le produit : une intervention exportée en une ligne par parcelle et par produit reste entière, et une numérotation reprise à 1 l'année suivante ne se confond pas.
function fnv(text){let h=0x811c9dc5;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');}
export function workRowSourceId(row,parcelId,date){
  const ext=String(row.workId||'').trim();
  return ext?`hist:id:${normalize(ext).slice(0,80)}:${fnv([parcelId,date,normalize(row.product)].join('|'))}`:`hist:${fnv([parcelId,date,normalize(row.type),normalize(row.product),String(row.dose??'').replace(',','.').trim(),normalize(row.doseUnit)].join('|'))}`;
}
// Historique : la parcelle est retrouvée par son nom (et sa commune si la colonne existe), jamais par l'identifiant de la ligne.
const historyParcel=(row,parcels)=>parcelMatch({nom:row.nom,commune:row.commune,sourceId:null},parcels);
// Compteurs d'un historique : travaux à créer, déjà importés, sans parcelle du même nom, sans date lisible.
function historyCounts(rows,state){
  const parcels=state?.parcelles||[],missing=new Map();let fresh=0,dup=0,undated=0;
  const existing=new Set((state?.interventions||[]).filter(i=>!i.deletedAt&&String(i.sourceId||'').startsWith('hist:')).map(i=>i.sourceId));
  for(const row of rows){
    const parcel=historyParcel(row,parcels),date=parseImportDate(row.date);
    if(!date){undated++;continue;}
    if(!parcel){const n=row.nom||'(sans nom)';missing.set(n,(missing.get(n)||0)+1);continue;}
    if(existing.has(workRowSourceId(row,parcel.id,date)))dup++;else fresh++;
  }
  return{fresh,dup,undated,missing};
}
function historyWarnings(rows,state,ignored){
  const out=[],{dup,undated,missing}=historyCounts(rows,state);
  if(ignored)out.push(`${ignored} ligne(s) sans type d’intervention ignorée(s).`);
  if(undated)out.push(`${undated} ligne(s) sans date lisible : elles seront ignorées.`);
  if(missing.size)out.push(`${[...missing.values()].reduce((a,b)=>a+b,0)} intervention(s) sans parcelle du même nom dans Parcelles (${[...missing.keys()].slice(0,8).join(', ')}${missing.size>8?'…':''}) : elles seront ignorées. Importez d’abord vos parcelles ou renommez-les.`);
  if(dup)out.push(`${dup} intervention(s) déjà importée(s) : elles ne seront pas recréées.`);
  return out;
}
export function mappingOptions(preview){return[...new Set(preview.sources.flatMap(s=>s.headers||[]))].sort((a,b)=>a.localeCompare(b,'fr'));}

// Recouvrement réel des surfaces (parcelles concaves comprises) : géométries égales, ou au moins la moitié
// de la plus petite commune à l'autre, mesurée sur une grille de points. Deux voisines qui partagent
// seulement leur limite (découpe oblique ou en diagonale) ne se recouvrent pas.
function geometriesOverlap(a,b){
  if(JSON.stringify(a.coordinates)===JSON.stringify(b.coordinates))return true;
  const ba=geometryBbox(a),bb=geometryBbox(b);
  if(!ba||!bb)return true;
  const x0=Math.max(ba[0],bb[0]),y0=Math.max(ba[1],bb[1]),x1=Math.min(ba[2],bb[2]),y1=Math.min(ba[3],bb[3]);
  if(x1<=x0||y1<=y0)return false;
  const count=(box,test)=>{let n=0;const N=40;for(let i=0;i<N;i++)for(let j=0;j<N;j++){const x=box[0]+(box[2]-box[0])*(i+0.5)/N,y=box[1]+(box[3]-box[1])*(j+0.5)/N;if(test(x,y))n++;}return n;};
  // Surfaces estimées dans l'unité de l'emprise de chacune, puis surface commune sur l'emprise commune.
  const boxArea=box=>(box[2]-box[0])*(box[3]-box[1]),N2=1600;
  const areaA=count(ba,(x,y)=>pointInGeometry(x,y,a))/N2*boxArea(ba);
  const areaB=count(bb,(x,y)=>pointInGeometry(x,y,b))/N2*boxArea(bb);
  const common=count([x0,y0,x1,y1],(x,y)=>pointInGeometry(x,y,a)&&pointInGeometry(x,y,b))/N2*boxArea([x0,y0,x1,y1]);
  const smaller=Math.min(areaA,areaB);
  return smaller>0&&common>=0.5*smaller;
}

function parcelMatch(row,parcels){
  const active=parcels.filter(item=>!item.deletedAt);
  if(row.sourceId){
    let byId=active.filter(item=>item.sourceId===row.sourceId);
    // Les numéros telepac îlot.parcelle ne sont pas stables d'une campagne à l'autre (renumérotation
    // après découpe) : le rapprochement par identifiant exige que les géométries se recouvrent.
    if(byId.length&&String(row.sourceId).startsWith('telepac:')&&row.geometry){
      byId=byId.filter(item=>!item.geometry||geometriesOverlap(row.geometry,item.geometry));
      if(!byId.length)return null;
    }
    if(byId.length)return byId.length===1?byId[0]:null;
  }
  // Homonymous parcels are distinct when their source identifiers differ.
  // A label-only match is safe only when it identifies exactly one candidate.
  const byLabel=active.filter(item=>(!row.sourceId||!item.sourceId)&&normalize(item.nom)===normalize(row.nom)&&(!row.commune||normalize(item.commune)===normalize(row.commune)));
  return byLabel.length===1?byLabel[0]:null;
}

export async function applyImport(preview,store,strategy='merge'){
  const before=store.snapshot();const next=clone(before);const timestamp=Date.now();const sessionId=uid('import_session');const rollbackBackupId=`preimport_${sessionId}`;let created=0,updated=0,skipped=0,interventions=0;const ops=[];
  await store.storage.backupPut({id:rollbackBackupId,workspaceId:store.workspaceId||'local',period:'preimport',createdAt:timestamp,state:before});
  const history=Boolean(preview.history),parcelsRows=history?[]:preview.rows.filter(row=>row.nom&&!row.type),workRows=preview.rows.filter(row=>row.type&&(row.date||row.product));
  const knownWorks=new Set(next.interventions.filter(i=>!i.deletedAt&&String(i.sourceId||'').startsWith('hist:')).map(i=>i.sourceId));
  const dynamicParcels=next.parcelles;
  for(const row of parcelsRows){
    const errors=validateParcel(row);if(errors.length){skipped++;continue;}
    const match=parcelMatch(row,dynamicParcels);
    if(match&&strategy==='ignore'){skipped++;continue;}
    const sourceId=match&&strategy==='new'?`${row.sourceId||normalize(row.nom)}_${uid('import').slice(-6)}`:row.sourceId;
    let entity={nom:row.nom,sourceId,surfaceHa:row.surfaceHa,culture:row.culture,commune:row.commune,ilot:row.ilot,exploitant:row.exploitant,status:row.status||match?.status||'À jour',geometry:row.geometry,source:'import',importedAt:timestamp,ownershipType:match?.ownershipType||'own',clientId:match?.clientId||null,notes:match?.notes||'',favorite:match?.favorite||false};
    if(row.pacCode)entity.rpgCodeCulture=row.pacCode;if(row.declaredSurfaceHa!==null&&row.declaredSurfaceHa!==undefined)entity.declaredSurfaceHa=row.declaredSurfaceHa;
    if(match&&strategy!=='new'){
      if(strategy==='merge'){
        const preserved={...match};for(const [key,value] of Object.entries(entity)){if(value!==null&&value!==undefined&&value!=='')preserved[key]=value;}entity=preserved;
      }
      entity=normalizeEntity('parcelles',{...entity,id:match.id},match);const idx=dynamicParcels.findIndex(p=>p.id===match.id);dynamicParcels[idx]=entity;updated++;ops.push({entity:'parcelles',entityId:entity.id,action:'update',payload:clone(entity)});
    }else{
      entity=normalizeEntity('parcelles',entity);dynamicParcels.push(entity);created++;ops.push({entity:'parcelles',entityId:entity.id,action:'create',payload:clone(entity)});
    }
  }
  // Resolve against all staged parcels, using the same unambiguous match as the preview.
  for(const row of workRows){
    const parcel=row.isoxml?dynamicParcels.find(p=>!p.deletedAt&&(row.parcelId?p.id===row.parcelId:p.sourceId===row.parcelSourceId)):history?historyParcel(row,dynamicParcels):parcelMatch(row,dynamicParcels);if(!parcel){skipped++;continue;}
    if(row.isoxml&&next.interventions.some(i=>!i.deletedAt&&i.source==='isoxml'&&i.sourceId===row.sourceId)){skipped++;continue;}
    const date=parseImportDate(row.date);if(!date){skipped++;continue;}
    // Dédoublonnage source/sourceId des lignes de tableur : même parcelle, date, type, produit et dose.
    const sourceId=row.isoxml?null:workRowSourceId(row,parcel.id,date);if(sourceId&&knownWorks.has(sourceId)){skipped++;continue;}
    const surfaceWorked=row.isoxml?undefined:row.workSurfaceHa;
    const raw={parcelId:parcel.id,date,type:row.type,product:row.product,dose:row.dose,doseUnit:row.doseUnit,cost:row.cost??0,campaignId:campaignFor(date),source:'import',status:'Terminé',...(sourceId?{sourceId,importSessionId:sessionId}:{}),...(surfaceWorked!==undefined&&surfaceWorked!==null?{surfaceWorked}:{}),...(row.isoxml?isoxmlInterventionFields(row):{})};
    if(validateIntervention(raw).length){skipped++;continue;}
    const work=normalizeEntity('interventions',raw);next.interventions.push(work);ops.push({entity:'interventions',entityId:work.id,action:'create',payload:clone(work)});interventions++;if(sourceId)knownWorks.add(sourceId);
  }
  const session=normalizeEntity('importSessions',{id:sessionId,fileNames:preview.sources.map(s=>s.file),created,updated,skipped,interventions,surface:preview.summary.surface,engineBuild:preview.engineBuild,strategy,rollbackBackupId,source:'local',...(history?{kind:'history',preset:String(preview.mapping?.preset||'').slice(0,40)}:{})});
  next.importSessions.push(session);next.metadata.lastImportAt=timestamp;
  await store.replaceState(next,`Import atomique terminé : ${created} ${(created)>1?'créations':'création'}, ${updated} ${(updated)>1?'mises':'mise'} à jour, ${interventions} ${(interventions)>1?'travaux':'travail'}.`,{kind:'import'});
  // replaceState ne met rien en file : chaque fiche importée part vers l’espace cloud (store.queue ne fait rien hors synchronisation).
  if(ops.length&&typeof store.mutate==='function')await store.mutate(`Import : ${ops.length} fiche${ops.length>1?'s':''} à synchroniser.`,()=>{for(const op of ops)store.queue(op);},{queue:false,log:false,kind:'import',entity:'state',action:'restore',bypassPermissions:true});
  return{created,updated,skipped,interventions,sessionId:session.id};
}

export async function rollbackImportSession(store,sessionId){
  const session=store.get('importSessions',sessionId,{includeDeleted:true});
  if(!session?.rollbackBackupId)throw new Error('Aucun point de restauration n’est disponible pour cet import.');
  const backup=await store.storage.backupGet(session.rollbackBackupId);
  if(!backup?.state)throw new Error('Le point de restauration de cet import a expiré.');
  await store.replaceState(backup.state,'Import annulé : état antérieur restauré.',{kind:'import-rollback'});
  await store.storage.backupDelete(session.rollbackBackupId);
  return true;
}

export async function makeBackup(state){
  const data=clone(state);const payload={format:'parcelles-backup-json',formatVersion:APP_VERSION,buildId:BUILD_ID,createdAt:Date.now(),application:'Parcelles',counts:ENTITY_TYPES.reduce((acc,type)=>{acc[type]=data[type]?.filter(x=>!x.deletedAt).length||0;return acc;},{}),data};payload.checksum=await checksum(payload.data);return payload;
}
// Une sauvegarde écrite par une version plus récente serait rétrogradée par migrateData : refus avant toute lecture.
function assertBackupNotNewer(formatVersion,data){
  const version=Math.max(Number(formatVersion)||0,storedSchemaVersion(data)||0);
  if(version>APP_VERSION)throw newerSchemaError(version,`Cette sauvegarde vient d’une version plus récente de Parcelles (format v${version}, cette application lit jusqu’au v${APP_VERSION}). Mettez à jour l’application avant de la restaurer.`);
}
export async function validateBackup(raw){
  if(!raw||!['parcelles-backup-json','parcelles-backup'].includes(raw.format)||!raw.data)throw new Error('Ce fichier n’est pas une sauvegarde Parcelles valide.');
  const validChecksum=!raw.checksum||raw.checksum===await checksum(raw.data);if(!validChecksum)throw new Error('La somme de contrôle ne correspond pas : le fichier peut être altéré.');
  assertBackupNotNewer(raw.formatVersion,raw.data);
  return{data:migrateData(raw.data),meta:{createdAt:raw.createdAt,counts:raw.counts||{},formatVersion:raw.formatVersion,validChecksum,complete:false}};
}

export async function createCompleteBackup(store){
  const state=store.snapshot(),stateText=JSON.stringify(state,null,2),stateChecksum=await checksum(state);const entries=[];
  const attachments=[];
  for(const type of ['photos','documents']){
    for(const item of state[type]||[]){
      const blob=await attachmentBlob(store,item.id);if(!blob)continue;
      const ext=(item.name||'').match(/\.[a-z0-9]{1,8}$/i)?.[0]||'';const path=`attachments/${item.id}${ext}`;
      entries.push({name:path,data:blob});
      attachments.push({id:item.id,type,path,name:item.name||'',mimeType:item.mimeType||blob.type||'',size:blob.size,checksum:await checksumBlob(blob)});
    }
  }
  // n° 138 : dossier lisible/ (CSV, GeoJSON, xlsx si SheetJS est chargé, LISEZMOI) ; ignoré à la restauration.
  const createdAt=Date.now(),readable=readableEntries(state,{createdAt,xlsx:await loadVendor('xlsx').catch(()=>null)});entries.push(...readable);
  const manifest={format:'parcelles-backup-complete',formatVersion:APP_VERSION,buildId:BUILD_ID,createdAt,stateChecksum,attachments,readable:readable.map(entry=>entry.name),counts:{parcelles:state.parcelles.filter(x=>!x.deletedAt).length,interventions:state.interventions.filter(x=>!x.deletedAt).length,photos:state.photos.filter(x=>!x.deletedAt).length,documents:state.documents.filter(x=>!x.deletedAt).length}};
  entries.unshift({name:'manifest.json',data:JSON.stringify(manifest,null,2)},{name:'state.json',data:stateText});
  return{blob:await createZip(entries),manifest};
}

export async function parseCompleteBackup(file){
  const entries=await readZipEntries(file),byName=new Map(entries.map(entry=>[entry.name,entry]));const manifestEntry=byName.get('manifest.json'),stateEntry=byName.get('state.json');
  if(!manifestEntry||!stateEntry)throw new Error('Sauvegarde ZIP incomplète : manifest.json ou state.json absent.');
  const manifest=parseJsonText(await manifestEntry.text(),null,'Sauvegarde ZIP illisible : fichier interne abîmé.');if(manifest.format!=='parcelles-backup-complete')throw new Error('Format de sauvegarde ZIP non reconnu.');
  const rawState=parseJsonText(await stateEntry.text(),null,'Sauvegarde ZIP illisible : fichier interne abîmé.');if(manifest.stateChecksum&&manifest.stateChecksum!==await checksum(rawState))throw new Error('L’état de la sauvegarde a échoué au contrôle d’intégrité.');
  assertBackupNotNewer(manifest.formatVersion,rawState);
  const blobs=[];const missing=[];const invalid=[];
  for(const meta of manifest.attachments||[]){
    const entry=byName.get(meta.path);if(!entry){missing.push(meta.path);continue;}
    const blob=await entry.blob(meta.mimeType||'application/octet-stream');
    if(meta.size!==undefined&&Number(meta.size)!==blob.size)invalid.push(`${meta.path} (taille)`);
    if(meta.checksum&&meta.checksum!==await checksumBlob(blob))invalid.push(`${meta.path} (checksum)`);
    blobs.push({meta,blob});
  }
  if(missing.length||invalid.length)throw new Error(`Sauvegarde incomplète ou altérée${missing.length?` — manquants : ${missing.join(', ')}`:''}${invalid.length?` — invalides : ${invalid.join(', ')}`:''}`);
  return{data:migrateData(rawState),blobs,meta:{...manifest,complete:true,verified:true,verifiedAt:Date.now()}};
}

export async function verifyCompleteBackupBlob(blob){
  const file=blob instanceof File?blob:new File([blob],'parcelles-backup.zip',{type:'application/zip'});
  const parsed=await parseCompleteBackup(file);
  return {ok:true,counts:parsed.meta.counts||{},attachments:parsed.meta.attachments?.length||0,stateChecksum:parsed.meta.stateChecksum,verifiedAt:parsed.meta.verifiedAt};
}

export async function restoreCompleteBackup(parsed,store){
  await store.replaceState(parsed.data,'Sauvegarde complète restaurée.',{kind:'restore'});
  for(const item of parsed.blobs||[])await store.storage.blobPut(item.meta.id,item.blob);
}

export function exportCsv(state){
  const parcels=new Map(state.parcelles.filter(i=>!i.deletedAt).map(i=>[i.id,i]));
  const rows=state.interventions.filter(i=>!i.deletedAt).map(item=>({date:item.date,statut:item.status||'',campagne:item.campaignId,type:item.type,parcelle:parcels.get(item.parcelId)?.nom||'Parcelle supprimée',culture:item.culture||parcels.get(item.parcelId)?.culture||'',produit:item.product||'',dose:item.dose??'',unite:item.doseUnit||'',surface:item.surfaceWorked??'',cout:item.cost??0,operateur:item.operator||'',materiel:item.equipmentId||'',note:item.note||''}));
  const headers=Object.keys(rows[0]||{date:'',statut:'',campagne:'',type:'',parcelle:'',culture:'',produit:'',dose:'',unite:'',surface:'',cout:'',operateur:'',materiel:'',note:''});const quote=v=>`"${csvFormulaSafe(v).replaceAll('"','""')}"`;return[headers.map(quote).join(';'),...rows.map(row=>headers.map(k=>quote(row[k])).join(';'))].join('\n');
}
export function exportParcelsCsv(state){
  const clients=new Map(state.clients.filter(i=>!i.deletedAt).map(i=>[i.id,i]));const rows=state.parcelles.filter(i=>!i.deletedAt).map(p=>({nom:p.nom,surface_ha:p.surfaceHa??'',culture:p.culture||'',commune:p.commune||'',ilot:p.ilot||'',statut:p.status||'',type:p.ownershipType||'own',client:clients.get(p.clientId)?.name||'',source_id:p.sourceId||''}));const headers=Object.keys(rows[0]||{nom:'',surface_ha:'',culture:'',commune:'',ilot:'',statut:'',type:'',client:'',source_id:''});const q=v=>`"${csvFormulaSafe(v).replaceAll('"','""')}"`;return[headers.map(q).join(';'),...rows.map(r=>headers.map(k=>q(r[k])).join(';'))].join('\n');
}
export function exportGeoJson(state){return JSON.stringify({type:'FeatureCollection',features:state.parcelles.filter(i=>!i.deletedAt&&i.geometry).map(item=>({type:'Feature',geometry:item.geometry,properties:{id:item.id,sourceId:item.sourceId,nom:item.nom,surfaceHa:item.surfaceHa,culture:item.culture,commune:item.commune,ilot:item.ilot,status:item.status,ownershipType:item.ownershipType}}))},null,2);}

export function importPreviewHtml(preview){
  const s=preview.summary,sample=preview.rows.slice(0,10),changed=(s.duplicateDetails||[]).filter(x=>['culture','surfaceHa','commune','ilot'].some(k=>JSON.stringify(x.match?.[k]??null)!==JSON.stringify(x.row?.[k]??null))).slice(0,8);
  const diffs=changed.length?`<details class="notice info"><summary>Voir ${changed.length} ${(changed.length)>1?'différences':'différence'} ${(changed.length)>1?'détectées':'détectée'}</summary>${changed.map(x=>{const pairs=[];for(const [k,label] of [['culture','Culture'],['surfaceHa','Surface'],['commune','Commune'],['ilot','Îlot']]){if(JSON.stringify(x.match?.[k]??null)!==JSON.stringify(x.row?.[k]??null))pairs.push(`${label} : ${escapeHtml(x.match?.[k]??'—')} → ${escapeHtml(x.row?.[k]??'—')}`);}return`<div style="margin-top:8px"><strong>${escapeHtml(x.row.nom||x.match?.nom||'Parcelle')}</strong><br><small>${pairs.join('<br>')}</small></div>`;}).join('')}</details>`:'';
  // n° 124 : en historique, compteurs de travaux et tableau date / type / parcelle / produit / surface travaillée.
  const ha=v=>v!=null&&Number.isFinite(Number(v))?`${Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2})} ha`:'—';
  const historySummary=preview.history?`<div class="preview-summary"><div class="preview-stat"><strong>${s.historyNew??0}</strong><small>travaux à créer</small></div><div class="preview-stat"><strong>${s.historyDuplicates??0}</strong><small>déjà importés</small></div><div class="preview-stat"><strong>${s.historyMissing??0}</strong><small>sans parcelle</small></div><div class="preview-stat"><strong>${s.historyUndated??0}</strong><small>sans date</small></div></div>`:'';
  const historyTable=preview.history?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Parcelle</th><th>Produit</th><th>Surface travaillée</th></tr></thead><tbody>${sample.map(row=>html`<tr><td>${row.date??'—'}</td><td>${row.type||'—'}</td><td>${row.nom||'—'}</td><td>${row.product||'—'}</td><td>${ha(row.workSurfaceHa)}</td></tr>`).join('')}</tbody></table></div>`:'';
  // Liste d'animaux reconnue (numéro national, sexe, race…) : elle se traite dans l'import du troupeau.
  const herdHint=preview.herdLike?`<div class="notice info"><p>Ce fichier ressemble à une liste d’animaux (${preview.herdLike}). Il se traite dans l’import du troupeau, qui crée, met à jour et sort les animaux.</p><button type="button" class="button secondary" data-action="open-herd-import">Importer dans le troupeau</button></div>`:'';
  return`${herdHint}${telepacPreviewHtml(preview.telepac)}${preview.history?historySummary:`<div class="preview-summary"><div class="preview-stat"><strong>${s.parcels}</strong><small>${s.parcels>1?'parcelles':'parcelle'}</small></div><div class="preview-stat"><strong>${s.surface.toLocaleString('fr-FR',{maximumFractionDigits:2})} ha</strong><small>surface</small></div><div class="preview-stat"><strong>${s.newRows}</strong><small>${s.newRows>1?'nouvelles':'nouvelle'}</small></div><div class="preview-stat"><strong>${s.changed}</strong><small>${s.changed>1?'modifiées':'modifiée'}</small></div><div class="preview-stat"><strong>${s.interventions}</strong><small>travaux</small></div><div class="preview-stat"><strong>${s.geometryValid}</strong><small>géométries valides</small></div></div>`}${diffs}${preview.invalid.length?`<div class="notice danger">${preview.invalid.map(i=>`${escapeHtml(i.file)} : ${escapeHtml(i.message)}`).join('<br>')}</div>`:''}${preview.warnings.length?`<details class="notice warning"><summary>${preview.warnings.length} ${(preview.warnings.length)>1?'avertissements':'avertissement'}</summary>${preview.warnings.map(escapeHtml).join('<br>')}</details>`:''}<p class="form-note">Moteur ${escapeHtml(preview.engineBuild)} · analyse ${preview.durationMs??'—'} ms · ${preview.sources.map(s=>`${escapeHtml(s.file)}${s.sheet?` / ${escapeHtml(s.sheet)}`:''} (${s.rows})${s.engine?` · ${escapeHtml(s.engine)}`:''}`).join('<br>')}</p>${preview.history?historyTable:`<div class="table-wrap"><table><thead><tr><th>Nom / travail</th><th>Culture</th><th>Surface</th><th>Commune</th><th>Géométrie</th></tr></thead><tbody>${sample.map(row=>html`<tr><td>${row.nom||(row.parcelName?`${row.type} · ${row.parcelName}${row.date?` · ${row.date}`:''}`:row.type)||'—'}</td><td>${row.culture||'—'}</td><td>${row.surfaceHa!=null&&Number.isFinite(Number(row.surfaceHa))?`${Number(row.surfaceHa).toLocaleString('fr-FR',{maximumFractionDigits:2})} ha`:'—'}</td><td>${row.commune||'—'}</td><td>${row.geometry?'Oui':'—'}</td></tr>`).join('')}</tbody></table></div>`}`;
}

// Yield imports reuse the proven SHP reader without creating parcel records.
export async function readYieldShapefile(files){
  const groups=groupLooseShapefiles(files);
  if(groups.length!==1||Object.keys(groups[0].files).length!==files.length)throw new Error('Sélectionnez un seul jeu SHP (.shp, .dbf, .prj et fichiers associés).');
  if(!groups[0].files.prj)throw new Error('Le fichier .prj est obligatoire pour localiser les points de rendement.');
  const parts=groups[0].files,prj=await parts.prj.text();
  if(!(/(?:2154|LAMBERT[_ -]?93|RGF_1993_LAMBERT)/i.test(prj)||(!/PROJCS/i.test(prj)&&/WGS[ _]?84|WGS_1984/i.test(prj))))throw new Error('Projection rendement non validée : utilisez WGS84 ou Lambert-93.');
  if(!parts.shp||!parts.dbf)throw new Error('Fichiers .shp et .dbf obligatoires.');
  const shp=await parts.shp.arrayBuffer(),dbf=await parts.dbf.arrayBuffer();
  if(shp.byteLength<100||dbf.byteLength<33)throw new Error('SHP ou DBF tronqué.');
  const sv=new DataView(shp),dv=new DataView(dbf);let count=0;
  if(sv.getInt32(0)!==9994||sv.getInt32(24)*2!==shp.byteLength||sv.getInt32(32,true)!==1)throw new Error('SHP invalide : seuls les points 2D (type 1) sont validés.');
  for(let offset=100;offset<shp.byteLength;offset+=28){if(offset+28>shp.byteLength||sv.getInt32(offset+4)!==10||sv.getInt32(offset+8,true)!==1)throw new Error('Enregistrement SHP invalide ou point vide.');count++;}
  const rows=dv.getUint32(4,true),header=dv.getUint16(8,true),length=dv.getUint16(10,true);
  if(rows!==count||header<33||length<2||header+rows*length>dbf.byteLength)throw new Error('SHP et DBF incomplets ou nombres de points différents.');
  for(let i=0;i<rows;i++)if(dv.getUint8(header+i*length)===42)throw new Error('DBF contenant des lignes supprimées : réexportez le jeu complet pour éviter un décalage des mesures.');
  const input=await parseShapefileParts({name:parts.shp.name,shp,dbf,prj,cpg:parts.cpg?await parts.cpg.text():''});
  return flattenGeoJson(input.value).map(row=>({properties:row._feature?.properties||Object.fromEntries(Object.entries(row).filter(([key])=>!['_feature','geometry'].includes(key))),geometry:row.geometry}));
}
