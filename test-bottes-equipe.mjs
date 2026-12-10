// 10.61 — Bottes au champ, échéances d'entretien, pesée de lot, parcelles PAC au fil de la carte, notifications d'équipe.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stackPatch, haulPlan, stacksLeft, stacksTotal, placedBales, finishBalingPlan, guessProduct, parseBales, stackTitle} from './bale-stacks.js';
import {visiblePoints, BALE_POINT_TYPE, balePinHtml} from './map-points.js';
import {isBalingType} from './quick-work.js';
import {forageBalance} from './forage.js';
import {maintenanceDues, machineDuePatch, baleCounter, buildEquipmentRow, dueText} from './materiel-refonte-model.js';
import {lotWeighingEvents, lastWeighing, gainSince} from './herd-lot.js';
import {createRpgLive, padBox, boxContains} from './rpg-live.js';
import {teamPushEvents, createTeamPush} from './team-push.js';
import {assignPatch} from './team-work.js';

const today = '2026-07-20';
const base = () => ({parcelles: [{id: 'p1', nom: 'Grand Champ', surfaceHa: 10, culture: 'Blé tendre'}, {id: 'p2', nom: 'Pré', surfaceHa: 4, culture: 'Prairie'}], points: [], stockItems: [], integrationImports: [], interventions: [], preferences: {}});

test('tas : saisie, correction et affichage tant qu’il reste des bottes', () => {
  const tas = stackPatch({bales: '42', product: 'foin', note: ' bord de route '}, null, {today});
  assert.deepEqual([tas.type, tas.bales, tas.balesTotal, tas.product, tas.note, tas.date], [BALE_POINT_TYPE, 42, 42, 'foin', 'bord de route', today]);
  assert.equal(stackTitle(tas), '42 bottes · foin');
  for (const bad of ['', '0', '-3', '2,5', '99999', 'x']) assert.throws(() => stackPatch({bales: bad}, null, {today}), /nombre de bottes/);
  assert.equal(parseBales('1 200'), 1200);
  const fixed = stackPatch({bales: 10, product: 'foin'}, {...tas, bales: 12, hauls: [{bales: 30}]}, {today});
  assert.deepEqual([fixed.bales, fixed.balesTotal], [10, 40], 'les bottes déjà rentrées restent comptées');
  assert.equal(visiblePoints([tas, {...tas, bales: 0}]).length, 1, 'un tas vidé disparaît de la carte');
  assert.match(balePinHtml({bales: '<b>', product: '"x'}), /<b>0<\/b>/);
});

test('rentrée : partielle, totale, article en bottes réutilisé', () => {
  const s = base(), tas = {id: 't', ...stackPatch({bales: 40, product: 'paille'}, null, {today})};
  const part = haulPlan(s, tas, {bales: 15, date: today, by: 'Luc'});
  assert.deepEqual([part.point.bales, part.point.balesTotal, part.emptied, part.newItem, part.item.name, part.item.unit], [25, 40, false, true, 'Paille en bottes', 'bottes']);
  s.stockItems.push({id: 'i', name: 'Paille de blé', unit: 'bottes', quantity: 3}, {id: 'j', name: 'Paille', unit: 't', quantity: 3});
  const rest = haulPlan(s, part.point, {bales: 25, date: today});
  assert.deepEqual([rest.point.bales, rest.emptied, rest.item.id, rest.point.hauls.length], [0, true, 'i', 2]);
  assert.throws(() => haulPlan(s, part.point, {bales: 26, date: today}), /ne reste que 25 bottes/);
});

test('fin de pressage : total des tas, récolte créée ou complétée, paille hors du fourrage', () => {
  const s = base();
  s.points.push({id: 'a', parcelId: 'p2', ...stackPatch({bales: 30, product: 'foin'}, null, {today})}, {id: 'b', parcelId: 'p2', ...stackPatch({bales: 12, product: 'foin'}, {hauls: [{bales: 8}], date: today}, {today})},
    {id: 'vieux', parcelId: 'p2', ...stackPatch({bales: 99, product: 'foin'}, null, {today: '2026-05-01'})});
  assert.equal(stacksTotal(stacksLeft(s, 'p2')), 141);
  assert.equal(placedBales(s, 'p2', {product: 'foin', today}), 50, 'bottes rentrées comprises, ancienne coupe exclue');
  assert.ok(isBalingType('Pressage') && isBalingType('Enrubannage') && !isBalingType('Fauche') && !isBalingType('Épandage'));
  assert.equal(guessProduct(s, {type: 'Pressage', parcelId: 'p2'}), 'foin');
  assert.equal(guessProduct(s, {type: 'Pressage', parcelId: 'p1'}), 'paille');
  const work = {id: 'w', type: 'Pressage', parcelId: 'p2', status: 'À faire', date: '2026-07-18'};
  const plan = finishBalingPlan(s, work, {bales: 50, product: 'foin', date: today});
  assert.deepEqual([plan.work.status, plan.work.plannedDate, plan.work.date, plan.work.bales, plan.mode, plan.perHa, plan.record.bales, plan.record.workId], ['Terminé', '2026-07-18', today, 50, 'create', 12.5, 50, 'w']);
  const fauche = {id: 'r', farmKind: 'forage', entry: 'harvest', type: 'foin', parcelId: 'p2', date: '2026-07-17', mode: 'bales', bales: 45, cut: 1, msPct: 85, baleKg: 300, tms: 11};
  s.integrationImports = [fauche];
  const merged = finishBalingPlan(s, work, {bales: 50, product: 'foin', date: today});
  assert.deepEqual([merged.mode, merged.existing.id, merged.record.bales, merged.record.cut, merged.record.baleKg, merged.record.date], ['update', 'r', 50, 1, 300, '2026-07-17']);
  s.integrationImports = [{...fauche, mode: 'tonnes', tonnes: 12}];
  assert.equal(finishBalingPlan(s, work, {bales: 50, product: 'foin', date: today}).mode, 'kept');
  s.integrationImports = [{...fauche, workId: 'autre'}];
  assert.equal(finishBalingPlan(s, work, {bales: 5, product: 'foin', date: today}).mode, 'create', 'un second pressage n’écrase pas le premier');
  s.integrationImports = [{...fauche, bales: 200, type: 'paille', tms: 44}];
  const b = forageBalance(s, {today});
  assert.deepEqual([b.harvested, 'paille' in b.byType], [0, false]);
});

test('entretien : une échéance par opération, en heures, à une date ou en bottes', () => {
  const presse = {id: 'm', nom: 'Presse', currentMeter: 900, baleMeter: 10000, baleMeterDate: '2026-07-01'};
  const works = [{equipmentId: 'm', status: 'Terminé', date: '2026-07-10', bales: 4600}, {equipmentId: 'm', status: 'Terminé', date: '2026-06-10', bales: 999}, {equipmentId: 'm', status: 'À faire', date: '2026-07-12', bales: 50}];
  assert.equal(baleCounter(presse, works), 14600);
  const records = [
    {id: '1', equipmentId: 'm', type: 'Graissage', date: '2026-07-01', multiDue: true, nextBales: 15000, createdAt: 1},
    {id: '2', equipmentId: 'm', type: 'Vidange', date: '2025-07-01', multiDue: true, nextDue: 850, createdAt: 1},
    {id: '3', equipmentId: 'm', type: 'Courroies', date: '2026-01-01', multiDue: true, nextDate: '2027-01-01', createdAt: 1},
    {id: '4', equipmentId: 'm', type: 'Pneus', date: '2026-01-01', nextDue: 100}];
  const dues = maintenanceDues(presse, records, {today, works});
  assert.deepEqual(dues.map(d => [d.type, d.level]), [['Vidange', 'late'], ['Graissage', 'soon'], ['Courroies', 'ok']], 'l’ancienne fiche sans multiDue ne crée pas d’échéance');
  assert.equal(dueText(dues[0]), 'dépassé de 50 h');
  assert.match(dueText(dues[1]), /dans 400 bottes/);
  assert.deepEqual(machineDuePatch(presse, records), {maintenanceDue: 850, maintenanceDate: '2027-01-01', duesFromRecords: true});
  assert.equal(buildEquipmentRow(presse, records, {today, works}).status.key, 'due');
  const faite = [...records, {id: '5', equipmentId: 'm', type: 'Vidange', date: '2026-07-19', multiDue: true, nextDue: 1150, createdAt: 2}];
  assert.equal(machineDuePatch({...presse, maintenanceDue: 850, duesFromRecords: true}, faite).maintenanceDue, 1150);
  assert.equal(machineDuePatch({id: 'x', maintenanceDue: 700}, []).maintenanceDue, 700, 'échéance saisie sur la fiche conservée');
  assert.equal(machineDuePatch({id: 'x', maintenanceDue: 700, duesFromRecords: true}, []).maintenanceDue, null);
});

test('pesée d’un lot : poids vides ignorés, animal fautif nommé, gain du jour', () => {
  const s = {animals: [{id: 'a', name: 'Belle'}, {id: 'b', name: 'Gamin'}], animalEvents: [{id: 'e', animalId: 'a', kind: 'weighing', weightKg: 300, date: '2026-07-01'}]};
  const out = lotWeighingEvents(s, [{animalId: 'a', weightKg: '319,5'}, {animalId: 'b', weightKg: ' '}], {date: today, today});
  assert.deepEqual(out.map(x => [x.animalId, x.kind, x.weightKg]), [['a', 'weighing', 319.5]]);
  assert.throws(() => lotWeighingEvents(s, [{animalId: 'b', weightKg: '9999'}], {date: today, today}), /Gamin : Poids invalide/);
  assert.throws(() => lotWeighingEvents(s, [{animalId: 'a', weightKg: ''}], {date: today, today}), /au moins un poids/);
  assert.equal(gainSince(lastWeighing(s, 'a', {before: today}), '319', today), 1000);
  assert.equal(gainSince(null, '319', today), null);
});

test('parcelles PAC : rien de loin, une zone chargée n’est pas redemandée, arrêt net', async () => {
  let zoom = 12, box = {w: 1, s: 47, e: 1.02, n: 47.01};
  const asked = [], states = [], handlers = {};
  const map = {rpgVisible: false, cancelRpgLoad() {}, setRpgVisible(v) { this.rpgVisible = v; }, async loadRpgArea({year}) { asked.push(year); return {received: year === 2024 ? 3 : 0, added: 3, reset: false}; },
    map: {getZoom: () => zoom, getBounds: () => ({getWest: () => box.w, getSouth: () => box.s, getEast: () => box.e, getNorth: () => box.n}), on: (t, f) => { handlers[t] = f; }, off: t => { delete handlers[t]; }}};
  const live = createRpgLive({map, years: () => [2025, 2024], onState: s => states.push(s.kind), delay: 0});
  await live.start();
  assert.deepEqual([asked, states], [[], ['zoom']]);
  zoom = 15; await live.start();
  assert.deepEqual(asked, [2025, 2024], 'millésime vide : le précédent est essayé');
  box = {w: 1.001, s: 47.0005, e: 1.021, n: 47.0105}; await live.start();
  assert.equal(asked.length, 2, 'petit déplacement : déjà chargé');
  box = {w: 1.1, s: 47, e: 1.12, n: 47.01}; await live.start();
  assert.deepEqual(asked, [2025, 2024, 2024], 'millésime trouvé gardé');
  live.stop();
  assert.deepEqual([handlers.moveend, map.rpgVisible, live.on], [undefined, false, false]);
  assert.ok(boxContains(padBox({w: 0, s: 0, e: 1, n: 1}), {w: -.1, s: 0, e: 1.1, n: 1}));
});

test('équipe : qui est prévenu, et quand', () => {
  const opts = {uid: 'moi', who: 'Thibault', parcelName: () => 'Pré'};
  const work = assignPatch({id: 'w', type: 'Fauche', parcelId: 'p', status: 'À faire', date: '2026-07-21'}, {name: 'Luc', id: 'luc', by: 'Thibault', byId: 'moi', instructions: 'Bas d’abord'});
  const [event] = teamPushEvents('interventions', work, null, opts);
  assert.deepEqual([event.kind, event.to, event.itemId, event.title, event.body], ['assigned', 'luc', 'interventions:w', 'Thibault vous confie un travail', 'Fauche · Pré · pour le 21/07 · Bas d’abord']);
  const known = {to: 'luc', by: 'moi', closed: false};
  assert.deepEqual(teamPushEvents('interventions', work, known, opts), [], 'simple modification : silence');
  assert.deepEqual(teamPushEvents('interventions', {...work, assigneeId: 'moi'}, null, opts), [], 'confié à soi-même');
  const done = teamPushEvents('interventions', {...work, status: 'Terminé', bales: 12}, known, {...opts, uid: 'luc', who: 'Luc'});
  assert.deepEqual([done[0].kind, done[0].to, done[0].title, done[0].body], ['done', 'moi', 'Travail terminé par Luc', 'Fauche · Pré · 12 bottes']);
  assert.deepEqual(teamPushEvents('interventions', {...work, status: 'Terminé'}, known, opts), [], 'terminé par celui qui l’a confié');
  assert.deepEqual(teamPushEvents('interventions', {...work, assigneeId: ''}, null, opts), [], 'personne sans compte');
});

test('équipe : envoi, attente hors connexion, écritures distantes ignorées', async () => {
  const sent = [], box = new Map(), storage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k)};
  const data = {interventions: [], tasks: [], parcelles: [], preferences: {}};
  let online = false;
  const sync = {user: {uid: 'moi', getIdToken: async () => 'jeton'}, workspaceId: 'ws'};
  const push = createTeamPush({store: {workspaceId: 'ws'}, state: () => data, getSync: () => sync, storage, online: () => online, endpoint: () => 'https://w',
    fetchImpl: async (url, init) => { sent.push([url, JSON.parse(init.body)]); return {ok: true, json: async () => ({ok: true})}; }});
  const task = id => ({id, title: 'Clôture', status: 'À faire', assigneeId: 'luc', assigneeName: 'Luc'});
  data.tasks = [task('distant')]; push.onEvent({entity: 'tasks', entityId: 'distant', action: 'remote'});
  data.tasks.push(task('t1')); push.onEvent({entity: 'tasks', entityId: 't1', action: 'create'});
  assert.equal(sent.length, 0);
  assert.equal(JSON.parse([...box.values()][0]).length, 1, 'gardée pour le retour du réseau');
  online = true; await push.flush();
  assert.deepEqual([sent.length, sent[0][0], sent[0][1].to, sent[0][1].itemId, box.size], [1, 'https://w/push/team', 'luc', 'tasks:t1', 0]);
});

test('Worker : seuls les membres préviennent des membres, une seule fois, et seule la personne visée reçoit', async () => {
  const {teamNotify, teamSubscribe, b64urlEncode} = await import('./tools/worker-passkeys.example.js');
  const algo = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, enc = new TextEncoder();
  const pair = await crypto.subtle.generateKey({...algo, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1])}, true, ['sign', 'verify']);
  const token = async uid => {
    const part = o => b64urlEncode(enc.encode(JSON.stringify(o))), sec = Math.floor(Date.now() / 1000);
    const signed = `${part({alg: 'RS256', kid: 'k'})}.${part({sub: uid, aud: 'demo', iss: 'https://securetoken.google.com/demo', iat: sec, exp: sec + 600})}`;
    return `${signed}.${b64urlEncode(new Uint8Array(await crypto.subtle.sign(algo.name, pair.privateKey, enc.encode(signed))))}`;
  };
  const vapid = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const kv = new Map();
  const env = {__accessToken: 'x', __testKeys: [{...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k'}], FIREBASE_PROJECT_ID: 'demo',
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({project_id: 'demo', client_email: 'a@b', private_key: 'x'}),
    VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', vapid.privateKey)), VAPID_PUBLIC: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', vapid.publicKey))),
    PASSKEYS: {get: async (k, type) => { const v = kv.get(k) ?? null; return v && (type === 'json' || type?.type === 'json') ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); }}};
  const roles = {patron: 'owner', luc: 'operator', lea: 'viewer'}, pushed = [];
  const fetchImpl = async url => {
    if (url.startsWith('https://push.')) { pushed.push(url); return {ok: true, status: 201}; }
    const uid = url.match(/members\/(.+)$/)?.[1], fields = uid ? roles[uid] && {role: {stringValue: roles[uid]}} : /workspaces\/ws$/.test(url) && {ownerUid: {stringValue: 'patron'}};
    return fields ? {ok: true, status: 200, json: async () => ({fields})} : {ok: false, status: 404};
  };
  const opts = {fetchImpl}, device = async name => {
    const keys = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
    return {endpoint: `https://push.exemple/${name}`, keys: {p256dh: b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16)))}};
  };
  for (const uid of ['patron', 'luc']) await teamSubscribe(env, {idToken: await token(uid), workspaceId: 'ws', subscription: await device(uid)}, opts);
  await assert.rejects(teamSubscribe(env, {idToken: await token('inconnu'), workspaceId: 'ws', subscription: await device('x')}, opts), /partie/);
  const assigned = {workspaceId: 'ws', kind: 'assigned', to: 'luc', itemId: 'tasks:t1', title: 'x', body: 'y'};
  assert.deepEqual(await teamNotify(env, {...assigned, idToken: await token('patron')}, opts), {ok: true, sent: 1});
  assert.deepEqual(pushed, ['https://push.exemple/luc'], 'le patron n’est pas notifié de son propre geste');
  assert.equal((await teamNotify(env, {...assigned, idToken: await token('patron')}, opts)).sent, 0, 'une seule annonce');
  assert.equal((await teamNotify(env, {workspaceId: 'ws', kind: 'done', to: '', itemId: 'tasks:t1', title: 'x', idToken: await token('luc')}, opts)).sent, 1, 'sans auteur connu : le propriétaire');
  assert.equal(pushed.at(-1), 'https://push.exemple/patron');
  await assert.rejects(teamNotify(env, {...assigned, idToken: await token('lea')}, opts), /rôle/);
  await assert.rejects(teamNotify(env, {...assigned, to: 'ancien', idToken: await token('patron')}, opts), /ne fait plus partie/);
  await assert.rejects(teamNotify(env, {...assigned, itemId: 'clients:1', idToken: await token('patron')}, opts), /inconnue/);
  await assert.rejects(teamNotify(env, {...assigned, idToken: 'faux'}, opts), /Session/);
});
