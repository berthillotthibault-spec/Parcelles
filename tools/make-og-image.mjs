// 10.45.3 : image d'aperçu des réseaux sociaux (og-image.png, 1200 x 630) à partir de parcelles.svg.
// Usage : node tools/make-og-image.mjs [--out <dossier>]   (par défaut : la racine du dépôt). Dev seulement, non servi.
// Rendu par Chromium (Playwright), polices Instrument embarquées : même rendu que l'application.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const OUT = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : ROOT;
const font = file => `data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')}`;
const logo = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, 'parcelles.svg')).toString('base64')}`;

const page = `<!doctype html><html lang="fr"><head><style>
@font-face{font-family:Sans;src:url(${font('instrument-sans-latin.woff2')}) format('woff2')}
@font-face{font-family:Serif;src:url(${font('instrument-serif-latin.woff2')}) format('woff2')}
html,body{margin:0;width:1200px;height:630px;background:#f7f5f0;color:#1d2a22;font-family:Sans,sans-serif}
main{display:flex;align-items:center;gap:64px;height:100%;padding:0 88px;box-sizing:border-box}
img{width:300px;height:300px;border-radius:56px;box-shadow:0 10px 40px rgba(29,42,34,.12)}
h1{font-family:Serif,serif;font-weight:400;font-size:112px;line-height:1;margin:0 0 24px}
p{font-size:38px;line-height:1.3;margin:0;color:#3d5246;max-width:620px}
small{display:block;margin-top:28px;font-size:26px;color:#286a4a}
</style></head><body><main><img src="${logo}" alt=""><div><h1>Parcelles</h1>
<p>Gestion parcellaire agricole, sur le téléphone, même sans réseau.</p>
<small>Parcelles · travaux · pâturage · carte · météo</small></div></main></body></html>`;

const browser = await chromium.launch();
try {
  const tab = await browser.newPage({viewport: {width: 1200, height: 630}, deviceScaleFactor: 1});
  await tab.setContent(page);
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
  fs.mkdirSync(OUT, {recursive: true});
  await tab.screenshot({path: path.join(OUT, 'og-image.png'), type: 'png', clip: {x: 0, y: 0, width: 1200, height: 630}});
  console.log('og-image.png 1200x630');
} finally {
  await browser.close();
}
