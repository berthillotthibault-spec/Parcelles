import test from 'node:test';
import assert from 'node:assert/strict';
import {tpHomeModel,tpHomeIsOpen,tpHomeSubtitle,tpHomeDateLabel,tpHomeDayLabel} from './tp-refonte-home.js';

const TODAY='2026-11-24';
const chantier=(id,patch={})=>({id,kind:'tp',type:`Chantier ${id}`,status:'Planifié',plannedDate:'2026-12-02',equipmentId:null,tpLogs:[],...patch});
const engine=(id,nom,patch={})=>({id,nom,...patch});

test('chiffres clés : heures et m³ réalisés, chantiers ouverts (terminés et supprimés exclus du compte)', () => {
  const data={
    chantiers:[
      chantier('a',{status:'En cours',tpLogs:[{id:'l1',hours:6.5,volumeM3:42},{id:'l2',hours:30,volumeM3:170,deletedAt:1}]}),
      chantier('b',{status:'Planifié',tpLogs:[{id:'l3',hours:0,volumeM3:0}]}),
      chantier('c',{status:'Terminé',tpLogs:[{id:'l4',hours:4,volumeM3:0}]}),
      chantier('d',{deletedAt:1,tpLogs:[{id:'l5',hours:9}]}),
      {id:'e',kind:'parcel',status:'En cours'},
    ],
    today:TODAY,
  };
  const model=tpHomeModel(data);
  assert.equal(model.totals.hours,10.5);
  assert.equal(model.totals.volumeM3,42);
  assert.equal(model.totals.openCount,2);
});

test('tuile « Maintenant » : le chantier en cours passe avant le planifié, absente sans chantier ouvert', () => {
  const model=tpHomeModel({chantiers:[chantier('p',{type:'Empierrement',status:'Planifié'}),chantier('v',{type:'Voirie',status:'En cours',equipmentId:'m1'})],equipment:[engine('m1','Pelle hydraulique')],today:TODAY});
  assert.equal(model.now.id,'v');
  assert.equal(model.now.type,'Voirie');
  assert.equal(model.now.subtitle,'En cours · Pelle hydraulique · 02/12/2026','sans réalisation : la date prévue remplace les heures');
  assert.equal(model.open[0].id,'v','en cours en tête de la liste');
  assert.equal(model.open[1].id,'p');
  assert.equal(tpHomeModel({chantiers:[chantier('t',{status:'Terminé'})],today:TODAY}).now,null);
});

test('chantier sans cours ni en pause : le premier ouvert sert de « Maintenant »', () => {
  const model=tpHomeModel({chantiers:[chantier('x',{plannedDate:'2026-12-09'}),chantier('y',{plannedDate:'2026-12-02'})],today:TODAY});
  assert.equal(model.now.id,'y','date prévue la plus proche d’abord');
});

test('« À surveiller » : ouvert dont la date prévue est passée, avec le libellé de réalisation', () => {
  const model=tpHomeModel({
    chantiers:[
      chantier('late',{type:'Tranchée',status:'En cours',plannedDate:'2026-11-20',tpLogs:[]}),
      chantier('partial',{type:'Accès',status:'En cours',plannedDate:'2026-11-23',tpLogs:[{id:'l',hours:2}]}),
      chantier('future',{plannedDate:'2026-12-02'}),
      chantier('done',{status:'Terminé',plannedDate:'2026-11-01'}),
    ],
    today:TODAY,
  });
  assert.deepEqual(model.watch.map(item=>item.id),['late','partial']);
  assert.equal(model.watch[0].subtitle,'Prévu le 20/11/2026 · aucune réalisation');
  assert.equal(model.watch[1].subtitle,'Prévu le 23/11/2026 · réalisation partielle');
});

test('lignes repliées : compte des engins actifs et des documents rattachés à un chantier actif', () => {
  const model=tpHomeModel({
    chantiers:[chantier('a'),chantier('gone',{deletedAt:1})],
    equipment:[engine('m1','Pelle'),engine('m2','Tombereau 2'),engine('m3','Ancien',{deletedAt:1})],
    documents:[{id:'d1',chantierId:'a'},{id:'d2',chantierId:'a'},{id:'d3',chantierId:'gone'},{id:'d4',chantierId:'a',deletedAt:1},{id:'d5'}],
    today:TODAY,
  });
  assert.equal(model.rest.equipment,2);
  assert.equal(model.rest.documents,2);
});

test('sans date du jour valide, aucune alerte de retard ; entrées invalides ignorées sans erreur', () => {
  const model=tpHomeModel({chantiers:[chantier('late',{status:'En cours',plannedDate:'2026-01-01'}),null,'x'],today:''});
  assert.deepEqual(model.watch,[]);
  assert.equal(model.open.length,1);
  const empty=tpHomeModel({});
  assert.deepEqual(empty.open,[]);
  assert.equal(empty.now,null);
  assert.deepEqual(empty.rest,{equipment:0,documents:0});
});

test('les données d’entrée ne sont pas modifiées', () => {
  const chantiers=[chantier('a',{status:'En cours',tpLogs:[{id:'l',hours:1}]})];
  const snapshot=JSON.stringify(chantiers);
  tpHomeModel({chantiers,today:TODAY});
  assert.equal(JSON.stringify(chantiers),snapshot);
});

test('états ouverts et libellés de date', () => {
  assert.equal(tpHomeIsOpen({status:'En pause'}),true);
  assert.equal(tpHomeIsOpen({status:'Annulé'}),false);
  assert.equal(tpHomeIsOpen({status:'Planifié',deletedAt:1}),false);
  assert.equal(tpHomeIsOpen(null),false);
  assert.equal(tpHomeDateLabel('2026-12-02'),'02/12/2026');
  assert.equal(tpHomeDateLabel('n’importe quoi'),'');
  assert.match(tpHomeDayLabel(TODAY),/^mar\. 24 nov\.?$/);
  assert.equal(tpHomeSubtitle({status:'Planifié',plannedDate:'2026-12-02',tpLogs:[]}),'Planifié · 02/12/2026');
  assert.equal(tpHomeSubtitle({status:'En cours',tpLogs:[{id:'l',hours:6.5}]},'Pelle hydraulique'),'En cours · Pelle hydraulique · 6,5 h');
});
