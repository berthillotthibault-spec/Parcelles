// Registre 2027 : ce qui manque, corrigé d'un toucher, et la carte de l'accueil.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState} from './state.js';
import {legalRows, legalSummary} from './phyto-register.js';
import {applyFix, farmGaps, fixFor, fixGroups, registerHome} from './register-gaps.js';

const SQUARE = lon => ({type: 'Polygon', coordinates: [[[lon, 48], [lon + .01, 48], [lon + .01, 48.01], [lon, 48.01], [lon, 48]]]});
const spray = (id, extra = {}) => ({id, type: 'Traitement', isPhytosanitary: true, status: 'Terminé', date: '2027-03-10', parcelId: 'p1',
  product: 'Fongix', amm: '9990001', dose: 1, doseUnit: 'L/ha', culture: 'Blé', ...extra});
function farm(works = [], {siret = '12345678901234', bio = false} = {}) {
  const state = emptyState();
  state.exploitation = {...state.exploitation, nom: 'Ferme fictive', invoicing: {siret}};
  state.parcelles = [{id: 'p1', nom: 'Plaine', surfaceHa: 3, culture: 'Blé', bio, geometry: SQUARE(2)},
    {id: 'p2', nom: 'Côte', surfaceHa: 2, culture: 'Orge', bio, geometry: SQUARE(2.1)}];
  state.interventions = works;
  return state;
}
const rowsOf = state => legalRows(state, {year: 2027});

test('chaque manque du registre sait comment se corriger', () => {
  const bare = farm([spray('a', {product: '', amm: '', dose: '', doseUnit: '', culture: ''}), spray('b', {doseUnit: 'L/hL'})], {siret: '', bio: null});
  bare.parcelles[0].culture = ''; bare.parcelles[0].surfaceHa = 0; bare.parcelles[0].geometry = null;
  bare.parcelles.push({id: 'p3', nom: 'Voisin', surfaceHa: 1, culture: 'Blé', bio: false, ownershipType: 'service', geometry: SQUARE(2.2)});
  bare.interventions.push(spray('c', {parcelId: 'p3'}));
  const labels = legalSummary(rowsOf(bare)).missing.map(m => m.label);
  assert.ok(labels.length >= 10, labels.join(', '));
  for (const label of labels) assert.ok(['farm', 'parcels', 'clients', 'works'].includes(fixFor(label)?.target), label);
});

test('un numéro AMM manquant se saisit une fois par produit, pour tous ses traitements', () => {
  const state = farm([spray('a', {amm: ''}), spray('b', {amm: '', date: '2027-04-02'}), spray('c', {amm: '', product: 'Herbix'}), spray('d', {product: 'Herbix', amm: '9990002', date: '2027-01-05'})]);
  const label = 'n° AMM (7 chiffres)', groups = fixGroups(rowsOf(state), label, state);
  assert.deepEqual(groups.map(g => [g.label, g.ids.length]), [['Fongix', 2], ['Herbix', 1]]);
  assert.equal(groups[1].value, '9990002', 'déjà connu pour ce produit : proposé');
  const {works, error} = applyFix(rowsOf(state), label, {[groups[0].key]: '999 0001', [groups[1].key]: ''}, state);
  assert.equal(error, '');
  assert.deepEqual(works.map(w => [w.id, w.amm]), [['a', '9990001'], ['b', '9990001']]);
  state.interventions = state.interventions.map(w => works.find(x => x.id === w.id) || w);
  assert.equal(legalSummary(rowsOf(state)).missing[0].count, 1);
});

test('une valeur impossible est refusée avec le nom du champ, rien n’est modifié', () => {
  const state = farm([spray('a', {amm: ''}), spray('b', {dose: ''})]), rows = rowsOf(state);
  const amm = fixGroups(rows, 'n° AMM (7 chiffres)', state)[0], dose = fixGroups(rows, 'dose', state)[0];
  assert.match(applyFix(rows, 'n° AMM (7 chiffres)', {[amm.key]: '123'}, state).error, /Fongix.*7 chiffres/);
  assert.match(applyFix(rows, 'dose', {[dose.key]: 'beaucoup'}, state).error, /dose/i);
  assert.deepEqual(applyFix(rows, 'dose', {[dose.key]: '1,5'}, state).works.map(w => w.dose), [1.5]);
});

test('ce que la ferme doit savoir avant son premier traitement', () => {
  assert.deepEqual(farmGaps(farm()), []);
  assert.deepEqual(farmGaps(farm([], {siret: '', bio: null})), [
    {label: 'SIRET de l’exploitation', count: 1, unit: ''}, {label: 'mode de conduite (bio ou non)', count: 2, unit: 'parcelle'}]);
});

test('accueil : rien tant qu’aucun traitement n’est noté, ni quand tout est complet', () => {
  assert.equal(registerHome(farm([], {siret: ''}), {today: '2026-12-28'}), null);
  assert.equal(registerHome(farm([spray('a', {date: '2026-05-02'})]), {today: '2026-12-28'}), null);
  assert.equal(registerHome(farm([spray('a')]), {today: '2027-05-02'}), null);
});

test('accueil : avant l’échéance, ce qu’il reste à préparer et les jours restants', () => {
  const state = farm([spray('a', {date: '2026-05-02'})], {siret: '', bio: null});
  assert.equal(registerHome(state, {today: '2026-10-30'}), null, 'pas avant novembre');
  const card = registerHome(state, {today: '2026-12-28'});
  assert.equal(card.kind, 'prepare'); assert.equal(card.year, 2027);
  assert.equal(card.title, 'Registre 2027');
  assert.match(card.text, /dans 4 jours/);
  assert.match(card.detail, /SIRET/);
  assert.equal(card.action, 'Préparer');
});

test('accueil : dans l’année, combien sont prêts et ce qui manque', () => {
  const card = registerHome(farm([spray('a'), spray('b', {dose: ''}), spray('c')]), {today: '2027-05-02'});
  assert.deepEqual([card.kind, card.ready, card.total, card.action], ['complete', 2, 3, 'Compléter']);
  assert.equal(card.text, '2 traitements prêts sur 3');
  assert.equal(card.detail, 'Il manque : dose');
});

test('accueil : en janvier, exporter l’année finie, puis plus rien une fois l’export fait', () => {
  const state = farm([spray('a'), spray('b')]);
  const card = registerHome(state, {today: '2028-01-11'});
  assert.deepEqual([card.kind, card.year, card.action], ['export', 2027, 'Exporter']);
  assert.match(card.text, /31 janvier/); assert.match(card.detail, /20 jours/);
  state.preferences.registerExports = {2027: Date.parse('2028-01-10')};
  assert.equal(registerHome(state, {today: '2028-01-11'}), null);
  assert.equal(registerHome(farm([spray('a')]), {today: '2028-02-01'}), null, 'après l’échéance, la carte se retire');
  assert.equal(registerHome(farm([spray('a', {date: '2026-05-02'})]), {today: '2027-01-11'}), null, '2026 n’est pas concernée');
});
