// Accueil du site vitrine, « Douze mois » (site/accueil.html et site/saisons/) : liens, médias, prix, données de la ferme d'exemple, repli sans 3D, aucune ressource tierce.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PLANS, formatPrice, PAYMENT_READY} from './pricing.js';
import {cultureColor} from './crop-colors.js';
import {APPS} from './apps.js';
import {LINK_TARGETS} from './site-links.js';
import {LIGHT, DAY_HOURS, MARK, dayLength} from './site/saisons/annee.js';
import {STEPS, SCREENS, direct} from './site/saisons/mise-en-scene.js';
import {PHONE, buildPhone, buildTile, buildSlab} from './site/saisons/modeles.js';

const root = path.dirname(fileURLToPath(import.meta.url)), site = path.join(root, 'site');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('site/accueil.html'), css = read('site/saisons/saisons.css'), page = read('site/saisons/page.js'), apps = read('site/saisons/vitrine.js');
const scripts = fs.readdirSync(path.join(site, 'saisons')).filter(f => f.endsWith('.js')), all = scripts.map(f => read(`site/saisons/${f}`)).join('\n');

test('liens, médias et ancres : tous présents', () => {
  for (const [, url] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    if (/^https?:/.test(url)) continue;
    if (url.startsWith('#')) { assert.match(html, new RegExp(`id="${url.slice(1)}"`), `ancre absente : ${url}`); continue; }
    if (url === '../' || url.startsWith('../?')) continue;
    assert.ok(fs.existsSync(path.resolve(site, url.replace(/\?.*$/, ''))), `lien cassé : ${url}`);
  }
  for (const [, what] of html.matchAll(/\?ouvrir=(\w+)/g)) assert.ok(LINK_TARGETS[what], `?ouvrir=${what} inconnu de l’appli`);
  for (const s of SCREENS) for (const ext of s.video ? ['webp', 'webm'] : ['webp']) assert.ok(fs.existsSync(path.join(site, 'ecrans', `${s.media}.${ext}`)), `écran absent : ${s.media}.${ext}`);
  for (const [, file] of html.matchAll(/data-ecran="([\w-]+)"/g)) assert.ok(fs.existsSync(path.join(site, 'ecrans', `${file}.webp`)), `écran absent : ${file}`);
  for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.resolve(site, 'saisons', url)), `police absente : ${url}`);
});

test('aucune ressource tierce, aucune adresse personnelle, fichiers versionnés', () => {
  const loads = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('https://berthillotthibault-spec.github.io/'));
  assert.deepEqual(loads, []);
  assert.ok(!/https?:\/\//.test(all.replace(/^\s*\/\/.*$/gm, '')), 'aucun appel réseau vers l’extérieur dans les scripts');
  assert.ok(!/@gmail\.com/i.test(html + all));
  // Une version unique, pour la feuille, la page et tous les modules qu'elle importe (table d'importation).
  const version = html.match(/page\.js\?v=(\d+)"/)[1], table = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  assert.ok(html.includes(`saisons.css?v=${version}"`)); for (const [, v] of html.matchAll(/\?v=(\d+)/g)) assert.equal(v, version);
  const seen = new Set(), follow = file => { if (seen.has(file)) return; seen.add(file); for (const [, to] of read(file).matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) follow(path.posix.normalize(path.posix.join(path.posix.dirname(file), to))); };
  follow('site/saisons/page.js'); seen.delete('site/saisons/page.js');
  assert.deepEqual(Object.keys(table).map(k => path.posix.normalize(path.posix.join('site', k))).sort(), [...seen].sort(), 'table d’importation = modules réellement chargés');
  for (const [key, to] of Object.entries(table)) assert.equal(to, `${key}?v=${version}`);
});

test('tarifs = pricing.js, prix annoncés comme provisoires', () => {
  for (const plan of PLANS) {
    assert.equal(html.match(new RegExp(`data-price="${plan.id}">([^<]+)<`))?.[1].replace(/\s/g, ' '), formatPrice(plan.monthly).replace(/\s/g, ' '));
    const card = html.match(new RegExp(`<article data-plan="${plan.id}">[\\s\\S]*?</article>`))[0];
    assert.ok(card.includes(`<h4>${plan.name}</h4>`) && card.includes(plan.pitch));
    assert.deepEqual([...card.matchAll(/<li>([^<]+)<\/li>/g)].map(m => m[1]), [...plan.highlights]);
  }
  assert.match(html, /Prix provisoires/); assert.equal(/Gratuit aujourd’hui[\s\S]*rien n’est facturé et toutes les fonctions sont accessibles/.test(html), !PAYMENT_READY, 'gratuité annoncée tant que le paiement n’est pas ouvert');
  assert.match(read('pricing-ui.js'), /rien n’est facturé et toutes les fonctions restent accessibles/);
});

test('démarrer, questions : ce que la page promet existe dans l’appli', () => {
  const app = read('app.js'), help = read('help-center.js'), privacy = read('confidentialite.html');
  for (const label of ['Retrouver mes parcelles sur la carte PAC', 'Depuis telepac', 'Mes Parcelles, Smag, Geofolia', 'Excel, SHP, GeoJSON, CSV ou XML', 'Explorer une ferme d’exemple']) assert.ok(app.includes(label), label);
  assert.match(help, /Météo, carte PAC et images satellite attendent le réseau/); assert.match(help, /téléchargez les fonds de vos parcelles avant de partir/);
  assert.match(privacy, /« Exporter toutes mes données »/); assert.match(privacy, /« Tout effacer de cet appareil »/);
  assert.match(read('install-ui.js'), /Sur l’écran d’accueil/);
  assert.equal([...html.matchAll(/<details[ >]/g)].length, 8); assert.equal([...html.match(/<ol class="etapes">[\s\S]*?<\/ol>/)[0].matchAll(/<h3>/g)].length, 3);
});

test('registre : le format officiel annoncé est celui que l’appli applique, avec ses quatre exports et sans rien certifier', () => {
  const rules = read('phyto-register.js'), screen = read('phyto-register-ui.js');
  assert.match(html, /au format officiel 2027/); assert.match(html, /règlement \(UE\) 2023\/564, arrêté du 24 décembre 2025/); assert.match(html, /ne le certifie pas/);
  assert.match(rules, /LEGAL_SOURCE='[^']*arrêté du 24\/12\/2025, règlement \(UE\) 2023\/564/); assert.match(rules, /LEGAL_FORMAT_DATE='2027-/);
  for (const kind of ['csv', 'xml', 'json', 'pdf']) assert.ok(screen.includes(`data-pr-export="${kind}"`), kind);
});

test('combien serez-vous : douze lamelles, douze personnes, un curseur nommé ; les limites restent celles de pricing.js', () => {
  assert.match(html, /<label for="personnes">[^<]+<\/label>/); assert.match(html, /<input id="personnes" type="range" min="1" max="12" step="1"/);
  assert.equal(html.match(/<span class="barres" aria-hidden="true">((?:<i><\/i>)+)<\/span>/)[1].length / '<i></i>'.length, 12);
  assert.match(read('site/saisons/page.js'), /PLANS\.find\(p => n <= p\.users\)/);
  assert.deepEqual([1, 2, 5, 6, 12].map(n => PLANS.find(p => n <= p.users).id), ['solo', 'team', 'team', 'pro', 'pro']);
});

test('menu : fonds pleins, aucun titre ne se devine derrière', () => {
  const rules = [...read('site/saisons/saisons.css').matchAll(/^[^\n{]*\.barre(?:\.sur-clair|\.sur-carte|:not\(\.sur-clair\))\{([^}]*background:([^;}]+)[^}]*)\}/gm)];
  assert.equal(rules.length, 3); for (const [, rule, color] of rules) { assert.match(color, /^(?:#[\da-f]{6}|var\(--sapin\))$/); assert.doesNotMatch(rule, /backdrop-filter/); }
});

test('dessin des données : un état par ligne, décoratif, et les mêmes services que le texte', () => {
  const states = [...html.matchAll(/<div data-etat="(\w+)"/g)].map(m => m[1]), css = read('site/saisons/saisons.css'), drawn = html.match(/<div class="services">([\s\S]*?)<\/div>/)[1], said = html.match(/<strong>(Météo, cartes[^<]+)<\/strong>/)[1].toLowerCase(), told = html.match(/<div data-etat="compte">[\s\S]*?<\/div>/)[0];
  assert.deepEqual(states, ['telephone', 'reseau', 'compte', 'jamais']); assert.match(html, /<div class="schema" aria-hidden="true">/);
  for (const state of states.slice(1)) assert.ok(css.includes(`[data-etat=${state}]`), state);
  // Ce que voit le gérant : dit ici comme dans la page Confidentialité, dernière visite comprise.
  assert.match(read('confidentialite.html'), /la date de votre dernière visite/); assert.match(told, /la dernière visite/);
  for (const [, name] of drawn.matchAll(/<span>([^<]+)<\/span>/g)) assert.ok(said.includes(name.toLowerCase()), name);
  for (const [, name] of html.match(/<div class="tel">([\s\S]*?)<\/div>/)[1].matchAll(/<i[^>]*>([^<]+)<\/i>/g)) assert.match(html, new RegExp(`Tout ce que vous notez</strong><span>[^<]*${name}`, 'i'));
});

test('carte à toucher : parcellaire imaginaire, cultures et couleurs de l’appli, relevé juste au départ', () => {
  const lots = [...html.matchAll(/<path d="(M[^"]+Z)" data-ha="([\d.]+)" data-culture="([^"]+)" data-au="(-?\d+) (-?\d+)" data-sens="(-?\d+)" style="--c:(#\w{6})"( class="prise")?\/>/g)].map(m => ({shape: m[1], ha: Number(m[2]), crop: m[3], color: m[7], on: Boolean(m[8])}));
  assert.ok(lots.length > 60 && lots.length < 110, `${lots.length} parcelles`); assert.equal((html.match(/data-culture="/g) || []).length, lots.length);
  for (const lot of lots) { assert.ok(lot.ha > 0.5 && lot.ha < 30, `${lot.ha} ha`); assert.equal(lot.color, cultureColor(lot.crop), lot.crop); }
  const chosen = lots.filter(l => l.on), total = chosen.reduce((s, l) => s + l.ha, 0);
  assert.equal(chosen.length, 3); assert.equal(new Set(chosen.map(l => l.crop)).size, 3, 'trois cultures différentes');
  assert.match(html, /data-parcelles>3 parcelles</); assert.ok(html.includes(`data-hectares>${total.toFixed(1).replace('.', ',')}&nbsp;ha<`), 'hectares annoncés sans script');
  assert.match(html, /le parcellaire est imaginaire/);
});

test('lamelles des forfaits : une par personne, comme pricing.js', () => {
  for (const plan of PLANS) { const n = (html.match(new RegExp(`data-plan="${plan.id}">\\s*<div class="places" aria-hidden="true">((?:<i></i>)+)</div>`))[1].match(/<i>/g) || []).length; assert.equal(n, Number.isFinite(plan.users) ? plan.users : 12, plan.name); }
});

test('vos données : ce qui est dit rester, sortir ou ne jamais arriver vient de la page Confidentialité', () => {
  const privacy = read('confidentialite.html');
  assert.match(privacy, /Ni publicité, ni mesure d’audience, ni revente de données/); for (const never of ['Publicité', 'Mesure d’audience', 'Revente de données']) assert.ok(html.includes(`<s>${never}</s>`), never);
  for (const word of ['parcelles', 'travaux', 'stocks', 'clients', 'photos']) assert.ok(new RegExp(`Sur l’appareil</strong>[^<]*${word}`).test(privacy), word);
  assert.match(privacy, /Open-Meteo \(coordonnées de l’exploitation ou d’une parcelle\)/); assert.match(html, /Enregistrée chez Google Firebase/);
});

test('pages annexes : la feuille, le menu et les lamelles du site, un sommaire qui mène partout', () => {
  for (const file of ['cgu.html', 'confidentialite.html']) {
    const doc = read(file), heads = [...doc.matchAll(/<h2 id="(s\d+)">([^<]+)<\/h2>/g)], links = [...doc.matchAll(/<li><a href="#(s\d+)">([^<]+)<\/a><\/li>/g)];
    assert.ok(doc.includes('href="./site/annexes.css"') && doc.includes('href="./site/accueil.html"') && !/<style|<script/.test(doc), file);
    assert.ok(heads.length > 5); assert.deepEqual(links.map(m => [m[1], m[2]]), heads.map(m => [m[1], m[2]]), file); assert.equal((doc.match(/<h2/g) || []).length, heads.length);
  }
  const lost = read('404.html'); assert.ok([...lost.matchAll(/(?:href|src)="([^"]+)"/g)].every(m => m[1].startsWith('/Parcelles/')), 'page introuvable : chemins absolus, elle est servie à toute profondeur');
  for (const file of ['cgu.html', 'confidentialite.html', '404.html']) assert.equal((read(file).match(/<i><\/i>/g) || []).length, 12, file);
});

test('huit applis : toutes celles du lanceur, hors Réglages, chacune avec son écran et son texte', () => {
  const items = [...html.matchAll(/<li data-appli="(\w+)"([^>]*)><h3>([^<]+)<\/h3><p>([^<]{20,})<\/p><\/li>/g)].map(m => ({id: m[1], screen: m[2].match(/data-ecran="([\w-]+)"/)?.[1], title: m[3]}));
  assert.deepEqual(items.map(i => i.id).sort(), APPS.map(a => a.id).filter(id => id !== 'reglages').sort());
  for (const i of items) { assert.ok(i.screen, `${i.id} : aucun écran à montrer`); assert.equal(i.title, APPS.find(a => a.id === i.id).title); }
  assert.equal(new Set(items.map(i => i.screen)).size, 8, 'huit écrans différents');
  assert.match(html, /noms, montants et cours sont fictifs/);
  // Onglets accessibles : rôles, sélection annoncée, flèches du clavier.
  for (const part of ["'tablist'", "'tab'", "'tabpanel'", 'aria-selected', 'ArrowDown']) assert.ok(apps.includes(part), part);
});

test('ferme d’exemple : les parcelles et surfaces citées sont celles de tools/site-farm.mjs', () => {
  const seed = [...read('tools/site-farm.mjs').matchAll(/^ {2}\['([^']+)', ([\d.]+), \[/gm)].map(([, nom, ha]) => ({nom, ha}));
  assert.equal(seed.length, 15);
  for (const [, nom] of html.matchAll(/<li>[^,<]+, ([^<]+)<span>Gardé/g)) assert.ok(seed.some(p => p.nom === nom), `parcelle inconnue : ${nom}`);
  for (const [, nom, ha] of html.matchAll(/(Les Noues|Grand Champ|Le Pré Bas|La Côte|Le Grand Pré) : [^,"]+, ([\d,]+) hectares/g)) assert.equal(seed.find(p => p.nom === nom).ha, ha.replace(',', '.'));
});

test('promesses mesurées : rien que l’appli ne contredise', async () => {
  const {COMPARISON, PRICES_PROVISIONAL, TRIAL_MONTHS} = await import('./pricing.js');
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
  const ids = [...html.matchAll(/id="(\w+)" (?:data-coin="\w+" )?data-etape="(\d)"/g)].map(m => m[1]);
  assert.equal(ids.length, STEPS.length); assert.deepEqual(ids.slice(1, -1), STEPS.slice(1, -1).map(s => s.id));
  let last = null;
  for (let p = 0; p <= 8.0001; p += 0.01) for (const wide of [true, false]) {
    const st = direct(Math.min(8, p), {wide});
    for (const v of [...st.pose, ...st.coin, ...st.soie, ...st.astre, st.dx, st.grow, st.out, st.month, st.level, st.screen[2]]) assert.ok(Number.isFinite(v));
    if (wide) { if (last) st.pose.forEach((v, k) => assert.ok(Math.abs(v - last.pose[k]) < 0.5, `saut de pose à p = ${p.toFixed(2)}`)); last = st; }
  }
  // Le texte et le téléphone se font face : même coin dans la page et dans la scène.
  for (const step of STEPS.slice(1, -1)) assert.equal(html.match(new RegExp(`id="${step.id}" (?:data-coin="(\\w+)" )?data-etape`))[1] || 'bg', step.coin, step.id);
  // Le soleil suit l'année : plus haut en juillet qu'en janvier.
  const high = id => STEPS.find(s => s.id === id).astre[1]; assert.ok(high('janvier') < high('avril') && high('avril') < high('juillet') && high('septembre') < high('juillet'));
  // Blocs détachés : dans la capture, et refermés quand l'écran change.
  for (const s of SCREENS) for (const [x0, y0, x1, y1] of s.cuts) assert.ok(x0 >= 0 && y0 >= 0 && x1 <= PHONE.points[0] && y1 <= PHONE.points[1] && x1 > x0 && y1 > y0);
  for (let p = 1; p < 6; p += 0.01) { const st = direct(p); if (st.screen[2] > 0 && st.screen[2] < 1) assert.equal(st.out, 0, `blocs ouverts pendant un changement d’écran (p = ${p.toFixed(2)})`); }
});

test('volumes : nombres finis, normales unitaires', () => {
  // iPhone 18 Pro : châssis 71,9 × 150 × 8,75 mm, écran de 402 × 874 points.
  assert.ok(Math.abs(PHONE.body / PHONE.tall - 71.9 / 150) < 1e-6 && Math.abs(PHONE.deep / PHONE.tall - 8.75 / 150) < 1e-6 && Math.abs(PHONE.w / PHONE.h - 402 / 874) < 1e-3);
  for (const mesh of [buildSlab(4, 0.42), buildPhone(), buildTile(MARK[0].poly.map(([x, y]) => [x / 128, -y / 128]))]) for (let i = 0; i < mesh.length; i += 10) {
    assert.ok(mesh.slice(i, i + 10).every(Number.isFinite)); const n = Math.hypot(mesh[i + 3], mesh[i + 4], mesh[i + 5]); assert.ok(n > 0.7 && n < 1.01, `normale ${n}`);
  }
});

test('repli : la page est complète sans 3D ni animation', () => {
  assert.match(html, /WebGL2RenderingContext && !matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(page, /classList\.remove\('vivant'\)/); assert.match(page, /addEventListener\('webglcontextlost', /); assert.match(page, /addEventListener\('webglcontextrestored', /);
  assert.match(css, /@media print\{/); assert.match(css, /forced-colors:active/); assert.match(html, /forced-colors: active/);
  // Script introuvable : ni scène, ni listes repliées que rien ne rouvrirait.
  assert.match(html, /onerror="document\.documentElement\.classList\.remove\('vivant', 'js'\)"/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  for (const section of html.matchAll(/<section class="chapitre" [\s\S]*?<\/section>/g)) assert.match(section[0], /<figure class="capture iphone"><img [^>]*alt="[^"]{20,}"/);
  // Un moyen d'arrêter le mouvement (WCAG 2.2.2).
  assert.match(html, /class="pause"[^>]*aria-label="Mettre les animations en pause"/);
});

test('accessibilité de base : langue, titre unique, images décrites', () => {
  assert.match(html, /<html lang="fr">/); assert.equal((html.match(/<h1\b/g) || []).length, 1);
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) assert.match(tag, /\balt="/, tag);
});
