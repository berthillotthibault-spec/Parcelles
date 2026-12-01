// Avertissement SIREN (10.43.2) : un client qui semble professionnel sans SIREN est signalé dès maintenant,
// même si le type « Professionnel » n'est pas coché sur la facture (obligation au 1er septembre 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import {looksProfessional, clientSirenMissing} from './invoices.js';

test('noms professionnels reconnus, particuliers ignorés', () => {
  for (const n of ['GAEC du Bois', 'EARL des Prés', 'SCEA La Côte', 'Commune de Malafretaz', 'Coopérative agricole', 'CUMA de la Vallée', 'SARL Transports'])
    assert.equal(looksProfessional(n), true, n);
  for (const n of ['Mme Durand', 'Paul Martin', '', null]) assert.equal(looksProfessional(n), false, String(n));
});

test('fiche client : SIREN manquant seulement pour un professionnel sans SIREN ni TVA française', () => {
  assert.equal(clientSirenMissing({name: 'GAEC du Bois'}), true);
  assert.equal(clientSirenMissing({name: 'GAEC du Bois', siren: '732 829 320'}), false);
  assert.equal(clientSirenMissing({name: 'GAEC du Bois', vatNumber: 'FR12732829320'}), false);
  assert.equal(clientSirenMissing({name: 'Mme Durand'}), false);
  assert.equal(clientSirenMissing(null), false);
});
