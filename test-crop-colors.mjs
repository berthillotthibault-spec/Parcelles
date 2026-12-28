// 10.61.1 — Couleurs des cultures : une seule table, des cultures courantes que l'on distingue au premier regard.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CROP_COLORS, cultureColor} from './crop-colors.js';

const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const oklab = c => {
  const [r, g, b] = c.map(lin);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const gap = (a, b) => 100 * Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));
// Remplissage de la carte (45 %) posé sur une photo aérienne verte.
const onPhoto = h => rgb(h).map((v, i) => v * .45 + [111, 127, 85][i] * .55);
const pairs = (list, view) => list.flatMap((a, i) => list.slice(0, i).map(b => [`${a} / ${b}`, gap(view(cultureColor(a)), view(cultureColor(b)))]));

test('cultures courantes : écart net entre chaque paire, en aplat et sur la photo', () => {
  // Avant (10.61.0) : blé / orge à 4,4 en aplat et 2,1 sur la photo.
  const common = ['Blé tendre', 'Orge d’hiver', 'Maïs grain', 'Maïs ensilage', 'Colza', 'Tournesol', 'Prairie permanente', 'Prairie temporaire', 'Luzerne', 'Soja', 'Pois de printemps', 'Jachère'];
  for (const [name, d] of pairs(common, rgb)) assert.ok(d >= 12, `${name} : ${d.toFixed(1)}`);
  for (const [name, d] of pairs(common, onPhoto)) assert.ok(d >= 6, `${name} sur photo : ${d.toFixed(1)}`);
});

test('libellés PAC et saisies libres tombent sur la bonne culture', () => {
  const same = (a, b) => assert.equal(cultureColor(a), cultureColor(b), `${a} = ${b}`);
  same('BLÉ', 'Blé tendre de printemps'); same('Maïs', 'Maïs grain'); same('Escourgeon', 'Orge d’hiver'); same('Ray-grass', 'Prairie temporaire');
  same('Prairie en rotation longue', 'Prairie temporaire'); same('Féverole', 'Pois d’hiver');
  same('MAÏS ENSILAGE', 'Maïs fourrage'); assert.notEqual(cultureColor('Maïs ensilage'), cultureColor('Maïs grain'), 'deux récoltes, deux couleurs');
  assert.notEqual(cultureColor('Blé noir'), cultureColor('Blé'), 'le sarrasin n’est pas du blé');
  assert.notEqual(cultureColor('Épinard'), cultureColor('Pois'));
  assert.equal(cultureColor('Quinoa'), cultureColor('quinoa '), 'couleur stable pour une culture inconnue');
  for (const [label, , color] of CROP_COLORS) assert.equal(cultureColor(label), color, label);
});

test('une seule table : ni app.js ni map.js ne redéfinissent les couleurs', () => {
  for (const f of ['app.js', 'map.js']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /\[\[?'ble','#/, f);
});
