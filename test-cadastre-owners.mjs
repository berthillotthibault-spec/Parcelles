// 10.44 : propriétaires personnes morales (fichier DGFiP), lus dans une archive ZIP par plages d'octets.
// Archive et lignes fictives construites ici (aucune donnée réelle) ; le format suit le CSV DGFiP 2026.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import zlib from 'node:zlib';
import {departmentOf,departmentFileSuffix,latestParcelArchives,readEndOfCentralDirectory,readCentralDirectory,findDepartmentEntry,localDataStart,rowIdu,createIndexBuilder,ownersFor,sirenUrl,codeLabel,relayZipUrl,lookupOwners,PM_ARCHIVE_PREFIX,PM_DATASET_API} from './cadastre-owners.js';

const HEADER='Département;Code Direction;Code Commune;Nom de la commune;Préfixe;Section;N° plan;N° voirie;Indice de répétition;Code voie MAJIC;Code voie Rivoli;Nature voie;Nom voie;Contenance;SUF;Nature culture;Contenance;Code droit - par;N° Majic - par;N° SIREN - par;Groupe personne - par;Forme juridique - par;Forme juridique abrégée - par;Dénomination - par';
const row=({dep='01',commune='004',prefix='',section=' E',plan='0972',right='P - Propriétaire',siren='210100046',group='4 - Commune',form='COM',name='COMMUNE FICTIVE'})=>
  [dep,'0',commune,'COMMUNE FICTIVE',prefix,section,plan,'','','00010','B010','','LIEU-DIT','910','','T - Terres','910',right,'PBB000',siren,group,'9900',form,name].join(';');

function zip(files){
  const locals=[],central=[];let offset=0;
  for(const [name,text] of files){
    const data=Buffer.from(text,'utf8'),comp=zlib.deflateRawSync(data),nameBuf=Buffer.from(name,'utf8');
    const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(8,8);lh.writeUInt32LE(comp.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(nameBuf.length,26);lh.writeUInt16LE(3,28);
    const extra=Buffer.from([0,0,0]);
    const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(8,10);ch.writeUInt32LE(comp.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(nameBuf.length,28);ch.writeUInt32LE(offset,42);
    locals.push(lh,nameBuf,extra,comp);central.push(ch,nameBuf);offset+=30+nameBuf.length+3+comp.length;
  }
  const cd=Buffer.concat(central),eocd=Buffer.alloc(22);eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(files.length,8);eocd.writeUInt16LE(files.length,10);eocd.writeUInt32LE(cd.length,12);eocd.writeUInt32LE(offset,16);
  return new Uint8Array(Buffer.concat([...locals,cd,eocd]));
}

test('départements : métropole, Corse, outre-mer', () => {
  assert.equal(departmentOf('010040000E0972'),'01');
  assert.equal(departmentOf('2A004000CL0405'),'2A');
  assert.equal(departmentOf('97101000CK0011'),'971');
  assert.equal(departmentOf('xx'),'');
  assert.deepEqual(['01','2A','971'].map(departmentFileSuffix),['010','2A0','971']);
});

test('IDU d’une ligne identique à celui de l’IGN (préfixe, section sur une lettre)', () => {
  const fields=line=>line.split(';');
  assert.equal(rowIdu(fields(row({}))),'010040000E0972');
  assert.equal(rowIdu(fields(row({commune:'165',prefix:'003',section:' A',plan:'0579'}))),'011650030A0579');
  assert.equal(rowIdu(fields(row({dep:'2A',section:'CL',plan:'0405'}))),'2A004000CL0405');
  assert.equal(rowIdu(fields(row({dep:'97',commune:'101',section:'CK',plan:'0011'}))),'97101000CK0011');
  assert.equal(rowIdu(fields(row({plan:''}))),'010040000E0000');
});

test('millésime le plus récent et adresses autorisées seulement', () => {
  const r=(title,url,format='zip')=>({title,url,format});
  const dataset={resources:[r('Fichier des parcelles (situation 2025) - dpts 01 à 56.zip',PM_ARCHIVE_PREFIX+'a25'),r('fichiers des parcelles dpts 1 à 30 (situation 2026).zip',PM_ARCHIVE_PREFIX+'a'),r('Fichier des parcelles 31 à 60 (situation 2026).zip',PM_ARCHIVE_PREFIX+'b'),r('fichiers des locaux (situation 2026).zip',PM_ARCHIVE_PREFIX+'l'),r('Fichier des parcelles (situation 2027).zip','https://ailleurs.example/z'),r('descriptif (situation 2026)',PM_ARCHIVE_PREFIX+'d','pdf')]};
  assert.deepEqual(latestParcelArchives(dataset),{year:2026,urls:[PM_ARCHIVE_PREFIX+'a',PM_ARCHIVE_PREFIX+'b']});
  assert.equal(latestParcelArchives({resources:[]}),null);
});

test('index compact : propriétaires dédoublonnés, plusieurs droits, lignes invalides ignorées', () => {
  const b=createIndexBuilder();
  [HEADER,row({}),row({}),row({plan:'0973'}),row({plan:'0973',right:'G - Gérant, mandataire, gestionnaire',name:'SCI FICTIVE',form:'SCI',siren:'U00000001',group:'0 - Personnes morales non remarquables'}),'trop;court',row({name:''})].forEach(l=>b.add(l));
  const {communes,rows}=b.finish();
  assert.equal(rows,4);
  const shard=communes['01004'];
  assert.equal(shard.owners.length,2);
  assert.deepEqual(ownersFor(shard,'010040000E0972'),[{name:'COMMUNE FICTIVE',form:'COM',siren:'210100046',group:'4 - Commune',right:'P - Propriétaire'}]);
  assert.equal(ownersFor(shard,'010040000E0973').length,2);
  assert.deepEqual(ownersFor(shard,'010040000E9999'),[]);
  assert.deepEqual(ownersFor(undefined,'010040000E0972'),[]);
});

test('liens et libellés', () => {
  assert.equal(sirenUrl('210100046'),'https://annuaire-entreprises.data.gouv.fr/entreprise/210100046');
  assert.equal(sirenUrl('U21651730'),'');
  assert.equal(codeLabel('P - Propriétaire'),'Propriétaire');
  assert.equal(codeLabel('4 - Commune'),'Commune');
  assert.throws(()=>relayZipUrl('','x'),/non configuré/);
  assert.throws(()=>relayZipUrl('https://r.test','https://evil.example/a.zip',{suffix:10}),/non autorisée/);
  assert.equal(relayZipUrl('https://r.test/',PM_ARCHIVE_PREFIX+'a',{start:1,end:9}),`https://r.test/zip?url=${encodeURIComponent(PM_ARCHIVE_PREFIX+'a')}&start=1&end=9`);
});

test('lecture d’une archive par plages : seul le département demandé est téléchargé, puis cache local', async () => {
  const archive=zip([['dossier/PM_26_NB_010.csv',[HEADER,row({}),row({commune:'165',prefix:'003',section:' A',plan:'0579',name:'SCI DU BOIS',form:'SCI',siren:'U1',group:'0 - Personnes morales non remarquables'})].join('\r\n')+'\r\n'],['dossier/PM_26_NB_020.csv',HEADER+'\n'+row({dep:'02',name:'AUTRE'})]]);
  const eocd=readEndOfCentralDirectory(archive.subarray(archive.length-64));
  const entries=readCentralDirectory(archive.subarray(eocd.offset,eocd.offset+eocd.size));
  assert.deepEqual(entries.map(e=>e.name),['PM_26_NB_010.csv','PM_26_NB_020.csv']);
  const entry=findDepartmentEntry(entries,'01');
  assert.equal(localDataStart(archive.subarray(entry.offset,entry.offset+64),entry),entry.offset+30+'dossier/PM_26_NB_010.csv'.length+3);
  assert.equal(findDepartmentEntry(entries,'03'),null);

  const URL_A=PM_ARCHIVE_PREFIX+'parcelles_1_a_30_situation_2026zip',requests=[];
  const dataset={resources:[{title:'fichiers des parcelles dpts 1 à 30 (situation 2026).zip',url:URL_A,format:'zip'}]};
  const fetchImpl=async input=>{
    const url=new URL(String(input));requests.push(url.pathname);
    if(String(input)===PM_DATASET_API)return new Response(JSON.stringify(dataset));
    assert.equal(url.searchParams.get('url'),URL_A);
    const p=url.searchParams,slice=p.has('suffix')?archive.subarray(Math.max(0,archive.length-Number(p.get('suffix')))):archive.subarray(Number(p.get('start')),Number(p.get('end'))+1);
    return new Response(slice,{status:206});
  };
  const mem=new Map(),storage={get:async k=>mem.get(k),set:async(k,v)=>{mem.set(k,v);}};
  const asked=[];
  await assert.rejects(lookupOwners('011650030A0579',{endpoint:'https://relais.test',storage,fetchImpl,confirmDownload:async info=>{asked.push(info);return false;}}),{name:'AbortError'});
  assert.equal(asked[0].dep,'01');assert.equal(asked[0].year,2026);assert.ok(asked[0].bytes>0);assert.equal(mem.size,0,'rien n’est écrit sans accord');
  const first=await lookupOwners('011650030A0579',{endpoint:'https://relais.test',storage,fetchImpl,confirmDownload:async()=>true});
  assert.deepEqual(first,{year:2026,cached:false,owners:[{name:'SCI DU BOIS',form:'SCI',siren:'U1',group:'0 - Personnes morales non remarquables',right:'P - Propriétaire'}]});
  assert.equal(mem.get('pm-index:2026:01').communes,2);
  assert.equal(mem.has('pm-index:2026:c:02004'),false,'le département 02 n’est pas lu');
  const before=requests.filter(r=>r==='/zip').length;
  const second=await lookupOwners('010040000E0972',{endpoint:'https://relais.test',storage,fetchImpl});
  assert.equal(second.cached,true);assert.equal(second.owners[0].name,'COMMUNE FICTIVE');
  assert.equal(requests.filter(r=>r==='/zip').length,before,'aucun nouveau téléchargement');
  await assert.rejects(lookupOwners('030010000A0001',{endpoint:'https://relais.test',storage,fetchImpl}),/Département 03 absent/);
});

test('bloc propriétaire : échappement, lien SIREN réservé aux vrais SIREN, particulier', async () => {
  const {ownersHtml}=await import('./cadastre-owners.js');
  const esc=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const deps={escapeHtml:esc,procedureHtml:()=>'<p>DEMARCHE</p>'};
  const html=ownersHtml({year:2026,owners:[{name:'SCI <B>',form:'SCI',siren:'123456789',group:'0 - Personnes morales non remarquables',right:'P - Propriétaire'},{name:'GFA',form:'GFA',siren:'U1',group:'',right:'U - Usufruitier'}]},deps);
  assert.match(html,/<strong>Propriétaires<\/strong>/);assert.match(html,/SCI &lt;B&gt;/);
  assert.match(html,/annuaire-entreprises\.data\.gouv\.fr\/entreprise\/123456789/);assert.doesNotMatch(html,/entreprise\/U1/);
  assert.match(html,/Usufruitier/);assert.doesNotMatch(html,/· Propriétaire/,'droit par défaut non répété');assert.match(html,/situation 2026/);assert.doesNotMatch(html,/DEMARCHE/);
  const none=ownersHtml({year:2026,owners:[]},deps);
  assert.match(none,/particulier probable/);assert.match(none,/DEMARCHE/);
});
