// Outil de captures de la refonte (style Épuré, seul style depuis 10.49 : clair, sombre et Cabine de nuit).
// Usage :
//   node tools/captures-refonte.mjs --out <dossier> [--app <cle>] [--screens a,b,c] [--styles epure,epure-sombre,epure-nuit] [--width 390|1280]
//   --app   : troupeau, facturation, materiel, gestion, reglementaire, tp, reglages, aide, carte, accueil (tous les écrans de l'appli)
//   --screens : écrans nommés (voir SCREENS). Si --app et --screens sont donnés, on capture l'union des deux.
//   Sans --app ni --screens : tous les écrans. Sans --styles : tous les styles (epure et epure-sombre compris).
// Exemple : node tools/captures-refonte.mjs --out ~/Parcelles-checks/refonte/captures/passe2-avant --app troupeau --styles epure-nuit
// Chaque capture : 390 x 844 par défaut (--width 1280 pour l'écran large), deviceScaleFactor 2.
// Fraîcheur : profil de navigateur neuf à chaque capture, service worker bloqué, serveur statique sans cache (no-store),
// un serveur sur port libre par lancement (PORT pour imposer un port) : des lancements simultanés peuvent coexister.
// Ferme de DÉMONSTRATION semée dans la page (tools/seed-demo.mjs). Toasts masqués pendant la capture (#toast-root).
// Un écran qui échoue est signalé avec sa raison et n'empêche pas les autres ; un échec est retenté une fois.
// Bilan écrit dans <dossier>/bilan-<app ou ecrans>-<pid>.txt (version de build lue dans la page, pour vérifier la fraîcheur).
// CAPTURE_PROBE=<module.mjs> (facultatif) : module dont l'export par défaut `probe(page)` est appelé après chaque capture ;
// son résultat est écrit à côté de l'image (<style>-<écran>.probe.json). Sert aux contrôles automatiques (contraste, cibles…).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {startStaticServer} from './static-server.mjs';
import {seedDemoFarm} from './seed-demo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STYLES = {
  // 10.49 : Épuré est le seul style ; ses thèmes clair, sombre et Cabine de nuit.
  'epure': {visualStyle: 'epure', theme: 'light', label: 'Épuré (clair)'},
  'epure-sombre': {visualStyle: 'epure', theme: 'dark', label: 'Épuré (sombre)'},
  'epure-nuit': {visualStyle: 'epure', theme: 'night', label: 'Épuré (Cabine de nuit)'}
};

// Écrans regroupés par appli (--app). L'ordre sert au bilan.
const APP_SCREENS = {
  accueil: ['accueil', 'saisie', 'fiche', 'carte'],
  carte: ['carte', 'carte-point'],
  troupeau: ['troupeau-accueil', 'troupeau-pature', 'troupeau-sante', 'troupeau-outils', 'troupeau-animal'],
  facturation: ['facturation-accueil', 'facturation-suivi', 'facturation-afaire', 'facturation-clients', 'facturation-nouvelle'],
  materiel: ['materiel-accueil', 'materiel-engins', 'materiel-carburant', 'materiel-couts'],
  gestion: ['gestion-accueil', 'gestion-tresorerie', 'gestion-marges', 'gestion-stocks'],
  reglementaire: ['reglementaire-accueil', 'reglementaire-phyto', 'reglementaire-azote', 'reglementaire-pac'],
  tp: ['tp-accueil', 'tp-chantiers', 'tp-fin-journee'],
  reglages: ['reglages-accueil', 'reglages-parametres', 'reglages-donnees', 'reglages-aide', 'reglages-affichage'],
  // Phase 3 : centre d'aide, guide illustré, support, Découverte (premier et dernier écran), onglet Suggestions.
  aide: ['aide-centre', 'aide-guide', 'aide-recherche', 'aide-support', 'decouverte', 'decouverte-fin', 'suggestions'],
  // Phase 5 : écran de connexion, conditions du mot de passe, Connexion et sécurité (serveur des clés simulé).
  compte: ['connexion', 'connexion-mdp', 'connexion-lien', 'connexion-securite'],
  // 10.60 : planning de l'équipe (grille du jour) et ajout d'une entrée.
  equipe: ['planning', 'planning-ajout']
};
// Écrans hors applis (Champs historique) et ancien écran « reglages » (réglages par le menu Plus).
const LEGACY_SCREENS = ['saisie', 'fiche', 'reglages'];
const SCREENS = [...new Set([...APP_SCREENS.accueil, ...APP_SCREENS.carte, ...Object.values(APP_SCREENS).flat(), ...LEGACY_SCREENS])];

// Largeur de capture : --width, sinon CAPTURE_WIDTH, sinon 390.
function parseArgs(argv) {
  const get = name => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null;
  };
  const out = get('out');
  if (!out) throw new Error('Argument --out <dossier> obligatoire.');
  const styles = (get('styles') || Object.keys(STYLES).join(',')).split(',').map(s => s.trim()).filter(Boolean);
  for (const s of styles) if (!STYLES[s]) throw new Error(`Style inconnu : ${s} (attendu : ${Object.keys(STYLES).join(', ')}).`);
  const app = get('app');
  if (app && !APP_SCREENS[app]) throw new Error(`Appli inconnue : ${app} (attendu : ${Object.keys(APP_SCREENS).join(', ')}).`);
  const named = (get('screens') || '').split(',').map(s => s.trim()).filter(Boolean);
  for (const s of named) if (!SCREENS.includes(s)) throw new Error(`Écran inconnu : ${s} (attendu : ${SCREENS.join(', ')}).`);
  // Union des écrans de --app et de --screens, dans l'ordre de SCREENS ; sans l'un ni l'autre : tous les écrans.
  const wanted = new Set([...(app ? APP_SCREENS[app] : []), ...named]);
  const screens = (app || named.length) ? SCREENS.filter(s => wanted.has(s)) : SCREENS;
  const width = Number(get('width') || process.env.CAPTURE_WIDTH) || 390;
  return {out: path.resolve(out), styles, screens, app, width};
}

const wait = ms => new Promise(r => setTimeout(r, ms));

// Désactive les animations et le transitoire, et masque les toasts (information de l'écran, pas l'écran lui-même).
const freeze = page => page.addStyleTag({content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}#toast-root{display:none!important}'});

// Clic par sélecteur, sans l'attente d'actionnabilité de Playwright (la barre basse peut être recouverte
// par des calques transitoires) : l'élément doit exister, le reste est vérifié par la capture elle-même.
const tap = (page, selector) => page.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`élément introuvable : ${sel}`);
  el.click();
  return true;
}, selector);

// Déclenche une action du délégué de clics (data-action) par un bouton temporaire, comme un vrai toucher.
const act = async (page, action, ms = 1200) => {
  await page.evaluate(a => { const b = document.createElement('button'); b.type = 'button'; b.dataset.action = a; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, action);
  await wait(ms);
};
// Ouvre une appli par son adresse (#app/<id>) : attend que la page le confirme (data-app sur <html>).
const openApp = async (page, id) => {
  await page.evaluate(h => { location.hash = h; }, `#app/${id}`);
  await page.waitForFunction(appId => document.documentElement.dataset.app === appId, id, {timeout: 8000});
  await wait(900);
};
// Clic sur un onglet ou un bouton de la barre de l'appli (#app-nav), puis attente de la vue.
const tabOf = async (page, selector, ms = 900) => {
  await tap(page, `#app-nav ${selector}`);
  await wait(ms);
};
// Écran d'une appli : ouvre l'appli, puis clique l'onglet voulu (undefined : l'accueil seul).
// L'accueil de Troupeau est l'onglet « Troupeau » (vue herd) ; les autres applis ont « Accueil » (vue space).
const appScene = (id, tab) => async page => {
  await openApp(page, id);
  if (id === 'troupeau' && !tab) await tabOf(page, '[data-view="herd"]');
  else if (id !== 'troupeau' && !tab) await tabOf(page, '[data-view="space"]');
  else if (tab) await tabOf(page, tab);
};

// Écrans de connexion (10.53) ouverts par le vrai module, sans Firebase : compte factice, clé d'accès disponible,
// serveur des clés simulé (route Playwright).
async function openAuthScreen(page, which) {
  // Les fenêtres du lancement (Nouveautés de la version…) s'ouvrent avec un délai : les laisser passer, puis les fermer.
  await page.waitForTimeout(3000);
  await page.evaluate(async () => (await import('./app-context.js')).ctx.closeModal?.());
  await page.route('https://passkeys.test/**', route => route.fulfill({status: 200, contentType: 'application/json', headers: {'access-control-allow-origin': '*'},
    body: JSON.stringify(route.request().url().endsWith('/credentials/list')
      ? {items: [{id: 'k1', name: 'iPhone', createdAt: Date.now() - 864e5 * 12, lastUsedAt: Date.now() - 36e5}, {id: 'k2', name: 'Mac', createdAt: Date.now() - 864e5 * 40, lastUsedAt: 0}]}
      : {challenge: 'AAAA', rp: {id: 'localhost', name: 'Parcelles'}, user: {id: 'dTE', name: 'anne@exemple.fr', displayName: 'anne@exemple.fr'}, rpId: 'localhost'})}));
  await page.evaluate(async screen => {
    window.PARCELLES_PASSKEY_ENDPOINT = 'https://passkeys.test';
    if (window.PublicKeyCredential) window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
    const {ctx} = await import('./app-context.js');
    const {createAccountAuthUI} = await import('./account-auth-ui.js');
    const ui = createAccountAuthUI(ctx, {refresh() {}, back() {}});
    const user = {uid: 'u1', email: 'anne@exemple.fr', providerData: [{providerId: 'password'}, {providerId: 'google.com'}], getIdToken: async () => 'jeton'};
    const sync = {user, redirectError: '', requireNotDemo() {}, auth: {sendSignInLinkToEmail: async () => {}}};
    if (screen === 'securite') await ui.openSecurity(sync); else ui.signIn(sync);
  }, which);
  await page.waitForSelector(which === 'securite' ? '#add-passkey, [data-delete-passkey]' : '#auth-passkey:not([hidden])');
}

const SCENES = {
  'connexion': page => openAuthScreen(page, 'connexion'),
  'connexion-mdp': async page => {
    await openAuthScreen(page, 'connexion');
    await page.fill('#cloud-auth-form [name=email]', 'anne@exemple.fr');
    await page.fill('#cloud-auth-form [name=password]', 'paturage2026');
    await page.click('#cloud-signup');
    await page.waitForSelector('#pw-error:not([hidden])');
  },
  'connexion-lien': async page => {
    await openAuthScreen(page, 'connexion');
    await page.fill('#cloud-auth-form [name=email]', 'anne@exemple.fr');
    await page.click('#auth-link');
    await page.waitForSelector('#auth-link-sent:not([hidden])');
  },
  'connexion-securite': page => openAuthScreen(page, 'securite'),
  accueil: async page => {
    await tap(page, 'button[data-view="today"]');
    await wait(2500);
  },
  saisie: async page => {
    await tap(page, 'button[data-view="today"]');
    await wait(400);
    await tap(page, '.nav-plus[data-action="new-work"]');
    await wait(900);
  },
  fiche: async page => {
    await tap(page, 'button[data-view="parcels"]');
    await wait(700);
    await tap(page, '#parcel-list [data-action="open-parcel"]');
    await wait(900);
    // Le toast de démarrage (catalogue phyto) recouvrait « Commencer » : on attend qu'il se retire avant la capture.
    await page.waitForFunction(() => document.querySelectorAll('#toast-root > *').length === 0, null, {timeout: 12000}).catch(() => {});
    await wait(300);
  },
  carte: async page => {
    await tap(page, 'button[data-view="map"]');
    // Les tracés de parcelles apparaissent après le rendu de Leaflet : on attend jusqu'à 10 s.
    await page.waitForSelector('#map path.leaflet-interactive', {timeout: 10000}).catch(() => {});
    await wait(600);
    // Fiche basse : clic sur le tracé d'une parcelle (pastille « travail du jour » de préférence), sans attente d'actionnabilité.
    // Leaflet ignore le click synthétique sur un tracé SVG : clic souris réel aux coordonnées du tracé interactif.
    const trace = await page.evaluate(() => {
      const el = document.querySelector('#map path.leaflet-interactive') || document.querySelector('#map .parcel-today-ring');
      if (el) {
        const r = el.getBoundingClientRect();
        return {x: r.left + r.width / 2, y: r.top + r.height / 2};
      }
      // Parcelles dessinées dans le canvas partagé (n° 52) et pas de pastille « travail du jour » (aucun travail prévu
      // à la date du jour) : pixel intérieur d'une parcelle (entouré de pixels peints) le plus proche du centre de la carte.
      const cv = document.querySelector('#map .leaflet-parcel-pane canvas');
      if (!cv || !cv.width) return null;
      const box = cv.getBoundingClientRect(), mapBox = document.querySelector('#map').getBoundingClientRect();
      const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const sx = box.width / cv.width, sy = box.height / cv.height;
      const cx = (mapBox.left + mapBox.width / 2 - box.left) / sx, cy = (mapBox.top + mapBox.height / 3 - box.top) / sy;
      let best = null;
      for (let y = 0; y < cv.height; y += 4) for (let x = 0; x < cv.width; x += 4) {
        const painted = (px, py) => px >= 0 && py >= 0 && px < cv.width && py < cv.height && data[(py * cv.width + px) * 4 + 3] >= 20;
        if (![[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]].every(([dx, dy]) => painted(x + dx, y + dy))) continue;
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (!best || d < best.d) best = {x, y, d};
      }
      return best ? {x: box.left + best.x * sx, y: box.top + best.y * sy} : null;
    });
    if (!trace) {
      const etat = await page.evaluate(() => ({paths: document.querySelectorAll('#map path').length, overlay: !!document.querySelector('#map .leaflet-overlay-pane'), map: !!document.querySelector('#map .leaflet-container'), vue: document.documentElement.dataset.view || '', fiche: !!document.querySelector('#map-parcel-sheet')}));
      throw new Error(`aucun tracé de parcelle sur la carte (rendu Leaflet absent ?) ${JSON.stringify(etat)}`);
    }
    await page.mouse.click(trace.x, trace.y);
    await wait(900);
    const sheet = await page.evaluate(() => !document.querySelector('#map-parcel-sheet')?.classList.contains('is-empty'));
    if (!sheet) {
      const dbg = await page.evaluate(({x, y}) => { const e = document.elementFromPoint(x, y); return {x, y, tag: e?.tagName, cls: String(e?.getAttribute?.('class') || ''), id: e?.id || '', parent: String(e?.parentElement?.className?.baseVal ?? e?.parentElement?.className ?? '')}; }, trace);
      throw new Error(`fiche basse non ouverte après clic sur le tracé ${JSON.stringify(dbg)}`);
    }
  },
  // Troupeau : accueil (onglet Troupeau), onglets Pâturage, Santé, Outils, puis fiche d'un animal.
  'troupeau-accueil': appScene('troupeau'),
  'troupeau-pature': appScene('troupeau', '[data-action="open-grazing"]'),
  'troupeau-sante': appScene('troupeau', '[data-action="open-herd-health"]'),
  'troupeau-outils': appScene('troupeau', '[data-view="space"]'),
  'troupeau-animal': async page => {
    await appScene('troupeau')(page);
    // « Registre complet » (accueil Troupeau) ouvre la liste des animaux, puis la première ligne ouvre la fiche.
    await tap(page, '.herd-event[data-action="open-herd"]');
    await page.waitForSelector('#herd-list [data-herd-animal]', {timeout: 8000});
    await tap(page, '#herd-list [data-herd-animal]');
    await wait(900);
  },
  // Facturation : Accueil, Suivi, À faire, Clients, puis « Nouvelle facture » (bouton « + » de la barre).
  'facturation-accueil': appScene('facturation'),
  'facturation-suivi': appScene('facturation', '[data-action="open-invoices"][data-tab="suivi"]'),
  'facturation-afaire': appScene('facturation', '[data-action="open-invoices"][data-tab="afaire"]'),
  'facturation-clients': appScene('facturation', '[data-action="open-invoices"][data-tab="clients"]'),
  // L'éditeur se charge à la demande (module facturation) : on attend son bouton « Retour » avant la capture.
  'facturation-nouvelle': async page => {
    await appScene('facturation', '.nav-plus[data-action="new-invoice"]')(page);
    await page.waitForSelector('[data-bdoc="editor-back"]', {timeout: 8000}).catch(() => {});
    await wait(400);
  },
  // Matériel : hub (Accueil) et engins, carburant, coûts.
  'materiel-accueil': appScene('materiel'),
  'materiel-engins': appScene('materiel', '[data-action="materiel-engins"]'),
  'materiel-carburant': appScene('materiel', '[data-action="open-fuel"]'),
  'materiel-couts': appScene('materiel', '[data-action="open-machine-costs"]'),
  // Gestion : Accueil, Trésorerie, Marges, Stocks.
  'gestion-accueil': appScene('gestion'),
  'gestion-tresorerie': appScene('gestion', '[data-action="open-treasury"]'),
  'gestion-marges': appScene('gestion', '[data-action="open-crop-margins"]'),
  'gestion-stocks': appScene('gestion', '[data-action="open-stock"]'),
  // Réglementaire : Accueil, registre phyto, azote, PAC.
  'reglementaire-accueil': appScene('reglementaire'),
  'reglementaire-phyto': appScene('reglementaire', '[data-action="open-phyto-register"]'),
  'reglementaire-azote': appScene('reglementaire', '[data-action="open-nitrogen"]'),
  'reglementaire-pac': appScene('reglementaire', '[data-action="open-pac"]'),
  // Travaux publics : Accueil, Chantiers, fin de journée d'un chantier.
  'tp-accueil': appScene('tp'),
  'tp-chantiers': appScene('tp', '[data-action="open-public-works"]'),
  'tp-fin-journee': async page => {
    await appScene('tp', '[data-action="open-public-works"]')(page);
    // Premier chantier de la liste, puis le bouton « Fin de journée » de sa fiche.
    await tap(page, '[data-tp-project]');
    await wait(900);
    await tap(page, '#tp-day-open');
    await wait(900);
  },
  // Planning de l'équipe (10.60.2) : vue Planning, onglet « Équipe », puis le « + » d'une case pour l'ajout.
  planning: openTeamPlanning,
  'planning-ajout': async page => {
    await openTeamPlanning(page);
    await tap(page, '#plan-body [data-team="plan-add"][data-hour="10"]');
    await wait(900);
  },
  // Réglages : Accueil, Paramètres, Données, Aide, puis Affichage (réglage « Style visuel »).
  'reglages-accueil': appScene('reglages'),
  'reglages-parametres': appScene('reglages', '[data-action="open-settings"]'),
  'reglages-donnees': appScene('reglages', '[data-action="open-data-center"]'),
  'reglages-aide': appScene('reglages', '[data-action="open-help"]'),
  'aide-centre': page => act(page, 'open-help', 1500),
  'aide-guide': async page => { await act(page, 'open-help', 1500); await tap(page, '[data-hc="guide"][data-id="saisie"]'); await wait(900); },
  'aide-recherche': async page => { await act(page, 'open-help', 1500); await page.fill('[data-hc-search]', 'sauvegarde téléphone'); await wait(500); },
  'aide-support': async page => { await act(page, 'open-help', 1500); await tap(page, '.hc-bubble[data-hc="support"]'); await wait(600); },
  decouverte: page => act(page, 'open-discovery', 1200),
  'decouverte-fin': async page => { await act(page, 'open-discovery', 1200); await tap(page, '[data-dc-go="5"]'); await wait(500); },
  suggestions: page => act(page, 'open-suggestions', 1500),
  // Fiche d'un repère sur la carte (premier point de la ferme d'exemple, créé s'il n'y en a pas).
  'carte-point': async page => {
    const id = await page.evaluate(async () => {
      const {Store} = await import('./state.js'); const {StorageService} = await import('./storage.js');
      const s = new Store(new StorageService()); await s.init();
      const live = (s.snapshot().points || []).filter(p => !p.deletedAt && Number.isFinite(Number(p.latitude)));
      if (live[0]) return live[0].id;
      const parcel = (s.snapshot().parcelles || []).find(p => p.geometry?.coordinates);
      const ring = parcel.geometry.type === 'MultiPolygon' ? parcel.geometry.coordinates[0][0] : parcel.geometry.coordinates[0];
      const [lng, lat] = ring[0];
      const point = await s.upsert('points', {type: 'Entrée de champ', nom: 'Entrée nord', latitude: lat, longitude: lng, note: 'Portail à refermer derrière soi. Fossé à gauche en entrant.'}, {label: 'Point ajouté.'});
      return point?.id || (s.snapshot().points || []).find(p => !p.deletedAt)?.id || '';
    });
    await page.reload({waitUntil: 'load'});
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 20000});
    await freeze(page);
    if (!id) throw new Error('aucun point dans la ferme d’exemple');
    // La carte se construit après le premier rendu : nouvel essai tant que la fiche n'est pas ouverte.
    for (let i = 0; i < 4 && !(await page.$('.leaflet-popup .map-point-popup')); i++) {
      await page.evaluate(pointId => { const b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'show-point'; b.dataset.id = pointId; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, id);
      await wait(1500);
    }
    if (!(await page.$('.leaflet-popup .map-point-popup'))) throw new Error('fiche du point non ouverte');
  },
  'reglages-affichage': async page => {
    // Affichage est une ligne de l'accueil Réglages (action reglages-affichage), pas l'onglet « Paramètres ».
    await appScene('reglages')(page);
    await tap(page, '.settings-hub-row[data-action="reglages-affichage"]');
    await wait(900);
    // Le réglage « Style visuel » est un groupe de boutons radio (input name="visualStyle") dans « Carte et apparence ».
    await page.evaluate(() => document.querySelector('input[name="visualStyle"]')?.scrollIntoView({block: 'center'}));
    await wait(400);
  },
  // Ancien accès aux réglages par le menu Plus (écran « reglages » historique).
  reglages: async page => {
    await tap(page, 'button[data-view="more"]');
    await wait(500);
    await tap(page, '[data-action="open-settings"]');
    await wait(900);
    await page.evaluate(() => document.querySelector('input[name="visualStyle"]')?.scrollIntoView({block: 'center'}));
    await wait(400);
  }
};

// Chantier TP de démonstration : la ferme de démo n'en a pas, or « Fin de journée » se saisit depuis une fiche de chantier.
// Seulement pour les écrans TP de cet outil (s'exécute dans la page, avant le rechargement).
async function seedChantierTP() {
  const {Store} = await import('./state.js');
  const {StorageService} = await import('./storage.js');
  const s = new Store(new StorageService());
  await s.init();
  if ((s.state.chantiers || []).length) return false;
  const today = new Date().toISOString().slice(0, 10);
  await s.upsert('chantiers', {id: 'tp-demo', kind: 'tp', type: 'Terrassement de la cour', clientId: '', address: 'Chemin des Noues, Montrevel', plannedDate: today, status: 'En cours', equipmentId: 'm1', operator: '', parcelId: '', note: ''});
  return true;
}

// Équipe de démonstration pour le planning : trois personnes, travaux confiés à des heures, une tâche à répartir.
async function seedPlanning() {
  const {Store} = await import('./state.js');
  const {StorageService} = await import('./storage.js');
  const s = new Store(new StorageService());
  await s.init();
  const today = new Date().toISOString().slice(0, 10);
  await s.setPreferences({teamPeople: ['Paul', 'Marie', 'Lucas']});
  const at = (name, startTime, endTime) => ({assigneeName: name, assigneeId: '', assignedAt: Date.now(), startTime, endTime});
  await s.upsert('interventions', {id: 'w1', parcelId: 'p2', type: 'Récolte maïs', date: today, plannedDate: today, status: 'À faire', ...at('Paul', '08:30', '12:00'), equipmentId: 'm1'});
  await s.upsert('interventions', {id: 'w2', parcelId: 'p1', type: 'Semis blé', date: today, plannedDate: today, status: 'À faire', ...at('Marie', '14:00', '17:00')});
  await s.upsert('tasks', {id: 't2', title: 'Traite du matin', parcelId: '', dueDate: today, status: 'Terminée', ...at('Lucas', '06:00', '07:30')});
  await s.upsert('tasks', {id: 't3', title: 'Aller chercher l’engrais', parcelId: '', dueDate: today, status: 'À faire', ...at('Lucas', '10:00', '11:00')});
  await s.upsert('tasks', {id: 't4', title: 'Appeler le vétérinaire', parcelId: '', dueDate: today, status: 'À faire', ...at('Marie', '', '')});
  return true;
}
async function openTeamPlanning(page) {
  await page.waitForTimeout(2500);
  await page.evaluate(async () => (await import('./app-context.js')).ctx.closeModal?.());
  await tap(page, 'button.nav-item[data-view="work"]');
  await wait(900);
  await tap(page, '#work-tabs [data-work-tab="team"]');
  await page.waitForSelector('#work-team #plan-body .eq-cal');
  await wait(700);
}

async function newPage(browser, origin, style, screen, width) {
  const context = await browser.newContext({
    viewport: {width, height: 844}, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700,
    locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'light'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${origin}/index.html`, {waitUntil: 'load'});
  const prefs = {visualStyle: STYLES[style].visualStyle, theme: STYLES[style].theme};
  const setPrefs = () => page.evaluate(async p => {
    const {Store} = await import('./state.js');
    const {StorageService} = await import('./storage.js');
    const s = new Store(new StorageService());
    await s.init();
    await s.setPreferences(p);
  }, prefs).catch(() => {});
  // Ferme de démo + préférences de style et de thème, écrites par l'app elle-même (Store.setPreferences).
  await setPrefs();
  await page.evaluate(seedDemoFarm).catch(() => {});
  if (screen.startsWith('tp-')) await page.evaluate(seedChantierTP).catch(() => {});
  if (screen.startsWith('planning')) await page.evaluate(seedPlanning).catch(() => {});
  await setPrefs();
  await page.reload({waitUntil: 'load'});
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 20000});
  await freeze(page);
  return {context, page, errors};
}

const probe = process.env.CAPTURE_PROBE ? (await import(pathToFileURL(path.resolve(process.env.CAPTURE_PROBE)).href)).default : null;

async function capture(browser, origin, style, screen, outDir, width) {
  const file = path.join(outDir, `${style}-${screen}.png`);
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let ctx = null;
    try {
      ctx = await newPage(browser, origin, style, screen, width);
      const build = await ctx.page.evaluate(() => document.querySelector('meta[name="parcelles-build"]')?.content || '');
      await SCENES[screen](ctx.page);
      await freeze(ctx.page);
      await ctx.page.screenshot({path: file, fullPage: false});
      if (probe) fs.writeFileSync(file.replace(/\.png$/, '.probe.json'), JSON.stringify(await probe(ctx.page), null, 1));
      return {ok: true, file, build};
    } catch (e) {
      lastError = `${e.message.split('\n')[0]}${ctx?.errors?.length ? ` [erreurs page : ${ctx.errors.slice(0, 2).join(' | ')}]` : ''}`;
    } finally {
      await ctx?.context.close().catch(() => {});
    }
    if (attempt === 1) console.log(`  retry ${style}/${screen} (${lastError})`);
  }
  return {ok: false, error: lastError};
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.out, {recursive: true});
  // Serveur propre à ce lancement (port libre sauf PORT) : plusieurs lancements peuvent tourner en même temps.
  const server = await startStaticServer(ROOT, {port: Number(process.env.PORT || 0), gzip: false});
  const browser = await chromium.launch();
  const results = [];
  const tag = `${opts.app || 'ecrans'}-${process.pid}`;
  const bilanFile = path.join(opts.out, `bilan-${tag}.txt`);
  const log = line => { console.log(line); fs.appendFileSync(bilanFile, `${line}\n`); };
  fs.writeFileSync(bilanFile, `Captures ${opts.app || 'écrans nommés'} · largeur ${opts.width} · ${new Date().toISOString()}\n`);
  try {
    for (const style of opts.styles) {
      for (const screen of opts.screens) {
        const r = await capture(browser, server.origin, style, screen, opts.out, opts.width);
        results.push({style, screen, ...r});
        log(r.ok ? `OK    ${style}/${screen} (build ${r.build || '?'}) -> ${r.file}` : `ECHEC ${style}/${screen} : ${r.error}`);
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await server.close();
  }
  const failed = results.filter(r => !r.ok);
  log(`\nBilan : ${results.length - failed.length}/${results.length} captures, dossier ${opts.out}`);
  if (failed.length) {
    log(`Écrans qui ne s'ouvrent pas : ${[...new Set(failed.map(r => r.screen))].join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch(e => {
  console.error(`Erreur : ${e.message}`);
  process.exit(2);
});
