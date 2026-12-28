// Le brief du matin à écouter (10.68) : météo, trois travaux au plus, un créneau de traitement, en moins de quarante secondes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {isMorning, morningScript} from './morning-listen.js';

const at = (h, m = 0) => new Date(2027, 4, 12, h, m), TODAY = '2027-05-12', HOUR = 3600000; // 12 mai 2027, un mercredi
const plain = text => String(text).replace(/[\u00a0\u202f]/g, ' ');
const say = (data, weather, options) => plain(morningScript(data, weather, options)?.text ?? '');

// Vent faible jusqu'à midi, 28 km/h ensuite : un seul créneau de traitement, le matin.
function forecast(now, {windy = 12, loadedAt = now.getTime()} = {}) {
  const base = new Date(now); base.setHours(0, 0, 0, 0);
  const h = {time: [], precipitation: [], wind_speed_10m: [], temperature_2m: [], relative_humidity_2m: [], precipitation_probability: []};
  for (let i = 0; i < 48; i++) {
    h.time.push(new Date(base.getTime() + i * HOUR).toISOString()); h.precipitation.push(0);
    h.wind_speed_10m.push(i % 24 >= windy ? 28 : 8); h.temperature_2m.push(15); h.relative_humidity_2m.push(70); h.precipitation_probability.push(5);
  }
  return {loadedAt, current: {temperature_2m: 12.4, wind_speed_10m: 8}, hourly: h};
}
const work = (id, parcelId, type, startTime = '', extra = {}) => ({id, parcelId, type, date: TODAY, plannedDate: TODAY, status: 'À faire', startTime, ...extra});
const farm = (interventions, extra = {}) => ({
  exploitation: {nom: 'Ferme'}, preferences: {}, tasks: [], grazingSessions: [], stockItems: [], materiels: [], observations: [],
  parcelles: [{id: 'p1', nom: 'La Verchère'}, {id: 'p2', nom: 'Grand Champ'}, {id: 'p3', nom: 'Le Pré Bas'}, {id: 'p4', nom: 'La Côte'}], interventions, ...extra
});

test('le bouton n’existe que le matin : de 5 h à 11 h', () => {
  assert.deepEqual([4, 5, 7, 10, 11, 15, 22].map(h => isMorning(at(h, 59))), [false, true, true, true, false, false, false]);
});

test('météo, travaux dans l’ordre avec leur heure et leur parcelle, puis le créneau de traitement', () => {
  const text = say(farm([work('b', 'p2', 'Désherbage', '14:00', {isPhytosanitary: true}), work('a', 'p1', 'Fauche', '08:30')]), forecast(at(7)), {now: at(7).getTime()});
  assert.match(text, /^Bonjour\. Mercredi 12 mai\. /);
  assert.match(text, /vent 8 kilomètres à l’heure, 12 degrés/);
  assert.match(text, /Deux travaux aujourd’hui : à 8 h 30, fauche sur La Verchère ; à 14 h, désherbage sur Grand Champ\./);
  assert.match(text, /Pour traiter, créneau favorable jusqu’à 12 h, à confirmer sur place\.$/);
  assert.ok(!/km\/h|°C|«|»/.test(text), 'rien qu’une voix lirait mal');
});

test('le prénom est dit s’il est connu, trois travaux au plus, le reste est compté', () => {
  const data = farm([work('a', 'p1', 'Fauche'), work('b', 'p2', 'Semis'), work('c', 'p3', 'Clôture'), work('d', 'p4', 'Semis'), work('e', 'p1', 'Fanage')], {preferences: {userName: 'Camille'}});
  const text = say(data, forecast(at(7)), {now: at(7).getTime()});
  assert.match(text, /^Bonjour Camille\./); assert.match(text, /Cinq travaux aujourd’hui : /); assert.match(text, /, et deux autres\./);
  assert.equal(text.match(/ sur /g).length, 3);
});

test('une tâche du jour est dite comme un travail, un retard est signalé à part', () => {
  const data = farm([work('a', 'p1', 'Fauche'), work('r', 'p2', 'Semis', '', {date: '2027-05-04', plannedDate: '2027-05-04'})], {tasks: [{id: 't', title: 'Appeler le vétérinaire', dueDate: TODAY, status: 'À faire'}]});
  const text = say(data, forecast(at(7)), {now: at(7).getTime()});
  assert.match(text, /Deux travaux aujourd’hui : fauche sur La Verchère ; appeler le vétérinaire\./);
  assert.match(text, /Un travail en retard : semis sur Grand Champ\./);
});

test('sans traitement sur la ferme, pas de créneau de traitement ; sans créneau, il est dit', () => {
  const now = at(7).getTime();
  assert.ok(!/traiter/.test(say(farm([work('a', 'p1', 'Fauche')]), forecast(at(7)), {now})));
  assert.match(say(farm([work('a', 'p1', 'Fongicide', '', {isPhytosanitary: true})]), forecast(at(7), {windy: 0}), {now}), /Pas de créneau favorable pour traiter aujourd’hui\./);
});

test('rien de prévu, météo absente ou trop vieille : dit simplement, jamais inventé', () => {
  const now = at(7).getTime(), none = say(farm([]), null, {now});
  assert.match(none, /Rien de prévu aujourd’hui\./); assert.match(none, /Météo pas encore chargée\./);
  const old = say(farm([work('a', 'p1', 'Fongicide', '', {isPhytosanitary: true})]), forecast(at(7), {loadedAt: now - 20 * HOUR}), {now});
  assert.match(old, /Météo pas à jour\./); assert.ok(!/degrés|créneau/.test(old));
});

test('durée annoncée : arrondie à cinq secondes, jamais plus de quarante', () => {
  const full = farm(Array.from({length: 9}, (_, i) => work(`w${i}`, 'p1', 'Désherbage mécanique', '08:30', {isPhytosanitary: true})));
  const {seconds} = morningScript(full, forecast(at(7)), {now: at(7).getTime()});
  assert.equal(seconds % 5, 0); assert.ok(seconds >= 10 && seconds <= 40, String(seconds));
});
