import test from 'node:test';
import assert from 'node:assert/strict';
import {locateSlot, grazingPillCount, syncLocateSlot, renderGrazingPill, currentStyle} from './map-refonte-controls.js';
import {sortEtatLegend, ETAT_LEGEND_ORDER} from './map-legend.js';
import {ETAT_PALETTE} from './map-render.js';

// Faux nœud DOM minimal : append, insertBefore, parentElement, querySelector par classe.
function node(className = '') {
  const n = {className, children: [], parentElement: null, dataset: {}, hidden: false, textContent: '', innerHTML: ''};
  const detach = child => {
    if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(c => c !== child);
    child.parentElement = n;
  };
  n.append = child => { detach(child); n.children.push(child); };
  n.insertBefore = (child, ref) => {
    detach(child);
    const index = ref ? n.children.indexOf(ref) : -1;
    if (index < 0) n.children.push(child); else n.children.splice(index, 0, child);
  };
  n.querySelector = selector => {
    if (selector === '.map-grazing-pill-count') return n.countSpan ??= {textContent: ''};
    const cls = selector.replace('.', '');
    return n.children.find(c => c.className.split(' ').includes(cls)) ?? null;
  };
  return n;
}

function fakeDoc({withLocate = true, style = 'terroir'} = {}) {
  const bar = node('map-topbar'), controls = node('map-controls'), stage = node('map-stage');
  const tools = node('map-circle-button map-tools-launcher');
  const multiple = node('map-circle-button');
  const locate = node('map-circle-button');
  locate.dataset.action = 'locate';
  controls.children = [multiple, tools];
  multiple.parentElement = controls; tools.parentElement = controls;
  if (withLocate) { controls.children.splice(1, 0, locate); locate.parentElement = controls; }
  const pills = new Map();
  const doc = {
    documentElement: {dataset: {style}},
    querySelector(selector) {
      if (selector === '[data-action="locate"]') return withLocate ? locate : null;
      if (selector === '.map-topbar') return bar;
      if (selector === '.map-controls') return controls;
      if (selector === '.map-stage') return stage;
      return null;
    },
    getElementById(id) { return pills.get(id) ?? null; },
    createElement() {
      const pill = node('');
      pill.querySelector = () => (pill.countSpan ??= {textContent: ''});
      return pill;
    },
  };
  // Le faux DOM retrouve la pastille créée par ensureGrazingPill via l'ajout dans la scène.
  const originalAppend = stage.append;
  stage.append = child => { originalAppend(child); child.id = 'map-grazing-pill'; pills.set('map-grazing-pill', child); };
  return {doc, bar, controls, stage, locate, tools, multiple};
}

test('emplacement de « Ma position » : barre en B, colonne en A', () => {
  assert.equal(locateSlot('champ'), 'topbar');
  assert.equal(locateSlot('terroir'), 'controls');
  assert.equal(locateSlot(undefined), 'controls');
});

test('syncLocateSlot déplace le bouton dans la barre en B, puis le remet avant « Outils » en A', () => {
  const {doc, bar, controls, locate, tools} = fakeDoc({style: 'champ'});
  assert.equal(syncLocateSlot(doc, 'champ'), 'topbar');
  assert.equal(locate.parentElement, bar);
  assert.equal(syncLocateSlot(doc, 'champ'), 'topbar');
  assert.equal(bar.children.filter(c => c === locate).length, 1);
  assert.equal(syncLocateSlot(doc, 'terroir'), 'controls');
  assert.equal(locate.parentElement, controls);
  assert.ok(controls.children.indexOf(locate) < controls.children.indexOf(tools));
});

test('syncLocateSlot sans bouton « locate » ne lève pas d’erreur', () => {
  const {doc} = fakeDoc({withLocate: false});
  assert.equal(syncLocateSlot(doc, 'champ'), null);
});

test('pastille « animaux au pré » : somme des animaux des sessions en cours', () => {
  const day = new Date('2026-11-15T12:00:00');
  const sessions = [
    {id: 'a', parcelId: 'p1', startDate: '2026-11-01', animals: ['v1', 'v2']},
    {id: 'b', parcelId: 'p2', startDate: '2026-11-10', animalsCount: 5},
    {id: 'c', parcelId: 'p3', startDate: '2026-11-01', endDate: '2026-11-10', animalsCount: 40},
    {id: 'd', parcelId: 'p4', startDate: '2026-12-01', animalsCount: 30},
    {id: 'e', parcelId: 'p5', startDate: '2026-11-01', deletedAt: '2026-11-02', animalsCount: 30},
  ];
  assert.equal(grazingPillCount(sessions, day), 7);
  assert.equal(grazingPillCount([], day), 0);
  assert.equal(grazingPillCount(undefined, day), 0);
});

test('pastille : visible seulement en B avec un nombre positif', () => {
  const {doc, stage} = fakeDoc({style: 'champ'});
  assert.equal(renderGrazingPill(doc, {count: 24, style: 'champ'}), true);
  const pill = stage.children.find(c => c.id === 'map-grazing-pill');
  assert.equal(pill.hidden, false);
  assert.equal(pill.querySelector().textContent, '24');
  assert.equal(renderGrazingPill(doc, {count: 24, style: 'terroir'}), false);
  assert.equal(pill.hidden, true);
  assert.equal(renderGrazingPill(doc, {count: 0, style: 'champ'}), false);
  assert.equal(pill.hidden, true);
  assert.equal(stage.children.filter(c => c.id === 'map-grazing-pill').length, 1);
});

test('style courant : champ si data-style vaut champ, sinon terroir', () => {
  assert.equal(currentStyle({documentElement: {dataset: {style: 'champ'}}}), 'champ');
  assert.equal(currentStyle({documentElement: {dataset: {style: 'terroir'}}}), 'terroir');
  assert.equal(currentStyle({documentElement: {dataset: {}}}), 'terroir');
});

test('ordre de la légende État : A et B conformes à rep-figma-A §8 et rep-figma-B §5', () => {
  const groups = ['À jour', 'En retard', 'Travail prévu', 'Au pré', 'À éviter'].map(label => ({label, count: 1}));
  assert.deepEqual(sortEtatLegend(groups, 'terroir').map(g => g.label),
    ['Travail prévu', 'À éviter', 'En retard', 'Au pré', 'À jour']);
  assert.deepEqual(sortEtatLegend(groups, 'champ').map(g => g.label),
    ['À jour', 'Travail prévu', 'À éviter', 'En retard', 'Au pré']);
});

test('libellés de l’ordre = libellés de ETAT_PALETTE (pas de dérive)', () => {
  const labels = Object.values(ETAT_PALETTE).map(entry => entry.label).sort();
  assert.deepEqual([...ETAT_LEGEND_ORDER.terroir].sort(), labels);
  assert.deepEqual([...ETAT_LEGEND_ORDER.champ].sort(), labels);
});

test('tri de l’état : libellé inconnu en fin, entrée non modifiée', () => {
  const groups = [{label: 'Inconnu'}, {label: 'En retard'}, {label: 'Travail prévu'}];
  const sorted = sortEtatLegend(groups, 'terroir');
  assert.deepEqual(sorted.map(g => g.label), ['Travail prévu', 'En retard', 'Inconnu']);
  assert.equal(groups[0].label, 'Inconnu');
  assert.deepEqual(sortEtatLegend(null, 'champ'), []);
});
