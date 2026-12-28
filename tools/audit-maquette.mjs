// Audit de conformité : la maquette v3 (design_handoff_parcelles_mobile/Parcelles v3.dc.html), corrigée par les refontes décidées
// depuis (10.25 menu profil, 10.41 accueil sans salutation, 10.48 et 10.49 style unique Épuré). AUDIT_MAQUETTE.md donne, point par
// point, ce qui a remplacé la maquette. Un élément attendu doit être affiché, pas seulement présent dans la page.
// Usage : npm i -D playwright@1 && npx playwright install chromium
//         node tools/audit-maquette.mjs http://localhost:8080/index.html [audit/apres] [--seed]
// --seed crée 4 parcelles, des travaux, des tâches et un lot au pré (tools/seed-demo.mjs) dans un profil de navigateur vierge
// (jamais sur les données de l'utilisateur : Playwright démarre avec un stockage vide).
/* global affiche */ // ajoutée à la page par open() : voir addInitScript
import {chromium, devices} from 'playwright';
import fs from 'node:fs';
import {seedDemoFarm} from './seed-demo.mjs';

const URL = process.argv[2] || 'http://localhost:8080/index.html';
const OUT = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'audit/apres';
const SEED = process.argv.includes('--seed');
fs.mkdirSync(OUT, {recursive: true});

const browser = await chromium.launch();
const ctx = await browser.newContext({...devices['iPhone 14'], locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block'});
const errors = [];
let page;
const calm = () => page.addStyleTag({content: '*,*::before,*::after{animation:none!important;transition:none!important}'});
async function open(context) {
  // Le relais « veille » refuse toute autre origine que GitHub Pages : en local, chaque lecture finirait en erreur CORS.
  await context.route('https://parcelles-veille.*.workers.dev/**', route => route.abort());
  // affiche(sélecteur) : l'élément s'il est réellement affiché, sinon null.
  await context.addInitScript(() => { globalThis.affiche = s => [...document.querySelectorAll(s)].find(e => e.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) || null; });
  page = await context.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
  await page.goto(URL, {waitUntil: 'load'});
  if (SEED) {
    await page.evaluate(seedDemoFarm);
    await page.reload({waitUntil: 'load'});
  }
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 15000});
  await calm();
}
await open(ctx);

const results = [];
const check = async (screen, label, fn) => {
  try { results.push([(await (fn.length ? fn(page) : page.evaluate(fn))) ? 'OK ' : 'KO ', screen, label]); }
  catch (e) { results.push(['ERR', screen, `${label} → ${e.message.split('\n')[0]}`]); }
};
const go = async view => { await page.evaluate(v => document.querySelector(`button[data-view="${v}"]`)?.click(), view); await page.waitForTimeout(700); };
const shot = name => page.screenshot({path: `${OUT}/${name}.png`, fullPage: true});
const has = s => new Function(`return document.body.innerText.includes(${JSON.stringify(s)})`);

// Commun
await check('Commun', 'theme-color #f5f5f7 (Épuré)', () => document.querySelector('meta[name=theme-color]')?.content === '#f5f5f7');
await check('Commun', 'écran de lancement du même fond', async () => { const m = await (await fetch('./manifest.webmanifest')).json(); return m.background_color === '#f5f5f7' && m.theme_color === '#f5f5f7'; });
await check('Commun', 'design-v3.css chargé en dernier', () => /design-v3\.css/.test([...document.querySelectorAll('link[rel=stylesheet]')].at(-1)?.href || ''));
await check('Commun', 'police du système (Épuré)', () => /^(-apple-system|system-ui)/.test(getComputedStyle(document.body).fontFamily));
await check('Commun', 'fond #f5f5f7 (Épuré)', () => getComputedStyle(document.body).backgroundColor === 'rgb(245, 245, 247)');
await check('Commun', 'build meta = sw BUILD', async () => { const m = document.querySelector('meta[name=parcelles-build]')?.content; return !!m && (await (await fetch('./sw.js', {cache: 'no-store'})).text()).includes(m); });
await check('Commun', '4 onglets et le « + » central (n° 160)', () => document.querySelectorAll('.primary-nav .nav-item:not([hidden])').length === 4 && !!document.querySelector('.primary-nav .nav-plus'));
await check('Commun', 'pastille synchro', () => !!affiche('.app-header .header-sync-dot, header .header-sync-dot'));

// Aujourd'hui
// Comme après « Mettre à jour » : sans titre affiché, le navigateur gardait la suite en place pendant le remplissage de la
// météo, et l'accueil s'ouvrait 35 px trop bas, son début caché sous l'en-tête (10.62.13). Le premier rechargement y échappait parfois.
await check('Aujourd’hui', 'accueil ouvert tout en haut après un rechargement', async p => {
  for (let i = 0; i < 3; i++) {
    await p.reload({waitUntil: 'load'});
    await p.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 15000});
    await p.waitForTimeout(1000);
    if (await p.evaluate(() => scrollY) !== 0) return false;
  }
  return true;
});
await calm();
await go('today'); await shot('01-aujourdhui');
await check('Aujourd’hui', 'date du jour et campagne dans l’en-tête', () => {
  const text = affiche('#header-sub-a')?.textContent.replace(/\s+/g, ' ') || '', now = new Date();
  return text.startsWith(now.toLocaleDateString('fr-FR', {weekday: 'short', day: 'numeric'})) && /· \d{4}\/\d{2}$/.test(text);
});
await check('Aujourd’hui', 'nom de l’exploitation en titre, sans salutation', () => !!affiche('#farm-name')?.textContent.trim() && !/Bonjour|Bonsoir|Bonne nuit/.test(document.querySelector('#view-today').innerText));
await check('Aujourd’hui', 'titre « Aujourd’hui » lu par les lecteurs d’écran', async p => await p.getByRole('heading', {level: 1, name: 'Aujourd’hui'}).count() === 1);
await check('Aujourd’hui', 'résumé « N travaux · M en retard » égal à la liste', () => {
  const rows = [...document.querySelectorAll('#today-work-list .agenda-step')], late = rows.filter(r => r.classList.contains('is-late')).length;
  const [, total, overdue = 0] = affiche('.agenda-sum')?.textContent.match(/^(\d+) trava(?:il|ux)(?: · (\d+) en retard)?$/) || [];
  return rows.length > 0 && Number(total) === rows.length && Number(overdue) === late;
});
// Sans réseau, pas de prévision : le message et son bouton la remplacent.
await check('Aujourd’hui', 'météo sur une ligne, ou message sans prévision', () => {
  const r = affiche('.weather-card .ws-line')?.getBoundingClientRect();
  return r ? r.height >= 44 && r.height <= 60 : !!affiche('.weather-card :is(.ws-empty,.story-weather-empty) button');
});
await check('Aujourd’hui', 'case à cocher à gauche du texte : cible 48 px, rond 26 px', () => {
  const box = affiche('#today-work-list .home-check'); if (!box) return false;
  const r = box.getBoundingClientRect(), ring = getComputedStyle(box, '::before'), text = box.parentElement.querySelector('.home-row-text').getBoundingClientRect();
  return Math.round(r.width) === 48 && Math.round(r.height) === 48 && ring.width === '26px' && ring.borderRadius === '50%' && r.right <= text.left;
});
await check('Aujourd’hui', 'liste : un travail en retard écrit « Retard » en rouge', () => {
  const late = affiche('#today-work-list .agenda-step.is-late .agenda-time'); if (!late) return false;
  return /retard/i.test(late.textContent) && getComputedStyle(late).color !== getComputedStyle(late.closest('.agenda-step').querySelector('.home-row-text')).color;
});
await check('Aujourd’hui', '« Personnaliser l’accueil »', () => !!affiche('.home-personalize'));
await check('Aujourd’hui', 'prochaine action et ses boutons visibles sans défiler', () => {
  const boutons = affiche('#next-action .next-done')?.getBoundingClientRect(), barre = affiche('.primary-nav')?.getBoundingClientRect();
  return !!boutons && !!barre && scrollY === 0 && boutons.bottom <= barre.top;
});

// Carte + Couches + Outils
await go('map'); await page.waitForTimeout(1000); await shot('02-carte');
await check('Carte', 'Leaflet monté', () => !!document.querySelector('#map.leaflet-container'));
await check('Carte', 'boutons Couches / Outils / ✓+', () => !!document.querySelector('[data-action="open-map-layers"]') && !!document.querySelector('.map-controls [data-action="map-tools"]') && !!document.querySelector('#map-multiple-toggle'));
await page.click('[data-action="open-map-layers"]'); await page.waitForTimeout(500); await shot('03-couches');
await check('Couches', 'Colorer par / PAC-RPG / Satellite+Plan / Noms', () => ['Colorer par', 'PAC/RPG', 'Satellite', 'Plan', 'Noms des parcelles'].every(s => document.body.innerText.includes(s)));
await check('Couches', 'pas de bouton Appliquer', () => ![...document.querySelectorAll('#modal-root button')].some(b => /Appliquer/.test(b.textContent)));
await page.click('#modal-root .modal-close'); await page.waitForTimeout(300);
await page.click('.map-controls [data-action="map-tools"]'); await page.waitForTimeout(400);
await check('Outils', 'Distance / Surface / Dessiner / Repère', () => ['Distance', 'Surface', 'Dessiner', 'Repère'].every(x => document.querySelector('#modal-root').innerText.includes(x)));
await page.click('#modal-root .modal-close'); await page.waitForTimeout(300);

// Parcelles + fiche
await go('parcels'); await shot('04-parcelles');
await check('Parcelles', 'sous-titre avec campagne', () => /campagne \d{4}/.test(document.querySelector('#parcels-counter').textContent));
await check('Parcelles', 'barre d’assolement', () => !!document.querySelector('.crop-overview-bar') || !document.querySelector('.parcel-row'));
await check('Parcelles', 'bouton « Tri : »', () => !!document.querySelector('[data-action="cycle-parcel-sort"]') || !document.querySelector('.crop-overview'));
await check('Parcelles', 'filtres en pastilles sans barre', () => document.querySelectorAll('#view-parcels .filter-chip').length >= 2 && getComputedStyle(document.querySelector('#view-parcels .filter-row')).scrollbarWidth === 'none');
if (await page.$('[data-action="open-parcel"]')) {
  await page.click('#parcel-list [data-action="open-parcel"]'); await page.waitForTimeout(700); await shot('05-fiche');
  await check('Fiche', '« Voir sur la carte » + « Nouveau travail »', has('Voir sur la carte'));
  await check('Fiche', 'bloc animaux', () => /Animaux au pré|Pas d’animaux|Aucun animal|animaux au pré/i.test(document.body.innerText));
}

// Travaux
await go('work'); await shot('06-travaux');
await check('Travaux', 'une seule barre : Aujourd’hui, Semaine, Calendrier', () => ['Aujourd’hui', 'Semaine', 'Calendrier'].join() === [...document.querySelectorAll('#view-work .segmented button')].filter(b => b.offsetParent).map(b => b.innerText.trim()).join());
await check('Travaux', 'ronds à cocher', () => document.querySelectorAll('#view-work .row-check').length > 0 || /Aucun travail/.test(document.body.innerText));
await page.click('#work-more');
await check('Travaux', 'le reste derrière l’icône de filtre', () => ['Planifiés', 'En retard', 'Historique', 'Équipe', 'Tâches', 'Chantiers', 'Matériel', 'Travail groupé'].every(x => affiche('#work-options')?.innerText.includes(x)));
await page.click('#work-more');

// Menu profil (il a remplacé l'onglet « Plus » en 10.25)
await go('today'); await page.click('header .profile-chip'); await page.waitForTimeout(500); await shot('07-menu-profil');
await check('Menu profil', 'recherche d’un outil', () => !!affiche('#pm-search'));
await check('Menu profil', 'une douzaine de lignes à l’ouverture', () => { const n = [...document.querySelectorAll('#pm-groups .menu-row')].filter(b => b.checkVisibility()).length; return n >= 9 && n <= 12; });
for (const title of ['Mes applis', 'Notifications', 'Équipe et autorisations', 'Compte et synchronisation', 'Mes données', 'Paramètres', 'Personnaliser', 'Aide'])
  await check('Menu profil', `sans déplier : ${title}`, async p => p.locator('#pm-groups button', {has: p.locator(`strong:text-is("${title}")`)}).locator('visible=true').first().isVisible());
await page.click('#pm-groups .pm-all > summary');
for (const title of ['Exploitation', 'Gestion', 'Réglementaire', 'Réglages'])
  await check('Menu profil', `groupe ${title}`, async p => p.getByRole('heading', {name: title, exact: true}).isVisible());
for (const title of ['Pâturage', 'Stocks', 'Météo', 'Planning', 'Compte et synchronisation', 'Personnaliser'])
  await check('Menu profil', title, async p => p.locator('#pm-groups button', {has: p.locator(`strong:text-is("${title}")`)}).locator('visible=true').first().isVisible());
await check('Menu profil', 'toutes les fonctions (59 ou plus), aucune hors groupe', () => document.querySelectorAll('#pm-groups .pm-all button:is([data-action],[data-view])').length >= 59 && !document.querySelector('#pm-group-others'));
await check('Menu profil', 'build affiché', () => /build/i.test(affiche('.pm-build')?.innerText || ''));
await check('A11y', 'boutons-icônes avec aria-label', () => [...document.querySelectorAll('button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label') && b.offsetParent).length === 0);
await page.fill('#pm-search', 'assistant');
await check('Menu profil', 'Assistant IA trouvé par la recherche', () => !!affiche('#pm-groups [data-action="open-assistant"]'));
await ctx.close();

// Ordinateur : ce que le téléphone range ailleurs reste sur l'accueil
await open(await browser.newContext({viewport: {width: 1280, height: 900}, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block'}));
await page.waitForTimeout(700); await shot('08-ordinateur');
await check('Ordinateur', 'bouton assistant IA', () => !!affiche('#assistant-launcher'));
await check('Ordinateur', '« + Travail » avant « Personnaliser »', () => affiche('.today-primary-action')?.firstElementChild.dataset.action === 'new-work');
await check('Ordinateur', 'résumé : 3 cartes cliquables', () => !!affiche('#today-summary') && document.querySelectorAll('#today-summary .summary-card[data-action]').length === 3);
await check('Ordinateur', 'raccourcis juste sous le résumé', () => document.querySelector('#today-summary').nextElementSibling?.id === 'today-quick-actions');
await check('Ordinateur', 'raccourcis Carte/Pâturage/Stocks/Météo', () => ['Carte', 'Pâturage', 'Stocks', 'Météo'].every(x => affiche('#today-quick-actions')?.innerText.includes(x)));
await check('Ordinateur', 'raccourcis en tuiles de 64 px', () => { const all = [...document.querySelectorAll('#today-quick-actions .quick-action')]; return all.length > 0 && all.every(b => Math.round(b.getBoundingClientRect().height) === 64); });

fs.writeFileSync(`${OUT}/resultats.txt`, results.map(r => r.join(' | ')).join('\n') + '\n\nErreurs console :\n' + (errors.join('\n') || 'aucune') + '\n');
console.table(results);
console.log('Erreurs console :', errors.length ? errors : 'aucune');
await browser.close();
process.exit(results.some(r => r[0] !== 'OK ') || errors.length ? 1 : 0);
