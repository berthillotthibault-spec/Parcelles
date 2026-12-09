// Phase 9 (10.57) : logique de l'espace gérant (admin-stats.js) et cohérence de admin.html / admin.js.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminState, paymentSchedule, monthlyRevenue, buildClients, summarize, filterClients, buildContacts, filterContacts,
  buildMessages, supportCounts, validateReply, toCsv, demoData} from './admin-stats.js';
import {declareSubscription, cancelTrial, addMonths} from './pricing.js';

const DAY = 86400000;
const NOW = new Date(2026, 11, 9, 12).getTime();
const sub = (plan, cycle, startDays, extra = {}) => ({...declareSubscription(plan, cycle, {now: NOW + startDays * DAY, uid: 'u'}), ...extra});

test('état vu par le gérant : sans forfait, essai, essai résilié, abonné, résilié', () => {
  assert.equal(adminState(undefined, {now: NOW}), 'none');
  assert.equal(adminState({plan: 'x'}, {now: NOW}), 'none');
  assert.equal(adminState(sub('solo', 'monthly', -10), {now: NOW}), 'trial');
  const s = sub('solo', 'monthly', -10);
  assert.equal(adminState(cancelTrial(s, {now: NOW}), {now: NOW}), 'canceled');
  assert.equal(adminState(cancelTrial(s, {now: NOW}), {now: NOW + 200 * DAY}), 'ended');
  assert.equal(adminState(sub('team', 'annual', -100), {now: NOW}), 'active');
});

test('échéances : premier débit à la fin de l’essai, puis chaque mois ou chaque année ; rien pour un essai résilié', () => {
  const m = sub('solo', 'monthly', -150);
  const pm = paymentSchedule(m, {until: NOW});
  assert.equal(pm[0].at, m.trialEndsAt);
  assert.ok(pm.every(p => p.amount === 12));
  assert.equal(pm.length, 2, 'fin d’essai il y a ~60 jours : 2 débits mensuels');
  const a = sub('team', 'annual', -500);
  const pa = paymentSchedule(a, {until: NOW});
  assert.deepEqual(pa.map(p => p.amount), [290, 290]);
  assert.equal(pa[1].at, addMonths(a.trialEndsAt, 12));
  assert.deepEqual(paymentSchedule(cancelTrial(sub('solo', 'monthly', -10), {now: NOW}), {until: NOW + 999 * DAY}), []);
  assert.deepEqual(paymentSchedule(sub('solo', 'monthly', -10), {until: NOW}), [], 'essai en cours : rien encore');
});

test('encaissements par mois : 12 mois passés puis 6 de prévision, essais en cours comptés dans la prévision', () => {
  const months = monthlyRevenue([sub('solo', 'monthly', -150), sub('pro', 'monthly', -30)], {now: NOW});
  assert.equal(months.length, 18);
  assert.equal(months.filter(m => m.forecast).length, 6);
  assert.equal(months[11].key, '2026-12');
  assert.equal(months[11].forecast, false);
  const total = months.reduce((s, m) => s + m.amount, 0);
  // Solo : débits d'oct. 2026 à juin 2027 (9 mois) ; ETA : début le 9 nov., fin d'essai le 9 févr. 2027, débits février à juin (5 mois).
  assert.equal(total, 9 * 12 + 5 * 59);
});

function fixture() {
  const workspaces = [
    {id: 'a', name: 'Ferme B', ownerUid: 'o1', createdAt: 1, subscription: sub('team', 'monthly', -120)},
    {id: 'b', name: 'Ferme A', ownerUid: 'o2', createdAt: 2, subscription: sub('solo', 'annual', -20)},
    {id: 'c', name: 'Sans forfait', ownerUid: 'o3', createdAt: 3},
    {id: 'd', name: 'Résiliée', ownerUid: 'o1', createdAt: 4, subscription: cancelTrial(sub('pro', 'monthly', -120), {now: NOW - 100 * DAY})}
  ];
  const members = [
    {workspaceId: 'a', uid: 'o1', email: 'Jean@Ex.fr', displayName: 'Jean', role: 'owner'},
    ...[1, 2, 3, 4, 5].map(i => ({workspaceId: 'a', uid: 'm' + i, email: `m${i}@ex.fr`, role: 'editor'})),
    {workspaceId: 'a', uid: 'gone', email: 'gone@ex.fr', role: 'viewer', memberExpiresAt: NOW - DAY},
    {workspaceId: 'b', uid: 'o2', email: 'anne@ex.fr', displayName: 'Anne', role: 'owner'},
    {workspaceId: 'b', uid: 'o1', email: 'jean@ex.fr', role: 'advisor'},
    {workspaceId: 'c', uid: 'o3', email: 'zoe@ex.fr', role: 'owner'},
    {workspaceId: 'd', uid: 'o1', email: 'jean@ex.fr', displayName: 'Jean', role: 'owner'}
  ];
  return {workspaces, members};
}

test('clients : propriétaire, membres actifs, forfait, revenu mensuel, dépassement du nombre d’utilisateurs', () => {
  const {workspaces, members} = fixture();
  const rows = buildClients(workspaces, members, {now: NOW});
  assert.deepEqual(rows.map(r => r.name), ['Ferme A', 'Ferme B', 'Résiliée', 'Sans forfait']);
  const a = rows.find(r => r.id === 'a');
  assert.equal(a.memberCount, 6, 'membre expiré ignoré');
  assert.equal(a.ownerEmail, 'Jean@Ex.fr');
  assert.equal(a.state, 'active');
  assert.equal(a.mrr, 29);
  assert.equal(a.overLimit, true, '6 utilisateurs pour Équipe (5)');
  assert.equal(rows.find(r => r.id === 'b').state, 'trial');
  assert.equal(rows.find(r => r.id === 'b').mrr, 0);
  assert.equal(rows.find(r => r.id === 'd').state, 'ended');
  const s = summarize(rows, {now: NOW});
  assert.equal(s.mrr, 29);
  assert.equal(s.arr, 348);
  assert.equal(s.pipeline, 10, 'Solo annuel : 10 mois payés pour 12, soit 10 € par mois');
  assert.equal(s.conversion, 50, '1 abonné, 1 résilié');
  assert.equal(s.trialsEndingSoon.length, 0);
  assert.equal(s.overLimit, 2, 'Équipe à 6 et Solo à 2 (conseiller compris)');
  assert.deepEqual(s.byPlan.map(p => [p.id, p.trial, p.active]), [['solo', 1, 0], ['team', 0, 1], ['pro', 0, 0]]);
  assert.deepEqual(filterClients(rows, {state: 'trial'}).map(r => r.id), ['b']);
  assert.deepEqual(filterClients(rows, {query: 'ZOE@'}).map(r => r.id), ['c']);
  assert.deepEqual(filterClients(rows, {query: 'resiliee'}).map(r => r.id), ['d'], 'accents ignorés');
});

test('contacts : uniques par adresse (casse ignorée), propriétaires d’abord, messages du support rattachés', () => {
  const {workspaces, members} = fixture();
  const rows = buildClients(workspaces, members, {now: NOW});
  const contacts = buildContacts(rows, [{uid: 'o1'}, {uid: 'x', contactEmail: 'Nouveau@ex.fr'}, {uid: 'o3', contactEmail: 'autre@ex.fr'}]);
  const jean = contacts.find(c => c.email === 'jean@ex.fr');
  assert.equal(jean.workspaces.length, 3);
  assert.equal(jean.owner, true);
  assert.deepEqual(jean.plans, ['Équipe'], 'forfait résilié non compté');
  assert.equal(jean.messages, 1);
  assert.ok(contacts.find(c => c.email === 'nouveau@ex.fr'), 'adresse laissée au support');
  assert.ok(contacts.slice(0, 3).every(c => c.owner));
  assert.equal(filterContacts(contacts, {owners: true}).length, 3);
  const msgs = buildMessages([{id: '1', uid: 'o1', createdAt: {toMillis: () => 5}, status: 'nouveau'}, {id: '2', uid: 'zz', createdAt: 9, status: 'resolu', contactEmail: 'q@ex.fr'}], contacts);
  assert.deepEqual(msgs.map(m => m.id), ['2', '1']);
  assert.equal(msgs[1].authorEmail, 'jean@ex.fr');
  assert.equal(msgs[1].replyTo, 'jean@ex.fr');
  assert.equal(msgs[0].replyTo, 'q@ex.fr');
  assert.deepEqual(supportCounts(msgs), {nouveau: 1, 'en-cours': 0, resolu: 1, all: 2});
});

test('réponse : 1 à 4000 caractères ; CSV pour Excel (BOM, « ; », formules neutralisées)', () => {
  assert.equal(validateReply('  ').ok, false);
  assert.equal(validateReply('x'.repeat(4001)).ok, false);
  assert.deepEqual(validateReply(' Merci '), {ok: true, value: 'Merci'});
  const csv = toCsv([{a: '=HYPERLINK("x")', b: 'Dupont; Fils'}], [{label: 'A', value: r => r.a}, {label: 'B', value: r => r.b}]);
  assert.ok(csv.startsWith('﻿A;B\r\n'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"Dupont; Fils"'));
});

test('démonstration : données fictives cohérentes (tous les états représentés)', () => {
  const {workspaces, members, messages} = demoData({now: NOW});
  const rows = buildClients(workspaces, members, {now: NOW});
  assert.deepEqual([...new Set(rows.map(r => r.state))].sort(), ['active', 'canceled', 'ended', 'none', 'trial']);
  assert.ok(members.every(m => m.email.endsWith('@exemple.fr')));
  assert.equal(messages.length, 3);
});

test('admin.html et admin.js : hors du cache de l’appli, même SDK Firebase que sync.js, non indexée', () => {
  const page = readFileSync('admin.html', 'utf8'), js = readFileSync('admin.js', 'utf8');
  assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(page, /src="\.\/admin\.js"/);
  const version = file => readFileSync(file, 'utf8').match(/FIREBASE_VERSION\s*=\s*'([^']+)'/)[1];
  assert.equal(version('admin.js'), version('sync.js'));
  const sw = readFileSync('sw.js', 'utf8');
  assert.ok(!sw.includes('./admin.js') && !sw.includes('./admin.html'), 'pas dans CORE : page du gérant seulement');
  assert.ok(!readFileSync('index.html', 'utf8').includes('admin.html'), 'aucun lien depuis l’appli');
  assert.ok(!/innerHTML\s*=\s*`/.test(js), 'tout passe par safe-html');
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/admins\/\{uid\} \{\s*allow read: if signedIn\(\) && request\.auth\.uid == uid;\s*allow write: if false;/);
});
