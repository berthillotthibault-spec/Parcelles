// n° 58 — Fiche parcelle : contrôles statiques (pas de couleur en dur, actions présentes, jetons existants).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');
const detail = read('parcel-detail-ui.js');
const tokens = read('tokens.css');
const app = read('app.js');
const hero = read('parcel-hero-ui.js');
const soil = read('soil-water.js');

test('module fiche : aucune couleur littérale ni variable :root (les couleurs viennent des jetons)', () => {
  assert.doesNotMatch(detail, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(detail, /\brgba?\(/);
  assert.doesNotMatch(detail, /:root/);
});

test('module fiche : actions conservées, reprises telles quelles dans le rendu', () => {
  for (const action of ['parcel-tab', 'start-planned-work', 'postpone-work', 'edit-work', 'edit-task']) {
    assert.ok(detail.includes(`data-action="${action}"`) || detail.includes(`'${action}'`), action);
    assert.ok(app.includes(`data-action="${action}"`) || app.includes(`'${action}'`) || read('work-actions.js').includes(`${action}(`) || read('work-actions.js').includes(`'${action}'`) || read('parcel-actions.js').includes(`'${action}'`), `handler ${action}`);
  }
  assert.match(detail, /data-action="parcel-tab"/);
  assert.match(detail, /data-tab="history"/);
});

test('module fiche : attributs de rafraîchissement des cartes absents du module (ils viennent des modules d’origine)', () => {
  const code = detail.split('\n').filter(line => !line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /data-soil-card|data-pheno-card|data-sowing-card/);
  assert.match(read('soil-water-ui.js'), /data-soil-card/);
  assert.match(read('phenology-ui.js'), /data-pheno-card/);
  assert.match(read('sowing-ui.js'), /data-sowing-card/);
});

test('hero : contour en grand, photo gardée d’un rendu à l’autre, frise séparable', () => {
  assert.match(hero, /function mount\(hero,p,data,\{rotation=true\}=\{\}\)/);
  assert.match(hero, /silhouetteView\(p\.geometry\)/);
  assert.match(hero, /shape\.dataset\.shape!==p\.id\+d/);
  assert.match(hero, /friezeHtml/);
});

test('soil-water : portanceKeyState exportée, ton warning seulement pour « avoid »', () => {
  assert.match(soil, /export function portanceKeyState\(assessment\)/);
  assert.match(soil, /level !== 'avoid'\) return null/);
});

test('jetons : --hit-primary (56 px) et --font-serif présents dans tokens.css', () => {
  assert.match(tokens, /--hit-primary:56px/);
  assert.match(tokens, /--font-serif:/);
  assert.match(tokens, /--font-display:/);
});

test('fragments CSS (si le dossier de travail est présent) : pas de couleur, pas de @layer, jetons connus', {skip: !existsSync(join(homedir(), 'Parcelles-checks/refonte/fragments/fiche/a.css')) && 'dossier de travail absent'}, () => {
  const dir = join(homedir(), 'Parcelles-checks/refonte/fragments/fiche');
  const known = new Set([...tokens.matchAll(/--([a-z0-9-]+):/g)].map(m => m[1]));
  for (const file of ['a.css', 'b.css']) {
    const css = readFileSync(join(dir, file), 'utf8');
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${file} : hexadécimal`);
    assert.doesNotMatch(css, /@layer|:root/, `${file} : @layer ou :root`);
    for (const [, name] of css.matchAll(/var\(--([a-z0-9-]+)/g)) {
      assert.ok(known.has(name) || name === 'focus-ring', `${file} : jeton inconnu --${name}`);
    }
  }
  assert.match(readFileSync(join(dir, 'b.css'), 'utf8'), /html\[data-style="champ"\]/);
});
