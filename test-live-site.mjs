// 10.62 — Chantier en direct : règles pures, backend sur base en mémoire (quatre personnes, rejeu hors ligne).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as L from './live-site.js';
import {createLiveBackend, createLiveSiteDoc, createMemoryLiveDb, memoryStorage, siteFromDoc, createDemoLiveBackend,
  DEMO_LIVE_SITE_ID} from './live-site-backend.js';

const T0 = Date.parse('2026-12-18T10:00:00Z');
const MIN = 60000;
const settle = async () => { for (let i = 0; i < 6; i += 1) await new Promise(resolve => setImmediate(resolve)); };

// --- Règles pures ---
test('pesée : net calculé, virgule acceptée, cas refusés', () => {
  const ok = L.weighTicket({parcelId: 'p1', parcelName: 'Grand Champ', grossKg: '24 500', tareKg: '9 000', humidity: '31,5', number: 'T-1'});
  assert.equal(ok.ok, true);
  assert.equal(ok.value.netKg, 15500);
  assert.equal(ok.value.humidity, 31.5);
  assert.equal(L.weighTicket({parcelId: 'p1', grossKg: 100, tareKg: 100, number: '1'}).ok, false);
  assert.equal(L.weighTicket({parcelId: '', grossKg: 100, tareKg: 10, number: '1'}).ok, false);
  assert.equal(L.weighTicket({parcelId: 'p1', grossKg: 100, tareKg: 10, humidity: 70, number: '1'}).ok, false);
  assert.equal(L.weighTicket({parcelId: 'p1', grossKg: 100, tareKg: 10, number: ''}).ok, false);
  assert.equal(L.weighTicket({parcelId: 'p1', grossKg: 'abc', tareKg: 10, number: '1'}).ok, false);
  assert.equal(L.weighTicket({parcelId: 'p1', grossKg: 100, tareKg: 10, humidity: '', number: '1'}).value.humidity, null);
});

test('totaux : pesées annulées exclues, par parcelle et par culture, humidité pondérée', () => {
  const tickets = [
    {parcelId: 'a', parcelName: 'A', netKg: 10000, humidity: 30},
    {parcelId: 'a', parcelName: 'A', netKg: 5000, humidity: 36},
    {parcelId: 'b', parcelName: 'B', netKg: 2000, humidity: null},
    {parcelId: 'b', parcelName: 'B', netKg: 9000, humidity: 20, cancelled: true},
  ];
  const t = L.ticketTotals(tickets, {crop: 'Maïs grain'});
  assert.equal(t.count, 3);
  assert.equal(t.netKg, 17000);
  assert.equal(t.tonnes, 17);
  assert.deepEqual(t.byParcel.map(p => p.parcelId), ['a', 'b']);
  assert.equal(t.humidity, 32);
  assert.equal(t.byCrop[0].crop, 'Maïs grain');
});

test('position : au plus une fois par minute, sur 25 m de déplacement ou après 3 min', () => {
  const last = {lat: 47, lng: 6, at: T0};
  const same = {lat: 47, lng: 6};
  const moved = {lat: 47.0003, lng: 6}; // environ 33 m
  assert.equal(L.shouldSendPosition(null, same, T0), true);
  assert.equal(L.shouldSendPosition(last, moved, T0 + 30000), false);
  assert.equal(L.shouldSendPosition(last, moved, T0 + 61000), true);
  assert.equal(L.shouldSendPosition(last, same, T0 + 2 * MIN), false);
  assert.equal(L.shouldSendPosition(last, same, T0 + 3 * MIN), true);
  assert.equal(L.shouldSendPosition(last, {lat: 999, lng: 0}, T0 + 9 * MIN), false);
});

test('positions : âge lisible, grisées après 10 min', () => {
  const rows = L.positionRows({a: {lat: 47, lng: 6, at: T0 - 3 * MIN}, b: {lat: 47, lng: 6, at: T0 - 15 * MIN}, c: {lat: 'x'}},
    {now: T0, names: {a: 'Paul', b: 'Marie'}});
  assert.deepEqual(rows.map(r => [r.name, r.label, r.stale]), [['Marie', 'il y a 15 min', true], ['Paul', 'il y a 3 min', false]]);
  assert.equal(L.ageLabel(T0 - 10000, T0), 'à l’instant');
  assert.equal(L.ageLabel(T0 - 3 * 3600000, T0), 'il y a 3 h');
});

test('benne : appel expiré après 15 min, appel repris retiré, distance et temps estimés', () => {
  const events = [
    {id: 'e1', type: 'benne', clientAt: T0, lat: 47, lng: 6},
    {id: 'e2', type: 'benne', clientAt: T0 + 5 * MIN, lat: 47, lng: 6},
    {id: 'e3', type: 'benne', clientAt: T0 - 20 * MIN, lat: 47, lng: 6},
    {id: 'e4', type: 'prise', clientAt: T0 + 6 * MIN, refId: 'e2'},
  ];
  assert.deepEqual(L.openTrailerCalls(events, T0 + 10 * MIN).map(e => e.id), ['e1']);
  assert.equal(L.travelEstimate(2400).minutes, 6);
  assert.equal(L.formatDistance(2400), '2,4 km');
  assert.equal(L.formatDistance(850), '850 m');
});

test('aide : une aide résolue ne sonne plus', () => {
  const events = [{id: 'h1', type: 'aide'}, {id: 'h2', type: 'aide'}, {id: 'r1', type: 'resolu', refId: 'h1'}];
  assert.deepEqual(L.openHelps(events).map(e => e.id), ['h2']);
});

test('file d’envoi : pas de position, doublons retirés, autre compte exclu, benne expirée retirée', () => {
  assert.throws(() => L.outboxRow({kind: 'position', id: 'x', uid: 'u', workspaceId: 'w', siteId: 's'}));
  const base = {uid: 'u', workspaceId: 'w', siteId: 's'};
  const rows = [
    L.outboxRow({...base, kind: 'event', id: 'a', clientAt: T0, data: {type: 'aide'}}),
    L.outboxRow({...base, kind: 'event', id: 'a', clientAt: T0, data: {type: 'aide'}}),
    L.outboxRow({...base, uid: 'autre', kind: 'event', id: 'b', clientAt: T0, data: {type: 'aide'}}),
    L.outboxRow({...base, kind: 'event', id: 'c', clientAt: T0, data: {type: 'benne'}}),
    L.outboxRow({...base, kind: 'event', id: 'd', clientAt: T0 - 3600000, data: {type: 'aide'}}),
  ];
  const kept = L.outboxPrune(rows, {now: T0 + 16 * MIN, uid: 'u', workspaceId: 'w'});
  assert.deepEqual(kept.map(r => r.id), ['a', 'd']);
});

test('clôture : bloquée sans parcelle, identifiants fixes, pas de doublon à la seconde clôture', () => {
  const site = {title: 'Maïs ensilage', crop: 'Maïs fourrage', kind: 'ensilage', silo: {label: 'Silo'},
    parcels: [{id: 'p1', name: 'Grand Champ', ha: 12}, {id: 'p2', name: 'Pré', ha: 8}]};
  const tickets = [{id: 't1', parcelId: 'p1', parcelName: 'Grand Champ', netKg: 15000, humidity: 30}];
  assert.equal(L.closingPlan({site, siteId: 'c1', tickets: [{...tickets[0], parcelId: ''}], today: '2026-12-18'}).ok, false);
  const first = L.closingPlan({site, siteId: 'c1', tickets, today: '2026-12-18', campaignId: '2026/27'});
  const second = L.closingPlan({site, siteId: 'c1', tickets, today: '2026-12-18', campaignId: '2026/27'});
  assert.deepEqual(first.forages.map(f => f.id), second.forages.map(f => f.id));
  assert.equal(first.forages.length, 1);
  assert.equal(first.forages[0].type, 'ensilage-mais');
  assert.equal(first.forages[0].tonnes, 15);
  assert.equal(first.harvests.length, 0, 'pas de lot de récolte pour un ensilage');
  assert.equal(first.works.length, 2);
  assert.equal(first.works[0].status, 'Terminé');
  assert.equal(first.works[0].chantierId, 'c1');
  assert.equal(new Set([...first.works, ...first.forages].map(x => x.id)).size, 3);
});

test('clôture moisson : un lot de récolte par parcelle, en tonnes, avec l’humidité moyenne', () => {
  const site = {title: 'Blé', crop: 'Blé tendre', kind: 'moisson', parcels: [{id: 'p1', name: 'Nord', ha: 10}]};
  const plan = L.closingPlan({site, siteId: 'c2', today: '2026-07-10', tickets: [
    {parcelId: 'p1', netKg: 30000, humidity: 14}, {parcelId: 'p1', netKg: 10000, humidity: 16}]});
  assert.equal(plan.harvests[0].quantity, 40);
  assert.equal(plan.harvests[0].humidity, 14.5);
  assert.equal(plan.harvests[0].id, 'live_c2_p1');
  assert.equal(plan.forages.length, 0);
});

test('fiche : nom et parcelles obligatoires, position du silo complète ou absente', () => {
  const parcel = {id: 'p1', name: 'Nord', lat: 47, lng: 6, ha: 4};
  assert.equal(L.normalizeSiteInput({title: '', parcels: [parcel]}).ok, false);
  assert.equal(L.normalizeSiteInput({title: 'T', parcels: []}).ok, false);
  assert.equal(L.normalizeSiteInput({title: 'T', parcels: [{...parcel, lat: 'x'}]}).ok, false);
  assert.equal(L.normalizeSiteInput({title: 'T', parcels: [parcel], silo: {label: 'Silo', lat: '', lng: ''}}).ok, false);
  const ok = L.normalizeSiteInput({title: 'T', kind: 'inconnu', parcels: [parcel], silo: null});
  assert.equal(ok.ok, true);
  assert.equal(ok.value.kind, 'autre');
});

test('réouverture et purge : 30 jours, rôles', () => {
  const closed = {status: 'closed', purgeAt: T0 + 30 * 86400000};
  assert.equal(L.reopenAllowed({site: closed, role: 'manager', now: T0}).ok, true);
  assert.equal(L.reopenAllowed({site: closed, role: 'operator', now: T0}).ok, false);
  assert.equal(L.reopenAllowed({site: {status: 'open'}, role: 'owner', now: T0}).ok, false);
  assert.equal(L.reopenAllowed({site: closed, role: 'owner', now: T0 + 31 * 86400000}).ok, false);
  assert.equal(L.purgeAtMs(T0), T0 + 30 * 86400000);
  assert.equal(L.purgeDue({status: 'closed', purgeAt: T0}, T0 + 1), true);
  assert.equal(L.staleOpen({status: 'open', createdAt: T0 - 49 * 3600000}, T0), true);
});

test('nettoyage local : garde les envois des chantiers ouverts seulement', () => {
  const rows = [{siteId: 'open', clientAt: T0}, {siteId: 'closed', clientAt: T0}];
  const {keep, drop} = L.localCleanupRows(rows, {open: {status: 'open'}, closed: {status: 'closed'}}, T0 + MIN);
  assert.deepEqual(keep.map(r => r.siteId), ['open']);
  assert.deepEqual(drop.map(r => r.siteId), ['closed']);
});

test('rapport PDF : blocs avec titre et tableau par parcelle', () => {
  const blocks = L.liveReportBlocks({site: {title: 'Maïs', crop: 'Maïs', kind: 'ensilage'}, tickets: [
    {number: 'T1', parcelId: 'p1', parcelName: 'Nord', grossKg: 20000, tareKg: 5000, netKg: 15000, humidity: null, byName: 'Paul'}]});
  assert.equal(blocks[0].type, 'h1');
  assert.ok(blocks.some(b => b.type === 'table' && b.rows.length === 1));
});

test('identifiants : sûrs pour Firestore, sans caractère de séparation', () => {
  assert.equal(L.safeId('a/b c'), 'a_b_c');
  assert.equal(L.cleanText('a\u0000b  c\n', 10), 'a b c');
});

// --- Backend sur base en mémoire : quatre personnes, hors ligne, rejeu ---
function fakeGeo() {
  let cb = null, cleared = 0;
  return {
    watchPosition(fn) { cb = fn; return 7; },
    clearWatch() { cleared += 1; cb = null; },
    fix: async (lat, lng, at) => { if (cb) await cb({coords: {latitude: lat, longitude: lng, accuracy: 6, heading: 90}}); },
    get cleared() { return cleared; },
  };
}

async function setupSite() {
  let t = T0;
  const now = () => t;
  const memory = createMemoryLiveDb({now});
  const sdk = memory.sdk;
  const owner = memory.client('u_owner');
  const payload = {title: 'Ensilage maïs', crop: 'Maïs fourrage', kind: 'ensilage', parcels: [
    {id: 'p1', name: 'Grand Champ', lat: 47.1, lng: 6.2, ha: 12}], silo: {label: 'Silo', lat: 47.09, lng: 6.19}};
  await createLiveSiteDoc({db: owner, FieldValue: sdk.FieldValue, workspaceId: 'ws1', siteId: 'c1', uid: 'u_owner', payload});
  const storages = {};
  const make = (uid, name, role, opts = {}) => {
    const db = opts.db || memory.client(uid);
    storages[uid] = storages[uid] || memoryStorage();
    return createLiveBackend({db, FieldValue: sdk.FieldValue, Timestamp: sdk.Timestamp, Blob: sdk.Blob, workspaceId: 'ws1', siteId: 'c1', uid, name,
      role, inApp: true, now, storage: storages[uid], geo: opts.geo || null, wakeLock: null, ...opts.extra});
  };
  const people = {
    owner: make('u_owner', 'Thibault', 'manager', {db: owner}),
    paul: make('u_paul', 'Paul', 'operator'),
    marie: make('u_marie', 'Marie', 'operator'),
    jules: make('u_jules', 'Jules', 'operator'),
  };
  const advance = ms => { t += ms; };
  return {memory, people, now, advance, make, storages, setTime: v => { t = v; }};
}

test('quatre personnes : postes, partage, benne, aide, pesée, clôture', async t => {
  const env = await setupSite();
  const {people} = env;
  for (const b of Object.values(people)) { b.start(); t.after(() => b.stop()); }
  await settle();
  assert.equal(people.owner.state.site.title, 'Ensilage maïs');
  await people.paul.takePost({post: 'machine', equipment: 'Ensileuse'});
  await people.marie.takePost({post: 'benne', equipment: 'Benne 1'});
  await people.jules.takePost({post: 'silo'});
  await people.owner.takePost({post: 'observateur'});
  await settle();
  assert.equal(Object.keys(people.paul.state.site.posts).length, 4);
  assert.equal(people.paul.state.myPost.post, 'machine');

  // Paul partage sa position : une seule envoi pour deux fixes rapprochés
  const geo = fakeGeo();
  const paul = env.make('u_paul', 'Paul', 'operator', {geo});
  paul.start(); t.after(() => paul.stop());
  await settle();
  assert.equal(await paul.startSharing({consent: false}), false, 'sans accord, rien ne part');
  assert.equal(await paul.startSharing({consent: true}), true);
  await geo.fix(47.1, 6.2);
  await settle();
  await paul.refreshPositions();
  assert.ok(paul.state.positions['u_paul']);
  const firstAt = paul.state.positions['u_paul'].at;
  env.advance(20000);
  await geo.fix(47.1001, 6.2001);
  await settle();
  await paul.refreshPositions();
  assert.equal(paul.state.positions['u_paul'].at, firstAt, 'pas de nouvel envoi avant une minute');
  paul.stopSharing();
  await settle();
  await paul.refreshPositions();
  assert.equal(paul.state.positions['u_paul'], undefined, 'la position disparaît à l’arrêt du partage');
  assert.equal(geo.cleared >= 1, true);

  // Marie appelle une benne ; Paul la prend
  await people.marie.callTrailer({note: 'Bennes à 2 km'});
  await settle();
  const call = people.paul.state.events.find(e => e.type === 'benne');
  assert.ok(call, 'l’appel arrive chez les autres');
  await people.paul.takeCall(call.id);
  await settle();
  assert.equal(L.openTrailerCalls(people.marie.state.events, env.now()).length, 0, 'appel repris');

  // Jules perd le réseau : son aide et sa pesée restent sur son téléphone, puis partent une seule fois
  people.jules.stop();
  const julesDb = env.memory.client('u_jules');
  const julesOffline = env.make('u_jules', 'Jules', 'operator', {db: julesDb, extra: {}});
  julesDb.setOffline(true);
  julesOffline.start(); t.after(() => julesOffline.stop());
  await settle();
  const helpAt = env.now();
  await julesOffline.help({note: 'Bourrage'});
  assert.equal(julesOffline.state.outbox.length, 1, 'l’aide attend le réseau');
  env.advance(10 * MIN);
  await julesOffline.addTicket({parcelId: 'p1', parcelName: 'Grand Champ', grossKg: 30000, tareKg: 10000, humidity: 14, number: 'T-42'},
    {photoBytes: new Uint8Array(1000).fill(7)});
  assert.equal(julesOffline.state.outbox.length, 2);
  julesDb.setOffline(false);
  await julesOffline.flush();
  await julesOffline.flush(); // rejeu : rien ne se double
  await settle();
  const helps = [...env.memory.docs.keys()].filter(k => k.includes('/events/') && env.memory.docs.get(k).type === 'aide');
  assert.equal(helps.length, 1, 'une seule aide sur le serveur');
  assert.equal(env.memory.docs.get(helps[0]).clientAt, helpAt, 'l’aide garde son heure d’origine');
  const tickets = [...env.memory.docs.keys()].filter(k => k.includes('/tickets/'));
  assert.equal(tickets.length, 1);
  assert.equal(env.memory.docs.get(tickets[0]).netKg, 20000);
  assert.equal(env.memory.docs.get(tickets[0]).hasPhoto, true);
  assert.equal(julesOffline.state.outbox.length, 0);
});

test('file persistante : une pesée hors ligne survit au rechargement et n’est envoyée qu’une fois', async t => {
  const env = await setupSite();
  const storage = memoryStorage();
  const db = env.memory.client('u_marie');
  const first = createLiveBackend({db, FieldValue: env.memory.sdk.FieldValue, Blob: env.memory.sdk.Blob, workspaceId: 'ws1', siteId: 'c1',
    uid: 'u_marie', name: 'Marie', role: 'operator', now: env.now, storage, geo: null, wakeLock: null});
  db.setOffline(true);
  first.start(); t.after(() => first.stop());
  await settle();
  await first.addTicket({parcelId: 'p1', parcelName: 'Grand Champ', grossKg: 9000, tareKg: 4000, number: 'R-1'});
  first.stop();
  db.setOffline(false);
  const second = createLiveBackend({db, FieldValue: env.memory.sdk.FieldValue, Blob: env.memory.sdk.Blob, workspaceId: 'ws1', siteId: 'c1',
    uid: 'u_marie', name: 'Marie', role: 'operator', now: env.now, storage, geo: null, wakeLock: null});
  second.start(); t.after(() => second.stop());
  await settle();
  await second.flush();
  const count = [...env.memory.docs.keys()].filter(k => k.includes('/tickets/')).length;
  assert.equal(count, 1);
  assert.equal(second.state.outbox.length, 0);
});

test('benne hors ligne : expire après 15 min, jamais envoyée', async t => {
  const env = await setupSite();
  const db = env.memory.client('u_marie');
  const marie = env.make('u_marie', 'Marie', 'operator', {db});
  db.setOffline(true);
  marie.start(); t.after(() => marie.stop());
  await settle();
  await marie.callTrailer({});
  env.advance(16 * MIN);
  db.setOffline(false);
  await marie.flush();
  const calls = [...env.memory.docs.keys()].filter(k => k.includes('/events/') && env.memory.docs.get(k).type === 'benne');
  assert.equal(calls.length, 0);
  assert.equal(marie.state.outbox.length, 0);
});

test('droits : un opérateur ne clôture pas ni n’annule une pesée ; le responsable clôture et rouvre', async t => {
  const env = await setupSite();
  const {people} = env;
  for (const b of Object.values(people)) { b.start(); t.after(() => b.stop()); }
  await settle();
  await people.paul.takePost({post: 'machine'});
  await people.paul.addTicket({parcelId: 'p1', parcelName: 'Grand Champ', grossKg: 9000, tareKg: 4000, number: 'A'});
  await settle();
  await assert.rejects(people.paul.closeSite(), /clôturer/);
  await assert.rejects(people.paul.cancelTicket('x'), /annuler/);
  const ticket = people.paul.state.tickets[0];
  await people.owner.cancelTicket(ticket.id);
  await settle();
  assert.equal(people.owner.state.tickets[0].cancelled, true);
  assert.equal(L.ticketTotals(people.owner.state.tickets).count, 0);

  await people.owner.addTicket({parcelId: 'p1', parcelName: 'Grand Champ', grossKg: 20000, tareKg: 5000, number: 'B', humidity: 25});
  await settle();
  await people.owner.closeSite();
  await settle();
  assert.equal(people.owner.state.site.status, 'closed');
  assert.equal(people.owner.state.site.purgeAt - env.now(), 30 * 86400000);
  assert.equal(env.memory.docs.has('workspaces/ws1/liveSites/c1/live/positions'), false, 'positions supprimées à la clôture');
  await assert.rejects(people.paul.takePost({post: 'benne'}), /clôturé/);
  const plan = L.closingPlan({site: people.owner.state.site, siteId: 'c1', tickets: people.owner.state.tickets, today: '2026-12-18'});
  assert.equal(plan.forages[0].tonnes, 15);
  await people.owner.reopenSite();
  await settle();
  assert.equal(people.owner.state.site.status, 'open');
  assert.equal(people.owner.state.site.purgeAt, null);
});

test('lecture d’un document : siteFromDoc et chantiers listés', () => {
  const doc = {exists: true, id: 'c9', data: () => ({title: 'X', createdAt: {toMillis: () => 5}, closedAt: null, purgeAt: null})};
  assert.equal(siteFromDoc(doc).createdAt, 5);
  assert.equal(siteFromDoc({exists: false}), null);
});

test('démo : même écran, base locale, aucune donnée réelle', async t => {
  const demo = createDemoLiveBackend({uid: 'demo_moi', name: 'Vous'});
  demo.start(); t.after(() => demo.stop());
  await settle();
  assert.equal(demo.state.site.id, DEMO_LIVE_SITE_ID);
  assert.ok(demo.state.site.parcels.length >= 2);
  await demo.refreshPositions();
  assert.equal(Object.keys(demo.state.positions).length, 2);
});
