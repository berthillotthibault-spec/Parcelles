// Rejets de synchronisation rendus visibles (sync.js) : une opération refusée par le rôle reste en erreur
// (au lieu d'être marquée « faite » en silence), et une fiche distante invalide n'arrête plus le pull.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SyncService} from './sync.js';

function fakeStore(queue, role) {
  const store = {
    logs: [],
    state: {preferences: {workspaceId: 'w1', syncEnabled: true, cloudRole: role}, metadata: {}, queue, clients: [], animals: [], journal: []},
    snapshot() { return JSON.parse(JSON.stringify(this.state)); },
    get(type, id) { return (this.state[type] || []).find(item => item.id === id) || null; },
    async mutate(label, fn) { return fn(this.state); },
    log(type, message, details) { this.logs.push({type, message, details}); },
    applyRemoteMany: null
  };
  return store;
}

function serviceFor(store, {uid = 'u1', role = 'operator'} = {}) {
  const sync = new SyncService(store);
  sync.status = {configured: true, connected: true};
  sync.member = {id: uid, role};
  sync.user = {uid, email: ''};
  return sync;
}

test('pousse : une opération refusée par le rôle reste en erreur, jamais marquée faite en silence', async () => {
  const queue = [{id: 'op1', entity: 'clients', entityId: 'c1', action: 'create', status: 'pending', nextRetryAt: 0, attempts: 0, payload: {id: 'c1', name: 'Dupont'}}];
  const store = fakeStore(queue, 'operator');
  const sync = serviceFor(store, {role: 'operator'});
  const result = await sync.pushPending();
  assert.equal(result.sent, 0);
  const item = store.state.queue[0];
  assert.equal(item.status, 'error');
  assert.match(item.lastError, /Refusé par le rôle « Opérateur terrain »/);
  assert.match(item.lastError, /clients/);
});

test('pousse : un rôle qui peut écrire le type n’est pas refusé', async () => {
  const queue = [{id: 'op2', entity: 'clients', entityId: 'c2', action: 'create', status: 'pending', nextRetryAt: 0, attempts: 0, payload: {id: 'c2', name: 'Martin'}}];
  const store = fakeStore(queue, 'editor');
  const sync = serviceFor(store, {role: 'editor'});
  // Pas de Firestore dans ce test : l'opération doit sortir du refus de rôle et échouer plus loin (lecture distante).
  sync.db = null;
  await sync.pushPending();
  const item = store.state.queue[0];
  assert.notEqual(item.status, 'done');
  assert.doesNotMatch(item.lastError || '', /Refusé par le rôle/);
});

test('pull : une fiche distante invalide est écartée et journalisée sans bloquer les autres', async () => {
  const store = fakeStore([], 'owner');
  store.applyRemoteMany = async items => items.map(item => (item.entity.id === 'bad'
    ? {error: new Error('Numéro national invalide (FR suivi de 10 chiffres)')}
    : {applied: true, entity: item.entity}));
  const sync = serviceFor(store, {role: 'owner', uid: 'u1'});
  const docs = [
    {id: 'animals__a1', data: () => ({entityType: 'animals', entityId: 'a1', payload: {id: 'a1', nationalId: 'FR0123456789', version: 1, updatedAt: 1}})},
    {id: 'animals__bad', data: () => ({entityType: 'animals', entityId: 'bad', payload: {id: 'bad', nationalId: 'XX', version: 1, updatedAt: 1}})},
    {id: 'clients__c1', data: () => ({entityType: 'clients', entityId: 'c1', payload: {id: 'c1', name: 'Dupont', version: 1, updatedAt: 1}})}
  ];
  const result = await sync.applyPulledDocs(docs, {last: 0, serverLast: 0});
  assert.equal(result.pulled, 2);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].entityType, 'animals');
  assert.equal(result.rejected[0].entityId, 'bad');
  assert.match(result.rejected[0].message, /Numéro national invalide/);
  const log = store.logs.find(entry => entry.type === 'sync-rejected');
  assert.ok(log, 'le rejet doit apparaître dans le journal');
  assert.equal(log.details.items.length, 1);
});
