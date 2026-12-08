// Phase 4 : repères de la carte (types, couleurs, échéance des points « à faire », filtre).
import test from 'node:test';
import assert from 'node:assert/strict';
import {POINT_TYPES, TODO_POINT_TYPE, DEFAULT_POINT_COLOR, pointColor, isExpiredPoint, visiblePoints, pointTypesInUse, todoPoints, expiredPoints, dueLabel, pointDueDate, normalizePointFilter} from './map-points.js';

const today = '2026-12-10';
const pts = [
  {id: 'a', type: 'À faire', dueDate: '2026-12-09'},
  {id: 'b', type: 'À faire', dueDate: '2026-12-10'},
  {id: 'c', type: 'À faire'},
  {id: 'd', type: 'Bâtiment', dueDate: '2020-01-01'},
  {id: 'e', type: 'Fossé'},
  {id: 'f', type: 'Fossé', deletedAt: '2026-12-01'},
  {id: 'g', type: 'Type importé'}
];

test('chaque type a sa propre couleur, un type inconnu garde le brun d’origine', () => {
  const colors = POINT_TYPES.filter(type => type !== 'Autre').map(pointColor);
  assert.equal(new Set(colors).size, colors.length);
  assert.ok(!colors.includes(DEFAULT_POINT_COLOR));
  assert.equal(pointColor('Type importé'), DEFAULT_POINT_COLOR);
  assert.equal(pointColor(undefined), DEFAULT_POINT_COLOR);
  assert.ok(POINT_TYPES.includes('Fossé') && POINT_TYPES[0] === TODO_POINT_TYPE);
});

test('un point « à faire » disparaît le lendemain de son échéance, pas le jour même ; sans date il reste', () => {
  assert.equal(isExpiredPoint(pts[0], today), true);
  assert.equal(isExpiredPoint(pts[1], today), false);
  assert.equal(isExpiredPoint(pts[2], today), false);
  assert.equal(isExpiredPoint(pts[3], today), false, 'seule une échéance de point « à faire » compte');
  assert.equal(isExpiredPoint({type: 'À faire', dueDate: 'demain'}, today), false);
  assert.deepEqual(expiredPoints(pts, today).map(p => p.id), ['a']);
});

test('filtre : tous, aucun, un type ; supprimés et échus jamais affichés', () => {
  assert.deepEqual(visiblePoints(pts, {today}).map(p => p.id), ['b', 'c', 'd', 'e', 'g']);
  assert.deepEqual(visiblePoints(pts, {filter: 'none', today}), []);
  assert.deepEqual(visiblePoints(pts, {filter: 'Fossé', today}).map(p => p.id), ['e']);
  assert.deepEqual(visiblePoints(pts, {filter: 'À faire', today}).map(p => p.id), ['b', 'c']);
  assert.equal(normalizePointFilter(''), 'all');
  assert.equal(normalizePointFilter(null), 'all');
});

test('types en usage dans l’ordre de la liste, puis les autres', () => {
  assert.deepEqual(pointTypesInUse(pts, today), ['À faire', 'Bâtiment', 'Fossé', 'Type importé']);
});

test('« Supprimer les points à faire » vise tous les points à faire non supprimés, échus compris', () => {
  assert.deepEqual(todoPoints(pts).map(p => p.id), ['a', 'b', 'c']);
});

test('libellé et lecture de l’échéance', () => {
  assert.equal(dueLabel(pts[1]), 'jusqu’au 10/12/2026');
  assert.equal(dueLabel(pts[2]), '');
  assert.equal(dueLabel(pts[3]), '');
  assert.equal(pointDueDate({dueDate: '2026-1-5'}), null);
});
