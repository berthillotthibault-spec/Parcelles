// 10.62 — Fiches et consignes par engin, « J’ai lu » et page sans compte : règles pures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SHEET_KIND, SHEET_TEMPLATES, activePageToken, boardSheets, bodyBlocks, cleanText, isTemplateBody, newPageToken, nextSheetVersion,
  publicSheetDoc, sensitiveHits, sheetsFor, templateById, validPageToken, validateSheet} from './machine-sheets.js';
import {ackId, ackStatus, acksFor, hasRead, saveAck} from './read-acks.js';

const TOKEN = 'abcdefghijklmnopqrstuvwx';

test('validation d’une fiche : titre, sujet, texte obligatoires et bornés', () => {
  assert.match(validateSheet({topic: 'securite', title: '  ', body: 'x'}).error, /titre/);
  assert.match(validateSheet({topic: 'inconnu', title: 'T', body: 'x'}).error, /sujet/);
  assert.match(validateSheet({topic: 'entretien', title: 'T', body: '   '}).error, /consigne/);
  assert.match(validateSheet({topic: 'entretien', title: 'x'.repeat(121), body: 'a'}).error, /Titre trop long/);
  assert.match(validateSheet({topic: 'entretien', title: 'T', body: 'x'.repeat(5001)}).error, /Texte trop long/);
  const ok = validateSheet({equipmentId: 'm1', topic: 'entretien', title: '  Vidange\u0007  ', body: 'Ligne 1\r\n\r\n\r\n\r\n- Huile'});
  assert.equal(ok.value.title, 'Vidange');
  assert.equal(ok.value.body, 'Ligne 1\n\n- Huile');
  assert.equal(ok.value.equipmentId, 'm1');
  assert.equal(ok.value.name, 'Vidange');
});

test('version : 1 à la création, +1 seulement si le contenu change', () => {
  const value = {topic: 'securite', title: 'Freins', body: 'Vérifier.'};
  assert.equal(nextSheetVersion(null, value), 1);
  assert.equal(nextSheetVersion({version: 3, ...value}, value), 3);
  assert.equal(nextSheetVersion({version: 3, ...value}, {...value, body: 'Vérifier deux fois.'}), 4);
  assert.equal(nextSheetVersion({version: 3, ...value}, {...value, topic: 'entretien'}), 4);
});

test('texte en blocs : paragraphes et listes, sans HTML', () => {
  assert.deepEqual(bodyBlocks('Intro\n- a\n2) b\n\n  • c\n<img src=x onerror=1>'), [
    {type: 'p', text: 'Intro'}, {type: 'li', text: 'a'}, {type: 'li', text: 'b'}, {type: 'li', text: 'c'}, {type: 'p', text: '<img src=x onerror=1>'}]);
  assert.equal(cleanText('a\u0000b  c'), 'ab c');
});

test('détection des téléphones, e-mails et codes d’accès', () => {
  assert.deepEqual(sensitiveHits('Appeler le 06 12 34 56 78'), ['un numéro de téléphone']);
  assert.deepEqual(sensitiveHits('+33 6 12 34 56 78'), ['un numéro de téléphone']);
  assert.deepEqual(sensitiveHits('Code porte 4589'), ['un code d’accès ou un mot de passe']);
  assert.deepEqual(sensitiveHits('Digicode du hangar'), ['un code d’accès ou un mot de passe']);
  assert.deepEqual(sensitiveHits('code : 4589'), ['un code d’accès ou un mot de passe']);
  assert.deepEqual(sensitiveHits('contact jean@exemple.fr'), ['une adresse e-mail']);
  assert.deepEqual(sensitiveHits('Huile 15W40, 3 fois par an, code 2 pneus'), []);
});

test('fiches d’un engin : seulement les siennes, sans supprimées, par sujet', () => {
  const state = {integrationImports: [
    {id: 'a', farmKind: SHEET_KIND, equipmentId: 'm1', topic: 'entretien', title: 'Vidange'},
    {id: 'b', farmKind: SHEET_KIND, equipmentId: 'm1', topic: 'securite', title: 'Freins'},
    {id: 'c', farmKind: SHEET_KIND, equipmentId: 'm1', topic: 'securite', title: 'Coupure', deletedAt: 5},
    {id: 'd', farmKind: SHEET_KIND, equipmentId: '', topic: 'protocole', title: 'Générale'},
    {id: 'e', farmKind: 'duer', equipmentId: 'm1', topic: 'securite', title: 'Autre'}]};
  assert.deepEqual(sheetsFor(state, 'm1').map(s => s.id), ['b', 'a']);
  assert.deepEqual(sheetsFor(state, '').map(s => s.id), ['d']);
});

test('document public : seulement les fiches publiées, texte borné, champs fixes', () => {
  const sheets = [
    {id: 's1', topic: 'securite', title: 'Freins', body: 'Vérifier.', version: 2, updatedAt: 1700, published: true, readers: [{name: 'Léa'}]},
    {id: 's2', topic: 'entretien', title: 'Interne', body: 'Non.', version: 1, updatedAt: 1, published: false},
    {id: 's3', topic: 'nope', title: 'Mauvais sujet', body: 'x', version: 1, published: true},
    {id: 's4', topic: 'entretien', title: 'Supprimée', body: 'x', published: true, deletedAt: 3}];
  const doc = publicSheetDoc({workspaceId: 'w1', equipmentId: 'm1', machineName: 'Tracteur', farmName: 'EARL', sheets});
  assert.deepEqual(Object.keys(doc).sort(), ['equipmentId', 'farmName', 'machineName', 'sheets', 'v', 'workspaceId']);
  assert.equal(doc.v, 1);
  assert.deepEqual(doc.sheets, [{id: 's1', topic: 'securite', title: 'Freins', body: 'Vérifier.', version: 2, updatedAt: 1700}]);
  const many = Array.from({length: 40}, (_, i) => ({id: 'x' + i, topic: 'protocole', title: 'T' + i, body: 'b', published: true}));
  assert.equal(publicSheetDoc({sheets: many}).sheets.length, 30);
  assert.equal(publicSheetDoc({machineName: 'n'.repeat(300)}).machineName.length, 120);
});

test('pages actives : jeton valide et actif seulement, fiche générale en premier', () => {
  assert.equal(validPageToken(TOKEN), true);
  assert.equal(validPageToken('court'), false);
  assert.equal(activePageToken({pageLink: {token: TOKEN, active: true}}), TOKEN);
  assert.equal(activePageToken({pageLink: {token: TOKEN, active: false}}), '');
  assert.equal(activePageToken({token: TOKEN, active: true}), TOKEN);
  const state = {
    integrationImports: [{id: 'sheetPage_general', farmKind: 'sheetPage', token: TOKEN, active: true}],
    materiels: [
      {id: 'm1', nom: 'Tracteur', pageLink: {token: 'ABCDEFGHIJKLMNOPQRSTUVWX', active: true}},
      {id: 'm2', nom: 'Presse', pageLink: {token: 'ABCDEFGHIJKLMNOPQRSTUVWY', active: false}},
      {id: 'm3', nom: 'Ancien', deletedAt: 2, pageLink: {token: 'ABCDEFGHIJKLMNOPQRSTUVWZ', active: true}}]};
  assert.deepEqual(boardSheets(state), [
    {token: TOKEN, title: 'Consignes générales'}, {token: 'ABCDEFGHIJKLMNOPQRSTUVWX', title: 'Fiche Tracteur'}]);
  assert.deepEqual(boardSheets({}), []);
});

test('jetons de page : 24 caractères alphanumériques, uniques', () => {
  const a = newPageToken(), b = newPageToken();
  assert.match(a, /^[A-Za-z0-9]{24}$/);
  assert.notEqual(a, b);
});

test('modèles « à adapter » : marqués, sans valeur technique inventée', () => {
  assert.ok(SHEET_TEMPLATES.length >= 7);
  for (const t of SHEET_TEMPLATES) {
    assert.ok(isTemplateBody(t.body), t.id);
    assert.ok(t.body.includes('À adapter'), t.id);
    const numbers = t.body.match(/\d+/g) || [];
    assert.deepEqual(t.id === 'depart-feu' ? numbers.sort() : numbers, t.id === 'depart-feu' ? ['112', '18'] : [], t.id);
  }
  assert.equal(templateById('presse').topic, 'securite');
  assert.equal(templateById('inconnu'), null);
});

test('lectures : identifiant déterministe, statut par personne et par version', () => {
  assert.equal(ackId('machineSheet_1', 2, 'u1'), 'ack-machineSheet_1-v2-u1');
  assert.equal(ackId('a/b', 1, ''), 'ack-a_b-v1-local');
  const state = {integrationImports: [
    {id: 'x1', farmKind: 'readAck', refId: 'f1', refVersion: 1, authorUid: 'u1', authorName: 'Léa', at: 100},
    {id: 'x2', farmKind: 'readAck', refId: 'f1', refVersion: 2, authorUid: 'u2', authorName: 'Marc', at: 200},
    {id: 'x3', farmKind: 'readAck', refId: 'f2', refVersion: 2, authorUid: 'u3', authorName: 'Zoé', at: 300}]};
  assert.deepEqual(acksFor(state, 'f1').map(a => a.id), ['x2', 'x1']);
  const status = ackStatus(state, {refId: 'f1', version: 2, people: [
    {name: 'Léa', uid: 'u1'}, {name: 'Marc', uid: 'u2'}, {name: 'Paul', uid: ''}, {name: 'marc', uid: ''}]});
  assert.deepEqual(status.rows.map(r => r.status), ['ancienne', 'lu', 'attente', 'lu']);
  assert.equal(status.read, 2);
  assert.equal(status.outdated, 1);
  assert.equal(hasRead(state, 'f1', 2, {uid: 'u2', name: 'Marc'}), true);
  assert.equal(hasRead(state, 'f1', 2, {uid: 'u1', name: 'Léa'}), false);
});

test('« J’ai lu » : enregistrement dans le Store, identifiant stable, refus sans nom', async () => {
  const writes = [];
  const store = {upsert: async (type, entity, options) => { writes.push({type, entity, options}); return entity; }};
  await saveAck(store, {refId: 'machineSheet_1', refVersion: 3, authorUid: 'u1', authorName: 'Léa', source: 'app', at: 42});
  await saveAck(store, {refId: 'machineSheet_1', refVersion: 3, authorUid: 'u1', authorName: 'Léa', source: 'app', at: 43});
  assert.equal(writes.length, 2);
  assert.equal(writes[0].type, 'integrationImports');
  assert.equal(writes[0].entity.farmKind, 'readAck');
  assert.equal(writes[0].entity.id, 'ack-machineSheet_1-v3-u1');
  assert.equal(writes[1].entity.id, writes[0].entity.id);
  assert.equal(writes[0].entity.at, 42);
  await saveAck(store, {refId: 'duer_1', refVersion: 1, authorUid: 'local', authorName: 'Alice', source: 'app', at: 50});
  await saveAck(store, {refId: 'duer_1', refVersion: 1, authorUid: 'local', authorName: 'Bruno', source: 'app', at: 51});
  assert.notEqual(writes[2].entity.id, writes[3].entity.id, 'deux lecteurs du même appareil sans compte');
  assert.equal(writes[2].entity.id, 'ack-duer_1-v1-local-alice');
  await assert.rejects(saveAck(store, {refId: 'x', refVersion: 1, authorName: '  '}), /nom manquant/);
  await assert.rejects(saveAck(store, {refId: 'x', refVersion: 1, authorName: 'Léa', source: 'web'}), /Source/);
});

test('contrat QR : trente fiches, chaînes bornées, pas de champs inattendus ni de doublons', async () => {
  const {validSheetPage} = await import('./machine-sheet-page.js');
  const row = {id:'f',topic:'reglages',title:'Réglage',body:'Texte de contrôle\nÉtape 2',version:1,updatedAt:0};
  const page = {v:1,workspaceId:'ws',equipmentId:'',machineName:'Fiche générale',farmName:'',sheets:
    Array.from({length:30},(_,i)=>({...row,id:'f'+i,title:'é'.repeat(120),body:'界'.repeat(5000)}))};
  assert.equal(validSheetPage(page),true);
  assert.equal(validSheetPage({...page,sheets:[...page.sheets,row]}),false);
  assert.equal(validSheetPage({...page,active:true}),false);
  for (const wrong of [
    {...row,body:'界'.repeat(5001)}, {...row,title:' '}, {...row,topic:'autre'}, {...row,body:'\uD800'},
    {...row,version:0.5}, {...row,version:'1'}, {...row,updatedAt:-1}, {...row,extra:true}
  ]) {
    for (const idx of [0,14,29]) assert.equal(validSheetPage({...page,sheets:page.sheets.map((r,i)=>i===idx?wrong:r)}),false);
  }
  assert.equal(validSheetPage({...page,sheets:[row,row]}),false);
});

test('publication QR : une seule requête au serveur et preuve de publication attendue', async () => {
  const {publishQrPage} = await import('./machine-sheet-publisher.js');
  const user = {getIdToken:async()=> 'session-fictive'}, token = 'A'.repeat(24);
  const request = {action:'create',token,page:{v:1,workspaceId:'ws',equipmentId:'',machineName:'Test',farmName:'',sheets:[]}};
  const calls = [];
  const opts = {endpoint:'https://staging.invalid/',fetchImpl:async(url, init)=>{
    calls.push({url,init});
    return Response.json({ok:true,token});
  }};
  assert.deepEqual(await publishQrPage(user, request, opts),{ok:true,token});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://staging.invalid/sheets/publish');
  assert.equal(calls[0].init.credentials,'omit');
  assert.equal(JSON.parse(calls[0].init.body).idToken,'session-fictive');
  await assert.rejects(publishQrPage(user, request, {...opts, fetchImpl:async()=>Response.json({ok:true})}),/non confirmée/);
  let count=0;
  await assert.rejects(publishQrPage(user, request, {...opts, fetchImpl:async()=>{ count++; throw new TypeError('Hors réseau'); }}));
  assert.equal(count,1);
});
