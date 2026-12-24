// Phase 10 (10.59.0) : site vitrine site/, autour de la page (la page elle-même : test-site-saisons.mjs). Médias, liens
// d'ouverture de l'appli, adresse unique, service worker qui laisse passer site/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PHONE, VIDEOS} from './tools/make-site-media.mjs';
import {LINK_TARGETS, readLink, openFromLink} from './site-links.js';
import {SCREENS} from './site/saisons/mise-en-scene.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('site/accueil.html');
const site = path.join(root, 'site');

// Médias de l'ancien accueil (jusqu'au 24/12/2026), plus affichés : à retirer avec site/site.js, site/site.css et site/fonts/.
const FORMER = ['aide-centre.jpg', 'carte-point.jpg', 'decouverte.jpg', 'gestion-tresorerie.jpg', 'materiel-carburant.jpg', 'tp-fin-journee.jpg', 'troupeau-sante.jpg', 'video-recit.jpg', 'video-recit.webm'];

test('médias : chaque fichier de site/media est utilisé, chaque média cité existe', () => {
  const media = fs.readdirSync(path.join(site, 'media'));
  const cited = new Set([
    ...[...html.matchAll(/media\/([\w-]+\.(?:jpg|webm))/g)].map(m => m[1]),
    ...[...html.matchAll(/data-ecran="([\w-]+)"/g)].map(m => `${m[1]}.jpg`),
    ...SCREENS.flatMap(s => (s.video ? [`${s.media}.jpg`, `${s.media}.webm`] : [`${s.media}.jpg`]))
  ]);
  assert.ok(cited.size >= 15, 'médias lus dans la page et dans la mise en scène');
  for (const file of cited) assert.ok(media.includes(file), `média cité mais absent : ${file}`);
  for (const file of FORMER) assert.ok(!cited.has(file), `de nouveau utilisé, à retirer de FORMER : ${file}`);
  for (const file of media) assert.ok(cited.has(file) || FORMER.includes(file), `média non utilisé (à retirer de site/media) : ${file}`);
  // Tous les médias sont produits par tools/make-site-media.mjs, rien d'ajouté à la main.
  const produced = new Set([...PHONE.map(s => `${s}.jpg`), ...VIDEOS.flatMap(v => [`${v}.webm`, `${v}.jpg`])]);
  for (const file of media) assert.ok(produced.has(file), `site/media/${file} n'est pas produit par tools/make-site-media.mjs`);
  for (const file of media) assert.ok(fs.statSync(path.join(site, 'media', file)).size < 1.5e6, `${file} trop lourd`);
});

test('liens ?ouvrir= : chacun est reconnu par l’appli, l’adresse est nettoyée', () => {
  const used = [...html.matchAll(/\?ouvrir=(\w+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(used)].sort(), ['aide', 'decouverte', 'forfaits', 'suggestions', 'support'], 'écrans de l’appli proposés par le site');
  for (const what of used) assert.ok(LINK_TARGETS[what], `?ouvrir=${what} inconnu de site-links.js`);
  assert.deepEqual(readLink('https://x.test/Parcelles/?ouvrir=support&a=1#today'), {what: 'support', target: ['help', 'support'], clean: '/Parcelles/?a=1#today'});
  assert.equal(readLink('https://x.test/Parcelles/?ouvrir=inconnu').target, null);
  assert.equal(readLink('https://x.test/Parcelles/#map'), null);
  assert.match(read('app.js'), /import\('\.\/site-links\.js'\)/, 'chargé à la demande par app.js');
});

test('openFromLink : ouvre l’écran, nettoie l’adresse, action par le délégué de clics', () => {
  const calls = [], clicked = [];
  const win = {location: {href: 'https://x.test/Parcelles/?ouvrir=suggestions'}, history: {state: null, replaceState: (s, t, url) => calls.push(url)}, setTimeout: fn => fn()};
  const doc = {createElement: () => ({dataset: {}, click() { clicked.push(this.dataset.action); }, remove() {}}), body: {append() {}}};
  openFromLink({openHelp: g => calls.push(`help:${g}`), openDiscovery: () => calls.push('discovery'), doc, win});
  assert.deepEqual(calls, ['/Parcelles/']);
  assert.deepEqual(clicked, ['open-suggestions']);
  win.location.href = 'https://x.test/Parcelles/?ouvrir=support';
  openFromLink({openHelp: g => calls.push(`help:${g}`), openDiscovery: () => {}, doc, win});
  assert.deepEqual(calls.slice(-1), ['help:support']);
});

test('site/index.html redirige vers accueil.html (page servie même par un ancien service worker de l’appli)', () => {
  const index = read('site/index.html'), address = 'https://berthillotthibault-spec.github.io/Parcelles/site/accueil.html';
  assert.match(index, /http-equiv="refresh" content="0; url=\.\/accueil\.html"/);
  assert.match(index, /location\.replace\('\.\/accueil\.html'/);
  assert.ok(html.includes(`<link rel="canonical" href="${address}">`) && html.includes(`<meta property="og:url" content="${address}">`));
  assert.ok(read('sitemap.xml').includes(`<loc>${address}</loc>`));
  // Une seule page : pas de seconde adresse pour le même contenu.
  assert.deepEqual(fs.readdirSync(site).filter(f => f.endsWith('.html')).sort(), ['accueil.html', 'index.html']);
});

test('le service worker de l’appli laisse passer site/ (sinon l’appli s’afficherait à sa place)', () => {
  const sw = read('sw.js');
  const bypass = sw.indexOf('`${SCOPE}site/`'), navigate = sw.indexOf("if(req.mode==='navigate')");
  assert.ok(bypass > 0 && bypass < navigate, 'passage de site/ avant le traitement des navigations');
  assert.ok(!/\bsite\//.test(sw.match(/const CORE=\[[\s\S]*?\];/)?.[0] || ''), 'le site vitrine n’est pas mis en cache avec l’appli');
});
