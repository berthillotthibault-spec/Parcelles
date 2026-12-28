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
import {STEPS, SCREENS, AIR, direct, leg, cue, sway, yields, finesse} from './site/saisons/mise-en-scene.js';
import {pulse, governor} from './site/saisons/cadence.js';
import {course, pace, nextStop, landing, wheelReader} from './site/saisons/pas.js';
import {PHONE, buildPhone, buildTile, buildSlab, buildBox} from './site/saisons/modeles.js';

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

test('arrivée par un lien : le bon chapitre dès la première image, son écran demandé avec la page, tous les modules ensemble', () => {
  const head = html.slice(0, html.indexOf('</head>')), steps = [...html.matchAll(/<section class="chapitre" id="(\w+)"[^>]*data-etape="(\d)"/g)].map(m => [m[1], Number(m[2])]);
  // Écrans préchargés : les mêmes que ceux de la scène, étape par étape, et la même demande que `fetch` (sinon tout part deux fois).
  const first = Object.fromEntries([...head.match(/const first = \{([^}]+)\}/)[1].matchAll(/(\w+): '([\w-]+)'/g)].map(m => [m[1], m[2]]));
  assert.equal(steps.length, 7); assert.deepEqual(first, Object.fromEntries(steps.map(([id, n]) => [id, SCREENS[n - 1].media])));
  assert.match(head, /at === 'haut' \? 'video-saisie'/); assert.equal(SCREENS[0].media, 'video-saisie');
  assert.match(head, /rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href: `\.\/ecrans\/\$\{first\}\.webp`/); assert.match(read('site/saisons/scene.js'), /mediaBase = '\.\/ecrans\/'/);
  const table = Object.values(JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports);
  assert.deepEqual([...head.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]).sort(), table.sort());
  // La page se place avant sa première image ; aucun défilement doux tant qu'elle n'est pas chargée.
  assert.match(html, /<\/footer>[\s\S]*goal\.scrollIntoView\(\{behavior: 'instant'\}\)[\s\S]*<\/body>/); assert.match(css, /html\.arrive\{scroll-behavior:auto\}/); assert.match(page, /classList\.remove\('arrive'\)/);
  // Le fond du mois attend la scène, puis se lève ; il revient si elle s'arrête.
  assert.match(css, /\.vivant\.pret \.chapitre::before\{opacity:0;visibility:hidden\}/); assert.match(page, /classList\.add\('pret'\)/); assert.match(page, /classList\.remove\('vivant', 'pret'\)/);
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
  const first = read('onboarding-ui.js') + read('rpg-onboarding-ui.js'), help = read('help-center.js'), privacy = read('confidentialite.html');
  for (const label of ['Retrouver mes parcelles', 'Carte PAC', 'Depuis telepac', 'Mes Parcelles, Smag, Geofolia', 'Excel, SHP, GeoJSON, CSV ou XML', 'Explorer une ferme d’exemple']) assert.ok(first.includes(label), label);
  assert.match(help, /Météo, carte PAC et images satellite attendent le réseau/); assert.match(help, /téléchargez les fonds de vos parcelles avant de partir/);
  assert.match(privacy, /« Exporter toutes mes données »/); assert.match(privacy, /« Tout effacer de cet appareil »/);
  assert.match(read('install-ui.js'), /Sur l’écran d’accueil/);
  assert.equal([...html.matchAll(/<details[ >]/g)].length, 8); assert.equal([...html.match(/<ol class="etapes">[\s\S]*?<\/ol>/)[0].matchAll(/<h3>/g)].length, 3);
});

test('registre : le format officiel annoncé est celui que l’appli applique, avec ses quatre exports et sans rien certifier', () => {
  const rules = read('phyto-register.js'), screen = read('phyto-register-ui.js');
  assert.match(html, /au format officiel 2027/); assert.match(html, /règlement \(UE\) 2023\/564, arrêté du 24 décembre 2025/); assert.match(html, /ne le certifie pas/);
  assert.match(rules, /LEGAL_SOURCE='[^']*arrêté du 24\/12\/2025, règlement \(UE\) 2023\/564/); assert.match(rules, /LEGAL_FORMAT_DATE='2027-/);
  for (const kind of ['csv', 'xml', 'json', 'pdf']) assert.ok(new RegExp(`(button|row)\\('${kind}', `).test(screen), kind);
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
  const items = [...html.matchAll(/<li data-appli="(\w+)"([^>]*)><h3>([^<]+)<\/h3><p>([^<]{20,})<\/p><a class="essai" [^>]*>Essayer ([^<]+)<span/g)].map(m => { assert.equal(m[5], m[3], 'le lien nomme son appli'); return {id: m[1], screen: m[2].match(/data-ecran="([\w-]+)"/)?.[1], title: m[3]}; });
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
    for (const v of [...st.pose, ...st.coin, ...st.soie.flat(), ...st.astre.flat(), ...st.tide, ...st.month, st.dx, st.grow, st.out, st.level, st.dark, st.screen[2]]) assert.ok(Number.isFinite(v));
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

test('netteté : la scène est affichée au pixel près de l’écran, et dessinée plus fine qu’affichée quand l’écran est ordinaire', () => {
  // Téléphone à 3 pixels par point : l’affichage suit l’écran (il s’arrêtait à 2), sans dépasser ce qu’un téléphone dessine en une image.
  const phone = finesse({width: 402, height: 740, dpr: 3}); assert.equal(phone.out, 3); assert.ok(phone.inner >= 2.9 && phone.inner <= 3);
  const screen = finesse({width: 1440, height: 900, dpr: 1}); assert.equal(screen.out, 1); assert.ok(screen.inner >= 1.39, `suréchantillonnage ${screen.inner}`);
  const retina = finesse({width: 1440, height: 900, dpr: 2}); assert.equal(retina.out, 2); assert.ok(retina.inner >= 1.9);
  for (const [width, height, dpr] of [[320, 568, 2], [402, 740, 3], [820, 1180, 2], [1280, 720, 1], [1920, 1080, 1.25], [2560, 1440, 1.5], [3840, 2160, 2], [0, 0, 1], [1024, 640, undefined]]) {
    const {out, inner} = finesse({width, height, dpr}), area = width * height;
    assert.ok(Number.isFinite(out) && Number.isFinite(inner) && out >= 1 && out <= 3 && inner > 0, `${width} × ${height}`);
    assert.ok(area * out * out <= Math.max(area, 9e6) * 1.001 && area * inner * inner <= 5.6e6 * 1.001, `trop de pixels à ${width} × ${height}`);
    if (area && area < 4e6) assert.ok(inner >= 0.8, `flou à ${width} × ${height} : ${inner}`);
  }
});

test('trajet entre deux mois : lisible dans les deux sens, sans saut, et le mois suivant gagne le mur du côté où va l’iPhone', () => {
  assert.deepEqual(leg(2.25), [2, 3, 0.25]); assert.deepEqual(leg(8), [7, 8, 1]); assert.deepEqual(leg(0), [0, 1, 0]);
  // Lien qui saute des chapitres : tout droit de l’un à l’autre, dans les deux sens, jamais plus d’un tour et rien des mois passés.
  assert.deepEqual(leg(4, [2, 6]), [2, 6, 0.5]); assert.deepEqual(leg(4, [6, 2]), [2, 6, 0.5]); assert.deepEqual(leg(7.5, [2, 6]), [7, 8, 0.5], 'hors du trajet : les voisines');
  for (const trip of [[1, 7], [7, 1], [2, 6], [0, 5], [3, 4]]) for (const wide of [true, false]) {
    const [i, j] = [...trip].sort((u, v) => u - v), poses = [], frames = [];
    for (let p = i; p <= j + 1e-9; p += (j - i) / 100) { const st = direct(Math.min(j, p), {wide, trip}); poses.push(st.pose); frames.push(st); assert.ok(st.at >= i && st.at <= j); assert.deepEqual(st.month.filter(m => m !== STEPS[i].month && m !== STEPS[j].month), []); }
    poses.slice(1).forEach((pose, k) => pose.forEach((v, n) => assert.ok(Math.abs(v - poses[k][n]) < 0.5, `saut entre ${i} et ${j}`)));
    assert.ok(Math.max(...poses.map(q => q[4])) - Math.min(...poses.map(q => q[4])) < Math.PI * 2.4, `plus d’un tour entre ${i} et ${j}`);
    // Tout ce qui se voit suit le même chemin, sans marche : place, taille, assombrissement, blocs.
    for (const key of ['dx', 'dy', 'scale', 'grow', 'dark', 'level', 'trio', 'out', 'turn']) frames.slice(1).forEach((st, k) => assert.ok(Math.abs(st[key] - frames[k][key]) < 0.09, `${key} saute entre ${i} et ${j}`));
    const near = (u, v) => u.forEach((x, n) => assert.ok(Math.abs(x - v[n]) < 1e-6 || (n === 4 && Math.abs(Math.sin(x - v[n])) < 1e-6)));
    near(poses[0], direct(i, {wide}).pose); near(poses.at(-1), direct(j, {wide}).pose);
  }
  // Front de lumière : hors de l’écran au départ et à l’arrivée, il n’avance que dans un sens.
  for (let i = 0; i < STEPS.length - 1; i++) {
    const front = f => direct(i + f).tide[0];
    assert.ok(front(0) < 0 && front(0.9999) > 1); for (let f = 0; f < 0.99; f += 0.01) assert.ok(front(f + 0.01) >= front(f));
    const cross = STEPS[i + 1].dx - STEPS[i].dx; if (cross) assert.equal(direct(i + 0.5).tide[1], Math.sign(cross), `sens du front après l’étape ${i}`);
  }
  // Textes : l’un s’efface avant que l’autre n’arrive ; posés, ils sont entiers et immobiles.
  for (let f = 0; f <= 1; f += 0.01) for (const k of [0, 1, 2]) for (const n of [0, 1, 2]) assert.ok(cue(f, true, k)[0] === 0 || cue(f, false, n)[0] === 0, `deux textes à la fois (${f.toFixed(2)})`);
  for (const k of [0, 1, 2, 3]) { assert.deepEqual(cue(0, true, k).map(Math.abs), [1, 0]); assert.deepEqual(cue(1, false, k).map(Math.abs), [1, 0]); assert.equal(cue(1, true, k)[0], 0); assert.equal(cue(0, false, k)[0], 0); }
  assert.ok(cue(0.2, true)[1] < 0 && cue(0.7, false)[1] > 0, 'il part vers le haut, il arrive d’en bas');
});

test('poids de l’iPhone : il traîne derrière son trajet, se balance un peu à l’arrivée, puis ne bouge plus', () => {
  // Un trajet de 1,35 s, à 60 puis à 15 images par seconde : la même course, à peu de chose près.
  const play = step => { const s = sway(), gaps = []; for (let t = 0; t < 4; t += step) gaps.push(s.add(0.5 * course(Math.min(1, t / 1.35), 0), step)); return gaps; };
  const gaps = play(1 / 60), late = Math.min(...gaps), swing = Math.max(...gaps);
  assert.ok(late < -0.04 && late > -0.3, `retard ${late}`); assert.ok(swing > 0.003 && swing < -late * 0.7, `balancement ${swing}`);
  assert.ok(gaps.slice(-30).every(v => Math.abs(v) < 0.001), 'il finit immobile'); assert.ok(Math.abs(Math.min(...play(1 / 15)) - late) < 0.05);
  // Page reprise ailleurs, image très en retard, pause : jamais d’élan fou.
  const s = sway(); s.add(0, 0.016); assert.equal(s.add(50, 0.016), 0); assert.ok(Math.abs(s.add(50.5, 5)) < 0.01); s.still(); assert.equal(s.add(-3, 0.016), 0); assert.equal(s.add(-3, 0), 0);
  // L’inclinaison plie vers sa limite sans buter : la pente ne casse jamais.
  for (let v = -2, pente = null; v < 2; v += 0.02) { const next = yields(v + 0.02, 0.36) - yields(v, 0.36); assert.ok(Math.abs(yields(v, 0.36)) < 0.36 && next > 0 && (pente === null || Math.abs(next - pente) < 0.001)); pente = next; }
});

test('air du mois : chaque étape a le sien, et en route les deux mois sont donnés par paire', () => {
  for (const step of STEPS) assert.ok(Object.values(AIR).includes(step.air), step.id);
  for (const [name, {fall, grain, share}] of Object.entries(AIR)) {
    assert.ok(fall.length === 4 && grain.length === 4 && [...fall, ...grain, share].every(Number.isFinite), name); assert.ok(share > 0 && share <= 1 && fall[3] > 0 && fall[3] < 0.05, name);
  }
  // La neige et la pluie tombent, la pluie bien plus vite.
  assert.ok(AIR.neige.fall[1] < 0 && AIR.giboulee.fall[1] < AIR.neige.fall[1] * 5);
  assert.deepEqual(direct(2.5).air, [STEPS[2].air, STEPS[3].air]); assert.deepEqual(direct(4, {trip: [2, 6]}).air, [STEPS[2].air, STEPS[6].air]);
});

test('flou de mouvement : seulement quand l’iPhone bouge, jamais en pause ni après un saut', () => {
  const scene = read('site/saisons/scene.js');
  assert.match(page, /before: cut \|\| raw > 120 \? null : past/); assert.match(page, /cut = paused \|\| !from0/); assert.match(scene, /if \(far < 1\.2\) return false;/);
  // Encombrement du téléphone : une boîte fermée, à ses dimensions.
  const box = buildBox(PHONE.body, PHONE.tall, PHONE.deep), size = [PHONE.body, PHONE.tall, PHONE.deep]; assert.equal(box.length, 36 * 3); box.forEach((v, i) => assert.ok(Math.abs(Math.abs(v) - size[i % 3] / 2) < 1e-6));
});

test('cadence : une machine en retard dessine moins fin en route, retrouve sa finesse, et ne baisse pas pour rien', () => {
  const trip = (g, gap, beat = 16.7, n = 72) => { for (let i = 0; i < n; i++) g.feed(typeof gap === 'function' ? gap(g.value) : gap, beat); g.rest(); return g.value; };
  // Machine à l’aise : la finesse monte jusqu’à la pleine définition et y reste.
  const quick = governor({floor: 0.55, start: 0.85}); for (let i = 0; i < 4; i++) trip(quick, 16.7); assert.equal(quick.value, 1); trip(quick, i => 16.7); assert.equal(quick.value, 1);
  // Machine que les pixels ralentissent : elle descend là où elle tient le rythme, sans osciller.
  const busy = governor({floor: 0.55, start: 0.85}), cost = v => 40 * v * v; for (let i = 0; i < 10; i++) trip(busy, cost);
  assert.ok(busy.value >= 0.55 && cost(busy.value) <= 16.7 * 1.6, `finesse ${busy.value}`); const held = busy.value; for (let i = 0; i < 4; i++) trip(busy, cost); assert.equal(busy.value, held);
  // Le frein est ailleurs : après deux baisses sans effet, la finesse de départ revient et n’y touche plus.
  const elsewhere = governor({floor: 0.55, start: 0.85}); for (let i = 0; i < 3; i++) trip(elsewhere, 33.4); assert.equal(elsewhere.value, 0.85);
  // Une image isolée en retard, un onglet qui revient : rien ne change.
  const calm = governor(); for (let i = 0; i < 48; i++) calm.feed(i % 12 ? 16.7 : 60, 16.7); assert.equal(calm.value, 1); calm.feed(5000, 16.7); assert.equal(calm.value, 1);
  // Écran à 120 images par seconde reconnu, valeurs folles ignorées ; on y tolère moins de flou.
  const beat = pulse(); for (let i = 0; i < 30; i++) beat.tick(i % 5 ? 8.3 : 900); assert.ok(Math.abs(beat.beat - 8.3) < 0.1);
  const pro = governor({floor: 0.55, start: 0.85}); for (let i = 0; i < 8; i++) trip(pro, v => 30 * v, 8.3); assert.ok(pro.value >= 0.7);
});

test('une seule horloge : la page, les textes et la scène avancent dans la même image', () => {
  const steps = read('site/saisons/pas.js');
  assert.ok(!/requestAnimationFrame/.test(steps), 'pas.js n’a pas sa propre boucle');
  // La page avance avant que la frame ne lise sa position.
  const frame = page.slice(page.indexOf('function frame(t)')); assert.ok(frame.indexOf('steer.advance(t)') > 0 && frame.indexOf('steer.advance(t)') < frame.indexOf('scrollY'));
  // Rien n’est réalloué ni recopié en route : la finesse change la part dessinée, pas les tampons.
  const scene = read('site/saisons/scene.js'), render = scene.slice(scene.indexOf('function render(')); assert.doesNotMatch(render, /resize\(|renderbufferStorage|texStorage2D/);
});

test('trajet : part et arrive en douceur, sans dépasser l’étape ni reculer', () => {
  for (const push of [0, 0.6, 1, 2.2]) {
    assert.equal(course(0, push), 0); assert.ok(Math.abs(course(1, push) - 1) < 1e-9); assert.ok(Math.abs(pace(0, push) - push) < 1e-9 && Math.abs(pace(1, push)) < 1e-9);
    for (let t = 0, last = 0; t <= 1; t += 0.01) { const y = course(t, push); assert.ok(y >= last - 1e-9 && y <= 1 + 1e-9, `élan ${push}, t = ${t.toFixed(2)}`); last = y; }
  }
  // Repris à rebours, le mouvement freine avant de revenir, sans saut.
  assert.ok(course(0.1, -1) < 0 && course(0.1, -1) > -0.2); assert.ok(Math.abs(course(1, -1) - 1) < 1e-9);
});

test('un geste, une étape : le chapitre suivant ou précédent, et la page libre entre les applis et les questions', () => {
  // Ouverture, sept chapitres, applis (8), puis la fin (9) et le pied de page (10).
  const stops = [0, 800, 1600, 2400, 3200, 4000, 4800, 5600, 6700, 12000, 12900, 13100], free = 8, go = (y, way) => nextStop(stops, free, y, way);
  assert.equal(go(1600, 1), 3, 'de décembre-janvier à février-avril'); assert.equal(go(1600, -1), 1);
  assert.equal(go(1601, 1), 3); assert.equal(go(1599, -1), 1); assert.equal(go(0, -1), -1); assert.equal(go(13100, 1), -1);
  assert.equal(go(5600, 1), 8); assert.equal(go(6700, -1), 7); assert.equal(go(6700, 1), -1, 'tarifs et questions se lisent librement'); assert.equal(go(9000, 1), -1); assert.equal(go(9000, -1), -1);
  assert.equal(go(12000, 1), 10); assert.equal(go(12000, -1), -1);
  // Page lâchée entre deux étapes : elle finit dans le sens pris, ou revient si le geste était à peine esquissé.
  assert.equal(landing(stops, free, 2000, 1600), 3); assert.equal(landing(stops, free, 1650, 1600), 2); assert.equal(landing(stops, free, 2000, 2400), 2); assert.equal(landing(stops, free, 2350, 2400), 3);
  assert.equal(landing(stops, free, 1600, 800), -1, 'déjà posée'); assert.equal(landing(stops, free, 9000, 6700), -1, 'zone libre'); assert.equal(landing(stops, free, 13100, 12900), -1);
});

test('molette et pavé tactile : l’élan d’un geste ne fait pas avancer deux fois', () => {
  const count = list => { const wheel = wheelReader(), seen = new Set(); for (const [delta, time] of list) { const {id, way, armed} = wheel(delta, time); if (armed) seen.add(`${id}:${way}`); } return seen.size; };
  assert.equal(count([[100, 0]]), 1); assert.equal(count([[100, 0], [100, 1500]]), 2); assert.equal(count([[100, 0], [-100, 60]]), 2);
  assert.equal(count([0, 1, 2, 3, 4].map(i => [100, i * 40])), 1, 'cinq crans rapprochés');
  // Pavé tactile : une montée, puis plus d’une seconde d’élan qui s’éteint.
  const swipe = from => [...Array(90).keys()].map(i => [i < 8 ? 6 + i * 9 : Math.max(1, 78 * 0.94 ** (i - 8)), from + i * 16]);
  assert.equal(count(swipe(0)), 1); assert.equal(count([...swipe(0).slice(0, 60), ...swipe(960)]), 2, 'un second geste pendant l’élan du premier');
  assert.equal(count([[1, 0], [2, 16], [1, 32]]), 0, 'un effleurement ne suffit pas');
});

test('étapes : un écran par chapitre, rien à faire défiler dans le vide ; les blocs se referment en route', () => {
  assert.match(css, /\.vivant \.ouverture\{[^}]*height:100vh/); assert.match(css, /\.vivant \.chapitre\{[^}]*height:100vh/);
  assert.ok(!/\.chapitre\{height:1[1-9]\dv/.test(css));
  for (let i = 1; i < STEPS.length - 2; i++) { assert.equal(direct(i + 0.5).out, 0); assert.ok(direct(i, {open: 1}).out >= direct(i, {open: 0.35}).out); assert.equal(direct(i, {open: 0}).out, 0); }
  // Scène recouverte en partie par un bloc plein : sans cette rotation invisible, Chromium laisse une bande vide de l’autre côté.
  assert.match(css, /\.vivant \.scene\{[^}]*transform:rotate\(\.0002deg\)/);
  // Écouteurs posés avec `signal` : tout se débranche avec la scène.
  const steps = read('site/saisons/pas.js'), wired = [...steps.matchAll(/addEventListener\(/g)].length;
  assert.ok(wired >= 10); assert.equal((steps.match(/passive: false, signal/g) || []).length, 2, 'molette et doigt seulement');
  assert.match(steps, /e\.ctrlKey \|\| e\.metaKey/); // le zoom du navigateur reste au navigateur
  assert.match(page, /cut: \(\) => paused/);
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

test('netteté : aucun grain sur les écrans, pleine définition à l’arrêt, bouton de fin jamais grisé', () => {
  const scene = read('site/saisons/scene.js'), draw = scene.slice(scene.indexOf('function render(st)'));
  assert.ok(draw.indexOf('breeze(st') < draw.indexOf('drawScreens(seen'), 'l’air du mois se dessine avant les écrans');
  assert.match(page, /going \? drive\.value : idle \? 1 : poise\.value/); assert.match(page, /Math\.max\(0, spans\[last\]\.rest - y\)/);
});

test('le registre 2027 et les tarifs se trouvent dès l’ouverture, et les tarifs suivent les applis', () => {
  const opening = html.slice(html.indexOf('id="haut"'), html.indexOf('class="mois"'));
  assert.match(opening, /registre phytosanitaire 2027/i); assert.match(opening, /quatre touchers/);
  assert.match(opening, /<a href="#avril">/); assert.match(opening, /<a href="#tarifs">/);
  const order = [...html.matchAll(/<section class="(\w+)" id/g)].map(m => m[1]).filter(c => c !== 'chapitre');
  assert.deepEqual(order, ['ouverture', 'applis', 'tarifs', 'demarrer', 'donnees', 'questions', 'fin']);
  const nav = [...html.slice(html.indexOf('id="sections"'), html.indexOf('</nav>')).matchAll(/href="#(\w+)"/g)].map(m => m[1]);
  assert.ok(nav.indexOf('tarifs') < nav.indexOf('demarrer'), 'le menu suit la page');
});
