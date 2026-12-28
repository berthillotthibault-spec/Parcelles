// « Qu'avez-vous fait hier ? » (10.64) : après la carte PAC, les travaux de saison qui vont avec les cultures de la ferme.
import test from 'node:test';
import assert from 'node:assert/strict';
import {firstWorkTypes, asksFirstWork} from './first-work.js';
import {BASE_TYPES} from './quick-work.js';
import {emptyState} from './state.js';

const farm = (...cultures) => ({...emptyState(), parcelles: cultures.map((culture, i) => ({id: `p${i}`, nom: `P${i}`, culture, surfaceHa: 5}))});

test('les travaux proposés sont de saison : la moisson en juillet, le semis en octobre, jamais l’inverse', () => {
  const crops = farm('Blé', 'Colza', 'Prairie permanente');
  const july = firstWorkTypes(crops, '2027-07-18'), october = firstWorkTypes(crops, '2027-10-12');
  assert.equal(july[0], 'Récolte'); assert.ok(!july.includes('Semis'));
  assert.equal(october[0], 'Semis'); assert.ok(!october.includes('Récolte') && !october.includes('Fauche'));
});

test('une ferme tout en prairie ne se voit proposer ni labour ni traitement de céréale en premier', () => {
  for (let m = 1; m <= 12; m++) {
    const types = firstWorkTypes(farm('Prairie permanente'), `2027-${String(m).padStart(2, '0')}-10`);
    assert.ok(types.length >= 2, `mois ${m}`);
    for (const refused of ['Labour', 'Semis', 'Récolte']) assert.ok(!types.includes(refused), `${refused} au mois ${m}`);
  }
});

test('deux ou trois propositions, toutes connues de la saisie rapide, toute l’année', () => {
  for (let m = 1; m <= 12; m++) for (const crops of [['Blé'], ['Maïs grain'], ['Prairie permanente'], ['Blé', 'Maïs grain', 'Prairie permanente'], ['']]) {
    const types = firstWorkTypes(farm(...crops), `2027-${String(m).padStart(2, '0')}-10`);
    assert.ok(types.length >= 2 && types.length <= 3, `mois ${m}, ${crops} : ${types}`); assert.equal(new Set(types).size, types.length);
    for (const type of types) assert.ok(BASE_TYPES.includes(type), type);
  }
});

test('le maïs se récolte à l’automne, le blé en été', () => {
  assert.ok(firstWorkTypes(farm('Maïs grain'), '2027-10-12').includes('Récolte'));
  assert.ok(!firstWorkTypes(farm('Maïs grain'), '2027-07-12').includes('Récolte'));
});

test('la question ne se pose qu’une fois : jamais à une ferme qui a déjà noté un travail', () => {
  const state = farm('Blé');
  assert.equal(asksFirstWork(state), true);
  assert.equal(asksFirstWork({...state, interventions: [{id: 'w', type: 'Semis', parcelId: 'p0', date: '2027-01-01'}]}), false);
  assert.equal(asksFirstWork({...state, interventions: [{id: 'w', type: 'Semis', deletedAt: '2027-01-02'}]}), true);
  assert.equal(asksFirstWork(emptyState()), false, 'sans parcelle, rien à noter');
});
