// Le chiffre avant l'avertissement (10.65.0) : briques communes (result-first.js) et ordre des écrans de résultat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {figuresHtml, foldHtml, indicativeHtml, moreLinksHtml} from './result-first.js';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');

test('chiffres de tête : valeur, libellé et ton, texte échappé', () => {
  const html = figuresHtml([{value: '3/4', label: 'thèmes <b>', tone: 'good'}, null, {value: '12 €', label: 'marge', note: '<button>i</button>'}]);
  assert.equal((html.match(/class="lead-figure/g) || []).length, 3, 'le groupe et ses deux chiffres');
  assert.match(html, /is-good"><strong>3\/4<\/strong><span>thèmes &lt;b&gt;/);
  assert.match(html, /marge<button>i<\/button><\/span>/, 'la note est du HTML déjà échappé');
});

test('avertissement : un mot visible, la phrase dans le pli', () => {
  assert.equal(indicativeHtml('Vérifiez <a>.', 'Simulation'), '<details class="indicative"><summary>Simulation</summary><p>Vérifiez &lt;a&gt;.</p></details>');
});

test('section repliée : le titre passe dans le pli avec son identifiant, le reste suit', () => {
  const html = foldHtml('<section aria-labelledby="t"><div><h3 id="t">Ventes</h3><button>+</button></div><p>Détail</p></section>', {hint: '2 contrats'});
  assert.match(html, /^<details class="fold"><summary><h3 id="t">Ventes<\/h3><small>2 contrats<\/small><\/summary>/);
  assert.equal((html.match(/<h3/g) || []).length, 1);
  assert.match(html, /<div><button>\+<\/button><\/div><p>Détail<\/p>/);
  assert.match(foldHtml('<h3>A</h3>x', {open: true}), /class="fold" open>/);
  assert.equal(foldHtml('<p>sans titre</p>'), '<p>sans titre</p>');
});

test('liens de fin de page : une action et ses données par ligne', () => {
  const html = moreLinksHtml([{label: 'Et si…', action: 'open-simulator', data: {campaign: '2026/27'}}]);
  assert.match(html, /data-action="open-simulator" data-campaign="2026\/27"/);
});

test('Azote, PAC, Chiffres verts et Conformité : le résultat précède l’avertissement', () => {
  for (const [file, resultat, avertissement] of [
    ['nitrogen-ui.js', '${figures}', '${indicativeHtml(NITROGEN_DISCLAIMER)}'],
    ['pac-ui.js', '${figures}', '${indicativeHtml(PAC_DISCLAIMER'],
    ['green-indicators-ui.js', ':lead}', '${indicativeHtml(r.disclaimer'],
    ['compliance-ui.js', 'compliance-summary', '${indicativeHtml(COMPLIANCE_DISCLAIMER)}']
  ]) {
    const source = read(file), a = source.indexOf(resultat), b = source.indexOf(avertissement);
    assert.ok(a > 0 && b > a, `${file} : ${a} puis ${b}`);
  }
});

test('Pilotage : aucun bouton dans le pied, et la marge n’est écrite qu’une fois', () => {
  const source = read('pilotage-ui.js');
  assert.match(source, /modal\('Pilotage', `Campagne \$\{p\.campaign\}`, body, '', 'large'\)/);
  assert.equal((source.match(/marge prévisionnelle/g) || []).length, 1);
});
