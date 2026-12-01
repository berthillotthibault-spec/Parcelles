// Planification du renouvellement hors ligne (maj-auto 2) : lots bornés, manquantes d’abord, sans réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import {RENEW_MAX_TILES_PER_SESSION, TILE_REFRESH_AGE_MS, planRenewalBatch} from './offline-map.js';

const DAY = 24 * 3600 * 1000, NOW = Date.UTC(2026, 11, 1, 8);
const urls = n => Array.from({length: n}, (_, i) => `https://data.geopf.fr/wmts?TILE=${i}`);
const headers = (at, size = 1000) => new Headers({'x-parcelles-cached-at': String(at), 'x-parcelles-size': String(size)});

test('planRenewalBatch : la borne par session est de 48 tuiles et ne dépasse jamais', () => {
  assert.equal(RENEW_MAX_TILES_PER_SESSION, 48);
  const list = urls(200);
  const cache = new Map(list.map(u => [u, headers(NOW - 40 * DAY)]));
  const plan = planRenewalBatch(list, cache, {now: NOW});
  assert.equal(plan.urls.length, 48);
  assert.equal(plan.due, 200);
  assert.equal(plan.stale, 200);
  assert.equal(plan.missing, 0);
  assert.equal(plan.left, 152);
  assert.equal(plan.total, 200);
  assert.equal(plan.bytes, 200 * 1000, 'taille du cache sur toutes les tuiles prévues');
});

test('planRenewalBatch : les tuiles manquantes passent avant les tuiles anciennes', () => {
  const list = urls(10);
  const cache = new Map();
  list.slice(0, 5).forEach(u => cache.set(u, headers(NOW - 40 * DAY)));
  list.slice(5, 8).forEach(u => cache.set(u, headers(NOW - 2 * DAY)));
  const plan = planRenewalBatch(list, cache, {now: NOW, maxTiles: 4});
  assert.equal(plan.missing, 2);
  assert.equal(plan.stale, 5);
  assert.deepEqual(plan.urls, [list[8], list[9], list[0], list[1]]);
  assert.equal(plan.left, 3);
});

test('planRenewalBatch : cache à jour, rien à faire ; seuil de 30 jours', () => {
  const list = urls(3);
  const fresh = new Map(list.map(u => [u, headers(NOW - 29 * DAY)]));
  assert.deepEqual(planRenewalBatch(list, fresh, {now: NOW}).urls, []);
  assert.equal(planRenewalBatch(list, fresh, {now: NOW}).due, 0);
  const old = new Map(list.map(u => [u, headers(NOW - 31 * DAY)]));
  assert.equal(planRenewalBatch(list, old, {now: NOW}).due, 3);
  assert.equal(TILE_REFRESH_AGE_MS, 30 * DAY);
});

test('planRenewalBatch : maxTiles 0 ou invalide, aucune tuile demandée mais le total reste exact', () => {
  const list = urls(5);
  assert.deepEqual(planRenewalBatch(list, new Map(), {now: NOW, maxTiles: 0}).urls, []);
  assert.equal(planRenewalBatch(list, new Map(), {now: NOW, maxTiles: 0}).due, 5);
  assert.deepEqual(planRenewalBatch(list, new Map(), {now: NOW, maxTiles: -3}).urls, []);
  assert.equal(planRenewalBatch(list, new Map(), {now: NOW, maxTiles: 'x'}).urls.length, 0);
});

test('planRenewalBatch : URL en double comptées une fois, en-têtes absents ou simples objets tolérés', () => {
  const list = [urls(1)[0], urls(1)[0]];
  const plan = planRenewalBatch(list, new Map(), {now: NOW});
  assert.equal(plan.total, 1);
  assert.equal(plan.missing, 1);
  const plain = new Map([[list[0], {'x-parcelles-cached-at': String(NOW - 1 * DAY), 'x-parcelles-size': '42'}]]);
  const done = planRenewalBatch(list, plain, {now: NOW});
  assert.equal(done.due, 0);
  assert.equal(done.bytes, 42);
});

test('planRenewalBatch : sans liste ni cache, rien à planifier (hors ligne ou carte vide)', () => {
  const plan = planRenewalBatch(undefined, undefined, {now: NOW});
  assert.deepEqual(plan.urls, []);
  assert.equal(plan.due, 0);
  assert.equal(plan.total, 0);
});
