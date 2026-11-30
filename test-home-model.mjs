// Accueil « Aujourd’hui » (refonte, étape 2) : modèle pur home-model.js (sans DOM).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeRows, homeNow, homeCounts, homeActions} from './home-model.js';

const work = (id, extra = {}) => ({kind: 'work', item: {id, type: 'Travail', status: 'À faire', ...extra}});
const task = (id, extra = {}) => ({kind: 'task', item: {id, title: 'Tâche', status: 'À faire', ...extra}});

test('homeRows : retard en tête, puis par heure, puis « Journée », puis faits', () => {
  const late = {...work('late', {plannedDate: '2026-11-21'}), overdue: true};
  const rows = homeRows({
    pending: [work('j', {}), work('h1400', {startTime: '14:00'}), task('h0830', {startTime: '08:30'}), late],
    done: [{kind: 'work', item: {id: 'd1', type: 'Semis', status: 'Terminé'}}, {kind: 'work', item: {id: 'h1400'}}],
  });
  assert.deepEqual(rows.late.map(e => e.item.id), ['late']);
  assert.deepEqual(rows.timed.map(e => e.item.id), ['h0830', 'h1400']);
  assert.deepEqual(rows.day.map(e => e.item.id), ['j']);
  // « h1400 » est ouvert : il n’apparaît pas une seconde fois parmi les faits.
  assert.deepEqual(rows.done.map(e => e.item.id), ['d1']);
  assert.equal(rows.done[0].isDone, true);
});

test('homeRows : listes vides sans erreur', () => {
  assert.deepEqual(homeRows(), {late: [], timed: [], day: [], done: []});
});

test('homeNow : travail en cours d’abord, sinon premier daté à partir de l’heure', () => {
  const rows = homeRows({pending: [work('a', {startTime: '08:30'}), work('b', {startTime: '14:00', status: 'En cours'}), work('c', {startTime: '17:00'})]});
  assert.equal(homeNow(rows, '09:00').item.id, 'b');
  const rows2 = homeRows({pending: [work('a', {startTime: '08:30'}), work('c', {startTime: '17:00'})]});
  assert.equal(homeNow(rows2, '09:00').item.id, 'c');
  assert.equal(homeNow(rows2, '18:00'), null);
  assert.equal(homeNow(homeRows(), '09:00'), null);
});

test('homeCounts : ordre fixe, compteurs facultatifs vides masqués', () => {
  const counts = homeCounts({today: 4, late: 1, decisions: 0, calvings: 2, alerts: 0, animals: 0});
  assert.deepEqual(counts.map(c => c.key), ['today', 'late', 'decisions', 'calvings', 'alerts', 'grazing']);
  assert.equal(counts.find(c => c.key === 'late').tone, 'late');
  assert.equal(counts.find(c => c.key === 'today').hidden, false);
  assert.equal(counts.find(c => c.key === 'late').hidden, false);
  assert.equal(counts.find(c => c.key === 'decisions').hidden, true);
  assert.equal(counts.find(c => c.key === 'calvings').hidden, false);
  assert.equal(counts.find(c => c.key === 'grazing').label, 'animal au pré');
  assert.equal(homeCounts({animals: 3}).find(c => c.key === 'grazing').label, 'animaux au pré');
});

test('homeActions : Démarrer seulement pour un travail en attente, Reporter à demain', () => {
  const pending = homeActions({kind: 'work', item: {id: 'w', status: 'À faire'}});
  assert.equal(pending.start.action, 'start-planned-work');
  assert.equal(pending.postpone.action, 'postpone-work');
  assert.equal(pending.finish.action, 'finish-work');
  const ongoing = homeActions({kind: 'work', item: {id: 'w', status: 'En cours'}});
  assert.equal(ongoing.start.action, 'edit-work'); // déjà commencé : on ouvre, on ne redémarre pas
  const running = homeActions({kind: 'work', item: {id: 'w', status: 'À faire'}}, {running: true});
  assert.equal(running.start.action, 'open-field-mode');
});

test('homeActions : tâche en attente → Ouvrir, postpone-task, finish-task', () => {
  const t = homeActions({kind: 'task', item: {id: 't', status: 'À faire'}});
  assert.equal(t.start.action, 'edit-task');
  assert.equal(t.postpone.action, 'postpone-task');
  assert.equal(t.finish.action, 'finish-task');
});

test('homeActions : élément fait ou inconnu → aucune action', () => {
  const done = homeActions({kind: 'work', item: {id: 'w', status: 'Terminé'}});
  assert.deepEqual([done.start, done.postpone, done.finish, done.open], [null, null, null, null]);
  assert.equal(homeActions({kind: 'task', item: {id: 't', status: 'Terminé'}}).postpone, null);
});
