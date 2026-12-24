// Volumes de la scène, calculés par le code : téléphone et marque (sans DOM).
// Sommet : position (3), normale (3), couleur (3), matière (1). Matières : 0 titane, 1 verre noir, 2 dos dépoli, 3 lentille, 4 céramique.
import {centroid} from './annee.js';

export const PHONE = {w: 2, h: 4.333, body: 2.104, tall: 4.437, deep: 0.235, corner: 0.335};
const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);

/** Contour à coins adoucis (superellipse), avec ses normales. */
export function roundRect(w, h, r, n = 22, e = 2.35) {
  const out = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) {
    const t = (from % 2 ? 1 - i / n : i / n) * Math.PI / 2, c = Math.max(0, Math.cos(t)), s = Math.max(0, Math.sin(t)), x = c ** (2 / e), y = s ** (2 / e), nx = c ** (2 - 2 / e), ny = s ** (2 - 2 / e), l = Math.hypot(nx, ny) || 1;
    out.push([sx * (w / 2 - r + x * r), sy * (h / 2 - r + y * r), sx * nx / l, sy * ny / l]);
  }
  return out;
}

/** Contour d'un polygone convexe, rentré de `gap` et aux angles arrondis. */
export function roundPoly(poly, gap, radius, n = 9) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  const p = s > 0 ? poly : [...poly].reverse(), out = [], normalOf = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  for (let i = 0; i < p.length; i++) {
    const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], u = normalOf(a, b), v = normalOf(b, c), k = 1 + u[0] * v[0] + u[1] * v[1];
    // Centre de l'arrondi : à (gap + radius) des deux côtés.
    const cx = b[0] - (u[0] + v[0]) / k * (gap + radius), cy = b[1] - (u[1] + v[1]) / k * (gap + radius), from = Math.atan2(u[1], u[0]);
    let to = Math.atan2(v[1], v[0]); if (to < from) to += 2 * Math.PI;
    for (let j = 0; j <= n; j++) { const t = from + (to - from) * j / n; out.push([cx + Math.cos(t) * radius, cy + Math.sin(t) * radius, Math.cos(t), Math.sin(t)]); }
  }
  return out;
}

export class Mesh {
  constructor() { this.v = []; }
  put(p, n, c, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); }
  /** Volume tourné autour d'un contour : `profile` = [retrait, z] de l'avant vers l'arrière. */
  sweep(outline, profile, color, mat) {
    const c = rgb(color), N = outline.length, nor = profile.map((q, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], x = -(b[1] - a[1]), z = -(b[0] - a[0]), l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
    const at = (i, k) => { const o = outline[i % N], [d, z] = profile[k]; return [o[0] - o[2] * d, o[1] - o[3] * d, z]; }, no = (i, k) => { const o = outline[i % N], [x, z] = nor[k]; return [o[2] * x, o[3] * x, z]; };
    for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < N; i++) for (const [a, b] of [[i, k], [i + 1, k + 1], [i + 1, k], [i, k], [i, k + 1], [i + 1, k + 1]]) this.put(at(a, b), no(a, b), c, mat);
    return this;
  }
  /** Face plane qui ferme un contour. */
  cap(outline, inset, z, dir, color, mat) {
    const c = rgb(color), N = outline.length, [mx, my] = centroid(outline), n = [0, 0, dir], at = i => { const o = outline[i % N]; return [o[0] - o[2] * inset, o[1] - o[3] * inset, z]; };
    for (let i = 0; i < N; i++) { this.put([mx, my, z], n, c, mat); this.put(at(i), n, c, mat); this.put(at(i + 1), n, c, mat); }
    return this;
  }
  /** Pastille ou bouton posé sur une face, en saillie de z0 à z1. */
  boss(x, y, outline, z0, z1, color, mat, top = color, topMat = mat, bevel = 0.012) {
    const o = outline.map(([a, b, c, d]) => [a + x, b + y, c, d]), s = Math.sign(z1 - z0), profile = [[bevel, z1], [bevel * 0.3, z1 - s * bevel * 0.3], [0, z1 - s * bevel], [0, z0]];
    const before = this.v.length; this.sweep(o, profile, color, mat);
    if (s < 0) for (let i = before + 5; i < this.v.length; i += 10) this.v[i] = -Math.abs(this.v[i]);
    return this.cap(o, bevel, z1, s, top, topMat);
  }
  done() { return new Float32Array(this.v); }
}

export function buildPhone() {
  const m = new Mesh(), {body, tall, corner, deep} = PHONE, o = roundRect(body, tall, corner), z = deep / 2, metal = '#b9b5ad';
  // Cadre et dalles partagent la même arête : aucun jour, aucune facette plus fine qu'un pixel.
  m.sweep(o, [[0.046, z - 0.001], [0.028, z - 0.006], [0.012, z - 0.018], [0.003, z - 0.034], [0, z - 0.055], [0, -z + 0.055], [0.003, -z + 0.034], [0.012, -z + 0.018], [0.028, -z + 0.006], [0.046, -z + 0.001]], metal, 0);
  m.sweep(o, [[0.092, z + 0.004], [0.07, z + 0.003], [0.046, z - 0.001]], '#050606', 1).cap(o, 0.092, z + 0.004, 1, '#050606', 1);
  const back = '#2c3330', before = m.v.length; m.sweep(o, [[0.046, -z + 0.001], [0.07, -z - 0.003], [0.1, -z - 0.004]], back, 2);
  for (let i = before + 5; i < m.v.length; i += 10) m.v[i] = -Math.abs(m.v[i]);
  m.cap(o, 0.1, -z - 0.004, -1, back, 2);
  // Dos : bloc photo et trois objectifs.
  m.boss(0.46, tall / 2 - 0.62, roundRect(0.98, 0.98, 0.27, 14), -z, -z - 0.05, back, 2, '#262d2a', 2, 0.02);
  const disc = r => roundRect(r * 2, r * 2, r, 12, 2);
  for (const [x, y] of [[0.24, 0.4], [0.24, 0.84], [0.68, 0.62]]) m.boss(x, tall / 2 - y, disc(0.185), -z - 0.05, -z - 0.095, '#8f8c86', 0, '#050708', 3, 0.018);
  m.boss(0.7, tall / 2 - 0.3, disc(0.055), -z - 0.05, -z - 0.056, '#e9e4d6', 2, '#efe9da', 2, 0.004);
  // Boutons latéraux : profil très fin le long du chant.
  const side = (x, y, len) => { const c = rgb(metal), a = 0.045, h = len / 2, s = Math.sign(x), X = x + s * 0.016, face = [[X, y - h, a], [X, y + h, a], [X, y + h, -a], [X, y - h, -a]], q = (p, n) => { for (const i of [0, 1, 2, 0, 2, 3]) m.put(p[i], n, c, 0); };
    q(face, [s, 0, 0]); q([[x, y - h, a], [x, y + h, a], face[1], face[0]], [0, 0, 1]); q([[x, y - h, -a], [x, y + h, -a], face[2], face[3]], [0, 0, -1]); q([face[1], face[2], [x, y + h, -a], [x, y + h, a]], [0, 1, 0]); q([face[0], face[3], [x, y - h, -a], [x, y - h, a]], [0, -1, 0]); };
  side(body / 2, 0.62, 0.62); side(-body / 2, 0.98, 0.3); side(-body / 2, 0.52, 0.46); side(-body / 2, 1.42, 0.2);
  return m.done();
}

/** Écran : position (2) et coordonnées de l'image (2) ; les coins sont découpés dans le nuanceur. */
export const buildQuad = () => new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);

/** Pièce extrudée de la marque, dessus vers +z, épaisseur `deep`. */
export function buildTile(poly, {gap = 0.03, radius = 0.09, deep = 0.3, bevel = 0.042, color = '#dfe6df'} = {}) {
  const m = new Mesh(), o = roundPoly(poly, gap, radius), b = bevel;
  m.sweep(o, [[b, deep], [b * 0.5, deep - b * 0.13], [b * 0.13, deep - b * 0.5], [0, deep - b], [0, 0]], color, 4).cap(o, b, deep, 1, color, 4);
  return m.done();
}
