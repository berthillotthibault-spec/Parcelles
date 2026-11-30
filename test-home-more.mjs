// Accueil, partie basse : compteurs, puces, tuiles et bloc « À surveiller » (fonctions pures).
import test from 'node:test';
import assert from 'node:assert/strict';
import {moreCounts, moreSummaryText, tileRows, watchHtml, chipsHtml, tilesHtml, watchTone, FOLD_CARD_IDS} from './home-more-ui.js';

test('moreCounts : compteurs facultatifs à zéro masqués, « Activité récente » toujours présente', () => {
  const none = moreCounts({decisions: 0, calvings: 0, alerts: 0});
  assert.deepEqual(none.chips.map(c => c.key), ['recent']);
  // « À décider » n'est plus une puce de l'accueil, même avec des décisions calculées.
  const some = moreCounts({decisions: 7, calvings: 2, alerts: 3, cards: 4});
  assert.deepEqual(some.chips.map(c => [c.label, c.value, c.open]), [
    ['Vêlages', 2, 'calvings'], ['Alertes', 3, 'alerts'], ['Activité récente', null, 'recent'],
  ]);
  assert.equal(some.rubriques, 4);
});

test('moreSummaryText : singulier et pluriel', () => {
  assert.equal(moreSummaryText(1), '1 rubrique');
  assert.equal(moreSummaryText(5), '5 rubriques');
  assert.equal(moreSummaryText(-2), '0 rubrique');
});

test('tileRows : +1 Travail ouvre la saisie, vêlages ouvre le repli, plus de tuile « À décider »', () => {
  const rows = tileRows({decisions: 7, calvings: 2});
  const [travail, velages] = rows;
  assert.equal(rows.length, 2);
  assert.ok(!rows.some(r => r.label === 'À décider' || r.open === 'morning-brief'));
  assert.equal(travail.action, 'new-work');
  assert.equal(travail.value, '+1');
  assert.equal(velages.open, 'calvings');
  assert.equal(velages.value, '2');
});

test('watchHtml : au plus quatre tuiles et deux lignes, texte échappé', () => {
  const alerts = [
    {title: '<img src=x onerror=alert(1)>', message: 'Portance & pluie', tone: 'amber'},
    {title: 'Vêlage J-5', message: 'Marguerite n° 4521', tone: 'slate'},
    {title: 'Troisième', message: 'ignorée à l’affichage', tone: 'brick'},
  ];
  const out = String(watchHtml(alerts));
  assert.equal((out.match(/home-minimap-tile/g) || []).length, 4);
  assert.equal((out.match(/class="home-watch-line"/g) || []).length, 2);
  assert.ok(!out.includes('<img'), 'le titre doit être échappé');
  assert.ok(out.includes('&lt;img'));
  assert.ok(out.includes('Portance &amp; pluie'));
  assert.ok(!out.includes('Troisième'));
  assert.ok(out.includes('is-amber') && out.includes('is-slate'));
  assert.ok(out.includes('À surveiller') && out.includes('3 alertes'));
});

test('watchTone : seules les teintes connues passent', () => {
  assert.equal(watchTone('brick'), 'brick');
  assert.equal(watchTone('rouge vif"><script>'), 'track');
  assert.equal(watchTone(undefined), 'track');
});

test('chipsHtml et tilesHtml : une puce ou tuile par entrée, action ou cible seulement', () => {
  const chips = String(chipsHtml([{label: 'Vêlages', value: 2, open: 'calvings'}, {label: 'Activité récente', value: null, open: 'recent'}]));
  assert.ok(chips.includes('data-home-open="calvings"') && chips.includes('<b>2</b>'));
  assert.ok(!chips.includes('<b></b>'));
  const tiles = String(tilesHtml(tileRows({decisions: 1, calvings: 0})));
  assert.equal((tiles.match(/class="home-tile"/g) || []).length, 2);
  assert.ok(tiles.includes('data-action="new-work"'));
  assert.ok(!tiles.includes('data-home-open="morning-brief"'));
});

test('FOLD_CARD_IDS : les quatre cartes secondaires existantes', () => {
  assert.deepEqual([...FOLD_CARD_IDS].sort(), ['alerts', 'calvings', 'recent', 'tasks']);
});
