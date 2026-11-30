// Bloc météo de l'accueil (home-weather-strip.js) : modèle pur, fenêtre 24 h, rendu A et B.
import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherStripModel, renderWeatherStripA, renderWeatherStripB, weatherStripHTML, rainNext24h, hourLabel, clockLabel} from './home-weather-strip.js';

const HOUR = 3600000;
const pad = n => String(n).padStart(2, '0');
// 7 octobre 2026 à 08:00 heure locale ; les horodatages sans décalage sont lus en heure locale.
const NOW = new Date(2026, 9, 7, 8, 0).getTime();

// Prévision horaire d'une journée : heures favorables de 9 h à 22 h exclu, vent fort les autres heures.
// Hors de la plage favorable : vent fort (pas de pluie, pour ne pas interrompre la fenêtre « pluie dans les 6 h »).
function dayWeather({favorableFrom = 9, favorableTo = 22, windOutside = 25, now = NOW, rainValue = null} = {}) {
  const time = [], temperature_2m = [], relative_humidity_2m = [], wind_speed_10m = [], wind_gusts_10m = [], precipitation = [], cloud_cover = [];
  for (let i = -1; i < 26; i++) {
    const d = new Date(now); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + i);
    const h = d.getHours(), fav = h >= favorableFrom && h < favorableTo;
    time.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:00`);
    temperature_2m.push(15); relative_humidity_2m.push(70); wind_speed_10m.push(fav ? 5 : windOutside); wind_gusts_10m.push(fav ? 8 : windOutside + 5);
    cloud_cover.push(50);
    precipitation.push(rainValue ?? 0);
  }
  return {
    loadedAt: now,
    current: {temperature_2m: 6, relative_humidity_2m: 98, wind_speed_10m: 5.6, weather_code: 45},
    hourly: {time, temperature_2m, relative_humidity_2m, wind_speed_10m, wind_gusts_10m, precipitation, cloud_cover}
  };
}

test('sans prévision : état vide avec Actualiser', () => {
  const model = weatherStripModel({weather: null, now: NOW});
  assert.equal(model.state, 'empty');
  assert.equal(model.action, 'refresh-weather');
  const html = weatherStripHTML({weather: null, now: NOW, style: 'terroir'});
  assert.match(html, /data-action="refresh-weather"/);
  assert.match(html, />Actualiser</);
  assert.match(html, /ws-empty/);
});

test('prévision de plus de 48 h : état vide, message « trop ancienne »', () => {
  const weather = dayWeather({now: NOW - 60 * HOUR});
  const model = weatherStripModel({weather, now: NOW});
  assert.equal(model.state, 'empty');
  assert.match(model.message, /trop ancienne/);
});

test('prévision de plus de 6 h : état périmé sans créneau', () => {
  const weather = dayWeather({now: NOW - 8 * HOUR});
  const model = weatherStripModel({weather, now: NOW});
  assert.equal(model.state, 'stale');
  assert.equal(model.window, null);
  assert.equal(model.action, 'refresh-weather');
});

test('piste 24 h : repère Maintenant à 8 h sur 24 h, fenêtre de 9 h à 22 h', () => {
  const weather = dayWeather();
  const model = weatherStripModel({weather, now: NOW, sky: 'Brouillard'});
  assert.equal(model.state, 'ready');
  assert.ok(Math.abs(model.track.now - 100 * 8 / 24) < 0.01, 'repère à 8/24');
  assert.ok(model.window, 'une fenêtre favorable existe');
  assert.equal(hourLabel(model.window.start), '09 h');
  assert.equal(hourLabel(model.window.end), '22 h');
  assert.ok(Math.abs(model.track.left - 100 * 9 / 24) < 0.01, 'fenêtre commence à 9/24');
  assert.ok(Math.abs(model.track.width - 100 * 13 / 24) < 0.01, 'fenêtre dure 13 h');
  assert.equal(model.windowLabel, 'Traitement possible 09 h – 22 h');
  assert.equal(model.track.nowLabel, 'Maintenant · 8:00');
});

test('pas de créneau quand toute la journée est pluvieuse', () => {
  const weather = dayWeather({favorableFrom: 0, favorableTo: 0});
  const model = weatherStripModel({weather, now: NOW});
  assert.equal(model.window, null);
  assert.equal(model.windowLabel, 'Pas de créneau favorable aujourd’hui');
  assert.equal(model.track.width, 0);
});

test('pluie sur 24 h : somme à partir de -1 h, valeurs en mm', () => {
  const weather = dayWeather({rainValue: 0.5});
  const rain = rainNext24h(weather, NOW);
  assert.equal(rain, 12.5);
  assert.equal(rainNext24h({hourly: {}}, NOW), null);
});

test('phrase et ligne d’état : valeurs en français, sans décimale superflue', () => {
  const model = weatherStripModel({weather: dayWeather(), now: NOW, sky: 'brouillard'});
  assert.equal(model.sentence, 'Brouillard, 6 °C, vent 5,6 km/h.');
  assert.equal(model.stateLine, 'brouillard · 98 %');
  assert.match(model.surtitle, /^Pluie \d+(,\d)? mm\/24 h · humidité 98 %$/);
});

test('rendu A : surtitre « Ce matin », piste avec fenêtre brand et échelle 0 h / 24 h', () => {
  const html = renderWeatherStripA(weatherStripModel({weather: dayWeather(), now: NOW, sky: 'Brouillard'}));
  assert.match(html, /id="weather-strip"/);
  assert.match(html, /data-style="terroir"/);
  assert.match(html, /<span class="ws-kicker">Ce matin<\/span>/);
  assert.match(html, /class="ws-window"/);
  assert.match(html, /class="ws-now"/);
  assert.match(html, /0 h/);
  assert.match(html, /24 h/);
  assert.match(html, /Maintenant · 8:00/);
  assert.match(html, /09 h – 22 h · vent faible, sec/);
});

test('rendu B : température en grand, libellé « Traitement possible » et piste', () => {
  const html = renderWeatherStripB(weatherStripModel({weather: dayWeather(), now: NOW, sky: 'Brouillard'}));
  assert.match(html, /data-style="champ"/);
  assert.match(html, /<span class="ws-b-temp">6°<\/span>/);
  assert.match(html, /Traitement possible 09 h – 22 h/);
  assert.match(html, /class="ws-track"/);
  assert.match(html, /<b>Brouillard · 98 %<\/b>/);
});

test('échappement : texte saisi ou météo ne casse pas le HTML', () => {
  const model = weatherStripModel({weather: dayWeather(), now: NOW, sky: '<img src=x onerror=alert(1)>'});
  const html = renderWeatherStripB(model);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('aucune couleur en dur dans le HTML généré', () => {
  const html = weatherStripHTML({weather: dayWeather(), now: NOW, sky: 'Brouillard', style: 'champ'}) + weatherStripHTML({weather: dayWeather(), now: NOW, sky: 'Brouillard'});
  assert.doesNotMatch(html, /#[0-9a-fA-F]{3,6}\b/);
  assert.doesNotMatch(html, /style="[^"]*color:/);
});

test('libellés d’heure', () => {
  assert.equal(hourLabel(new Date(2026, 9, 7, 9, 0).getTime()), '09 h');
  assert.equal(hourLabel(new Date(2026, 9, 7, 9, 30).getTime()), '09 h 30');
  assert.equal(clockLabel(new Date(2026, 9, 7, 9, 5).getTime()), '9:05');
});
