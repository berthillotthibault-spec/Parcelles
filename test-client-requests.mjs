// Phase 7 (10.55) : demandes des clients d'une ETA (client-requests.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {linkParcels, linkDoc, buildRequest, toRest, fromRest, fromRestDoc, requestCommit, cancelCommit, newRequestId, newToken,
  validToken, validRequestId, linkUrl, filterRequests, sortRequests, newCount, workPrefill, reconcile, etaUpdate, linkMessage,
  canHandle, LIMITS} from './client-requests.js';

const square = (lng, lat) => ({type: 'Polygon', coordinates: [[[lng, lat], [lng + 0.01, lat], [lng + 0.01, lat + 0.01], [lng, lat + 0.01], [lng, lat]]]});
const parcels = [
  {id: 'p2', nom: 'Les Vignes', clientId: 'c1', surfaceHa: 3.456, culture: 'Maïs', geometry: square(4, 46)},
  {id: 'p1', nom: 'Grand champ', clientId: 'c1', surfaceHa: '4,2'},
  {id: 'p3', nom: 'Chez un autre', clientId: 'c2', surfaceHa: 1},
  {id: 'p4', nom: 'Supprimée', clientId: 'c1', surfaceHa: 1, deletedAt: 5}
];
const link = {clientId: 'c1', clientName: 'GAEC du Pré', parcels: linkParcels(parcels, 'c1')};

test('lien : seulement les parcelles actives du client, triées, avec centre approximatif et surface', () => {
  assert.deepEqual(link.parcels.map(p => p.id), ['p1', 'p2']);
  const vignes = link.parcels[1];
  assert.equal(vignes.areaHa, 3.46);
  assert.ok(Math.abs(vignes.lat - 46.005) <= 0.006 && Math.abs(vignes.lng - 4.005) <= 0.006);
  assert.notEqual(vignes.lat,46.005);
  assert.equal(link.parcels[0].lat, null, 'sans contour, pas de position');
  const d = linkDoc({workspaceId: 'ws', client: {id: 'c1', name: 'GAEC du Pré'}, parcels, etaName: 'ETA Martin', uid: 'u1'});
  assert.deepEqual(Object.keys(d).sort(), ['active', 'clientId', 'clientName', 'createdBy', 'etaName', 'parcels', 'v', 'workspaceId']);
  assert.equal(d.active, true);
});

test('jetons et identifiants non devinables, adresse de la page', () => {
  const t = newToken();
  assert.ok(validToken(t) && !validToken('court') && !validToken(t + '/x'));
  assert.ok(validRequestId(newRequestId()) && newRequestId().length === 20);
  assert.equal(linkUrl('A'.repeat(24), 'https://ex.fr/app/'), `https://ex.fr/app/demande.html#${'A'.repeat(24)}`);
});

test('demande : saisie contrôlée, parcelles inconnues ignorées, surface calculée', () => {
  const today = '2026-12-08';
  let r = buildRequest({}, link, {token: 't', today});
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, ['Indiquez le travail à faire.', 'Choisissez une parcelle ou indiquez le lieu.']);
  r = buildRequest({work: 'Semis', parcelIds: ['p1', 'p2', 'p3'], wishedDate: '2026-12-01'}, link, {token: 't', today});
  assert.deepEqual(r.errors, ['La date souhaitée est déjà passée.']);
  r = buildRequest({work: ' Semis ', parcelIds: ['p1', 'p2', 'p3', 'p1'], wishedDate: '2026-12-10', urgent: true, note: 'x'.repeat(2000), lat: '46.1', lng: 4.2}, link, {token: 'tok', today});
  assert.equal(r.ok, true);
  assert.deepEqual(r.doc.parcelIds, ['p1', 'p2'], 'p3 appartient à un autre client');
  assert.deepEqual(r.doc.parcelNames, ['Grand champ', 'Les Vignes']);
  assert.equal(r.doc.areaHa, 3.46, '« 4,2 » n’est pas un nombre JS : seule la surface lisible compte');
  assert.equal(r.doc.note.length, LIMITS.note);
  assert.equal(r.doc.lat, 46.1);
  assert.equal(r.doc.status, 'nouvelle');
  assert.equal(r.doc.clientId, 'c1');
  r = buildRequest({work: 'Broyage', place: 'Bord de route', lat: 'abc', lng: 4}, link, {token: 'tok', today});
  assert.equal(r.ok, true);
  assert.equal(r.doc.lat, null); assert.equal(r.doc.lng, null); assert.equal(r.doc.areaHa, null);
});

test('REST : aller-retour des valeurs et lot d’envoi (limite + création)', () => {
  const value = {a: 'x', n: 3, f: 1.5, b: false, z: null, l: [1, 'y'], m: {k: 'v'}};
  assert.deepEqual(fromRest(toRest(value)), value);
  assert.deepEqual(fromRestDoc({name: 'projects/p/databases/(default)/documents/c/abc', fields: toRest({x: 1}).mapValue.fields}), {id: 'abc', x: 1});
  const {doc} = buildRequest({work: 'Semis', parcelIds: ['p1']}, link, {token: 'tok', today: '2026-12-08'});
  const body = requestCommit('proj', {token: 'tok', workspaceId: 'ws', id: 'rid', doc});
  assert.equal(body.writes.length, 3);
  assert.equal(body.writes[0].transform.document, 'projects/proj/databases/(default)/documents/clientLinks/tok');
  assert.equal(body.writes[1].update.name, 'projects/proj/databases/(default)/documents/workspaces/ws/clientRequests/rid');
  assert.deepEqual(body.writes[1].currentDocument, {exists: false});
  assert.deepEqual(body.writes[1].updateTransforms.map(t => t.fieldPath), ['createdAt', 'updatedAt']);
  assert.equal(body.writes[2].update.name,'projects/proj/databases/(default)/documents/workspaces/ws/clientRequestStatus/rid');
  assert.deepEqual(Object.keys(body.writes[2].update.fields).sort(),['plannedDate','status']);
  const cancel = cancelCommit('proj', {workspaceId: 'ws', id: 'rid'});
  assert.equal(cancel.writes[1].update.fields.status.stringValue,'annulee');
  assert.deepEqual(cancel.writes[0].updateMask.fieldPaths, ['status']);
  assert.equal(cancel.writes[0].update.fields.status.stringValue, 'annulee');
});

test('côté ETA : tri, filtres, compte des nouvelles', () => {
  const list = [
    {id: 'a', status: 'planifiee', createdAt: 5},
    {id: 'b', status: 'nouvelle', createdAt: 1},
    {id: 'c', status: 'nouvelle', createdAt: 3, urgent: true},
    {id: 'd', status: 'vue', createdAt: 9},
    {id: 'e', status: 'annulee', createdAt: 8}
  ];
  assert.deepEqual(sortRequests(list).map(r => r.id), ['c', 'b', 'd', 'a', 'e']);
  assert.deepEqual(filterRequests(list, 'todo').map(r => r.id), ['c', 'b', 'd']);
  assert.deepEqual(filterRequests(list, 'closed').map(r => r.id), ['e']);
  assert.equal(newCount(list), 2);
  assert.ok(canHandle('editor') && !canHandle('operator') && !canHandle('viewer'));
});

test('planifier : travail « À faire » à la date souhaitée, jamais dans le passé', () => {
  const r = {id: 'r1', clientName: 'GAEC', work: 'Semis', wishedDate: '2026-12-20', urgent: true, place: 'Lieu-dit', lat: 46.1, lng: 4.2, note: 'Portail bleu', contact: '06'};
  const p = workPrefill(r, {today: '2026-12-08'});
  assert.equal(p.status, 'À faire'); assert.equal(p.plannedDate, '2026-12-20'); assert.equal(p.clientRequestId, 'r1');
  assert.match(p.note, /Demande de GAEC \(urgent\) · Lieu-dit · GPS 46\.10000, 4\.20000 · Portail bleu · Contact : 06/);
  assert.equal(workPrefill({...r, wishedDate: '2026-11-01'}, {today: '2026-12-08'}).date, '2026-12-08');
  assert.equal(workPrefill({...r, work: 'Autre'}, {today: '2026-12-08'}).type, '');
});

test('rapprochement : terminé quand tout le travail (groupé) est fait, à traiter s’il est mis à la corbeille', () => {
  const pending = w => w.status !== 'Terminé';
  const reqs = [{id: 'r1', status: 'planifiee', workId: 'w1'}, {id: 'r2', status: 'planifiee', workId: 'w2'},
    {id: 'r3', status: 'planifiee', workId: 'w9'}, {id: 'r4', status: 'planifiee', workId: 'w4'}, {id: 'r5', status: 'vue', workId: 'w1'}];
  const works = [{id: 'w1', status: 'Terminé'}, {id: 'w2', status: 'Terminé', batchId: 'b'}, {id: 'w3', status: 'À faire', batchId: 'b'},
    {id: 'w4', status: 'À faire', deletedAt: 7}];
  assert.deepEqual(reconcile(reqs, works, pending), [{id: 'r1', status: 'terminee'}, {id: 'r4', status: 'vue', workId: '', plannedDate: ''}]);
  works[2].status = 'Terminé';
  assert.deepEqual(reconcile(reqs, works, pending).map(x => x.id), ['r1', 'r2', 'r4']);
});

test('mises à jour de l’ETA limitées aux clés permises, message d’envoi du lien', () => {
  assert.deepEqual(etaUpdate({status: 'refusee', etaNote: 'x'.repeat(600), work: 'Labour'}), {status: 'refusee', etaNote: 'x'.repeat(500)});
  const m = linkMessage({clientName: 'Paul', etaName: 'ETA Martin', url: 'https://ex.fr/demande.html#t'});
  assert.match(m, /^Bonjour Paul, .*https:\/\/ex\.fr\/demande\.html#t/);
  assert.match(m, /ETA Martin$/);
});

test('mes prestataires : lien collé, lien prérempli depuis une parcelle et relecture par la page', async () => {
  const {tokenFromText, providerUrl, parseHash, addProvider} = await import('./client-requests.js');
  const t = 'AbCdEfGhIjKlMnOpQrStUvWx';
  assert.equal(tokenFromText(`Bonjour, voici le lien : https://ex.fr/Parcelles/demande.html#${t}\nETA Martin`), t);
  assert.equal(tokenFromText(t), t);
  assert.equal(tokenFromText('https://ex.fr/demande.html#court'), '');
  assert.equal(tokenFromText(`https://ex.fr/demande.html#${t}X`), '');
  const url = providerUrl(t, {name: 'Grand champ & bois', areaHa: 4.236, lat: 46.1, lng: 4.2}, 'https://ex.fr/app/');
  assert.equal(url, `https://ex.fr/app/demande.html#${t}&lieu=Grand+champ+%26+bois&ha=4.24&lat=46.100000&lng=4.200000`);
  assert.deepEqual(parseHash(new URL(url).hash), {token: t, place: 'Grand champ & bois', areaHa: 4.24, lat: 46.1, lng: 4.2});
  assert.deepEqual(parseHash(`#${t}`), {token: t, place: '', areaHa: null, lat: null, lng: null});
  assert.deepEqual(parseHash(`#${t}&lat=200&lng=4`).lat, null);
  assert.equal(providerUrl(t, null, 'https://ex.fr/'), `https://ex.fr/demande.html#${t}`);
  const list = addProvider(addProvider([], {token: 'a', etaName: 'A'}), {token: 'b', etaName: 'B'});
  assert.deepEqual(addProvider(list, {token: 'a', etaName: 'A2'}).map(x => x.etaName), ['A2', 'B']);
});

test('Worker : annonce d’une demande aux abonnés de l’ETA, une seule fois, abonnés périmés retirés', async () => {
  const {pushNotify, pushSubscribe} = await import('./tools/worker-passkeys.example.js');
  const kv = new Map();
  const PASSKEYS = {get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }};
  const {privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const env = {PASSKEYS, __accessToken: 'tok', FIREBASE_PROJECT_ID: 'p', VAPID_PUBLIC: 'BPub', VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey))};
  const ua = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const p256dh = Buffer.from(await crypto.subtle.exportKey('raw', ua.publicKey)).toString('base64url'), auth = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
  kv.set('push:ws:ws1', JSON.stringify([{endpoint: 'https://push.example/ok', keys: {p256dh, auth}, uid: 'u1'}, {endpoint: 'https://push.example/gone', keys: {p256dh, auth}, uid: 'u2'}]));
  const now = Date.now(), calls = [];
  const fields = {status: {stringValue: 'nouvelle'}, createdAt: {timestampValue: new Date(now - 60000).toISOString()}, clientName: {stringValue: 'GAEC du Pré'},
    work: {stringValue: 'Semis'}, parcelNames: {arrayValue: {values: [{stringValue: 'Grand champ'}]}}, place: {stringValue: ''}, urgent: {booleanValue: true}};
  const fetchImpl = async (url, init = {}) => {
    calls.push({url, init});
    if (url.startsWith('https://firestore.googleapis.com/')) return url.includes('/clientRequests/ReqReqReqReqReqReqRe') ? new Response(JSON.stringify({fields})) : new Response('{}', {status: 404});
    return new Response('', {status: url.endsWith('/gone') ? 410 : 201});
  };
  const id = 'ReqReqReqReqReqReqRe';
  assert.deepEqual(await pushNotify(env, {workspaceId: 'ws1', requestId: id}, {fetchImpl, now}), {ok: true, sent: 1});
  const pushes = calls.filter(c => c.url.startsWith('https://push.example/'));
  assert.equal(pushes.length, 2);
  assert.match(pushes[0].init.headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=BPub$/);
  assert.equal(pushes[0].init.headers['content-encoding'], 'aes128gcm');
  assert.deepEqual(JSON.parse(kv.get('push:ws:ws1')).map(s => s.endpoint), ['https://push.example/ok'], 'abonné périmé (410) retiré');
  assert.deepEqual(await pushNotify(env, {workspaceId: 'ws1', requestId: id}, {fetchImpl, now}), {ok: true, sent: 0}, 'une seule annonce par demande');
  await assert.rejects(pushNotify(env, {workspaceId: 'ws1', requestId: 'AutreAutreAutreAutre'}, {fetchImpl, now}), /Demande inconnue/);
  kv.delete(`push:sent:${id}`);
  await assert.rejects(pushNotify(env, {workspaceId: 'ws1', requestId: id}, {fetchImpl, now: now + 3600000}), /Demande inconnue/, 'trop ancienne');
  await assert.rejects(pushNotify(env, {workspaceId: '../x', requestId: id}, {fetchImpl, now}), /Demande inconnue/);
  await assert.rejects(pushSubscribe(env, {idToken: 'pas-un-jeton', workspaceId: 'ws1', subscription: {}}, {fetchImpl}), /Session/);
});

test('parcelles PAC de la demande (10.61.2) : contour en texte, même identifiant RPG que la carte', async () => {
  const {rpgRequestEntry, rpgRequestFeature, rpgRequestLabel} = await import('./client-requests.js');
  const {rpgFeatureToParcel, rpgFeatureId} = await import('./rpg.js');
  const raw = {type: 'Feature', id: 'f1', properties: {id_parcel: '12345', code_cultu: 'BTH', surf_parc: 3.21, lib_commune: 'Bourg'}, geometry: square(4.1234567, 46.7654321)};
  const parcel = rpgFeatureToParcel(raw, {year: 2024});
  const entry = rpgRequestEntry(parcel, 2024);
  let r = buildRequest({work: 'Semis', place: 'Parcelle PAC 2024 : n° 12345', rpgParcels: [entry, entry, {rpgId: '', year: 2024}]}, link, {token: 't', today: '2026-12-08'});
  assert.equal(r.ok, true);
  assert.equal(r.doc.rpgParcels.length, 1, 'doublon et entrée sans identifiant écartés');
  const stored = fromRestDoc({name: 'x/y', fields: Object.fromEntries(Object.entries(r.doc).map(([k, v]) => [k, toRest(v)]))}).rpgParcels[0];
  assert.equal(typeof stored.geometry, 'string');
  assert.equal(JSON.parse(stored.geometry).coordinates[0][0][0], 4.123457, 'coordonnées arrondies à 6 décimales');
  const feature = rpgRequestFeature(stored);
  assert.equal(rpgFeatureId(feature, {year: stored.year}), rpgFeatureId(raw, {year: 2024}));
  assert.equal(rpgFeatureToParcel(feature, {year: 2024}).surfaceHa, 3.21);
  assert.match(rpgRequestLabel(stored), /^n° 12345, .+, 3,21 ha$/);
  assert.equal(rpgRequestFeature({...stored, geometry: '{'}), null);
  r = buildRequest({work: 'Semis', place: 'ici'}, link, {token: 't', today: '2026-12-08'});
  assert.equal('rpgParcels' in r.doc, false, 'champ absent sans parcelle PAC (règles : facultatif)');
  const big = buildRequest({work: 'Semis', place: 'ici', rpgParcels: [{...entry, geometry: {type: 'Polygon', coordinates: [Array.from({length: 2000}, (_, i) => [4 + i / 1e4, 46.123456])]}}]}, link, {token: 't', today: '2026-12-08'});
  assert.equal(big.doc.rpgParcels[0].geometry, '', 'contour trop lourd abandonné');
});
