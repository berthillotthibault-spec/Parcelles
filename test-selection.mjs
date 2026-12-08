// Phase 2 (11) : sélection multiple et partage de lieux (selection.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelection, countLabel, placesFor, shareText, mapsLink, publicShareDoc, shareId, shareUrl, fromFirestoreRest, SHARE_MAX_PLACES} from './selection.js';

const square = (lng, lat) => ({type: 'Polygon', coordinates: [[[lng, lat], [lng + 0.01, lat], [lng + 0.01, lat + 0.01], [lng, lat + 0.01], [lng, lat]]]});
const data = {
  parcelles: [
    {id: 'p1', nom: 'Grand Champ', culture: 'Blé', surfaceHa: 12.5, geometry: square(4, 46)},
    {id: 'p2', nom: 'Sans contour'},
    {id: 'p3', nom: 'Supprimée', geometry: square(5, 47), deletedAt: 1}
  ],
  points: [
    {id: 'e1', type: 'Entrée de champ', parcelId: 'p1', latitude: 46.001, longitude: 4.002},
    {id: 'pt1', nom: 'Portail', type: 'Regard / équipement', note: 'Cadenas 1234', latitude: 46.123456789, longitude: 4.5},
    {id: 'pt2', type: 'À faire', latitude: null, longitude: null}
  ],
  interventions: [{id: 'w1', type: 'Fauche', parcelId: 'p1', plannedDate: '2026-12-10', status: 'À faire'}, {id: 'w2', type: 'Semis', parcelId: 'p2'}]
};

test('sélection : un genre à la fois, bascule et coche globale', () => {
  const s = createSelection();
  assert.equal(s.start('nope', 'x'), false);
  s.start('parcel', 'p1'); s.toggle('p2'); assert.deepEqual(s.ids, ['p1', 'p2']);
  s.toggle('p1'); assert.deepEqual(s.ids, ['p2']);
  s.start('point', 'pt1'); assert.equal(s.kind, 'point'); assert.deepEqual(s.ids, ['pt1'], 'changer de genre vide la sélection');
  s.start('point'); assert.deepEqual(s.ids, ['pt1'], 'même genre sans id : rien ne change');
  s.setAll(['a', 'b']); s.keepOnly(['b']); assert.deepEqual(s.ids, ['b']);
  s.clear(); assert.equal(s.kind, null); assert.equal(s.size, 0);
});

test('libellés au singulier et au pluriel, accord de « parcelle »', () => {
  assert.equal(countLabel('parcel', 1), '1 parcelle sélectionnée');
  assert.equal(countLabel('parcel', 3), '3 parcelles sélectionnées');
  assert.equal(countLabel('work', 2), '2 travaux sélectionnés');
  assert.equal(countLabel('point', 1), '1 point sélectionné');
});

test('lieux : entrée de champ d’abord, sinon centre du contour ; fiches sans position à part', () => {
  const parcels = placesFor('parcel', ['p1', 'p2', 'p3'], data);
  assert.equal(parcels.places.length, 1);
  assert.deepEqual([parcels.places[0].latitude, parcels.places[0].longitude], [46.001, 4.002]);
  assert.match(parcels.places[0].detail, /Blé · 12,5 ha · Entrée de champ/);
  assert.deepEqual(parcels.missing, ['Sans contour'], 'la parcelle supprimée est ignorée');
  const noEntry = placesFor('parcel', ['p1'], {...data, points: []});
  assert.ok(Math.abs(noEntry.places[0].latitude - 46.005) < 1e-9 && /Centre/.test(noEntry.places[0].detail));
  const pts = placesFor('point', ['pt1', 'pt2'], data);
  assert.equal(pts.places[0].name, 'Portail'); assert.match(pts.places[0].detail, /Regard.*Cadenas/);
  assert.deepEqual(pts.missing, ['À faire']);
  const works = placesFor('work', ['w1', 'w2'], data);
  assert.equal(works.places[0].name, 'Fauche · Grand Champ'); assert.match(works.places[0].detail, /prévu le 10\/12\/2026/);
  assert.deepEqual(works.missing, ['Semis · Sans contour']);
});

test('message : un lien de navigation par lieu, arrondi à 6 décimales, lien de la page en fin', () => {
  const {places} = placesFor('point', ['pt1'], data);
  assert.equal(mapsLink(places[0]), 'https://www.google.com/maps/search/?api=1&query=46.123457,4.5');
  const text = shareText([...places, ...placesFor('parcel', ['p1'], data).places], {title: 'Clôtures', link: 'https://x/partage.html#a'});
  assert.match(text, /^Clôtures\n\n1\. Portail \(/);
  assert.match(text, /\n2\. Grand Champ/);
  assert.match(text, /Carte : https:\/\/x\/partage\.html#a$/);
  assert.doesNotMatch(shareText(places), /^1\./m, 'un seul lieu : pas de numéro');
});

test('document public : seulement le nécessaire, bornes de taille et de durée', () => {
  const many = Array.from({length: 250}, (_, i) => ({name: `P${i}`.padEnd(120, 'x'), detail: 'd'.repeat(400), latitude: 46.1234567, longitude: 4}));
  const d = publicShareDoc(many, {title: '  ', days: 99, now: 1000});
  assert.equal(d.places.length, SHARE_MAX_PLACES);
  assert.equal(d.title, 'Lieux partagés');
  assert.equal(d.places[0].name.length, 80); assert.equal(d.places[0].detail.length, 280);
  assert.equal(d.places[0].lat, 46.123457);
  assert.equal(d.expiresAtMs, 1000 + 7 * 86400000, 'durée inconnue : 7 jours');
  assert.equal(publicShareDoc(many, {days: 30, now: 0}).expiresAtMs, 30 * 86400000);
  assert.deepEqual(Object.keys(d.places[0]), ['name', 'detail', 'lat', 'lng']);
});

test('identifiant de 24 caractères alphanumériques et URL de la page', () => {
  const id = shareId();
  assert.match(id, /^[A-Za-z0-9]{24}$/);
  assert.notEqual(id, shareId());
  assert.equal(shareUrl('abc', 'http://localhost:8080/'), 'http://localhost:8080/partage.html#abc');
  assert.equal(shareUrl('abc'), 'https://berthillotthibault-spec.github.io/Parcelles/partage.html#abc');
});

test('lecture du document REST de Firestore', () => {
  const rest = {fields: {
    title: {stringValue: 'Clôtures'},
    expiresAt: {timestampValue: '2026-12-15T10:00:00Z'},
    places: {arrayValue: {values: [
      {mapValue: {fields: {name: {stringValue: 'Portail'}, detail: {stringValue: ''}, lat: {doubleValue: 46.1}, lng: {integerValue: '4'}}}},
      {mapValue: {fields: {name: {stringValue: 'Cassé'}, lat: {stringValue: 'x'}}}}
    ]}}
  }};
  const s = fromFirestoreRest(rest);
  assert.equal(s.title, 'Clôtures');
  assert.equal(s.expiresAt, Date.parse('2026-12-15T10:00:00Z'));
  assert.deepEqual(s.places, [{name: 'Portail', detail: '', lat: 46.1, lng: 4}]);
  assert.deepEqual(fromFirestoreRest({}), {title: 'Lieux partagés', places: [], expiresAt: 0});
});
