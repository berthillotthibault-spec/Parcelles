// Les treize défauts relevés par l'audit d'interface du 27 décembre 2026 (10.62.17) : la partie qui se vérifie sans écran.
// Le reste se mesure dans le navigateur : tests-visual/defauts-audit.spec.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {agreedCrop, buildQuickWork, farmCrops, sownCropOf} from './quick-entry.js';
import {buildQuickWorks, parcelChoices, parcelFilters, sownCropChoice} from './quick-work.js';
import {campaignCardModel} from './campaign-card.js';
import {billingSummary} from './apps.js';
import {hubTodo} from './billing-hub.js';
import {isForageParcel, isMeadowParcel} from './grazing.js';
import {YieldRepository} from './yield.js';
import {watchHtml} from './home-more-ui.js';

const TODAY = '2026-12-27';
const parcelles = [
  {id: 'soja', nom: 'La Côte', culture: 'Soja', surfaceHa: 8},
  {id: 'ble', nom: 'Les Teppes', culture: 'Blé tendre', surfaceHa: 5},
  {id: 'mais', nom: 'La Fontaine', culture: 'Maïs ensilage', surfaceHa: 6},
  {id: 'pre', nom: 'Le Grand Pré', culture: 'Prairie permanente', surfaceHa: 4},
  {id: 'vide', nom: 'Sans culture notée', surfaceHa: 2}
];
const farm = (extra = {}) => ({parcelles: parcelles.map(p => ({...p})), interventions: [], tasks: [], grazingSessions: [], rotations: [], materiels: [], ...extra});

test('défaut 1 : la culture semée vient du type du travail', () => {
  assert.equal(sownCropOf('Semis blé'), 'Blé');
  assert.equal(sownCropOf('Semis blé', ['Soja', 'Blé tendre']), 'Blé tendre', 'le nom utilisé sur la ferme');
  assert.equal(sownCropOf('Semis blé', ['Blé dur', 'Blé tendre']), 'Blé', 'deux blés : ne pas choisir à la place de l’exploitant');
  assert.equal(sownCropOf('Semis direct de maïs'), 'Maïs');
  assert.equal(sownCropOf('Semis d’orge de printemps'), 'Orge de printemps');
  assert.equal(sownCropOf('Semis colza + engrais'), 'Colza');
  assert.equal(sownCropOf('Semis blé sous couvert'), 'Blé');
  assert.equal(sownCropOf('Plantation pommes de terre'), 'Pommes de terre');
  // Aucune culture nommée, ou un couvert : rien plutôt qu'une supposition.
  for (const type of ['Semis', 'Semis direct', 'Resemis', 'Semis précoce', 'Semis couvert', 'Semis moutarde', 'Semis parcelle nord', 'Récolte soja', 'Plantation haie'])
    assert.equal(sownCropOf(type, ['Soja', 'Couvert végétal', 'Moutarde']), '', type);
  assert.equal(agreedCrop('Blé', 'Blé tendre'), 'Blé tendre'); assert.equal(agreedCrop('Blé', 'Soja'), 'Blé'); assert.equal(agreedCrop('', 'Orge'), 'Orge');
  assert.deepEqual(farmCrops({parcelles, rotations: [{parcelId: 'ble', culture: 'Soja'}]}).slice(0, 2), ['Soja', 'Blé tendre']);
});

test('défaut 1 : « Semis blé » sur un soja enregistre du blé, « Semis » n’enregistre pas le soja', () => {
  const data = farm();
  assert.equal(buildQuickWork({type: 'Semis blé', parcel: parcelles[0], data, today: TODAY}).culture, 'Blé tendre');
  assert.equal(buildQuickWork({type: 'Semis', parcel: parcelles[0], data, today: TODAY}).culture, '');
  assert.equal(buildQuickWork({type: 'Désherbage', parcel: parcelles[0], data, today: TODAY}).culture, 'Soja', 'les autres travaux gardent la culture en place');
  const choice = (type, extra = {}) => sownCropChoice(farm(extra), {type, parcelIds: ['soja'], campaign: '2026/27', planned: extra.planned});
  assert.equal(choice('Semis blé'), 'Blé tendre');
  assert.equal(choice('Semis'), '', 'jamais la culture en place');
  assert.equal(choice('Semis', {rotations: [{parcelId: 'soja', campaignId: '2026/27', culture: 'Orge'}]}), 'Orge', 'la rotation dit ce qui est prévu');
  assert.equal(choice('Semis blé', {rotations: [{parcelId: 'soja', campaignId: '2026/27', culture: 'Soja'}]}), 'Blé tendre', 'le type l’emporte sur une rotation contraire');
  const saved = buildQuickWorks({type: 'Semis blé', parcelIds: ['soja'], date: TODAY, details: {culture: choice('Semis blé')}}, data, {today: TODAY});
  assert.equal(saved.creates[0].culture, 'Blé tendre');
  assert.equal(saved.parcels[0].culture, 'Blé tendre', 'la parcelle suit');
  // Un prévu écrit avec la mauvaise culture par une ancienne version est corrigé quand on le termine.
  const planned = farm({interventions: [{id: 'w1', parcelId: 'soja', type: 'Semis blé', status: 'À faire', plannedDate: TODAY, date: TODAY, culture: 'Soja'}]});
  assert.equal(buildQuickWorks({type: 'Semis blé', parcelIds: ['soja'], date: TODAY}, planned, {today: TODAY}).updates[0].culture, 'Blé tendre');
});

test('défaut 2 : Pilotage lit les cartes de rendement sans copier toute la ferme', () => {
  const documents = [{id: 'd1', parcelId: 'ble', yieldMap: {version: 1}}, {id: 'd2', parcelId: 'soja', yieldMap: {version: 1}}, {id: 'd3', parcelId: 'ble'}];
  const repo = new YieldRepository({view: () => ({documents}), snapshot: () => assert.fail('copie complète de l’état à chaque parcelle')});
  assert.deepEqual(repo.list('ble').map(d => d.id), ['d1']);
  assert.equal(repo.list().length, 2);
});

test('défaut 3 : l’accueil et la facturation comptent les mêmes prestations', () => {
  const state = farm({clients: [{id: 'c1', name: 'Martin'}], integrationImports: [], preferences: {},
    interventions: ['2026-12-20', '2026-12-22'].map((date, i) => ({id: `w${i}`, parcelId: 'soja', clientId: 'c1', type: 'Labour', date, status: 'Terminé', surfaceWorked: 8, billable: true}))});
  const home = campaignCardModel(state, {campaign: '2026/27'}), todo = hubTodo(state, {today: TODAY});
  const inTodo = [...todo.unbilled, ...todo.recent].reduce((n, u) => n + u.count, 0);
  assert.equal(home.toBillCount, 2);
  assert.equal(inTodo, home.toBillCount);
  assert.equal(todo.unbilled.length, 0, 'récentes : pas en retard'); assert.equal(todo.count, 0, 'ni comptées comme urgentes');
  assert.deepEqual(billingSummary(todo).map(r => [r.key, r.count, r.label, r.tone]), [['unbilled', 2, 'prestations à facturer', 'info']]);
  // Un client en retard : toutes ses prestations, celles que « Créer la facture » reprend.
  state.interventions[0].date = '2026-10-01';
  const late = hubTodo(state, {today: TODAY});
  assert.deepEqual([late.unbilled.map(u => u.count), late.recent.length, late.count], [[2], 0, 1]);
});

test('défaut 7 : « À surveiller » montre un pictogramme par alerte, plus de carrés vides', () => {
  const out = String(watchHtml([{id: 'stock-1', title: 'Stock faible', level: 'warning'}, {id: 'weather-1', title: 'Vent', level: 'info'}]));
  assert.equal((out.match(/home-watch-dot is-(amber|slate)" aria-hidden="true"><svg/g) || []).length, 2);
  assert.doesNotMatch(out + fs.readFileSync(new URL('./design-v3.css', import.meta.url), 'utf8'), /home-minimap/);
});

test('défaut 10 : le filtre « Prairies » ne montre pas un maïs pâturé une fois', () => {
  const data = farm({grazingSessions: ['mais', 'vide'].map(id => ({id: `g-${id}`, parcelId: id, startDate: '2026-10-01', endDate: '2026-10-05'}))});
  assert.deepEqual(parcelChoices(data, {type: 'Pâturage', today: TODAY, filter: 'pasture'}).map(r => r.parcel.id).sort(), ['pre', 'vide']);
  assert.ok(isForageParcel(parcelles[2], data.grazingSessions), 'la surface fourragère, elle, le compte toujours');
  assert.ok(!isMeadowParcel({id: 'x', culture: 'Betterave fourragère'}) && isMeadowParcel({id: 'x', culture: 'Luzerne'}));
  assert.ok(!parcelFilters({parcelles: [parcelles[2]], grazingSessions: data.grazingSessions}).some(f => f.id === 'pasture'), 'pas de pastille sans prairie');
});
