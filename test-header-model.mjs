import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHeaderModel, headerDateLabel, headerWeatherLabel} from './header-model.js';

const weather = {
  current: {temperature: 9.4},
  days: [
    {date: '2026-11-24', rainMm: 0, rainProbability: 10, windKmh: 12, gustKmh: 20},
    {date: '2026-11-25', rainMm: 4, rainProbability: 80, windKmh: 12, gustKmh: 20},
  ],
};

test('date courte en français, sans décalage de fuseau', () => {
  assert.equal(headerDateLabel('2026-11-24'), 'mar.\u00A024\u00A0nov.');
  assert.equal(headerDateLabel('2026-02-01'), 'dim.\u00A01\u00A0févr.');
  assert.equal(headerDateLabel('pas une date'), '');
});

test('météo du jour seulement, arrondie, pluie prioritaire sur vent', () => {
  assert.equal(headerWeatherLabel(weather, '2026-11-24'), '9\u00A0°C\u00A0· Pas\u00A0de\u00A0pluie');
  assert.equal(headerWeatherLabel(weather, '2026-11-25'), '9\u00A0°C\u00A0· Pluie\u00A0prévue');
  assert.equal(headerWeatherLabel(weather, '2026-11-26'), '');
  assert.equal(headerWeatherLabel(null, '2026-11-24'), '');
  const windy = {current: {}, days: [{date: '2026-11-24', rainMm: 0, rainProbability: 0, windKmh: 30, gustKmh: 80}]};
  assert.equal(headerWeatherLabel(windy, '2026-11-24'), 'Vent\u00A0fort');
});

test('sous-titre A : météo · date · campagne, sans météo si absente', () => {
  const m = buildHeaderModel({farmName: 'Les Noues', today: '2026-11-24', weather});
  assert.equal(m.subtitleA, '9\u00A0°C\u00A0· Pas\u00A0de\u00A0pluie\u00A0· mar.\u00A024\u00A0nov.\u00A0· 2026/27');
  const sansMeteo = buildHeaderModel({today: '2026-11-24', weather: null});
  assert.equal(sansMeteo.subtitleA, 'mar.\u00A024\u00A0nov.\u00A0· 2026/27');
});

test('campagne : reprise de campaignFor (bascule au 1er août)', () => {
  assert.equal(buildHeaderModel({today: '2026-07-31'}).campaign, '2025/26');
  assert.equal(buildHeaderModel({today: '2026-08-01'}).campaign, '2026/27');
});

test('style B : météo dans le titre, synchro et date sur la deuxième ligne', () => {
  const m = buildHeaderModel({today: '2026-11-24', weather});
  assert.equal(m.titleMeteoB, '\u00A0· 9\u00A0°C\u00A0· Pas\u00A0de\u00A0pluie');
  assert.equal(m.subtitleB, 'À jour\u00A0· mar.\u00A024\u00A0nov.\u00A0· 2026/27');
  assert.equal(buildHeaderModel({today: '2026-11-24', sync: 'offline'}).subtitleB, 'Hors ligne\u00A0· mar.\u00A024\u00A0nov.\u00A0· 2026/27');
});

test('nom par défaut, synchro inconnue ramenée à « ok »', () => {
  const m = buildHeaderModel({farmName: '   ', today: '2026-11-24', sync: 'n-importe-quoi'});
  assert.equal(m.farmName, 'Mon exploitation');
  assert.equal(m.syncTone, 'ok');
  assert.equal(m.syncLabel, 'À jour');
  assert.equal(buildHeaderModel({today: '2026-11-24', sync: 'local'}).syncLabel, '100\u00A0% local');
});

test('pastille de notifications : vide à 0, plafonnée à 99+', () => {
  assert.equal(buildHeaderModel({today: '2026-11-24', notifications: 0}).notifCount, 0);
  assert.equal(buildHeaderModel({today: '2026-11-24', notifications: 6}).notifLabel, '6');
  assert.equal(buildHeaderModel({today: '2026-11-24', notifications: 250}).notifLabel, '99+');
  assert.equal(buildHeaderModel({today: '2026-11-24', notifications: -3}).notifCount, 0);
});

test('date absente : repli sur now (jour local)', () => {
  const m = buildHeaderModel({now: new Date(2026, 10, 24, 10).getTime()});
  assert.equal(m.campaign, '2026/27');
  assert.equal(m.dateLabel, 'mar.\u00A024\u00A0nov.');
});

test('date et sous-titres : une date ne se coupe pas, les groupes sont séparés par « · »', () => {
  const m = buildHeaderModel({today: '2026-11-24', weather, sync: 'local'});
  assert.ok(!m.dateLabel.includes(' '));
  assert.deepEqual(m.subtitleA.split('\u00A0· '), ['9\u00A0°C', 'Pas\u00A0de\u00A0pluie', 'mar.\u00A024\u00A0nov.', '2026/27']);
});
