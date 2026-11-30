// Refonte : appui long sur le « + » (plus-hold.js) ouvre la dictée ; appui court, mouvement, viewer et autres cibles ne l'ouvrent pas.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bindPlusHold} from './plus-hold.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Faux document : enregistre les écouteurs ; une cible « + » est reconnue par closest('.nav-plus').
function fixture({role = null} = {}) {
  const listeners = {};
  const doc = {
    documentElement: {dataset: role ? {role} : {}},
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
  };
  const plus = {closest: sel => (sel === '.nav-plus' ? plus : null)};
  const other = {closest: () => null};
  let calls = 0;
  bindPlusHold({doc, onHold: () => { calls += 1; }});
  const send = (type, target, extra = {}) => {
    const event = {target, clientX: 0, clientY: 0, button: 0, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra};
    for (const fn of listeners[type] || []) fn(event);
    return event;
  };
  return {plus, other, send, calls: () => calls};
}

test('appui long sur le « + » (450 ms) ouvre la dictée une seule fois et avale le click suivant', async () => {
  const f = fixture();
  f.send('pointerdown', f.plus);
  await wait(500);
  assert.equal(f.calls(), 1);
  const click = f.send('click', f.plus);
  assert.equal(click.defaultPrevented, true, 'le click qui suit l’appui long doit être avalé');
  f.send('pointerup', f.plus);
  assert.equal(f.calls(), 1);
});

test('appui court sur le « + » : pas de dictée, le click passe (saisie)', async () => {
  const f = fixture();
  f.send('pointerdown', f.plus);
  f.send('pointerup', f.plus);
  await wait(500);
  assert.equal(f.calls(), 0);
  assert.equal(f.send('click', f.plus).defaultPrevented, false);
});

test('mouvement de plus de 8 px annule l’appui long', async () => {
  const f = fixture();
  f.send('pointerdown', f.plus, {clientX: 100, clientY: 100});
  f.send('pointermove', f.plus, {clientX: 115, clientY: 100});
  await wait(500);
  assert.equal(f.calls(), 0);
});

test('un petit mouvement (moins de 8 px) ne l’annule pas', async () => {
  const f = fixture();
  f.send('pointerdown', f.plus, {clientX: 100, clientY: 100});
  f.send('pointermove', f.plus, {clientX: 103, clientY: 102});
  await wait(500);
  assert.equal(f.calls(), 1);
});

test('appui long sur une autre cible : rien', async () => {
  const f = fixture();
  f.send('pointerdown', f.other);
  await wait(500);
  assert.equal(f.calls(), 0);
});

test('lecteur (viewer) : l’appui long est inerte', async () => {
  const f = fixture({role: 'viewer'});
  f.send('pointerdown', f.plus);
  await wait(500);
  assert.equal(f.calls(), 0);
});

test('bouton secondaire (clic droit) : pas d’appui long', async () => {
  const f = fixture();
  f.send('pointerdown', f.plus, {button: 2});
  await wait(500);
  assert.equal(f.calls(), 0);
});
