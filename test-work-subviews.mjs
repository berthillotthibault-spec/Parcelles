// n° 36 — Sous-vues de Travaux : routes et navigation clavier.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWorkRoute, workSubviewHash, normalizeSubview, normalizeCalendarMode, nextTabIndex, WORK_SUBVIEWS, WORK_BAR, workScope, scopeLabel} from './work-subviews.js';

test('parseWorkRoute reconnaît #work et ses sous-vues, ignore les autres routes', () => {
  assert.equal(parseWorkRoute('work'), 'list');
  assert.equal(parseWorkRoute('#work/calendar'), 'calendar');
  assert.equal(parseWorkRoute('work/tasks'), 'tasks');
  assert.equal(parseWorkRoute('work/chantiers'), 'chantiers');
  assert.equal(parseWorkRoute('work/inconnu'), 'list');
  assert.equal(parseWorkRoute('map'), null);
  assert.equal(parseWorkRoute('parcel/work'), null);
  assert.equal(parseWorkRoute(''), null);
});

test('workSubviewHash est l’inverse de parseWorkRoute', () => {
  for (const sub of WORK_SUBVIEWS) assert.equal(parseWorkRoute(workSubviewHash(sub)), sub);
  assert.equal(workSubviewHash('list'), '#work');
  assert.equal(workSubviewHash('n’importe quoi'), '#work');
});

test('normalisations', () => {
  assert.equal(normalizeSubview('tasks'), 'tasks');
  assert.equal(normalizeSubview(undefined), 'list');
  assert.equal(normalizeCalendarMode('week'), 'week');
  assert.equal(normalizeCalendarMode('jour'), 'month');
});

test('nextTabIndex : flèches en boucle, Début et Fin', () => {
  assert.equal(nextTabIndex(0, 'ArrowRight', 4), 1);
  assert.equal(nextTabIndex(3, 'ArrowRight', 4), 0);
  assert.equal(nextTabIndex(0, 'ArrowLeft', 4), 3);
  assert.equal(nextTabIndex(2, 'Home', 4), 0);
  assert.equal(nextTabIndex(1, 'End', 4), 3);
  assert.equal(nextTabIndex(1, 'Enter', 4), 1);
  assert.equal(nextTabIndex(0, 'ArrowRight', 0), -1);
});

test('barre du Planning : trois choix ; toute autre liste a un nom, rappelé à l’écran', () => {
  assert.deepEqual(WORK_BAR, ['today', 'week', 'calendar']);
  assert.equal(workScope('list', 'today'), 'today');
  assert.equal(workScope('list', 'history'), 'history');
  assert.equal(workScope('week', 'history'), 'week');
  assert.equal(workScope('tasks', 'today'), 'tasks');
  for (const scope of WORK_BAR) assert.equal(scopeLabel(scope), '', `${scope} : déjà écrit dans la barre`);
  for (const scope of ['upcoming', 'overdue', 'history', 'team', 'tasks', 'chantiers']) assert.ok(scopeLabel(scope), scope);
});
