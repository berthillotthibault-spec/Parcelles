// Dessine le parcellaire imaginaire de la section « Démarrer » du site vitrine et l'écrit dans site/accueil.html,
// entre les repères <!-- parcellaire --> et <!-- /parcellaire -->. Tout est tiré d'une graine : aucun contour réel.
// Usage : node tools/make-parcellaire.mjs
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cultureColor} from '../crop-colors.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PAGE = path.join(ROOT, 'site', 'accueil.html');
const W = 1600, H = 900, METRE = 1.7; // une unité de dessin vaut 1,7 m
let seed = 20270;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, pick = list => list[Math.floor(rnd() * list.length)];
const area = p => Math.abs(p.reduce((s, [ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; return s + ax * by - bx * ay; }, 0)) / 2;
const middle = p => { let x = 0, y = 0, w = 0; p.forEach(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length], k = ax * by - bx * ay; x += (ax + bx) * k; y += (ay + by) * k; w += k; }); return [x / (3 * w), y / (3 * w)]; };
/** Coupe un polygone convexe par une droite (point, direction) et garde le côté gauche, à `gap` de la droite. */
function half(p, [ox, oy], [dx, dy], side, gap) {
  const nx = -dy * side, ny = dx * side, far = ([x, y]) => (x - ox) * nx + (y - oy) * ny - gap, out = [];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], fa = far(a), fb = far(b); if (fa >= 0) out.push(a); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
  return out;
}
const cut = (p, at, dir, gap) => [half(p, at, dir, 1, gap), half(p, at, dir, -1, gap)].filter(q => q.length > 2 && area(q) > 500);
// Relief du dessin : le même champ de déplacement courbe chemins, ruisseau et limites, sans jamais les faire se croiser.
const bend = ([x, y]) => [x + 26 * Math.sin(y / 210 + 1.1) + 9 * Math.sin(x / 130 + y / 90), y + 30 * Math.sin(x / 260 + 0.4) + 8 * Math.sin(y / 120 - x / 160)];
const curve = (p, closed) => { const out = []; p.forEach((a, i) => { if (!closed && i === p.length - 1) { out.push(bend(a)); return; } const b = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 46)); for (let k = 0; k < n; k++) out.push(bend([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])); }); return out; };
const d = (p, closed = true) => `M${p.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join('L')}${closed ? 'Z' : ''}`;

// Trois chemins et un ruisseau découpent des îlots ; chaque îlot se partage dans sa longueur, puis en travers.
const box = [[-140, -120], [W + 140, -120], [W + 140, H + 120], [-140, H + 120]], unit = a => [Math.cos(a), Math.sin(a)];
const lines = [{at: [640, 470], dir: unit(0.16), gap: 7}, {at: [980, 300], dir: unit(1.36), gap: 7}, {at: [330, 640], dir: unit(1.92), gap: 6}], stream = {at: [900, 742], dir: unit(-0.07), gap: 11};
let blocks = [box];
for (const l of [...lines, stream]) blocks = blocks.flatMap(b => cut(b, l.at, l.dir, l.gap));
const parcels = [];
function share(p, limit) {
  if (area(p) < limit) { if (area(p) > 5200) parcels.push(p); return; }
  let long = [0, 0, 0]; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > long[0]) long = [l, b[0] - a[0], b[1] - a[1]]; });
  const angle = Math.atan2(long[2], long[1]) + Math.PI / 2 + (rnd() - 0.5) * 0.34, [cx, cy] = middle(p), slide = (rnd() - 0.5) * 0.34 * long[0], u = [long[1] / long[0], long[2] / long[0]];
  for (const q of cut(p, [cx + u[0] * slide, cy + u[1] * slide], unit(angle), 1.7)) share(q, 15000 + rnd() ** 1.6 * 52000);
}
for (const b of blocks) share(b, 26000);

const CROPS = ['Blé tendre', 'Blé tendre', 'Orge d’hiver', 'Colza', 'Maïs grain', 'Maïs ensilage', 'Prairie temporaire', 'Soja', 'Tournesol', 'Triticale'];
// Sens du travail : celui du plus long côté, pour les rangs dessinés sur la parcelle choisie.
const heading = p => { let best = [0, 0]; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best[0]) best = [l, Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI)]; }); return best[1]; };
// Le bourg, au croisement des deux chemins : ses parcelles sont bâties, elles ne se choisissent pas.
const town = [975, 505], built = p => Math.hypot(bend(middle(p))[0] - town[0], bend(middle(p))[1] - town[1]) < 118;
const shown = parcels.filter(p => !built(p)).map(p => ({p, c: middle(p)})).map(({p, c}) => ({shape: curve(p, true), c: bend(c), sens: heading(p), wet: Math.abs(c[1] - 742) < 95})).filter(({c}) => c[0] > -40 && c[0] < W + 40 && c[1] > -30 && c[1] < H + 30);
const list = shown.map(q => { const culture = q.wet && rnd() < 0.8 ? 'Prairie permanente' : pick(CROPS); return {...q, culture, ha: area(q.shape) * METRE ** 2 / 1e4, whole: q.shape.every(([x, y]) => x > 8 && x < W - 8 && y > 8 && y < H - 8)}; });
// Trois parcelles déjà touchées, au centre du dessin : la carte se comprend aussi sans script.
const near = [...list].filter(q => q.whole && q.ha > 5).sort((a, b) => Math.hypot(a.c[0] - 1150, a.c[1] - 345) - Math.hypot(b.c[0] - 1150, b.c[1] - 345)), first = new Set(near.filter((q, i) => near.findIndex(o => o.culture === q.culture) === i).slice(0, 3));
const comma = n => n.toFixed(1).replace('.', ',');
const road = l => { const far = 1500; return d(curve([[l.at[0] - l.dir[0] * far, l.at[1] - l.dir[1] * far], [l.at[0] + l.dir[0] * far, l.at[1] + l.dir[1] * far]], false), false); };
// Maisons le long des deux chemins, sans se chevaucher.
const inside = (p, [x, y]) => p.reduce((c, [ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !c : c; }, false), yards = parcels.filter(built).map(p => curve(p, true));
const spots = [], houses = Array.from({length: 260}, () => { const s = (rnd() - 0.5) * 210, along = rnd() < 0.55, off = (rnd() < 0.5 ? -1 : 1) * (19 + rnd() * 34), x = town[0] + (along ? s : off + s * 0.1), y = town[1] + (along ? s * 0.14 + off : s * 0.9), w = 9 + rnd() * 13, h = 8 + rnd() * 6; if (spots.length > 25 || spots.some(([a, b]) => Math.hypot(a - x, b - y) < 25) || !yards.some(p => [[x, y], [x + w, y + h], [x + w, y], [x, y + h]].every(q => inside(p, q)))) return ''; spots.push([x, y]); return `<rect x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(w)}" height="${Math.round(h)}" transform="rotate(${Math.round(along ? 8 + rnd() * 6 : 80 + rnd() * 8)} ${Math.round(x)} ${Math.round(y)})"/>`; }).join('');
const svg = `<svg class="plan" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="group" aria-label="Parcellaire imaginaire : touchez une parcelle pour la choisir">
        <path class="ruisseau" d="${road(stream)}"/><path class="chemin" d="${lines.map(road).join('')}"/>
        <g class="parcelles">
${list.map(q => `          <path d="${d(q.shape)}" data-ha="${q.ha.toFixed(1)}" data-culture="${q.culture}" data-au="${Math.round(q.c[0])} ${Math.round(q.c[1])}" data-sens="${q.sens}" style="--c:${cultureColor(q.culture)}"${first.has(q) ? ' class="prise"' : ''}/>`).join('\n')}
        </g>
        <g class="bourg" aria-hidden="true">${houses}</g>
      </svg>`;
const page = fs.readFileSync(PAGE, 'utf8'), [start, stop] = ['<!-- parcellaire -->', '<!-- /parcellaire -->'], i = page.indexOf(start), j = page.indexOf(stop);
if (i < 0 || j < 0) throw new Error('repères du parcellaire absents de site/accueil.html');
const total = [...first].reduce((s, q) => s + Number(q.ha.toFixed(1)), 0);
fs.writeFileSync(PAGE, (page.slice(0, i + start.length) + '\n      ' + svg + '\n      ' + page.slice(j)).replace(/(data-hectares>)[^<]*/, `$1${comma(total)}&nbsp;ha`));
console.log(`${list.length} parcelles, ${(svg.length / 1024).toFixed(1)} Ko ; au départ ${first.size} parcelles, ${comma(total)} ha`);
