import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {THEMES, normalizeTheme, resolveTheme, themeColor, toggledTheme} from './theme.js';

test('Auto suit le système, Clair et Sombre l’imposent, Cabine de nuit est sombre', () => {
  assert.deepEqual(THEMES.map(t => t.label), ['Auto', 'Clair', 'Sombre', 'Cabine de nuit']);
  assert.deepEqual(resolveTheme('system', true), {theme: 'system', dark: true, night: false, style: 'terroir'});
  assert.deepEqual(resolveTheme('system', false), {theme: 'system', dark: false, night: false, style: 'terroir'});
  assert.equal(resolveTheme('light', true).dark, false);
  assert.equal(resolveTheme('dark', false).dark, true);
  assert.deepEqual(resolveTheme('night', false), {theme: 'night', dark: true, night: true, style: 'terroir'});
  assert.equal(normalizeTheme('rose'), 'system'); assert.equal(normalizeTheme(undefined), 'system');
});

// Refonte : Plein champ (style 'champ') est toujours sombre, sauf Cabine de nuit qui garde son effet ; le thème choisi est conservé.
test('Plein champ impose le sombre (Clair compris) et garde la cabine de nuit', () => {
  assert.deepEqual(resolveTheme('light', false, 'champ'), {theme: 'light', dark: true, night: false, style: 'champ'});
  assert.deepEqual(resolveTheme('system', false, 'champ'), {theme: 'system', dark: true, night: false, style: 'champ'});
  assert.deepEqual(resolveTheme('night', false, 'champ'), {theme: 'night', dark: true, night: true, style: 'champ'});
  assert.deepEqual(resolveTheme('light', true, 'terroir'), {theme: 'light', dark: false, night: false, style: 'terroir'});
  assert.equal(resolveTheme('light', false, 'inconnu').style, 'terroir');
  assert.equal(themeColor(resolveTheme('system', false, 'champ')), '#0f1a14');
  assert.equal(toggledTheme('light', false, 'champ'), 'light', 'la bascule ne change rien sous Plein champ');
  assert.equal(toggledTheme('light', false, 'terroir'), 'dark');
});

test('bascule rapide et couleur de barre', () => {
  assert.equal(toggledTheme('system', true), 'light');
  assert.equal(toggledTheme('system', false), 'dark');
  assert.equal(toggledTheme('night'), 'light');
  assert.equal(themeColor({dark: false}), '#f7f5f0');
  assert.notEqual(themeColor({dark: true, night: true}), themeColor({dark: true, night: false}));
});

test('écran de lancement et barre du navigateur : le fond d’Épuré, sans passer par l’ancien crème', () => {
  const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  const light = themeColor({dark: false, night: false, style: 'terroir', look: 'epure'}), manifest = JSON.parse(read('./manifest.webmanifest'));
  assert.deepEqual([manifest.background_color, manifest.theme_color], [light, light]);
  assert.equal(read('./index.html').match(/<meta name="theme-color" content="([^"]+)"/)[1], light);
});

test('le fond de carte est assombri en thème sombre et en cabine de nuit', () => {
  const css = fs.readFileSync(new URL('./design-v3.css', import.meta.url), 'utf8');
  assert.match(css, /\.theme-dark \.leaflet-tile-pane\{filter:brightness/);
  assert.match(css, /\.theme-night \.leaflet-tile-pane\{filter:brightness/);
  assert.match(fs.readFileSync(new URL('./tokens.css', import.meta.url), 'utf8'), /:root\.theme-night\{/, 'variables de la cabine de nuit dans tokens.css (n° 153)');
});

// 10.48 : style Épuré = mises en page de Terroir (data-style) + apparence propre (data-look="epure").
test('Épuré : data-style terroir, data-look epure, couleur de barre parchemin ou noire', async () => {
  const {createThemeUI} = await import('./theme-ui.js');
  const meta = {value: '', setAttribute(_, v) { this.value = v; }};
  const root = {dataset: {}, style: {}, classList: {set: new Set(), toggle(c, on) { on ? this.set.add(c) : this.set.delete(c); }}};
  const doc = {documentElement: root, querySelector: () => meta};
  const ui = createThemeUI({doc, win: {matchMedia: () => ({matches: false, addEventListener() {}})}});
  ui.apply('light', 'epure');
  assert.equal(root.dataset.style, 'terroir');
  assert.equal(root.dataset.look, 'epure');
  assert.equal(meta.value, '#f5f5f7');
  ui.apply('dark');
  assert.equal(root.dataset.look, 'epure', 'le style est gardé quand seul le thème change');
  assert.equal(meta.value, '#000000');
  ui.apply('night');
  assert.equal(meta.value, '#0a0d0b', 'la cabine de nuit garde sa couleur');
  ui.apply('light', 'terroir');
  assert.equal('look' in root.dataset, false);
  ui.apply('light', 'champ');
  assert.equal(root.dataset.style, 'champ');
  assert.equal('look' in root.dataset, false);
});

test('Épuré : feuille chargée, toutes ses règles scopées, accents des applis non redéfinis', () => {
  const css = fs.readFileSync(new URL('./style-epure.css', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.match(html, /href="\.\/style-epure\.css\?v=\d+"/);
  assert.ok(html.indexOf('style-epure.css') < html.indexOf('design-v3.css'));
  assert.doesNotMatch(css, /--accent(-hover|-soft|-text)?:/, 'les accents restent ceux de chaque appli (tokens.css)');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const sel of m[1].split(/,(?![^(]*\))/)) assert.match(sel.trim(), /^html\[data-look="epure"\]/, sel.trim());
  }
});

// 10.64.0 : une seule couleur d'action (--accent) dans toutes les applis ; la couleur d'une appli (apps.js) ne marque
// que son icône, son onglet et, depuis la 10.69.0 (demande de l'exploitant), son bouton « + » (--app-accent).
test('une seule couleur d’action ; couleur d’appli = icône, repère d’onglet et bouton « + »', async () => {
  const {APPS} = await import('./apps.js');
  const tokens = fs.readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
  for (const app of APPS) {
    const sel = app.id === 'champs' ? ':root:is([data-app],:not([data-app])){' : `:root[data-app="${app.id}"]{`;
    const i = tokens.indexOf(sel);
    assert.ok(i >= 0, `règle d’accent de ${app.id}`);
    const accent = tokens.slice(i).match(/--app-accent:(#[0-9a-f]{6})/)[1];
    assert.equal(accent, app.color.toLowerCase(), `${app.id} : accent ${accent} ≠ couleur ${app.color}`);
  }
  // Le « + » sous ses trois formes (barre du bas, menu de gauche, tête d'appli) prend la couleur de l'appli, et lui seul.
  assert.match(tokens, /^:is\(\.nav-plus,\.sidebar-new-work,\.app-space-plus\)\{--accent:var\(--app-accent\);/m);
  assert.equal(tokens.match(/--accent:var\(--app-accent\)/g).length, 1);
  // Aucune feuille ne redonne à une appli d'autres boutons à sa couleur.
  for (const line of tokens.split('\n').filter(l => /\[data-app="/.test(l))) assert.doesNotMatch(line, /--accent(-hover|-soft|-text)?:|--on-accent:/, line);
  for (const file of fs.readdirSync(new URL('./', import.meta.url)).filter(f => f.endsWith('.css'))) {
    const sheet = fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(sheet, /\.(button|nav-plus)[^{}]*\{[^}]*background:var\(--app-(color|accent)\)/, `${file} : bouton à la couleur d'une appli`);
  }
  const css = fs.readFileSync(new URL('./design-v3.css', import.meta.url), 'utf8');
  assert.match(css, /\.app-nav \.nav-item\.is-active \.nav-bar\{background:var\(--app-accent\)\}/);
  assert.doesNotMatch(css, /background:var\(--app-color\);color:var\(--c-white\)/, 'pas de blanc sur une couleur vive');
});

// 10.69.0 : la fiche PAC de la carte s'écrivait en vert foncé fixe (--c-pine) sur le fond sombre du thème, à 1,06:1.
// Une encre foncée fixe n'est permise que sur un fond posé par la même règle, ou reprise pour le thème sombre.
test('aucune encre foncée fixe sur un fond qui change avec le thème', () => {
  const INK = /(?:^|[;\s])color:var\(--c-(?:pine|sage-dark|forest|ink|slate|umber|graphite|brand|brand-deep|brick|amber|black|app-ink)\)/;
  const files = fs.readdirSync(new URL('./', import.meta.url)).filter(f => f.endsWith('.css') && !/^(leaflet|admin|tokens)/.test(f));
  const rules = files.flatMap(file => [...fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({file, sel: m[1].trim(), body: m[2]})));
  const dark = rules.filter(r => /theme-dark/.test(r.sel) && /(?:^|[;\s])(?:color|background):/.test(r.body)).map(r => r.sel).join(',');
  // Posés sur un fond fixe par leur parent : boutons blancs de l'ancien accueil, plein soleil (toujours clair).
  const LIGHT_PARENT = /quick-action|field-sun-mode/;
  const bad = rules.filter(r => INK.test(r.body) && !/background/.test(r.body) && !LIGHT_PARENT.test(r.sel)).flatMap(r => r.sel.split(/,(?![^(]*\))/).map(s => s.trim())
    .filter(s => !/theme-dark|data-style="champ"/.test(s) && !dark.includes(s.split(/\s+/).slice(-2).join(' '))).map(s => `${r.file} : ${s}`));
  assert.deepEqual(bad, []);
});
