import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildProfileMenu} from './profile-menu.js';
import {settingsHubModel, settingsHubHtml, foldedTitle, styleChoices, themeOptions, comfortLine, styleLabel} from './reglages-refonte-model.js';

// Catalogue réel de « Plus » lu dans app.js, comme dans test-profile-menu.mjs.
const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const start = app.indexOf('const MORE_CATEGORIES={');
const end = app.indexOf('function moreToolHtml', start);
const catalog = [...app.slice(start, end).matchAll(/\['([^']+)','([^']*)','([a-z-]+)','([\w-]+)'\]/g)].map(m => [m[1], m[2], m[3], m[4]]);
const settingsItems = buildProfileMenu(catalog).find(g => g.id === 'settings').items;

test('accueil : chaque entrée du groupe Réglages apparaît une seule fois (rien perdu)', () => {
  const model = settingsHubModel(settingsItems);
  const shown = [...model.sections.flatMap(s => s.rows.map(r => r.action)), ...model.folded.map(r => r.action)];
  const expected = settingsItems.map(i => i.action || i.id);
  assert.equal(shown.length, expected.length, 'nombre d’entrées différent');
  assert.deepEqual([...shown].sort(), [...expected].sort());
});

test('accueil : Mode gants reste accessible (replié), pas de doublon d’id', () => {
  const model = settingsHubModel(settingsItems);
  assert.ok(model.folded.some(r => r.title === 'Mode gants' && r.action === 'personalize'));
});

test('accueil : trois sections visibles dans l’ordre, le reste replié', () => {
  const model = settingsHubModel(settingsItems);
  assert.deepEqual(model.sections.map(s => s.title), ['Compte et équipe', 'Données et diagnostic', 'Préférences']);
  assert.ok(model.folded.length > 0);
  assert.ok(model.folded.some(r => r.action === 'open-privacy'));
  assert.ok(model.folded.some(r => r.action === 'open-help'));
});

test('accueil : libellés propres pour Affichage et valeur courante', () => {
  const model = settingsHubModel(settingsItems, {values: {'open-settings': 'Terroir épuré +'}});
  const prefs = model.sections.find(s => s.id === 'preferences').rows;
  assert.equal(prefs[0].title, 'Affichage');
  assert.equal(prefs[0].value, 'Terroir épuré +');
});

test('compteur du bloc replié au singulier et au pluriel', () => {
  assert.equal(foldedTitle(1), 'Autres réglages · 1 replié');
  assert.equal(foldedTitle(7), 'Autres réglages · 7 repliés');
});

test('HTML : lignes en boutons data-action, bloc replié en details, texte échappé', () => {
  const model = settingsHubModel(settingsItems, {values: {'personalize': '<b>x</b>'}});
  const html = settingsHubHtml(model);
  assert.match(html, /<details class="settings-hub-folded">/);
  assert.match(html, /data-action="open-privacy"/);
  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  for (const section of model.sections) assert.ok(html.includes(`id="hub-${section.id}"`));
});

test('style : un seul style, Épuré, toujours sélectionné', () => {
  for (const value of [undefined, 'terroir', 'champ', 'epure', 'inconnu']) {
    const choices = styleChoices(value);
    assert.deepEqual(choices.map(s => s.value), ['epure']);
    assert.equal(choices[0].checked, true);
  }
});

test('thème : les quatre thèmes d’Épuré restent actifs, anciennes valeurs comprises', () => {
  const options = themeOptions('champ', 'light');
  assert.deepEqual(options.map(o => o.id), ['system', 'light', 'dark', 'night']);
  assert.equal(options.some(o => o.disabled), false);
  assert.equal(options.find(o => o.id === 'light').selected, true);
});

test('confort : réglage distinct du style, état lisible', () => {
  assert.equal(comfortLine(true).state, 'Activé');
  assert.equal(comfortLine(false).state, 'Désactivé');
  assert.match(comfortLine(true).note, /Personnaliser/);
});

test('libellé du style courant', () => {
  assert.equal(styleLabel('champ'), 'Épuré');
  assert.equal(styleLabel(undefined), 'Épuré');
  assert.equal(styleLabel('epure'), 'Épuré');
  assert.equal(themeOptions('epure', 'light').some(o => o.disabled), false, 'Épuré accepte tous les thèmes');
});

test('Paramètres : Affichage en tête, sans choix de style ni onchange en ligne', () => {
  const src = fs.readFileSync(new URL('./settings-ui.js', import.meta.url), 'utf8');
  assert.ok(src.includes('affichageHtml(p)'));
  assert.ok(src.indexOf('affichageHtml(p)') < src.indexOf('Exploitation</h3>'));
  assert.ok(!src.includes('onchange="for(const o of this.form'));
  assert.ok(!src.includes('styleChoices('));
  assert.ok(!src.includes('name="visualStyle"'));
});

test('Paramètres : l’enregistrement lit toujours visualStyle et theme', () => {
  const src = fs.readFileSync(new URL('./settings-ui.js', import.meta.url), 'utf8');
  assert.ok(src.includes("visualStyle:normalizeVisualStyle(f.elements?.visualStyle?.value??v.visualStyle)"));
  assert.ok(src.includes("theme:f.elements?.theme?.value??v.theme"));
});

// Accroche Réglages (app-refonte-reglages.js) : accueil, page Affichage, actions.
const reglagesHook = await import('./app-refonte-reglages.js');
const reglagesCtx = (preferences = {}) => {
  const calls = {saved: [], rerender: 0, modal: []};
  return {calls, ctx: {
    state: () => ({exploitation: {nom: 'Brouillard', commune: 'Lessay'}, preferences}),
    store: {setPreferences: async patch => { calls.saved.push(patch); }},
    rerender: () => { calls.rerender++; },
    modal: (...args) => { calls.modal.push(args); },
    style: () => 'terroir'
  }};
};

test('Réglages : accueil avec Mon exploitation, sections et Affichage en action propre', () => {
  const {ctx} = reglagesCtx({visualStyle: 'champ', theme: 'night'});
  const out = reglagesHook.homeHtml(ctx);
  assert.match(out, /Mon exploitation/);
  assert.match(out, /data-action="backup-now"/);
  assert.match(out, /data-action="reglages-affichage"/);
  assert.match(out, /settings-hub-value">Cabine de nuit</, 'thème courant affiché');
  assert.ok(!out.includes('Plein champ'));
  assert.match(out, /Autres réglages · \d+ repliés?/);
});

test('Réglages : Affichage ouvre une page entière avec retour « Réglages »', () => {
  const {ctx, calls} = reglagesCtx({});
  reglagesHook.actions['reglages-affichage']({}, ctx);
  const [title, , body, , size, opts] = calls.modal[0];
  assert.equal(title, 'Affichage');
  assert.equal(size, 'page');
  assert.deepEqual(opts, {back: 'Réglages'});
  assert.ok(!body.includes('reglages-style'), 'plus de choix de style');
  for (const id of ['system', 'light', 'dark', 'night']) assert.match(body, new RegExp(`data-action="reglages-theme" data-value="${id}"`));
  assert.match(body, /role="switch" aria-checked="false" data-action="reglages-confort"/);
});

test('Réglages : choisir un thème enregistre Épuré ; le confort bascule', async () => {
  const {ctx, calls} = reglagesCtx({theme: 'light', visualStyle: 'champ'});
  assert.equal(reglagesHook.actions['reglages-style'], undefined);
  await reglagesHook.actions['reglages-theme']({dataset: {value: 'night'}}, ctx);
  assert.deepEqual(calls.saved[0], {theme: 'night', visualStyle: 'epure'});
  await reglagesHook.actions['reglages-confort']({}, ctx);
  assert.deepEqual(calls.saved[1], {pleinChamp: true});
  assert.equal(calls.rerender, 2);
});
