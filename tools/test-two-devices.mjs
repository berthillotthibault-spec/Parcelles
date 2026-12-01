// Essai à deux « appareils » sur l'émulateur Firestore, avec les vraies règles (firestore.rules).
// Chaque appareil garde son espace local (objet en mémoire) et parle au cloud avec le SDK modulaire, sous le compte
// qui lui correspond. La logique reprend celle de sync.js (syncInvoicingSettings, claimInvoiceNumber,
// planTransfer / transferLocalData) avec les mêmes fonctions pures (exploitation-sync.js), puisque sync.js
// ne tourne pas dans Node. Lancement : même commande émulateur que tools/test-rules.mjs (voir ce fichier).
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import {
  mergeInvoicingSettings, numberKey, numberClaimDecision, planLocalTransfer, isNumberedRecord
} from '../exploitation-sync.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function load(name) {
  if (!process.env.RULES_TOOLS_DIR) return import(name);
  const req = createRequire(path.join(process.env.RULES_TOOLS_DIR, 'package.json'));
  return import(pathToFileURL(req.resolve(name)).href);
}
const {initializeTestEnvironment, assertSucceeds, assertFails} = await load('@firebase/rules-unit-testing');
const fs = await load('firebase/firestore');
const {doc, setDoc, getDoc, getDocs, collection, runTransaction, serverTimestamp} = fs;

const WS = 'wsTwo';
const T0 = Date.now();
let env;

before(async () => {
  const [host, port] = String(process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-parcelles',
    firestore: {rules: readFileSync(process.env.RULES_FILE || path.join(root, 'firestore.rules'), 'utf8'), host, port: Number(port)}
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'workspaces', WS), {name: 'Ferme', ownerUid: 'owner', createdAt: 1, updatedAt: 1});
    for (const [uid, role] of [['owner', 'owner'], ['ed', 'editor'], ['op', 'operator'], ['ac', 'accountant']])
      await setDoc(doc(db, 'workspaces', WS, 'members', uid), {uid, email: uid + '@ex.fr', role, joinedAt: 1});
  });
});
after(async () => { await env?.cleanup(); });

const device = (uid, role, local = {}) => ({uid, role, db: env.authenticatedContext(uid, {email: uid + '@ex.fr'}).firestore(), local, base: null, deviceId: 'dev-' + uid});

// Réglages : même boucle que sync.js (syncInvoicingSettings), dans une transaction qui contrôle la version.
async function syncSettings(dev) {
  const ref = doc(dev.db, 'workspaces', WS, 'settings', 'invoicing');
  const local = dev.local.exploitation?.invoicing || {};
  let outcome;
  await runTransaction(dev.db, async tx => {
    const snap = await tx.get(ref);
    const remote = snap.exists() ? {value: snap.data().payload, version: snap.data().version} : null;
    const result = mergeInvoicingSettings({base: dev.base, local, remote});
    if (result.toPush) tx.set(ref, {payload: result.merged, payloadEncoding: 'nested-arrays-v1', version: (remote?.version || 0) + 1, updatedAt: Date.now(), modifiedBy: dev.uid, modifiedEmail: dev.uid + '@ex.fr', deviceId: dev.deviceId, build: 'test', schemaVersion: 10});
    outcome = {result, remoteVersion: remote?.version || 0};
  });
  const {result, remoteVersion} = outcome;
  dev.base = {value: result.toPush ? result.merged : result.nextBase, version: result.toPush ? remoteVersion + 1 : remoteVersion};
  if (result.merged && Object.keys(result.merged).length) dev.local.exploitation = {...(dev.local.exploitation || {}), invoicing: result.merged};
  dev.local.exploitation = {...(dev.local.exploitation || {}), ...(result.conflicts.length ? {invoicingConflicts: result.conflicts} : {})};
  if (!result.conflicts.length) delete dev.local.exploitation.invoicingConflicts;
  return {pushed: result.toPush, conflicts: result.conflicts.length};
}

// Numéro : réservation unique (même forme que claimInvoiceNumber). Renvoie {ok} ou {ok:false, message}.
async function claimNumber(dev, invoiceId, number) {
  const ref = doc(dev.db, 'workspaces', WS, 'numbers', numberKey(number));
  const snap = await getDoc(ref);
  let decision = numberClaimDecision(snap.exists() ? snap.data() : null, {number, invoiceId});
  if (decision === 'free') {
    try {
      await setDoc(ref, {number, invoiceId, claimedBy: dev.uid, claimedEmail: dev.uid + '@ex.fr', deviceId: dev.deviceId, claimedAt: Date.now(), schemaVersion: 10});
      decision = 'own';
    } catch (error) {
      if (error?.code !== 'permission-denied') throw error;
      const again = await getDoc(ref);
      if (!again.exists()) throw error;
      decision = numberClaimDecision(again.data(), {number, invoiceId});
    }
  }
  return decision === 'own' ? {ok: true} : {ok: false, message: `Numéro ${number} déjà attribué`};
}

// Transfert : plan à partir du cloud, puis écriture par fiche (forme de writeRemoteEntity).
async function planTransfer(dev) {
  const snap = await getDocs(collection(dev.db, 'workspaces', WS, 'data'));
  const remote = new Map(snap.docs.map(d => [d.id, d.data()]));
  const types = ['clients', 'animals', 'integrationImports'];
  return planLocalTransfer({types, local: dev.local.farm, remote, canWrite: (type) => dev.role !== 'operator' || type !== 'clients', numberOwner: () => null});
}
async function transfer(dev, plan) {
  let sent = 0;
  for (const item of plan.items) {
    const entity = dev.local.farm[item.type].find(e => String(e.id) === item.id);
    if (isNumberedRecord(entity)) {
      const claim = await claimNumber(dev, String(entity.id), entity.number);
      if (!claim.ok) continue;
    }
    await setDoc(doc(dev.db, 'workspaces', WS, 'data', `${item.type}__${entity.id}`), {
      entityType: item.type, entityId: String(entity.id), payload: entity, payloadEncoding: 'nested-arrays-v1', version: 1,
      updatedAt: Number(entity.updatedAt) || Date.now(), deletedAt: null, modifiedBy: dev.uid, modifiedEmail: dev.uid + '@ex.fr',
      deviceId: dev.deviceId, build: 'test', schemaVersion: 10, action: 'transfer', serverUpdatedAt: serverTimestamp()
    });
    sent++;
  }
  return sent;
}

test('deux appareils : le propriétaire change le préfixe et crée un client en local, puis rattache ; le second voit les deux', async () => {
  const owner = device('owner', 'owner', {
    exploitation: {invoicing: {legalName: 'Ferme du Haut', prefix: 'FO'}},
    farm: {clients: [{id: 'cl-1', name: 'Dupont', updatedAt: T0}], animals: [], integrationImports: []}
  });
  assert.equal((await syncSettings(owner)).pushed, true);
  const plan = await planTransfer(owner);
  assert.equal(plan.items.length, 1, 'un client local à envoyer');
  assert.equal(await transfer(owner, plan), 1);

  const editor = device('ed', 'editor', {exploitation: {}, farm: {clients: [], animals: [], integrationImports: []}});
  const pulled = await syncSettings(editor);
  assert.equal(pulled.pushed, false);
  assert.equal(editor.local.exploitation.invoicing.prefix, 'FO', 'le second compte voit le préfixe');
  const snap = await getDocs(collection(editor.db, 'workspaces', WS, 'data'));
  const clients = snap.docs.filter(d => d.data().entityType === 'clients').map(d => d.data().payload.name);
  assert.deepEqual(clients, ['Dupont'], 'le second compte voit le client transféré');
});

test('deux appareils : modifications concurrentes du même réglage = conflit, aucun écrasement silencieux', async () => {
  const owner = device('owner', 'owner', {exploitation: {invoicing: {legalName: 'Ferme du Haut', prefix: 'FO'}}});
  const editor = device('ed', 'editor', {exploitation: {invoicing: {legalName: 'Ferme du Haut', prefix: 'FO'}}});
  await syncSettings(owner);
  await syncSettings(editor);
  owner.local.exploitation.invoicing.prefix = 'FO2';
  await syncSettings(owner);
  editor.local.exploitation.invoicing.prefix = 'FE';
  const result = await syncSettings(editor);
  assert.equal(result.pushed, false);
  assert.equal(result.conflicts, 1);
  assert.equal(editor.local.exploitation.invoicingConflicts[0].remote, 'FO2');
  const stored = await getDoc(doc(editor.db, 'workspaces', WS, 'settings', 'invoicing'));
  assert.equal(stored.data().payload.prefix, 'FO2', 'le cloud garde la valeur de l’autre appareil');
  assert.equal(stored.data().version, 2);
});

test('deux appareils : un même numéro de facture ne peut être réservé que par un document', async () => {
  const owner = device('owner', 'owner');
  const editor = device('ed', 'editor');
  assert.equal((await claimNumber(owner, 'inv-1', 'FO2-0001')).ok, true);
  assert.equal((await claimNumber(editor, 'inv-2', 'FO2-0001')).ok, false);
  assert.equal((await claimNumber(editor, 'inv-1', 'FO2-0001')).ok, true, 'le même document peut être renvoyé');
});

test('deux appareils : un opérateur ne lit pas les réglages et ne peut pas transférer les clients', async () => {
  const op = device('op', 'operator', {farm: {clients: [{id: 'cl-9', name: 'X', updatedAt: T0}], animals: [], integrationImports: []}});
  await assertFails(getDoc(doc(op.db, 'workspaces', WS, 'settings', 'invoicing')));
  const plan = await planTransfer(op);
  assert.equal(plan.items.length, 0);
  assert.equal(plan.refused.clients['refused-role'], 1);
});

test('deux appareils : le comptable réserve et lit ; une écriture de réglage sur version périmée est refusée par le cloud', async () => {
  const ac = device('ac', 'accountant');
  const stale = device('ac', 'accountant');
  stale.base = {value: {}, version: 0};
  await assertSucceeds(getDoc(doc(ac.db, 'workspaces', WS, 'settings', 'invoicing')));
  await assertFails(setDoc(doc(stale.db, 'workspaces', WS, 'settings', 'invoicing'), {
    payload: {prefix: 'X'}, payloadEncoding: 'nested-arrays-v1', version: 1, updatedAt: 1, modifiedBy: 'ac', modifiedEmail: 'ac@ex.fr', deviceId: 'd', build: 't', schemaVersion: 10
  }), 'création d’une deuxième version 1 refusée');
});
