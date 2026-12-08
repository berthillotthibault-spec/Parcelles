// Points d'accroche de la refonte des applis (passe 2) : contrat, branchement dans app.js / apps-ui.js, feuilles.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {refonteHooks, REFONTE_APP_IDS} from './app-refonte.js';

const read = f => fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
const APP_IDS = ['troupeau', 'facturation', 'materiel', 'gestion', 'reglementaire', 'tp', 'reglages'];
const ctx = {style: () => 'terroir'};

test('un module par appli, avec homeHtml et actions', async () => {
  assert.deepEqual([...REFONTE_APP_IDS].sort(), [...APP_IDS].sort());
  for (const id of APP_IDS) {
    const mod = await import(`./app-refonte-${id}.js`);
    assert.equal(typeof mod.homeHtml, 'function', `${id} : homeHtml manquant`);
    assert.equal(typeof mod.actions, 'object', `${id} : actions manquant`);
    assert.equal(mod.homeHtml({}), null, `${id} : le rendu actuel doit rester par défaut`);
  }
});

test('refonteHooks : accueil vide tant que rien n’est fourni, chaîne sinon', () => {
  const hooks = refonteHooks(() => ctx);
  assert.equal(hooks.homeHtml('inconnue'), null);
  assert.equal(hooks.homeHtml('troupeau'), null);
});

test('refonteHooks : action inconnue => null', async () => {
  const hooks = refonteHooks(() => ctx);
  assert.equal(hooks.action('nexistePas'), null);
  assert.equal(hooks.action(undefined), null);
});

test('app.js et apps-ui.js sont branchés sur les accroches', () => {
  const app = read('app.js');
  assert.match(app, /import \{refonteHooks\} from '\.\/app-refonte\.js'/);
  assert.match(app, /appsUI=createAppsUI\(\{refonte:refonteApi\(\)/);
  assert.match(app, /refonteApi\(\)\.action\(action\)\(control\)/);
  const ui = read('apps-ui.js');
  assert.match(ui, /refonte = null/);
  assert.match(ui, /refonte\?\.homeHtml\(a\.id\)/);
});

test('le mode page est accepté par modal() et fermé par close-modal', () => {
  const app = read('app.js');
  assert.match(app, /\{helpKey='',back=''\}=\{\}\)\{/);
  assert.match(app, /\/\(\^\|\\s\)page\(\\s\|\$\)\/\.test\(size\)\?`<button class="modal-back" data-action="close-modal"/); // « page » est un jeton de size (ex. « page bd-modal »)
  assert.match(read('modal-page.css'), /\.modal\.page\{/);
});

test('feuilles par appli : présentes, liées avant design-v3.css, dans CORE ; plus aucune feuille Plein champ (10.49)', () => {
  const html = read('index.html');
  const sw = read('sw.js');
  assert.ok(!/href="\.\/[a-z-]*champ\.css/.test(html), 'style Plein champ retiré : ses feuilles ne sont plus chargées');
  const files = ['facturation-terroir.css', 'reglages-terroir.css', 'modal-page.css'];
  const design = html.indexOf('href="./design-v3.css');
  for (const f of files) {
    assert.ok(fs.existsSync(new URL(`./${f}`, import.meta.url)), `${f} absent`);
    const at = html.indexOf(`href="./${f}?v=`);
    assert.ok(at > 0 && at < design, `${f} non lié avant design-v3.css`);
    assert.ok(sw.includes(`'./${f}'`), `${f} absent de CORE`);
  }
});
