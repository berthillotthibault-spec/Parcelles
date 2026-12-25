// Volumes de la scène, calculés par le code : iPhone 18 Pro et marque (sans DOM).
// Sommet : position (3), normale (3), couleur (3), matière (1).
// Matières : 0 aluminium, 1 verre noir, 2 dos en verre satiné, 3 objectif (la couleur porte la place dans la lentille), 4 émail, 5 joint sombre, 6 flash.
import {centroid} from './annee.js';

// Cotes de l'iPhone 18 Pro : châssis 71,9 × 150 × 8,75 mm, écran de 1206 × 2622 pixels à 460 ppp (402 × 874 points). Écran large de 2 unités.
export const MM = 2 / (1206 / 460 * 25.4);
export const PHONE = {w: 2, h: 2 * 2622 / 1206, body: 71.9 * MM, tall: 150 * MM, deep: 8.75 * MM, points: [402, 874], corner: 83.7, curve: 2.83};
const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);

/** Contour à coins adoucis (superellipse d'exposant e), avec ses normales ; `low` : rayon des coins du bas. */
export function roundRect(w, h, r, n = 22, e = 2.35, low = r) {
  const out = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) {
    const R = sy > 0 ? r : low, t = (from % 2 ? 1 - i / n : i / n) * Math.PI / 2, c = Math.max(0, Math.cos(t)), s = Math.max(0, Math.sin(t)), x = c ** (2 / e), y = s ** (2 / e), nx = c ** (2 - 2 / e), ny = s ** (2 - 2 / e), l = Math.hypot(nx, ny) || 1;
    out.push([sx * (w / 2 - R + x * R), sy * (h / 2 - R + y * R), sx * nx / l, sy * ny / l]);
  }
  return out;
}
/** Contour parallèle, à la distance d vers l'extérieur. */
export const offset = (outline, d) => outline.map(([x, y, nx, ny]) => [x + nx * d, y + ny * d, nx, ny]);
const moved = (outline, dx, dy) => outline.map(([x, y, nx, ny]) => [x + dx, y + dy, nx, ny]);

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
/** Quart d'ellipse d'un profil, de (d0, z0) à (d1, z1) ; `first` : la courbe part à plat (vrai) ou d'aplomb (faux). */
const arc = (d0, z0, d1, z1, first, n = 9) => Array.from({length: n + 1}, (_, i) => { const t = i / n * Math.PI / 2, a = Math.sin(t), b = 1 - Math.cos(t); return [d0 + (d1 - d0) * (first ? a : b), z0 + (z1 - z0) * (first ? b : a)]; });

export class Mesh {
  constructor() { this.v = []; this.place = null; }
  put(p, n, c, m) { if (this.place) { p = this.place(p, true); n = this.place(n, false); } this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); }
  /** Volume tourné autour d'un contour : `profile` = [retrait, z], parcouru de l'avant vers l'arrière (ou du creux vers le bord) pour des normales sortantes. */
  sweep(outline, profile, color, mat) {
    const c = typeof color === 'string' ? rgb(color) : color, N = outline.length, nor = profile.map((q, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], x = -(b[1] - a[1]), z = -(b[0] - a[0]), l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
    const at = (i, k) => { const o = outline[i % N], [d, z] = profile[k]; return [o[0] - o[2] * d, o[1] - o[3] * d, z]; }, no = (i, k) => { const o = outline[i % N], [x, z] = nor[k]; return [o[2] * x, o[3] * x, z]; };
    for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < N; i++) for (const [a, b] of [[i, k], [i + 1, k + 1], [i + 1, k], [i, k], [i, k + 1], [i + 1, k + 1]]) this.put(at(a, b), no(a, b), c, mat);
    return this;
  }
  /** Face plane qui ferme un contour ; `local` : la couleur porte la place du sommet dans la face (lentilles). */
  cap(outline, inset, z, dir, color, mat, local = false) {
    const c = typeof color === 'string' ? rgb(color) : color, N = outline.length, [mx, my] = centroid(outline), n = [0, 0, dir], at = i => { const o = outline[i % N]; return [o[0] - o[2] * inset, o[1] - o[3] * inset, z]; }, tint = i => (local ? [outline[i % N][2], outline[i % N][3], 1] : c);
    for (let i = 0; i < N; i++) { this.put([mx, my, z], n, local ? [0, 0, 1] : c, mat); this.put(at(i), n, tint(i), mat); this.put(at(i + 1), n, tint(i + 1), mat); }
    return this;
  }
  done() { return new Float32Array(this.v); }
}

export function buildPhone() {
  const m = new Mesh(), {w, h, body, tall, deep, points, corner, curve} = PHONE, z = deep / 2, metal = '#e2e3e3', black = '#040505', joint = '#0a0b0b';
  // Tous les contours sont parallèles au bord de l'écran : la bordure noire et le cadre gardent la même largeur dans les coins.
  const screen = roundRect(w, h, corner / points[0] * w, 30, curve), OUT = (body - w) / 2, edge = offset(screen, OUT), frame = 1.3 * MM;
  m.sweep(edge, [[OUT + 0.03, z], [frame + 0.008, z], [frame + 0.003, z - 0.001], [frame, z - 0.005]], black, 1).cap(edge, OUT + 0.03, z - 0.0005, 1, black, 1);
  m.sweep(edge, [[frame, z - 0.005], [frame, z - 0.012], [frame - 0.004, z - 0.012]], joint, 5);
  m.sweep(edge, [[frame - 0.004, z - 0.012], [frame - 0.004, z - 0.004], ...arc(frame - 0.007, z - 0.0008, 0, z - 1.25 * MM, true, 10)], metal, 0);
  m.sweep(edge, [[0, z - 1.25 * MM], ...arc(0, -z + 2.1 * MM, 2.1 * MM, -z, false, 12)], metal, 0).cap(edge, 2.1 * MM, -z, -1, metal, 0);

  // Dos : panneau de verre satiné, puis plateau photo pris dans la masse.
  const low = 44.8 * MM, side = 3.1 * MM, top = tall / 2 - low - 1.7 * MM, foot = -tall / 2 + side, panel = moved(roundRect(body - side * 2, top - foot, 0.2, 16, 2.4, 0.3), 0, (top + foot) / 2);
  m.sweep(panel, [[0, -z], [0, -z - 0.0008], [0.006, -z - 0.0008]], '#5d6060', 5).sweep(panel, [[0.005, -z - 0.0008], [0.007, -z - 0.0035], [0.013, -z - 0.0045]], '#e4e6e6', 2).cap(panel, 0.013, -z - 0.0045, -1, '#e4e6e6', 2);
  const rise = 1.95 * MM, inset = 1.1 * MM, plate = moved(roundRect(body - inset * 2, low - inset, 0.36, 24, 2.6, 0.31), 0, tall / 2 - inset - (low - inset) / 2), zp = -z - rise;
  m.sweep(plate, [[-0.02, -z + 0.012], ...arc(-0.004, -z - 0.002, 0.012, -z - rise * 0.45, true, 4), ...arc(0.014, -z - rise * 0.5, 0.062, zp, false, 9)], metal, 0).cap(plate, 0.062, zp, -1, metal, 0);
  const disc = (x, y, r, n = 18) => moved(roundRect(r * 2, r * 2, r, n, 2), x * MM, (75 - y) * MM);
  for (const [x, y] of [[22, 14.5], [22, 33.8], [2.7, 24.2]]) {
    const ring = disc(x, y, 8.75 * MM), zr = zp - 1.75 * MM;
    m.sweep(ring, [[-0.004, zp], [0, zp - 0.003], ...arc(0, zr + 0.016, 0.016, zr, false, 6), [0.032, zr], ...arc(0.032, zr, 0.037, zr + 0.006, true, 3)], '#d9dadb', 0);
    m.cap(ring, 0.037, zr + 0.006, -1, black, 3, true);
  }
  m.sweep(disc(-22.7, 13.9, 3.1 * MM), [[0, zp], [0.004, zp - 0.002], [0.012, zp - 0.002]], '#c9cacb', 0).cap(disc(-22.7, 13.9, 3.1 * MM), 0.012, zp - 0.002, -1, '#f4efe2', 6, true);
  m.cap(disc(-22.2, 33.8, 3 * MM), 0, zp - 0.001, -1, black, 3, true).cap(disc(-22.5, 24, 0.75 * MM, 6), 0, zp - 0.001, -1, joint, 5);

  // Boutons : pastilles bombées dans un joint sombre. À gauche Action et volume ; à droite marche et commande de l'appareil photo, à fleur.
  for (const [s, y, long, high] of [[-1, 34.5, 7, 0.42], [-1, 48.5, 11.2, 0.42], [-1, 62.7, 11.2, 0.42], [1, 55.9, 18, 0.42], [1, 96, 18.6, 0.05]]) {
    const wide = 3.1 * MM, tip = high * MM, bevel = Math.min(0.011, tip * 0.95), pill = roundRect(long * MM, wide, wide / 2, 9, 2);
    m.place = (p, spot) => [s * ((spot ? body / 2 : 0) + p[2]), (spot ? (75 - y) * MM : 0) + p[0], p[1]];
    m.cap(offset(pill, 0.0055), 0, 0.0007, 1, joint, 5).sweep(pill, [...arc(bevel, tip, 0, tip - bevel, true, 5), [0, 0]], metal, 0).cap(pill, bevel, tip, 1, high < 0.1 ? '#b9bcbd' : metal, high < 0.1 ? 2 : 0);
    m.place = null;
  }
  return m.done();
}

/** Boîte centrée, position seule : l'encombrement d'un téléphone. */
export function buildBox(w, h, d) {
  const out = [], half = [w / 2, h / 2, d / 2];
  for (const k of [0, 1, 2]) for (const s of [-1, 1]) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[k] = s * half[k]; p[(k + 1) % 3] = u * half[(k + 1) % 3]; p[(k + 2) % 3] = v * half[(k + 2) % 3]; out.push(...p); }
  return new Float32Array(out);
}

/** Écran : position (2) ; l'image et les coins sont traités dans le nuanceur. */
export const buildQuad = () => new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);

/** Pièce extrudée de la marque, dessus vers +z, épaisseur `deep`. */
export function buildTile(poly, {gap = 0.03, radius = 0.09, deep = 0.3, bevel = 0.042, color = '#dfe6df'} = {}) {
  const m = new Mesh(), o = roundPoly(poly, gap, radius);
  return m.sweep(o, [...arc(bevel, deep, 0, deep - bevel, true, 7), [0, 0]], color, 4).cap(o, bevel, deep, 1, color, 4).done();
}

/** Socle de la marque : le carré adouci de l'icône de l'appli, en volume. */
export function buildSlab(size, deep, color = '#f7f5f0') {
  const m = new Mesh(), o = roundRect(size, size, size * 0.31, 30, 2.9);
  return m.sweep(o, [...arc(0.075, deep, 0, deep - 0.075, true, 9), ...arc(0, 0.05, 0.05, 0, false, 6)], color, 4).cap(o, 0.075, deep, 1, color, 4).cap(o, 0.05, 0, -1, color, 4).done();
}
