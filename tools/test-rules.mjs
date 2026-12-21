// Tests des règles Firestore (firestore.rules) contre l'émulateur Firebase.
// Outil de développement : il n'est PAS lancé par `npm test`, mais par le job « regles » de la CI (.github/workflows/tests.yml).
//
// Prérequis (hors projet, rien n'est ajouté à package.json) :
//   - Java 11+ (par exemple un JDK Temurin portable) ;
//   - firebase-tools, @firebase/rules-unit-testing et firebase installés dans un dossier d'outils,
//     désigné par la variable RULES_TOOLS_DIR (sinon résolution normale depuis le projet).
//
// Lancement :
//   RULES_TOOLS_DIR=/chemin/outils JAVA_HOME=/chemin/jdk \
//     /chemin/outils/node_modules/.bin/firebase emulators:exec --only firestore,storage --project demo-parcelles \
//     "node --test tools/test-rules.mjs"
//
// Si le port 8080 est pris, passer un firebase.json temporaire via --config avec
// "emulators": {"firestore": {"port": 8095}, "storage": {"port": 9195}}. RULES_FILE / STORAGE_RULES_FILE
// permettent de tester une autre version des règles. Sans émulateur Storage (--only firestore),
// les tests storage.rules sont ignorés.
//
// Chaque écriture légitime de sync.js (createWorkspace, acceptInvite, createInvite, updateMemberRole,
// removeMember, leaveWorkspace, transferOwnership, listInvites, revokeInvite, writeRemoteEntity/bootstrap/auto-merge/restauration/pièce jointe, heartbeat, audit)
// est rejouée ici avec la même forme de données, ainsi que le dépôt des pièces jointes (syncAttachments) et des
// instantanés cloud du propriétaire (backup-vault-ui.js, n° 4).
import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function load(name) {
  if (!process.env.RULES_TOOLS_DIR) return import(name);
  const req = createRequire(path.join(process.env.RULES_TOOLS_DIR, 'package.json'));
  return import(pathToFileURL(req.resolve(name)).href);
}
const {initializeTestEnvironment, assertSucceeds, assertFails} = await load('@firebase/rules-unit-testing');
const fs = await load('firebase/firestore');
const {doc, setDoc, getDoc, deleteDoc, updateDoc, writeBatch, collection, addDoc, serverTimestamp, Timestamp, query, where, getDocs} = fs;
const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const st = storageHost ? await load('firebase/storage') : null;

const DAY = 86400000;
const WS = 'ws1';
let env;

before(async () => {
  const [host, port] = String(process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-parcelles',
    firestore: {rules: readFileSync(process.env.RULES_FILE || path.join(root, 'firestore.rules'), 'utf8'), host, port: Number(port)},
    ...(storageHost ? {storage: {
      rules: readFileSync(process.env.STORAGE_RULES_FILE || path.join(root, 'storage.rules'), 'utf8'),
      host: storageHost.split(':')[0], port: Number(storageHost.split(':')[1])
    }} : {})
  });
});
after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'workspaces', WS), {name: 'Ferme', ownerUid: 'owner', createdAt: 1, updatedAt: 1});
    await setDoc(doc(db, 'workspaces', WS, 'members', 'owner'), {uid: 'owner', email: 'owner@ex.fr', role: 'owner', joinedAt: 1, displayName: ''});
    await setDoc(doc(db, 'workspaces', WS, 'members', 'ed'), {uid: 'ed', email: 'ed@ex.fr', role: 'editor', joinedAt: 1, inviteToken: 'old'});
    await setDoc(doc(db, 'workspaces', WS, 'members', 'vw'), {uid: 'vw', email: 'vw@ex.fr', role: 'viewer', joinedAt: 1, inviteToken: 'old2'});
    for (const [uid, role] of [['mg', 'manager'], ['op', 'operator'], ['ac', 'accountant'], ['adv', 'advisor']])
      await setDoc(doc(db, 'workspaces', WS, 'members', uid), {uid, email: uid + '@ex.fr', role, joinedAt: 1, inviteToken: 'old-' + uid});
    const invite = role => ({workspaceId: WS, workspaceName: 'Ferme', email: 'guest@ex.fr', role, createdBy: 'owner', createdAt: Date.now(), expiresAt: Date.now() + 7 * DAY});
    await setDoc(doc(db, 'invites', 'tokViewer'), invite('viewer'));
    await setDoc(doc(db, 'invites', 'tokManager'), invite('manager'));
    await setDoc(doc(db, 'invites', 'tokExpired'), {...invite('editor'), expiresAt: Date.now() - DAY});
  });
});

const as = (uid, email) => env.authenticatedContext(uid, email ? {email} : {}).firestore();
const guest = () => as('guest', 'guest@ex.fr');

// Rejoue acceptInvite (sync.js) avec des variantes malveillantes possibles.
function acceptBatch(db, token, {role, extra = {}, uid = 'guest', deleteInvite = true, invitedRole} = {}) {
  const b = writeBatch(db);
  b.set(doc(db, 'workspaces', WS, 'members', 'guest'), {uid, email: 'guest@ex.fr', role, joinedAt: Date.now(), inviteToken: token, ...extra});
  b.set(doc(db, 'users', 'guest', 'workspaces', WS), {workspaceId: WS, name: 'Ferme', role: invitedRole || role, updatedAt: Date.now()});
  if (deleteInvite) b.delete(doc(db, 'invites', token));
  return b.commit();
}

// --- acceptInvite ---
test('invitation : acceptInvite légitime (viewer) passe et consomme l’invitation', async () => {
  const db = guest();
  await assertSucceeds(getDoc(doc(db, 'invites', 'tokViewer')));
  await assertSucceeds(acceptBatch(db, 'tokViewer', {role: 'viewer'}));
  await assertSucceeds(getDoc(doc(db, 'workspaces', WS, 'members', 'guest')));
});
test('invitation : acceptInvite légitime (manager) passe', async () => {
  await assertSucceeds(acceptBatch(guest(), 'tokManager', {role: 'manager'}));
});
test('FAILLE : un invité viewer ne peut pas se donner le rôle owner', async () => {
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'owner'}));
});
test('FAILLE : un invité viewer ne peut pas se donner un autre rôle (editor, manager)', async () => {
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'editor'}));
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'manager'}));
});
test('invitation : clés supplémentaires refusées', async () => {
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'viewer', extra: {displayName: 'x', admin: true}}));
});
test('invitation : champ uid différent de l’identifiant authentifié refusé', async () => {
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'viewer', uid: 'owner'}));
});
test('invitation : usage unique, le document membre exige la suppression de l’invitation dans le même lot', async () => {
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'viewer', deleteInvite: false}));
});
test('invitation : impossible de réutiliser une invitation déjà consommée', async () => {
  await assertSucceeds(acceptBatch(guest(), 'tokViewer', {role: 'viewer'}));
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'workspaces', WS, 'members', 'guest')));
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'viewer'}));
});
test('invitation : autre adresse email refusée', async () => {
  const db = as('intrus', 'intrus@ex.fr');
  const b = writeBatch(db);
  b.set(doc(db, 'workspaces', WS, 'members', 'intrus'), {uid: 'intrus', email: 'intrus@ex.fr', role: 'viewer', joinedAt: 1, inviteToken: 'tokViewer'});
  await assertFails(b.commit());
});
test('invitation : invitation expirée refusée', async () => {
  await assertFails(acceptBatch(guest(), 'tokExpired', {role: 'editor'}));
});
test('invitation : un invité ne peut pas créer le document membre d’un autre', async () => {
  const db = guest();
  const b = writeBatch(db);
  b.set(doc(db, 'workspaces', WS, 'members', 'autre'), {uid: 'autre', email: 'guest@ex.fr', role: 'viewer', joinedAt: 1, inviteToken: 'tokViewer'});
  b.delete(doc(db, 'invites', 'tokViewer'));
  await assertFails(b.commit());
});

// --- createWorkspace (branche créateur) ---
function createWorkspaceBatch(db, uid, id, memberData) {
  const b = writeBatch(db);
  b.set(doc(db, 'workspaces', id), {name: 'Neuve', ownerUid: uid, createdAt: 1, updatedAt: 1});
  b.set(doc(db, 'workspaces', id, 'members', uid), memberData);
  b.set(doc(db, 'users', uid, 'workspaces', id), {workspaceId: id, name: 'Neuve', role: 'owner', updatedAt: 1});
  return b.commit();
}
test('createWorkspace légitime passe', async () => {
  await assertSucceeds(createWorkspaceBatch(as('alice', 'alice@ex.fr'), 'alice', 'wsA', {uid: 'alice', email: 'alice@ex.fr', role: 'owner', joinedAt: 1, displayName: 'Alice'}));
});
test('createWorkspace : rôle autre que owner ou clés en trop refusés', async () => {
  await assertFails(createWorkspaceBatch(as('alice', 'alice@ex.fr'), 'alice', 'wsB', {uid: 'alice', email: 'alice@ex.fr', role: 'superadmin', joinedAt: 1, displayName: ''}));
  await assertFails(createWorkspaceBatch(as('alice', 'alice@ex.fr'), 'alice', 'wsC', {uid: 'alice', email: 'alice@ex.fr', role: 'owner', joinedAt: 1, displayName: '', admin: true}));
});
test('branche créateur : un non-propriétaire ne peut pas s’ajouter owner à une exploitation existante', async () => {
  const db = as('mallory', 'm@ex.fr');
  await assertFails(setDoc(doc(db, 'workspaces', WS, 'members', 'mallory'), {uid: 'mallory', email: 'm@ex.fr', role: 'owner', joinedAt: 1, displayName: ''}));
});

// --- gestion par le propriétaire ---
test('propriétaire : ajout direct d’un membre avec un rôle connu, rôle inconnu refusé', async () => {
  const db = as('owner', 'owner@ex.fr');
  await assertSucceeds(setDoc(doc(db, 'workspaces', WS, 'members', 'bob'), {uid: 'bob', role: 'operator', joinedAt: 1}));
  await assertFails(setDoc(doc(db, 'workspaces', WS, 'members', 'carl'), {uid: 'carl', role: 'superadmin', joinedAt: 1}));
});
test('propriétaire : updateMemberRole (set merge) passe, rôle inconnu refusé', async () => {
  const db = as('owner', 'owner@ex.fr');
  await assertSucceeds(setDoc(doc(db, 'workspaces', WS, 'members', 'ed'), {role: 'accountant', updatedAt: 1}, {merge: true}));
  await assertFails(setDoc(doc(db, 'workspaces', WS, 'members', 'ed'), {role: 'dieu', updatedAt: 1}, {merge: true}));
});
test('propriétaire : removeMember passe ; un éditeur ne peut ni modifier ni retirer un membre', async () => {
  await assertFails(setDoc(doc(as('ed', 'ed@ex.fr'), 'workspaces', WS, 'members', 'ed'), {role: 'owner'}, {merge: true}));
  await assertFails(deleteDoc(doc(as('ed', 'ed@ex.fr'), 'workspaces', WS, 'members', 'vw')));
  await assertSucceeds(deleteDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS, 'members', 'vw')));
});

// --- createInvite ---
const inviteData = (over = {}) => ({workspaceId: WS, workspaceName: 'Ferme', email: 'new@ex.fr', role: 'editor', createdBy: 'owner', createdAt: Date.now(), expiresAt: Date.now() + 7 * DAY, ...over});
test('createInvite légitime passe (tous les rôles attribuables)', async () => {
  const db = as('owner', 'owner@ex.fr');
  for (const role of ['manager', 'editor', 'operator', 'accountant', 'advisor', 'viewer']) {
    await assertSucceeds(setDoc(doc(db, 'invites', 'n' + role), inviteData({role})));
  }
});
test('createInvite : rôle owner, durée excessive, auteur usurpé ou non-propriétaire refusés', async () => {
  const db = as('owner', 'owner@ex.fr');
  await assertFails(setDoc(doc(db, 'invites', 'x1'), inviteData({role: 'owner'})));
  await assertFails(setDoc(doc(db, 'invites', 'x2'), inviteData({expiresAt: Date.now() + 365 * DAY})));
  await assertFails(setDoc(doc(db, 'invites', 'x3'), inviteData({createdBy: 'ed'})));
  await assertFails(setDoc(doc(as('ed', 'ed@ex.fr'), 'invites', 'x4'), inviteData({createdBy: 'ed'})));
});
test('invitation : le propriétaire peut révoquer, l’invité peut lire la sienne, un tiers non', async () => {
  await assertFails(getDoc(doc(as('intrus', 'intrus@ex.fr'), 'invites', 'tokViewer')));
  await assertSucceeds(deleteDoc(doc(as('owner', 'owner@ex.fr'), 'invites', 'tokViewer')));
});

// --- Équipe et autorisations : gestion par grade (team-roles.js / sync.js) ---
// Les tests marqués « NOUVEAU » décrivent une capacité ajoutée (refusée par les anciennes règles) ;
// les autres vérifient qu'aucune escalade n'est possible.
const mgDb = () => as('mg', 'mg@ex.fr');
const ownerDb = () => as('owner', 'owner@ex.fr');
const memberRef = (db, uid) => doc(db, 'workspaces', WS, 'members', uid);
// Rejoue updateMemberRole (sync.js).
const setRole = (db, uid, role, by = 'x') => setDoc(memberRef(db, uid), {role, updatedAt: Date.now(), updatedBy: by}, {merge: true});
// Rejoue transferOwnership (sync.js) avec des variantes malveillantes possibles.
function transferBatch(db, from, to, {ws = true, promote = true, demote = true, demoteTo = 'manager'} = {}) {
  const b = writeBatch(db);
  if (ws) b.update(doc(db, 'workspaces', WS), {ownerUid: to, updatedAt: Date.now()});
  if (promote) b.set(memberRef(db, to), {role: 'owner', updatedAt: Date.now(), updatedBy: from}, {merge: true});
  if (demote) b.set(memberRef(db, from), {role: demoteTo, updatedAt: Date.now(), updatedBy: from}, {merge: true});
  return b.commit();
}
async function seedMember(uid, role) {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'workspaces', WS, 'members', uid), {uid, email: uid + '@ex.fr', role, joinedAt: 1, inviteToken: 'old-' + uid}));
}

test('NOUVEAU responsable : invite à un grade inférieur (collaborateur, opérateur, comptabilité, lecteur)', async () => {
  for (const role of ['editor', 'operator', 'accountant', 'advisor', 'viewer'])
    await assertSucceeds(setDoc(doc(mgDb(), 'invites', 'm' + role), inviteData({role, createdBy: 'mg'})));
});
test('ESCALADE responsable : invitation responsable ou propriétaire refusée, auteur usurpé refusé', async () => {
  await assertFails(setDoc(doc(mgDb(), 'invites', 'm1'), inviteData({role: 'manager', createdBy: 'mg'})));
  await assertFails(setDoc(doc(mgDb(), 'invites', 'm2'), inviteData({role: 'owner', createdBy: 'mg'})));
  await assertFails(setDoc(doc(mgDb(), 'invites', 'm3'), inviteData({role: 'viewer', createdBy: 'owner'})));
});
test('ESCALADE : collaborateur, opérateur, comptabilité et lecteur ne peuvent pas inviter', async () => {
  for (const uid of ['ed', 'op', 'ac', 'vw'])
    await assertFails(setDoc(doc(as(uid, uid + '@ex.fr'), 'invites', 'i' + uid), inviteData({role: 'viewer', createdBy: uid})));
});
test('NOUVEAU responsable : change le grade d’un rang inférieur vers un rang inférieur', async () => {
  await assertSucceeds(setRole(mgDb(), 'ed', 'operator', 'mg'));
  await assertSucceeds(setRole(mgDb(), 'vw', 'editor', 'mg'));
  await assertSucceeds(setRole(mgDb(), 'ac', 'viewer', 'mg'));
});
test('ESCALADE responsable : ne peut promouvoir personne responsable ou propriétaire', async () => {
  await assertFails(setRole(mgDb(), 'ed', 'manager', 'mg'));
  await assertFails(setRole(mgDb(), 'vw', 'owner', 'mg'));
  await assertFails(setRole(mgDb(), 'op', 'superadmin', 'mg'));
});
test('ESCALADE responsable : ne peut ni modifier ni retirer le propriétaire ou un autre responsable', async () => {
  await seedMember('mg2', 'manager');
  await assertFails(setRole(mgDb(), 'owner', 'viewer', 'mg'));
  await assertFails(setRole(mgDb(), 'mg2', 'viewer', 'mg'));
  await assertFails(deleteDoc(memberRef(mgDb(), 'owner')));
  await assertFails(deleteDoc(memberRef(mgDb(), 'mg2')));
});
test('NOUVEAU responsable : retire un membre de rang inférieur', async () => {
  for (const uid of ['ed', 'op', 'ac', 'vw']) await assertSucceeds(deleteDoc(memberRef(mgDb(), uid)));
});
test('ESCALADE : un membre ne peut pas modifier son propre grade', async () => {
  await assertFails(setRole(as('ed', 'ed@ex.fr'), 'ed', 'manager', 'ed'));
  await assertFails(setRole(as('vw', 'vw@ex.fr'), 'vw', 'editor', 'vw'));
  await assertFails(setRole(mgDb(), 'mg', 'owner', 'mg'));
  await assertFails(setRole(mgDb(), 'mg', 'viewer', 'mg'));
  await assertFails(setRole(ownerDb(), 'owner', 'manager', 'owner'));
});
test('ESCALADE : collaborateur et opérateur ne gèrent personne', async () => {
  await assertFails(setRole(as('ed', 'ed@ex.fr'), 'vw', 'viewer', 'ed'));
  await assertFails(deleteDoc(memberRef(as('op', 'op@ex.fr'), 'vw')));
  await assertFails(setDoc(memberRef(as('ed', 'ed@ex.fr'), 'bob'), {uid: 'bob', role: 'viewer', joinedAt: 1}));
});
test('ESCALADE : changement de grade limité au rôle (adresse, uid, jeton intouchables)', async () => {
  await assertFails(setDoc(memberRef(mgDb(), 'ed'), {role: 'viewer', email: 'pirate@ex.fr'}, {merge: true}));
  await assertFails(setDoc(memberRef(ownerDb(), 'ed'), {role: 'viewer', uid: 'owner'}, {merge: true}));
});
test('NOUVEAU : chacun peut quitter l’exploitation, sauf le propriétaire', async () => {
  for (const uid of ['mg', 'ed', 'op', 'ac', 'vw']) await assertSucceeds(deleteDoc(memberRef(as(uid, uid + '@ex.fr'), uid)));
  await assertFails(deleteDoc(memberRef(ownerDb(), 'owner')));
});
test('ESCALADE propriétaire : pas de second propriétaire hors transfert', async () => {
  await assertFails(setRole(ownerDb(), 'ed', 'owner', 'owner'));
  await assertFails(setDoc(memberRef(ownerDb(), 'bob'), {uid: 'bob', role: 'owner', joinedAt: 1}));
  await assertSucceeds(setRole(ownerDb(), 'mg', 'editor', 'owner'));
});
test('NOUVEAU : transfert de propriété atomique vers un membre existant', async () => {
  await assertSucceeds(transferBatch(ownerDb(), 'owner', 'ed'));
  let resultat;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    resultat = {
      ws: (await getDoc(doc(db, 'workspaces', WS))).data().ownerUid,
      ed: (await getDoc(memberRef(db, 'ed'))).data().role,
      old: (await getDoc(memberRef(db, 'owner'))).data().role
    };
  });
  if (resultat.ws !== 'ed' || resultat.ed !== 'owner' || resultat.old !== 'manager') throw new Error('Transfert incomplet : ' + JSON.stringify(resultat));
  // Le nouveau propriétaire gère désormais l'ancien.
  await assertSucceeds(setRole(as('ed', 'ed@ex.fr'), 'owner', 'editor', 'ed'));
});
test('ESCALADE transfert : non-propriétaire, lot partiel ou cible non membre refusés', async () => {
  await assertFails(transferBatch(mgDb(), 'mg', 'mg', {demote: false}));
  await assertFails(transferBatch(mgDb(), 'owner', 'ed'));
  await assertFails(transferBatch(ownerDb(), 'owner', 'ed', {demote: false}));
  await assertFails(transferBatch(ownerDb(), 'owner', 'ed', {promote: false}));
  await assertFails(transferBatch(ownerDb(), 'owner', 'ed', {ws: false}));
  await assertFails(transferBatch(ownerDb(), 'owner', 'ed', {demoteTo: 'viewer'}));
  await assertFails(transferBatch(ownerDb(), 'owner', 'inconnu'));
  // Le propriétaire ne peut pas se rétrograder seul (exploitation sans propriétaire).
  await assertFails(setRole(ownerDb(), 'owner', 'manager', 'owner'));
  await assertFails(updateDoc(doc(ownerDb(), 'workspaces', WS), {ownerUid: 'ed'}));
});
test('NOUVEAU invitations en attente : propriétaire et responsable les listent, pas un collaborateur', async () => {
  const q = db => getDocs(query(collection(db, 'invites'), where('workspaceId', '==', WS)));
  await assertSucceeds(q(ownerDb()));
  await assertSucceeds(q(mgDb()));
  await assertFails(q(as('ed', 'ed@ex.fr')));
  await assertFails(getDoc(doc(as('ed', 'ed@ex.fr'), 'invites', 'tokViewer')));
});
test('NOUVEAU révocation : le responsable révoque une invitation de rang inférieur, pas celle d’un responsable', async () => {
  await assertSucceeds(deleteDoc(doc(mgDb(), 'invites', 'tokViewer')));
  await assertFails(deleteDoc(doc(mgDb(), 'invites', 'tokManager')));
  await assertFails(deleteDoc(doc(as('ed', 'ed@ex.fr'), 'invites', 'tokExpired')));
  await assertSucceeds(deleteDoc(doc(ownerDb(), 'invites', 'tokManager')));
});
test('NOUVEAU invitation d’un responsable acceptée ; refusée si l’auteur a été rétrogradé entre-temps', async () => {
  await assertSucceeds(setDoc(doc(mgDb(), 'invites', 'tokMg'), inviteData({role: 'operator', createdBy: 'mg', email: 'guest@ex.fr'})));
  await assertSucceeds(setDoc(doc(mgDb(), 'invites', 'tokMg2'), inviteData({role: 'viewer', createdBy: 'mg', email: 'guest@ex.fr'})));
  await assertSucceeds(acceptBatch(guest(), 'tokMg', {role: 'operator'}));
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'workspaces', WS, 'members', 'guest')));
  await assertSucceeds(setRole(ownerDb(), 'mg', 'editor', 'owner'));
  await assertFails(acceptBatch(guest(), 'tokMg2', {role: 'viewer'}));
});

// --- non-régression des autres écritures de sync.js ---
test('données, appareils et journal : écritures légitimes inchangées', async () => {
  const ed = as('ed', 'ed@ex.fr'), vw = as('vw', 'vw@ex.fr');
  const entity = {entityType: 'parcels', entityId: 'p1', payload: {id: 'p1'}, payloadEncoding: 'nested-arrays-v1', version: 1, updatedAt: 1, deletedAt: null, modifiedBy: 'ed', modifiedEmail: 'ed@ex.fr', deviceId: 'd', build: 'b', action: 'bootstrap'};
  await assertSucceeds(setDoc(doc(ed, 'workspaces', WS, 'data', 'parcels__p1'), entity));
  await assertFails(setDoc(doc(vw, 'workspaces', WS, 'data', 'parcels__p1'), {...entity, modifiedBy: 'vw'}));
  await assertSucceeds(setDoc(doc(vw, 'workspaces', WS, 'devices', 'dev1'), {deviceId: 'dev1', name: 'Tel', userId: 'vw', email: 'vw@ex.fr', lastSeen: 1, build: 'b', userAgent: 'x'}, {merge: true}));
  const entry={action:'sign-in',entity:'security',entityId:'vw',userId:'vw',email:'vw@ex.fr',deviceId:'',build:'b',details:null,createdAt:serverTimestamp()};
  await assertSucceeds(addDoc(collection(vw,'workspaces',WS,'audit'),entry));
  await assertFails(addDoc(collection(vw,'workspaces',WS,'audit'),{...entry,createdAt:1}));
  await assertSucceeds(getDoc(doc(vw, 'workspaces', WS)));
});

// --- /data/{docId} : writeRemoteEntity (sync.js) ---
// Même forme que writeRemoteEntity : set complet (merge:false), identifiant `${entityType}__${entityId}`.
const remoteDoc = (uid, over = {}) => ({
  entityType: 'interventions', entityId: 'w1', payload: {id: 'w1', type: 'Fauche', geometry: {__parcellesNestedArray: '[[1,2]]'}, version: 2, updatedAt: 5},
  payloadEncoding: 'nested-arrays-v1', version: 2, updatedAt: 5, deletedAt: null,
  modifiedBy: uid, modifiedEmail: uid + '@ex.fr', deviceId: 'dev-' + uid, build: '2026.10.07-v10.10.9', schemaVersion: 18, action: 'update', ...over
});
const dataRef = (db, id = 'interventions__w1') => doc(db, 'workspaces', WS, 'data', id);
async function seedData(over = {}) {
  await env.withSecurityRulesDisabled(ctx => setDoc(dataRef(ctx.firestore()), remoteDoc('owner', over)));
}

test('données : création, mise à jour, auto-merge, restauration, suppression logique et pièce jointe passent', async () => {
  const ed = as('ed', 'ed@ex.fr');
  for (const action of ['create', 'update', 'auto-merge', 'restore', 'attachment', 'bootstrap']) {
    await assertSucceeds(setDoc(dataRef(ed), remoteDoc('ed', {action}), {merge: false}));
  }
  // Suppression logique : l'application écrit deletedAt (jamais de suppression en dur).
  await assertSucceeds(setDoc(dataRef(ed), remoteDoc('ed', {action: 'delete', deletedAt: 9, updatedAt: 9})));
  // Propriétaire, entité sans payload (clean(undefined) → null), ancien format sans payloadEncoding, email vide.
  const own = as('owner', 'owner@ex.fr');
  await assertSucceeds(setDoc(dataRef(own, 'farm__f1'), remoteDoc('owner', {entityType: 'farm', entityId: 'f1', payload: null})));
  const {payloadEncoding,modifiedEmail, ...legacy} = remoteDoc('owner');
  await assertSucceeds(setDoc(dataRef(own), legacy));
  // Identifiant numérique hérité d'une vieille sauvegarde.
  await assertSucceeds(setDoc(dataRef(own, 'parcels__12'), remoteDoc('owner', {entityType: 'parcels', entityId: 12})));
  // Heure serveur (point 7) : FieldValue.serverTimestamp(), comme writeRemoteEntity.
  await assertSucceeds(setDoc(dataRef(own), {...remoteDoc('owner'), serverUpdatedAt: serverTimestamp()}));
  await assertSucceeds(setDoc(dataRef(ed), {...remoteDoc('ed', {action: 'auto-merge'}), serverUpdatedAt: serverTimestamp()}, {merge: false}));
});
test('données : serverUpdatedAt forgé (nombre, date future ou passée) refusé, il empoisonnerait les curseurs', async () => {
  const ed = as('ed', 'ed@ex.fr');
  await assertFails(setDoc(dataRef(ed), {...remoteDoc('ed'), serverUpdatedAt: 1}));
  await assertFails(setDoc(dataRef(ed), {...remoteDoc('ed'), serverUpdatedAt: Timestamp.fromMillis(Date.now() + 365 * DAY)}));
  await assertFails(setDoc(dataRef(ed), {...remoteDoc('ed'), serverUpdatedAt: Timestamp.fromMillis(Date.now() - 600000)}));
});
test('heartbeat avec heure serveur (mesure du décalage d’horloge) puis relecture', async () => {
  const ed = as('ed', 'ed@ex.fr'), ref = doc(ed, 'workspaces', WS, 'devices', 'dev-ed');
  await assertSucceeds(setDoc(ref, {deviceId: 'dev-ed', name: 'Tel', userId: 'ed', email: 'ed@ex.fr', lastSeen: Date.now(), build: 'b', userAgent: 'x', serverSeenAt: serverTimestamp()}, {merge: true}));
  await assertSucceeds(getDoc(ref));
});
test('données : modifiedBy doit être l’auteur authentifié', async () => {
  await assertFails(setDoc(dataRef(as('ed', 'ed@ex.fr')), remoteDoc('owner')));
  await seedData();
  await assertFails(setDoc(dataRef(as('ed', 'ed@ex.fr')), remoteDoc('vw')));
});
test('données : identifiant du document incohérent avec entityType/entityId refusé', async () => {
  const ed = as('ed', 'ed@ex.fr');
  await assertFails(setDoc(dataRef(ed, 'interventions__autre'), remoteDoc('ed')));
  await assertFails(setDoc(dataRef(ed, 'parcels__w1'), remoteDoc('ed')));
  await assertFails(setDoc(dataRef(ed, 'interventions_w1'), remoteDoc('ed')));
  await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {entityId: {x: 1}})));
});
test('données : clés inconnues et tailles excessives refusées', async () => {
  const ed = as('ed', 'ed@ex.fr');
  await assertFails(setDoc(dataRef(ed), {...remoteDoc('ed'), admin: true}));
  await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {payload: 'texte'})));
  await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {payload: Object.fromEntries(Array.from({length: 501}, (_, i) => ['k' + i, i]))})));
  await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {deviceId: 'x'.repeat(129)})));
  await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {action: 'x'.repeat(65)})));
  const longId = 'i'.repeat(257);
  await assertFails(setDoc(dataRef(ed, 'interventions__' + longId), remoteDoc('ed', {entityId: longId})));
  // Un id qui sortirait d'un attribut HTML (XSS stockée) est refusé.
  const evilId = 'x" onmouseover="alert(1)';
  await assertFails(setDoc(dataRef(ed, 'interventions__' + evilId), remoteDoc('ed', {entityId: evilId})));
});
test('données : lecture et écriture refusées hors rôle d’édition ou hors exploitation', async () => {
  await seedData();
  await assertSucceeds(getDoc(dataRef(as('vw', 'vw@ex.fr'))));
  await assertFails(setDoc(dataRef(as('vw', 'vw@ex.fr')), remoteDoc('vw')));
  await assertFails(getDoc(dataRef(as('intrus', 'intrus@ex.fr'))));
  await assertFails(setDoc(dataRef(as('intrus', 'intrus@ex.fr')), remoteDoc('intrus')));
});
// Rôles intermédiaires (permissions.js : canMutate) : responsable = tout, opérateur et comptable = leurs entités.
const entityDoc = (uid, entityType, id = 'x1') => [dataRef(as(uid, uid + '@ex.fr'), `${entityType}__${id}`), remoteDoc(uid, {entityType, entityId: id, serverUpdatedAt: serverTimestamp()})];
test('rôles intermédiaires : écritures légitimes de sync.js (responsable, opérateur terrain, comptabilité)', async () => {
  for (const type of ['parcelles', 'interventions', 'farm', 'stockItems']) await assertSucceeds(setDoc(...entityDoc('mg', type)));
  for (const type of ['interventions', 'tasks', 'observations', 'fieldSessions', 'chantiers', 'points', 'photos', 'documents', 'routeSessions', 'gpsTracks', 'integrationImports'])
    await assertSucceeds(setDoc(...entityDoc('op', type)));
  for (const type of ['clients', 'documents', 'stockItems', 'stockMovements', 'products', 'maintenanceRecords']) await assertSucceeds(setDoc(...entityDoc('ac', type)));
});
test('rôles intermédiaires : hors de leur périmètre refusé, suppression définitive refusée', async () => {
  for (const type of ['parcelles', 'clients', 'stockItems', 'farm']) await assertFails(setDoc(...entityDoc('op', type)));
  for (const type of ['parcelles', 'interventions', 'tasks', 'photos']) await assertFails(setDoc(...entityDoc('ac', type)));
  await seedData();
  for (const uid of ['mg', 'op', 'ac']) await assertFails(deleteDoc(dataRef(as(uid, uid + '@ex.fr'))));
});
// Vague 12 : relevé de compteur par l'opérateur terrain (sync.js limitedCloudPayload, permissions.js OPERATOR_MATERIEL_FIELDS).
const machineDoc = (uid, payload = {}, over = {}) => remoteDoc(uid, {entityType: 'materiels', entityId: 'm1',
  payload: {id: 'm1', nom: 'Pelle 8 t', currentMeter: 1200, coutHoraire: 45, version: 3, updatedAt: 5, ...payload}, version: 3, updatedAt: 5, ...over});
const machineRef = db => dataRef(db, 'materiels__m1');
async function seedMachine(over = {}) {
  await env.withSecurityRulesDisabled(ctx => setDoc(machineRef(ctx.firestore()), machineDoc('owner', {}, over)));
}
test('opérateur terrain : seul le compteur d’un engin existant peut changer', async () => {
  const op = as('op', 'op@ex.fr');
  await seedMachine();
  await assertSucceeds(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1207.5, version: 4, updatedAt: 9}, {version: 4, updatedAt: 9, serverUpdatedAt: serverTimestamp()})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: null, version: 5, updatedAt: 10}, {version: 5, updatedAt: 10})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1200, version: 5, updatedAt: 10}, {version: 5, updatedAt: 10})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300, coutHoraire: 0, version: 6, updatedAt: 11}, {version: 6, updatedAt: 11})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300, nom: 'Autre', version: 6, updatedAt: 11}, {version: 6, updatedAt: 11})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 'beaucoup', version: 6, updatedAt: 11}, {version: 6, updatedAt: 11})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300, deletedAt: 11}, {deletedAt: 11})));
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300}, {payloadEncoding: 'autre'})));
  await assertFails(setDoc(dataRef(op, 'materiels__m2'), machineDoc('op', {id: 'm2'}, {entityId: 'm2'})), 'création d’engin refusée');
  await assertFails(setDoc(machineRef(as('ac', 'ac@ex.fr')), machineDoc('ac', {currentMeter: 1300})), 'comptabilité : pas de relevé');
  await assertFails(setDoc(machineRef(as('vw', 'vw@ex.fr')), machineDoc('vw', {currentMeter: 1300})));
  // Engin synchronisé avant l'encodage des charges utiles (pas de payloadEncoding) : writeRemoteEntity l'ajoute.
  await env.withSecurityRulesDisabled(ctx => {
    const legacy = machineDoc('owner');
    delete legacy.payloadEncoding;
    return setDoc(machineRef(ctx.firestore()), legacy);
  });
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300, version: 4, updatedAt: 9}, {version: 4, updatedAt: 9, payloadEncoding: 'autre'})));
  await assertSucceeds(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300, version: 4, updatedAt: 9}, {version: 4, updatedAt: 9})), 'engin sans payloadEncoding');
  await seedMachine({deletedAt: 7});
  await assertFails(setDoc(machineRef(op), machineDoc('op', {currentMeter: 1300}, {deletedAt: 7})), 'engin à la corbeille');
});
test('FAILLE : un éditeur ne peut plus supprimer définitivement une donnée ; le propriétaire peut purger', async () => {
  await seedData();
  await assertFails(deleteDoc(dataRef(as('ed', 'ed@ex.fr'))));
  await assertFails(deleteDoc(dataRef(as('vw', 'vw@ex.fr'))));
  await assertSucceeds(deleteDoc(dataRef(as('owner', 'owner@ex.fr'))));
});

// --- storage.rules : pièces jointes (syncAttachments) ---
const storageTest = (name, fn) => test(name, {skip: st ? false : 'émulateur Storage absent'}, fn);
const asStorage = (uid, email) => env.authenticatedContext(uid, email ? {email} : {}).storage();
const blob = (n = 16) => new Uint8Array(n);
// Même appel que sync.js : ref.put(blob, {contentType, customMetadata:{entityId, entityType}}).
const putAttachment = (storage, type, id, meta = {entityId: id, entityType: type}, bytes = blob()) =>
  st.uploadBytes(st.ref(storage, `workspaces/${WS}/attachments/${type}/${id}`), bytes, {contentType: 'image/jpeg', customMetadata: meta});
const attRef = (storage, type = 'photos', id = 'ph1') => st.ref(storage, `workspaces/${WS}/attachments/${type}/${id}`);

storageTest('pièces jointes : dépôt légitime (photo, document) et lecture par un membre', async () => {
  await assertSucceeds(putAttachment(asStorage('ed', 'ed@ex.fr'), 'photos', 'ph1'));
  await assertSucceeds(putAttachment(asStorage('owner', 'owner@ex.fr'), 'documents', 'doc1'));
  // Nouveau dépôt du même fichier (reprise après une erreur réseau).
  await assertSucceeds(putAttachment(asStorage('ed', 'ed@ex.fr'), 'photos', 'ph1'));
  await assertSucceeds(st.getDownloadURL(attRef(asStorage('vw', 'vw@ex.fr'))));
  await assertFails(st.getDownloadURL(attRef(asStorage('intrus', 'intrus@ex.fr'))));
});
storageTest('pièces jointes : métadonnées incohérentes, dossier inconnu, lecteur ou fichier trop lourd refusés', async () => {
  const ed = asStorage('ed', 'ed@ex.fr');
  await assertFails(putAttachment(ed, 'photos', 'ph2', {entityId: 'autre', entityType: 'photos'}));
  await assertFails(putAttachment(ed, 'photos', 'ph2', {entityId: 'ph2', entityType: 'documents'}));
  await assertFails(putAttachment(ed, 'photos', 'ph2', {}));
  await assertFails(putAttachment(ed, 'scripts', 'x1'));
  await assertFails(putAttachment(asStorage('vw', 'vw@ex.fr'), 'photos', 'ph3'));
  await assertFails(putAttachment(ed, 'photos', 'big', undefined, new Uint8Array(25 * 1024 * 1024)));
});
storageTest('pièces jointes : rôles intermédiaires selon leur périmètre', async () => {
  await assertSucceeds(putAttachment(asStorage('mg', 'mg@ex.fr'), 'photos', 'ph-mg'));
  await assertSucceeds(putAttachment(asStorage('op', 'op@ex.fr'), 'photos', 'ph-op'));
  await assertSucceeds(putAttachment(asStorage('op', 'op@ex.fr'), 'documents', 'doc-op'));
  await assertSucceeds(putAttachment(asStorage('ac', 'ac@ex.fr'), 'documents', 'doc-ac'));
  await assertFails(putAttachment(asStorage('ac', 'ac@ex.fr'), 'photos', 'ph-ac'));
  for (const uid of ['mg', 'op', 'ac']) await assertFails(st.deleteObject(attRef(asStorage(uid, uid + '@ex.fr'), 'photos', 'ph-mg')));
});
storageTest('FAILLE : un éditeur ne peut plus supprimer une pièce jointe ; le propriétaire peut', async () => {
  await assertSucceeds(putAttachment(asStorage('ed', 'ed@ex.fr'), 'photos', 'ph1'));
  await assertFails(st.deleteObject(attRef(asStorage('ed', 'ed@ex.fr'))));
  await assertSucceeds(st.deleteObject(attRef(asStorage('owner', 'owner@ex.fr'))));
});

test('facturation (factures, devis, catalogue, récurrences) et contrats de vente : la comptabilité écrit, l’opérateur terrain non ; capteurs et imports restent à l’opérateur', async () => {
  const imp = (uid, farmKind, id = 'r1') => remoteDoc(uid, {entityType: 'integrationImports', entityId: id, payload: {id, farmKind, name: farmKind, version: 1, updatedAt: 5}});
  const ref = (db, id = 'r1') => dataRef(db, 'integrationImports__' + id);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr');
  for (const kind of ['invoice', 'quote', 'billingItem', 'billingSchedule', 'salesContract']) {
    await assertSucceeds(setDoc(ref(ac, kind), imp('ac', kind, kind)));
    await assertFails(setDoc(ref(op, kind), imp('op', kind, kind)));
  }
  await assertSucceeds(setDoc(ref(op, 's1'), imp('op', 'sensor', 's1')));
  await assertFails(setDoc(ref(ac, 's2'), imp('ac', 'sensor', 's2')));
  // Ni l’un ni l’autre ne peut changer le type d’un enregistrement existant pour contourner la règle.
  await assertFails(setDoc(ref(op, 'invoice'), imp('op', 'sensor', 'invoice')));
  await assertFails(setDoc(ref(ac, 's1'), imp('ac', 'invoice', 's1')));
  await assertFails(setDoc(ref(op, 'quote'), imp('op', 'sensor', 'quote')));
  await assertFails(setDoc(ref(ac, 's1'), imp('ac', 'billingItem', 's1')));
  // Collaborateur et propriétaire : tout.
  await assertSucceeds(setDoc(ref(as('ed', 'ed@ex.fr'), 'invoice'), imp('ed', 'invoice', 'invoice')));
});
test('messages (v13) : carnet et modèles réservés à la gestion, journal écrit par l’opérateur et la comptabilité', async () => {
  // Un message porte son auteur (authorUid) comme messageRecord (messaging.js).
  const imp = (uid, farmKind, id, extra = {}) => remoteDoc(uid, {entityType: 'integrationImports', entityId: id, payload: {id, farmKind, name: farmKind, version: 1, updatedAt: 5, ...(farmKind === 'message' ? {authorUid: uid} : {}), ...extra}});
  const ref = (db, id) => dataRef(db, 'integrationImports__' + id);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr'), mg = as('mg', 'mg@ex.fr'), vw = as('vw', 'vw@ex.fr');
  for (const kind of ['contact', 'messageTemplate']) {
    await assertSucceeds(setDoc(ref(mg, kind), imp('mg', kind, kind)));
    await assertFails(setDoc(ref(op, `${kind}-op`), imp('op', kind, `${kind}-op`)));
    await assertFails(setDoc(ref(ac, `${kind}-ac`), imp('ac', kind, `${kind}-ac`)));
  }
  await assertSucceeds(setDoc(ref(op, 'msg-op'), imp('op', 'message', 'msg-op')));
  await assertSucceeds(setDoc(ref(ac, 'msg-ac'), imp('ac', 'message', 'msg-ac')));
  await assertFails(setDoc(ref(vw, 'msg-vw'), imp('vw', 'message', 'msg-vw')));
  // L’opérateur ne peut pas transformer un message en contact, ni la comptabilité un message en capteur.
  await assertFails(setDoc(ref(op, 'msg-op'), imp('op', 'contact', 'msg-op')));
  await assertFails(setDoc(ref(ac, 'msg-ac'), imp('ac', 'sensor', 'msg-ac')));
  // Ni modifier un contact existant en le déclarant « message ».
  await assertFails(setDoc(ref(op, 'contact'), imp('op', 'message', 'contact')));
});
test('messages (v13) : chacun n’écrit que ses messages, la facturation reste à la comptabilité', async () => {
  const imp = (uid, id, extra = {}) => remoteDoc(uid, {entityType: 'integrationImports', entityId: id, payload: {id, farmKind: 'message', name: 'Message', version: 1, updatedAt: 5, authorUid: uid, ...extra}});
  const ref = (db, id) => dataRef(db, 'integrationImports__' + id);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr'), mg = as('mg', 'mg@ex.fr');
  // Relance de facture écrite par la comptabilité : l'opérateur ne peut ni la réécrire ni la marquer envoyée.
  await assertSucceeds(setDoc(ref(ac, 'relance'), imp('ac', 'relance', {finance: true, status: 'attente'})));
  await assertFails(setDoc(ref(op, 'relance'), imp('op', 'relance', {finance: true, status: 'envoye', authorUid: 'ac'})));
  await assertFails(setDoc(ref(op, 'relance'), imp('op', 'relance', {status: 'envoye'})));
  // Ni créer un message de facturation.
  await assertFails(setDoc(ref(op, 'op-finance'), imp('op', 'op-finance', {finance: true})));
  // Message d'un opérateur : la comptabilité ne le réécrit pas, ni ne se l'approprie ; un autre auteur est refusé.
  await assertSucceeds(setDoc(ref(op, 'planning'), imp('op', 'planning', {status: 'attente'})));
  await assertSucceeds(setDoc(ref(op, 'planning'), imp('op', 'planning', {status: 'envoye'})));
  await assertFails(setDoc(ref(ac, 'planning'), imp('ac', 'planning', {status: 'echec', authorUid: 'op'})));
  await assertFails(setDoc(ref(ac, 'planning'), imp('ac', 'planning', {status: 'echec'})));
  await assertFails(setDoc(ref(op, 'faux'), imp('op', 'faux', {authorUid: 'ac'})));
  // La gestion écrit tout.
  await assertSucceeds(setDoc(ref(mg, 'relance'), imp('mg', 'relance', {finance: true, status: 'envoye', authorUid: 'ac'})));
  await assertSucceeds(setDoc(ref(mg, 'planning'), imp('mg', 'planning', {status: 'envoye', authorUid: 'op'})));
});
test('troupeau (n° 79) : l’opérateur écrit vêlage, pesée et veau né sur place, rien d’autre', async () => {
  const herd = (uid, entityType, id, payload, over = {}) => remoteDoc(uid, {entityType, entityId: id, payload: {id, version: 1, updatedAt: 5, deletedAt: null, ...payload}, ...over});
  const ref = (db, type, id) => dataRef(db, `${type}__${id}`);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr'), ed = as('ed', 'ed@ex.fr'), vw = as('vw', 'vw@ex.fr');
  await assertSucceeds(setDoc(ref(op, 'animalEvents', 'v1'), herd('op', 'animalEvents', 'v1', {kind: 'calving', animalId: 'a1'})));
  await assertSucceeds(setDoc(ref(op, 'animalEvents', 'w1'), herd('op', 'animalEvents', 'w1', {kind: 'weighing', animalId: 'a1', weightKg: 600})));
  await assertSucceeds(setDoc(ref(op, 'animals', 'c1'), herd('op', 'animals', 'c1', {origin: 'birth', motherId: 'a1'})));
  await assertFails(setDoc(ref(op, 'animalEvents', 'i1'), herd('op', 'animalEvents', 'i1', {kind: 'insemination', animalId: 'a1'})));
  await assertFails(setDoc(ref(op, 'animals', 'a9'), herd('op', 'animals', 'a9', {origin: 'import'})));
  // Ni corbeille, ni détournement d'une fiche existante.
  await assertFails(setDoc(ref(op, 'animalEvents', 'v1'), herd('op', 'animalEvents', 'v1', {kind: 'calving', animalId: 'a1', deletedAt: 9}, {action: 'delete', deletedAt: 9})));
  await assertSucceeds(setDoc(ref(ed, 'animals', 'a1'), herd('ed', 'animals', 'a1', {origin: 'import'})));
  await assertFails(setDoc(ref(op, 'animals', 'a1'), herd('op', 'animals', 'a1', {origin: 'birth'})));
  await assertSucceeds(setDoc(ref(ed, 'animalEvents', 'i2'), herd('ed', 'animalEvents', 'i2', {kind: 'insemination', animalId: 'a1'})));
  await assertFails(setDoc(ref(op, 'animalEvents', 'i2'), herd('op', 'animalEvents', 'i2', {kind: 'weighing', animalId: 'a1'})));
  for (const db of [ac, vw]) await assertFails(setDoc(ref(db, 'animalEvents', 'x'), herd(db === ac ? 'ac' : 'vw', 'animalEvents', 'x', {kind: 'weighing'})));
});

// --- n° 129 : conseiller / technicien (lecture agronomique seulement) et commentaires de parcelle ---
test('conseiller : lit l’agronomie, jamais l’économie, ni le journal d’activité', async () => {
  const docs = [
    ['parcelles', 'p1', {nom: 'Grand champ'}], ['interventions', 'w9', {type: 'Semis'}],
    ['integrationImports', 'sol', {farmKind: 'soilAnalysis'}], ['integrationImports', 'inv', {farmKind: 'invoice', total: 1200}],
    ['integrationImports', 'contact', {farmKind: 'contact', phone: '+33600000000'}], ['clients', 'cl', {name: 'Client'}],
    ['documents', 'd-sol', {category: 'Analyse de sol'}], ['documents', 'd-fac', {category: 'Facture'}], ['fieldSessions', 'h', {hours: 8}]
  ];
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [entityType, id, payload] of docs) await setDoc(dataRef(db, `${entityType}__${id}`), remoteDoc('owner', {entityType, entityId: id, payload: {id, version: 1, updatedAt: 5, ...payload}}));
    await setDoc(doc(db, 'workspaces', WS, 'audit', 'a1'), {userId: 'owner', action: 'invite-create', createdAt: 1});
  });
  const adv = as('adv', 'adv@ex.fr');
  for (const id of ['parcelles__p1', 'interventions__w9', 'integrationImports__sol', 'documents__d-sol']) await assertSucceeds(getDoc(dataRef(adv, id)));
  for (const id of ['integrationImports__inv', 'integrationImports__contact', 'clients__cl', 'documents__d-fac', 'fieldSessions__h']) await assertFails(getDoc(dataRef(adv, id)));
  await assertFails(getDoc(dataRef(as('vw', 'vw@ex.fr'), 'integrationImports__inv')));
  await assertSucceeds(getDoc(dataRef(as('vw','vw@ex.fr'),'parcelles__p1')));
  await assertSucceeds(getDoc(dataRef(as('ac','ac@ex.fr'),'integrationImports__inv')));
  await assertFails(getDoc(doc(adv, 'workspaces', WS, 'audit', 'a1')));
  // Version distante d'un commentaire pas encore créé (pushPending) : lecture d'un document absent permise.
  await assertSucceeds(getDoc(dataRef(adv, 'parcelComments__nouveau')));
  // Requêtes de sync.js (readFilters) : bornées, elles passent ; la collection entière est refusée.
  const data = collection(adv, 'workspaces', WS, 'data');
  await assertFails(getDocs(query(data, where('updatedAt', '>', 0))));
  await assertSucceeds(getDocs(query(data, where('entityType', 'in', ['parcelles','interventions','tasks','rotations','observations','photos','points','weatherStations','products','grazingSessions','parcelComments']), where('updatedAt', '>', 0))));
  await assertSucceeds(getDocs(query(data, where('entityType', '==', 'integrationImports'), where('payload.farmKind', 'in', ['soilAnalysis','zones','prescription','decision','agroInfra']), where('updatedAt', '>', 0))));
  await assertSucceeds(getDocs(query(data, where('entityType', '==', 'documents'), where('payload.category', 'in', ['Analyse de sol','Analyse','Plan / carte','Photo / constat','Réglementaire']), where('updatedAt', '>', 0))));
  await assertFails(getDocs(query(data, where('entityType', 'in', ['parcelles', 'clients']), where('updatedAt', '>', 0))));
});
test('commentaires de parcelle : chacun les siens hors gestion, le conseiller ne crée pas de travaux', async () => {
  const roles = {adv: 'advisor', op: 'operator', ed: 'editor', vw: 'viewer'};
  const com = (uid, id, extra = {}) => remoteDoc(uid, {entityType: 'parcelComments', entityId: id, payload: {id, parcelId: 'p1', text: 'Préco : T2', kind: 'preco', authorUid: uid, authorRole: roles[uid], authorEmail: `${uid}@ex.fr`, version: 1, updatedAt: 5, ...extra}});
  const ref = (db, id) => dataRef(db, 'parcelComments__' + id);
  const adv = as('adv', 'adv@ex.fr'), op = as('op', 'op@ex.fr'), ed = as('ed', 'ed@ex.fr'), vw = as('vw', 'vw@ex.fr');
  await assertSucceeds(setDoc(ref(adv, 'c1'), com('adv', 'c1')));
  await assertSucceeds(setDoc(ref(adv, 'c1'), com('adv', 'c1', {text: 'Préco corrigée'})));
  await assertSucceeds(setDoc(ref(adv, 'c1'), com('adv', 'c1', {deletedAt: 9}, {action: 'delete', deletedAt: 9})));
  await assertSucceeds(setDoc(ref(op, 'c2'), com('op', 'c2', {kind: 'comment'})));
  // Ni réécrire ni s'approprier le commentaire d'un autre ; ni écrire au nom d'un autre.
  await assertFails(setDoc(ref(adv, 'c2'), com('adv', 'c2', {authorUid: 'op', text: 'réécrit'})));
  await assertFails(setDoc(ref(adv, 'c2'), com('adv', 'c2')));
  await assertFails(setDoc(ref(adv, 'c3'), com('adv', 'c3', {authorUid: 'ed'})));
  await assertFails(setDoc(ref(vw, 'c4'), com('vw', 'c4')));
  // Ni se présenter sous un autre rôle ni sous une autre adresse.
  await assertFails(setDoc(ref(adv, 'c5'), com('adv', 'c5', {authorRole: 'owner'})));
  await assertFails(setDoc(ref(adv, 'c6'), com('adv', 'c6', {authorEmail: 'owner@ex.fr'})));
  // La gestion relie le commentaire du conseiller à la tâche créée.
  await assertSucceeds(setDoc(ref(ed, 'c1'), com('ed', 'c1', {authorUid: 'adv', authorRole: 'advisor', authorEmail: 'adv@ex.fr', taskId: 't1'})));
  // Le conseiller n'écrit ni travail, ni tâche, ni parcelle.
  for (const [entityType, id] of [['interventions', 'w1'], ['tasks', 't2'], ['parcelles', 'p1']])
    await assertFails(setDoc(dataRef(adv, `${entityType}__${id}`), remoteDoc('adv', {entityType, entityId: id, payload: {id, version: 1, updatedAt: 5}})));
});
test('pâturage : l’opérateur crée et modifie un passage, sans suppression ; le comptable et le lecteur n’écrivent pas', async () => {
  const grazing = (uid, id, payload = {}, extra = {}) => remoteDoc(uid, {entityType: 'grazingSessions', entityId: id, payload: {id, parcelId: 'p1', startDate: '2026-05-01', version: 1, updatedAt: 5, ...payload}, ...extra});
  const ref = (db, id) => dataRef(db, 'grazingSessions__' + id);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr'), vw = as('vw', 'vw@ex.fr');
  await assertSucceeds(setDoc(ref(op, 'g1'), grazing('op', 'g1')));
  await assertSucceeds(setDoc(ref(op, 'g1'), grazing('op', 'g1', {endDate: '2026-05-10', version: 2, updatedAt: 6})));
  await assertFails(setDoc(ref(op, 'g1'), grazing('op', 'g1', {deletedAt: 9}, {action: 'delete', deletedAt: 9})));
  await assertFails(setDoc(ref(ac, 'g2'), grazing('ac', 'g2')));
  await assertFails(setDoc(ref(vw, 'g3'), grazing('vw', 'g3')));
});
storageTest('pièces jointes : le conseiller lit les photos et les documents agronomiques seulement', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [id, category] of [['d-sol', 'Analyse de sol'], ['d-fac', 'Facture']])
      await setDoc(dataRef(db, `documents__${id}`), remoteDoc('owner', {entityType: 'documents', entityId: id, payload: {id, category, version: 1, updatedAt: 5}}));
  });
  const owner = asStorage('owner', 'owner@ex.fr');
  for (const [type, id] of [['photos', 'ph1'], ['documents', 'd-sol'], ['documents', 'd-fac']]) await assertSucceeds(putAttachment(owner, type, id));
  const adv = asStorage('adv', 'adv@ex.fr');
  await assertSucceeds(st.getDownloadURL(attRef(adv, 'photos', 'ph1')));
  await assertSucceeds(st.getDownloadURL(attRef(adv, 'documents', 'd-sol')));
  await assertFails(st.getDownloadURL(attRef(adv, 'documents', 'd-fac')));
});

// --- n° 5 : schemaVersion (APP_VERSION) dans chaque document de données ---
test('données : schemaVersion entier accepté, absent toléré (documents anciens), forgé refusé', async () => {
  const ed = as('ed', 'ed@ex.fr');
  await assertSucceeds(setDoc(dataRef(ed), remoteDoc('ed', {schemaVersion: 19})));
  const {schemaVersion, ...old} = remoteDoc('ed');
  await assertSucceeds(setDoc(dataRef(ed), old));
  for (const bad of ['18', 0, -1, 18.5, 101, 100000, null]) await assertFails(setDoc(dataRef(ed), remoteDoc('ed', {schemaVersion: bad})));
});

// --- n° 4 : instantanés cloud (backup-vault-ui.js) : propriétaire seul ---
const SNAP = 'parcelles-instantane-20261027T120000Z-chiffre.json';
const snapRef = (storage, name = SNAP) => st.ref(storage, `workspaces/${WS}/snapshots/${name}`);
const putSnapshot = (storage, name = SNAP, type = 'application/json', bytes = blob()) =>
  st.uploadBytes(snapRef(storage, name), bytes, {contentType: type, customMetadata: {schemaVersion: '18', encrypted: '1'}});
storageTest('instantanés cloud : le propriétaire dépose, liste, lit et supprime', async () => {
  const owner = asStorage('owner', 'owner@ex.fr');
  await assertSucceeds(putSnapshot(owner));
  await assertSucceeds(putSnapshot(owner, 'parcelles-instantane-20261127T080910Z.json'));
  await assertSucceeds(st.listAll(st.ref(owner, `workspaces/${WS}/snapshots`)));
  await assertSucceeds(st.getDownloadURL(snapRef(owner)));
  await assertSucceeds(st.deleteObject(snapRef(owner)));
});
storageTest('instantanés cloud : autres rôles, nom libre, type, réécriture ou taille refusés', async () => {
  const owner = asStorage('owner', 'owner@ex.fr');
  await assertSucceeds(putSnapshot(owner));
  for (const uid of ['mg', 'ed', 'op', 'ac', 'adv', 'vw', 'intrus']) {
    const other = asStorage(uid, uid + '@ex.fr');
    await assertFails(putSnapshot(other, 'parcelles-instantane-20261028T120000Z.json'));
    await assertFails(st.getDownloadURL(snapRef(other)));
    await assertFails(st.listAll(st.ref(other, `workspaces/${WS}/snapshots`)));
    await assertFails(st.deleteObject(snapRef(other)));
  }
  await assertFails(putSnapshot(owner));
  await assertFails(putSnapshot(owner, 'autre.json'));
  await assertFails(putSnapshot(owner, 'parcelles-instantane-20261029T120000Z.zip'));
  await assertFails(putSnapshot(owner, 'parcelles-instantane-20261029T120000Z.json', 'text/html'));
  await assertFails(putSnapshot(owner, 'parcelles-instantane-20261030T120000Z.json', 'application/json', new Uint8Array(50 * 1024 * 1024)));
});

// --- n° 129 : accès limité dans le temps (memberExpiresAt sur le membre) ---
const accessEnd = days => Date.now() + days * DAY;
async function seedTimed(uid, role, memberExpiresAt) {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'workspaces', WS, 'members', uid), {uid, email: uid + '@ex.fr', role, joinedAt: 1, inviteToken: 'old-' + uid, memberExpiresAt}));
}
test('accès limité : membre sans date (existant) illimité, date future active, date passée exclue partout', async () => {
  await assertSucceeds(getDoc(doc(as('ed', 'ed@ex.fr'), 'workspaces', WS)));
  await seedTimed('tmp', 'editor', accessEnd(10));
  const tmp = as('tmp', 'tmp@ex.fr');
  await assertSucceeds(getDoc(doc(tmp, 'workspaces', WS)));
  await assertSucceeds(getDocs(collection(tmp, 'workspaces', WS, 'members')));
  await seedTimed('old', 'editor', Date.now() - DAY);
  const old = as('old', 'old@ex.fr');
  const entity = {entityType: 'parcels', entityId: 'p9', payload: {id: 'p9'}, payloadEncoding: 'nested-arrays-v1', version: 1, updatedAt: 1, deletedAt: null, modifiedBy: 'old', modifiedEmail: 'old@ex.fr', deviceId: 'd', build: 'b', action: 'bootstrap'};
  await assertFails(getDoc(doc(old, 'workspaces', WS)));
  await assertFails(getDocs(collection(old, 'workspaces', WS, 'members')));
  await assertFails(getDoc(doc(old, 'workspaces', WS, 'data', 'parcels__p1')));
  await assertFails(setDoc(doc(old, 'workspaces', WS, 'data', 'parcels__p9'), entity));
  await assertFails(addDoc(collection(old, 'workspaces', WS, 'audit'), {action: 'x', entity: 'member', entityId: 'old', userId: 'old', email: 'old@ex.fr', deviceId: '', build: 'b', details: null, createdAt: 1}));
  // Il relit sa propre fiche (message « accès terminé »), pas celle des autres.
  await assertSucceeds(getDoc(memberRef(old, 'old')));
  await assertFails(getDoc(memberRef(old, 'ed')));
});
test('accès limité : invitation avec date de fin, recopiée exactement à l’acceptation', async () => {
  const end = accessEnd(30);
  await assertSucceeds(setDoc(doc(ownerDb(), 'invites', 'tokTimed'), inviteData({email: 'guest@ex.fr', role: 'advisor', memberExpiresAt: end})));
  await assertFails(setDoc(doc(ownerDb(), 'invites', 'tokPast'), inviteData({memberExpiresAt: Date.now() - DAY})));
  await assertFails(setDoc(doc(ownerDb(), 'invites', 'tokFar'), inviteData({memberExpiresAt: accessEnd(5 * 365)})));
  await assertFails(setDoc(doc(ownerDb(), 'invites', 'tokStr'), inviteData({memberExpiresAt: '2030-01-01'})));
  // L'invité ne peut ni retirer ni repousser la date prévue.
  await assertFails(acceptBatch(guest(), 'tokTimed', {role: 'advisor'}));
  await assertFails(acceptBatch(guest(), 'tokTimed', {role: 'advisor', extra: {memberExpiresAt: end + 30 * DAY}}));
  await assertSucceeds(acceptBatch(guest(), 'tokTimed', {role: 'advisor', extra: {memberExpiresAt: end}}));
  // Invitation sans date : ajouter une date (ou une autre clé) à l'acceptation reste refusé.
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'workspaces', WS, 'members', 'guest')));
  await assertFails(acceptBatch(guest(), 'tokViewer', {role: 'viewer', extra: {memberExpiresAt: accessEnd(3)}}));
  await assertSucceeds(acceptBatch(guest(), 'tokViewer', {role: 'viewer'}));
});
test('accès limité : propriétaire et responsable posent, changent ou retirent la date ; jamais sur soi ni le propriétaire', async () => {
  const setEnd = (db, uid, value, by) => setDoc(memberRef(db, uid), {memberExpiresAt: value, updatedAt: Date.now(), updatedBy: by}, {merge: true});
  await assertSucceeds(setEnd(ownerDb(), 'ed', accessEnd(15), 'owner'));
  await assertSucceeds(setEnd(mgDb(), 'ed', accessEnd(20), 'mg'));
  await assertSucceeds(setDoc(memberRef(ownerDb(), 'ed'), {memberExpiresAt: fs.deleteField(), updatedAt: Date.now(), updatedBy: 'owner'}, {merge: true}));
  await assertFails(setEnd(ownerDb(), 'ed', Date.now() - DAY, 'owner'));
  await assertFails(setEnd(ownerDb(), 'ed', '2030-01-01', 'owner'));
  await assertFails(setEnd(mgDb(), 'owner', accessEnd(5), 'mg'));
  await assertFails(setEnd(ownerDb(), 'owner', accessEnd(5), 'owner'));
  await assertFails(setEnd(mgDb(), 'mg', accessEnd(400), 'mg'));
  await seedMember('mg2', 'manager');
  await assertFails(setEnd(mgDb(), 'mg2', accessEnd(5), 'mg'));
  for (const uid of ['ed', 'op', 'ac', 'adv', 'vw']) await assertFails(setEnd(as(uid, uid + '@ex.fr'), 'vw' === uid ? 'ed' : 'vw', accessEnd(5), uid));
  // Date et autre champ dans la même écriture : refusé (le grade passe par son propre chemin).
  await assertFails(setDoc(memberRef(ownerDb(), 'ed'), {memberExpiresAt: accessEnd(5), email: 'x@ex.fr', updatedAt: 1, updatedBy: 'owner'}, {merge: true}));
});
test('accès limité : pas de transfert de propriété vers un membre à date de fin ; responsable expiré sans pouvoir', async () => {
  await seedTimed('tmp', 'editor', accessEnd(10));
  await assertFails(transferBatch(ownerDb(), 'owner', 'tmp'));
  await seedTimed('mgx', 'manager', Date.now() - DAY);
  const mgx = as('mgx', 'mgx@ex.fr');
  await assertFails(setRole(mgx, 'vw', 'editor', 'mgx'));
  await assertFails(setDoc(doc(mgx, 'invites', 'tokX'), inviteData({role: 'viewer', createdBy: 'mgx'})));
  // Invitation créée avant sa date de fin : l'acceptation échoue une fois l'auteur expiré.
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'invites', 'tokMgx'), inviteData({role: 'viewer', createdBy: 'mgx', email: 'guest@ex.fr'})));
  await assertFails(acceptBatch(guest(), 'tokMgx', {role: 'viewer'}));
});
test('accès limité : un responsable à date de fin ne donne jamais plus long que son propre accès', async () => {
  const mine = accessEnd(30);
  await seedTimed('mgt', 'manager', mine);
  const mgt = as('mgt', 'mgt@ex.fr');
  const setEnd = (uid, value) => setDoc(memberRef(mgt, uid), {memberExpiresAt: value, updatedAt: Date.now(), updatedBy: 'mgt'}, {merge: true});
  // Invitation : sans date ou au-delà de la sienne refusée, dans sa limite acceptée.
  await assertFails(setDoc(doc(mgt, 'invites', 'tokT1'), inviteData({role: 'editor', createdBy: 'mgt'})));
  await assertFails(setDoc(doc(mgt, 'invites', 'tokT2'), inviteData({role: 'editor', createdBy: 'mgt', memberExpiresAt: mine + DAY})));
  await assertSucceeds(setDoc(doc(mgt, 'invites', 'tokT3'), inviteData({role: 'editor', createdBy: 'mgt', email: 'guest@ex.fr', memberExpiresAt: mine})));
  // Acceptation refusée si l'auteur a vu sa propre date avancée depuis.
  await seedTimed('mgt', 'manager', accessEnd(10));
  await assertFails(acceptBatch(guest(), 'tokT3', {role: 'editor', extra: {memberExpiresAt: mine}}));
  await seedTimed('mgt', 'manager', mine);
  // Fiche membre créée directement : même borne.
  await assertFails(setDoc(memberRef(mgt, 'nx'), {uid: 'nx', email: 'nx@ex.fr', role: 'editor', joinedAt: 1}));
  await assertSucceeds(setDoc(memberRef(mgt, 'ny'), {uid: 'ny', email: 'ny@ex.fr', role: 'editor', joinedAt: 1, memberExpiresAt: mine - DAY}));
  // Date d'un membre : ni retirée, ni repoussée au-delà de la sienne (ed reçoit d'abord une date : sans elle,
  // retirer le champ ne change rien et l'écriture est légitime).
  await seedTimed('ed', 'editor', mine - 2 * DAY);
  await assertFails(setDoc(memberRef(mgt, 'ed'), {memberExpiresAt: fs.deleteField(), updatedAt: Date.now(), updatedBy: 'mgt'}, {merge: true}));
  await assertFails(setEnd('ed', mine + DAY));
  await assertSucceeds(setEnd('ed', mine - DAY));
});
storageTest('accès limité : pièces jointes refusées après la date de fin, acceptées avant', async () => {
  await assertSucceeds(putAttachment(asStorage('ed', 'ed@ex.fr'), 'photos', 'ph1'));
  await seedTimed('tmp', 'editor', accessEnd(10));
  await assertSucceeds(st.getDownloadURL(attRef(asStorage('tmp', 'tmp@ex.fr'))));
  await seedTimed('old', 'editor', Date.now() - DAY);
  await assertFails(st.getDownloadURL(attRef(asStorage('old', 'old@ex.fr'))));
  await assertFails(putAttachment(asStorage('old', 'old@ex.fr'), 'photos', 'ph2'));
});

// --- Réglages de facturation partagés et réservation des numéros (exploitation-sync.js) ---
const settingsRef = (db, id = 'invoicing') => doc(db, 'workspaces', WS, 'settings', id);
const numberRef = (db, key = 'k1') => doc(db, 'workspaces', WS, 'numbers', key);
const settingsDoc = (uid, over = {}) => ({
  payload: {legalName: 'Ferme du Haut', numbering: {facture: {prefix: 'F'}}}, payloadEncoding: 'nested-arrays-v1', version: 1,
  updatedAt: Date.now(), modifiedBy: uid, modifiedEmail: uid + '@ex.fr', deviceId: 'd1', build: 'test', schemaVersion: 10, ...over
});
const claimDoc = (uid, over = {}) => ({
  number: 'F2026-0001', invoiceId: 'inv1', claimedBy: uid, claimedEmail: uid + '@ex.fr', deviceId: 'd1', claimedAt: Date.now(), schemaVersion: 10, ...over
});
const withEmail = uid => as(uid, uid + '@ex.fr');

test('réglages : écrits par la facturation (propriétaire, responsable, collaborateur, comptabilité), lus par eux seulement', async () => {
  await assertSucceeds(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner')));
  for (const uid of ['owner', 'mg', 'ed', 'ac']) await assertSucceeds(getDoc(settingsRef(withEmail(uid))));
  for (const uid of ['vw', 'op', 'adv']) await assertFails(getDoc(settingsRef(withEmail(uid))));
  await assertFails(getDoc(settingsRef(guest())));
});

test('réglages : mise à jour seulement à la version suivante (écriture sur version périmée refusée)', async () => {
  await assertSucceeds(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner')));
  await assertSucceeds(setDoc(settingsRef(withEmail('ac')), settingsDoc('ac', {version: 2})));
  await assertFails(setDoc(settingsRef(withEmail('ed')), settingsDoc('ed', {version: 2})), 'FAILLE : version périmée acceptée');
  await assertFails(setDoc(settingsRef(withEmail('mg')), settingsDoc('mg', {version: 4})), 'FAILLE : saut de version accepté');
  await assertSucceeds(setDoc(settingsRef(withEmail('mg')), settingsDoc('mg', {version: 3})));
});

test('réglages : hors rôles de facturation, création hors v1, clés inconnues, auteur forgé ou codage absent refusés', async () => {
  for (const uid of ['op', 'vw', 'adv']) await assertFails(setDoc(settingsRef(withEmail(uid)), settingsDoc(uid)));
  await assertFails(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner', {version: 2})));
  await assertFails(setDoc(settingsRef(withEmail('owner')), settingsDoc('ed')));
  await assertFails(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner', {extra: 1})));
  await assertFails(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner', {payload: {parcellesEscapedObjectV1: '{}'}})));
  const noEncoding = settingsDoc('owner'); delete noEncoding.payloadEncoding;
  await assertFails(setDoc(settingsRef(withEmail('owner')), noEncoding));
});

test('réglages : suppression réservée au propriétaire, autres documents du dossier settings refusés', async () => {
  await assertSucceeds(setDoc(settingsRef(withEmail('owner')), settingsDoc('owner')));
  await assertFails(deleteDoc(settingsRef(withEmail('ac'))));
  await assertFails(setDoc(settingsRef(withEmail('owner'), 'autre'), settingsDoc('owner')));
  await assertFails(getDoc(settingsRef(withEmail('owner'), 'autre')));
  await assertSucceeds(deleteDoc(settingsRef(withEmail('owner'))));
});

test('numéros : une réservation par le premier document, jamais modifiée ; rôles de facturation seulement', async () => {
  await assertSucceeds(setDoc(numberRef(withEmail('ac')), claimDoc('ac')));
  await assertFails(setDoc(numberRef(withEmail('ed')), claimDoc('ed', {invoiceId: 'inv2'})), 'FAILLE : numéro réservé deux fois');
  await assertFails(setDoc(numberRef(withEmail('ac')), claimDoc('ac', {invoiceId: 'inv9'})), 'FAILLE : réservation modifiée');
  await assertFails(deleteDoc(numberRef(withEmail('owner'))));
  await assertFails(setDoc(numberRef(withEmail('op'), 'k2'), claimDoc('op', {number: 'F2026-0002'})));
  await assertFails(setDoc(numberRef(withEmail('adv'), 'k2'), claimDoc('adv', {number: 'F2026-0002'})));
  await assertFails(setDoc(numberRef(withEmail('vw'), 'k2'), claimDoc('vw', {number: 'F2026-0002'})));
  await assertFails(setDoc(numberRef(withEmail('ed'), 'k3'), claimDoc('ac', {number: 'F2026-0003'})), 'FAILLE : auteur forgé');
  await assertFails(setDoc(numberRef(withEmail('ed'), 'k4'), claimDoc('ed', {number: 'F2026-0004', extra: 1})));
  await assertSucceeds(getDoc(numberRef(withEmail('owner'))));
  await assertFails(getDoc(numberRef(withEmail('op'))));
  await assertFails(getDoc(numberRef(withEmail('adv'))));
});

// --- 10.44 : forum (forum.js / forum-ui.js) ---
const topic = (uid, extra = {}) => ({title: 'Semis de colza', body: 'Vos dates ?', category: 'cultures', authorUid: uid, authorName: 'Pseudo',
  createdAt: serverTimestamp(), lastReplyAt: serverTimestamp(), replyCount: 0, hidden: false, charter: 1, ...extra});
const reply = (uid, extra = {}) => ({body: 'Fin août chez nous.', authorUid: uid, authorName: 'Autre', createdAt: serverTimestamp(), hidden: false, ...extra});
async function seedForum({hidden = false, replyCount = 0} = {}) {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'forum', 't1'), {...topic('alice'), createdAt: Timestamp.now(), lastReplyAt: Timestamp.now(), hidden, replyCount});
    await setDoc(doc(db, 'forum', 't1', 'replies', 'r1'), {...reply('bob'), createdAt: Timestamp.now()});
    await setDoc(doc(db, 'forum', 't1', 'replies', 'r2'), {...reply('bob'), createdAt: Timestamp.now(), hidden: true});
    await setDoc(doc(db, 'forumModerators', 'modo'), {since: 1});
  });
}
// 10.45.3 : chaque message avance forumThrottle/{uid} dans le même lot (anti-spam, forum-ui.js submit).
const throttle = (b, db, uid) => b.set(doc(db, 'forumThrottle', uid), {lastPostAt: serverTimestamp()});
const topicBatch = (db, uid, data = topic(uid), {withThrottle = true} = {}) => {
  const b = writeBatch(db);
  if (withThrottle) throttle(b, db, uid);
  b.set(doc(collection(db, 'forum')), data);
  return b.commit();
};
const replyBatch = (db, uid, data = reply(uid), counter = 1) => {
  const b = writeBatch(db);
  throttle(b, db, uid);
  b.set(doc(collection(db, 'forum', 't1', 'replies')), data);
  b.update(doc(db, 'forum', 't1'), {replyCount: counter, lastReplyAt: serverTimestamp()});
  return b.commit();
};

test('forum : connexion obligatoire pour lire et écrire', async () => {
  await seedForum();
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'forum', 't1')));
  await assertFails(addDoc(collection(anon, 'forum'), topic('x')));
});
test('forum : sujet légitime créé ; auteur, date client, champs, rubrique et longueurs contrôlés', async () => {
  await assertSucceeds(topicBatch(as('alice'), 'alice'));
  // Un compte neuf par cas refusé : seul le champ testé fait échouer le lot, pas le délai anti-spam.
  await assertFails(topicBatch(as('u1'), 'u1', topic('bob')));
  await assertFails(topicBatch(as('u2'), 'u2', topic('u2', {createdAt: Timestamp.fromMillis(1)})));
  await assertFails(topicBatch(as('u3'), 'u3', topic('u3', {admin: true})));
  await assertFails(topicBatch(as('u4'), 'u4', topic('u4', {category: 'pub'})));
  await assertFails(topicBatch(as('u5'), 'u5', topic('u5', {title: 'abc'})));
  await assertFails(topicBatch(as('u6'), 'u6', topic('u6', {body: 'x'.repeat(4001)})));
  await assertFails(topicBatch(as('u7'), 'u7', topic('u7', {replyCount: 5})));
  await assertFails(topicBatch(as('u8'), 'u8', topic('u8', {hidden: true})));
  await assertFails(topicBatch(as('u9'), 'u9', topic('u9', {authorName: 'A'})));
});
test('forum (10.45.3) : anti-spam, 30 s entre deux messages d’un même compte, délai non réinitialisable', async () => {
  await seedForum();
  await assertFails(addDoc(collection(as('alice'), 'forum'), topic('alice')), 'sujet sans le délai dans le lot');
  await assertSucceeds(topicBatch(as('alice'), 'alice'));
  await assertFails(topicBatch(as('alice'), 'alice'), 'second sujet aussitôt');
  await assertFails(replyBatch(as('alice'), 'alice'), 'réponse aussitôt après');
  await assertFails(deleteDoc(doc(as('alice'), 'forumThrottle', 'alice')), 'délai non effaçable');
  await assertFails(setDoc(doc(as('bob'), 'forumThrottle', 'alice'), {lastPostAt: serverTimestamp()}), 'délai d’autrui');
  await assertFails(setDoc(doc(as('carol'), 'forumThrottle', 'carol'), {lastPostAt: Timestamp.fromMillis(1)}), 'date client');
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'forumThrottle', 'alice'), {lastPostAt: Timestamp.fromMillis(Date.now() - 31000)}));
  await assertSucceeds(replyBatch(as('alice'), 'alice'), 'après 30 s');
  await assertSucceeds(getDoc(doc(as('alice'), 'forumThrottle', 'alice')));
  await assertFails(getDoc(doc(as('bob'), 'forumThrottle', 'alice')));
});
test('forum : liste des sujets visibles seulement, sauf pour un modérateur', async () => {
  await seedForum();
  await assertSucceeds(getDocs(query(collection(as('carol'), 'forum'), where('hidden', '==', false))));
  await assertFails(getDocs(collection(as('carol'), 'forum')));
  await assertSucceeds(getDocs(collection(as('modo'), 'forum')));
  await assertSucceeds(getDoc(doc(as('bob'), 'forum', 't1', 'replies', 'r2')), 'l’auteur relit son message masqué');
  await assertFails(getDoc(doc(as('carol'), 'forum', 't1', 'replies', 'r2')));
});
test('forum : réponse et compteur dans le même lot ; compteur falsifié, sujet masqué ou auteur forgé refusés', async () => {
  await seedForum();
  await assertSucceeds(replyBatch(as('bob'), 'bob'));
  await assertFails(replyBatch(as('dan'), 'dan', reply('dan'), 5));
  await assertFails(replyBatch(as('eve'), 'eve', reply('alice'), 2));
  await assertFails(addDoc(collection(as('bob'), 'forum', 't1', 'replies'), reply('bob')), 'réponse sans compteur');
  await assertFails(updateDoc(doc(as('bob'), 'forum', 't1'), {title: 'Pirate'}));
  await assertFails(updateDoc(doc(as('alice'), 'forum', 't1'), {body: 'Modifié'}));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'forum', 't1'), {hidden: true}));
  await assertFails(replyBatch(as('frank'), 'frank', reply('frank'), 2));
});
test('forum : seul un modérateur masque ; suppression par l’auteur (sujet sans réponse) ou le modérateur', async () => {
  await seedForum({replyCount: 1});
  await assertFails(updateDoc(doc(as('alice'), 'forum', 't1'), {hidden: true}));
  await assertFails(updateDoc(doc(as('bob'), 'forum', 't1', 'replies', 'r1'), {hidden: true}));
  await assertSucceeds(updateDoc(doc(as('modo'), 'forum', 't1', 'replies', 'r1'), {hidden: true}));
  await assertFails(updateDoc(doc(as('modo'), 'forum', 't1'), {hidden: true, title: 'x'}));
  await assertFails(deleteDoc(doc(as('alice'), 'forum', 't1')), 'sujet avec réponse');
  await assertFails(deleteDoc(doc(as('carol'), 'forum', 't1', 'replies', 'r1')));
  await assertSucceeds(deleteDoc(doc(as('bob'), 'forum', 't1', 'replies', 'r1')));
  await assertSucceeds(deleteDoc(doc(as('modo'), 'forum', 't1')));
});
test('forum : signalements écrits par tous, lus et classés par les modérateurs seulement ; modérateurs non inscriptibles', async () => {
  await seedForum();
  const report = (uid, extra = {}) => ({path: 'forum/t1/replies/r1', reason: 'Insulte', reporterUid: uid, createdAt: serverTimestamp(), ...extra});
  const reporter=as('carol'), ref=doc(collection(reporter,'forumReports'));
  const sendReport=target=>{ const batch=writeBatch(reporter); batch.set(doc(reporter,'forumThrottle','carol'),{lastPostAt:serverTimestamp()}); batch.set(target,report('carol')); return batch.commit(); };
  await assertSucceeds(sendReport(ref));
  await assertFails(sendReport(doc(collection(reporter,'forumReports'))));
  await assertFails(addDoc(collection(as('carol'), 'forumReports'), report('bob')));
  await assertFails(addDoc(collection(as('carol'), 'forumReports'), report('carol', {path: 'workspaces/ws1'})));
  await assertFails(getDocs(collection(as('carol'), 'forumReports')));
  await assertSucceeds(getDocs(collection(as('modo'), 'forumReports')));
  await assertFails(setDoc(doc(as('carol'), 'forumModerators', 'carol'), {since: 1}));
  await assertSucceeds(getDoc(doc(as('modo'), 'forumModerators', 'modo')));
  await assertFails(getDoc(doc(as('carol'), 'forumModerators', 'modo')));
});

// Phase 2 (11) : lieux partagés par lien (places-share-ui.js createPublicShare, partage.html en lecture REST anonyme).
const SHARE_ID = 'AbCdEfGhIjKlMnOpQrStUvWx';
const share = (uid, extra = {}) => ({v: 1, title: 'Clôtures', places: [{name: 'Portail', detail: '', lat: 46.1, lng: 4.2}], ownerUid: uid,
  createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 7 * DAY), ...extra});
test('partages publics : création par l’auteur, forme et durée contrôlées', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'publicShares', SHARE_ID), share('alice')));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'publicShares', 'ZZCdEfGhIjKlMnOpQrStUvWx'), share('alice')), 'anonyme');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'BbCdEfGhIjKlMnOpQrStUvWx'), share('alice')), 'auteur forgé');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'court'), share('bob')), 'identifiant devinable');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'CbCdEfGhIjKlMnOpQrStUvWx'), share('bob', {expiresAt: Timestamp.fromMillis(Date.now() + 40 * DAY)})), 'plus de 31 jours');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'DbCdEfGhIjKlMnOpQrStUvWx'), share('bob', {expiresAt: Timestamp.fromMillis(Date.now() - DAY)})), 'déjà expiré');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'EbCdEfGhIjKlMnOpQrStUvWx'), share('bob', {workspaceId: WS})), 'champ en plus');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'FbCdEfGhIjKlMnOpQrStUvWx'), share('bob', {places: []})), 'aucun lieu');
  await assertFails(setDoc(doc(as('bob'), 'publicShares', 'GbCdEfGhIjKlMnOpQrStUvWx'), share('bob', {createdAt: Timestamp.fromMillis(1)})), 'date client');
  await assertFails(updateDoc(doc(as('alice'), 'publicShares', SHARE_ID), {title: 'Autre'}), 'pas de modification');
});
test('partages publics : lecture par lien jusqu’à expiration, liste et arrêt par l’auteur seulement', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'publicShares', SHARE_ID), {...share('alice'), createdAt: Timestamp.now()});
    await setDoc(doc(db, 'publicShares', 'OldOldOldOldOldOldOldOld'), {...share('alice'), createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() - DAY)});
  });
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anon, 'publicShares', SHARE_ID)));
  await assertFails(getDoc(doc(anon, 'publicShares', 'OldOldOldOldOldOldOldOld')), 'expiré');
  await assertFails(getDocs(collection(anon, 'publicShares')), 'pas d’énumération anonyme');
  await assertFails(getDocs(query(collection(as('bob'), 'publicShares'), where('ownerUid', '==', 'alice'))), 'liste d’autrui');
  await assertSucceeds(getDocs(query(collection(as('alice'), 'publicShares'), where('ownerUid', '==', 'alice'))));
  await assertFails(deleteDoc(doc(as('bob'), 'publicShares', SHARE_ID)));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'publicShares', 'OldOldOldOldOldOldOldOld')), 'ménage d’un partage expiré');
  await assertSucceeds(deleteDoc(doc(as('alice'), 'publicShares', SHARE_ID)));
});

// --- Phase 3 : suggestions (soutiens, statut) et messages au support ---
async function seedIdea({hidden = false, votes} = {}) {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const data = {...topic('alice', {category: 'suggestions'}), createdAt: Timestamp.now(), lastReplyAt: Timestamp.now(), hidden};
    if (votes !== undefined) data.votes = votes;
    await setDoc(doc(db, 'forum', 'i1'), data);
    await setDoc(doc(db, 'forum', 't1'), {...topic('alice'), createdAt: Timestamp.now(), lastReplyAt: Timestamp.now()});
    await setDoc(doc(db, 'forumModerators', 'modo'), {since: 1});
  });
}
const voteBatch = (db, uid, {on = true, delta = on ? 1 : -1, topicId = 'i1', withVote = true} = {}) => {
  const b = writeBatch(db);
  if (withVote) { if (on) b.set(doc(db, 'forum', topicId, 'votes', uid), {createdAt: serverTimestamp()}); else b.delete(doc(db, 'forum', topicId, 'votes', uid)); }
  b.update(doc(db, 'forum', topicId), {votes: fs.increment(delta)});
  return b.commit();
};
test('suggestions : sujet créé dans la rubrique, un soutien par compte, compteur lié au soutien', async () => {
  await assertSucceeds(topicBatch(as('carol'), 'carol', topic('carol', {category: 'suggestions'})), 'idée proposée');
  await seedIdea();
  await assertSucceeds(voteBatch(as('bob'), 'bob'), 'premier soutien (champ absent)');
  await assertFails(voteBatch(as('bob'), 'bob'), 'deuxième soutien du même compte');
  await assertFails(voteBatch(as('carol'), 'carol', {delta: 2}), 'compteur +2');
  await assertFails(voteBatch(as('carol'), 'carol', {withVote: false}), 'compteur sans soutien');
  await assertFails(setDoc(doc(as('carol'), 'forum', 'i1', 'votes', 'bob'), {createdAt: serverTimestamp()}), 'soutien au nom d’autrui');
  await assertSucceeds(getDoc(doc(as('bob'), 'forum', 'i1', 'votes', 'bob')));
  await assertFails(getDoc(doc(as('carol'), 'forum', 'i1', 'votes', 'bob')), 'soutien d’autrui illisible');
  await assertSucceeds(voteBatch(as('bob'), 'bob', {on: false}), 'retrait du soutien');
  await assertFails(voteBatch(as('carol'), 'carol', {on: false}), 'retrait sans soutien');
  await assertFails(voteBatch(as('bob'), 'bob', {topicId: 't1'}), 'soutien hors rubrique Suggestions');
});
test('suggestions : sujet masqué non soutenable ; statut posé par un modérateur seulement', async () => {
  await seedIdea({hidden: true, votes: 3});
  await assertFails(voteBatch(as('bob'), 'bob'), 'idée masquée');
  await seedIdea({votes: 3});
  await assertFails(updateDoc(doc(as('alice'), 'forum', 'i1'), {status: 'prevu'}), 'auteur');
  await assertFails(updateDoc(doc(as('modo'), 'forum', 'i1'), {status: 'urgent'}), 'statut inconnu');
  await assertFails(updateDoc(doc(as('modo'), 'forum', 'i1'), {status: 'prevu', title: 'Autre titre'}), 'autre champ');
  await assertSucceeds(updateDoc(doc(as('modo'), 'forum', 'i1'), {status: 'prevu'}));
  await assertSucceeds(updateDoc(doc(as('modo'), 'forum', 'i1'), {status: fs.deleteField()}), 'statut retiré');
  await assertFails(updateDoc(doc(as('modo'), 'forum', 't1'), {status: 'prevu'}), 'statut hors Suggestions');
});
const support = (uid, extra = {}) => ({uid, topic: 'question', body: 'Comment importer mes parcelles ?', appVersion: '10.51.0',
  createdAt: serverTimestamp(), status: 'nouveau', ...extra});
const supportBatch = (db, uid, data = support(uid), {withThrottle = true} = {}) => {
  const b = writeBatch(db);
  if (withThrottle) throttle(b, db, uid);
  b.set(doc(collection(db, 'supportMessages')), data);
  return b.commit();
};
test('support : message d’un compte connecté, forme contrôlée, anti-spam, lecture par l’auteur et les modérateurs', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'forumModerators', 'modo'), {since: 1}));
  await assertFails(addDoc(collection(env.unauthenticatedContext().firestore(), 'supportMessages'), support('x')), 'anonyme');
  await assertFails(supportBatch(as('alice'), 'alice', support('alice'), {withThrottle: false}), 'sans délai anti-spam');
  await assertFails(supportBatch(as('alice'), 'alice', support('bob')), 'auteur forgé');
  await assertFails(supportBatch(as('alice'), 'alice', support('alice', {topic: 'pub'})), 'sujet inconnu');
  await assertFails(supportBatch(as('alice'), 'alice', support('alice', {body: 'court'})), 'message trop court');
  await assertFails(supportBatch(as('alice'), 'alice', support('alice', {status: 'resolu'})), 'statut imposé');
  await assertFails(supportBatch(as('alice'), 'alice', support('alice', {admin: true})), 'champ en plus');
  await assertSucceeds(supportBatch(as('alice'), 'alice', support('alice', {contactEmail: 'a@b.fr', device: 'iPhone'})));
  await assertFails(supportBatch(as('alice'), 'alice'), 'deuxième message dans les 30 s');
  await assertSucceeds(getDocs(query(collection(as('alice'), 'supportMessages'), where('uid', '==', 'alice'))));
  await assertFails(getDocs(query(collection(as('bob'), 'supportMessages'), where('uid', '==', 'alice'))), 'messages d’autrui');
  const list = await getDocs(collection(as('modo'), 'supportMessages'));
  await assertFails(updateDoc(doc(as('alice'), 'supportMessages', list.docs[0].id), {status: 'resolu'}), 'auteur ne change pas le statut');
  await assertSucceeds(updateDoc(doc(as('modo'), 'supportMessages', list.docs[0].id), {status: 'resolu'}));
});

// Phase 6 : forfait déclaré sur le document de l'exploitation (pricing.js isSubscription, sync.js setSubscription).
const subscription = (uid, extra = {}) => ({plan: 'team', cycle: 'monthly', startedAt: 1000, trialEndsAt: 2000, commitmentEndsAt: 3000, declaredAt: 1000, declaredBy: uid, ...extra});
test('forfait : le propriétaire le déclare, les autres non, forme contrôlée', async () => {
  await assertSucceeds(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner'), updatedAt: 5}));
  await assertFails(updateDoc(doc(as('ed', 'ed@ex.fr'), 'workspaces', WS), {subscription: subscription('ed', {plan: 'pro'})}), 'éditeur');
  await assertFails(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner', {plan: 'gratuit'})}), 'forfait inconnu');
  await assertFails(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner', {paid: true})}), 'clé en trop');
  await assertFails(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner', {trialEndsAt: 500})}), 'essai incohérent');
  await assertFails(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('ed')}), 'déclaré au nom d’un autre');
  await assertSucceeds(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner', {canceledAt: 1500}), updatedAt: 7}), 'résiliation de l’essai');
  await assertFails(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {subscription: subscription('owner', {canceledAt: 'oui'})}), 'résiliation mal formée');
  // Forfait inchangé : une autre modification passe même si declaredBy n'est plus la personne qui écrit.
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'workspaces', WS), {subscription: subscription('ancien')}));
  await assertSucceeds(updateDoc(doc(as('owner', 'owner@ex.fr'), 'workspaces', WS), {name: 'Ferme renommée', updatedAt: 6}));
});
test('forfait : une exploitation peut être créée avec un forfait valide, pas avec un faux', async () => {
  const db = as('carol', 'carol@ex.fr'), b = writeBatch(db);
  b.set(doc(db, 'workspaces', 'wsSub'), {name: 'Neuve', ownerUid: 'carol', createdAt: 1, updatedAt: 1, subscription: subscription('carol', {plan: 'free'})});
  await assertFails(b.commit());
});

// Phase 7 : lien de demande d'un client d'ETA et demandes envoyées sans compte (client-requests.js, demande.js).
const LINK = 'LkLkLkLkLkLkLkLkLkLkLkLk';
const linkData = (uid, extra = {}) => ({v: 1, workspaceId: WS, clientId: 'cli1', clientName: 'GAEC du Pré', etaName: 'Ferme',
  parcels: [{id: 'p1', name: 'Grand champ', culture: 'Blé', areaHa: 4.2, lat: 46.1, lng: 4.2}], active: true, createdBy: uid,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra});
const askData = (extra = {}) => ({v: 1, linkToken: LINK, clientId: 'cli1', clientName: 'GAEC du Pré', work: 'Semis', parcelIds: ['p1'],
  parcelNames: ['Grand champ'], place: '', lat: null, lng: null, areaHa: 4.2, wishedDate: '', urgent: false, note: '', contact: '06 00 00 00 00',
  status: 'nouvelle', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra});
const askBatch = (db, id = 'ReqReqReqReqReqReqRe', data = askData(), {throttle: withLimit = true, ws = WS} = {}) => {
  const b = writeBatch(db);
  if (withLimit) b.update(doc(db, 'clientLinks', LINK), {lastRequestAt: serverTimestamp()});
  b.set(doc(db, 'workspaces', ws, 'clientRequests', id), data);
  b.set(doc(db,'workspaces',ws,'clientRequestStatus',id),{status:'nouvelle',plannedDate:'',updatedAt:serverTimestamp()});
  return b.commit();
};
const seedLink = (extra = {}) => env.withSecurityRulesDisabled(async ctx => {
  await setDoc(doc(ctx.firestore(), 'clientLinks', LINK), {...linkData('owner'), createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...extra});
});
test('liens de demande : créés, modifiés et arrêtés par l’ETA seulement, lisibles par le jeton', async () => {
  await assertSucceeds(setDoc(doc(as('owner'), 'clientLinks', LINK), linkData('owner')));
  await assertSucceeds(setDoc(doc(as('ed'), 'clientLinks', 'EdEdEdEdEdEdEdEdEdEdEdEd'), linkData('ed')));
  await assertFails(setDoc(doc(as('vw'), 'clientLinks', 'VwVwVwVwVwVwVwVwVwVwVwVw'), linkData('vw')), 'lecteur');
  await assertFails(setDoc(doc(as('op'), 'clientLinks', 'OpOpOpOpOpOpOpOpOpOpOpOp'), linkData('op')), 'chauffeur');
  await assertFails(setDoc(doc(as('guest'), 'clientLinks', 'GuGuGuGuGuGuGuGuGuGuGuGu'), linkData('guest')), 'non membre');
  await assertFails(setDoc(doc(as('owner'), 'clientLinks', 'court'), linkData('owner')), 'jeton devinable');
  await assertFails(setDoc(doc(as('owner'), 'clientLinks', 'XxXxXxXxXxXxXxXxXxXxXxXx'), linkData('owner', {admin: true})), 'champ en plus');
  await assertFails(setDoc(doc(as('owner'), 'clientLinks', 'YyYyYyYyYyYyYyYyYyYyYyYy'), linkData('owner', {lastRequestAt: serverTimestamp()})), 'limite posée d’avance');
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anon, 'clientLinks', LINK)));
  await assertFails(getDocs(collection(anon, 'clientLinks')), 'liste interdite');
  await assertSucceeds(updateDoc(doc(as('mg'), 'clientLinks', LINK), {parcels: [], updatedAt: serverTimestamp()}));
  await assertFails(updateDoc(doc(as('mg'), 'clientLinks', LINK), {workspaceId: 'autre', updatedAt: serverTimestamp()}), 'autre exploitation');
  await assertFails(updateDoc(doc(anon, 'clientLinks', LINK), {active: true}), 'anonyme réactive');
  await assertSucceeds(updateDoc(doc(as('owner'), 'clientLinks', LINK), {active: false, updatedAt: serverTimestamp()}));
  await assertFails(getDoc(doc(anon,'clientLinks',LINK)));
  await seedLink({createdAt:Timestamp.fromMillis(Date.now()-32*DAY)});
  await assertFails(getDoc(doc(anon,'clientLinks',LINK)));
  await assertFails(deleteDoc(doc(anon, 'clientLinks', LINK)));
  await assertSucceeds(deleteDoc(doc(as('owner'), 'clientLinks', LINK)));
});
test('demandes clients : envoi sans compte par un lien actif, une fois toutes les 20 s', async () => {
  await seedLink();
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR0', askData(), {throttle: false}), 'sans limite d’envoi');
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR1', askData({clientId: 'cli2'})), 'autre client');
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR2', askData({status: 'planifiee'})), 'statut forgé');
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR3', askData({secret: 1})), 'champ en plus');
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR4', askData(), {ws: 'ws2'}), 'autre exploitation');
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR5', askData({note: 'x'.repeat(1001)})), 'note trop longue');
  await assertSucceeds(askBatch(anon));
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR6'), 'second envoi dans les 20 s');
  await env.withSecurityRulesDisabled(async ctx => { await updateDoc(doc(ctx.firestore(), 'clientLinks', LINK), {lastRequestAt: Timestamp.fromMillis(Date.now() - 60000)}); });
  await assertSucceeds(askBatch(anon, 'ReqReqReqReqReqReqR7'));
  // 10.61.2 : parcelles PAC touchées sur la carte (champ facultatif, 1 à 10 entrées).
  const pac = {rpgId: '12345', year: 2024, culture: 'Blé', code: 'BTH', group: '1', commune: 'Bourg', areaHa: 3.2, geometry: '{"type":"Polygon","coordinates":[]}'};
  const unlock = () => env.withSecurityRulesDisabled(async ctx => { await updateDoc(doc(ctx.firestore(), 'clientLinks', LINK), {lastRequestAt: Timestamp.fromMillis(Date.now() - 60000)}); });
  await unlock(); await assertFails(askBatch(anon, 'ReqReqReqReqReqReqP1', askData({rpgParcels: []})), 'liste PAC vide');
  await unlock(); await assertFails(askBatch(anon, 'ReqReqReqReqReqReqP2', askData({rpgParcels: Array(11).fill(pac)})), 'plus de 10 parcelles PAC');
  await unlock(); await assertSucceeds(askBatch(anon, 'ReqReqReqReqReqReqP3', askData({parcelIds: [], parcelNames: [], rpgParcels: [pac]})));
  await seedLink({active: false});
  await assertFails(askBatch(anon, 'ReqReqReqReqReqReqR8'), 'lien arrêté');
});
test('demandes clients : lecture par identifiant, liste par les membres, traitement par l’ETA, annulation par le client', async () => {
  await seedLink();
  const anon = env.unauthenticatedContext().firestore(), id = 'ReqReqReqReqReqReqRe';
  await assertSucceeds(askBatch(anon, id));
  const ref = db => doc(db, 'workspaces', WS, 'clientRequests', id);
  const publicRef=db=>doc(db,'workspaces',WS,'clientRequestStatus',id);
  await assertFails(getDoc(ref(anon)));
  const receipt=(await assertSucceeds(getDoc(publicRef(anon)))).data();
  assert.deepEqual(Object.keys(receipt).sort(),['plannedDate','status','updatedAt']);
  await assertFails(getDocs(collection(anon,'workspaces',WS,'clientRequestStatus')));
  await assertFails(getDocs(collection(anon, 'workspaces', WS, 'clientRequests')), 'liste anonyme');
  await assertFails(getDocs(collection(as('guest'), 'workspaces', WS, 'clientRequests')), 'liste non membre');
  await assertFails(getDocs(collection(as('vw'), 'workspaces', WS, 'clientRequests')));
  await assertSucceeds(getDocs(collection(as('ed'), 'workspaces', WS, 'clientRequests')));
  await assertFails(updateDoc(ref(as('vw')), {status: 'vue', handledBy: 'vw', updatedAt: serverTimestamp()}), 'lecteur');
  await assertFails(updateDoc(ref(as('ed')), {work: 'Labour', handledBy: 'ed', updatedAt: serverTimestamp()}), 'saisie du client');
  await assertFails(updateDoc(ref(as('ed')), {status: 'vue', handledBy: 'owner', updatedAt: serverTimestamp()}), 'auteur forgé');
  const updatePair=(db,values)=>{
    const stamp=serverTimestamp(), b=writeBatch(db);
    b.update(ref(db),{...values,updatedAt:stamp});
    b.set(publicRef(db),{status:values.status,plannedDate:values.status==='planifiee'?values.plannedDate:'',updatedAt:stamp});
    return b.commit();
  };
  await assertSucceeds(updatePair(as('ed'),{status:'vue',handledBy:'ed'}));
  await assertFails(updateDoc(ref(anon), {status: 'terminee', updatedAt: serverTimestamp()}), 'client termine');
  await assertSucceeds(updatePair(anon,{status:'annulee'}));
  await assertFails(updateDoc(ref(anon), {status: 'annulee', updatedAt: serverTimestamp()}), 'déjà annulée');
  await assertFails(updatePair(as('owner'),{status:'planifiee',plannedDate:'2026-12-20',workId:'w1',etaNote:'Mardi',handledBy:'owner'}),'une annulation ne peut pas être effacée par planification');
  await assertFails(updateDoc(ref(anon), {status: 'annulee', updatedAt: serverTimestamp()}), 'déjà planifiée');
  await assertFails(deleteDoc(ref(as('ed'))), 'collaborateur');
  await assertSucceeds(deleteDoc(ref(as('mg'))));
});
test('reçus historiques : gestion seule, création exacte et non destructive, échéance et révocation inchangées', async () => {
  await seedLink();
  const id='Historique1Historique1', stale='Historique2Historique2', now=Timestamp.now();
  const priv=(db,key)=>doc(db,'workspaces',WS,'clientRequests',key);
  const pub=(db,key)=>doc(db,'workspaces',WS,'clientRequestStatus',key);
  const anon=anonDb(), owner=ownerDb(), ed=as('ed','ed@ex.fr');
  const data=askData({createdAt:now,updatedAt:now,status:'planifiee',plannedDate:'2026-12-23'});
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(priv(ctx.firestore(),id),data);
    await setDoc(priv(ctx.firestore(),stale),{...data,createdAt:Timestamp.fromMillis(Date.now()-32*DAY)});
  });
  const restore = {status:'planifiee',plannedDate:'2026-12-23',updatedAt:serverTimestamp()};
  await assertSucceeds(getDoc(pub(owner,id)));
  await assertFails(setDoc(pub(anon,id),restore));
  await assertFails(setDoc(pub(ed,id),restore));
  await assertFails(setDoc(pub(owner,stale),restore));
  await assertFails(setDoc(pub(owner,id),{...restore,plannedDate:'2026-12-24'}));
  await assertFails(setDoc(pub(owner,id),{...restore,note:'Privé'}));
  await assertSucceeds(setDoc(pub(owner,id),restore));
  const record=await assertSucceeds(getDoc(pub(anon,id)));
  assert.deepEqual(Object.keys(record.data()).sort(),['plannedDate','status','updatedAt']);
  await assertFails(setDoc(pub(owner,id),restore),'le reçu n’est pas écrasé par une nouvelle restauration');
  await assertFails(getDoc(priv(anon,id)));
  assert.deepEqual((await getDoc(priv(owner,id))).data(),data);
  await seedLink({active:false});
  await assertFails(getDoc(pub(anon,id)));
});

// Le lot REST exact de demande.js (transform + updateTransforms REQUEST_TIME), envoyé sans jeton à l'émulateur.
test('demandes clients : le lot REST de la page publique passe, puis l’annulation REST', async () => {
  const cr = await import(pathToFileURL(path.join(root, 'client-requests.js')).href);
  await seedLink();
  const host = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const post = body => fetch(`http://${host}/v1/${cr.restBase('demo-parcelles')}:commit`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const link = {clientId: 'cli1', clientName: 'GAEC du Pré', parcels: [{id: 'p1', name: 'Grand champ', areaHa: 4.2}]};
  const {ok, doc: data} = cr.buildRequest({work: 'Semis', parcelIds: ['p1'], lat: 46.1, lng: 4.2, urgent: true}, link, {token: LINK, today: '2026-01-01'});
  assert.ok(ok);
  const id = cr.newRequestId();
  const sent = await post(cr.requestCommit('demo-parcelles', {token: LINK, workspaceId: WS, id, doc: data}));
  assert.equal(sent.status, 200, await sent.text());
  const again = await post(cr.requestCommit('demo-parcelles', {token: LINK, workspaceId: WS, id: cr.newRequestId(), doc: data}));
  assert.equal(again.status, 403, 'deuxième envoi dans les 20 s');
  const read = await fetch(`http://${host}/v1/${cr.restBase('demo-parcelles')}/workspaces/${WS}/clientRequestStatus/${id}`);
  assert.equal(read.status, 200);
  const r = cr.fromRestDoc(await read.json());
  assert.equal(r.status, 'nouvelle'); assert.equal(r.urgent, undefined); assert.equal(r.contact, undefined); assert.ok(r.updatedAt > 0);
  const cancelled = await post(cr.cancelCommit('demo-parcelles', {workspaceId: WS, id}));
  assert.equal(cancelled.status, 200, await cancelled.text());
});

// --- Phase 9 (10.57) : espace gérant (admin.html, admins/{uid} créé à la main) ---
test('gérant : lit les exploitations et leurs membres, jamais leurs données ; personne ne se nomme gérant', async () => {
  const {collectionGroup} = fs;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'workspaces', 'ws2'), {name: 'Autre', ownerUid: 'zed', createdAt: 1, updatedAt: 1});
    await setDoc(doc(db, 'workspaces', 'ws2', 'members', 'zed'), {uid: 'zed', email: 'zed@ex.fr', role: 'owner', joinedAt: 1});
    await setDoc(doc(db, 'workspaces', WS, 'data', 'p1'), {entityType: 'parcel', payload: {}});
  });
  await assertSucceeds(getDoc(doc(as('boss'), 'admins', 'boss')));
  await assertFails(getDoc(doc(as('carol'), 'admins', 'boss')), 'liste des gérants illisible');
  await assertFails(setDoc(doc(as('carol'), 'admins', 'carol'), {since: 1}), 'se nommer gérant');
  await assertFails(setDoc(doc(as('boss'), 'admins', 'carol'), {since: 1}), 'un gérant n’en nomme pas d’autre');
  await assertSucceeds(getDocs(collection(as('boss'), 'workspaces')));
  await assertSucceeds(getDocs(collectionGroup(as('boss'), 'members')));
  await assertFails(getDocs(collection(as('carol'), 'workspaces')), 'non-gérant : pas de liste');
  await assertFails(getDocs(collectionGroup(as('owner'), 'members')), 'propriétaire : pas les membres des autres');
  await assertFails(getDoc(doc(as('boss'), 'workspaces', WS, 'data', 'p1')), 'données agricoles fermées au gérant');
  await assertFails(getDocs(collection(as('boss'), 'workspaces', WS, 'data')), 'idem en liste');
  await assertFails(updateDoc(doc(as('boss'), 'workspaces', WS), {name: 'Piraté'}), 'gérant : lecture seule');
  await assertFails(updateDoc(doc(as('boss'), 'workspaces', WS, 'members', 'ed'), {role: 'owner'}), 'gérant : pas de changement de rôle');
  // Membre d'une exploitation : sa propre lecture reste permise par la règle de l'exploitation.
  await assertSucceeds(getDoc(doc(as('ed', 'ed@ex.fr'), 'workspaces', WS, 'members', 'owner')));
});

test('gérant : messages du support lus, statut changé et réponse enregistrée (date serveur, auteur = lui)', async () => {
  const {orderBy, limit} = fs;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'forumModerators', 'modo'), {since: 1});
    await setDoc(doc(db, 'supportMessages', 'msg1'), {uid: 'alice', topic: 'question', body: 'Comment importer mes parcelles ?', appVersion: '10.56.0', createdAt: Timestamp.now(), status: 'nouveau'});
  });
  await assertSucceeds(getDocs(query(collection(as('boss'), 'supportMessages'), orderBy('createdAt', 'desc'), limit(500))));
  await assertFails(getDocs(collection(as('carol'), 'supportMessages')), 'autre compte');
  const reply = (uid, extra = {}) => ({status: 'resolu', reply: 'Menu Parcelles › Importer.', repliedAt: serverTimestamp(), repliedBy: uid, ...extra});
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('alice')), 'auteur de la réponse usurpé');
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss', {repliedAt: Timestamp.fromMillis(1)})), 'date client');
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss', {reply: ''})), 'réponse vide');
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss', {reply: 'x'.repeat(4001)})), 'réponse trop longue');
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss', {body: 'réécrit'})), 'message de l’auteur intouchable');
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss', {status: 'ferme'})), 'statut inconnu');
  await assertFails(updateDoc(doc(as('modo'), 'supportMessages', 'msg1'), reply('modo')), 'modérateur : statut seulement');
  await assertFails(updateDoc(doc(as('alice'), 'supportMessages', 'msg1'), reply('alice')), 'auteur : pas de réponse à soi-même');
  await assertSucceeds(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), {status: 'en-cours'}));
  await assertSucceeds(updateDoc(doc(as('boss'), 'supportMessages', 'msg1'), reply('boss')));
  const mine = await assertSucceeds(getDoc(doc(as('alice'), 'supportMessages', 'msg1')));
  assert.equal(mine.data().reply, 'Menu Parcelles › Importer.');
  await assertSucceeds(updateDoc(doc(as('modo'), 'supportMessages', 'msg1'), {status: 'en-cours'}), 'modérateur : statut toujours possible');
});

// --- 10.57.1 : fiche de compte profiles/{uid} (account-presence.js) ---
test('fiche de compte : écrite par son titulaire (forme contrôlée, date serveur, sa propre adresse), lue par lui et le gérant', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'admins', 'boss'), {since: 1}));
  const alice = () => as('alice', 'Alice@Ex.fr');
  const profile = (extra = {}) => ({email: 'alice@ex.fr', displayName: 'Alice', createdAt: 1, lastSeenAt: serverTimestamp(), appVersion: '2026.12.09-v10.57.1',
    usage: {local: {parcels: 3, hectares: 12.5, at: 1}}, localSubscription: {plan: 'solo', cycle: 'monthly', startedAt: 1000, trialEndsAt: 2000, commitmentEndsAt: 3000, declaredAt: 1000}, ...extra});
  await assertSucceeds(setDoc(doc(alice(), 'profiles', 'alice'), profile(), {merge: true}));
  await assertSucceeds(setDoc(doc(alice(), 'profiles', 'alice'), {lastSeenAt: serverTimestamp(), appVersion: 'x', usage: {ws1: {parcels: 1, hectares: 2, at: 3}}}, {merge: true}), 'mise à jour fusionnée');
  await assertFails(setDoc(doc(alice(), 'profiles', 'bob'), profile()), 'fiche d’un autre');
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({email: 'boss@ex.fr'})), 'adresse d’un autre');
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({lastSeenAt: Timestamp.fromMillis(1)})), 'date client');
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({admin: true})), 'champ en plus');
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({localSubscription: {plan: 'gratuit', cycle: 'monthly', startedAt: 1, trialEndsAt: 2, commitmentEndsAt: 3}})), 'forfait inconnu');
  await assertSucceeds(setDoc(doc(alice(), 'profiles', 'alice'), profile({localSubscription: null})), 'pas de forfait local');
  await assertSucceeds(getDoc(doc(alice(), 'profiles', 'alice')));
  await assertFails(getDoc(doc(as('carol'), 'profiles', 'alice')), 'autre compte');
  await assertSucceeds(getDocs(collection(as('boss'), 'profiles')), 'le gérant liste les fiches');
  await assertFails(getDocs(collection(as('carol'), 'profiles')));
  await assertFails(setDoc(doc(as('boss'), 'profiles', 'alice'), profile()), 'le gérant n’écrit pas la fiche d’un autre');
});

// --- 10.57.2 : conversation du support, notes, journal, forfait corrigé par le gérant, gérant modérateur ---
test('conversation du support : gérant et auteur écrivent chacun dans le même lot que le message ; personne d’autre', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'supportMessages', 'msg1'), {uid: 'alice', topic: 'question', body: 'Comment importer mes parcelles ?', appVersion: '10.57.1', createdAt: Timestamp.now(), status: 'nouveau'});
  });
  const adminReply = (db, uid, {withParent = true, by = 'admin'} = {}) => {
    const b = writeBatch(db), ref = doc(db, 'supportMessages', 'msg1');
    if (withParent) b.update(ref, {reply: 'Menu Importer.', repliedAt: serverTimestamp(), repliedBy: uid, status: 'en-cours'});
    b.set(doc(collection(ref, 'thread')), {by, uid, body: 'Menu Importer.', createdAt: serverTimestamp()});
    return b.commit();
  };
  await assertFails(adminReply(as('boss'), 'boss', {withParent: false}), 'échange sans mise à jour du message');
  await assertFails(adminReply(as('carol'), 'carol'), 'non-gérant');
  await assertSucceeds(adminReply(as('boss'), 'boss'));
  const followUp = (db, uid, {withThrottle = true, by = 'user'} = {}) => {
    const b = writeBatch(db), ref = doc(db, 'supportMessages', 'msg1');
    if (withThrottle) b.set(doc(db, 'forumThrottle', uid), {lastPostAt: serverTimestamp()});
    b.set(doc(collection(ref, 'thread')), {by, uid, body: 'Toujours bloqué.', createdAt: serverTimestamp()});
    b.update(ref, {status: 'nouveau', followUpAt: serverTimestamp()});
    return b.commit();
  };
  await assertFails(followUp(as('alice'), 'alice', {withThrottle: false}), 'sans délai anti-spam');
  await assertFails(followUp(as('alice'), 'alice', {by: 'admin'}), 'se faire passer pour le gérant');
  await assertFails(followUp(as('bob'), 'bob'), 'message d’un autre');
  await assertSucceeds(followUp(as('alice'), 'alice'));
  await assertFails(updateDoc(doc(as('alice'), 'supportMessages', 'msg1'), {status: 'resolu', followUpAt: serverTimestamp()}), 'l’auteur ne clôt pas');
  await assertSucceeds(getDocs(collection(as('alice'), 'supportMessages', 'msg1', 'thread')));
  await assertFails(getDocs(collection(as('bob'), 'supportMessages', 'msg1', 'thread')), 'conversation d’autrui');
  const {collectionGroup} = fs;
  await assertSucceeds(getDocs(collectionGroup(as('boss'), 'thread')));
  await assertFails(getDocs(collectionGroup(as('alice'), 'thread')));
  const entries = await getDocs(collection(as('boss'), 'supportMessages', 'msg1', 'thread'));
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg1', 'thread', entries.docs[0].id), {body: 'réécrit'}), 'échange jamais modifié');
});

test('notes internes et journal : réservés au gérant, journal ni modifié ni effacé', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'admins', 'boss'), {since: 1}));
  const note = uid => ({note: 'Client prioritaire', updatedAt: serverTimestamp(), updatedBy: uid});
  await assertSucceeds(setDoc(doc(as('boss'), 'supportNotes', 'msg1'), note('boss')));
  await assertFails(setDoc(doc(as('boss'), 'supportNotes', 'msg2'), note('autre')), 'auteur forgé');
  await assertFails(getDoc(doc(as('alice'), 'supportNotes', 'msg1')), 'l’auteur du message ne lit pas la note');
  const entry = uid => ({at: serverTimestamp(), by: uid, action: 'offer-month', target: 'workspaces/ws1', label: 'Ferme', detail: ''});
  await assertSucceeds(setDoc(doc(as('boss'), 'adminLog', 'l1'), entry('boss')));
  await assertFails(setDoc(doc(as('carol'), 'adminLog', 'l2'), entry('carol')), 'non-gérant');
  await assertFails(setDoc(doc(as('boss'), 'adminLog', 'l3'), {...entry('boss'), at: Timestamp.fromMillis(1)}), 'date client');
  await assertFails(updateDoc(doc(as('boss'), 'adminLog', 'l1'), {detail: 'effacé'}), 'journal non modifiable');
  await assertFails(deleteDoc(doc(as('boss'), 'adminLog', 'l1')), 'journal non effaçable');
  await assertSucceeds(getDocs(collection(as('boss'), 'adminLog')));
});

test('gérant : corrige le forfait d’une exploitation (forme contrôlée), rien d’autre ; modère le forum', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'forum', 'f1'), {title: 'Vends tracteur', body: 'Pub', category: 'divers', authorUid: 'x', authorName: 'Promo', createdAt: 1, lastReplyAt: 1, replyCount: 0, hidden: false, charter: 1});
    await setDoc(doc(db, 'forum', 's1'), {title: 'Météo', body: '15 jours', category: 'suggestions', authorUid: 'x', authorName: 'Ana', createdAt: 1, lastReplyAt: 1, replyCount: 0, hidden: false, charter: 1});
    await setDoc(doc(db, 'forumReports', 'r1'), {path: 'forum/f1', reason: 'spam', reporterUid: 'y', createdAt: 1});
  });
  const s = (extra = {}) => ({plan: 'pro', cycle: 'annual', startedAt: 1000, trialEndsAt: 2000, commitmentEndsAt: 3000, declaredAt: 5, declaredBy: 'boss', ...extra});
  await assertSucceeds(updateDoc(doc(as('boss'), 'workspaces', WS), {subscription: s(), updatedAt: 9}));
  await assertFails(updateDoc(doc(as('boss'), 'workspaces', WS), {subscription: s(), name: 'Autre'}), 'autre champ');
  await assertFails(updateDoc(doc(as('boss'), 'workspaces', WS), {subscription: s({plan: 'gratuit'})}), 'forfait inconnu');
  await assertFails(updateDoc(doc(as('boss'), 'workspaces', WS), {subscription: s({declaredBy: 'owner'})}), 'au nom d’un autre');
  await assertFails(updateDoc(doc(as('carol'), 'workspaces', WS), {subscription: s({declaredBy: 'carol'})}), 'non-gérant');
  await assertSucceeds(updateDoc(doc(as('boss'), 'forum', 'f1'), {hidden: true}), 'masquer');
  await assertSucceeds(updateDoc(doc(as('boss'), 'forum', 's1'), {status: 'prevu'}), 'statut de suggestion');
  await assertSucceeds(getDocs(collection(as('boss'), 'forumReports')));
  await assertSucceeds(deleteDoc(doc(as('boss'), 'forumReports', 'r1')), 'classer');
  await assertSucceeds(deleteDoc(doc(as('boss'), 'forum', 'f1')), 'supprimer');
  await assertFails(updateDoc(doc(as('carol'), 'forum', 's1'), {status: 'fait'}), 'non-modérateur');
});

// --- 10.58.0 : première réponse datée une fois, réponses types, temps réel des nouveaux messages ---
test('gérant 10.58.0 : firstRepliedAt posé une seule fois à l’heure du serveur ; réponses types réservées ; requête « nouveau »', async () => {
  const {orderBy, limit, startAfter} = fs;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'supportMessages', 'msg9'), {uid: 'alice', topic: 'question', body: 'Comment importer mes parcelles ?', appVersion: '10.58.0', createdAt: Timestamp.now(), status: 'nouveau'});
  });
  const respond = extra => ({status: 'en-cours', reply: 'Je regarde.', repliedAt: serverTimestamp(), repliedBy: 'boss', ...extra});
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg9'), respond({firstRepliedAt: Timestamp.fromMillis(1)})), 'date client');
  await assertSucceeds(updateDoc(doc(as('boss'), 'supportMessages', 'msg9'), respond({firstRepliedAt: serverTimestamp()})));
  await assertFails(updateDoc(doc(as('boss'), 'supportMessages', 'msg9'), respond({firstRepliedAt: serverTimestamp()})), 'jamais redatée');
  await assertSucceeds(updateDoc(doc(as('boss'), 'supportMessages', 'msg9'), respond()), 'réponse suivante sans y toucher');
  await assertSucceeds(getDocs(query(collection(as('boss'), 'supportMessages'), where('status', '==', 'nouveau'))));
  await assertSucceeds(getDocs(query(collection(as('boss'), 'supportMessages'), orderBy('createdAt', 'desc'), startAfter(Timestamp.now()), limit(100))));
  await assertFails(getDocs(query(collection(as('carol'), 'supportMessages'), where('status', '==', 'nouveau'))), 'autre compte');
  const tpl = extra => ({title: 'Merci', body: 'Bonjour {nom}, merci.', updatedAt: serverTimestamp(), updatedBy: 'boss', ...extra});
  await assertSucceeds(setDoc(doc(as('boss'), 'adminTemplates', 't1'), tpl()));
  await assertFails(setDoc(doc(as('boss'), 'adminTemplates', 't2'), tpl({title: ''})), 'titre vide');
  await assertFails(setDoc(doc(as('boss'), 'adminTemplates', 't2'), tpl({title: 'x'.repeat(81)})), 'titre trop long');
  await assertFails(setDoc(doc(as('boss'), 'adminTemplates', 't2'), tpl({updatedBy: 'alice'})), 'auteur usurpé');
  await assertFails(setDoc(doc(as('boss'), 'adminTemplates', 't2'), tpl({extra: 1})), 'champ en plus');
  await assertFails(setDoc(doc(as('carol'), 'adminTemplates', 't2'), tpl({updatedBy: 'carol'})), 'pas gérant');
  await assertFails(getDocs(collection(as('carol'), 'adminTemplates')), 'lecture réservée');
  await assertSucceeds(getDocs(collection(as('boss'), 'adminTemplates')));
  await assertSucceeds(deleteDoc(doc(as('boss'), 'adminTemplates', 't1')));
});

// --- 10.58.1 : annonces publiques, étiquettes, demande RGPD, fonctions utilisées dans la fiche de compte ---
test('gérant 10.58.1 : annonces lues par tous, écrites par le gérant ; étiquettes réservées ; demande RGPD ; features', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'admins', 'boss'), {since: 1}));
  const now = Date.now();
  const ann = extra => ({title: 'Maintenance', body: 'Coupure dimanche.', audience: 'all', level: 'info', startsAt: now, endsAt: now + 86400000,
    createdAt: serverTimestamp(), createdBy: 'boss', ...extra});
  await assertSucceeds(setDoc(doc(as('boss'), 'announcements', 'a1'), ann()));
  await assertFails(setDoc(doc(as('carol'), 'announcements', 'a2'), ann({createdBy: 'carol'})), 'pas gérant');
  await assertFails(setDoc(doc(as('boss'), 'announcements', 'a2'), ann({audience: 'vip'})), 'public inconnu');
  await assertFails(setDoc(doc(as('boss'), 'announcements', 'a2'), ann({endsAt: now + 91 * 86400000})), 'plus de 90 jours');
  await assertFails(setDoc(doc(as('boss'), 'announcements', 'a2'), ann({endsAt: now})), 'fin avant début');
  await assertFails(setDoc(doc(as('boss'), 'announcements', 'a2'), ann({body: 'x'.repeat(601)})), 'texte trop long');
  await assertFails(setDoc(doc(as('boss'), 'announcements', 'a2'), ann({createdAt: Timestamp.fromMillis(1)})), 'date client');
  await assertSucceeds(getDocs(collection(env.unauthenticatedContext().firestore(), 'announcements')), 'lecture sans compte');
  await assertSucceeds(updateDoc(doc(as('boss'), 'announcements', 'a1'), {stoppedAt: now}));
  await assertFails(updateDoc(doc(as('carol'), 'announcements', 'a1'), {stoppedAt: now}), 'arrêt par un autre');
  await assertSucceeds(deleteDoc(doc(as('boss'), 'announcements', 'a1')));
  const tags = extra => ({tags: ['bêta'], updatedAt: serverTimestamp(), updatedBy: 'boss', ...extra});
  await assertSucceeds(setDoc(doc(as('boss'), 'clientTags', 'local-alice'), tags()));
  await assertFails(setDoc(doc(as('boss'), 'clientTags', 'w1'), tags({tags: Array.from({length: 11}, (_, i) => `t${i}`)})), '11 étiquettes');
  await assertFails(setDoc(doc(as('boss'), 'clientTags', 'w1'), tags({tags: 'bêta'})), 'pas une liste');
  await assertFails(setDoc(doc(as('carol'), 'clientTags', 'w1'), tags({updatedBy: 'carol'})), 'pas gérant');
  await assertFails(getDocs(collection(as('carol'), 'clientTags')), 'lecture réservée');
  const msg = extra => ({uid: 'dana', topic: 'compte', body: 'Merci de supprimer mon compte.', appVersion: '10.58.1', createdAt: serverTimestamp(), status: 'nouveau', ...extra});
  const send = async data => { const db = as('dana'), b = writeBatch(db); b.set(doc(db, 'forumThrottle', 'dana'), {lastPostAt: serverTimestamp()}); b.set(doc(collection(db, 'supportMessages')), data); return b.commit(); };
  await assertFails(send(msg({topic: 'question', request: 'suppression'})), 'RGPD hors « Mon compte »');
  await assertFails(send(msg({request: 'tout'})), 'demande inconnue');
  await assertSucceeds(send(msg({request: 'suppression'})));
  const alice = () => as('alice', 'alice@ex.fr');
  const profile = extra => ({email: 'alice@ex.fr', lastSeenAt: serverTimestamp(), appVersion: '2026.12.09-v10.58.1', ...extra});
  await assertSucceeds(setDoc(doc(alice(), 'profiles', 'alice'), profile({features: {interventions: 3}}), {merge: true}));
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({features: 'beaucoup'})), 'features : une carte');
  await assertFails(setDoc(doc(alice(), 'profiles', 'alice'), profile({features: Object.fromEntries(Array.from({length: 31}, (_, i) => [`k${i}`, 1]))})), '31 clés');
});

// --- 10.58.2 : aide à distance avec accord (supportAccess), données lues et corrigées par le gérant pendant 24 h ---
test('aide à distance : accord du propriétaire, 24 h au plus ; gérant lit et corrige les fiches, commande à l’heure du serveur ; rien après l’arrêt', async () => {
  const AIDE_WS = 'wsAide';
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'boss'), {since: 1});
    await setDoc(doc(db, 'workspaces', AIDE_WS), {ownerUid: 'olga', name: 'Ferme Olga'});
    await setDoc(doc(db, 'workspaces', AIDE_WS, 'members', 'olga'), {role: 'owner'});
    await setDoc(doc(db, 'workspaces', AIDE_WS, 'members', 'ed'), {role: 'editor'});
    await setDoc(doc(db, 'workspaces', AIDE_WS, 'data', 'parcelles__p1'), {entityType: 'parcelles', entityId: 'p1', payload: {id: 'p1', name: 'Champ'}, version: 1, updatedAt: 1, modifiedBy: 'olga'});
  });
  const now = Date.now();
  const grant = extra => ({uid: 'olga', workspaceId: AIDE_WS, farmName: 'Ferme Olga', grantedAt: serverTimestamp(), expiresAt: now + 23 * 3600000, diagnostic: {build: 'x'}, copy: false, ...extra});
  const entity = (by, extra = {}) => ({entityType: 'parcelles', entityId: 'p1', payload: {id: 'p1', name: 'Champ corrigé'}, payloadEncoding: 'nested-arrays-v1', version: 2, updatedAt: now,
    deletedAt: null, modifiedBy: by, modifiedEmail: `${by}@ex.fr`, deviceId: 'support', build: 'b', schemaVersion: 18, action: 'support-edit', serverUpdatedAt: serverTimestamp(), ...extra});
  await assertFails(getDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'sans accord : jamais les données');
  await assertFails(setDoc(doc(as('ed'), 'supportAccess', AIDE_WS), grant({uid: 'ed'})), 'un collaborateur n’ouvre pas l’accès');
  await assertFails(setDoc(doc(as('olga'), 'supportAccess', AIDE_WS), grant({expiresAt: now + 30 * 3600000})), 'plus de 24 h');
  await assertFails(setDoc(doc(as('olga'), 'supportAccess', AIDE_WS), grant({copy: true})), 'pas de copie pour le cloud');
  await assertFails(setDoc(doc(as('olga'), 'supportAccess', 'autreWs'), grant()), 'identifiant = exploitation');
  await assertFails(setDoc(doc(as('olga'), 'supportAccess', AIDE_WS), grant({command: {type: 'reload'}})), 'champ en plus');
  await assertSucceeds(setDoc(doc(as('olga'), 'supportAccess', AIDE_WS), grant()));
  await assertSucceeds(getDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'accord : lecture');
  const boss=as('boss','boss@ex.fr');
  await assertFails(getDocs(collection(boss,'workspaces',AIDE_WS,'data')),'aide limitée aux entités agronomiques');
  await assertSucceeds(getDocs(query(collection(boss,'workspaces',AIDE_WS,'data'),where('entityType','in',['parcelles','interventions']))),'liste ciblée');
  const audit=doc(collection(boss,'adminLog')), patch=writeBatch(boss);
  patch.set(doc(boss,'workspaces',AIDE_WS,'data','parcelles__p1'),entity('boss',{payload:{id:'p1',name:'Champ',nom:'Champ corrigé'},action:'support-edit',supportAuditId:audit.id}));
  patch.set(audit,{at:serverTimestamp(),by:'boss',action:'remote-edit',target:`workspaces/${AIDE_WS}/data/parcelles__p1`,label:'Correction',detail:'nom'});
  await assertSucceeds(patch.commit(),'accord : correction bornée et journalisée');
  await assertFails(setDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1'), entity('olga')), 'auteur usurpé');
  await assertFails(deleteDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'jamais de suppression du document');
  await assertFails(getDoc(doc(as('carol'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'autre compte');
  const cmd = extra => ({command: {type: 'resync', at: serverTimestamp(), by: 'boss', ...extra}});
  await assertSucceeds(updateDoc(doc(as('boss'), 'supportAccess', AIDE_WS), cmd()));
  await assertFails(updateDoc(doc(as('boss'), 'supportAccess', AIDE_WS), cmd({type: 'wipe'})), 'commande inconnue');
  await assertFails(updateDoc(doc(as('boss'), 'supportAccess', AIDE_WS), {expiresAt: now + 48 * 3600000}), 'le gérant ne prolonge pas');
  await assertFails(updateDoc(doc(as('carol'), 'supportAccess', AIDE_WS), cmd({by: 'carol'})), 'pas gérant');
  await assertSucceeds(updateDoc(doc(as('olga'), 'supportAccess', AIDE_WS), {commandDoneAt: serverTimestamp(), diagnostic: {build: 'y'}}), 'l’appli répond');
  await assertFails(updateDoc(doc(as('olga'), 'supportAccess', AIDE_WS), {expiresAt: now + 48 * 3600000}), 'l’utilisateur ne prolonge pas non plus');
  await assertSucceeds(deleteDoc(doc(as('olga'), 'supportAccess', AIDE_WS)), 'arrêt par l’utilisateur');
  await assertFails(getDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'arrêté : plus d’accès');
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'supportAccess', AIDE_WS), {uid: 'olga', workspaceId: AIDE_WS, expiresAt: now - 1000}));
  await assertFails(getDoc(doc(as('boss'), 'workspaces', AIDE_WS, 'data', 'parcelles__p1')), 'échu : plus d’accès');
  await assertSucceeds(deleteDoc(doc(as('boss'), 'supportAccess', AIDE_WS)), 'le gérant peut l’arrêter');
  const local = extra => ({uid: 'lou', workspaceId: null, farmName: '', grantedAt: serverTimestamp(), expiresAt: now + 3600000, diagnostic: {}, copy: true, ...extra});
  await assertSucceeds(setDoc(doc(as('lou'), 'supportAccess', 'local-lou'), local()), 'exploitation locale');
  await assertFails(setDoc(doc(as('lou'), 'supportAccess', 'local-olga'), local()), 'local d’un autre');
});

// --- 10.58.2 : copie des données d'une exploitation locale pour l'aide à distance ---
storageTest('aide à distance : copie locale déposée par son titulaire, lue par le gérant seulement pendant l’accord', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'admins', 'boss'), {since: 1}));
  const copyRef = (storage, uid = 'lou', name = 'copie.json') => st.ref(storage, `supportCopies/${uid}/${name}`);
  const json = new TextEncoder().encode('{"parcelles":[]}');
  const lou = asStorage('lou', 'lou@ex.fr'), boss = asStorage('boss', 'boss@ex.fr');
  await assertSucceeds(st.uploadBytes(copyRef(lou), json, {contentType: 'application/json'}));
  await assertFails(st.uploadBytes(copyRef(lou, 'lou', 'autre.json'), json, {contentType: 'application/json'}), 'nom imposé');
  await assertFails(st.uploadBytes(copyRef(lou, 'lou'), json, {contentType: 'text/html'}), 'JSON seulement');
  await assertFails(st.uploadBytes(copyRef(asStorage('eve'), 'lou'), json, {contentType: 'application/json'}), 'copie d’un autre');
  await assertFails(st.getDownloadURL(copyRef(boss)), 'sans accord');
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'supportAccess', 'local-lou'), {uid: 'lou', workspaceId: null, expiresAt: Date.now() + 3600000}));
  await assertSucceeds(st.getDownloadURL(copyRef(boss)), 'accord en cours');
  await assertFails(st.getDownloadURL(copyRef(asStorage('eve'))), 'autre compte');
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'supportAccess', 'local-lou'), {uid: 'lou', workspaceId: null, expiresAt: Date.now() - 1000}));
  await assertFails(st.getDownloadURL(copyRef(boss)), 'accord échu');
  await assertSucceeds(st.deleteObject(copyRef(boss)), 'le gérant efface la copie');
});

// ——— 10.62 : accès terrain sans compte, chantiers en direct, fiches machine, DUER et accusés de lecture ———
const {Bytes} = fs;
const ACC = 'AbCdEfGhIjKlMnOpQrStUvWx';           // 24 caractères base62
const FUID = `field_${ACC}_0123456789abcdefghij`;  // session terrain : field_<accessId>_<20>
const SITE = 'site1';
const fieldDb = () => env.authenticatedContext(FUID).firestore();
const anonDb = () => env.unauthenticatedContext().firestore();
const siteRef = (db, id = SITE) => doc(db, 'workspaces', WS, 'liveSites', id);
const posRef = (db, id = SITE) => doc(db, 'workspaces', WS, 'liveSites', id, 'live', 'positions');
const accessRef = (db, id = ACC) => doc(db, 'workspaces', WS, 'fieldAccess', id);
const seedAdmin = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const openSite = (over = {}) => ({v: 1, title: 'Ensilage maïs', crop: 'maïs', kind: 'ensilage', parcels: [], silo: null, posts: {}, status: 'open',
  createdBy: 'owner', createdAt: Timestamp.now(), updatedAt: Timestamp.now(), closedAt: null, purgeAt: null, ...over});
async function seedField(access = {}, site = {}) {
  await seedAdmin(async db => {
    await setDoc(accessRef(db), {v: 1, label: 'Ensilage', scopes: ['board', 'site'], siteId: SITE, active: true, expiresAt: Date.now() + 3 * DAY,
      board: {}, createdBy: 'owner', createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...access});
    await setDoc(siteRef(db), openSite(site));
    await setDoc(posRef(db), {p: {}, updatedAt: Timestamp.now()});
  });
}
const post = (extra = {}) => ({name: 'Léa', post: 'machine', equipment: 'Ensileuse', at: Date.now(), ...extra});
const pos = (extra = {}) => ({lat: 48.1, lng: 2.3, acc: 8, hdg: null, at: Date.now(), consentAt: Date.now() - 1000, ...extra});
const evData = (by, extra = {}) => ({v: 1, type: 'aide', by, byName: 'Léa', refId: '', lat: null, lng: null, note: 'Pneu crevé', clientAt: Date.now(), createdAt: serverTimestamp(), ...extra});
const tkData = (by, extra = {}) => ({v: 1, parcelId: 'p1', parcelName: 'Champ du puits', grossKg: 12000, tareKg: 4000, netKg: 8000, humidity: 14.2, number: 'T-01',
  by, byName: 'Léa', clientAt: Date.now(), createdAt: serverTimestamp(), hasPhoto: false, cancelled: false, ...extra});

test('session terrain : aucune porte des comptes (espace, profil, utilisateur, partage, aide, limite anti-spam, membres, données)', async () => {
  const db = fieldDb();
  await assertFails(setDoc(doc(db, 'workspaces', 'wsPirate'), {ownerUid: FUID, name: 'Pirate', createdAt: 1, updatedAt: 1}), 'créer un espace');
  await assertFails(setDoc(doc(db, 'users', FUID), {a: 1}), 'users');
  await assertFails(setDoc(doc(db, 'profiles', FUID), {appVersion: '10.62.0', lastSeenAt: serverTimestamp()}), 'profil');
  await assertFails(setDoc(doc(db, 'publicShares', ACC), share(FUID)), 'partage');
  await assertFails(setDoc(doc(db, 'supportAccess', 'local-' + FUID), {uid: FUID, workspaceId: null, expiresAt: Date.now() + 1000, diagnostic: {}, copy: false, grantedAt: serverTimestamp()}), 'aide à distance');
  await assertFails(setDoc(doc(db, 'forumThrottle', FUID), {lastPostAt: serverTimestamp()}), 'anti-spam');
  await assertFails(getDoc(doc(db, 'workspaces', WS)), 'lire l’espace');
  await assertFails(getDoc(doc(db, 'workspaces', WS, 'members', 'owner')), 'lire les membres');
  await assertFails(getDoc(dataRef(db, 'interventions__w1')), 'lire data/');
  await assertFails(getDoc(doc(db, 'workspaces', WS, 'audit', 'a1')), 'lire le journal');
  await assertFails(setDoc(doc(db, 'workspaces', WS, 'data', 'interventions__w2'), remoteDoc(FUID, {entityId: 'w2', modifiedBy: FUID})), 'écrire data/');
});

test('secrets par code : refusés à tous, gestion et anonymes compris', async () => {
  await seedField();
  await assertFails(getDoc(doc(fieldDb(), 'fieldSecrets', ACC)), 'session terrain');
  await assertFails(getDoc(doc(ownerDb(), 'fieldSecrets', ACC)), 'propriétaire');
  await assertFails(getDoc(doc(anonDb(), 'fieldSecrets', ACC)), 'anonyme');
  await assertFails(setDoc(doc(ownerDb(), 'fieldSecrets', ACC), {workspaceId: WS, mac: 'x', attempts: 0, sessions: 0, expiresAt: 1}), 'écrire');
});

test('session terrain : lit son seul accès ; ne le modifie pas', async () => {
  await seedField();
  await assertSucceeds(getDoc(accessRef(fieldDb())), 'son accès');
  await assertFails(getDoc(accessRef(fieldDb(), 'BBBBBBBBBBBBBBBBBBBBBBBB')), 'accès d’autrui');
  await assertFails(updateDoc(accessRef(fieldDb()), {active: true, updatedAt: serverTimestamp()}), 'se réactiver');
  await seedField({active:false});
  await assertFails(getDoc(accessRef(fieldDb())), 'la planche n’est plus lisible après révocation');
  await seedField({expiresAt:Date.now()-1});
  await assertFails(getDoc(accessRef(fieldDb())), 'la planche n’est plus lisible après échéance');
});

test('chantier : lu tant que l’accès est ouvert, pour son seul chantier ; refusé une fois arrêté, échu ou hors périmètre', async () => {
  await seedField();
  await assertSucceeds(getDoc(siteRef(fieldDb())), 'accès ouvert');
  await seedField({active: false});
  await assertFails(getDoc(siteRef(fieldDb())), 'arrêté');
  await seedField({expiresAt: Date.now() - 1000});
  await assertFails(getDoc(siteRef(fieldDb())), 'échu');
  await seedField({siteId: 'autre'});
  await assertFails(getDoc(siteRef(fieldDb())), 'autre chantier');
  await seedField({scopes: ['board']});
  await assertFails(getDoc(siteRef(fieldDb())), 'sans le périmètre chantier');
});

test('chantier : un poste ne s’écrit que sous son propre uid, sans date antérieure de trois jours', async () => {
  await seedField();
  await assertSucceeds(updateDoc(siteRef(fieldDb()), {posts: {[FUID]: post()}}), 'son poste');
  await seedField();
  await assertFails(updateDoc(siteRef(fieldDb()), {posts: {owner: post()}}), 'poste d’autrui');
  await seedField();
  await assertFails(updateDoc(siteRef(fieldDb()), {posts: {[FUID]: post({at: Date.now() - 3 * DAY})}}), 'date antérieure');
  await seedField({}, {status: 'closed', closedAt: Timestamp.now(), purgeAt: Timestamp.fromMillis(Date.now() + 30 * DAY)});
  await assertFails(updateDoc(siteRef(fieldDb()), {posts: {[FUID]: post()}}), 'chantier clos');
});

test('position partagée : chacun ne met à jour que sa clé, avec consentement et sur un chantier ouvert', async () => {
  await seedField();
  await assertSucceeds(updateDoc(posRef(fieldDb()), {p: {[FUID]: pos()}, updatedAt: serverTimestamp()}), 'sa position');
  await seedField();
  await assertFails(updateDoc(posRef(fieldDb()), {p: {owner: pos()}, updatedAt: serverTimestamp()}), 'position d’un autre');
  await seedField();
  const {consentAt, ...sansConsentement} = pos();
  await assertFails(updateDoc(posRef(fieldDb()), {p: {[FUID]: sansConsentement}, updatedAt: serverTimestamp()}), 'sans consentement');
  await seedField({}, {status: 'closed', closedAt: Timestamp.now(), purgeAt: Timestamp.fromMillis(Date.now() + 30 * DAY)});
  await assertFails(updateDoc(posRef(fieldDb()), {p: {[FUID]: pos()}, updatedAt: serverTimestamp()}), 'chantier clos');
});

test('événements et pesées : créés par soi-même avec l’heure du serveur, jamais modifiés ni supprimés', async () => {
  await seedField();
  const ev = doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'events', 'ev-0001');
  await assertSucceeds(setDoc(ev, evData(FUID)), 'aide signalée');
  await assertFails(setDoc(doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'events', 'ev-0002'), evData('owner')), 'au nom d’un autre');
  await assertFails(setDoc(doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'events', 'ev-0003'), evData(FUID, {createdAt: Date.now()})), 'heure du téléphone');
  await assertFails(updateDoc(ev, {note: 'modifié'}), 'modifier');
  await assertFails(deleteDoc(ev), 'effacer');
  const tk = doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'tickets', 'tk-000001');
  await assertSucceeds(setDoc(tk, tkData(FUID)), 'pesée');
  await assertFails(setDoc(doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'tickets', 'tk-000002'), tkData(FUID, {netKg: 0})), 'poids net nul');
  await assertFails(setDoc(doc(fieldDb(), 'workspaces', WS, 'liveSites', SITE, 'tickets', 'tk-000003'), tkData(FUID, {cancelled: true})), 'pesée annulée d’entrée');
  await assertFails(updateDoc(tk, {cancelled: true, cancelledBy: FUID, updatedAt: serverTimestamp()}), 'annulation par le terrain');
  await assertSucceeds(updateDoc(doc(mgDb(), 'workspaces', WS, 'liveSites', SITE, 'tickets', 'tk-000001'), {cancelled: true, cancelledBy: 'mg', updatedAt: serverTimestamp()}), 'annulation par le responsable');
});

test('photo de pesée : créée avec sa pesée dans le même lot, 260 Ko au plus', async () => {
  await seedField();
  const db = fieldDb(), base = ['workspaces', WS, 'liveSites', SITE, 'tickets'];
  const batch = (id, bytes) => {
    const b = writeBatch(db);
    b.set(doc(db, ...base, id), tkData(FUID, {hasPhoto: true}));
    b.set(doc(db, ...base, id, 'photo'), {}); // placeholder remplacé ci-dessous
    return b;
  };
  const photo = (id, n) => {
    const b = writeBatch(db);
    b.set(doc(db, ...base, id), tkData(FUID, {hasPhoto: true}));
    b.set(doc(db, 'workspaces', WS, 'liveSites', SITE, 'ticketPhotos', id), {jpeg: Bytes.fromUint8Array(new Uint8Array(n)), by: FUID, createdAt: serverTimestamp()});
    return b.commit();
  };
  await assertSucceeds(photo('tk-000010', 1000), 'photo légère');
  await assertFails(photo('tk-000011', 270000), 'photo trop lourde');
  await assertFails(setDoc(doc(db, 'workspaces', WS, 'liveSites', SITE, 'ticketPhotos', 'tk-000012'), {jpeg: Bytes.fromUint8Array(new Uint8Array(10)), by: FUID, createdAt: serverTimestamp()}), 'sans pesée');
  void batch;
});

test('chantier : création et clôture à la gestion, suppression prévue dans 29 à 31 jours, réouverture sans date', async () => {
  const site = {...openSite(), createdBy: 'owner', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), parcels: [{id: 'p1', name: 'Champ', lat: 48, lng: 2, ha: 3}]};
  await assertSucceeds(setDoc(siteRef(ownerDb(), 'site2'), site), 'création par le propriétaire');
  await assertFails(setDoc(siteRef(as('op', 'op@ex.fr'), 'site3'), {...site, createdBy: 'op'}), 'création par l’opérateur');
  await assertFails(setDoc(siteRef(ownerDb(), 'site4'), {...site, posts: {owner: post()}}), 'poste à la création');
  const close = (db, over = {}) => updateDoc(siteRef(db, 'site2'), {status: 'closed', closedAt: serverTimestamp(), purgeAt: Timestamp.fromMillis(Date.now() + 30 * DAY), updatedAt: serverTimestamp(), ...over});
  await assertFails(close(as('op', 'op@ex.fr')), 'clôture par l’opérateur');
  await assertFails(close(mgDb(), {purgeAt: Timestamp.fromMillis(Date.now() + DAY)}), 'suppression dans un jour');
  await assertFails(close(mgDb(), {closedAt: Timestamp.fromMillis(Date.now())}), 'date de clôture posée par le téléphone');
  await assertSucceeds(close(mgDb()), 'clôture par le responsable');
  await assertSucceeds(updateDoc(siteRef(ownerDb(), 'site2'), {status: 'open', closedAt: null, purgeAt: null, updatedAt: serverTimestamp()}), 'réouverture');
  await assertFails(updateDoc(siteRef(ownerDb(), 'site2'), {status: 'open', closedAt: serverTimestamp(), purgeAt: null, updatedAt: serverTimestamp()}), 'réouverture avec date');
  await assertSucceeds(updateDoc(siteRef(as('op', 'op@ex.fr'), 'site2'), {posts: {op: post({name: 'Marc', post: 'benne'})}}), 'poste de l’opérateur');
  await assertFails(updateDoc(siteRef(as('vw', 'vw@ex.fr'), 'site2'), {posts: {vw: post()}}), 'poste du lecteur');
  await assertSucceeds(getDoc(siteRef(as('vw', 'vw@ex.fr'), 'site2')), 'lecture seule');
  await assertFails(getDoc(siteRef(as('adv', 'adv@ex.fr'), 'site2')), 'conseiller');
});

test('chantier : la position est supprimée dans le lot qui clôt le chantier', async () => {
  await seedField();
  const db = mgDb(), b = writeBatch(db);
  b.update(siteRef(db), {status: 'closed', closedAt: serverTimestamp(), purgeAt: Timestamp.fromMillis(Date.now() + 30 * DAY), updatedAt: serverTimestamp()});
  b.delete(posRef(db));
  await assertSucceeds(b.commit(), 'clôture et effacement');
});

test('accès terrain : le responsable règle libellé, arrêt et fin (plafonnée) ; publication directe refusée même à la gestion', async () => {
  await seedField();
  await assertSucceeds(updateDoc(accessRef(ownerDb()), {label: 'Moisson', updatedAt: serverTimestamp()}), 'libellé');
  await assertFails(updateDoc(accessRef(ownerDb()), {expiresAt: Date.now() + 400 * DAY, updatedAt: serverTimestamp()}), 'plus de 366 jours');
  await seedField();
  await assertFails(updateDoc(accessRef(ownerDb()), {board: {farmName: 'EARL', day: '2026-12-18', items: [], sheets: [], docs: [], publishedAt: 1, client: 'Dupont'}, updatedAt: serverTimestamp()}), 'champ inconnu dans la fiche');
  await seedAdmin(db => setDoc(doc(db, 'workspaces', WS, 'members', 'mg'), {uid: 'mg', email: 'mg@ex.fr', role: 'manager', joinedAt: 1, inviteToken: 'old-mg', memberExpiresAt: Date.now() + 5 * DAY}, {merge: true}));
  await assertFails(updateDoc(accessRef(mgDb()), {expiresAt: Date.now() + 10 * DAY, updatedAt: serverTimestamp()}), 'au-delà de son propre accès');
  await assertSucceeds(updateDoc(accessRef(mgDb()), {expiresAt: Date.now() + 2 * DAY, updatedAt: serverTimestamp()}), 'dans son accès');
  await assertFails(updateDoc(accessRef(as('ed', 'ed@ex.fr')), {board: {farmName: 'EARL', day: '2026-12-18', items: [{ref: 'tasks:t1', title: 'Ensilage', parcel: 'Champ', lat: null, lng: null, date: '2026-12-18', note: ''}], sheets: [], docs: [], publishedAt: 5}, updatedAt: serverTimestamp()}), 'collaborateur : publication directe interdite');
  await assertFails(updateDoc(accessRef(as('ed', 'ed@ex.fr')), {label: 'Autre', updatedAt: serverTimestamp()}), 'collaborateur : libellé');
  await assertFails(updateDoc(accessRef(as('op', 'op@ex.fr')), {board: {}, updatedAt: serverTimestamp()}), 'opérateur');
  await assertFails(setDoc(accessRef(ownerDb(), 'BBBBBBBBBBBBBBBBBBBBBBBB'), {v: 1, label: 'Créé', scopes: ['board'], siteId: '', active: true, expiresAt: Date.now() + DAY, board: {}, createdBy: 'owner', createdAt: serverTimestamp(), updatedAt: serverTimestamp()}), 'création par la gestion');
});

test('chantier seul : ancien accès assaini sans élargir le périmètre ni interrompre les lectures du chantier', async () => {
  const validBoard={farmName:'Test',day:'2026-12-20',items:[],sheets:[],docs:[],publishedAt:1};
  await seedField({scopes:['site'],board:validBoard});
  const field=fieldDb(), owner=ownerDb(), editor=as('ed','ed@ex.fr');
  const old=accessRef(owner), fieldAccess=accessRef(field);
  await assertFails(getDoc(fieldAccess),'ancien document mêlé : pas de lecture de la planche');
  await assertSucceeds(getDoc(siteRef(field)),'le chantier autorisé reste lisible par Firestore');
  await assertFails(updateDoc(accessRef(editor),{board:validBoard,updatedAt:serverTimestamp()}),'pas de réédition chantier seul');
  await assertFails(updateDoc(old,{board:{},scopes:['board','site'],expiresAt:Date.now()+400*DAY,updatedAt:serverTimestamp()}),'pas d’élargissement sous couvert de réparation');
  const initial=(await getDoc(old)).data(), {board,updatedAt,...unchanged}=initial;
  await assertSucceeds(updateDoc(old,{board:{},updatedAt:serverTimestamp()}),'réparation unitaire');
  const repaired=(await getDoc(fieldAccess)).data();
  assert.deepEqual(repaired.board,{});
  const {board:cleanBoard,updatedAt:cleanStamp,...afterRest}=repaired;
  assert.deepEqual(afterRest,unchanged);
  await assertFails(updateDoc(old,{board,updatedAt:serverTimestamp()}),'même gestion ne republie pas une planche dans chantier seul');
  await assertFails(updateDoc(old,{scopes:['board','site'],board,updatedAt:serverTimestamp()}),'la planche exige le Worker');
  await assertSucceeds(updateDoc(old,{scopes:['board','site'],updatedAt:serverTimestamp()}),'gestion peut accorder explicitement les deux');
  await seedField({scopes:['board','site'],board,boardServerAt:Timestamp.now()});
  await assertFails(updateDoc(old,{scopes:['site'],updatedAt:serverTimestamp()}),'retrait du droit et retrait du contenu dans le même lot');
  await assertSucceeds(updateDoc(old,{scopes:['site'],board:{},updatedAt:serverTimestamp()}));
  await assertSucceeds(getDoc(fieldAccess),'accès limité et sain');
});

test('Worker planche sur Firestore émulé : contrat complet, rôles, répétition et changements concurrents', async () => {
  const {publishFieldBoard,b64urlEncode}=await import('./worker-passkeys.example.js');
  const enc=new TextEncoder(), keyId='test-local-unique', project='demo-parcelles', now=Date.now();
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...(await crypto.subtle.exportKey('jwk',keys.publicKey)),kid:keyId};
  const creds={FIREBASE_PROJECT_ID:project,__accessToken:'owner',__testKeys:[jwk]};
  async function token(uid) {
    const header=b64urlEncode(enc.encode(JSON.stringify({alg:'RS256',kid:keyId})));
    const claims=b64urlEncode(enc.encode(JSON.stringify({iss:`https://securetoken.google.com/${project}`,aud:project,sub:uid,iat:now/1000,exp:now/1000+60})));
    const msg=`${header}.${claims}`,sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,enc.encode(msg));
    return `${msg}.${b64urlEncode(new Uint8Array(sig))}`;
  }
  const ops=[];
  function client({conflict=false}={}) {
    return async (url,init)=>{
      const parsed=new URL(url), verb=parsed.pathname.split(':').at(-1);
      assert.equal(parsed.hostname,'firestore.googleapis.com');
      assert.ok(['beginTransaction','batchGet','commit','rollback'].includes(verb));
      const data=JSON.parse(init.body);
      ops.push([verb,data?.transaction || null]);
      if (conflict && verb==='commit') return new Response(JSON.stringify({error:{status:'ABORTED'}}),{status:409});
      return fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}${parsed.pathname}`,init);
    };
  }
  const item={ref:'tasks:fictif',title:'Vérifier',parcel:'Pré',lat:46,lng:5,date:'2026-12-20',note:'Consigne'};
  const board={farmName:'Ferme fictive',day:'2026-12-20',publishedAt:1,items:[item],sheets:[],
    docs:[{id:'d',version:1,title:'Consignes',lines:[{t:'p',x:'Texte factice'}]}]};
  async function publish(uid,args={},fetchImpl=client()) {
    return publishFieldBoard(creds,{idToken:await token(uid),workspaceId:WS,accessId:ACC,board,...args},{fetchImpl,now});
  }
  await seedField();
  const owner=ownerDb(), readAccess=async()=> (await getDoc(accessRef(owner))).data();
  assert.deepEqual(await publish('owner'),{ok:true,changed:true});
  assert.deepEqual(ops.map(([v])=>v),['beginTransaction','batchGet','commit']);
  assert.ok(ops[1][1] && ops[1][1]===ops[2][1]);
  const first=await readAccess();
  assert.equal(first.board.publishedAt,now);
  assert.ok(first.boardServerAt instanceof Timestamp);
  assert.deepEqual(await publish('ed',{board:{...board,publishedAt:2}}),{ok:true,changed:false});
  assert.deepEqual(await readAccess(),first);
  assert.deepEqual(await publish('mg',{board:{...board,farmName:'Autre nom fictif'}}),{ok:true,changed:true});
  const edited=await readAccess();
  assert.equal(edited.board.farmName,'Autre nom fictif');
  for (const [uid,args,status] of [
    ['op',{},403],['guest',{},403],[FUID,{},403],
    ['owner',{workspaceId:'inconnu'},403],['ed',{board:{...board,items:[{...item,note:5}]}},400],
    ['ed',{board:{...board,docs:[{...board.docs[0],lines:[{t:'p',x:'x',other:5}]}]}},400]
  ]) await assert.rejects(publish(uid,args),e=>e.status===status);
  await assert.rejects(publish('ed',{},client({conflict:true})),e=>e.status===409);
  assert.equal(ops.at(-1)[0],'rollback');
  assert.deepEqual(await readAccess(),edited);
  await seedAdmin(db=>updateDoc(doc(db,'workspaces',WS,'members','ed'),{memberExpiresAt:now}));
  await assert.rejects(publish('ed'),e=>e.status===403);
  for (const fields of [{scopes:['site']},{expiresAt:now},{active:false}]) {
    await seedField(fields);
    await assert.rejects(publish('owner'),e=>e.status===403);
  }
  await seedField();
  const expanded={...board,items:Array(60).fill(item),sheets:Array(60).fill({token:'A'.repeat(24),title:'Exemple'}),
    docs:Array.from({length:5},(_,i)=>({id:'doc'+i,version:1,title:'Fiche',lines:Array(200).fill({t:'p',x:'Texte '.repeat(50)})}))};
  assert.deepEqual(await publish('owner',{board:expanded}),{ok:true,changed:true});
  assert.equal((await readAccess()).board.docs.at(-1).lines.length,200);
  await assert.rejects(publishFieldBoard(creds,{workspaceId:WS,accessId:ACC,board},{fetchImpl:client(),now}),e=>e.status===401);

  // Deux requêtes identiques réellement concurrentes sur l'émulateur ; si Firestore
  // rend un conflit, le nouvel essai lit la version déjà publiée sans l'écraser.
  const concurrent={...board,farmName:'Deux publications simultanées'};
  const issued=await Promise.allSettled([publish('owner',{board:concurrent}),publish('mg',{board:concurrent})]);
  const confirmed=issued.filter(r=>r.status==='fulfilled').map(r=>r.value.changed);
  const writes=confirmed.filter(Boolean);
  assert.ok(writes.length<=1);
  for (const error of issued.filter(r=>r.status==='rejected')) assert.equal(error.reason.status,409);
  if (!writes.length) {
    assert.notEqual((await readAccess()).board.farmName,concurrent.farmName);
    assert.deepEqual(await publish('owner',{board:concurrent}),{ok:true,changed:true});
  }
  const once=await readAccess();
  assert.equal(once.board.farmName,concurrent.farmName);
  assert.deepEqual(await publish('owner',{board:concurrent}),{ok:true,changed:false});
  assert.deepEqual(await readAccess(),once);
});

test('signalements de la session terrain : créés pour soi, relus par l’auteur, acceptés par la gestion seulement', async () => {
  await seedField();
  const rep = (id, over = {}) => doc(fieldDb(), 'workspaces', WS, 'fieldReports', id);
  const data = (over = {}) => ({v: 1, kind: 'hours', accessId: ACC, authorUid: FUID, authorName: 'Léa', refId: 'task-1', refVersion: 2, text: '', minutes: 120,
    clientAt: Date.now(), createdAt: serverTimestamp(), status: 'new', ...over});
  const id = 'Rep0001Rep0001Rep0001';
  await assertSucceeds(setDoc(rep(id), data()), 'pointage');
  await assertSucceeds(getDoc(rep(id)), 'l’auteur relit son signalement');
  await seedField({active:false});
  await assertFails(getDoc(rep(id)), 'la révocation coupe aussi les anciens retours de cette session');
  await seedField({expiresAt:Date.now()-1});
  await assertFails(getDoc(rep(id)), 'accès expiré');
  await seedField({scopes:['site']});
  await assertFails(getDoc(rep(id)), 'chantier seul ne peut lire les retours de planche');
  await assertSucceeds(getDoc(doc(ownerDb(),'workspaces',WS,'fieldReports',id)), 'gestion relit toujours le retour');
  await seedField();
  await assertFails(setDoc(rep('Rep0002Rep0002Rep0002'), data({kind: 'bogus'})), 'genre inconnu');
  await assertFails(setDoc(rep('Rep0003Rep0003Rep0003'), data({minutes: 2000})), 'plus de 24 heures');
  await assertFails(setDoc(rep('Rep0004Rep0004Rep0004'), data({accessId: 'BBBBBBBBBBBBBBBBBBBBBBBB'})), 'accès d’autrui');
  await assertFails(setDoc(rep('Rep0005Rep0005Rep0005'), data({authorUid: 'owner'})), 'au nom d’un autre');
  await assertFails(setDoc(rep('Rep0006Rep0006Rep0006'), data({status: 'accepted'})), 'statut posé par le terrain');
  await assertSucceeds(updateDoc(doc(ownerDb(), 'workspaces', WS, 'fieldReports', id), {status: 'accepted', handledBy: 'owner', updatedAt: serverTimestamp()}), 'acceptée par la gestion');
  await assertFails(updateDoc(doc(as('op', 'op@ex.fr'), 'workspaces', WS, 'fieldReports', id), {status: 'refused', handledBy: 'op', updatedAt: serverTimestamp()}), 'opérateur');
  await seedField({scopes: ['site']});
  await assertFails(setDoc(rep('Rep0007Rep0007Rep0007'), data()), 'sans le périmètre fiche');
});

test('purge du Worker : une réouverture concurrente conserve les enfants sur l’émulateur', async()=>{
  const {closedSitePurgeWrites}=await import('./worker-passkeys.example.js');
  const dbhost=process.env.FIRESTORE_EMULATOR_HOST;
  const sitePath='workspaces/ws1/liveSites/purge-test', child=sitePath+'/events/ev1';
  const base=`http://${dbhost}/v1/projects/demo-parcelles/databases/(default)/documents`;
  const header={authorization:'Bearer owner','content-type':'application/json'};
  const now=Date.now(), purgeAt=now-1000;
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,sitePath),{status:'closed',purgeAt:Timestamp.fromMillis(purgeAt)});
    await setDoc(doc(db,child),{label:'Fausse pesée'});
    const response=await fetch(`${base}/${sitePath}`,{headers:header});
    assert.equal(response.status,200);
    const prior=await response.json();
    const writes=closedSitePurgeWrites({FIREBASE_PROJECT_ID:'demo-parcelles'},{path:sitePath,status:'closed',purgeAt,revision:prior.updateTime},[child],now);
    assert.ok(writes);
    await updateDoc(doc(db,sitePath),{status:'open',purgeAt:null});
    const rejected=await fetch(`${base}:commit`,{method:'POST',headers:header,body:JSON.stringify({writes})});
    assert.equal(rejected.status,400);
    assert.equal((await getDoc(doc(db,child))).exists(),true);
    assert.equal((await getDoc(doc(db,sitePath))).data().status,'open');
    await updateDoc(doc(db,sitePath),{status:'closed',purgeAt:Timestamp.fromMillis(purgeAt)});
    const revision=(await (await fetch(`${base}/${sitePath}`,{headers:header})).json()).updateTime;
    const valid=closedSitePurgeWrites({FIREBASE_PROJECT_ID:'demo-parcelles'},{path:sitePath,status:'closed',purgeAt,revision},[child],now);
    const committed=await fetch(`${base}:commit`,{method:'POST',headers:header,body:JSON.stringify({writes:valid})});
    assert.equal(committed.status,200);
    assert.equal((await getDoc(doc(db,child))).exists(),false);
    assert.equal((await getDoc(doc(db,sitePath))).exists(),false);
  });
});

test('fiches QR historiques : lecture publique bornée, retrait seul et jeton non réutilisable', async () => {
  const token = 'SheetSheetSheetSheet0001';
  const page = {v:1,workspaceId:WS,equipmentId:'eq1',machineName:'Fiche historique',farmName:'Test',sheets:[{title:'Ancienne fiche',body:'Texte historique'}],
    active:true,createdAt:serverTimestamp(),createdBy:'owner',updatedAt:serverTimestamp()};
  const ref = (db,value=token) => doc(db,'publicSheets',value);
  await assertFails(setDoc(ref(ownerDb()),page),'création directe interdite, même pour le propriétaire');
  await seedAdmin(db=>setDoc(ref(db),page));
  await assertSucceeds(getDoc(ref(anonDb())));
  await assertFails(getDocs(collection(anonDb(),'publicSheets')));
  await assertFails(updateDoc(ref(ownerDb()),{sheets:[],updatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(ref(ownerDb())));
  await assertFails(updateDoc(ref(as('vw')),{active:false,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(ownerDb()),{active:false,sheets:[],updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref(mgDb()),{active:false,updatedAt:serverTimestamp()}));
  await assertFails(getDoc(ref(anonDb())));
  await assertFails(updateDoc(ref(ownerDb()),{active:true,updatedAt:serverTimestamp()}));
  await seedAdmin(db=>setDoc(ref(db),{...page,updatedAt:Timestamp.fromMillis(Date.now()-366*DAY)}));
  await assertFails(getDoc(ref(anonDb())),'expire après un an');
  await assertSucceeds(updateDoc(ref(ownerDb()),{active:false,updatedAt:serverTimestamp()}),'fiche historique expirée encore révocable');
});

test('Worker QR sur émulateur : publication et rotation atomique sous contrôle des droits', async () => {
  const {default:worker,publishSheetPage,b64urlEncode}=await import('./worker-passkeys.example.js');
  const enc=new TextEncoder(), keyId='qr-test', project='demo-parcelles', now=Date.now();
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...(await crypto.subtle.exportKey('jwk',keys.publicKey)),kid:keyId};
  const creds={FIREBASE_PROJECT_ID:project,__accessToken:'owner',__testKeys:[jwk]};
  async function signed(uid) {
    const header=b64urlEncode(enc.encode(JSON.stringify({alg:'RS256',kid:keyId})));
    const claims=b64urlEncode(enc.encode(JSON.stringify({iss:`https://securetoken.google.com/${project}`,aud:project,sub:uid,iat:now/1000,exp:now/1000+120})));
    const msg=`${header}.${claims}`,sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,enc.encode(msg));
    return `${msg}.${b64urlEncode(new Uint8Array(sig))}`;
  }
  async function firestore(url,init,{abort=false}={}) {
    const parsed=new URL(url), verb=parsed.pathname.split(':').at(-1);
    assert.equal(parsed.hostname,'firestore.googleapis.com');
    assert.ok(['beginTransaction','batchGet','commit','rollback'].includes(verb));
    if (abort && verb==='commit') return Response.json({error:{status:'ABORTED'}},{status:409});
    return fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}${parsed.pathname}`,init);
  }
  const old='A'.repeat(24), next='B'.repeat(24), other='C'.repeat(24), spare='D'.repeat(24);
  const page={v:1,workspaceId:WS,equipmentId:'eq1',machineName:'Engin fictif',farmName:'Ferme fictive',sheets:
    Array.from({length:30},(_,i)=>({id:'s'+i,title:'é'.repeat(120),body:'界'.repeat(5000),topic:'securite',version:1,updatedAt:now}))};
  const readPublic = token => getDoc(doc(anonDb(),'publicSheets',token));
  async function submit(uid, patch={}, opts={}) {
    return publishSheetPage(creds,{action:'create',token:old,page,idToken:uid?await signed(uid):undefined,...patch},
      {fetchImpl:(u,i)=>firestore(u,i,opts),now});
  }
  const origin='https://recette.invalid', settings={PASSKEYS:{},ALLOWED_ORIGINS:origin};
  const oversized = new ReadableStream({start(controller) {
    controller.enqueue(new Uint8Array(721*1024)); controller.close();
  }});
  const http=(body,from=origin)=>worker.fetch(new Request('https://worker.invalid/sheets/publish',
    {method:'POST',headers:{origin:from},body,duplex:'half'}),settings);
  const bounded=await http(oversized);
  assert.equal(bounded.status,413); assert.equal(bounded.headers.get('access-control-allow-origin'),origin);
  assert.equal((await http(new Uint8Array([0xC3,0x28]))).status,400);
  assert.equal((await http('{}','https://autre.invalid')).status,403);
  await assert.rejects(submit(null), e=>e.status===401);
  for (const uid of ['vw','op','guest',FUID]) await assert.rejects(submit(uid),e=>e.status===403);
  await assert.rejects(submit('owner',{page:{...page,workspaceId:'ailleurs'}}),e=>e.status===403);
  await seedAdmin(db=>updateDoc(doc(db,'workspaces',WS,'members','ed'),{memberExpiresAt:now}));
  await assert.rejects(submit('ed'),e=>e.status===403);
  await seedAdmin(db=>updateDoc(doc(db,'workspaces',WS,'members','ed'),{memberExpiresAt:now+DAY}));
  for (const idx of [0,14,29]) {
    const sheets = page.sheets.map((r,i)=>i===idx?{...r,version:1.5}:r);
    await assert.rejects(submit('owner',{page:{...page,sheets}}),e=>e.status===400);
  }
  await assert.rejects(submit('owner',{page:{...page,sheets:[...page.sheets,page.sheets[0]]}}),e=>e.status===400);
  assert.deepEqual(await submit('ed'),{ok:true,token:old});
  const first=(await readPublic(old)).data();
  assert.equal(first.sheets.at(-1).body.length,5000);
  assert.equal(first.createdBy,'ed');
  assert.ok(first.createdAt instanceof Timestamp && first.updatedAt instanceof Timestamp);
  await assert.rejects(submit('owner'),e=>e.status===409);
  await assert.rejects(submit('owner',{action:'update',page:{...page,equipmentId:'eq2'}}),e=>e.status===409);
  await seedAdmin(db=>updateDoc(doc(db,'publicSheets',old),{updatedAt:Timestamp.fromMillis(now-366*DAY),ancienChamp:'hors schéma'}));
  await assertFails(readPublic(old));
  assert.deepEqual(await submit('mg',{action:'update',page:{...page,machineName:'Ancien QR renouvelé',sheets:[]}}),{ok:true,token:old});
  const fresh=(await readPublic(old)).data();
  assert.equal(fresh.machineName,'Ancien QR renouvelé');
  assert.equal(fresh.createdAt.toMillis(),first.createdAt.toMillis());
  assert.equal(fresh.createdBy,'ed');
  assert.equal(Object.hasOwn(fresh,'ancienChamp'),false);
  const rotate=(token)=>({action:'rotate',token,previousToken:old,page:{...page,sheets:[]}});
  await assert.rejects(submit('owner',rotate(spare),{abort:true}),e=>e.status===409);
  await assertSucceeds(readPublic(old));
  await assertFails(readPublic(spare));
  const results=await Promise.allSettled([submit('owner',rotate(next)),submit('mg',rotate(other))]);
  const accepted=results.filter(x=>x.status==='fulfilled'), denied=results.filter(x=>x.status==='rejected');
  assert.ok(accepted.length<=1);
  for (const result of denied) assert.equal(result.reason.status,409);
  // Sous contention l’émulateur peut annuler les deux transactions. Elles n’ont alors rien changé.
  if (!accepted.length) {
    await assertSucceeds(readPublic(old));
    await assertFails(readPublic(next)); await assertFails(readPublic(other));
  }
  const winner=(accepted[0]?.value || await submit('owner',rotate(next))).token, loser=winner===next?other:next;
  await assertFails(readPublic(old)); await assertFails(readPublic(loser)); await assertSucceeds(readPublic(winner));
  await assert.rejects(submit('owner',{action:'update'}),e=>e.status===409);
  await assert.rejects(submit('owner'),e=>e.status===409);
  await assertSucceeds(updateDoc(doc(ownerDb(),'publicSheets',winner),{active:false,updatedAt:serverTimestamp()}));
  await assertFails(readPublic(winner));
});

test('DUER et fiches de sécurité : gestion seulement ; accusé : chacun le sien ; version du DUER écrite une fois', async () => {
  const farm = (uid, farmKind, id, payload = {}) => remoteDoc(uid, {entityType: 'integrationImports', entityId: id,
    payload: {id, farmKind, name: farmKind, version: 1, updatedAt: 5, ...payload}});
  const ref = (db, id) => dataRef(db, 'integrationImports__' + id);
  const op = as('op', 'op@ex.fr'), ac = as('ac', 'ac@ex.fr'), ed = as('ed', 'ed@ex.fr'), mg = mgDb(), owner = ownerDb();
  await assertSucceeds(setDoc(ref(ed, 'ms1'), farm('ed', 'machineSheet', 'ms1', {equipmentId: 'eq1', topic: 'securite', title: 'Sécurité', body: 'Arrêter le moteur.', published: false, version: 1, readers: []})), 'fiche par le collaborateur');
  await assertFails(setDoc(ref(op, 'ms2'), farm('op', 'machineSheet', 'ms2', {equipmentId: 'eq1', topic: 'securite', title: 'x', body: 'x', published: true, version: 1, readers: []})), 'fiche par l’opérateur');
  await assertFails(setDoc(ref(ac, 'ms3'), farm('ac', 'sheetPage', 'ms3', {token: 'abc', active: true})), 'page par la comptabilité');
  await assertSucceeds(setDoc(ref(ed, 'duer1'), farm('ed', 'duer', 'duer1', {headcount: 3, units: [], reviewedAt: 1, nextReviewAt: 2, version: 1})), 'DUER par le collaborateur');
  await assertFails(setDoc(ref(op, 'duer2'), farm('op', 'duer', 'duer2', {headcount: 1, units: [], reviewedAt: 1, nextReviewAt: 2, version: 1})), 'DUER par l’opérateur');
  await assertFails(updateDoc(ref(op, 'duer1'), {payload: farm('op', 'duer', 'duer1', {headcount: 9}).payload}), 'DUER modifié par l’opérateur');
  await assertSucceeds(setDoc(ref(ed, 'dv1'), farm('ed', 'duerVersion', 'dv1', {number: 1, at: 1, by: 'ed', reason: 'Initial', snapshot: {}, summary: {}})), 'version créée');
  await assertFails(setDoc(ref(ed, 'dv1'), farm('ed', 'duerVersion', 'dv1', {number: 1, at: 1, by: 'ed', reason: 'Réécrit', snapshot: {}, summary: {}})), 'version réécrite');
  await assertFails(updateDoc(ref(owner, 'dv1'), {deletedAt: 9}), 'version mise à la corbeille');
  await assertFails(deleteDoc(ref(owner, 'dv1')), 'version supprimée');
  await assertSucceeds(setDoc(ref(op, 'ack-op'), farm('op', 'readAck', 'ack-op', {refId: 'ms1', refVersion: 1, authorUid: 'op', authorName: 'Marc', at: 5})), 'accusé de l’opérateur');
  await assertFails(setDoc(ref(op, 'ack-ed'), farm('op', 'readAck', 'ack-ed', {refId: 'ms1', refVersion: 1, authorUid: 'ed', authorName: 'Ed', at: 5})), 'accusé au nom d’un autre');
  await assertFails(updateDoc(ref(op, 'ack-op'), {payload: farm('op', 'readAck', 'ack-op', {refId: 'ms1', refVersion: 1, authorUid: 'ed', authorName: 'Ed', at: 5}).payload}), 'accusé transféré');
  await assertSucceeds(setDoc(ref(ac, 'ack-ac'), farm('ac', 'readAck', 'ack-ac', {refId: 'ms1', refVersion: 1, authorUid: 'ac', authorName: 'Ana', at: 5})), 'accusé de la comptabilité');
  await assertFails(setDoc(ref(ac, 'ack-ac2'), farm('ac', 'readAck', 'ack-ac2', {refId: 'ms1', refVersion: 1, authorUid: 'op', authorName: 'Marc', at: 5})), 'accusé de la comptabilité pour un autre');
  await assertSucceeds(setDoc(ref(mg, 'ack-f1'), farm('mg', 'readAck', 'ack-f1', {refId: 'ms1', refVersion: 1, authorUid: 'op', authorName: 'Marc', at: 5, source: 'field'})), 'accusé importé par la gestion');
});
