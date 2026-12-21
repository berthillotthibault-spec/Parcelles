// Tests de field-access.js (10.62) : accès sans compte, planche, retours, file hors connexion, lecture REST.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  accessEndFor, validateAccess, accessStatus, remainingText, normalizeCode, joinErrorMessage, candidateItems, defaultSelection,
  boardFromSelection, boardErrors, boardSignature, localFieldView, terrainSections, cachedFieldView, legacyBoardToClear, refKind, reportDoc, queueAdd, queueRemove, queuePending, planAccept, shareMessage,
  terrainUrl, decodeRestDoc, decodeRest, endOfDay, ACCESS_ID_RE, MAX_ACCESS_DAYS
} from './field-access.js';

const DAY = 86400000, HOUR = 3600000;
// Mercredi 16 décembre 2026, 10 h 00 heure locale.
const NOW = new Date(2026, 11, 16, 10, 0, 0).getTime();

test('accessEndFor : aujourd’hui va jusqu’à minuit, 8 h ajoute 8 heures, une date va jusqu’à la fin du jour', () => {
  assert.equal(accessEndFor({choice: 'today', now: NOW}).value, new Date(2026, 11, 16, 23, 59, 59, 999).getTime());
  assert.equal(accessEndFor({choice: '8h', now: NOW}).value, NOW + 8 * HOUR);
  assert.equal(accessEndFor({choice: 'date', now: NOW, date: '2026-12-20'}).value, new Date(2026, 11, 20, 23, 59, 59, 999).getTime());
});

test('accessEndFor : refuse une date passée, invalide ou vide, et un choix inconnu', () => {
  assert.ok(accessEndFor({choice: 'date', now: NOW, date: '2026-12-01'}).error);
  assert.ok(accessEndFor({choice: 'date', now: NOW, date: '2026-02-30'}).error);
  assert.ok(accessEndFor({choice: 'date', now: NOW, date: ''}).error);
  assert.ok(accessEndFor({choice: 'semaine', now: NOW}).error);
});

test('accessEndFor : jamais plus de 366 jours, ni après la fin d’accès du responsable', () => {
  const far = accessEndFor({choice: 'date', now: NOW, date: '2028-06-01'});
  assert.match(far.error, /366 jours/);
  assert.ok(MAX_ACCESS_DAYS === 366);
  const own = NOW + 2 * DAY;
  const capped = accessEndFor({choice: 'date', now: NOW, date: '2026-12-30', memberExpiresAt: own});
  assert.match(capped.error, /propre accès/);
  assert.equal(accessEndFor({choice: '8h', now: NOW, memberExpiresAt: own}).value, NOW + 8 * HOUR);
});

test('validateAccess : nom obligatoire, 60 caractères au plus, périmètre selon le chantier', () => {
  assert.match(validateAccess({label: '   ', choice: '8h'}, {now: NOW}).error, /nom/);
  assert.match(validateAccess({label: 'x'.repeat(61), choice: '8h'}, {now: NOW}).error, /60/);
  const plain = validateAccess({label: '  Paul  Martin ', choice: '8h'}, {now: NOW}).value;
  assert.equal(plain.label, 'Paul Martin');
  assert.deepEqual(plain.scopes, ['board']);
  assert.equal(plain.siteId, '');
  const site = validateAccess({label: 'Paul', choice: 'today', siteId: 'ch-12_A'}, {now: NOW}).value;
  assert.deepEqual(site.scopes, ['board', 'site']);
  assert.match(validateAccess({label: 'Paul', choice: 'today', siteId: 'a/b'}, {now: NOW}).error, /Chantier/);
});

test('accessStatus et remainingText : arrêté, expiré, actif, et libellés courts', () => {
  assert.equal(accessStatus({active: false, expiresAt: NOW + DAY}, NOW), 'stopped');
  assert.equal(accessStatus({active: true, expiresAt: NOW - 1}, NOW), 'expired');
  assert.equal(accessStatus({active: true, expiresAt: NOW + 1}, NOW), 'active');
  assert.equal(remainingText(NOW + 30 * 60000, NOW), 'reste 30 min');
  assert.equal(remainingText(NOW + 3 * HOUR + 20 * 60000, NOW), 'reste 3 h 20');
  assert.equal(remainingText(NOW - 5, NOW), 'expiré');
  assert.match(remainingText(NOW + 3 * DAY, NOW), /^jusqu’au /);
});

test('normalizeCode : six chiffres seulement ; messages sans détail technique', () => {
  assert.equal(normalizeCode('12 34-56 78'), '123456');
  assert.equal(normalizeCode('ab'), '');
  assert.equal(joinErrorMessage(403), 'Code ou lien incorrect.');
  assert.match(joinErrorMessage(410), /plus valable/);
  assert.equal(joinErrorMessage(429), 'Trop d’essais : demandez un nouveau code.');
  assert.doesNotMatch(joinErrorMessage(500), /token|API|Firestore|cache/i);
  assert.ok(ACCESS_ID_RE.test('aZ9'.padEnd(24, 'q')));
  assert.ok(!ACCESS_ID_RE.test('short'));
});

const FARM = {
  parcelles: [{id: 'p1', nom: 'Les Grands Champs'}, {id: 'p2', nom: 'Pré du bois'}],
  interventions: [
    {id: 'w1', type: 'Fauche', status: 'À faire', assigneeName: 'Paul Martin', plannedDate: '2026-12-15', parcelId: 'p1', instructions: 'Fauche haute', client: 'SECRET'},
    {id: 'w2', type: 'Semis', status: 'À faire', assigneeName: 'Marie', plannedDate: '2026-12-16', parcelId: 'p2'},
    {id: 'w3', type: 'Fertilisation', status: 'À faire', plannedDate: '2026-12-15', parcelId: 'p2', forAll: true},
    {id: 'w4', type: 'Labour', status: 'Terminé', assigneeName: 'Paul Martin', plannedDate: '2026-12-10', parcelId: 'p1'},
    {id: 'w5', type: 'Traitement', status: 'À faire', assigneeName: 'Paul Martin', plannedDate: '2026-12-14', parcelId: 'p1', deletedAt: 5}
  ],
  tasks: [{id: 't1', title: 'Nettoyer le quai', status: 'À faire', assigneeName: 'paul  martin', dueDate: '2026-12-16', parcelIds: ['p2']}]
};

test('candidateItems : confié par nom (sans accent ni casse), marqué pour tous, en retard ou du jour ; pas les terminés ni supprimés', () => {
  const rows = candidateItems(FARM, {day: '2026-12-16', person: 'PAUL MARTIN'});
  const refs = rows.map(r => r.ref);
  assert.ok(refs.includes('interventions:w1'));
  assert.ok(refs.includes('tasks:t1'));
  assert.ok(refs.includes('interventions:w3'));
  assert.equal(rows.find(r => r.ref === 'interventions:w2')?.auto, false, 'travail d’une autre personne : proposé, pas coché');
  assert.ok(!refs.includes('interventions:w4'), 'terminé exclu');
  assert.ok(!refs.includes('interventions:w5'), 'supprimé exclu');
  assert.deepEqual(defaultSelection(rows).sort(), ['interventions:w1', 'interventions:w3', 'tasks:t1']);
});

test('candidateItems : un travail prévu après le jour n’apparaît pas', () => {
  const refs = candidateItems(FARM, {day: '2026-12-15', person: 'Paul Martin'}).map(r => r.ref);
  assert.ok(!refs.includes('tasks:t1'));
  assert.ok(refs.includes('interventions:w1'));
});

test('boardFromSelection : aucun client, prix ni téléphone ; centre seulement si connu ; sélection respectée', () => {
  const board = boardFromSelection(FARM, {
    farmName: 'EARL du Sougey', day: '2026-12-16', refs: ['interventions:w1', 'tasks:t1'], sheets: [{token: 'a'.repeat(24), title: 'Fauche', id: 'x', body: 'secret'}],
    centres: {p1: {lat: 48.1, lng: 6.2}}, now: NOW
  });
  assert.equal(board.items.length, 2);
  assert.deepEqual(Object.keys(board.items[0]).sort(), ['date', 'lat', 'lng', 'note', 'parcel', 'ref', 'title']);
  assert.equal(board.items[0].lat, 48.1);
  assert.equal(board.items[1].lat, null);
  assert.equal(board.items[0].note, 'Fauche haute');
  assert.deepEqual(board.sheets, [{token: 'a'.repeat(24), title: 'Fauche'}]);
  assert.deepEqual(boardErrors(board), []);
  assert.doesNotMatch(JSON.stringify(board), /SECRET|secret|client/i);
});

test('boardErrors : refuse un champ hors liste blanche, une référence invalide, trop de lignes', () => {
  const good = {farmName:'Ferme', day:'2026-12-16', publishedAt:1, items:[], sheets:[], docs:[]};
  const item = {ref:'tasks:a', title:'Travail', parcel:'Pré', date:good.day, lat:null, lng:null, note:''};
  const line = {t:'p', x:'Note'}, doc = {id:'d', version:1, title:'Document', lines:[line]};
  assert.deepEqual(boardErrors(good), []);
  assert.deepEqual(boardErrors({...good, items:new Array(60).fill(item), docs:[doc]}), []);
  for (const changes of [
    {items:[{...item, price:12}]}, {items:[{...item,ref:'clients:a'}]}, {items:[{...item,lat:91}]},
    {items:[{...item, date:'2026-02-31'}]}, {items:[{...item,note:8}]}, {sheets:[{token:'abc',title:'Fiche'}]},
    {docs:[{...doc,lines:Array(201).fill(line)}]}, {docs:[{...doc,lines:[{...line,t:'autre'}]}]},
    {docs:[{...doc,lines:[{...line,x:'a'.repeat(301)}]}]}, {items:Array(61).fill(item)}, {extra:'Champ'}
  ]) assert.ok(boardErrors({...good,...changes}).length, JSON.stringify(Object.keys(changes)));
});

test('boardSignature : ignore publishedAt pour ne republier que si le contenu change', () => {
  const a = {farmName: 'F', day: '2026-12-16', items: [], sheets: [], docs: [], publishedAt: 1};
  const b = {...a, publishedAt: 999};
  assert.equal(boardSignature(a), boardSignature(b));
  assert.notEqual(boardSignature(a), boardSignature({...a, items: [{ref: 'tasks:x', title: 'y', parcel: '', lat: null, lng: null, date: '', note: ''}]}));
});

test('refKind : seulement interventions:<id> et tasks:<id>', () => {
  assert.deepEqual(refKind('interventions:abc'), {collection: 'interventions', id: 'abc'});
  assert.equal(refKind('clients:abc'), null);
  assert.equal(refKind(''), null);
});

const ACCESS = 'abcdefghijklmnopqrstuvwx';
test('reportDoc : valide chaque type de retour et refuse les entrées incomplètes', () => {
  const base = {accessId: ACCESS, authorUid: 'field_x_y', authorName: 'Paul', now: NOW, random: () => 0.5};
  const done = reportDoc('done', {refId: 'interventions:w1', refVersion: 3}, base);
  assert.equal(done.doc.status, 'new');
  assert.equal(done.doc.v, 1);
  assert.equal(done.doc.refVersion, 3);
  assert.equal(done.id.length, 20);
  assert.match(done.id, /^[A-Za-z0-9]{20}$/);
  assert.equal(reportDoc('hours', {refId: 'interventions:w1', minutes: 0}, base).error !== undefined, true);
  assert.equal(reportDoc('hours', {refId: 'interventions:w1', minutes: 1441}, base).error !== undefined, true);
  assert.equal(reportDoc('hours', {refId: 'interventions:w1', minutes: 90}, base).doc.minutes, 90);
  assert.ok(reportDoc('note', {text: '  '}, base).error);
  assert.ok(reportDoc('note', {text: 'Clôture à réparer'}, base).doc);
  assert.ok(reportDoc('ack', {}, base).error, 'ack sans référence');
  assert.ok(reportDoc('chat', {refId: 'x'}, base).error);
  assert.ok(reportDoc('done', {refId: 'interventions:w1'}, {...base, accessId: 'court'}).error);
  assert.ok(reportDoc('done', {refId: 'interventions:w1'}, {...base, authorName: '   '}).error);
  assert.ok(reportDoc('done', {refId: 'interventions:w1'}, {...base, authorUid: ''}).error);
});

test('file hors connexion : ajout idempotent, pleine à 200, retrait par identifiant', () => {
  let q = [];
  q = queueAdd(q, {id: 'a', doc: {kind: 'done'}}).queue;
  q = queueAdd(q, {id: 'a', doc: {kind: 'done'}}).queue;
  assert.equal(q.length, 1);
  let full = [];
  for (let i = 0; i < 200; i++) full = queueAdd(full, {id: `i${i}`, doc: {}}).queue;
  assert.equal(queueAdd(full, {id: 'z', doc: {}}).full, true);
  assert.equal(queueRemove(q, 'a').length, 0);
  assert.deepEqual(queuePending([{id: 'a', doc: {k: 1}}, {id: 'b'}, null]).map(e => e.id), ['a']);
});

test('planAccept : fait termine l’item avec la règle de pointage ; une fin déjà faite ne change rien', () => {
  const report = {id: 'r1', kind: 'done', refId: 'interventions:w1', authorName: 'Paul Martin', clientAt: NOW};
  const item = FARM.interventions[0];
  const plan = planAccept(report, item, {now: NOW, today: '2026-12-16'});
  assert.equal(plan.kind, 'finish');
  assert.equal(plan.patch.status, 'Terminé');
  assert.equal(plan.patch.date, '2026-12-16');
  assert.equal(plan.patch.plannedDate, '2026-12-15');
  assert.equal(planAccept(report, {...item, status: 'Terminé'}, {now: NOW}).kind, 'noop');
});

test('planAccept : un traitement sans produit, un pressage ou un déplacement de lot passent par le formulaire', () => {
  const report = {id: 'r2', kind: 'done', refId: 'interventions:w1', authorName: 'Paul', clientAt: NOW};
  assert.equal(planAccept(report, FARM.interventions[0], {needsForm: true, now: NOW}).kind, 'form');
});

test('planAccept : heures ajoutées une seule fois (identifiant fr-<id>), retour sans travail trouvé', () => {
  const report = {id: 'r3', kind: 'hours', refId: 'tasks:t1', authorName: 'Paul', minutes: 90, clientAt: NOW};
  const task = FARM.tasks[0];
  const plan = planAccept(report, task, {now: NOW});
  assert.equal(plan.kind, 'hours');
  assert.equal(plan.patch.timeLog.length, 1);
  assert.equal(plan.patch.timeLog[0].id, 'fr-r3');
  assert.equal(plan.patch.timeLog[0].end - plan.patch.timeLog[0].start, 90 * 60000);
  assert.equal(planAccept(report, plan.patch, {now: NOW}).kind, 'noop');
  assert.equal(planAccept(report, null, {now: NOW}).kind, 'missing');
});

test('planAccept : note en observation, accusé de lecture en arguments de saveAck', () => {
  const note = planAccept({id: 'r4', kind: 'note', text: 'Clôture cassée', authorName: 'Paul', clientAt: NOW}, null);
  assert.equal(note.kind, 'observation');
  assert.equal(note.observation.id, 'fr-r4');
  assert.equal(note.observation.source, 'terrain');
  const ack = planAccept({id: 'r5', kind: 'ack', refId: 'doc1', refVersion: 2, authorUid: 'field_a_b', authorName: 'Paul', clientAt: NOW});
  assert.equal(ack.kind, 'ack');
  assert.deepEqual(ack.args, {refId: 'doc1', refVersion: 2, authorUid: 'field_a_b', authorName: 'Paul', source: 'field', at: NOW});
});

test('shareMessage : contient le lien, jamais le code', () => {
  const link = 'https://x.test/Parcelles/terrain.html#acces/' + ACCESS;
  const text = shareMessage({farmName: 'EARL du Sougey', label: 'Paul', link, expiresAt: NOW + 8 * HOUR, now: NOW});
  assert.ok(text.includes(link));
  assert.doesNotMatch(text, /\b\d{6}\b/);
  assert.match(text, /de vive voix/);
});

test('terrainUrl : page terrain.html au même dossier que l’appli', () => {
  assert.equal(terrainUrl('https://x.test/Parcelles/', 'acces/' + ACCESS), 'https://x.test/Parcelles/terrain.html#acces/' + ACCESS);
});

test('decodeRest : valeurs REST imbriquées (tableaux de tables), nulls et dates', () => {
  const doc = {fields: {
    active: {booleanValue: true}, token: {stringValue: 'abc'}, expiresAt: {integerValue: '123'},
    sheets: {arrayValue: {values: [{mapValue: {fields: {id: {stringValue: 's1'}, version: {integerValue: '2'}, body: {stringValue: 'Texte'}}}}]}},
    empty: {nullValue: null}, when: {timestampValue: '2026-12-16T10:00:00Z'}, weight: {doubleValue: 1.5}
  }};
  const out = decodeRestDoc(doc);
  assert.equal(out.active, true);
  assert.equal(out.expiresAt, 123);
  assert.deepEqual(out.sheets, [{id: 's1', version: 2, body: 'Texte'}]);
  assert.equal(out.empty, null);
  assert.equal(out.when, Date.parse('2026-12-16T10:00:00Z'));
  assert.equal(decodeRest(null), null);
  assert.equal(decodeRest({geoPointValue: {}}), null);
});

test('endOfDay : null pour une date invalide', () => {
  assert.equal(endOfDay('nope'), null);
  assert.ok(endOfDay('2026-12-16') > NOW);
});

test('accès chantier seul : périmètre explicite et aucun onglet de planche',()=>{
  const now=Date.now(), choice='8h', label='Camille';
  assert.deepEqual(validateAccess({label,choice,siteId:'site1',showBoard:false},{now}).value.scopes,['site']);
  assert.ok(validateAccess({label,choice,showBoard:false},{now}).error);
  assert.deepEqual(validateAccess({label,choice,siteId:'site1'},{now}).value.scopes,['board','site']);
  const b={scopes:['site'], siteId:'site1', board:boardFromSelection({})};
  assert.equal(legacyBoardToClear(b),true);
  assert.equal(legacyBoardToClear({...b,board:{}}),false);
  assert.equal(legacyBoardToClear({...b,scopes:['site','board']}),false);
  assert.deepEqual(localFieldView(b).board,{});
  assert.deepEqual(terrainSections(b).map(([v])=>v),['chantier']);
  assert.deepEqual(terrainSections({...b,scopes:['board','site']}).map(([v])=>v),['travail','fiches','chantier']);
});
test('cache terrain : même identité, même exploitation, dates valides ; seuls les champs autorisés sont rendus',()=>{
  const now=Date.now(), session={uid:'terrain-a',workspaceId:'test',expiresAt:now+100};
  const doc={active:true,expiresAt:now+100,scopes:['board'],board:boardFromSelection({})};
  const entry={uid:session.uid,workspaceId:session.workspaceId,at:now,doc};
  assert.deepEqual(cachedFieldView(entry,session,{now}),doc);
  assert.equal(cachedFieldView(entry,{...session,uid:'terrain-b'},{now}),null);
  assert.equal(cachedFieldView(entry,{...session,workspaceId:'autre'},{now}),null);
  assert.equal(cachedFieldView(entry,{...session,expiresAt:now},{now}),null);
  assert.equal(cachedFieldView({...entry,at:now+1},session,{now}),null);
  assert.equal(cachedFieldView({...entry,at:now-8*3600000},session,{now}),null);
  assert.equal(cachedFieldView({...entry,doc:{...doc,expiresAt:now}},session,{now}),null);
  assert.equal(cachedFieldView({...entry,doc:{...doc,active:false}},session,{now}),null);
  assert.deepEqual(cachedFieldView({...entry,doc:{...doc,scopes:['site']}},session,{now}).board,{});
});

test('planches : limite en octets, accents, caractères composés et emoji',async()=>{
  const {BOARD_MAX_BYTES}=await import('./terrain-board-schema.js');
  const enc=new TextEncoder(), base=boardFromSelection({}, {day:'2026-12-20'});
  function wide(count) {
    const prefix='漢'.repeat(count)+'é'+'e\u0301'+'🙂';
    const line=prefix+'a'.repeat(300-prefix.length);
    return {...base,docs:Array.from({length:5},(_,i)=>({id:'doc'+i,version:1,title:'Fiche',lines:Array(200).fill({t:'p',x:line})}))};
  }
  const legit=wide(192), dense=wide(215), bytes=v=>enc.encode(JSON.stringify(v)).byteLength;
  assert.ok(bytes(legit)>BOARD_MAX_BYTES*0.95 && bytes(legit)<BOARD_MAX_BYTES);
  assert.ok(bytes(dense)>BOARD_MAX_BYTES);
  assert.deepEqual(boardErrors(legit),[]);
  assert.deepEqual(boardErrors(dense),['Planche trop volumineuse.']);
});
