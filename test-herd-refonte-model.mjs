import test from 'node:test';
import assert from 'node:assert/strict';
import {foldRows, splitUpcoming, splitIdentity, animalMetrics} from './herd-refonte-model.js';

test('foldRows montre les premiers et compte le reste', () => {
  assert.deepEqual(foldRows([1, 2, 3, 4], 2), {visible: [1, 2], hidden: 2});
  assert.deepEqual(foldRows([1], 2), {visible: [1], hidden: 0});
  assert.deepEqual(foldRows(undefined), {visible: [], hidden: 0});
});

test('splitUpcoming : tuile Maintenant seulement en Plein champ, rien perdu', () => {
  const up = [{id: 'a'}, {id: 'b'}];
  assert.deepEqual(splitUpcoming(up, {champ: true}), {now: {id: 'a'}, rest: [{id: 'b'}]});
  assert.deepEqual(splitUpcoming(up, {champ: false}), {now: null, rest: up});
  assert.deepEqual(splitUpcoming([], {champ: true}), {now: null, rest: []});
});

test('splitIdentity garde les six lignes d identite et replie le reste', () => {
  const rows = [['Numéro national', 'FR'], ['Sexe', 'F'], ['Entrée', 'x'], ['Vêlage prévu', '1 déc.'], ['Race', 'R']];
  const {identity, folded} = splitIdentity(rows);
  assert.deepEqual(identity.map(([k]) => k), ['Numéro national', 'Sexe', 'Race']);
  assert.deepEqual(folded.map(([k]) => k), ['Entrée', 'Vêlage prévu']);
});

test('animalMetrics : valeurs et absences', () => {
  const [w, g, c] = animalMetrics({weightKg: 612, weightDate: '2026-11-18', gain: 0.9, calves: 2});
  assert.equal(w.value, '612');
  assert.equal(w.label, 'pesée 18/11');
  assert.equal(g.value, '+0,9');
  assert.equal(c.value, '2');
  assert.equal(c.label, 'veaux nés');
  const empty = animalMetrics({});
  assert.equal(empty[0].value, '—');
  assert.equal(empty[1].value, '—');
  assert.equal(empty[2].value, '0');
  assert.equal(animalMetrics({calves: 1})[2].label, 'veau né');
});
