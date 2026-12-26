// Phase 10 (10.59.0) : site vitrine site/, autour de la page (la page elle-même : test-site-saisons.mjs). Médias, liens
// d'ouverture de l'appli, adresse unique, service worker qui laisse passer site/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PHONE, VIDEOS} from './tools/make-site-media.mjs';
import {DEMO_SCREENS, LINK_TARGETS, readLink, openFromLink} from './site-links.js';
import {buildDemoFarm} from './demo-farm.js';
import {SCREENS} from './site/saisons/mise-en-scene.js';
import {PAYMENT_READY} from './pricing.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('site/accueil.html');
const site = path.join(root, 'site');

test('écrans : chaque fichier de site/ecrans est utilisé, au format de l’iPhone, produit par l’outil', () => {
  const files = fs.readdirSync(path.join(site, 'ecrans')), cited = new Set([
    ...[...html.matchAll(/ecrans\/([\w-]+\.(?:webp|webm))/g)].map(m => m[1]),
    ...[...html.matchAll(/data-ecran="([\w-]+)"/g)].map(m => `${m[1]}.webp`),
    ...SCREENS.flatMap(s => (s.video ? [`${s.media}.webp`, `${s.media}.webm`] : [`${s.media}.webp`]))
  ]);
  const produced = new Set([...PHONE.map(s => `${s}.webp`), ...VIDEOS.flatMap(v => [`${v}.webm`, `${v}.webp`])]);
  for (const file of cited) assert.ok(files.includes(file), `écran cité mais absent : ${file}`);
  for (const file of files) {
    assert.ok(cited.has(file), `écran non utilisé (à retirer de site/ecrans) : ${file}`);
    assert.ok(produced.has(file), `site/ecrans/${file} n'est pas produit par tools/make-site-media.mjs`);
    const data = fs.readFileSync(path.join(site, 'ecrans', file));
    assert.ok(data.length < (file.endsWith('.webm') ? 9e5 : 1.3e5), `${file} trop lourd : ${data.length} octets`);
    // Taille lue dans l'en-tête WebP étendu : 402 × 874 points à l'échelle 2.
    if (file.endsWith('.webp')) { assert.equal(data.toString('latin1', 0, 4) + data.toString('latin1', 8, 16), 'RIFFWEBPVP8X'); assert.deepEqual([data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1], [804, 1748], `${file} : taille`); }
  }
  // site/media, site.js, site.css et fonts/ sont ceux de l'accueil d'avant le 24/12/2026 : plus rien ne les cite.
  const scripts = fs.readdirSync(path.join(site, 'saisons')).map(f => read(`site/saisons/${f}`)).join('\n');
  assert.ok(!/\.\/media\/|site\.(?:js|css)|\.\/fonts\//.test(html + scripts));
});

test('image de partage : à jour, au bon format, décrite', () => {
  const data = fs.readFileSync(path.join(site, 'partage.jpg'));
  let at = 2; while (!(data[at + 1] >= 0xc0 && data[at + 1] <= 0xc2)) at += 2 + data.readUInt16BE(at + 2);
  assert.deepEqual([data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)], [1200, 630]); assert.ok(data.length < 3e5);
  assert.match(html, /property="og:image" content="[^"]+\/site\/partage\.jpg"/); assert.match(html, /property="og:image:alt" content="[^"]{30,}"/); assert.match(html, /name="twitter:card" content="summary_large_image"/);
  const facts = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(facts['@type'], 'SoftwareApplication'); assert.equal(facts.offers.price, PAYMENT_READY ? undefined : '0', 'gratuit tant que le paiement n’est pas ouvert');
});

test('liens ?ouvrir= : chacun est reconnu par l’appli, l’adresse est nettoyée', () => {
  const used = [...html.matchAll(/\?ouvrir=(\w+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(used)].sort(), ['aide', 'decouverte', 'exemple', 'forfaits', 'suggestions', 'support'], 'écrans de l’appli proposés par le site');
  for (const what of used) assert.ok(LINK_TARGETS[what], `?ouvrir=${what} inconnu de site-links.js`);
  assert.deepEqual(readLink('https://x.test/Parcelles/?ouvrir=support&a=1#today'), {what: 'support', target: ['help', 'support'], clean: '/Parcelles/?a=1#today'});
  assert.equal(readLink('https://x.test/Parcelles/?ouvrir=inconnu').target, null);
  assert.equal(readLink('https://x.test/Parcelles/#map'), null);
  assert.deepEqual(readLink('https://x.test/Parcelles/?ouvrir=exemple'), {what: 'exemple', target: ['action', 'open-demo'], clean: '/Parcelles/'});
  assert.match(read('today-actions.js'), /'open-demo'\(\)/, 'l’action existe dans l’appli');
  assert.match(read('app.js'), /import\('\.\/site-links\.js'\)/, 'chargé à la demande par app.js');
});

test('openFromLink : ouvre l’écran, nettoie l’adresse, action par le délégué de clics', () => {
  const calls = [], clicked = [];
  const win = {location: {href: 'https://x.test/Parcelles/?ouvrir=suggestions', hash: ''}, history: {state: null, replaceState: (s, t, url) => calls.push(url)}, setTimeout: fn => fn(), addEventListener() {}};
  const doc = {createElement: () => ({dataset: {}, click() { clicked.push(this.dataset.action); }, remove() {}}), body: {append() {}}};
  openFromLink({openHelp: g => calls.push(`help:${g}`), openDiscovery: () => calls.push('discovery'), doc, win});
  assert.deepEqual(calls, ['/Parcelles/']);
  assert.deepEqual(clicked, ['open-suggestions']);
  win.location.href = 'https://x.test/Parcelles/?ouvrir=support';
  openFromLink({openHelp: g => calls.push(`help:${g}`), openDiscovery: () => {}, doc, win});
  assert.deepEqual(calls.slice(-1), ['help:support']);
});

test('?ouvrir=exemple&ecran= : chaque lien du site mène à un écran que l’appli sait ouvrir', () => {
  const used = [...html.matchAll(/\?ouvrir=exemple&amp;ecran=(\w+)/g)].map(m => m[1]), code = fs.readdirSync(root).filter(f => /-actions\.js$|^app[\w-]*\.js$/.test(f)).map(read).join('\n');
  assert.equal(used.length, 15, 'sept chapitres et huit applis');
  for (const name of used) assert.ok(Object.hasOwn(DEMO_SCREENS, name), `ecran=${name} inconnu de site-links.js`);
  for (const [name, {action, view, hash}] of Object.entries(DEMO_SCREENS)) {
    if (action) assert.ok(code.includes(`'${action}'(`), `${name} : action ${action} absente de l’appli`);
    if (view) assert.ok(read('index.html').includes(`id="view-${view}"`), `${name} : écran ${view} absent`);
    if (hash) assert.ok(buildDemoFarm(new Date()).parcelles.some(p => p.id === hash.split('/')[1]), `${name} : parcelle absente de la ferme d’exemple`);
    assert.ok(action || view || hash, name);
  }
  assert.deepEqual(readLink('https://x.test/Parcelles/?ouvrir=exemple&ecran=facturation&a=1'), {what: 'exemple', target: ['action', 'open-demo'], screen: {action: 'open-invoices', tab: 'suivi'}, clean: '/Parcelles/?a=1'});
  // Écran inconnu : l'accueil de la ferme d'exemple ; ailleurs que dans l'exemple, le paramètre n'est pas le nôtre.
  for (const bad of ['zzz', 'toString', '__proto__', '']) assert.equal(readLink(`https://x.test/?ouvrir=exemple&ecran=${bad}`).screen, undefined, bad);
  assert.equal(readLink('https://x.test/?ouvrir=aide&ecran=carte').clean, '/?ecran=carte');
});

test('?ouvrir=exemple&ecran= : jamais d’écran ouvert dans la vraie ferme', async () => {
  const log = [], href = 'https://x.test/Parcelles/?ouvrir=exemple&ecran=facturation', location = {href, hash: '', replace: hash => log.push(`remplace ${hash}`)};
  const win = {location, history: {state: null, replaceState: (s, t, url) => log.push(`adresse ${url}`)}, setTimeout: fn => log.push(fn()), addEventListener() {}};
  const doc = {createElement: () => ({dataset: {}, click() { log.push({...this.dataset}); }, remove() {}}), body: {append() {}}};
  const go = async inside => { log.length = 0; openFromLink({openHelp() {}, openDiscovery() {}, enterDemo: async () => inside, doc, win}); await log.find(x => x instanceof Promise); return log.filter(x => !(x instanceof Promise)); };
  // Pas encore dans l'exemple : l'appli y entre et se recharge ; l'adresse garde le lien, rien ne s'ouvre avant.
  assert.deepEqual(await go(undefined), []);
  assert.deepEqual(await go(true), ['adresse /Parcelles/', {action: 'open-invoices', tab: 'suivi'}]);
  location.href = 'https://x.test/Parcelles/?ouvrir=exemple&ecran=parcelle';
  // La fiche d'une parcelle remplace l'entrée d'arrivée, et l'adresse garde l'accueil où l'appli vient de passer.
  location.hash = '#today';
  assert.deepEqual(await go(true), ['adresse /Parcelles/#today', 'remplace #parcel/demo_p01/activity']);
  const app = read('app.js');
  assert.match(app, /openFromLink\(\{openHelp,openDiscovery,enterDemo,arrival:on=>\{arriving=on;\}\}\)/); assert.match(app, /isStaleVisit\(state\(\)\)\)\{closeModal\(\);switchView\('today'\);return true;\}/);
});

test('arrivée depuis le site : rien ne s’ajoute à l’historique avant le premier vrai geste (un seul « précédent »)', async () => {
  const run = async (search, enterDemo) => {
    const log = [], on = new Map(); let pending;
    const win = {location: {href: `https://x.test/Parcelles/${search}`, hash: '', replace() {}}, history: {state: null, replaceState() {}}, setTimeout: fn => { pending = fn(); },
      addEventListener: (type, fn) => on.set(type, fn), removeEventListener: type => on.delete(type)};
    const doc = {createElement: () => ({dataset: {}, click() { log.push('ouvre'); on.get('click')?.({isTrusted: false}); }, remove() {}}), body: {append() {}}};
    openFromLink({openHelp: () => log.push('ouvre'), openDiscovery: () => log.push('ouvre'), enterDemo, arrival: active => log.push(active), doc, win});
    await Promise.resolve(pending).catch(() => {});
    return {log, on};
  };
  for (const [search, inside] of [['?ouvrir=exemple&ecran=facturation', true], ['?ouvrir=suggestions'], ['?ouvrir=aide']]) {
    const {log, on} = await run(search, async () => inside);
    assert.deepEqual(log, [true, 'ouvre'], search);
    on.get('click')({isTrusted: false}); assert.equal(log.length, 2, 'un clic simulé n’est pas un geste');
    on.get('pointerdown')({isTrusted: true}); assert.deepEqual(log, [true, 'ouvre', false]); assert.equal(on.size, 0);
  }
  // Lien inconnu, ou entrée impossible dans la ferme d'exemple : l'appli ne reste jamais bloquée en mode « arrivée ».
  assert.deepEqual((await run('?ouvrir=zzz')).log, [true, false]);
  const failed = await run('?ouvrir=exemple&ecran=carte', async () => { throw new Error('stockage plein'); });
  failed.on.get('keydown')({isTrusted: true}); assert.deepEqual(failed.log, [true, false]);
  assert.match(read('app.js'), /function updateRoute\(hash,mode='push'\)\{if\(location\.hash!==hash\)history\[arriving\|\|mode==='replace'\?'replaceState':'pushState'\]/);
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
