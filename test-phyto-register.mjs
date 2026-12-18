// Registre phytosanitaire 2027 : trace des corrections, lignes légales, manquants et exports.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store, emptyState} from './state.js';
import {
  withRevision, registerKept, unionRevisions, changedRegisterFields, REVISION_FIELDS, isRegisteredWork, KEEP_YEARS
} from './phyto-revisions.js';
import {
  LEGAL_COLUMNS, legalRows, legalSummary, legalCsv, legalXml, legalJson, legalPdfBlocks, holderSiret, reentryDelay,
  bioAt, inseeOf, ilotOf, parcelNumberOf
} from './phyto-register.js';
import {oeppCodeFor, oeppValueFor} from './oepp-codes.js';

const SQUARE=lon=>({type:'Polygon',coordinates:[[[lon,-21.1],[lon+0.01,-21.1],[lon+0.01,-21.11],[lon,-21.11],[lon,-21.1]]]});
const DAY_2027='2027-03-10';
const SIRET='12345678901234';

function farmState(extra={}){
  const state=emptyState();
  state.exploitation={...state.exploitation,nom:'Ferme fictive',commune:'Exemple',invoicing:{siret:`${SIRET.slice(0,3)} ${SIRET.slice(3)}`}};
  state.parcelles=[
    {id:'p1',nom:'Plaine',ilot:'123',numParcelle:'7',codeInsee:'51454',bio:true,bioSince:'2026-06-01',surfaceHa:3,culture:'Blé',ownershipType:'own',geometry:SQUARE(55.5)},
    {id:'p2',nom:'Prestation',ilot:'',numParcelle:'',codeInsee:'',bio:false,surfaceHa:2,culture:'Colza',ownershipType:'service',clientId:'c2',geometry:SQUARE(55.6)},
    {id:'p3',nom:'Sans RPG',ilot:'',numParcelle:'',codeInsee:'',bio:null,surfaceHa:1,culture:'Maïs grain',ownershipType:'own',geometry:SQUARE(55.7)}
  ];
  state.clients=[{id:'c2',name:'Voisin',siren:'987654321'}];
  state.interventions=[
    {id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,startTime:'08:00',endTime:'10:00',parcelId:'p1',product:'Fongix',
      amm:'9990001',dose:1.5,doseUnit:'L/ha',surfaceWorked:3,target:'Rouille',applicationMode:'Pulvérisation',bbch:'32',operator:'Op',
      isPhytosanitary:true,earlyReentry:{at:'2027-03-11T12:00',reason:'Traitement de nuit',measures:'Gants'},notes:'Vent faible <&>',
      phytoRevisions:[],createdAt:Date.parse('2027-03-10T09:00:00')},
    {id:'w2',type:'Pulvérisation',status:'Terminé',date:DAY_2027,startTime:'',endTime:'',parcelId:'p2',product:'Fongix',amm:'9990001',
      dose:1,doseUnit:'L/hL',sprayVolume:300,sprayVolumeUnit:'L/ha',surfaceWorked:2,culture:'Colza',isPhytosanitary:true,phytoRevisions:[]},
    {id:'w3',type:'Pulvérisation',status:'Annulé',date:DAY_2027,parcelId:'p1',product:'Fongix',amm:'9990001',dose:1,doseUnit:'L/ha',isPhytosanitary:true},
    {id:'w4',type:'Pulvérisation',status:'Terminé',date:'2026-04-01',parcelId:'p1',product:'Fongix',amm:'9990001',dose:1,doseUnit:'L/ha',isPhytosanitary:true,
      deletedAt:Date.parse('2026-04-02T10:00:00'),createdAt:Date.parse('2026-04-01T10:00:00')},
    {id:'w5',type:'Semis',status:'Terminé',date:DAY_2027,parcelId:'p1',isPhytosanitary:false},
    ...(extra.interventions||[])
  ];
  return state;
}

test('withRevision : une correction enregistrée garde l’état d’avant, l’auteur et le motif', () => {
  const existing={id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,dose:1,doseUnit:'L/ha',phytoRevisions:[]};
  const next={...existing,dose:1.2};
  const out=withRevision(existing,next,{by:'paul@ferme.fr',reason:'Dose relue sur l’étiquette',at:1000});
  assert.equal(out.phytoRevisions.length,1);
  assert.equal(out.phytoRevisions[0].reason,'Dose relue sur l’étiquette');
  assert.equal(out.phytoRevisions[0].by,'paul@ferme.fr');
  assert.equal(out.phytoRevisions[0].before.dose,1);
  assert.equal(out.dose,1.2);
});

test('withRevision : sans motif, le libellé ou la liste des champs sert de motif', () => {
  const existing={id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,dose:1,phytoRevisions:[]};
  const undone=withRevision(existing,{...existing,dose:2},{label:'Annulation'});
  assert.equal(undone.phytoRevisions[0].reason,'Annulation');
  const auto=withRevision(existing,{...existing,dose:2,target:'Oïdium'},{});
  assert.match(auto.phytoRevisions[0].reason,/^Modification : .*dose/);
});

test('withRevision : un état ancien sans trace (undo, restauration) n’efface jamais la trace stockée', () => {
  const stored={id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,dose:1,phytoRevisions:[{id:'r1',at:5,by:'a',reason:'x',before:{dose:0.5}}]};
  const staleSnapshot={id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,dose:1};
  const out=withRevision(stored,staleSnapshot,{reason:'Annulation'});
  assert.deepEqual(out.phytoRevisions.map(r=>r.id),['r1']);
  // Une version qui remet phytoRevisions à null (revertEntity) ne doit rien effacer non plus.
  const nulled=withRevision(stored,{...staleSnapshot,phytoRevisions:null},{});
  assert.equal(nulled.phytoRevisions.length,1);
});

test('union : par identifiant, sans doublon, ordre chronologique', () => {
  const a=[{id:'b',at:2,by:'',reason:'',before:{}},{id:'a',at:1,by:'',reason:'',before:{}}];
  const b=[{id:'a',at:1,by:'',reason:'',before:{}},{id:'c',at:3,by:'',reason:'',before:{}},null,{id:''}];
  assert.deepEqual(unionRevisions(a,b).map(r=>r.id),['a','b','c']);
});

test('pas de révision pour un traitement non terminé ni pour un champ hors registre', () => {
  const open={id:'w1',type:'Pulvérisation',status:'À faire',date:DAY_2027,dose:1,phytoRevisions:[]};
  assert.equal(withRevision(open,{...open,dose:2}).phytoRevisions,undefined);
  const done={...open,status:'Terminé'};
  // coût et notes ne sont pas dans le registre
  assert.equal(withRevision(done,{...done,notes:'autre',cost:12}).phytoRevisions,undefined);
  assert.deepEqual(changedRegisterFields(done,{...done,dose:3}),['dose']);
  assert.ok(REVISION_FIELDS.includes('bbch'));
});

test('reouverture puis modification : la trace reste (boucle réouvrir-modifier-terminer)', () => {
  const done={id:'w1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,dose:1,phytoRevisions:[]};
  const reopened=withRevision(done,{...done,status:'À faire'},{reason:'Réouverture'});
  assert.equal(reopened.phytoRevisions.length,1);
  const edited=withRevision(reopened,{...reopened,dose:4},{reason:'Dose corrigée'});
  assert.equal(edited.phytoRevisions.length,2);
  assert.equal(isRegisteredWork({status:'Terminée',type:'Pulvérisation',isPhytosanitary:true}),true);
});

test('registerKept : 5 ans après l’enregistrement, date inconnue conservée', () => {
  const work={type:'Pulvérisation',isPhytosanitary:true,date:'2027-03-10',createdAt:Date.parse('2027-03-10T09:00:00')};
  assert.equal(registerKept(work,Date.parse('2031-12-01')),true);
  assert.equal(registerKept(work,Date.parse('2032-04-01')),false);
  assert.equal(registerKept({type:'Labour'},Date.parse('2040-01-01')),false);
  assert.equal(registerKept({type:'Pulvérisation',isPhytosanitary:true},Date.now()),true);
  assert.equal(KEEP_YEARS,5);
});

test('store : upsert écrit la trace avec le motif, et la trace survit à une écriture sans trace', async () => {
  const storage=memoryStorage();
  const store=new Store(storage);await store.init();store.historyActor=()=>'paul@ferme.fr';
  store.state=farmState();store.state.metadata.revision=1;
  const base=store.get('interventions','w1',{includeDeleted:true});
  await store.upsert('interventions',{...base,dose:2},{reason:'Dose erronée sur le bon de livraison'});
  let stored=store.get('interventions','w1');
  assert.equal(stored.phytoRevisions.length,1);
  assert.equal(stored.phytoRevisions[0].reason,'Dose erronée sur le bon de livraison');
  assert.equal(stored.phytoRevisions[0].by,'paul@ferme.fr');
  // Une ancienne copie sans trace est réécrite (comme après Annuler) : la trace reste.
  const {phytoRevisions,...oldCopy}=base;
  await store.upsert('interventions',{...oldCopy,dose:1},{label:'Annulation'});
  stored=store.get('interventions','w1');
  assert.equal(stored.phytoRevisions.length,2);
  assert.equal(stored.phytoRevisions[1].reason,'Annulation');
});

test('store : purge refusée pendant 5 ans, suppression possible ensuite', async () => {
  const storage=memoryStorage();
  const store=new Store(storage);await store.init();
  store.state=farmState();
  await store.remove('interventions','w1');
  assert.ok(store.get('interventions','w1',{includeDeleted:true}).deletedAt, 'la fiche reste en corbeille');
  await assert.rejects(store.purge('interventions','w1'),/conserver 5 ans|conservation/);
  assert.ok(store.get('interventions','w1',{includeDeleted:true}), 'toujours présente après refus');
  await store.purge('interventions','w5');
  assert.equal(store.get('interventions','w5',{includeDeleted:true}),undefined);
});

test('lignes légales : noms officiels, ordre du tableau 3.1, valeurs et manquants', () => {
  const state=farmState();
  const rows=legalRows(state,{year:2027,now:Date.parse('2027-06-01')});
  assert.deepEqual(rows.map(r=>r.id),['w1','w2']);
  assert.equal(LEGAL_COLUMNS.length,26);
  assert.equal(LEGAL_COLUMNS[0],'idTraitement');
  assert.equal(LEGAL_COLUMNS[25],'commentaire');
  const w1=rows.find(r=>r.id==='w1');
  assert.deepEqual(w1.missing,[]);
  assert.equal(w1.status,'Prêt pour 2027');
  assert.equal(w1.cells.siretApplicateur,SIRET);
  assert.equal(w1.cells.numeroAMMProduit,'9990001');
  assert.equal(w1.cells.dateIntervention,'10/03/2027');
  assert.equal(w1.cells.heureDebut,'08:00');
  assert.equal(w1.cells.delaiRentree,'26:00');
  assert.equal(w1.cells.doseProduitValeur,'1.5');
  assert.equal(w1.cells.numIlot,'0123');
  assert.equal(w1.cells.numParcelle,'007');
  assert.equal(w1.cells.codeCommuneInsee,'51454');
  assert.equal(w1.cells.coordonneesGps,'');
  assert.equal(w1.cells.cultureOepp,'TRZAX');
  assert.equal(w1.cells.codeBbch,'32');
  assert.equal(w1.cells.modeDeConduite,'Oui');
  assert.equal(w1.cells.commentaire,'Rentrée anticipée : Traitement de nuit Gants Vent faible <&>');
  assert.equal(w1.cells.idTraitement,'Tw1');
  assert.equal(w1.cells.idIntervention.length>1,true);
});

test('lignes légales : prestation de service sans SIRET client, bio avant bioSince, parcelle sans RPG', () => {
  const state=farmState();
  const rows=legalRows(state,{year:2027,now:Date.parse('2027-06-01')});
  const w2=rows.find(r=>r.id==='w2');
  assert.ok(w2.missing.includes('SIRET du client (prestation de service)'));
  assert.equal(w2.cells.modeDeConduite,'Non');
  assert.equal(w2.cells.volumeDeBouillie,'300.00');
  assert.equal(w2.cells.uniteBouillie,'L/ha');
  // Hors RPG : pas de numéro d’îlot, un point GPS est requis.
  state.interventions=[{id:'x1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,parcelId:'p3',product:'Fongix',amm:'9990001',dose:1,doseUnit:'L/ha',surfaceWorked:1,culture:'Maïs grain',isPhytosanitary:true}];
  const [x]=legalRows(state,{year:2027,now:Date.parse('2027-06-01')});
  assert.equal(x.cells.numIlot,'');
  assert.match(x.cells.coordonneesGps,/^-21\.1\d{4} , 55\.7\d{4}$/);
  assert.equal(x.cells.cultureOepp,'ZEAMX');
  assert.ok(x.missing.includes('mode de conduite (bio ou non)'));
  assert.ok(x.missing.length===1);
});

test('lignes légales : filtre par client, année civile et traitements supprimés conservés', () => {
  const state=farmState();
  assert.deepEqual(legalRows(state,{year:2027,clientId:'c2',now:Date.parse('2027-06-01')}).map(r=>r.id),['w2']);
  assert.deepEqual(legalRows(state,{year:2026,now:Date.parse('2026-06-01')}).map(r=>[r.id,r.deleted]),[['w4',true]]);
  // Après 5 ans, une fiche supprimée n’apparaît plus.
  assert.deepEqual(legalRows(state,{year:2026,now:Date.parse('2032-06-01')}),[]);
});

test('bilan : totaux et manquants agrégés', () => {
  const state=farmState();
  const summary=legalSummary(legalRows(state,{year:2027,now:Date.parse('2027-06-01')}));
  assert.equal(summary.total,2);
  assert.equal(summary.ready,1);
  assert.equal(summary.toComplete,1);
  assert.deepEqual(summary.missing,[{label:'SIRET du client (prestation de service)',count:1}]);
});

test('CSV : séparateur, BOM, guillemets, coordonnées négatives sans préfixe', () => {
  const state=farmState();
  state.interventions=[{id:'x1',type:'Pulvérisation',status:'Terminé',date:DAY_2027,parcelId:'p3',product:'=Formule',amm:'9990001',dose:1,doseUnit:'L/ha',surfaceWorked:1,culture:'Blé',isPhytosanitary:true,bbch:'12'}];
  const csv=legalCsv(legalRows(state,{year:2027,now:Date.parse('2027-06-01')}));
  assert.equal(csv.charCodeAt(0),0xfeff);
  const [header,line]=csv.slice(1).split('\r\n');
  assert.equal(header,LEGAL_COLUMNS.map(c=>`"${c}"`).join(';'));
  assert.match(line,/"-21\.1\d{4} , 55\.7\d{4}"/);
  assert.ok(line.includes(`"'=Formule"`));
  assert.equal(csv.split('\r\n').length,3);
});

test('XML : noms officiels, échappement, caractères interdits retirés, corrections', () => {
  const state=farmState();
  const rows=legalRows(state,{year:2027,now:Date.parse('2027-06-01')});
  const xml=legalXml(rows,{year:2027,exportedAt:'2027-01-05'});
  assert.match(xml,/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml,/<commentaire>[^<]*Vent faible &lt;&amp;&gt;<\/commentaire>/);
  assert.match(xml,/<numeroAMMProduit>9990001<\/numeroAMMProduit>/);
  const withBad=legalXml([{cells:{...rows[0].cells,commentaire:'a\u0001b'},corrections:[]}],{year:2027});
  assert.ok(!withBad.includes('\u0001'));
  const corrected=legalXml([{cells:rows[0].cells,corrections:[{at:Date.UTC(2027,2,12),by:'a@b.fr',reason:'Dose "relue"',before:{}}]}],{year:2027});
  assert.match(corrected,/<correction at="2027-03-12T00:00:00\.000Z" par="a@b\.fr" motif="Dose &quot;relue&quot;"\/>/);
});

test('JSON : mêmes noms de champs que le CSV et le XML', () => {
  const state=farmState();
  const rows=legalRows(state,{year:2027,now:Date.parse('2027-06-01')});
  const data=JSON.parse(legalJson(rows,{year:2027,exportedAt:'2027-01-05'}));
  assert.equal(data.registre.annee,2027);
  assert.deepEqual(Object.keys(data.traitements[0]).slice(0,LEGAL_COLUMNS.length),[...LEGAL_COLUMNS]);
});

test('PDF : un bloc par traitement et les manquants signalés', () => {
  const state=farmState();
  const blocks=legalPdfBlocks(legalRows(state,{year:2027,now:Date.parse('2027-06-01')}),{year:2027,farm:state.exploitation,today:'2027-01-05'});
  assert.equal(blocks[0].type,'h1');
  assert.equal(blocks.filter(b=>b.type==='h3').length,2);
  assert.ok(blocks.some(b=>b.type==='p'&&/À compléter : SIRET du client/.test(b.text)));
});

test('SIRET, îlot, parcelle, INSEE, bio et rentrée : règles pures', () => {
  assert.equal(holderSiret({exploitation:{invoicing:{siret:'123 456 789 01234'}}}),'12345678901234');
  assert.equal(holderSiret({exploitation:{invoicing:{siret:'123'}}}),'');
  assert.equal(ilotOf({ilot:'45'}),'0045');
  assert.equal(parcelNumberOf({numParcelle:'7'}),'007');
  assert.equal(ilotOf({sourceId:'telepac:45.3'}),'0045');
  assert.equal(parcelNumberOf({sourceId:'telepac:45.3'}),'003');
  assert.equal(parcelNumberOf({rpgId:'45-3',rpgYear:2025}),'003');
  assert.equal(parcelNumberOf({rpgId:'123456789',rpgYear:2024}),'');
  assert.equal(inseeOf({codeInsee:'2a004'}),'2A004');
  assert.equal(inseeOf({cadastreInsee:'51454'}),'51454');
  assert.equal(inseeOf({codeInsee:'51'}),'');
  assert.equal(bioAt({bio:true,bioSince:'2027-06-01'},'2027-03-01'),false);
  assert.equal(bioAt({bio:true,bioSince:''},'2027-03-01'),true);
  assert.equal(bioAt({bio:null},'2027-03-01'),null);
  assert.equal(reentryDelay({date:'2027-03-10',endTime:'10:00',earlyReentry:{at:'2027-03-10T11:30'}}),'01:30');
  assert.equal(reentryDelay({date:'2027-03-10',endTime:'10:00',earlyReentry:{}}),'');
});

test('codes OEPP : cultures connues, nom conservé sinon', () => {
  assert.equal(oeppCodeFor('Blé tendre'),'TRZAX');
  assert.equal(oeppCodeFor('Maïs grain'),'ZEAMX');
  assert.equal(oeppCodeFor('Prairie temporaire'),'3GRLC');
  assert.equal(oeppValueFor('Chanvre'),'Chanvre');
  assert.equal(oeppValueFor(''),'');
});

// Magasin de test : même forme que celui de test-history.mjs.
function memoryStorage(){
  const data=new Map(),history=[];
  const read=key=>data.has(key)?structuredClone(data.get(key)):null;
  return{
    data,history,
    async init(){},async get(key){return read(key);},async getStored(key){return read(key);},
    async set(key,value){data.set(key,structuredClone(value));},
    async setIfCurrent(key,value,isCurrent){if(!isCurrent(read(key))){const e=new Error('stale');e.name='StaleStateError';throw e;}data.set(key,structuredClone(value));},
    async backupPut(){},async pruneBackups(){},async blobDelete(){},
    async historyAdd(rows){history.push(...structuredClone(rows));},
    async historyList(){return[];},async historyPrune(){return 0;},
  };
}
