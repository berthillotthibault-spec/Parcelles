// Phase 9 (10.57) : logique de l'espace gérant (admin-stats.js) et cohérence de admin.html / admin.js.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminState, paymentSchedule, monthlyRevenue, buildClients, summarize, filterClients, buildContacts, filterContacts,
  buildMessages, supportCounts, validateReply, toCsv, demoData, accountStats, isInactive,
  availableActions, applySubscriptionAction, logEntry, describeChange, threadFor, searchMessages,
  waitingSince, isLate, waitLabel, sortMessages, responseStats, groupByAuthor, clientCardFor, validateTemplate, fillTemplate,
  plain, serializeCache, restoreCache, mergeById, profilesByUid,
  versionLabel, compareVersions, versionStats, retentionCohorts, churnByMonth, featureUsage, payingInactive, rgpdRequests, normalizeTags, tagCounts} from './admin-stats.js';
import {validateAnnouncement, audiencesFor, activeAnnouncements, announcementState, fetchAnnouncements, restFields} from './announcements.js';
import {validateSupport, supportDoc} from './help-center.js';
import {featuresOf, FEATURE_TYPES} from './account-presence.js';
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
  assert.equal(messages.length, 5);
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

// ——— 10.58.0 ———
test('support : attente depuis le dernier message ou la relance sans réponse, retard après 48 h, tri par attente', () => {
  const H = 3600000;
  const a = {id: 'a', status: 'nouveau', createdAt: NOW - 50 * H};
  const b = {id: 'b', status: 'en-cours', createdAt: NOW - 80 * H, repliedAt: NOW - 70 * H};
  const c = {id: 'c', status: 'nouveau', createdAt: NOW - 80 * H, repliedAt: NOW - 70 * H, followUpAt: NOW - 2 * H};
  const d = {id: 'd', status: 'resolu', createdAt: NOW - 90 * H};
  assert.equal(waitingSince(a), NOW - 50 * H);
  assert.equal(waitingSince(b), 0, 'le gérant a répondu en dernier');
  assert.equal(waitingSince(c), NOW - 2 * H, 'relance');
  assert.equal(waitingSince(d), 0);
  assert.ok(isLate(a, {now: NOW}));
  assert.ok(!isLate(c, {now: NOW}));
  assert.equal(waitLabel(2 * H), '2 h');
  assert.equal(waitLabel(50 * H), '2 j');
  assert.deepEqual(sortMessages([c, b, a, d], 'waiting').map(m => m.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(sortMessages([d, a, c], 'recent').map(m => m.id), ['a', 'c', 'd']);
});

test('support : délai de première réponse (firstRepliedAt, sinon réponse unique), regroupement par personne', () => {
  const H = 3600000;
  const list = [
    {id: '1', uid: 'x', status: 'resolu', createdAt: NOW - 5 * DAY, firstRepliedAt: NOW - 5 * DAY + 2 * H, repliedAt: NOW - DAY, followUpAt: NOW - 2 * DAY},
    {id: '2', uid: 'x', status: 'resolu', createdAt: NOW - 4 * DAY, repliedAt: NOW - 4 * DAY + 4 * H},
    {id: '3', uid: 'y', status: 'nouveau', createdAt: NOW - 3 * H},
    {id: '4', uid: 'z', status: 'resolu', createdAt: NOW - 3 * DAY, repliedAt: NOW - DAY, followUpAt: NOW - 2 * DAY},
    {id: '5', uid: 'z', status: 'resolu', createdAt: NOW - 60 * DAY, repliedAt: NOW - 59 * DAY}
  ];
  const s = responseStats(list, {now: NOW});
  assert.equal(s.answered, 2, 'relance sans firstRepliedAt ignorée, message ancien hors période');
  assert.equal(s.average, 3 * H);
  assert.equal(s.median, 3 * H);
  assert.equal(s.waiting, 1);
  assert.equal(s.oldest, 3 * H);
  assert.equal(responseStats([], {now: NOW}).average, null);
  const groups = groupByAuthor(list);
  assert.deepEqual(groups.map(g => g.key), ['y', 'z', 'x'], 'celui qui attend d’abord, puis le plus récent');
  assert.deepEqual(groups[2].messages.map(m => m.id), ['2', '1']);
});

test('encadré client : exploitation principale, surface cumulée, version de la fiche de compte', () => {
  const {workspaces, members, profiles} = demoData({now: NOW});
  const prof = profilesByUid(profiles);
  const rows = buildClients(workspaces, members, {now: NOW, profiles: prof});
  const c = clientCardFor({uid: 'u1', appVersion: '10.50.0', device: 'iPhone'}, rows, prof);
  assert.equal(c.main.name, 'GAEC des Trois Chênes');
  assert.equal(c.appVersion, '2026.12.09-v10.58.1', 'la fiche de compte prime');
  assert.equal(c.device, 'iPhone');
  assert.ok(c.usage.parcels > 0);
  assert.equal(clientCardFor({uid: 'inconnu', appVersion: '10.50.0'}, rows, prof).main, null);
  assert.equal(clientCardFor({}, rows, prof), null);
});

test('réponses types : titre et texte obligatoires et bornés, {nom} remplacé par le prénom', () => {
  assert.equal(validateTemplate({title: '', body: 'x'}).ok, false);
  assert.equal(validateTemplate({title: 'x'.repeat(81), body: 'x'}).ok, false);
  assert.equal(validateTemplate({title: 'Merci', body: ''}).ok, false);
  assert.equal(validateTemplate({title: 'Merci', body: 'x'.repeat(4001)}).ok, false);
  assert.deepEqual(validateTemplate({title: ' Merci ', body: ' Bonjour ' }).value, {title: 'Merci', body: 'Bonjour'});
  assert.equal(fillTemplate('Bonjour {nom}, merci.', {name: 'Marie Lefort'}), 'Bonjour Marie, merci.');
  assert.equal(fillTemplate('Bonjour {nom}, merci.', {name: ''}), 'Bonjour, merci.');
});

test('cache de session : dates Firestore en ms, carte des signalements gardée, périmé après 30 min, fusion par id', () => {
  const ts = {toMillis: () => 42};
  assert.deepEqual(plain({a: ts, b: [{c: ts}], d: 'x'}), {a: 42, b: [{c: 42}], d: 'x'});
  const json = serializeCache({messages: [{id: 'm', createdAt: ts}], reported: new Map([['forum/f', {title: 't', at: ts}]])}, NOW);
  const back = restoreCache(json, {now: NOW + 60000});
  assert.equal(back.data.messages[0].createdAt, 42);
  assert.equal(back.data.reported.get('forum/f').at, 42);
  assert.equal(restoreCache(json, {now: NOW + 31 * 60000}), null);
  assert.equal(restoreCache('{oops', {now: NOW}), null);
  assert.deepEqual(mergeById([{uid: 'a', v: 1}, {uid: 'b', v: 1}], [{uid: 'a', v: 2}]), [{uid: 'a', v: 2}, {uid: 'b', v: 1}]);
});

test('admin.js 10.58.0 : pages de 100, conversations à la demande, temps réel sur les nouveaux messages', () => {
  const js = readFileSync('admin.js', 'utf8');
  assert.ok(!/collectionGroup\('thread'\)/.test(js), 'plus de lecture de toutes les conversations au démarrage');
  assert.match(js, /where\('status', '==', 'nouveau'\)\.onSnapshot/);
  assert.match(js, /sessionStorage/);
  assert.ok(!/limit\(500\)|limit\(300\)/.test(js), 'plus de plafond muet');
});

// ——— 10.58.1 ———
test('versions : forme courte, ordre numérique, comptes actifs pas à jour', () => {
  assert.equal(versionLabel('2026.12.09-v10.57.1'), '10.57.1');
  assert.equal(versionLabel('10.56.0'), '10.56.0');
  assert.ok(compareVersions('10.58.0', '10.9.9') > 0);
  const profiles = [
    {uid: 'a', appVersion: '2026.12.09-v10.58.1', lastSeenAt: NOW - DAY},
    {uid: 'b', appVersion: '2026.12.01-v10.57.0', lastSeenAt: NOW - 2 * DAY},
    {uid: 'c', appVersion: '2026.10.01-v10.40.0', lastSeenAt: NOW - 90 * DAY},
    {uid: 'd', lastSeenAt: NOW}
  ];
  const v = versionStats(profiles, {current: '2026.12.09-v10.58.1', now: NOW});
  assert.equal(v.current, '10.58.1');
  assert.equal(v.total, 3);
  assert.equal(v.upToDate, 1);
  assert.deepEqual(v.versions.map(x => x.version), ['10.58.1', '10.57.0', '10.40.0']);
  assert.deepEqual(v.outdated.map(p => p.uid), ['b'], 'c n’est pas venu depuis 30 jours');
});

test('fidélité par mois d’inscription : seuls les comptes assez anciens comptent ; résiliations par mois', () => {
  const start = new Date(2026, 8, 5).getTime(); // septembre
  const profiles = [
    {uid: 'a', createdAt: start, lastSeenAt: start + 40 * DAY},
    {uid: 'b', createdAt: start, lastSeenAt: start + 2 * DAY},
    {uid: 'c', createdAt: NOW - 3 * DAY, lastSeenAt: NOW}
  ];
  const r = retentionCohorts(profiles, {now: NOW, months: 4});
  const sept = r.cohorts.find(c => new Date(c.start).getMonth() === 8);
  assert.equal(sept.count, 2);
  assert.deepEqual(sept.rates, [50, 50, 0]);
  const dec = r.cohorts.at(-1);
  assert.equal(dec.count, 1);
  assert.deepEqual(dec.rates, [null, null, null], 'trop récent');
  const rows = [
    {subscription: sub('solo', 'monthly', -60)},
    {subscription: {...sub('team', 'monthly', -40), canceledAt: NOW - 5 * DAY}},
    {subscription: sub('pro', 'monthly', -2)}
  ];
  const churn = churnByMonth(rows, {now: NOW, months: 2});
  assert.equal(churn.length, 2);
  assert.equal(churn[1].running, 2);
  assert.equal(churn[1].canceled, 1);
  assert.equal(churn[1].rate, 50);
});

test('fonctions utilisées : fiches actives comptées par type, part des comptes ; payants inactifs', () => {
  const f = featuresOf({interventions: [{id: 1}, {id: 2, deletedAt: 1}], photos: [], parcelles: [{id: 1}], inconnu: [{}]});
  assert.deepEqual(f, {interventions: 1});
  assert.ok(Object.keys(FEATURE_TYPES).length <= 30, 'règles : 30 clés au plus');
  const usage = featureUsage([{features: {interventions: 3}}, {features: {interventions: 1, photos: 2}}, {uid: 'sans'}], {interventions: 'Travaux', photos: 'Photos'});
  assert.deepEqual(usage.map(u => [u.key, u.accounts, u.share, u.known]), [['interventions', 2, 100, 2], ['photos', 1, 50, 2]]);
  const rows = [{state: 'active', lastSeenAt: NOW - 20 * DAY}, {state: 'active', lastSeenAt: NOW - DAY}, {state: 'trial', lastSeenAt: NOW - 30 * DAY}];
  assert.equal(payingInactive(rows, {now: NOW}).length, 1);
});

test('RGPD : demande seulement pour « Mon compte », échéance d’un mois, en cours d’abord', () => {
  const base = {topic: 'compte', body: 'Merci de supprimer mon compte.', request: 'suppression'};
  assert.equal(validateSupport(base).value.request, 'suppression');
  assert.equal(validateSupport({...base, topic: 'question'}).value.request, undefined);
  assert.equal(validateSupport({...base, request: 'tout'}).value.request, undefined);
  assert.equal(supportDoc(validateSupport(base).value, {uid: 'u', now: 1, appVersion: 'x'}).request, 'suppression');
  assert.equal(supportDoc({topic: 'question', body: 'x', request: 'suppression'}, {uid: 'u', now: 1, appVersion: 'x'}).request, undefined);
  const list = rgpdRequests([
    {id: 'a', request: 'export', createdAt: NOW - 25 * DAY, status: 'resolu'},
    {id: 'b', request: 'suppression', createdAt: NOW - 10 * DAY, status: 'nouveau'},
    {id: 'c', createdAt: NOW, status: 'nouveau'}
  ], {now: NOW});
  assert.deepEqual(list.map(m => m.id), ['b', 'a']);
  assert.equal(list[0].deadline, addMonths(NOW - 10 * DAY, 1));
  assert.ok(list[0].daysLeft > 15 && list[0].daysLeft <= 21);
});

test('étiquettes : nettoyées, sans doublon, 10 de 24 caractères au plus ; filtre et comptage', () => {
  assert.deepEqual(normalizeTags(' Prospect chaud, bêta ; prospect CHAUD,, Beta'), ['Prospect chaud', 'bêta']);
  assert.equal(normalizeTags('x'.repeat(40))[0].length, 24);
  assert.equal(normalizeTags(Array.from({length: 15}, (_, i) => `t${i}`)).length, 10);
  const rows = [{name: 'A', members: [], tags: ['bêta']}, {name: 'B', members: [], tags: ['Beta', 'CUMA']}, {name: 'C', members: [], tags: []}];
  assert.equal(filterClients(rows, {tag: 'beta'}).length, 2);
  assert.equal(filterClients(rows, {query: 'cuma'}).length, 1);
  assert.deepEqual(tagCounts(rows), [{tag: 'bêta', count: 2}, {tag: 'CUMA', count: 1}]);
});

test('annonces : validation, public selon le forfait, une seule fois, lecture REST mise en cache', async () => {
  const ok = {title: 'Maintenance', body: 'Coupure dimanche.', audience: 'all', level: 'info', startsAt: NOW, endsAt: NOW + DAY};
  assert.equal(validateAnnouncement(ok).ok, true);
  assert.equal(validateAnnouncement({...ok, endsAt: NOW}).ok, false);
  assert.equal(validateAnnouncement({...ok, endsAt: NOW + 91 * DAY}).ok, false);
  assert.equal(validateAnnouncement({...ok, audience: 'vip'}).ok, false);
  assert.equal(validateAnnouncement({...ok, body: 'x'.repeat(601)}).ok, false);
  assert.deepEqual([...audiencesFor(null, {now: NOW})].sort(), ['all', 'none']);
  assert.deepEqual([...audiencesFor(sub('team', 'monthly', -10), {now: NOW})].sort(), ['all', 'team', 'trial']);
  assert.deepEqual([...audiencesFor(sub('pro', 'monthly', -200), {now: NOW})].sort(), ['all', 'paying', 'pro']);
  const list = [
    {id: 'a', ...ok, startsAt: NOW - DAY},
    {id: 'b', ...ok, level: 'important', startsAt: NOW - 2 * DAY},
    {id: 'c', ...ok, audience: 'pro'},
    {id: 'd', ...ok, startsAt: NOW + DAY, endsAt: NOW + 2 * DAY},
    {id: 'e', ...ok, stoppedAt: NOW - 1}
  ];
  assert.deepEqual(activeAnnouncements(list, {now: NOW + 1}).map(a => a.id), ['b', 'a']);
  assert.deepEqual(activeAnnouncements(list, {now: NOW + 1, seen: ['b']}).map(a => a.id), ['a']);
  assert.equal(announcementState(list[3], {now: NOW}), 'scheduled');
  assert.equal(announcementState(list[4], {now: NOW}), 'stopped');
  assert.deepEqual(restFields({fields: {title: {stringValue: 'T'}, startsAt: {integerValue: '5'}}}), {title: 'T', startsAt: 5});
  const store = new Map();
  globalThis.localStorage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  let calls = 0;
  const fetchImpl = async url => { calls++; assert.match(url, /announcements\?pageSize=20&orderBy=startsAt%20desc&key=K$/); return {ok: true, json: async () => ({documents: [{name: 'p/announcements/x1', fields: {title: {stringValue: 'T'}}}]})}; };
  const got = await fetchAnnouncements({now: NOW, fetchImpl, cfg: {projectId: 'p', apiKey: 'K'}});
  assert.deepEqual(got, [{title: 'T', id: 'x1'}]);
  await fetchAnnouncements({now: NOW + 3600000, fetchImpl, cfg: {projectId: 'p', apiKey: 'K'}});
  assert.equal(calls, 1, 'relu au plus toutes les 6 h');
  delete globalThis.localStorage;
});

// ——— 10.58.2 : contrôle des comptes (Worker) et aide à distance ———
async function fakeGoogle({project = 'p'} = {}) {
  const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
  const jwk = {...await crypto.subtle.exportKey('jwk', publicKey), kid: 'k1', alg: 'RS256', use: 'sig'};
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = async uid => {
    const sec = Math.floor(Date.now() / 1000), head = b64({alg: 'RS256', kid: 'k1', typ: 'JWT'});
    const body = b64({aud: project, iss: `https://securetoken.google.com/${project}`, sub: uid, iat: sec, exp: sec + 3600, email: `${uid}@ex.fr`});
    const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${head}.${body}`))).toString('base64url');
    return `${head}.${body}.${sig}`;
  };
  const docs = new Map(), users = new Map(), files = new Set(), calls = [];
  const FS = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const out = v => typeof v === 'string' ? {stringValue: v} : typeof v === 'number' ? {integerValue: String(v)} : {booleanValue: Boolean(v)};
  const put = (path, data) => docs.set(path, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, out(v)])));
  const parentOf = path => path.split('/').slice(0, -1).join('/');
  const fetchImpl = async (url, init = {}) => {
    calls.push(url);
    const json = o => new Response(JSON.stringify(o)), body = init.body ? JSON.parse(init.body) : null;
    if (url === `${FS}:runQuery`) {
      const {from: [{collectionId, allDescendants}], where: {fieldFilter: {field, value}}} = body.structuredQuery;
      const want = Object.values(value)[0];
      return json([...docs].filter(([path, f]) => {
        const parts = path.split('/');
        return parts.at(-2) === collectionId && (allDescendants || parts.length === 2) && f[field.fieldPath] && String(Object.values(f[field.fieldPath])[0]) === String(want);
      }).map(([path, fields]) => ({document: {name: `projects/${project}/databases/(default)/documents/${path}`, fields}})));
    }
    if (url === `${FS}:commit`) {
      for (const w of body.writes) { if (w.delete) docs.delete(w.delete.split('/documents/')[1]); if (w.update) docs.set(w.update.name.split('/documents/')[1], {...w.update.fields, at: {timestampValue: new Date().toISOString()}}); }
      return json({});
    }
    if (url.startsWith(`${FS}/`)) {
      const [path, query] = url.slice(FS.length + 1).split('?');
      if (query) return json({documents: [...docs.keys()].filter(p => parentOf(p) === path).map(p => ({name: `projects/${project}/databases/(default)/documents/${p}`}))});
      return docs.has(path) ? json({fields: docs.get(path)}) : new Response('{}', {status: 404});
    }
    if (url.includes('identitytoolkit')) {
      if (url.endsWith(':lookup')) return json({users: body.localId.filter(id => users.has(id)).map(id => users.get(id))});
      if (url.endsWith(':delete')) { users.delete(body.localId); return json({}); }
      if (url.endsWith(':update')) { Object.assign(users.get(body.localId), body); return json({}); }
    }
    if (url.startsWith('https://storage.googleapis.com/')) {
      if (init.method === 'DELETE') { files.delete(decodeURIComponent(url.split('/o/')[1])); return new Response(null, {status: 204}); }
      const prefix = decodeURIComponent(new URL(url).searchParams.get('prefix'));
      return json({items: [...files].filter(f => f.startsWith(prefix)).map(name => ({name}))});
    }
    return new Response('{}', {status: 404});
  };
  const kv = new Map();
  const PASSKEYS = {get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }};
  return {env: {PASSKEYS, __accessToken: 'tok', __testKeys: [jwk], FIREBASE_PROJECT_ID: project}, token, docs, users, files, kv, put, fetchImpl, calls};
}

test('Worker : aperçu et suppression complète d’un compte par le gérant ; confirmation, gérant protégé, journal', async () => {
  const {accountPreview, accountDelete, accountDisable, accountSignOut} = await import('./tools/worker-passkeys.example.js');
  const g = await fakeGoogle();
  g.put('admins/boss', {since: 1});
  g.users.set('dana', {localId: 'dana', email: 'dana@ex.fr'});
  g.put('workspaces/w1', {name: 'Ferme Dana', ownerUid: 'dana'});
  g.put('workspaces/w1/members/dana', {role: 'owner'});
  g.put('workspaces/w1/members/eve', {role: 'editor'});
  g.put('workspaces/w1/data/parcelles__1', {entityType: 'parcelles'});
  g.put('workspaces/w2', {name: 'Ferme Eve', ownerUid: 'eve'});
  g.put('workspaces/w2/members/dana', {role: 'viewer'});
  g.put('workspaces/w2/data/parcelles__9', {entityType: 'parcelles'});
  g.put('users/dana/workspaces/w1', {role: 'owner'});
  g.put('users/dana/workspaces/w2', {role: 'viewer'});
  g.put('profiles/dana', {email: 'dana@ex.fr'});
  g.put('invites/i1', {workspaceId: 'w1'});
  g.put('supportMessages/m1', {uid: 'dana', body: 'Supprimez-moi'});
  g.put('supportMessages/m1/thread/t1', {by: 'admin'});
  g.put('supportMessages/m2', {uid: 'eve', body: 'Autre'});
  g.put('forum/f1', {authorUid: 'dana', title: 'Sujet'});
  g.put('forum/f1/replies/r1', {authorUid: 'eve'});
  g.files.add('workspaces/w1/attachments/photos/a'); g.files.add('supportCopies/dana/copie.json'); g.files.add('workspaces/w2/attachments/photos/b');
  g.kv.set('user:dana', JSON.stringify(['c1'])); g.kv.set('cred:c1', JSON.stringify({uid: 'dana'}));
  const opts = {fetchImpl: g.fetchImpl}, boss = await g.token('boss');
  const preview = await accountPreview(g.env, {idToken: boss, uid: 'dana'}, opts);
  assert.equal(preview.email, 'dana@ex.fr');
  assert.deepEqual(preview.owned, [{id: 'w1', name: 'Ferme Dana', others: 1}]);
  assert.deepEqual(preview.memberOf, [{id: 'w2', name: 'Ferme Eve', role: 'viewer'}]);
  assert.equal(preview.messages, 1);
  assert.equal(preview.passkeys, 1);
  await assert.rejects(accountPreview(g.env, {idToken: await g.token('eve'), uid: 'dana'}, opts), /réservé au gérant/);
  await assert.rejects(accountDelete(g.env, {idToken: boss, uid: 'boss', confirmEmail: 'boss@ex.fr'}, opts), /propre compte/);
  await assert.rejects(accountDelete(g.env, {idToken: boss, uid: 'dana', confirmEmail: 'autre@ex.fr'}, opts), /Confirmation incorrecte/);
  assert.ok(g.docs.has('workspaces/w1'), 'rien d’effacé sans confirmation');
  const done = await accountDelete(g.env, {idToken: boss, uid: 'dana', confirmEmail: ' Dana@ex.fr '}, opts);
  assert.equal(done.authDeleted, true);
  assert.equal(done.workspaces, 1);
  assert.ok(!g.users.has('dana'));
  for (const path of ['workspaces/w1', 'workspaces/w1/data/parcelles__1', 'workspaces/w1/members/eve', 'workspaces/w2/members/dana', 'users/dana/workspaces/w1',
    'profiles/dana', 'invites/i1', 'supportMessages/m1', 'supportMessages/m1/thread/t1', 'forum/f1', 'forum/f1/replies/r1']) assert.ok(!g.docs.has(path), path);
  for (const path of ['workspaces/w2', 'workspaces/w2/data/parcelles__9', 'supportMessages/m2', 'admins/boss']) assert.ok(g.docs.has(path), `${path} gardé`);
  assert.deepEqual([...g.files], ['workspaces/w2/attachments/photos/b']);
  assert.ok(!g.kv.has('user:dana') && !g.kv.has('cred:c1'));
  const log = [...g.docs].find(([p]) => p.startsWith('adminLog/'));
  assert.equal(log[1].action.stringValue, 'account-delete');
  assert.equal(log[1].by.stringValue, 'boss');
  await accountDelete(g.env, {idToken: boss, uid: 'dana', confirmEmail: 'dana'}, opts).then(r => assert.equal(r.authDeleted, false), () => assert.fail('reprise possible'));
  g.users.set('fred', {localId: 'fred', email: 'fred@ex.fr'});
  assert.deepEqual(await accountDisable(g.env, {idToken: boss, uid: 'fred', disabled: true}, opts), {ok: true, disabled: true});
  assert.equal(g.users.get('fred').disableUser, true);
  const at = Date.now() + 2000;
  await accountSignOut(g.env, {idToken: boss, uid: 'fred'}, {...opts, now: at});
  assert.equal(g.users.get('fred').validSince, String(Math.floor(at / 1000)));
  await assert.rejects(accountDisable(g.env, {idToken: boss, uid: '../admins'}, opts), /Compte inconnu/);
});

test('aide à distance : accord de 24 h, identifiant, commande en attente une fois, diagnostic sans données', async () => {
  const {grantId, grantDoc, grantActive, pendingCommand, diagnosticOf, GRANT_MS, untilLabel} = await import('./support-access.js');
  assert.equal(grantId({workspaceId: 'w1', uid: 'u'}), 'w1');
  assert.equal(grantId({workspaceId: null, uid: 'u'}), 'local-u', 'même clé que la ligne locale du gérant');
  const g = grantDoc({uid: 'u', workspaceId: 'w1', farmName: 'x'.repeat(200), copy: true, now: NOW});
  assert.equal(g.expiresAt, NOW + GRANT_MS);
  assert.equal(g.copy, false, 'pas de copie pour une exploitation cloud');
  assert.equal(g.farmName.length, 120);
  assert.equal(grantDoc({uid: 'u', copy: true, now: NOW}).copy, true);
  assert.ok(grantActive(g, NOW + GRANT_MS - 1));
  assert.ok(!grantActive(g, NOW + GRANT_MS));
  assert.equal(pendingCommand({command: {type: 'resync', at: 5}, commandDoneAt: 4}), 'resync');
  assert.equal(pendingCommand({command: {type: 'resync', at: 5}, commandDoneAt: 6}), null);
  assert.equal(pendingCommand({command: {type: 'rm -rf', at: 5}}), null);
  const d = diagnosticOf({buildId: 'b', userAgent: 'UA', estimate: {usage: 5 * 1048576, quota: 100 * 1048576}, queue: {total: 3},
    errors: Array.from({length: 8}, (_, i) => ({createdAt: i, message: 'x'.repeat(500)}))});
  assert.ok(Object.keys(d).length <= 20, 'règles : 20 champs au plus');
  assert.equal(d.storageMb, 5);
  assert.equal(d.pendingSync, 3);
  assert.equal(d.errors.length, 5);
  assert.equal(d.errors[0].message.length, 200);
  assert.match(untilLabel(NOW + 3600000, NOW), /^jusqu’à \d\d:\d\d$/);
});

test('aide à distance côté appli : accord écrit, rappel au lancement, commande exécutée une fois, arrêt qui efface tout', async () => {
  const store = new Map();
  globalThis.localStorage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
  globalThis.firebase = {firestore: {FieldValue: {serverTimestamp: () => 'SERVER'}}};
  const docs = new Map(), files = new Map(), listeners = new Map(), toasts = [];
  const ref = path => ({
    set: async v => { docs.set(path, v); }, update: async v => { docs.set(path, {...docs.get(path), ...v}); }, delete: async () => { docs.delete(path); },
    onSnapshot: fn => { listeners.set(path, fn); return () => listeners.delete(path); }
  });
  const sync = {user: {uid: 'olga'}, workspaceId: 'w1', status: {connected: true}, member: {role: 'owner'}, workspace: {name: 'Ferme Olga'},
    db: {collection: c => ({doc: id => ref(`${c}/${id}`)})}, storage: {ref: p => ({putString: async v => files.set(p, v), delete: async () => files.delete(p)})},
    queueSummary: () => ({total: 2}), sync: async () => { sync.synced = (sync.synced || 0) + 1; }};
  const state = () => ({preferences: {}, syncConflicts: []}), toast = (...a) => toasts.push(a[0]);
  const m = await import('./support-access-ui.js');
  assert.equal(m.eligibility({...sync, member: {role: 'editor'}}).ok, false, 'propriétaire seulement');
  const g = await m.grant({sync, state, toast});
  assert.equal(g.id, 'w1');
  const doc = docs.get('supportAccess/w1');
  assert.equal(doc.uid, 'olga'); assert.equal(doc.grantedAt, 'SERVER'); assert.equal(doc.copy, false);
  assert.equal(doc.diagnostic.pendingSync, 2);
  assert.ok(m.currentGrant());
  const snap = data => ({exists: Boolean(data), data: () => data, metadata: {}});
  listeners.get('supportAccess/w1')(snap({...docs.get('supportAccess/w1'), command: {type: 'resync', at: 10}, commandDoneAt: 0}));
  await new Promise(r => setTimeout(r, 30));
  assert.equal(sync.synced, 1);
  assert.equal(docs.get('supportAccess/w1').commandDoneAt, 'SERVER');
  listeners.get('supportAccess/w1')(snap({...docs.get('supportAccess/w1'), command: {type: 'resync', at: 10}, commandDoneAt: 11}));
  await new Promise(r => setTimeout(r, 30));
  assert.equal(sync.synced, 1, 'une seule fois');
  await m.stop({sync, toast});
  assert.ok(!docs.has('supportAccess/w1') && !store.has('parcelles.supportAccess'));
  // Exploitation locale avec copie, puis échéance au lancement suivant.
  const local = {...sync, workspaceId: '', status: {connected: false}};
  await m.grant({sync: local, state, toast, copy: true, store: {snapshot: () => ({parcelles: [{id: 'p'}]})}});
  assert.ok(files.has('supportCopies/olga/copie.json'));
  assert.ok(docs.has('supportAccess/local-olga'));
  store.set('parcelles.supportAccess', JSON.stringify({...JSON.parse(store.get('parcelles.supportAccess')), expiresAt: Date.now() - 1}));
  assert.equal(await m.resume({sync: local, state, toast}), false);
  assert.ok(!docs.has('supportAccess/local-olga') && !files.has('supportCopies/olga/copie.json'), 'échu : accord et copie effacés');
  // Stockage indisponible (Storage non activé) : l'accès s'ouvre quand même, sans copie.
  const noStorage = {...local, storage: {ref: () => ({putString: async () => { throw new Error('storage/unknown'); }, delete: async () => {}})}};
  const warn = console.warn; console.warn = () => {};
  const g2 = await m.grant({sync: noStorage, state, toast, copy: true, store: {snapshot: () => ({})}});
  console.warn = warn;
  assert.equal(g2.copyFailed, true);
  assert.equal(docs.get('supportAccess/local-olga').copy, false);
  await m.stop({sync: noStorage, silent: true});
  delete globalThis.localStorage; delete globalThis.firebase;
});
