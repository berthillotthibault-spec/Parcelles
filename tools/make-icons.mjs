// Génère les icônes de l'application à partir de parcelles.svg (source unique, dev seulement, non servi).
// Usage : node tools/make-icons.mjs [--out <dossier>]   (par défaut : la racine du dépôt)
// Produit : apple-touch-icon.png (180), icon-192.png (192), icon-512.png (512), icon-maskable-512.png (512, zone sûre 80 %).
// Les PNG sont opaques (fond crème plein carré) : iOS arrondit lui-même l'angle, Android masque selon la zone sûre.
// Rendu par Chromium (Playwright) : même moteur que l'application, pas de dépendance d'image supplémentaire.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const OUT = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : ROOT;

const source = fs.readFileSync(path.join(ROOT, 'parcelles.svg'), 'utf8');
// Variante maskable : le dessin est ramené à 80 % autour du centre, pour rester dans le cercle de sécurité (rayon 40 %).
const MASK_TRANSFORM = 'translate(256 256) scale(0.8) translate(-256 -256)';
if (!source.includes('<g id="parcelles"')) throw new Error('parcelles.svg : groupe #parcelles introuvable');
const maskable = source.replace('<g id="parcelles"', `<g id="parcelles" transform="${MASK_TRANSFORM}"`);

const TARGETS = [
  {file: 'apple-touch-icon.png', size: 180, svg: source},
  {file: 'icon-192.png', size: 192, svg: source},
  {file: 'icon-512.png', size: 512, svg: source},
  {file: 'icon-maskable-512.png', size: 512, svg: maskable}
];

const browser = await chromium.launch();
try {
  for (const target of TARGETS) {
    const page = await browser.newPage({viewport: {width: target.size, height: target.size}, deviceScaleFactor: 1});
    const src = `data:image/svg+xml;base64,${Buffer.from(target.svg).toString('base64')}`;
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#f7f5f0"><img src="${src}" width="${target.size}" height="${target.size}" style="display:block"></body></html>`);
    await page.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
    fs.mkdirSync(OUT, {recursive: true});
    await page.screenshot({path: path.join(OUT, target.file), type: 'png', omitBackground: false, clip: {x: 0, y: 0, width: target.size, height: target.size}});
    await page.close();
    console.log(`${target.file} ${target.size}x${target.size}`);
  }
} finally {
  await browser.close();
}
