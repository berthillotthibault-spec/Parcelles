// Phase 10 : régénère les images et les vidéos du site vitrine (site/media/), à partir de la ferme d'exemple.
// Usage : node tools/make-site-media.mjs [--only captures|videos]
// - Captures : style Épuré clair par tools/captures-refonte.mjs (390 px), converties en JPEG par `sips` (macOS) : <écran>.jpg.
// - Vidéos : courts parcours (WebM VP9), 390 x 844 en
//   qualité Retina, avec un rond qui montre chaque toucher ; leur première image sert d'affiche (<nom>.jpg).
//   Images prises par Page.startScreencast (Chrome), encodées en VP9 par le ffmpeg livré avec Playwright.
// Profil de navigateur neuf, service worker bloqué : jamais les données de l'utilisateur.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {startStaticServer} from './static-server.mjs';
import {seedDemoFarm} from './seed-demo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'media');
// Écrans du site (noms de tools/captures-refonte.mjs).
export const PHONE = ['accueil', 'carte', 'carte-point', 'fiche', 'saisie', 'troupeau-accueil', 'troupeau-pature', 'troupeau-sante', 'facturation-accueil', 'facturation-suivi',
  'materiel-accueil', 'materiel-carburant', 'gestion-tresorerie', 'gestion-marges', 'reglementaire-phyto', 'reglementaire-azote', 'tp-chantiers', 'tp-fin-journee', 'aide-centre', 'decouverte'];
export const VIDEOS = ['video-saisie', 'video-carte', 'video-planning'];

const only = (() => { const i = process.argv.indexOf('--only'); return i > -1 ? process.argv[i + 1] : ''; })();
const wait = ms => new Promise(r => setTimeout(r, ms));
const jpeg = (src, dest, size, quality = 74) => execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), '-Z', String(size), src, '--out', dest], {stdio: 'ignore'});

function captures() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parcelles-site-'));
  const run = (screens, width) => execFileSync(process.execPath, [path.join(ROOT, 'tools/captures-refonte.mjs'), '--out', path.join(tmp, String(width)), '--screens', screens.join(','), '--styles', 'epure', '--width', String(width)], {stdio: 'inherit'});
  run(PHONE, 390);
  for (const screen of PHONE) {
    const png = path.join(tmp, '390', `epure-${screen}.png`);
    if (!fs.existsSync(png)) throw new Error(`capture manquante : ${screen}`);
    jpeg(png, path.join(OUT, `${screen}.jpg`), 1300);
    console.log(`site/media/${screen}.jpg`);
  }
  fs.rmSync(tmp, {recursive: true, force: true});
}

// Rond qui suit chaque toucher : l'enregistrement ne montre pas le doigt.
const TOUCH_SCRIPT = () => {
  addEventListener('pointerdown', e => {
    const dot = document.createElement('div');
    dot.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(29,29,31,.22);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.25);pointer-events:none;z-index:2147483647`;
    document.documentElement.append(dot);
    dot.animate([{transform: 'scale(.6)', opacity: 1}, {transform: 'scale(1.25)', opacity: 0}], {duration: 650, easing: 'ease-out'}).onfinish = () => dot.remove();
  }, true);
};

// Toucher réel (le rond s'affiche) au centre de l'élément, puis une pause pour que l'œil suive.
async function touch(page, selector, pause = 700) {
  // Le premier élément visible (la barre latérale de l'écran large porte les mêmes boutons, masquée sur téléphone).
  const visible = page.locator(selector).locator('visible=true');
  const el = (await visible.count()) ? visible.first() : page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (!box) throw new Error(`élément introuvable : ${selector}`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await wait(pause);
}

const SCENES = {
  // Saisir un semis en quelques touchers : « + », le type, la parcelle, la dose, le tracteur, Enregistrer.
  'video-saisie': async page => {
    await wait(1200);
    await touch(page, '.nav-plus[data-action="new-work"]', 1000);
    await touch(page, '[data-qw="type"][data-type="Semis"]', 900);
    await touch(page, '[data-qw="parcel"][data-id="p2"]', 600);
    await touch(page, '[data-qw="next"]', 1000);
    for (let i = 0; i < 3; i++) await touch(page, '[data-qw="dose"][data-dir="1"]', 280);
    await touch(page, '[data-qw="machine"][data-id="m1"]', 800);
    await touch(page, '[data-qw="next"]', 2600);
  },
  // La carte : les parcelles, puis la fiche basse d'une parcelle.
  'video-carte': async page => {
    await wait(800);
    await touch(page, 'button[data-view="map"]', 300);
    await page.waitForSelector('#map path', {state: 'attached', timeout: 15000});
    await wait(2200);
    // Le plus grand tracé visible de la carte (une parcelle), cliqué au centre par une vraie souris.
    const trace = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('#map path')].map(p => p.getBoundingClientRect()).filter(r => r.width > 8 && r.height > 8 && r.top > 60 && r.bottom < innerHeight - 120);
      const r = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return r ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : {x: innerWidth / 2, y: innerHeight / 2};
    });
    await page.mouse.click(trace.x, trace.y);
    await wait(1400);
    await page.evaluate(() => document.querySelector('#map-parcel-sheet')?.scrollIntoView({block: 'end', behavior: 'smooth'}));
    await wait(2600);
  },
  // Le Planning : en retard, aujourd'hui, à venir ; on fait défiler.
  'video-planning': async page => {
    await wait(800);
    await touch(page, 'button[data-view="work"]', 1600);
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 260); await wait(900); }
    await page.mouse.wheel(0, -780);
    await wait(1600);
  }
};

// ffmpeg livré avec Playwright (décode et encode le VP9, lit le WebM, écrit le PNG) : pas d'outil à installer.
function playwrightFfmpeg() {
  const cache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const dir = fs.readdirSync(cache).filter(d => d.startsWith('ffmpeg-')).sort().at(-1);
  const bin = dir && path.join(cache, dir, 'ffmpeg-mac');
  if (!bin || !fs.existsSync(bin)) throw new Error('ffmpeg de Playwright introuvable (npx playwright install ffmpeg)');
  return bin;
}

const PREFS = {visualStyle: 'epure', theme: 'light', discoverySeenAt: Date.now(), onboardingComplete: true};
const setPrefs = (page, prefs) => page.evaluate(async p => {
  const {Store} = await import('./state.js'); const {StorageService} = await import('./storage.js');
  const s = new Store(new StorageService()); await s.init(); await s.setPreferences(p);
}, prefs);
const ready = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 20000});

async function videos() {
  const ffmpeg = playwrightFfmpeg();
  const server = await startStaticServer(ROOT, {port: 0, gzip: false});
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parcelles-video-'));
  const base = {viewport: {width: 390, height: 844}, locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', colorScheme: 'light'};
  try {
    for (const name of VIDEOS) {
      // 1) Ferme d'exemple semée dans un profil neuf, hors enregistrement ; son IndexedDB passe au contexte enregistré.
      const setup = await browser.newContext(base);
      const page = await setup.newPage();
      await page.goto(`${server.origin}/index.html`, {waitUntil: 'load'});
      await setPrefs(page, PREFS); await page.evaluate(seedDemoFarm); await setPrefs(page, PREFS);
      await page.reload({waitUntil: 'load'}); await ready(page);
      const storageState = await setup.storageState({indexedDB: true});
      await setup.close();
      // 2) Enregistrement par le protocole de Chrome (images JPEG horodatées) : il commence quand l'appli est prête,
      //    puis ffmpeg en fait une vidéo à 30 images par seconde (la dernière image reste tant que rien ne bouge).
      const ctx = await browser.newContext({...base, storageState, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
      const rec = await ctx.newPage();
      await rec.addInitScript(TOUCH_SCRIPT);
      await rec.goto(`${server.origin}/index.html`, {waitUntil: 'load'});
      await ready(rec);
      // Les fenêtres du lancement (Nouveautés…) s'ouvrent avec un délai : on les laisse passer, puis on les ferme.
      // Messages passagers (toasts) masqués : ceux du lancement n'ont rien à faire dans la démonstration.
      await rec.addStyleTag({content: '#toast-root{display:none!important}'});
      await wait(3500);
      await rec.evaluate(async () => (await import('./app-context.js')).ctx.closeModal?.());
      await wait(600);
      const cdp = await ctx.newCDPSession(rec);
      const frames = [];
      cdp.on('Page.screencastFrame', f => {
        frames.push({t: f.metadata.timestamp, data: Buffer.from(f.data, 'base64')});
        cdp.send('Page.screencastFrameAck', {sessionId: f.sessionId}).catch(() => {});
      });
      await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 90, maxWidth: 780, maxHeight: 1688});
      await wait(300);
      const t0 = Date.now() / 1000;
      await SCENES[name](rec);
      await wait(400);
      const t1 = Date.now() / 1000;
      await cdp.send('Page.stopScreencast');
      await ctx.close();
      if (!frames.length) throw new Error(`${name} : aucune image enregistrée`);
      const FPS = 30, out = [];
      for (let k = 0, i = 0; k < (t1 - t0) * FPS; k++) {
        while (i + 1 < frames.length && frames[i + 1].t <= t0 + k / FPS) i++;
        out.push(frames[i].data);
      }
      const mjpeg = path.join(tmp, `${name}.mjpeg`), webm = path.join(OUT, `${name}.webm`), png = path.join(tmp, `${name}.png`);
      fs.writeFileSync(mjpeg, Buffer.concat(out));
      // Hauteur paire exigée par VP9 en 4:2:0 ; 780 x 1688 l'est déjà, scale garantit le cas général.
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', mjpeg,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', webm]);
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', webm, '-frames:v', '1', png]);
      jpeg(png, path.join(OUT, `${name}.jpg`), 1300);
      console.log(`site/media/${name}.webm (${(fs.statSync(webm).size / 1e6).toFixed(2)} Mo, ${(t1 - t0).toFixed(1)} s, ${frames.length} images reçues) + affiche .jpg`);
    }
  } finally {
    await browser.close().catch(() => {});
    await server.close();
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, {recursive: true});
  if (only !== 'videos') captures();
  if (only !== 'captures') await videos();
}
