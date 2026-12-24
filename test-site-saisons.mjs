// Accueil du site vitrine, « Douze mois » (site/accueil.html et site/saisons/) : liens, médias, prix, données de la ferme d'exemple, repli sans 3D, aucune ressource tierce.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PLANS, formatPrice} from './pricing.js';
import {APPS} from './apps.js';
import {LINK_TARGETS} from './site-links.js';
import {LIGHT, DAY_HOURS, MARK, dayLength} from './site/saisons/annee.js';
import {STEPS, SCREENS, direct} from './site/saisons/mise-en-scene.js';
import {buildPhone, buildTile} from './site/saisons/modeles.js';

const root = path.dirname(fileURLToPath(import.meta.url)), site = path.join(root, 'site');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('site/accueil.html'), css = read('site/saisons/saisons.css'), page = read('site/saisons/page.js');
const scripts = fs.readdirSync(path.join(site, 'saisons')).filter(f => f.endsWith('.js')), all = scripts.map(f => read(`site/saisons/${f}`)).join('\n');

test('liens, médias et ancres : tous présents', () => {
  for (const [, url] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    if (/^https?:/.test(url)) continue;
    if (url.startsWith('#')) { assert.match(html, new RegExp(`id="${url.slice(1)}"`), `ancre absente : ${url}`); continue; }
    if (url === '../' || url.startsWith('../?')) continue;
    assert.ok(fs.existsSync(path.resolve(site, url.replace(/\?.*$/, ''))), `lien cassé : ${url}`);
  }
  for (const [, what] of html.matchAll(/\?ouvrir=(\w+)/g)) assert.ok(LINK_TARGETS[what], `?ouvrir=${what} inconnu de l’appli`);
  for (const s of SCREENS) for (const ext of s.video ? ['jpg', 'webm'] : ['jpg']) assert.ok(fs.existsSync(path.join(site, 'media', `${s.media}.${ext}`)), `écran absent : ${s.media}.${ext}`);
  for (const [, file] of html.matchAll(/data-ecran="([\w-]+)"/g)) assert.ok(fs.existsSync(path.join(site, 'media', `${file}.jpg`)), `écran absent : ${file}`);
  for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.resolve(site, 'saisons', url)), `police absente : ${url}`);
});

test('aucune ressource tierce, aucune adresse personnelle, fichiers versionnés', () => {
  const loads = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('https://berthillotthibault-spec.github.io/'));
  assert.deepEqual(loads, []);
  assert.ok(!/https?:\/\//.test(all.replace(/^\s*\/\/.*$/gm, '')), 'aucun appel réseau vers l’extérieur dans les scripts');
  assert.ok(!/@gmail\.com/i.test(html + all));
  assert.match(html, /saisons\.css\?v=\d+"/); assert.match(html, /page\.js\?v=\d+"/);
});

test('tarifs = pricing.js, prix annoncés comme provisoires', () => {
  for (const plan of PLANS) {
    assert.equal(html.match(new RegExp(`data-price="${plan.id}">([^<]+)<`))?.[1].replace(/\s/g, ' '), formatPrice(plan.monthly).replace(/\s/g, ' '));
    const card = html.match(new RegExp(`<article data-plan="${plan.id}">[\\s\\S]*?</article>`))[0];
    assert.ok(card.includes(`<h3>${plan.name}</h3>`) && card.includes(plan.pitch));
    assert.deepEqual([...card.matchAll(/<li>([^<]+)<\/li>/g)].map(m => m[1]), [...plan.highlights]);
  }
  assert.match(html, /Prix provisoires/); assert.match(html, /rien n’est prélevé aujourd’hui/);
});

test('huit applis : toutes celles du lanceur, hors Réglages', () => {
  assert.deepEqual([...html.matchAll(/data-appli="(\w+)"/g)].map(m => m[1]).sort(), APPS.map(a => a.id).filter(id => id !== 'reglages').sort());
});

test('ferme d’exemple : les parcelles et surfaces citées sont celles de tools/seed-demo.mjs', () => {
  const seed = [...read('tools/seed-demo.mjs').matchAll(/\['p\d', '([^']+)', '([^']+)', ([\d.]+),/g)].map(([, nom, culture, ha]) => ({nom, culture, ha}));
  assert.equal(seed.length, 5);
  for (const [, nom] of html.matchAll(/<li>[^,<]+, ([^<]+)<span>Gardé/g)) assert.ok(seed.some(p => p.nom === nom), `parcelle inconnue : ${nom}`);
  for (const [, nom, ha] of html.matchAll(/(Les Noues|Grand Champ|Le Pré Bas|La Côte|Le Grand Pré) : [^,"]+, ([\d,]+) hectares/g)) assert.equal(seed.find(p => p.nom === nom).ha, ha.replace(',', '.'));
});

test('promesses mesurées : rien que l’appli ne contredise', async () => {
  const {COMPARISON, PRICES_PROVISIONAL, PAYMENT_READY, TRIAL_MONTHS} = await import('./pricing.js');
  assert.ok(!/trois touchers|3 touchers/i.test(html), 'la saisie demande plus de trois appuis (quick-work-ui.js)');
  assert.equal(COMPARISON.find(([f]) => f === 'Devis, factures et relances')[1], false); assert.match(html, /Dès le forfait Équipe/);
  assert.match(html, /simulation PAC/);
  assert.ok(!/rien n’est envoyé|rien ne sort|Seules la météo/i.test(html), 'sans compte, l’appli interroge aussi d’autres services (privacy.js)');
  assert.match(html, /à écrire au support/);
  assert.equal(TRIAL_MONTHS, 3); assert.match(html, /carte bancaire sera demandée au début de l’essai/);
  // À revoir le jour où les prix sont fixés ou le paiement ouvert.
  assert.ok(PRICES_PROVISIONAL && !PAYMENT_READY, 'mettre à jour la section Tarifs de site/accueil.html');
});

test('douze lamelles : hauteur tirée de la durée réelle du jour à 46,3° N', () => {
  const mid = [288, 319, 349, 15, 46, 75, 105, 136, 166, 197, 228, 258];
  assert.equal(DAY_HOURS.length, 12); assert.equal(LIGHT.length, 12); assert.equal((html.match(/data-mois="/g) || []).length, 12);
  DAY_HOURS.forEach((h, i) => assert.ok(Math.abs(h - dayLength(mid[i], 46.3)) < 0.15, `mois ${i} : ${h} h`));
});

test('frise : chaque mois mène au chapitre qui le raconte, sans trou ni retour en arrière', () => {
  const links = [...html.matchAll(/<a href="#(\w+)" data-mois="(\d+)" aria-label="([^":]+?)\s: /g)].map(m => ({goal: m[1], i: Number(m[2]), name: m[3]}));
  assert.deepEqual(links.map(l => l.i), [...Array(12).keys()]);
  // Mois racontés par chaque chapitre ; le mois éclairé par la scène en fait partie.
  const told = {octobre: [0, 1], janvier: [2, 3], avril: [4, 5, 6], mai: [7, 8], juillet: [9], aout: [10], septembre: [11]};
  for (const step of STEPS.slice(1, -1)) {
    assert.deepEqual(links.filter(l => l.goal === step.id).map(l => l.i), told[step.id], `mois du chapitre ${step.id}`);
    assert.ok(told[step.id].includes(step.month), `lumière du chapitre ${step.id}`);
  }
});

test('marque en volume = parcelles.svg', () => {
  const svg = [...read('parcelles.svg').matchAll(/<path d="([^"]+)" fill="(#\w+)"/g)].map(([, d, color]) => ({color, poly: [...d.matchAll(/(\d+) (\d+)/g)].map(m => [Number(m[1]), Number(m[2])])}));
  assert.deepEqual(MARK.map(({color, poly}) => ({color, poly})), svg);
});

test('mise en scène : une étape par bloc de la page, valeurs finies et continues', () => {
  const ids = [...html.matchAll(/id="(\w+)" data-etape="(\d)"/g)].map(m => m[1]);
  assert.equal(ids.length, STEPS.length); assert.deepEqual(ids.slice(1, -1), STEPS.slice(1, -1).map(s => s.id));
  let last = null;
  for (let p = 0; p <= 8.0001; p += 0.01) for (const wide of [true, false]) {
    const st = direct(Math.min(8, p), {wide});
    for (const v of [...st.pose, st.out, st.month, st.level, st.screen[2]]) assert.ok(Number.isFinite(v));
    if (wide) { if (last) st.pose.forEach((v, k) => assert.ok(Math.abs(v - last.pose[k]) < 0.5, `saut de pose à p = ${p.toFixed(2)}`)); last = st; }
  }
  // Blocs détachés : dans la capture, et refermés quand l'écran change.
  for (const s of SCREENS) for (const [x0, y0, x1, y1] of s.cuts) assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 600 && y1 <= 1300 && x1 > x0 && y1 > y0);
  for (let p = 1; p < 6; p += 0.01) { const st = direct(p); if (st.screen[2] > 0 && st.screen[2] < 1) assert.equal(st.out, 0, `blocs ouverts pendant un changement d’écran (p = ${p.toFixed(2)})`); }
});

test('volumes : nombres finis, normales unitaires', () => {
  for (const mesh of [buildPhone(), buildTile(MARK[0].poly.map(([x, y]) => [x / 128, -y / 128]))]) for (let i = 0; i < mesh.length; i += 10) {
    assert.ok(mesh.slice(i, i + 10).every(Number.isFinite)); const n = Math.hypot(mesh[i + 3], mesh[i + 4], mesh[i + 5]); assert.ok(n > 0.7 && n < 1.01, `normale ${n}`);
  }
});

test('repli : la page est complète sans 3D ni animation', () => {
  assert.match(html, /WebGL2RenderingContext && !matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(page, /classList\.remove\('vivant'\)/); assert.match(page, /addEventListener\('webglcontextlost', /);
  // Script introuvable : ni scène, ni listes repliées que rien ne rouvrirait.
  assert.match(html, /onerror="document\.documentElement\.classList\.remove\('vivant', 'js'\)"/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  for (const section of html.matchAll(/<section class="chapitre" [\s\S]*?<\/section>/g)) assert.match(section[0], /<figure class="capture"><img [^>]*alt="[^"]{20,}"/);
  // Un moyen d'arrêter le mouvement (WCAG 2.2.2).
  assert.match(html, /class="pause"[^>]*aria-label="Mettre les animations en pause"/);
});

test('accessibilité de base : langue, titre unique, images décrites', () => {
  assert.match(html, /<html lang="fr">/); assert.equal((html.match(/<h1\b/g) || []).length, 1);
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) assert.match(tag, /\balt="/, tag);
});
