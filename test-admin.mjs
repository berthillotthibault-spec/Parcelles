// Phase 9 (10.57) : logique de l'espace gérant (admin-stats.js) et cohérence de admin.html / admin.js.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminState, paymentSchedule, monthlyRevenue, buildClients, summarize, filterClients, buildContacts, filterContacts,
  buildMessages, supportCounts, validateReply, toCsv, demoData, accountStats, isInactive,
  availableActions, applySubscriptionAction, logEntry, describeChange, threadFor, searchMessages} from './admin-stats.js';
import {usageOf, profileFields, presenceDue, newReplies, farmKey} from './account-presence.js';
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
  assert.ok(!sw.includes('./admin.js') && !sw.includes('./admin.html') && !sw.includes('admin-sw'), 'pas dans CORE : page du gérant seulement');
  assert.ok(sw.includes("'./account-presence.js'"), 'fiche de compte disponible hors connexion');
  assert.doesNotMatch(readFileSync('admin-sw.js', 'utf8'), /addEventListener\('fetch'/, 'aucun cache pour la page gérant');
  assert.ok(!readFileSync('index.html', 'utf8').includes('admin.html'), 'aucun lien depuis l’appli');
  assert.ok(!/innerHTML\s*=\s*`/.test(js), 'tout passe par safe-html');
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/admins\/\{uid\} \{\s*allow read: if signedIn\(\) && request\.auth\.uid == uid;\s*allow write: if false;/);
});

// --- 10.57.1 : fiches de compte, forfaits locaux, activité, notifications ---
test('fiche de compte : parcelles actives et surface, forfait local seulement hors cloud, écrite au plus toutes les 6 h', () => {
  const data = {parcelles: [{surfaceHa: 12.34}, {surfaceHa: '7.7'}, {surfaceHa: 3, deletedAt: 1}], preferences: {subscription: {...sub('solo', 'monthly', -5), extra: 1}}};
  assert.deepEqual(usageOf(data), {parcels: 2, hectares: 20});
  assert.equal(farmKey({status: {connected: true}, workspaceId: 'ws9'}), 'ws9');
  assert.equal(farmKey({status: {connected: false}, workspaceId: 'ws9'}), 'local');
  const user = {uid: 'u', email: ' Jean@Ex.FR ', displayName: 'Jean', metadata: {creationTime: 'Tue, 01 Dec 2026 10:00:00 GMT'}};
  const local = profileFields({user, data, key: 'local', now: NOW});
  assert.equal(local.email, 'jean@ex.fr');
  assert.equal(local.createdAt, Date.parse('2026-12-01T10:00:00Z'));
  assert.deepEqual(local.usage, {local: {parcels: 2, hectares: 20, at: NOW}});
  assert.equal(local.localSubscription.plan, 'solo');
  assert.equal('extra' in local.localSubscription, false, 'clés inconnues retirées (règles)');
  const cloud = profileFields({user: {uid: 'u'}, data, key: 'ws9', now: NOW});
  assert.equal('localSubscription' in cloud, false, 'forfait cloud : déjà sur l’exploitation, jamais recopié');
  assert.equal('email' in cloud, false);
  assert.equal(profileFields({user, data: {parcelles: []}, key: 'local'}).localSubscription, null);
  const last = {uid: 'u', key: 'local', signature: 's', at: NOW};
  assert.equal(presenceDue(null, {uid: 'u', key: 'local', signature: 's', now: NOW}), true);
  assert.equal(presenceDue(last, {uid: 'u', key: 'local', signature: 's', now: NOW + 3600000}), false);
  assert.equal(presenceDue(last, {uid: 'u', key: 'local', signature: 's2', now: NOW + 60000}), true, 'chiffres changés');
  assert.equal(presenceDue(last, {uid: 'u', key: 'ws9', signature: 's', now: NOW + 60000}), true, 'autre exploitation');
  assert.equal(presenceDue(last, {uid: 'u', key: 'local', signature: 's', now: NOW + 6 * 3600000}), true);
});

test('réponses du support : nouvelles depuis la dernière lecture, messages encore en attente', () => {
  const msgs = [{reply: 'ok', repliedAt: {toMillis: () => 500}, status: 'resolu'}, {reply: 'vu', repliedAt: 100}, {status: 'nouveau'}];
  assert.deepEqual(newReplies(msgs, 200), {count: 1, pending: true});
  assert.deepEqual(newReplies(msgs.slice(0, 1), 600), {count: 0, pending: false});
  assert.deepEqual(newReplies(msgs.slice(0, 2), 600), {count: 0, pending: true}, 'conversation pas encore résolue');
});

test('gérant : forfaits locaux comptés, dernière visite et surface par exploitation, comptes sans cloud', () => {
  const {workspaces, members} = fixture();
  const localStart = NOW - 200 * DAY;
  const profiles = [
    {uid: 'o1', email: 'jean@ex.fr', lastSeenAt: {toMillis: () => NOW - 20 * DAY}, usage: {a: {parcels: 3, hectares: 10, at: 5}}},
    {uid: 'm1', lastSeenAt: NOW - DAY, usage: {a: {parcels: 4, hectares: 12.5, at: 9}}},
    {uid: 'solo', email: 'solo@ex.fr', displayName: 'Solo Local', lastSeenAt: NOW - 2 * DAY,
      localSubscription: declareSubscription('solo', 'monthly', {now: localStart}), usage: {local: {parcels: 5, hectares: 30, at: 1}}},
    {uid: 'free', email: 'free@ex.fr', lastSeenAt: NOW - 40 * DAY, localSubscription: null}
  ];
  const rows = buildClients(workspaces, members, {now: NOW, profiles});
  const a = rows.find(r => r.id === 'a');
  assert.equal(a.lastSeenAt, NOW - DAY, 'visite la plus récente d’un membre');
  assert.deepEqual(a.usage, {parcels: 4, hectares: 12.5}, 'chiffres les plus récents');
  const local = rows.find(r => r.local);
  assert.equal(local.name, 'Exploitation locale de Solo Local');
  assert.equal(local.state, 'active');
  assert.equal(local.mrr, 12);
  assert.deepEqual(local.usage, {parcels: 5, hectares: 30});
  assert.equal(rows.length, 5, 'compte sans forfait local : pas de ligne client');
  const s = summarize(rows, {now: NOW});
  assert.equal(s.mrr, 29 + 12, 'forfait local dans le revenu');
  assert.equal(s.local, 1);
  assert.equal(isInactive(rows.find(r => r.id === 'd'), {now: NOW}), true, 'propriétaire vu il y a 20 jours');
  assert.equal(isInactive(rows.find(r => r.id === 'c'), {now: NOW}), false, 'sans fiche : inconnu, pas inactif');
  assert.deepEqual(filterClients(rows, {state: 'inactive', now: NOW}).map(r => r.id).sort(), ['b', 'd']);
  assert.deepEqual(filterClients(rows, {state: 'local'}).map(r => r.id), ['local-solo']);
  assert.deepEqual(accountStats(members, profiles, {now: NOW}), {total: 11, withoutCloud: 2, activeMonth: 3, withProfile: 4});
  const contacts = buildContacts(rows, [], profiles);
  assert.equal(contacts.find(c => c.email === 'free@ex.fr').lastSeenAt, NOW - 40 * DAY, 'compte sans exploitation dans les contacts');
  assert.deepEqual(contacts.find(c => c.email === 'solo@ex.fr').plans, ['Solo']);
  const demo = demoData({now: NOW});
  const demoRows = buildClients(demo.workspaces, demo.members, {now: NOW, profiles: demo.profiles});
  assert.equal(demoRows.filter(r => r.local).length, 1);
  assert.ok(summarize(demoRows, {now: NOW}).inactiveTrials.length >= 1);
});

test('Worker : notifications du gérant (admins/{uid} vérifié) et annonce d’un message au support, une seule fois', async () => {
  const {adminSubscribe, supportNotify} = await import('./tools/worker-passkeys.example.js');
  const kv = new Map();
  const PASSKEYS = {get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }};
  const {privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const env = {PASSKEYS, __accessToken: 'tok', FIREBASE_PROJECT_ID: 'p', VAPID_PUBLIC: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey))};
  const ua = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const p256dh = Buffer.from(await crypto.subtle.exportKey('raw', ua.publicKey)).toString('base64url'), auth = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
  kv.set('push:admin', JSON.stringify([{endpoint: 'https://push.example/admin', keys: {p256dh, auth}, uid: 'boss'}, {endpoint: 'https://push.example/gone', keys: {p256dh, auth}, uid: 'boss'}]));
  const now = Date.now(), id = 'MsgMsgMsgMsgMsgMsgMs', calls = [];
  const fields = {status: {stringValue: 'nouveau'}, topic: {stringValue: 'probleme'}, body: {stringValue: 'L’import\u0007 s’arrête.'}, createdAt: {timestampValue: new Date(now - 30000).toISOString()}};
  const fetchImpl = async (url, init = {}) => {
    calls.push({url, init});
    if (url.startsWith('https://firestore.googleapis.com/')) return url.endsWith(`/supportMessages/${id}`) ? new Response(JSON.stringify({fields})) : new Response('{}', {status: 404});
    return new Response('', {status: url.endsWith('/gone') ? 410 : 201});
  };
  assert.deepEqual(await supportNotify(env, {messageId: id}, {fetchImpl, now}), {ok: true, sent: 1});
  assert.equal(calls.filter(c => c.url.startsWith('https://push.example/')).length, 2);
  assert.deepEqual(JSON.parse(kv.get('push:admin')).map(s => s.endpoint), ['https://push.example/admin'], 'abonnement périmé retiré');
  assert.deepEqual(await supportNotify(env, {messageId: id}, {fetchImpl, now}), {ok: true, sent: 0}, 'une seule annonce');
  kv.delete(`push:sent:support:${id}`);
  await assert.rejects(supportNotify(env, {messageId: id}, {fetchImpl, now: now + 3600000}), /Message inconnu/, 'trop ancien');
  await assert.rejects(supportNotify(env, {messageId: 'AutreAutreAutreAutre'}, {fetchImpl, now}), /Message inconnu/);
  await assert.rejects(supportNotify(env, {messageId: '../admins/x'}, {fetchImpl, now}), /Message inconnu/);
  await assert.rejects(adminSubscribe(env, {idToken: 'pas-un-jeton', subscription: {}}, {fetchImpl}), /Session/);
});

// --- 10.57.2 : actions sur un forfait, conversation, recherche, modération ---
test('actions du gérant : prolonger l’essai, offrir un mois, corriger ; dates décalées, auteur et date posés', () => {
  const trial = sub('team', 'monthly', -10);
  const active = sub('solo', 'annual', -120);
  const rowOf = (s, extra = {}) => ({subscription: s, ...extra});
  assert.deepEqual(availableActions(rowOf(trial), {now: NOW}), ['extend-trial', 'offer-month', 'change-plan']);
  assert.deepEqual(availableActions(rowOf(active), {now: NOW}), ['offer-month', 'change-plan']);
  assert.deepEqual(availableActions(rowOf(trial, {local: true}), {now: NOW}), [], 'forfait local : sur l’appareil');
  assert.deepEqual(availableActions(rowOf(cancelTrial(trial, {now: NOW})), {now: NOW + 200 * DAY}), [], 'résilié');
  const ext = applySubscriptionAction(trial, 'extend-trial', {uid: 'boss', now: NOW});
  assert.equal(ext.trialEndsAt - trial.trialEndsAt, 15 * DAY);
  assert.equal(ext.commitmentEndsAt - trial.commitmentEndsAt, 15 * DAY);
  assert.equal(ext.declaredBy, 'boss'); assert.equal(ext.declaredAt, NOW); assert.equal(ext.startedAt, trial.startedAt);
  const month = applySubscriptionAction(active, 'offer-month', {uid: 'boss', now: NOW});
  assert.equal(month.trialEndsAt, addMonths(active.trialEndsAt, 1));
  assert.equal(paymentSchedule(month, {until: NOW}).length, 0, 'premier débit annuel repoussé d’un mois : rien encore');
  const changed = applySubscriptionAction(trial, 'change-plan', {uid: 'boss', now: NOW, plan: 'pro', cycle: 'annual'});
  assert.deepEqual([changed.plan, changed.cycle, changed.trialEndsAt], ['pro', 'annual', trial.trialEndsAt]);
  assert.throws(() => applySubscriptionAction(active, 'extend-trial', {uid: 'boss', now: NOW}), /plus en cours/);
  assert.throws(() => applySubscriptionAction(trial, 'change-plan', {uid: 'boss', now: NOW, plan: 'team', cycle: 'monthly'}), /inchangé/);
  assert.throws(() => applySubscriptionAction(trial, 'change-plan', {uid: 'boss', now: NOW, plan: 'gratuit'}), /inconnu/);
  assert.throws(() => applySubscriptionAction(trial, 'offer-month', {now: NOW}), /Gérant/);
  assert.match(describeChange(trial, changed), /Équipe mensuel → ETA annuel/);
  assert.match(describeChange(trial, ext), /fin d’essai .* → /);
  const e = logEntry('offer-month', 'workspaces/a', 'x'.repeat(300), 'y'.repeat(2000));
  assert.deepEqual([e.label.length, e.detail.length], [200, 1000]);
});

test('conversation : ancienne réponse unique reprise, ordre chronologique ; recherche dans échanges et notes', () => {
  const msg = {id: 'm', body: 'Import bloqué', reply: 'Ancienne réponse', repliedAt: 5};
  assert.deepEqual(threadFor(msg).map(e => [e.by, e.legacy]), [['admin', true]]);
  const entries = [{by: 'user', body: 'Merci', createdAt: {toMillis: () => 30}}, {by: 'admin', body: 'Envoyez le fichier', createdAt: 20}];
  assert.deepEqual(threadFor(msg, entries).map(e => e.body), ['Envoyez le fichier', 'Merci'], 'échanges réels : plus de réponse ancienne en double');
  const messages = [{id: 'm', body: 'Import bloqué'}, {id: 'n', body: 'Facture', authorEmail: 'zoe@ex.fr'}];
  const threads = new Map([['m', entries]]), notes = new Map([['n', 'Client ETA prioritaire']]);
  assert.deepEqual(searchMessages(messages, 'fichier', {threads}).map(m => m.id), ['m']);
  assert.deepEqual(searchMessages(messages, 'PRIORITAIRE', {notes}).map(m => m.id), ['n']);
  assert.deepEqual(searchMessages(messages, 'zoe', {}).map(m => m.id), ['n']);
  assert.equal(searchMessages(messages, '  ').length, 2);
  const demo = demoData({now: NOW});
  assert.ok(demo.threads.length && demo.reports.length && demo.suggestions.length && demo.log.length);
});

test('Worker : relance de l’auteur annoncée au gérant, seulement si elle vient de lui et est récente', async () => {
  const {supportNotify} = await import('./tools/worker-passkeys.example.js');
  const kv = new Map();
  const PASSKEYS = {get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }};
  const env = {PASSKEYS, __accessToken: 'tok', FIREBASE_PROJECT_ID: 'p'};
  const now = Date.now(), id = 'MsgMsgMsgMsgMsgMsgMs', entry = 'EntEntEntEntEntEntEn';
  const parent = {status: {stringValue: 'nouveau'}, uid: {stringValue: 'alice'}, topic: {stringValue: 'question'}, body: {stringValue: 'Vieux'}, createdAt: {timestampValue: new Date(now - 9e6).toISOString()}};
  let thread = {by: {stringValue: 'user'}, uid: {stringValue: 'alice'}, body: {stringValue: 'Toujours bloqué'}, createdAt: {timestampValue: new Date(now - 1000).toISOString()}};
  const fetchImpl = async url => url.endsWith(`/thread/${entry}`) ? new Response(JSON.stringify({fields: thread}))
    : url.endsWith(`/supportMessages/${id}`) ? new Response(JSON.stringify({fields: parent})) : new Response('{}', {status: 404});
  assert.deepEqual(await supportNotify(env, {messageId: id, entryId: entry}, {fetchImpl, now}), {ok: true, sent: 0}, 'aucun abonné, mais acceptée');
  assert.ok(kv.get(`push:sent:support:${entry}`), 'annoncée une fois');
  await assert.rejects(supportNotify(env, {messageId: id}, {fetchImpl, now}), /Message inconnu/, 'message d’origine trop ancien');
  thread = {...thread, by: {stringValue: 'admin'}};
  kv.clear();
  await assert.rejects(supportNotify(env, {messageId: id, entryId: entry}, {fetchImpl, now}), /Message inconnu/, 'réponse du gérant : pas d’annonce');
  await assert.rejects(supportNotify(env, {messageId: id, entryId: '../x'}, {fetchImpl, now}), /Message inconnu/);
});
