// Régénère les captures du site vitrine (site/ecrans/) : écrans de l'appli dans un iPhone 18 Pro simulé
// (402 x 874 points, zones sûres par CDP, barre d'état et indicateur d'accueil dessinés en SVG).
// Usage : node tools/make-site-media.mjs [--ecran nom,nom]
//   --ecran : captures ou vidéos voulues (noms de PHONE et de VIDEOS, séparés par des virgules). Sans option : toutes.
// Données : tools/site-farm.mjs (ferme fictive, météo, cours et actualités simulés). Réseau : seules les tuiles IGN
// passent ; toute autre requête externe est interceptée (réponse simulée) ou bloquée.
// Sortie : site/ecrans/<nom>.webp (804 x 1748) ; vidéos <nom>.webm et leur affiche <nom>.webp ; image de partage site/partage.jpg. Profil de navigateur neuf, service worker bloqué.
// Captures à l'échelle 3 (1206 x 2622), réduites à 804 x 1748 et encodées en WebP par le navigateur. Vidéos : images de Page.startScreencast
// (Chrome), encodées en VP9 à 30 images par seconde par le ffmpeg livré avec Playwright.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {startStaticServer} from './static-server.mjs';
import {buildSiteFarm, marketSeries, newsFeedXml, weatherJson} from './site-farm.mjs';
import {HELP} from '../help.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'ecrans');

// Écrans : nom du fichier -> date de la ferme, heure affichée (Paris), scène, encre de la barre d'état, barres de réseau.
// `ref` est la date de référence de la ferme et de l'horloge (AAAA-MM-JJ), `offset` le décalage horaire de Paris.
export const SCREENS = {
  'facturation': {ref: '2027-01-12', time: '10:24', offset: '+01:00', scene: 'facturation'},
  'marches': {ref: '2026-12-18', time: '10:05', offset: '+01:00', scene: 'marches'},
  'carte': {ref: '2027-07-15', time: '14:05', offset: '+02:00', scene: 'carte'},
  'registre': {ref: '2027-04-08', time: '07:46', offset: '+02:00', scene: 'registre'},
  'azote': {ref: '2027-04-08', time: '07:46', offset: '+02:00', scene: 'azote'},
  'troupeau': {ref: '2027-05-20', time: '18:30', offset: '+02:00', scene: 'troupeau'},
  'troupeau-sante': {ref: '2027-05-20', time: '18:30', offset: '+02:00', scene: 'troupeau-sante'},
  'materiel': {ref: '2027-05-20', time: '18:30', offset: '+02:00', scene: 'materiel'},
  'gestion': {ref: '2027-01-12', time: '10:24', offset: '+01:00', scene: 'gestion'},
  'travaux-publics': {ref: '2027-05-20', time: '18:30', offset: '+02:00', scene: 'travaux-publics'},
  'planning': {ref: '2027-08-24', time: '19:40', offset: '+02:00', scene: 'planning', bars: 0},
  'planning-equipe': {ref: '2027-08-24', time: '19:52', offset: '+02:00', scene: 'planning-equipe'},
  'fiche': {ref: '2027-09-18', time: '09:15', offset: '+02:00', scene: 'fiche'},
  'parcelles': {ref: '2026-10-14', time: '08:12', offset: '+02:00', scene: 'parcelles'},
  // Premiers pas : ferme vide, vrai parcours d'accueil de l'appli.
  'depart-choix': {ref: '2026-10-05', time: '08:02', offset: '+02:00', scene: 'depart-choix', vide: true},
  'depart-pac': {ref: '2026-10-05', time: '08:04', offset: '+02:00', scene: 'depart-pac', vide: true},
  'depart-travail': {ref: '2026-10-14', time: '08:12', offset: '+02:00', scene: 'depart-travail', plain: true},
  // Fin de la page : l'écran d'accueil du téléphone, où l'icône en volume vient se poser.
  'telephone': {ref: '2026-10-01', time: '07:00', offset: '+02:00', scene: 'telephone', ink: '#fff', fond: true}
};
export const PHONE = Object.keys(SCREENS);
const FILMS = {
  'video-saisie': {ref: '2026-10-14', time: '11:40', offset: '+02:00', plain: true},
  'video-carte': {ref: '2027-07-15', time: '14:05', offset: '+02:00'}
};
export const VIDEOS = Object.keys(FILMS);

const only = (flag) => { const i = process.argv.indexOf(flag); return i > -1 ? process.argv[i + 1] : ''; };
const wait = ms => new Promise(r => setTimeout(r, ms));
// PNG vers WebP (ou JPEG), à la taille voulue, par le navigateur : aucun outil à installer.
async function encode(browser, src, dest, {width = 804, height = 1748, type = 'image/webp', quality = 0.84} = {}) {
  const page = await browser.newPage();
  try {
    const data = await page.evaluate(async ([png, w, h, mime, q]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob(), {resizeWidth: w, resizeHeight: h, resizeQuality: 'high'});
      const canvas = Object.assign(document.createElement('canvas'), {width: w, height: h});
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL(mime, q).split(',')[1];
    }, [fs.readFileSync(src).toString('base64'), width, height, type, quality]);
    fs.writeFileSync(dest, Buffer.from(data, 'base64'));
  } finally { await page.close(); }
}

// Toucher par sélecteur (clic DOM), comme les captures de la refonte.
const tap = (page, selector) => page.evaluate(sel => {
  const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null) || document.querySelector(sel);
  if (!el) throw new Error(`élément introuvable : ${sel}`);
  el.click();
}, selector);
// Toucher sur l'élément visible dont le texte contient `text` (sélection par nom de parcelle).
const tapText = (page, selector, text) => page.evaluate(([sel, t]) => {
  const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null && e.textContent.includes(t));
  if (!el) throw new Error(`« ${t} » introuvable : ${sel}`);
  el.click();
}, [selector, text]);
const openApp = async (page, id) => {
  await page.evaluate(h => { location.hash = h; }, `#app/${id}`);
  await page.waitForFunction(appId => document.documentElement.dataset.app === appId, id, {timeout: 8000});
  await wait(900);
};
const tabOf = async (page, selector, ms = 900) => { await tap(page, `#app-nav ${selector}`); await wait(ms); };
// Écran d'une appli : ouvre l'appli, puis clique l'onglet voulu (l'accueil de Troupeau est la vue herd).
// Fait remonter un bloc en haut de sa zone défilante, `gap` points sous le bord.
const scrollTo = async (page, selector, gap = 0) => {
  await page.evaluate(([sel, top]) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`élément introuvable : ${sel}`);
    let box = el.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    box = box || document.scrollingElement;
    box.scrollTop += el.getBoundingClientRect().top - (box === document.scrollingElement ? 0 : box.getBoundingClientRect().top) - top;
  }, [selector, gap]);
  await wait(400);
};
const appScene = (id, tab) => async page => {
  await openApp(page, id);
  if (tab) await tabOf(page, tab);
  else await tabOf(page, id === 'troupeau' ? '[data-view="herd"]' : '[data-view="space"]');
};

// Parcours d'accueil d'un nouvel utilisateur, jusqu'au choix « Ajoutez vos parcelles ».
async function toFirstParcels(page) {
  await page.waitForSelector('#onboarding-next', {state: 'attached', timeout: 10000});
  await tap(page, '#onboarding-next'); await wait(700);
  await tap(page, '#onboarding-activities-all'); await wait(900);
}

const SCENES = {
  facturation: appScene('facturation', '[data-action="open-invoices"][data-tab="suivi"]'),
  // Marchés : appli à part (onglet « Cours » de la barre), cours et courbes après les séries simulées.
  marches: async page => {
    await appScene('marches', '[data-action="open-markets"]')(page);
    await wait(1200);
    await tap(page, '[data-mk="group"][data-value="cereales"]');
    await wait(1500);
  },
  // Registre officiel : la liste des traitements, ce qui manque et les exports.
  registre: async page => {
    await appScene('reglementaire', '[data-action="open-phyto-register"]')(page);
    await tapText(page, 'dialog button, #modal-root button', 'Registre 2027');
    await wait(900);
    await scrollTo(page, '.pr-table-wrap', 60);
  },
  azote: async page => {
    await appScene('reglementaire', '[data-action="open-nitrogen"]')(page);
    await scrollTo(page, '.nz-cards', 70);
  },
  troupeau: appScene('troupeau'),
  'troupeau-sante': appScene('troupeau', '[data-action="open-herd-health"]'),
  materiel: appScene('materiel', '[data-action="materiel-engins"]'),
  gestion: appScene('gestion', '[data-action="open-treasury"]'),
  'travaux-publics': async page => {
    await appScene('tp', '[data-action="open-public-works"]')(page);
    await scrollTo(page, '#tp-project-list', 16);
  },
  carte: async page => {
    await tap(page, 'button[data-view="map"]');
    await page.waitForSelector('#map path', {state: 'attached', timeout: 15000});
    await wait(900);
    // Cadrage serré sur le cœur de la ferme (les quinze parcelles), au zoom où les contours suivent l'image.
    await page.evaluate(() => window.__siteMap.setView([46.3288, 5.1233], 15, {animate: false}));
    await wait(1200);
    // Toutes les tuiles de la vue sont là (une tuile en retard laisserait un carré gris sous les parcelles).
    await page.waitForFunction(() => { const tiles = [...document.querySelectorAll('#map .leaflet-tile')]; return tiles.length >= 6 && tiles.every(t => t.complete && t.naturalWidth); }, null, {timeout: 20000});
    await wait(500);
  },
  planning: async page => { await tap(page, 'button.nav-item[data-view="work"]'); await wait(1200); await scrollTo(page, '#work-tabs', 130); },
  'planning-equipe': async page => {
    await tap(page, 'button.nav-item[data-view="work"]'); await wait(700);
    await tap(page, '#work-tabs [data-work-tab="team"]');
    await page.waitForSelector('#work-team #plan-body .eq-cal', {state: 'attached', timeout: 8000});
    await wait(700);
    await scrollTo(page, '#work-tabs', 130);
  },
  fiche: async page => {
    await tap(page, 'button[data-view="parcels"]'); await wait(700);
    await tapText(page, '#parcel-list [data-action="open-parcel"]', 'Les Noues');
    await wait(900);
    await tap(page, '[data-action="parcel-tab"][data-tab="activity"]');
    await wait(700);
  },
  parcelles: async page => { await tap(page, 'button[data-view="parcels"]'); await wait(1200); },
  'depart-choix': toFirstParcels,
  // La carte PAC : quinze contours fictifs servis à la place du registre, neuf déjà touchés.
  'depart-pac': async page => {
    await toFirstParcels(page);
    await tap(page, '#onboarding-rpg');
    await page.waitForSelector('#rpg-pick-map path', {state: 'attached', timeout: 15000});
    await wait(800);
    await page.evaluate(() => window.__pickMap.setView([46.3262, 5.1225], 15, {animate: false}));
    await wait(1800);
    await page.evaluate(() => {
      const paths = [...document.querySelectorAll('#rpg-pick-map path')];
      for (const i of [0, 1, 2, 3, 6, 9, 10, 12]) paths[i]?.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    });
    await wait(400);
  },
  'depart-travail': async page => { await tap(page, '.nav-plus[data-action="new-work"]'); await wait(1200); },
  // Fond d'écran dessiné ici : dégradé de lamelles, nom de l'appli sous la place de l'icône, dock vide.
  telephone: async page => {
    await page.evaluate(() => {
      const months = ['#8f4a26', '#5e4f44', '#3d5061', '#64809c', '#4a6d66', '#3b6a49', '#86803a', '#33704a', '#6c8446', '#a87a3a', '#283c66', '#855c3c'];
      const slats = months.map(c => `<i style="flex:1;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 30%),linear-gradient(90deg,rgba(0,0,0,.34),rgba(255,255,255,.10) 45%,rgba(0,0,0,.30)),${c}"></i>`).join('');
      document.body.innerHTML = `<div style="position:fixed;inset:0;overflow:hidden;background:#10261b">
        <div style="position:absolute;inset:-60px;display:flex;filter:blur(26px) saturate(.85)">${slats}</div>
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,24,17,.62),rgba(10,24,17,.30) 40%,rgba(10,24,17,.72))"></div>
        <p style="position:absolute;left:0;right:0;top:414px;margin:0;text-align:center;color:#fff;font:500 21px/1.2 -apple-system,'SF Pro Text',system-ui,sans-serif;letter-spacing:-.2px;text-shadow:0 1px 8px rgba(0,0,0,.35)">Parcelles</p>
        <div style="position:absolute;left:14px;right:14px;bottom:26px;height:94px;border-radius:38px;background:rgba(255,255,255,.17)"></div></div>`;
    });
    await wait(300);
  }
};

// Iphone : barre d'état, îlot et indicateur d'accueil en SVG, par-dessus la page (jamais cliquables).
const frameOverlay = ({time, ink, bars}) => {
  const signal = [0, 1, 2, 3].map(i => `<rect x="${i * 5.2}" y="${12 - (i + 1) * 3}" width="3.6" height="${(i + 1) * 3}" rx="1.1" fill="${ink}" opacity="${i < bars ? 1 : 0.3}"/>`).join('');
  // Popover (couche du haut), remontré après chaque fenêtre ouverte par l'appli : il reste au-dessus d'elle.
  document.getElementById('site-frame')?.remove();
  const frame = document.createElement('div');
  frame.id = 'site-frame';
  frame.popover = 'manual';
  frame.style.cssText = `position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;color:${ink};font-family:-apple-system,'SF Pro Text',system-ui,sans-serif;overflow:visible`;
  frame.innerHTML = `
    <div style="position:absolute;top:14px;left:50%;transform:translateX(-50%);width:96px;height:37px;border-radius:18.5px;background:#000"></div>
    <div style="position:absolute;top:0;left:0;right:0;height:62px;display:flex;align-items:center;justify-content:space-between;padding:0 30px 0 44px;box-sizing:border-box">
      <span style="font-size:17px;font-weight:600;letter-spacing:-0.2px">${time}</span>
      <span style="display:flex;align-items:center;gap:6px">
        <svg width="18" height="12" viewBox="0 0 18 12" style="display:block">${signal}</svg>
        <span style="font-size:15px;font-weight:600;letter-spacing:-0.2px">5G</span>
        <svg width="27" height="13" viewBox="0 0 27 13" style="display:block"><rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="${ink}" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.4" fill="${ink}"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fill="${ink}" opacity=".45"/></svg>
      </span>
    </div>
    <div style="position:absolute;bottom:8px;left:50%;transform:translateX(-50%);width:140px;height:5px;border-radius:3px;background:${ink}"></div>`;
  document.body.append(frame);
  frame.showPopover();
  if (window.__siteFrame) return;
  window.__siteFrame = true;
  const native = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function showModal() {
    native.call(this);
    const top = document.getElementById('site-frame');
    if (top?.matches(':popover-open')) { top.hidePopover(); top.showPopover(); }
  };
};

// Réseau simulé : Open-Meteo, INSEE (SDMX), relais de la veille (Commission, actualités). Tout le reste est bloqué.
function routeNetwork(context, screen) {
  const ref = screen.ref;
  return context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const json = body => route.fulfill({status: 200, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: JSON.stringify(body)});
    if (url.hostname === 'api.open-meteo.com') return json(weatherJson(ref));
    if (url.hostname === 'api.insee.fr') return route.fulfill({status: 200, contentType: 'application/xml', body: inseeXml(url, ref)});
    // Relais de la veille (adresse de config.js) : toujours simulé, jamais appelé pour de vrai.
    if (/^parcelles-veille\./.test(url.hostname)) {
      if (url.pathname === '/eu/cereal') return json(marketSeries(ref).cerealRows());
      if (url.pathname === '/eu/fertiliser') return json(marketSeries(ref).fertiliserRows());
      if (url.pathname === '/feed') return route.fulfill({status: 200, contentType: 'application/xml', body: newsFeedXml(ref)});
      return route.fulfill({status: 404, body: ''});
    }
    // Recherche de commune et registre parcellaire : réponses fictives (contours de tools/site-farm.mjs), seules les tuiles passent.
    if (url.hostname === 'data.geopf.fr' && /geocodage/.test(url.pathname)) return json({type: 'FeatureCollection', features: [{type: 'Feature', geometry: {type: 'Point', coordinates: [5.1225, 46.3262]}, properties: {city: 'Montrevel-en-Bresse', postcode: '01340'}}]});
    if (url.hostname === 'data.geopf.fr' && /wfs/i.test(url.pathname)) {
      const parcels = buildSiteFarm(ref).parcelles;
      return json({type: 'FeatureCollection', totalFeatures: parcels.length, numberMatched: parcels.length, numberReturned: parcels.length, features: parcels.map((p, i) => ({type: 'Feature', id: `RPG.${i + 1}`, geometry: p.geometry, properties: {id_parcel: String(9000001 + i), surf_parc: p.surfaceHa, code_cultu: 'BTH', code_group: '1'}}))});
    }
    if (url.hostname === 'data.geopf.fr' || url.hostname === 'localhost' || url.hostname === '127.0.0.1') return route.continue();
    return route.abort();
  });
}

// Séries INSEE fictives : une valeur mensuelle par série, tendance douce, sur deux ans jusqu'à la date de référence.
function inseeXml(url, ref) {
  const ids = (url.pathname.split('/').pop() || '').split('+').filter(id => /^\d{9}$/.test(id));
  const end = new Date(`${ref}T12:00:00Z`), months = [];
  for (let m = 23; m >= 0; m--) months.push(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - m, 1)).toISOString().slice(0, 7));
  const series = ids.map((id, k) => {
    const base = 96 + ((k * 37) % 40), obs = months.map((period, i) => `<Obs TIME_PERIOD="${period}" OBS_VALUE="${(base + i * 0.4 + 3 * Math.sin(i / 2 + k)).toFixed(2)}"/>`).join('');
    return `<Series IDBANK="${id}" TITLE_FR="Indice ${id}" LAST_UPDATE="${ref}">${obs}</Series>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><message:GenericData xmlns:message="x"><DataSet>${series}</DataSet></message:GenericData>`;
}

// Garde la carte Leaflet de l'appli sous la main (cadrage) et le contour des Noues (toucher de la vidéo).
const MAP_HOOK = ring => {
  window.__nouesRing = ring;
  let leaflet;
  Object.defineProperty(window, 'L', {configurable: true, get: () => leaflet, set(value) {
    leaflet = value;
    value?.Map?.addInitHook?.(function keep() { const id = this.getContainer().id; if (id === 'map') window.__siteMap = this; else if (id === 'rpg-pick-map') window.__pickMap = this; });
  }});
};

// Mise en place : ferme, préférences, horloge. Mêmes données à chaque capture (profil neuf).
async function prepare(browser, server, screen, name, film = false) {
  const context = await browser.newContext({
    viewport: {width: 402, height: 874}, deviceScaleFactor: film ? 2 : 3, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    serviceWorkers: 'block', reducedMotion: film ? 'no-preference' : 'reduce', colorScheme: 'light'
  });
  await routeNetwork(context, screen);
  const page = await context.newPage();
  await page.addInitScript(MAP_HOOK, buildSiteFarm(screen.ref).parcelles[0].geometry.coordinates[0]);
  page.setDefaultTimeout(10000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 62, topMax: 62, bottom: 34, bottomMax: 34, left: 0, leftMax: 0, right: 0, rightMax: 0}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(`${screen.ref}T${screen.time}:00${screen.offset}`));
  await page.goto(`${server.origin}/index.html`, {waitUntil: 'load'});
  const farm = buildSiteFarm(screen.ref);
  // Saisie filmée : travaux nommés comme les tuiles de base (Semis, Récolte…), sans la culture.
  if (screen.plain) farm.interventions = farm.interventions.map(w => ({...w, type: w.type.replace(/^(Semis|Récolte) .*/, '$1')}));
  const cfg = {
    ...farm.preferences, visualStyle: 'epure', theme: 'light', discoverySeenAt: Date.now(), onboardingComplete: true, mapLayer: name.endsWith('carte') ? 'ign-photo' : 'osm',
    weatherWindThreshold: 35, weatherRainThreshold: 5, gettingStartedHidden: true,
    // Rappels d'habitudes et de saison (ferme fictive) : hors de la pastille de notifications de l'écran d'accueil.
    habitReminders: false,
    // Astuces de première ouverture déjà lues.
    seenTips: Object.keys(HELP)
  };
  // Nouvel utilisateur : rien que le nom de sa commune, présentation déjà vue.
  if (screen.vide) Object.assign(cfg, {onboardingComplete: false, userName: ''});
  await page.evaluate(async ([state, prefs, empty]) => {
    const {Store} = await import('./state.js'); const {StorageService} = await import('./storage.js');
    const s = new Store(new StorageService()); await s.init();
    if (empty) { const {emptyState} = await import('./state.js'), blank = emptyState(); await s.replaceState({...blank, exploitation: {...blank.exploitation, nom: state.exploitation.nom, commune: state.exploitation.commune}}, 'Ferme vide'); }
    else await s.replaceState(state, 'Ferme fictive du site');
    await s.setPreferences(empty ? {visualStyle: prefs.visualStyle, theme: prefs.theme, discoverySeenAt: prefs.discoverySeenAt, seenTips: prefs.seenTips, onboardingComplete: false} : prefs);
  }, [farm, cfg, Boolean(screen.vide)]);
  await page.reload({waitUntil: 'load'});
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 20000});
  // Pastille des notifications masquée. Captures : aucune animation, aucun message passager, tuiles de carte opaques.
  await page.addStyleTag({content: `.profile-chip .header-sync-dot{display:none!important}.profile-chip::after,.profile-chip::before{content:none!important}.leaflet-tile{opacity:1!important}${film ? '' : '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}#toast-root{display:none!important}'}`});
  // Fenêtres du lancement (Nouveautés…) : on les laisse passer, puis on les ferme.
  await wait(3000);
  if (!screen.vide) await page.evaluate(async () => (await import('./app-context.js')).ctx.closeModal?.());
  await wait(500);
  return {context, page, cdp, errors};
}

async function shoot(browser, server, name) {
  const screen = SCREENS[name];
  let lastError = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    let env = null;
    try {
      env = await prepare(browser, server, screen, name);
      await SCENES[screen.scene](env.page);
      await env.page.evaluate(() => document.activeElement?.blur());
      await env.page.waitForTimeout(400);
      const ink = screen.ink || '#000';
      await env.page.evaluate(frameOverlay, {time: screen.time, ink, bars: screen.bars ?? 4});
      const tmp = path.join(os.tmpdir(), `site-${name}-${process.pid}.png`);
      await env.page.screenshot({path: tmp, fullPage: false});
      const dest = path.join(OUT, `${name}.webp`);
      await encode(browser, tmp, dest);
      fs.rmSync(tmp, {force: true});
      const size = fs.statSync(dest).size;
      return {ok: true, dest, size, errors: env.errors};
    } catch (e) {
      lastError = e.message.split('\n')[0];
    } finally {
      await env?.context.close().catch(() => {});
    }
  }
  return {ok: false, error: lastError};
}

// Vidéos : touchers visibles (un disque sous le doigt), une vraie séquence de l'appli.
const FINGER = () => {
  const dot = document.createElement('div');
  dot.id = 'site-finger'; dot.popover = 'manual';
  dot.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;border:0;width:46px;height:46px;border-radius:50%;background:rgba(20,24,28,.26);box-shadow:0 0 0 1.5px rgba(255,255,255,.75);pointer-events:none;opacity:0;transform:scale(1.35);transition:opacity .16s,transform .16s';
  document.body.append(dot);
  window.__finger = (x, y, on) => {
    if (on) { dot.style.left = `${x - 23}px`; dot.style.top = `${y - 23}px`; if (dot.matches(':popover-open')) dot.hidePopover(); dot.showPopover(); void dot.offsetWidth; }
    dot.style.opacity = on ? '1' : '0'; dot.style.transform = on ? 'scale(1)' : 'scale(1.35)';
  };
};
const press = async (page, x, y, after) => {
  await page.evaluate(([u, v]) => window.__finger(u, v, true), [x, y]);
  await wait(210);
  await page.touchscreen.tap(x, y);
  await wait(90);
  await page.evaluate(() => window.__finger(0, 0, false));
  await wait(after);
};
const touch = async (page, selector, after = 700) => {
  const spot = await page.evaluate(sel => {
    const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null && e.getBoundingClientRect().width > 0);
    if (!el) throw new Error(`élément introuvable : ${sel}`);
    const box = el.getBoundingClientRect(), seen = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!el.contains(seen)) el.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  }, selector);
  await wait(260);
  await press(page, spot.x, spot.y, after);
};
const STORIES = {
  // Saisir un semis en quelques touchers : « + », le type, la parcelle prévue, le semoir, Enregistrer.
  'video-saisie': async page => {
    await wait(1000);
    await touch(page, '.nav-plus[data-action="new-work"]', 1000);
    await touch(page, '[data-qw="type"][data-type="Semis"]', 900);
    // Les Noues sont déjà cochées : le semis y est prévu aujourd'hui.
    await touch(page, '[data-qw="next"]', 1100);
    await touch(page, '[data-qw="machine"][data-id="demo_m5"]', 900);
    await touch(page, '[data-qw="next"]', 2800);
  },
  // La carte : les parcelles, puis la fiche basse des Noues.
  'video-carte': async page => {
    await wait(1200);
    const spot = await page.evaluate(() => {
      const box = document.querySelector('#map').getBoundingClientRect(), at = window.__noues;
      return {x: box.left + at.x, y: box.top + at.y};
    });
    await press(page, spot.x, spot.y, 3600);
  }
};
// Mise en place avant l'enregistrement : la carte est déjà ouverte, tuiles chargées.
const OPENING = {
  'video-carte': async page => {
    await SCENES.carte(page);
    await wait(1500);
    await page.evaluate(() => {
      const ring = window.__nouesRing, map = window.__siteMap, box = map.getContainer().getBoundingClientRect();
      const points = ring.map(([lon, lat]) => map.latLngToContainerPoint([lat, lon]));
      const mid = k => points.reduce((sum, q) => sum + q[k], 0) / points.length;
      window.__noues = {x: Math.min(box.width - 30, Math.max(30, mid('x'))), y: mid('y')};
    });
  }
};

// ffmpeg livré avec Playwright (décode et encode le VP9, écrit le PNG) : pas d'outil à installer.
function playwrightFfmpeg() {
  const cache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const dir = fs.readdirSync(cache).filter(d => d.startsWith('ffmpeg-')).sort().at(-1);
  const bin = dir && path.join(cache, dir, 'ffmpeg-mac');
  if (!bin || !fs.existsSync(bin)) throw new Error('ffmpeg de Playwright introuvable (npx playwright install ffmpeg)');
  return bin;
}

async function record(browser, server, name) {
  const screen = FILMS[name], ffmpeg = playwrightFfmpeg(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'site-film-'));
  let env = null;
  try {
    env = await prepare(browser, server, screen, name, true);
    const {page, cdp} = env;
    await page.evaluate(() => document.querySelector('#toast-root')?.replaceChildren());
    await OPENING[name]?.(page);
    await page.evaluate(frameOverlay, {time: screen.time, ink: '#000', bars: 4});
    await page.evaluate(FINGER);
    const frames = [];
    cdp.on('Page.screencastFrame', f => {
      frames.push({t: f.metadata.timestamp, data: Buffer.from(f.data, 'base64')});
      cdp.send('Page.screencastFrameAck', {sessionId: f.sessionId}).catch(() => {});
    });
    await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 92, maxWidth: 804, maxHeight: 1748});
    await wait(300);
    const t0 = Date.now() / 1000;
    await STORIES[name](page);
    const t1 = Date.now() / 1000;
    await cdp.send('Page.stopScreencast');
    if (!frames.length) throw new Error('aucune image enregistrée');
    const FPS = 30, out = [];
    for (let k = 0, i = 0; k < (t1 - t0) * FPS; k++) {
      while (i + 1 < frames.length && frames[i + 1].t <= t0 + k / FPS) i++;
      out.push(frames[i].data);
    }
    const mjpeg = path.join(tmp, 'film.mjpeg'), webm = path.join(OUT, `${name}.webm`), png = path.join(tmp, 'affiche.png');
    fs.writeFileSync(mjpeg, Buffer.concat(out));
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', mjpeg,
      '-vf', 'scale=804:1748', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '34', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', webm]);
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', webm, '-frames:v', '1', png]);
    await encode(browser, png, path.join(OUT, `${name}.webp`));
    return {ok: true, size: fs.statSync(webm).size, seconds: t1 - t0, frames: frames.length, errors: env.errors};
  } catch (e) {
    return {ok: false, error: e.message.split('\n')[0]};
  } finally {
    await env?.context.close().catch(() => {});
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}

// Image de partage (1200 x 630) : l'ouverture de la page elle-même, scène en marche, menu et boutons retirés.
async function share(browser, server) {
  const page = await browser.newPage({viewport: {width: 1200, height: 630}, deviceScaleFactor: 1, locale: 'fr-FR'}), png = path.join(os.tmpdir(), `site-partage-${process.pid}.png`), dest = path.join(ROOT, 'site', 'partage.jpg');
  try {
    await page.goto(`${server.origin}/site/accueil.html`);
    await page.waitForFunction(() => window.parcellesScene?.stats, null, {timeout: 60000});
    await page.addStyleTag({content: '.barre nav,.barre .bouton,.pause,.menu,.actions,.gratuit,.legende{display:none!important}.ouverture-texte{padding-top:1.2rem}.ouverture h1{font-size:5rem!important}.ouverture-texte>p:first-of-type{max-width:27rem!important;font-size:1.35rem!important}'});
    await wait(9000);
    await page.screenshot({path: png});
    await encode(browser, png, dest, {width: 1200, height: 630, type: 'image/jpeg', quality: 0.86});
    return {ok: true, size: fs.statSync(dest).size};
  } catch (e) { return {ok: false, error: e.message.split('\n')[0]}; } finally { await page.close(); fs.rmSync(png, {force: true}); }
}

async function medias() {
  const server = await startStaticServer(ROOT, {port: 0, gzip: false});
  // Langue du processus : les champs de date natifs suivent le système, pas la langue de la page.
  const browser = await chromium.launch({args: ['--lang=fr-FR'], env: {...process.env, LANG: 'fr_FR.UTF-8', LC_ALL: 'fr_FR.UTF-8', LANGUAGE: 'fr'}});
  const names = only('--ecran') ? only('--ecran').split(',') : [...PHONE, ...VIDEOS, 'partage'];
  let failed = 0;
  try {
    for (const name of names) if (!SCREENS[name] && !FILMS[name] && name !== 'partage') throw new Error(`écran inconnu : ${name}`);
    const queue = names.filter(name => SCREENS[name]);
    await Promise.all(Array.from({length: 4}, async () => {
      for (let name = queue.shift(); name; name = queue.shift()) {
        const r = await shoot(browser, server, name);
        if (r.ok) console.log(`OK    ${name}.webp ${(r.size / 1024).toFixed(0)} Ko${r.errors.length ? ` · ${r.errors[0]}` : ''}`);
        else { failed++; console.log(`ECHEC ${name} : ${r.error}`); }
      }
    }));
    // Une vidéo à la fois : l'enregistrement a besoin de toute la machine pour rester fluide.
    for (const name of names.filter(n => FILMS[n])) {
      const r = await record(browser, server, name);
      if (r.ok) console.log(`OK    ${name}.webm ${(r.size / 1e6).toFixed(2)} Mo, ${r.seconds.toFixed(1)} s, ${r.frames} images reçues${r.errors.length ? ` · ${r.errors[0]}` : ''}`);
      else { failed++; console.log(`ECHEC ${name} : ${r.error}`); }
    }
    if (names.includes('partage')) {
      const r = await share(browser, server);
      if (r.ok) console.log(`OK    partage.jpg ${(r.size / 1024).toFixed(0)} Ko`); else { failed++; console.log(`ECHEC partage : ${r.error}`); }
    }
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, {recursive: true});
  await medias();
}
