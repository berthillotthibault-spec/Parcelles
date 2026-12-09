// Phase 10 (10.59.0) : site vitrine site/. Liens, médias, prix tirés de pricing.js, liens d'ouverture de l'appli,
// service worker qui laisse passer site/, aucune ressource chargée chez un tiers.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PLANS, formatPrice} from './pricing.js';
import {ART} from './help-art.js';
import {APPS} from './apps.js';
import {PHONE, VIDEOS} from './tools/make-site-media.mjs';
import {LINK_TARGETS, readLink, openFromLink} from './site-links.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('site/accueil.html');
const js = read('site/site.js');
const css = read('site/site.css');
const site = path.join(root, 'site');
// Listes de site.js lues dans le texte (le module touche au DOM dès son chargement).
const pairs = block => [...(js.match(block)?.[0] || '').matchAll(/\['([\w-]+)', '[^']+'\]/g)].map(m => m[1]);
const MARQUEE = pairs(/export const MARQUEE = \[[\s\S]*?\n\];/);
const ARTS = pairs(/const picks = \[.*\];/);

test('liens et ressources locales du site : tous présents', () => {
  for (const [, url] of html.matchAll(/\b(?:href|src|poster)="([^"#]+)"/g)) {
    if (/^(?:https?:|mailto:)/.test(url)) continue;
    const file = path.resolve(site, url.replace(/[?].*$/, ''));
    const target = url.endsWith('/') || url.startsWith('../?') || url === '../' ? path.join(root, 'index.html') : file;
    assert.ok(fs.existsSync(target), `lien cassé : ${url}`);
  }
  for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.resolve(site, url)), `police manquante : ${url}`);
  assert.ok(fs.existsSync(path.join(site, 'fonts', 'OFL.txt')), 'licence de la police Kanit livrée avec elle');
});

test('médias : chaque fichier de site/media est utilisé, chaque média cité existe', () => {
  const media = fs.readdirSync(path.join(site, 'media'));
  const cited = new Set([...`${html}\n${js}`.matchAll(/media\/([\w-]+\.(?:jpg|webm))/g)].map(m => m[1]));
  assert.ok(MARQUEE.length >= 12, 'bandeaux de captures lus dans site.js');
  for (const file of MARQUEE) cited.add(`${file}.jpg`);
  for (const file of cited) assert.ok(media.includes(file), `média cité mais absent : ${file}`);
  for (const file of media) assert.ok(cited.has(file), `média non utilisé (à retirer de site/media) : ${file}`);
  // Tous les médias sont produits par tools/make-site-media.mjs, rien d'ajouté à la main.
  const produced = new Set([...PHONE.map(s => `${s}.jpg`), ...VIDEOS.flatMap(v => [`${v}.webm`, `${v}.jpg`])]);
  for (const file of media) assert.ok(produced.has(file), `site/media/${file} n'est pas produit par tools/make-site-media.mjs`);
  for (const file of media) assert.ok(fs.statSync(path.join(site, 'media', file)).size < 1.5e6, `${file} trop lourd`);
});

test('tarifs du site = pricing.js', () => {
  for (const plan of PLANS) {
    const shown = html.match(new RegExp(`data-price="${plan.id}">([^<]+)<`))?.[1];
    assert.equal(shown?.replace(/\s/g, ' '), formatPrice(plan.monthly).replace(/\s/g, ' '), `prix du forfait ${plan.id}`);
    assert.match(html, new RegExp(`<h3>${plan.name}</h3>`), `nom du forfait ${plan.id}`);
    for (const line of plan.highlights) assert.ok(html.includes(`<li>${line}</li>`), `${plan.id} : « ${line} » absent du site`);
  }
});

test('liens ?ouvrir= : chacun est reconnu par l’appli, l’adresse est nettoyée', () => {
  const used = [...html.matchAll(/\?ouvrir=(\w+)/g)].map(m => m[1]);
  assert.ok(used.length >= 4);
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
  const index = read('site/index.html');
  assert.match(index, /http-equiv="refresh" content="0; url=\.\/accueil\.html"/);
  assert.match(index, /location\.replace\('\.\/accueil\.html'/);
  assert.match(html, /<link rel="canonical" href="https:\/\/berthillotthibault-spec\.github\.io\/Parcelles\/site\/accueil\.html">/);
  assert.match(read('sitemap.xml'), /Parcelles\/site\/accueil\.html<\/loc>/);
});

test('le service worker de l’appli laisse passer site/ (sinon l’appli s’afficherait à sa place)', () => {
  const sw = read('sw.js');
  const bypass = sw.indexOf('`${SCOPE}site/`'), navigate = sw.indexOf("if(req.mode==='navigate')");
  assert.ok(bypass > 0 && bypass < navigate, 'passage de site/ avant le traitement des navigations');
  assert.ok(!/\bsite\//.test(sw.match(/const CORE=\[[\s\S]*?\];/)?.[0] || ''), 'le site vitrine n’est pas mis en cache avec l’appli');
});

test('aucune ressource tierce chargée, aucune adresse personnelle', () => {
  const loads = [...html.matchAll(/<(?:script|link|img|video|source|iframe)\b[^>]*\b(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(loads.filter(u => !u.startsWith('https://berthillotthibault-spec.github.io/')), []);
  assert.ok(!/fonts\.googleapis|gstatic|cdn\./.test(html + css + js));
  assert.ok(!/@gmail\.com/i.test(html + js), 'jamais d’adresse personnelle sur le site');
});

test('infographies et applis citées par le site existent', () => {
  assert.equal(ARTS.length, 6);
  for (const id of ARTS) assert.ok(ART[id], `infographie inconnue : ${id}`);
  const ids = new Set(APPS.map(a => a.id));
  for (const [, id] of html.matchAll(/data-app(?:-tile)?="(\w+)"/g)) assert.ok(ids.has(id), `appli inconnue : ${id}`);
});

test('accessibilité de base : langue, titre, textes de remplacement, vidéos décrites', () => {
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /<title>[^<]{10,}<\/title>/);
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) assert.match(tag, /\balt="/, tag);
  for (const [tag] of html.matchAll(/<video\b[^>]*>/g)) { assert.match(tag, /aria-label="[^"]{10,}"/); assert.match(tag, /\bmuted\b/); assert.match(tag, /\bplaysinline\b/); }
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('récit d’ouverture : scène épinglée, vidéo déroulée, repli sans animation, chiffres exacts', async () => {
  assert.match(html, /<section class="recit"[^>]*data-recit/);
  assert.match(html, /<video class="r-source" src="\.\/media\/video-recit\.webm"/);
  assert.match(css, /html\.recit-on \.stage\{position:sticky;top:0\}/, 'épinglage seulement quand le récit tourne');
  assert.match(js, /doc\.classList\.add\('recit-on'\)/);
  assert.match(js, /if \(!story\)/, 'animations réduites : pas de récit');
  assert.match(js, /requestVideoFrameCallback/);
  const {TRIAL_MONTHS} = await import('./pricing.js');
  const count = label => html.match(new RegExp(`data-count="(\\d+)"[^<]*</dt><dd>${label}`))?.[1];
  assert.equal(Number(count('mois d’essai offerts')), TRIAL_MONTHS);
  assert.equal(Number(count('applis dans une seule')), APPS.filter(a => a.id !== 'reglages').length);
  assert.ok(PLANS.find(p => p.id === 'team').highlights.includes(`Jusqu’à ${count('utilisateurs avec Équipe')} utilisateurs`));
});

test('récit : repères et surface tirés de la ferme d’exemple (tools/seed-demo.mjs)', () => {
  const seed = read('tools/seed-demo.mjs');
  const parcels = [...seed.matchAll(/\['p\d', '([^']+)', '([^']+)', ([\d.]+),/g)].map(([, nom, culture, ha]) => ({nom, culture, ha: Number(ha)}));
  assert.equal(parcels.length, 5);
  const total = parcels.reduce((sum, p) => sum + p.ha, 0);
  assert.equal(Number(html.match(/data-total="([\d.]+)"/)?.[1]), Math.round(total * 10) / 10, 'surface de la carte vitrée');
  assert.match(html, new RegExp(`${parcels.length} parcelles · Montrevel`));
  const tags = [...html.matchAll(/<span class="tag">([^<]+)<em>/g)].map(m => m[1]);
  assert.equal(tags.length, 4);
  for (const tag of tags) {
    const parcel = parcels.find(p => tag.startsWith(p.nom));
    assert.ok(parcel, `repère sans parcelle de la ferme d’exemple : ${tag}`);
    const ha = tag.match(/([\d,]+) ha/)?.[1];
    if (ha) assert.equal(Number(ha.replace(',', '.')), parcel.ha, `surface de ${parcel.nom}`);
  }
});

test('feuille et script du site versionnés (un ancien service worker de l’appli les sert depuis son cache)', () => {
  assert.match(html, /href="\.\/site\.css\?v=[\w.]+"/);
  assert.match(html, /src="\.\/site\.js\?v=[\w.]+"/);
});
