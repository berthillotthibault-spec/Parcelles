// Recherche de client (Facturation › Clients) : filtre pur clientMatchesQuery, sans navigateur.
// Données fictives uniquement (ferme de démonstration).
import test from 'node:test';
import assert from 'node:assert/strict';
import {clientMatchesQuery, clientsOverview} from './billing-hub.js';

const CLIENTS = [
  {id: 'c1', name: 'GAEC du Bois', address: 'Le Bois\n01000 Bourg-en-Bresse', contact: 'Paul Martin', email: 'gaec@exemple.fr', phone: '06 12 34 56 78', kind: 'pro', siren: '732829320'},
  {id: 'c2', name: 'Mme Élodie Durand', address: '3 rue Haute\n01340 Foissiat', billingEmail: 'compta@exemple.fr', kind: 'particulier'},
  {id: 'c3', name: 'SCEA des Prés', address: 'Les Prés\n01340 Malafretaz', email: 'scea@exemple.fr', kind: 'pro', vatNumber: 'FR12552100554'},
  {id: 'c4', name: 'Archivé', email: 'vieux@exemple.fr', archived: true}
];
const ids = query => CLIENTS.filter(c => clientMatchesQuery(c, query)).map(c => c.id);

test('recherche vide : tous les clients, espaces seuls compris', () => {
  assert.deepEqual(ids(''), ['c1', 'c2', 'c3', 'c4']);
  assert.deepEqual(ids('   '), ['c1', 'c2', 'c3', 'c4']);
});

test('nom : casse et accents ignorés', () => {
  assert.deepEqual(ids('gaec'), ['c1']);
  assert.deepEqual(ids('ELODIE'), ['c2']);
  assert.deepEqual(ids('elodie durand'), ['c2']);
  assert.deepEqual(ids('des pres'), ['c3']);
});

test('commune : tirée des adresses, avec ou sans code postal', () => {
  assert.deepEqual(ids('foissiat'), ['c2']);
  assert.deepEqual(ids('01340'), ['c2', 'c3']);
  assert.deepEqual(ids('bourg'), ['c1']);
});

test('SIREN, SIRET et TVA : avec ou sans espaces', () => {
  assert.deepEqual(ids('732829320'), ['c1']);
  assert.deepEqual(ids('732 829 320'), ['c1']);
  assert.deepEqual(ids('FR12 552100554'), ['c3']);
  assert.deepEqual(ids('552100554'), ['c3']);
});

test('téléphone et contact : avec ou sans séparateurs', () => {
  assert.deepEqual(ids('06 12 34'), ['c1']);
  assert.deepEqual(ids('0612345678'), ['c1']);
  assert.deepEqual(ids('paul martin'), ['c1']);
});

test('e-mail : adresse de facturation et adresse principale', () => {
  assert.deepEqual(ids('compta@exemple'), ['c2']);
  assert.deepEqual(ids('scea@exemple.fr'), ['c3']);
});

test('plusieurs mots : tous doivent correspondre, aucun résultat sans correspondance', () => {
  assert.deepEqual(ids('durand foissiat'), ['c2']);
  assert.deepEqual(ids('durand bourg'), []);
  assert.deepEqual(ids('zzzz'), []);
});

test('clientsOverview : clients archivés exclus, filtre appliqué', () => {
  const state = {clients: CLIENTS, invoices: [], documents: []};
  const all = clientsOverview(state, {today: '2026-05-12'}).map(c => c.id).sort();
  assert.deepEqual(all, ['c1', 'c2', 'c3']);
  assert.deepEqual(clientsOverview(state, {today: '2026-05-12', query: 'prés'}).map(c => c.id), ['c3']);
});
