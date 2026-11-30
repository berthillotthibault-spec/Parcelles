// Accueil : le cadre « Satellite · À vérifier » et la section « À décider » ne sont plus affichés sur l’accueil.
// Vérification statique du source (le rendu DOM demande le navigateur, couvert par Playwright).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = f => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');

test('satellite-ui.js : plus de cadre #satellite-today sur l’accueil', () => {
  const src = read('satellite-ui.js');
  assert.ok(!src.includes('satellite-today'), 'le cadre satellite ne doit plus être créé');
  assert.ok(!src.includes('À vérifier'), 'le libellé « Satellite · À vérifier » ne doit plus exister');
  assert.ok(!/\btoday\(\)/.test(src.replace(/\b\w+\.today\b/g, '')), 'aucun appel à today() restant');
});

test('app.js : aucun appel à satelliteUI.today()', () => {
  assert.ok(!read('app.js').includes('satelliteUI?.today()'));
});

test('home-story-ui.js : la section « À décider » n’est pas rendue sur l’accueil', () => {
  const src = read('home-story-ui.js');
  const brief = src.slice(src.indexOf('function renderBrief('), src.indexOf('function weatherEmpty('));
  assert.ok(!brief.includes('${decisionsHtml('), 'renderBrief ne doit plus afficher le fil');
  assert.match(brief, /decisionsHtml\(data, weather, agro, \{render: false\}\)/, 'le calcul reste pour le résumé de l’assistant');
});

test('home-more-ui.js : ni tuile ni puce « À décider » vers l’accueil', () => {
  const src = read('home-more-ui.js');
  assert.ok(!src.includes("label: 'À décider'"));
  assert.ok(!/OPEN_TARGET = \{[^}]*decisions/.test(src));
});
