// Refonte Matériel : logique pure de l’accueil Matériel et de la liste Engins (materiel-refonte-model.js, materiel-refonte-ui.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  remainingHours, equipmentStatus, buildEquipmentRow, filterCounts, filterRows, heroRow, consumptionSummary, MATERIEL_TOOLS,
} from './materiel-refonte-model.js';
import {renderEnginsHtml, renderMaterielHubHtml} from './materiel-refonte-ui.js';

const machines = [
  {id: 'm1', nom: 'Tracteur New Holland T6', location: 'Grand Champ', currentMeter: 3412, maintenanceDue: 3475, status: ''},
  {id: 'm2', nom: 'Pulvérisateur Hardi', location: 'Les Noues', currentMeter: 1248, maintenanceDue: 1240, status: ''},
  {id: 'm3', nom: 'Semoir Kuhn', location: 'La Côte', currentMeter: 2960, maintenanceDue: 3020, status: ''},
  {id: 'm4', nom: 'Télescopique Manitou', location: 'Le Pré Bas', currentMeter: 2087, maintenanceDue: 2200, status: 'Panne'},
];
const records = [{id: 'r1', equipmentId: 'm2', type: 'Contrôle pulvé', date: '2026-06-02'}];
const fmt = n => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2}).format(n);
const dateFr = iso => iso.split('-').reverse().join('/');
const rows = machines.map(m => buildEquipmentRow(m, records, {fmt, dateFr}));

test('heures restantes : valeurs manquantes donnent null, dépassement négatif', () => {
  assert.equal(remainingHours({currentMeter: '1 248', maintenanceDue: '1 240'}), -8);
  assert.equal(remainingHours({currentMeter: 'x', maintenanceDue: 10}), null);
  assert.equal(remainingHours({maintenanceDue: 10}), null);
});

test('statut : panne, entretien dû au compteur, statut libre, disponible', () => {
  assert.deepEqual(equipmentStatus({status: 'Panne'}).key, 'panne');
  assert.equal(equipmentStatus({status: 'Entretien prévu'}).key, 'due');
  assert.deepEqual(equipmentStatus({}, -8), {key: 'due', label: 'Entretien dû', tone: 'is-late'});
  assert.deepEqual(equipmentStatus({status: 'Réservé'}, 50), {key: 'ok', label: 'Réservé', tone: ''});
  assert.deepEqual(equipmentStatus({}, 60), {key: 'ok', label: 'Disponible', tone: 'is-today'});
});

test('ligne engin : sous-ligne reprend emplacement, dernier entretien, compteur et reste', () => {
  const pulv = rows.find(r => r.id === 'm2');
  assert.equal(pulv.subline.replace(/\s/g, " "), 'Les Noues · dernier entretien : Contrôle pulvé · 02/06/2026 · 1 248 h');
  const semoir = rows.find(r => r.id === 'm3');
  assert.equal(semoir.subline.replace(/\s/g, " "), 'La Côte · 2 960 h · entretien dans 60 h');
  const vide = buildEquipmentRow({id: 'x', nom: 'Sans données'}, [], {fmt, dateFr});
  assert.equal(vide.subline, 'Touchez pour noter un entretien');
});

test('filtres : compteurs Tous 4, À entretenir 1, Panne 1 (maquette)', () => {
  assert.deepEqual(filterCounts(rows), {tous: 4, due: 1, panne: 1});
  assert.deepEqual(filterRows(rows, 'due').map(r => r.id), ['m2']);
  assert.deepEqual(filterRows(rows, 'panne').map(r => r.id), ['m4']);
  assert.equal(filterRows(rows, 'inconnu').length, 4);
});

test('tuile Maintenant : entretien dû le plus urgent, puis panne, sinon rien', () => {
  assert.equal(heroRow(rows).id, 'm2');
  const dueTwo = [...rows, {...rows[0], id: 'z', nom: 'Z', remaining: -30, status: {key: 'due'}}];
  assert.equal(heroRow(dueTwo).id, 'z');
  assert.equal(heroRow(rows.filter(r => r.status.key === 'panne')).id, 'm4');
  assert.equal(heroRow(rows.filter(r => r.status.key === 'ok')), null);
});

test('tuile Consommation : écart le plus fort, sans relevé ignoré', () => {
  const conso = id => ({
    m1: {last: {lph: 9.8}, reference: 8.3, drift: 18, alert: true, average: 8.3},
    m2: {last: null, reference: null, drift: null, alert: false, average: null},
  })[id] ?? null;
  const s = consumptionSummary(machines, conso);
  assert.equal(s.id, 'm1');
  assert.equal(s.lph, 9.8);
  assert.equal(consumptionSummary(machines, () => null), null);
});

test('outils de l’accueil : cinq entrées, Engins ouvre la page Engins, les autres des actions existantes', () => {
  assert.equal(MATERIEL_TOOLS.length, 5);
  assert.deepEqual(MATERIEL_TOOLS.map(t => t.action), ['materiel-engins', 'open-fuel', 'open-machine-costs', 'new-machine-mission', 'open-integrations']);
});

test('rendu liste : filtres, actions 48/56 gérées par CSS, QR en pied, aucun élément perdu', () => {
  const html = renderEnginsHtml({rows, counts: filterCounts(rows), filter: 'due', qrCount: 4});
  assert.match(html, /data-action="new-equipment"/);
  assert.match(html, /data-action="report-breakdown"/);
  assert.match(html, /data-action="materiel-filter" data-filter="due" aria-pressed="true"/);
  assert.match(html, /À entretenir · 1/);
  assert.match(html, /Pulvérisateur Hardi/);
  assert.doesNotMatch(html, /Semoir Kuhn/);
  assert.match(html, /data-action="print-qr-labels"[\s\S]*Étiquettes QR \/ NFC · 4/);
});

test('rendu liste : échappement des noms', () => {
  const html = renderEnginsHtml({rows: [{...rows[0], nom: '<b>x</b>'}], counts: {tous: 1, due: 0, panne: 0}, esc: s => String(s).replace(/</g, '&lt;')});
  assert.doesNotMatch(html, /<b>x<\/b>/);
});

test('rendu accueil : tuile Maintenant, outils visibles en A et repliés en B', () => {
  const conso = {nom: 'Tracteur T6', lph: 9.8, reference: 8.3, drift: 18, alert: true};
  const a = renderMaterielHubHtml({rows, consumption: conso, style: 'terroir'});
  assert.doesNotMatch(a, /Maintenant/);
  assert.match(a, /data-action="new-maintenance" data-id="m2" data-return="list"/);
  assert.match(a, /<section class="mat-tools-open"/);
  assert.doesNotMatch(a, /<details/);
  assert.match(a, /Entretien dû · Pulvérisateur Hardi/);
  assert.match(a, /1\s248 h, entretien prévu à 1\s240 h/);
  assert.match(a, /\+18 % par rapport à sa moyenne \(8,3 l\/h\)/);
  const b = renderMaterielHubHtml({rows, consumption: conso, style: 'champ'});
  assert.match(b, /mat-kicker mat-now-kicker">Maintenant/);
  assert.match(b, /<details class="mat-tools"><summary><span class="mat-tools-title">Outils · 5<\/span>/);
  assert.match(b, /<p class="mat-conso-big">9,8 <span>l\/h<\/span>/);
  for (const t of MATERIEL_TOOLS) assert.ok(b.includes(`data-action="${t.action}"`), t.action);
});

test('rendu accueil sans engin à entretenir', () => {
  const html = renderMaterielHubHtml({rows: [], consumption: null, style: 'terroir'});
  assert.match(html, /Aucun entretien à faire/);
});
