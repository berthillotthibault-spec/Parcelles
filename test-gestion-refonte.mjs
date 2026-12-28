// Tests des modèles purs de la refonte Gestion (gestion-refonte-model.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {treasuryHeroModel,treasuryTileModel,gestionHomeModel,eurText,GESTION_PRIMARY_TOOLS} from './gestion-refonte-model.js';

const forecast={opening:12400,totals:{income:186300,expense:171850},low:{key:'2026-08',label:'août',balance:-1320,negative:true}};

test('héros : point bas avec libellé du mois et signe négatif', () => {
  assert.deepEqual(treasuryHeroModel(forecast),{kicker:'Point bas · août',amount:-1320,negative:true});
});

test('héros : sans point bas, montant nul et libellé sans mois', () => {
  assert.deepEqual(treasuryHeroModel({low:null}),{kicker:'Point bas',amount:null,negative:false});
  assert.deepEqual(treasuryHeroModel(undefined),{kicker:'Point bas',amount:null,negative:false});
});

test('trois chiffres repères : solde, encaissements, décaissements en négatif', () => {
  assert.deepEqual(treasuryTileModel(forecast),[
    {id:'opening',label:'Solde de départ',amount:12400},
    {id:'income',label:'Encaissements prévus',amount:186300},
    {id:'expense',label:'Décaissements prévus',amount:-171850}
  ]);
});

test('tuiles : valeurs absentes ramenées à 0', () => {
  const t=treasuryTileModel({});
  assert.deepEqual(t.map(x=>x.amount),[0,0,-0]);
});

test('accueil : alerte point bas seulement si négatif', () => {
  const neg=gestionHomeModel({lowPoint:forecast.low});
  assert.equal(neg.alerts[0].id,'treasury-low');
  assert.equal(neg.alerts[0].title.replace(/\s/g,' '),'Point bas : −1 320 €'.replace(/\s/g,' '));
  assert.equal(neg.alerts[0].action,'open-treasury');
  const ok=gestionHomeModel({lowPoint:{label:'mars',balance:900,negative:false}});
  assert.equal(ok.alerts.length,0);
});

test('accueil : alerte stock sans prix, au singulier et au pluriel', () => {
  assert.equal(gestionHomeModel({stockWithoutPrice:3}).alerts[0].title,'3 entrées de stock sans prix');
  assert.equal(gestionHomeModel({stockWithoutPrice:1}).alerts[0].title,'1 entrée de stock sans prix');
  assert.equal(gestionHomeModel({stockWithoutPrice:0}).alerts.length,0);
});

test('accueil : les alertes passent avant les outils', () => {
  const m=gestionHomeModel({lowPoint:forecast.low,stockWithoutPrice:3});
  assert.deepEqual(m.alerts.map(a=>a.id),['treasury-low','stock-price']);
  assert.deepEqual(m.primary.map(t=>t.label),['Résultats','Marges par culture','Stocks']);
});

test('accueil : les outils non principaux sont repliés et nommés', () => {
  const tools=['open-statistics','open-treasury','open-crop-margins','open-net-margin','open-campaign-history','open-stock',
    'open-accounting-export','open-land','open-claims','open-documents','open-reports'];
  const m=gestionHomeModel({tools,otherAppsCount:7});
  assert.equal(m.others.count,7);
  assert.deepEqual(m.others.labels,['Marge nette','Historique','Pour mon comptable','Foncier','Sinistres','Documents','Rapports']);
  assert.equal(m.otherApps.count,7);
});

test('accueil : une action inconnue garde son identifiant comme libellé', () => {
  const m=gestionHomeModel({tools:['open-statistics','open-mystere']});
  assert.deepEqual(m.others.labels,['open-mystere']);
});

test('accueil : chaque outil principal garde une action existante', () => {
  assert.deepEqual(GESTION_PRIMARY_TOOLS.map(t=>t.action),['open-statistics','open-crop-margins','open-stock']);
});

test('montants : signe moins typographique et tiret-cadratin absent', () => {
  assert.equal(eurText(-1320).replace(/\s/g,' '),'−1 320 €'.replace(/\s/g,' '));
  assert.equal(eurText(null),'—');
});
