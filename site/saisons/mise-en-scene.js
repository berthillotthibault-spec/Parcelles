// Mise en scène du studio : pose de chaque objet et couleur de la lumière selon le défilement (logique pure).
// L'avancement p vaut 0 à l'ouverture, 1 à 7 devant les écrans de l'appli, 8 pour la fin (l'icône se pose sur le téléphone).
const RAD = Math.PI / 180, TURN = 360;

// Écrans du récit, puis celui des téléphones de l'équipe et l'écran d'accueil de la fin. Blocs qui s'en soulèvent : [x0, y0, x1, y1, arrondi, hauteur], en points d'iPhone (402 × 874).
export const SCREENS = [
  {media: 'video-saisie', video: true, cuts: []},
  {media: 'facturation', cuts: [[16.3, 473, 385.7, 639.5, 20, 0.5], [16.3, 360.5, 133.8, 458.5, 16, 0.75], [142.3, 360.5, 259.7, 458.5, 16, 0.9], [268, 360.5, 385.7, 458.5, 16, 1]]},
  {media: 'registre', cuts: [[16.3, 188, 385.7, 590.5, 20, 0.7]]},
  {media: 'troupeau', cuts: [[20.5, 400.5, 381.5, 497, 20, 0.95], [20.5, 507, 381.5, 603.5, 20, 0.7], [20.5, 614, 381.5, 689.5, 20, 0.45]]},
  {media: 'video-carte', video: true, cuts: []},
  {media: 'planning', cuts: [[20.5, 280, 381.5, 415, 20, 0.45], [20.5, 424.5, 381.5, 544, 20, 0.7], [20.5, 553, 381.5, 657, 20, 0.95]]},
  {media: 'fiche', cuts: []},
  {media: 'planning-equipe', cuts: []},
  {media: 'telephone', cuts: []}
];
export const HOME = SCREENS.length - 1, TEAM = HOME - 1;

// Chaque étape a son cadrage et sa lumière.
//   pose : [x, y, z, bascule, cap, roulis, taille] (angles en degrés) ; dx : décalage du téléphone, en part de largeur ;
//   coin : où se tient le texte (bg, bd, hg : bas gauche, bas droite, haut gauche) ; out : blocs détachés de l'écran ;
//   month : mois de la lumière (0 = octobre) ; soie : [échelle, angle, place, éclat] du drapé derrière le verre ;
//   astre : [x, y, rayon, force], soleil bas l'hiver et haut l'été, lune en août ; tall : ce qui change en portrait.
export const STEPS = [
  {id: 'ouverture', month: 0, pose: [0.1, -0.34, 0, -5, -27, 5, 0.98], dx: 0.215, coin: 'hg', out: 0, level: 1, soie: [1, 0, 0, 1], astre: [0.8, 0.3, 0.2, 0], tall: {pose: [0.42, 0, 0, -5, -24, 5, 1], grow: 1.5}},
  {id: 'octobre', month: 0, pose: [0, -0.06, 0, 5, 25, -3, 1.04], dx: 0.215, coin: 'bg', out: 0, level: 0.5, soie: [1, 0, 0, 1], astre: [0.93, 0.36, 0.2, 0.9], tall: {pose: [0, 0, 0, 5, 20, -3, 1.02]}},
  {id: 'janvier', month: 3, pose: [0, 0, 0, 6, TURN + 30, -4, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.46, soie: [0.72, 0.55, 3, 0.95], astre: [0.43, 0.36, 0.13, 1], tall: {pose: [0.05, 0, -0.1, 6, TURN - 30, 3, 0.98]}},
  {id: 'avril', month: 6, pose: [0.1, -0.12, 0, -50, TURN + 10, 24, 1.32], dx: 0.16, coin: 'hg', out: 1, level: 0.48, soie: [1.2, -0.7, 6, 1], astre: [0.6, 0.66, 0.2, 0.55], tall: {pose: [0.05, 0.05, 0, -34, TURN + 12, 15, 1.02]}},
  {id: 'mai', month: 7, pose: [0, 0, 0, 7, TURN + 27, -3, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.46, soie: [1.4, 0.95, 9, 1], astre: [0.45, 0.67, 0.2, 0.8], tall: {pose: [0, 0, 0, 7, TURN + 27, -4, 1]}},
  {id: 'juillet', month: 9, pose: [0, -0.56, 0, 2, TURN - 15, 2, 1.34], dx: 0.215, coin: 'bg', out: 0, level: 0.5, soie: [0.78, -0.3, 12, 1.1], astre: [0.36, 0.685, 0.205, 1], tall: {pose: [0, 0, 0, 3, TURN - 16, 2, 1.02], grow: 1.42}},
  {id: 'aout', month: 10, pose: [0, 0, 0.3, 2, TURN * 2 - 4, 0, 0.92], dx: 0.215, coin: 'bg', out: 0.6, level: 0.4, dark: 1, trio: 1, soie: [1, 1.5, 15, 0.9], astre: [0.44, 0.83, 0.055, 1.5]},
  {id: 'septembre', month: 11, pose: [0, 0, 0, 6, TURN * 2 + 28, -4, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.48, soie: [0.9, 0.35, 18, 1], astre: [0.43, 0.63, 0.2, 0.85], tall: {pose: [0.05, 0, 0, 6, TURN * 2 - 28, 4, 1]}},
  {id: 'final', month: 0, pose: [0, -2.12, 0, -4, TURN * 2 - 13, 2, 1.22], dx: 0, coin: 'hg', out: 0, level: 1, mark: 1, soie: [1, 0, 21, 1], astre: [0.5, 0.1, 0.3, 0], tall: {pose: [0, -1.15, 0, -3, TURN * 2 - 12, 2, 0.92]}}
];
const COINS = {bg: [1, 0, 0], bd: [0, 1, 0], hg: [0, 0, 1]};

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = t => t * t * (3 - 2 * t);
export const mix = (a, b, t) => a + (b - a) * t;

/**
 * Finesse du dessin, en pixels par point CSS : `out`, la toile, toujours au pixel près de l'écran ; `inner`, le studio lui-même.
 * Écran ordinaire : plus fin que lui, puis réduit (anticrénelage) ; écran très dense : autant de pixels que lui.
 * `quality` (0 à 1) baisse si la machine peine, sans jamais descendre sous huit dixièmes de pixel par point.
 */
export function finesse({width, height, dpr = 1, quality = 1}) {
  const area = Math.max(1, width * height), small = Math.min(width, height) < 600, out = Math.min(Math.max(1, dpr), 3, Math.max(1, Math.sqrt(9e6 / area))), over = out < 1.5 ? 1.4 : out < 2 ? 1.2 : 1;
  const best = Math.min(out * over, Math.sqrt((small ? 3e6 : 5.6e6) / area));
  return {out, inner: Math.max(Math.min(best, 0.8), best * quality)};
}

/** État du studio pour l'avancement p ; `local` (0 à 1) est le temps passé à l'étape, pour un mouvement lent ; `open` (0 à 1), l'ouverture des blocs. */
export function direct(p, {wide = true, local = 0.5, open = smooth(clamp(0.35 + local * 1.5))} = {}) {
  const i = Math.min(STEPS.length - 1, Math.floor(p)), j = Math.min(STEPS.length - 1, i + 1), f = clamp(p - i), t = smooth(f), a = STEPS[i], b = STEPS[j], val = key => mix(a[key] || 0, b[key] || 0, t);
  const place = s => (!wide && s.tall?.pose) || s.pose, blend = (u, v) => u.map((q, k) => mix(q, v[k], t)), pose = blend(place(a), place(b));
  // Dérive lente pendant la lecture, liée au défilement.
  if (i > 0 || f > 0) { pose[4] += (local - 0.5) * 13; pose[3] += (local - 0.5) * 3; }
  // Les blocs se referment avant de tourner et ne se rouvrent qu'une fois l'écran suivant en place.
  const out = open * (f < 0.5 ? a.out * smooth(clamp(1 - f * 3.4)) : b.out * smooth(clamp((f - 0.72) / 0.28)));
  const screen = clamp(p - 1, 0, TEAM - 1), base = Math.floor(screen), swap = smooth(clamp((screen - base - 0.42) / 0.16));
  // En portrait, le texte est en haut et le téléphone en bas : l'astre se rapproche de lui.
  const sun = blend(a.astre, b.astre), sky = wide ? sun : [0.5 + (sun[0] - 0.5) * 0.7, 0.1 + sun[1] * 0.42, sun[2] * 0.62, sun[3]];
  return {
    pose: pose.map((v, k) => (k > 2 && k < 6 ? v * RAD : v)), out, screen: p > TEAM + 0.5 ? [HOME, HOME, 0] : [base, Math.min(TEAM - 1, base + 1), swap], month: val('month'), level: val('level'), dark: val('dark'), trio: val('trio'), mark: val('mark'), team: TEAM, spread: wide ? 2.12 : 1.2,
    coin: blend(COINS[a.coin], COINS[b.coin]), soie: blend(a.soie, b.soie), astre: sky, grow: wide ? 1 : mix(a.tall?.grow || 1, b.tall?.grow || 1, t),
    scale: wide ? 1 : 0.66, dx: wide ? val('dx') : 0, dy: wide ? 0.005 : -0.17, front: f > 0.45 ? smooth((f - 0.45) / 0.55) : 1
  };
}
