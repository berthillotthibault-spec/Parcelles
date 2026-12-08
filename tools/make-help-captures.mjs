// Phase 3 : régénère les captures des guides de l'aide (aide-<écran>.jpg à la racine, citées par help-center.js).
// Ferme d'exemple, style Épuré clair, 390 px, par tools/captures-refonte.mjs ; conversion JPEG 72 % (hauteur 1100 px)
// par `sips` (macOS). Usage : node tools/make-help-captures.mjs
// Les captures ne sont pas dans CORE (sw.js) : elles se mettent en cache à la première ouverture d'un guide.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CAPTURES} from '../help-center.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screens = CAPTURES.map(file => file.replace(/^aide-/, '').replace(/\.jpg$/, ''));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'parcelles-aide-'));
execFileSync(process.execPath, [path.join(ROOT, 'tools/captures-refonte.mjs'), '--out', out, '--screens', screens.join(','), '--styles', 'epure'], {stdio: 'inherit'});
for (const screen of screens) {
  const png = path.join(out, `epure-${screen}.png`);
  if (!fs.existsSync(png)) throw new Error(`capture manquante : ${screen}`);
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '72', '-Z', '1100', png, '--out', path.join(ROOT, `aide-${screen}.jpg`)], {stdio: 'ignore'});
  console.log(`aide-${screen}.jpg`);
}
fs.rmSync(out, {recursive: true, force: true});
