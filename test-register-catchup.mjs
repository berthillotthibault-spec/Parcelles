// Recopier un registre papier : une ligne du cahier = un produit, une date, des parcelles.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState, Store} from './state.js';
import {legalRows} from './phyto-register.js';
import {catchupWorks, knownProducts, sheetTotals} from './register-catchup.js';

const SQUARE = lon => ({type: 'Polygon', coordinates: [[[lon, 48], [lon + .01, 48], [lon + .01, 48.01], [lon, 48.01], [lon, 48]]]});
function farm() {
  const state = emptyState();
  state.exploitation = {...state.exploitation, invoicing: {siret: '12345678901234'}};
  state.parcelles = [{id: 'p1', nom: 'Plaine', surfaceHa: 3, culture: 'Blé tendre', bio: false, geometry: SQUARE(2)},
    {id: 'p2', nom: 'Côte', surfaceHa: 2, culture: 'Orge', bio: false, geometry: SQUARE(2.1)}];
  state.stockItems = [{id: 's1', name: 'Herbix', unit: 'L', phyto: {amm: '9990002', doseUnit: 'L/ha'}}];
  state.interventions = [{id: 'w1', type: 'Traitement', isPhytosanitary: true, status: 'Terminé', date: '2027-02-01', parcelId: 'p1', product: 'Fongix', amm: '9990001', dose: 1.2, doseUnit: 'L/ha', target: 'Rouille'}];
  return state;
}
const line = {date: '2027-04-12', product: ' Fongix ', amm: '999 0001', dose: '1,5', doseUnit: 'L/ha', target: 'Septoriose', operator: 'Op', parcelIds: ['p1', 'p2']};

test('les produits déjà connus reviennent avec leur AMM, leur dose et leur unité', () => {
  const products = knownProducts(farm());
  assert.deepEqual(products.map(p => [p.name, p.amm, p.dose, p.doseUnit]), [['Fongix', '9990001', 1.2, 'L/ha'], ['Herbix', '9990002', null, 'L/ha']]);
});

test('une ligne du cahier donne un traitement complet par parcelle', () => {
  const state = farm(), {works, error, skipped} = catchupWorks(state, line, {today: '2028-01-05'});
  assert.equal(error, ''); assert.equal(skipped, 0);
  assert.deepEqual(works.map(w => [w.parcelId, w.surfaceWorked, w.culture]), [['p1', 3, 'Blé tendre'], ['p2', 2, 'Orge']]);
  assert.equal(new Set(works.map(w => w.batchId)).size, 1);
  assert.ok(works.every(w => w.status === 'Terminé' && w.isPhytosanitary === true && w.copiedFrom === 'papier' && w.campaignId === '2026/27'));
  state.interventions.push(...works.map((w, i) => ({...w, id: `n${i}`})));
  assert.ok(legalRows(state, {year: 2027}).filter(r => r.work.copiedFrom).every(r => r.ready), 'prêt pour l’export officiel');
});

test('la surface peut être partielle quand une seule parcelle est choisie', () => {
  const state = farm();
  assert.equal(catchupWorks(state, {...line, parcelIds: ['p1'], surface: '1,25'}, {today: '2028-01-05'}).works[0].surfaceWorked, 1.25);
  assert.match(catchupWorks(state, {...line, parcelIds: ['p1'], surface: '9'}, {today: '2028-01-05'}).error, /surface/i);
});

test('ce qui empêcherait le registre d’être complet est demandé tout de suite', () => {
  const state = farm(), run = patch => catchupWorks(state, {...line, ...patch}, {today: '2028-01-05'});
  assert.equal(run({date: ''}).field, 'date'); assert.equal(run({date: '2028-02-01'}).field, 'date');
  assert.equal(run({parcelIds: []}).field, 'parcelIds'); assert.equal(run({product: ' '}).field, 'product');
  assert.equal(run({amm: '12'}).field, 'amm'); assert.equal(run({dose: 'x'}).field, 'dose'); assert.equal(run({doseUnit: ''}).field, 'doseUnit');
  assert.deepEqual(run({date: ''}).works, []);
});

test('une ligne déjà notée n’est pas recopiée deux fois', () => {
  const state = farm(), again = catchupWorks(state, {...line, date: '2027-02-01'}, {today: '2028-01-05'});
  assert.equal(again.skipped, 1); assert.deepEqual(again.works.map(w => w.parcelId), ['p2']);
  const none = catchupWorks(state, {...line, date: '2027-02-01', parcelIds: ['p1']}, {today: '2028-01-05'});
  assert.match(none.error, /déjà/);
});

test('la recopie passe par le Store et ne touche pas au stock', async () => {
  const store = new Store(); store.state = farm(); store.persist = async () => {};
  const {works} = catchupWorks(store.state, {...line, product: 'Herbix', amm: '9990002'}, {today: '2028-01-05'});
  await store.upsertMany('interventions', works, {label: 'Registre papier recopié'});
  assert.equal(store.state.interventions.length, 3);
  assert.equal((store.state.stockMovements || []).length, 0);
});

test('le bilan compte les lignes recopiées de l’année', () => {
  const state = farm(), {works} = catchupWorks(state, line, {today: '2028-01-05'});
  state.interventions.push(...works.map((w, i) => ({...w, id: `n${i}`, createdAt: i})));
  assert.deepEqual(sheetTotals(state, 2027).lines.map(l => [l.date, l.product, l.parcels, l.ids.length]), [['2027-04-12', 'Fongix', 'Plaine, Côte', 2]]);
});
