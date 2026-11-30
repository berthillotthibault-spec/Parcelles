// Accueil (refonte, étape 2) : chaque data-action du gabarit « Prochaine action » existe dans un gestionnaire réel,
// et le gabarit ne propose Démarrer que pour un travail en attente.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {nextActionButtonsHtml} from './home-view.js';
import {homeActions} from './home-model.js';

const root = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(resolve(root, f), 'utf8');
const handlerSources = readdirSync(root).filter(f => /^(app|work-actions|.*-actions)\.js$/.test(f)).map(read).join('\n');

const names = ['start-planned-work', 'postpone-work', 'postpone-task', 'finish-work', 'finish-task', 'edit-work', 'edit-task', 'open-field-mode', 'parcel-on-map'];

test('chaque action de l’accueil a un gestionnaire (app.js ou *-actions.js)', () => {
  for (const name of names) assert.ok(handlerSources.includes(`'${name}'`) || handlerSources.includes(`"${name}"`) || handlerSources.includes(`${name}:`), `gestionnaire absent : ${name}`);
});

test('gabarit : travail en attente → Démarrer, Reporter, Marquer comme fait, Carte', () => {
  const out = String(nextActionButtonsHtml({id: 'w1', type: 'Semis', status: 'À faire'}, 'work', {id: 'p1'}));
  assert.match(out, /data-action="start-planned-work" data-id="w1"/);
  assert.match(out, /data-action="postpone-work" data-id="w1"/);
  assert.match(out, /data-action="finish-work" data-id="w1"/);
  assert.match(out, /data-action="parcel-on-map" data-id="p1"/);
  assert.doesNotMatch(out, /edit-work/);
});

test('gabarit : travail en cours ni redémarré ni sans Ouvrir ; sans parcelle → Ouvrir', () => {
  const out = String(nextActionButtonsHtml({id: 'w2', status: 'En cours'}, 'work', null));
  assert.doesNotMatch(out, /start-planned-work/);
  assert.match(out, /data-action="edit-work" data-id="w2"/);
  assert.match(out, /Ouvrir/);
});

test('gabarit : tâche → Reporter à demain (postpone-task), jamais Démarrer', () => {
  const out = String(nextActionButtonsHtml({id: 't1', title: 'Clôture', status: 'À faire'}, 'task', null));
  assert.match(out, /data-action="postpone-task" data-id="t1"/);
  assert.doesNotMatch(out, /start-planned-work/);
});

// Vérification adverse (étape accueil) : sans parcelle, « Ouvrir » ne doit apparaître qu’une fois (il doublait pour une tâche et un travail en cours).
test('gabarit : une seule action « Ouvrir » sans parcelle (tâche ou travail en cours)', () => {
  const task = String(nextActionButtonsHtml({id: 't2', title: 'Clôture', status: 'À faire'}, 'task', null));
  const ongoing = String(nextActionButtonsHtml({id: 'w4', status: 'En cours'}, 'work', null));
  assert.equal(task.match(/>Ouvrir</g).length, 1);
  assert.equal(ongoing.match(/>Ouvrir</g).length, 1);
});

test('gabarit : élément fait → rien', () => {
  assert.equal(String(nextActionButtonsHtml({id: 'w3', status: 'Terminé'}, 'work', null)), '');
  assert.equal(homeActions({kind: 'work', item: {id: 'w3', status: 'Terminé'}}).start, null);
});
