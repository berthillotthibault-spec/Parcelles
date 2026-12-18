// 10.62 : document unique (DUERP), logique pure. Données fictives.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WORK_UNITS, buildUnits, unitTemplates, riskScore, riskLevel, validateDuer, prioritizedRisks, duerSummary, currentDuer,
  duerVersions, nextVersionNumber, versionPayload, duerBoardDoc, duerPdfBlocks, duerNoticeHtml, unitSheets, newRisk,
} from './duer.js';
import {duerReminder, duerReviewInfo, duerComplianceCheck, DUER_YEARLY_FROM} from './regulated-ops.js';
import {emptyState} from './state.js';

const TODAY = '2026-12-18';
const rec = (kind, id, extra = {}) => ({id, farmKind: kind, format: 'Parcelles', name: id, updatedAt: 1, ...extra});
function stateWith(...records) {
  const s = emptyState();
  s.integrationImports = records;
  return s;
}
const risk = (id, label, extra = {}) => ({id, label, frequency: null, gravity: null, existing: '', planned: '', dueDate: '', doneAt: null, ...extra});
const duerOf = (headcount, units, extra = {}) => rec('duer', 'duer_1', {headcount, units, reviewedAt: '', ...extra});

test('la pesée est fréquence × gravité, et seulement quand les deux sont notées', () => {
  assert.equal(riskScore({frequency: 3, gravity: 4}), 12);
  assert.equal(riskScore({frequency: 3, gravity: null}), null);
  assert.equal(riskScore({frequency: 0, gravity: 2}), null);
  assert.equal(riskScore({frequency: 5, gravity: 2}), null);
  assert.equal(riskScore({frequency: '2', gravity: '2'}), 4);
  assert.equal(riskLevel(null), 'none');
  assert.equal(riskLevel(9), 'high');
  assert.equal(riskLevel(4), 'medium');
  assert.equal(riskLevel(3), 'low');
});

test('aucun risque n’est pré-validé : les gabarits ne sortent qu’avec les cases cochées', () => {
  const templates = unitTemplates();
  assert.equal(templates.length, WORK_UNITS.length);
  assert.ok(templates.every(u => u.risks.length >= 2), 'chaque unité propose des risques');
  assert.deepEqual(buildUnits({unitIds: ['traite'], ticked: []}), [{id: 'traite', name: 'Traite', risks: []}]);
  const units = buildUnits({unitIds: ['traite', 'lisier'], ticked: ['lisier.1']});
  assert.deepEqual(units.map(u => u.id), ['traite', 'lisier'], 'une unité retenue reste, même sans risque coché');
  assert.equal(units[0].risks.length, 0);
  assert.equal(units[1].risks.length, 1);
  assert.equal(units[1].risks[0].frequency, null);
  assert.equal(units[1].risks[0].doneAt, null);
});

test('validation : effectif entier 0 à 999, nom d’unité, libellé, fréquence et date valides', () => {
  assert.deepEqual(validateDuer({headcount: 0, units: [{name: 'Traite', risks: []}]}), []);
  assert.ok(validateDuer({headcount: -1, units: [{name: 'Traite', risks: []}]}).length > 0);
  assert.ok(validateDuer({headcount: 2.5, units: [{name: 'Traite', risks: []}]}).length > 0);
  assert.ok(validateDuer({headcount: 2, units: []}).length > 0);
  assert.ok(validateDuer({headcount: 2, units: [{name: 'Traite', risks: [risk('a', 'Chute', {frequency: 7})]}]}).length > 0);
  assert.ok(validateDuer({headcount: 2, units: [{name: 'Traite', risks: [risk('a', 'Chute', {dueDate: '2026-13-40'})]}]}).length > 0);
});

test('priorités : mesures en retard d’abord, puis fréquence × gravité décroissante, puis non notés', () => {
  const duer = duerOf(3, [{id: 'u', name: 'Unité', risks: [
    risk('a', 'Non noté'),
    risk('b', 'Modéré', {frequency: 2, gravity: 2}),
    risk('c', 'Grave', {frequency: 4, gravity: 4}),
    risk('d', 'En retard', {frequency: 1, gravity: 1, planned: 'Garde-corps', dueDate: '2026-11-01'}),
    risk('e', 'Fait', {frequency: 4, gravity: 4, planned: 'Fait', dueDate: '2026-11-01', doneAt: 1}),
  ]}]);
  const order = prioritizedRisks(duer, {today: TODAY}).map(r => r.risk.label);
  assert.deepEqual(order, ['En retard', 'Fait', 'Grave', 'Modéré', 'Non noté']);
  const late = prioritizedRisks(duer, {today: TODAY})[0];
  assert.equal(late.overdue, true);
  assert.equal(prioritizedRisks(duer, {today: TODAY})[2].overdue, false, 'une mesure faite n’est jamais en retard');
});

test('résumé et fiches par unité', () => {
  const duer = duerOf(3, [{id: 'u', name: 'Unité', risks: [risk('a', 'X', {frequency: 2, gravity: 3, planned: 'Filet', dueDate: '2026-12-01'})]}]);
  const s = duerSummary(duer, {today: TODAY});
  assert.deepEqual({headcount: s.headcount, units: s.units, risks: s.risks, scored: s.scored, planned: s.planned, overdue: s.overdue}, {headcount: 3, units: 1, risks: 1, scored: 1, planned: 1, overdue: 1});
  const sheet = unitSheets(duer, {today: TODAY})[0];
  assert.equal(sheet.name, 'Unité');
  assert.equal(sheet.risks[0].overdue, true);
  assert.equal(sheet.risks[0].level, 'medium');
});

test('versions : numéro suivant, raison obligatoire, instantané figé', () => {
  const duer = duerOf(12, [{id: 'u', name: 'Unité', risks: [risk('a', 'X', {frequency: 1, gravity: 1})]}]);
  const s = stateWith(duer, rec('duerVersion', 'v1', {number: 1, at: Date.parse('2026-06-01T10:00:00')}), rec('duerVersion', 'v2', {number: 2, at: Date.parse('2026-09-01T10:00:00')}));
  assert.deepEqual(duerVersions(s).map(v => v.number), [2, 1]);
  assert.equal(nextVersionNumber(s), 3);
  assert.equal(nextVersionNumber(emptyState()), 1);
  assert.throws(() => versionPayload(duer, {number: 3, reason: ''}), /raison/);
  const payload = versionPayload(duer, {number: 3, at: Date.parse('2026-12-18T09:00:00'), by: 'Alice', reason: '  Nouveau bâtiment  ', today: TODAY});
  assert.equal(payload.reason, 'Nouveau bâtiment');
  assert.equal(payload.snapshot.units[0].risks[0].label, 'X');
  assert.equal(payload.summary.headcount, 12);
  duer.units[0].risks[0].label = 'Modifié après coup';
  assert.equal(payload.snapshot.units[0].risks[0].label, 'X', 'l’instantané ne suit pas les modifications suivantes');
});

test('carnet terrain : lignes courtes, aucune donnée client ni prix', () => {
  assert.equal(duerBoardDoc(emptyState()), null);
  const doc = duerBoardDoc(stateWith(duerOf(2, [{id: 'u', name: 'Traite', risks: [risk('a', 'Glissade', {existing: 'Tapis', planned: 'Caillebotis'})]}])));
  assert.equal(doc.id, 'duer');
  assert.equal(doc.version, 0);
  assert.ok(doc.lines.some(l => l.t === 'h' && l.x === 'Traite'));
  assert.ok(doc.lines.some(l => l.t === 'li' && l.x.includes('Prévention : Tapis') && l.x.includes('Prévu : Caillebotis')));
  assert.ok(!JSON.stringify(doc).match(/client|prix|€|téléphone/i));
});

test('PDF : blocs valides pour flowPdf, rappel de conservation et sources', () => {
  const duer = duerOf(12, [{id: 'u', name: 'Traite', risks: [risk('a', 'Glissade', {frequency: 3, gravity: 3})]}]);
  const blocks = duerPdfBlocks(duer, {farm: 'Ferme test', today: TODAY});
  assert.ok(blocks.every(b => typeof b.type === 'string'));
  assert.ok(blocks.some(b => b.type === 'note' && b.text.includes('40 ans')));
  assert.ok(blocks.some(b => b.type === 'li' && b.text.includes('niveau Élevé')));
  const version = {number: 2, at: Date.parse('2026-12-01T10:00:00'), reason: 'Test', snapshot: {units: []}};
  assert.ok(duerPdfBlocks(duer, {version, today: TODAY}).some(b => b.text && b.text.includes('Version 2')));
});

test('avis d’affichage : échappé, sans script, avec le titre', () => {
  const html = duerNoticeHtml({farm: '<b>Ferme</b>', contact: 'Jean & Co', lastDate: '01/12/2026'});
  assert.ok(html.includes('<title>Avis d’affichage'));
  assert.ok(html.includes('&lt;b&gt;Ferme&lt;/b&gt;'));
  assert.ok(html.includes('Jean &amp; Co'));
  assert.ok(!/<script/i.test(html));
  assert.ok(html.includes('anciens salariés'));
});

test('rappel et conformité : aucun document, pas de ligne ; moins de 11 salariés, pas d’alerte', () => {
  assert.equal(DUER_YEARLY_FROM, 11);
  assert.equal(duerReminder(emptyState(), {today: TODAY}), null);
  assert.equal(duerComplianceCheck(emptyState(), {today: TODAY}), null);
  const small = stateWith(duerOf(5, [], {reviewedAt: '2025-01-01'}));
  assert.equal(duerReminder(small, {today: TODAY}), null, 'moins de 11 salariés : conseil seulement');
  assert.equal(duerComplianceCheck(small, {today: TODAY}).status, 'ok');
});

test('rappel : à partir de 11 salariés, dépassé après un an sans version', () => {
  const big = stateWith(duerOf(12, [], {reviewedAt: '2025-06-01'}));
  const info = duerReviewInfo(big, {today: TODAY});
  assert.equal(info.next, '2026-06-01');
  const row = duerReminder(big, {today: TODAY});
  assert.equal(row.id, 'deadline-duer');
  assert.equal(row.level, 'urgent');
  assert.equal(row.entity, 'duer');
  assert.equal(duerComplianceCheck(big, {today: TODAY}).status, 'ko');
});

test('rappel : une version récente met l’échéance un an plus tard ; proche = avertissement', () => {
  const at = Date.parse('2026-03-01T10:00:00');
  const s = stateWith(duerOf(20, []), rec('duerVersion', 'v1', {number: 1, at}));
  assert.equal(duerReviewInfo(s, {today: TODAY}).next, '2027-03-01');
  assert.equal(duerReminder(s, {today: TODAY}), null, 'à plus de 60 jours : rien à signaler');
  const near = stateWith(duerOf(20, []), rec('duerVersion', 'v1', {number: 1, at: Date.parse('2025-12-30T10:00:00')}));
  assert.equal(duerReminder(near, {today: TODAY}).level, 'warning');
});

test('currentDuer prend le plus récent et ignore les enregistrements supprimés', () => {
  const old = rec('duer', 'a', {updatedAt: 1}), fresh = rec('duer', 'b', {updatedAt: 5}), gone = rec('duer', 'c', {updatedAt: 9, deletedAt: 9});
  assert.equal(currentDuer(stateWith(old, fresh, gone)).id, 'b');
  assert.equal(currentDuer(emptyState()), null);
});

test('newRisk ne pré-remplit rien', () => {
  assert.deepEqual(newRisk('x.0', 'Libellé'), {id: 'x.0', label: 'Libellé', frequency: null, gravity: null, existing: '', planned: '', dueDate: '', doneAt: null});
});
