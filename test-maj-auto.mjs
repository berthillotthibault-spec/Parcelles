// Tests de la mise à jour automatique des données (chantier maj-auto) : prochaine vérification,
// sources en direct, avis de millésime RPG, reprise après échec et hors ligne.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutoUpdater} from './auto-update.js';
import {referenceNextCheckLine, referenceStatusHtml, liveSourcesHtml, LIVE_SOURCES, rpgImportedMillesimes, rpgMillesimeNotice} from './reference-status-ui.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

function memStorage() {
  const map = new Map();
  return {map, getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k)};
}

test('referenceNextCheckLine : jamais vérifiée, en cours, date future, échéance dépassée', () => {
  const now = Date.UTC(2026, 10, 20, 10);
  assert.match(referenceNextCheckLine({okAt: null, ttlMs: DAY}, now), /jamais vérifiée/);
  assert.equal(referenceNextCheckLine({okAt: now, ttlMs: DAY, pending: true}, now), 'vérification en cours');
  const future = referenceNextCheckLine({okAt: now, ttlMs: 3 * DAY}, now);
  assert.match(future, /^prochaine vérification après le \d{2}\/\d{2}\/2026$/);
  assert.match(referenceNextCheckLine({okAt: now - 5 * DAY, ttlMs: DAY}, now), /au prochain démarrage ou retour en ligne/);
  // Une durée invalide ne produit ni date absurde ni NaN.
  assert.doesNotMatch(referenceNextCheckLine({okAt: now, ttlMs: NaN}, now), /NaN|Invalid/);
});

test('referenceStatusHtml : prochaine vérification par source et sources en direct', () => {
  const okAt = Date.UTC(2026, 10, 3, 12);
  const html = referenceStatusHtml([
    {id: 'fuel-price', label: 'Prix gazole', origin: 'cache', okAt, version: '2026-11-03', ttlMs: DAY, stale: false, error: null, pending: false}
  ], okAt + HOUR);
  assert.match(html, /class="ref-next"/);
  assert.match(html, /prochaine vérification après le 04\/11\/2026/);
  assert.match(html, /Sources en direct/);
  for (const source of LIVE_SOURCES) assert.match(html, new RegExp(`data-live="${source.id}"`));
  // Un seul bouton « Vérifier » : celui de la source du registre, aucun sur les sources en direct.
  assert.equal(html.match(/data-action="ref-refresh"/g).length, 1);
});

test('sources en direct : identifiants uniques, texte échappé, sans bouton de vérification', () => {
  const ids = LIVE_SOURCES.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  const html = liveSourcesHtml([{id: 'x"y', label: '<b>Couche</b>', detail: 'a & b'}]);
  assert.match(html, /&lt;b&gt;Couche&lt;\/b&gt;/);
  assert.match(html, /a &amp; b/);
  assert.doesNotMatch(html, /ref-refresh/);
});

test('rpgImportedMillesimes : compte par millésime, ignore saisies manuelles et supprimées', () => {
  const parcels = [
    {source: 'rpg', sourceId: 'rpg:2024:parcel:A1'},
    {source: 'rpg', sourceId: 'rpg:2024:parcel:A2'},
    {source: 'rpg', sourceId: 'rpg:2025:parcel:B1'},
    {source: 'rpg', sourceId: 'rpg:2025:parcel:B2', deletedAt: 1},
    {source: 'local', sourceId: 'rpg:2030:parcel:Z'},
    {source: 'rpg', sourceId: 'autre'},
    null
  ];
  assert.deepEqual(rpgImportedMillesimes(parcels), {2024: 2, 2025: 1});
  assert.deepEqual(rpgImportedMillesimes(undefined), {});
});

test('rpgMillesimeNotice : avis si un millésime plus récent est publié, rien sinon', () => {
  const parcels = [{source: 'rpg', sourceId: 'rpg:2024:parcel:A1'}, {source: 'rpg', sourceId: 'rpg:2024:parcel:A2'}];
  const behind = rpgMillesimeNotice(parcels, 2025);
  assert.equal(behind.behind, true);
  assert.equal(behind.latest, 2025);
  assert.equal(behind.total, 2);
  assert.equal(behind.text, 'RPG 2025 disponible, vos parcelles viennent du RPG 2024 (2 parcelles).');
  const upToDate = rpgMillesimeNotice(parcels, 2024);
  assert.equal(upToDate.behind, false);
  assert.match(upToDate.text, /à jour/);
  // Pas de parcelles RPG, ou dernier millésime inconnu : aucun avis, aucune réimportation proposée.
  assert.equal(rpgMillesimeNotice([], 2025).text, '');
  assert.equal(rpgMillesimeNotice(parcels, null).behind, false);
});

test('reprise après échec : la dernière bonne valeur reste, une valeur invalide ne l’écrase jamais', async () => {
  let t = Date.UTC(2026, 10, 1, 8);
  const clock = () => t;
  const online = {v: true};
  let mode = 'ok';
  let calls = 0;
  const updater = createAutoUpdater({storage: memStorage(), fetch: async () => ({ok: true}), now: clock, online: () => online.v});
  updater.register({
    id: 'carb', label: 'Carburant', ttlMs: DAY, failBackoffMs: HOUR,
    embedded: {value: 1.7, version: 'défaut', label: 'défaut'},
    check: async () => {
      calls++;
      if (mode === 'ok') return {value: 1.8, version: '2026-11-01'};
      if (mode === 'invalid') return {value: undefined};
      throw new Error('HTTP 503');
    }
  });
  await updater.ensure('carb');
  assert.equal(updater.value('carb'), 1.8);

  // Une réponse invalide (ou une panne) n'écrase pas 1,80 et ouvre une erreur.
  t += 2 * DAY; mode = 'invalid';
  await updater.ensure('carb', {force: true});
  assert.equal(updater.value('carb'), 1.8);
  assert.ok(updater.get('carb').error);

  // Pendant le délai de repli : pas de nouvel appel réseau.
  mode = 'down';
  const before = calls;
  const backoff = await updater.ensure('carb');
  assert.equal(backoff.skipped, 'backoff');
  assert.equal(calls, before);

  // Après le délai : la source reprend seule et l'erreur disparaît.
  mode = 'ok'; t += 2 * HOUR;
  const recovered = await updater.ensure('carb');
  assert.equal(recovered.skipped, null);
  assert.equal(updater.get('carb').error, null);
  assert.equal(updater.value('carb'), 1.8);
});

test('hors ligne : aucune requête, la valeur précédente reste affichée', async () => {
  let calls = 0;
  const updater = createAutoUpdater({storage: memStorage(), fetch: async () => ({ok: true}), now: () => 1e12, online: () => false});
  updater.register({id: 'zv', label: 'ZV', embedded: {value: null, version: null, label: 'aucune'}, check: async () => { calls++; return {value: 1}; }});
  const result = await updater.ensure('zv');
  assert.equal(result.skipped, 'hors-ligne');
  assert.equal(calls, 0);
  assert.equal(updater.value('zv'), null);
});

// --- Écran des références : avis RPG (confirmation avant réimport) et ligne « carte hors ligne » ---
const {referenceSectionHtml} = await import('./diagnostic-ui.js');
const {offlineMapRowHtml, rpgNoticeHtml} = await import('./reference-status-ui.js');
const updaterAt = (year) => ({status: () => [], value: id => (id === 'rpg-latest' ? {year} : undefined)});
const rpgParcels = [{source: 'rpg', sourceId: 'rpg:2024:parcel:A1'}, {source: 'rpg', sourceId: 'rpg:2024:parcel:A2'}];

test('écran des références : RPG plus récent publié, avis et bouton de réimport (confirmation demandée)', () => {
  const html = referenceSectionHtml(updaterAt(2025), null, {parcels: rpgParcels, now: Date.UTC(2026, 11, 1)});
  assert.match(html, /RPG 2025 disponible, vos parcelles viennent du RPG 2024 \(2 parcelles\)\./);
  assert.match(html, /data-action="rpg-reimport-ask"/);
  assert.doesNotMatch(html, /data-action="rpg-reimport"(?!-)/, 'le réimport n’est jamais direct : il passe par la confirmation');
});

test('écran des références : pas d’avis si le millésime est à jour ou sans parcelles RPG', () => {
  assert.doesNotMatch(referenceSectionHtml(updaterAt(2024), null, {parcels: rpgParcels}), /rpg-reimport-ask/);
  assert.doesNotMatch(referenceSectionHtml(updaterAt(2025), null, {parcels: []}), /rpg-reimport-ask/);
  assert.equal(rpgNoticeHtml(null), '');
});

test('écran des références : dates de la carte hors ligne (jamais téléchargée, récente, ancienne)', () => {
  const day = 24 * 3600 * 1000, at = Date.UTC(2026, 9, 1, 12);
  assert.match(offlineMapRowHtml(null, at), /Pas encore téléchargée/);
  const fresh = offlineMapRowHtml({at, layer: 'ign-plan', cadastre: false, tiles: 10, total: 10, bytes: 2048, complete: true}, at + 2 * day);
  assert.match(fresh, /Carte hors ligne \(fonds IGN\)/);
  assert.match(fresh, /À jour le 01\/10 \(il y a 2 jours\)/);
  assert.match(fresh, /par lots de 48 tuiles au plus, en ligne seulement/);
  const old = offlineMapRowHtml({at, layer: 'ign-plan', cadastre: false, tiles: 10, total: 10, bytes: 2048, complete: true}, at + 40 * day);
  assert.match(old, /il y a 40 jours/);
  assert.match(old, /plus de 30 jours : à mettre à jour/);
});
