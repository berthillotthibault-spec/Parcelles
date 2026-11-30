// Tests du modèle pur de la refonte Facturation (rubriques repliées du Suivi).
import test from 'node:test';
import assert from 'node:assert/strict';
import {rubriqueCount, rubriquesRepliees, rubriqueTitre, rubriquesLabel, SUIVI_RUBRIQUES} from './billing-refonte-model.js';

test('rubriques : ordre fixe de la maquette', () => {
  assert.deepEqual(SUIVI_RUBRIQUES.map(r => r.key), ['chiffres', 'exports', 'controles']);
});

test('rubriqueCount : entiers positifs seulement', () => {
  assert.equal(rubriqueCount(3), 3);
  assert.equal(rubriqueCount('4'), 4);
  assert.equal(rubriqueCount(-2), 0);
  assert.equal(rubriqueCount(undefined), 0);
  assert.equal(rubriqueCount(NaN), 0);
  assert.equal(rubriqueCount(2.7), 2);
});

test('rubriquesRepliees : compte chaque rubrique, 0 si absente', () => {
  const r = rubriquesRepliees({chiffres: 4, exports: 3});
  assert.deepEqual(r.map(x => x.count), [4, 3, 0]);
  assert.equal(r[2].label, 'Contrôles');
});

test('rubriqueTitre et rubriquesLabel', () => {
  const r = rubriquesRepliees({exports: 3});
  assert.equal(rubriqueTitre(r[1]), 'Exports comptables · 3');
  assert.equal(rubriquesLabel(r), '3 rubriques');
  assert.equal(rubriquesLabel(r.slice(0, 1)), '1 rubrique');
});
