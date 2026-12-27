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
  {media: 'planning', cuts: [[20.5, 206.5, 381.5, 344.5, 20, 0.45], [20.5, 353.5, 381.5, 475.5, 20, 0.7], [20.5, 484.5, 381.5, 590.5, 20, 0.95]]},
  {media: 'fiche', cuts: []},
  {media: 'planning-equipe', cuts: []},
  {media: 'telephone', cuts: []}
];
export const HOME = SCREENS.length - 1, TEAM = HOME - 1;

// L'air de chaque saison, en grains de lumière. fall : [vitesse de côté, vitesse de haut en bas, balancement, taille] (unités de scène par
// seconde) ; grain : [éclat, durée de pose, netteté du bord, clignotement] ; share : part des grains montrée.
export const AIR = {
  semis: {fall: [0.09, 0.035, 0.12, 0.0085], grain: [0.6, 0, 0.05, 0], share: 0.6},
  neige: {fall: [-0.13, -0.4, 0.2, 0.02], grain: [0.85, 0, 0.2, 0], share: 1},
  giboulee: {fall: [-0.7, -6.2, 0, 0.0052], grain: [3.4, 0.03, 0, 0], share: 0.75},
  pollen: {fall: [0.1, 0.09, 0.3, 0.0125], grain: [0.7, 0, 0.1, 0], share: 0.55},
  paille: {fall: [0.36, 0.1, 0.16, 0.0088], grain: [0.75, 0, 0.05, 0], share: 1},
  lucioles: {fall: [0.02, 0.015, 0.1, 0.0085], grain: [1, 0, 0, 1], share: 0.7}
};

// Chaque étape a son cadrage et sa lumière.
//   pose : [x, y, z, bascule, cap, roulis, taille] (angles en degrés) ; dx : décalage du téléphone, en part de largeur ;
//   coin : où se tient le texte (bg, bd, hg : bas gauche, bas droite, haut gauche) ; out : blocs détachés de l'écran ;
//   month : mois de la lumière (0 = octobre) ; soie : [échelle, angle, place, éclat] du drapé derrière le verre ;
//   air : ce qui flotte devant le mur ; astre : [x, y, rayon, force], soleil bas l'hiver et haut l'été, lune en août ; tall : ce qui change en portrait.
export const STEPS = [
  {id: 'ouverture', month: 0, air: AIR.semis, pose: [0.1, -0.34, 0, -5, -27, 5, 0.98], dx: 0.215, coin: 'hg', out: 0, level: 1, soie: [1, 0, 0, 1], astre: [0.8, 0.3, 0.2, 0], tall: {pose: [0.42, 0, 0, -5, -24, 5, 1], grow: 1.5}},
  {id: 'octobre', month: 0, air: AIR.semis, pose: [0, -0.06, 0, 5, 25, -3, 1.04], dx: 0.215, coin: 'bg', out: 0, level: 0.5, soie: [1, 0, 0, 1], astre: [0.93, 0.36, 0.2, 0.9], tall: {pose: [0, 0, 0, 5, 20, -3, 1.02]}},
  {id: 'janvier', month: 3, air: AIR.neige, pose: [0, 0, 0, 6, TURN + 30, -4, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.46, soie: [0.72, 0.55, 3, 0.95], astre: [0.43, 0.36, 0.13, 1], tall: {pose: [0.05, 0, -0.1, 6, TURN - 30, 3, 0.98]}},
  {id: 'avril', month: 6, air: AIR.giboulee, pose: [0.1, -0.12, 0, -50, TURN + 10, 24, 1.32], dx: 0.16, coin: 'hg', out: 1, level: 0.48, soie: [1.2, -0.7, 6, 1], astre: [0.6, 0.66, 0.2, 0.55], tall: {pose: [0.05, 0.05, 0, -34, TURN + 12, 15, 1.02]}},
  {id: 'mai', month: 7, air: AIR.pollen, pose: [0, 0, 0, 7, TURN + 27, -3, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.46, soie: [1.4, 0.95, 9, 1], astre: [0.45, 0.67, 0.2, 0.8], tall: {pose: [0, 0, 0, 7, TURN + 27, -4, 1]}},
  {id: 'juillet', month: 9, air: AIR.paille, pose: [0, -0.56, 0, 2, TURN - 15, 2, 1.34], dx: 0.215, coin: 'bg', out: 0, level: 0.5, soie: [0.78, -0.3, 12, 1.1], astre: [0.36, 0.685, 0.205, 1], tall: {pose: [0, 0, 0, 3, TURN - 16, 2, 1.02], grow: 1.42}},
  {id: 'aout', month: 10, air: AIR.lucioles, pose: [0, 0, 0.3, 2, TURN * 2 - 4, 0, 0.92], dx: 0.215, coin: 'bg', out: 0.6, level: 0.4, dark: 1, trio: 1, soie: [1, 1.5, 15, 0.9], astre: [0.44, 0.83, 0.055, 1.5]},
  {id: 'septembre', month: 11, air: AIR.semis, pose: [0, 0, 0, 6, TURN * 2 + 28, -4, 1.06], dx: -0.2, coin: 'bd', out: 1, level: 0.48, soie: [0.9, 0.35, 18, 1], astre: [0.43, 0.63, 0.2, 0.85], tall: {pose: [0.05, 0, 0, 6, TURN * 2 - 28, 4, 1]}},
  {id: 'final', month: 0, air: AIR.semis, pose: [0, -2.12, 0, -4, TURN * 2 - 13, 2, 1.22], dx: 0, coin: 'hg', out: 0, level: 1, mark: 1, soie: [1, 0, 21, 1], astre: [0.5, 0.1, 0.3, 0], tall: {pose: [0, -1.15, 0, -3, TURN * 2 - 12, 2, 0.92]}}
];
const COINS = {bg: [1, 0, 0], bd: [0, 1, 0], hg: [0, 0, 1]};

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = t => t * t * (3 - 2 * t);
export const mix = (a, b, t) => a + (b - a) * t;

/**
 * Finesse du dessin, en pixels par point CSS : `out`, la toile, toujours au pixel près de l'écran ; `inner`, le studio lui-même.
 * Écran ordinaire : plus fin que lui, puis réduit (anticrénelage) ; écran très dense : autant de pixels que lui.
 * Une machine qui peine dessine moins fin pendant les trajets seulement (cadence.js) : rien n'est réalloué, l'arrivée est nette.
 */
export function finesse({width, height, dpr = 1}) {
  const area = Math.max(1, width * height), small = Math.min(width, height) < 600, out = Math.min(Math.max(1, dpr), 3, Math.max(1, Math.sqrt(9e6 / area))), over = out < 1.5 ? 1.4 : out < 2 ? 1.2 : 1;
  return {out, inner: Math.min(out * over, Math.sqrt((small ? 3e6 : 5.6e6) / area))};
}

/**
 * Trajet en cours : les deux étapes qu'il relie et la part parcourue, [i, j, f]. D'ordinaire deux voisines ; un lien qui saute des
 * chapitres (`trip`) va droit de l'un à l'autre, sans feuilleter ceux qu'il passe.
 */
export function leg(p, trip = null) {
  if (trip) { const i = Math.min(...trip), j = Math.max(...trip); if (j > i && p >= i && p <= j) return [i, j, (p - i) / (j - i)]; }
  const i = Math.min(STEPS.length - 2, Math.max(0, Math.floor(p)));
  return [i, i + 1, clamp(p - i)];
}

/**
 * Texte d'une étape pendant un trajet. `f` : part parcourue ; `leaving` : l'étape de départ (sinon celle d'arrivée) ; `k` : rang du bloc,
 * titre puis paragraphes. Il part tôt, vers le haut ; il n'arrive qu'une fois l'iPhone passé, d'en bas. Rend [présence, glissement].
 */
export function cue(f, leaving, k = 0) {
  const s = leaving ? 1 - clamp((f - 0.02) / (0.3 - Math.min(k, 3) * 0.04)) : clamp((f - 0.6 - Math.min(k, 3) * 0.045) / 0.26);
  return [smooth(s), (leaving ? -1 : 1) * (1 - s) ** 2];
}

/**
 * Poids de l'iPhone : un ressort le suit et traîne derrière lui ; l'écart le penche en route, puis le balance une fois ou deux à l'arrivée.
 * `add(but, dt)` rend cet écart, négatif quand le ressort est en retard vers la droite ou le haut. Il se reprend à tout instant.
 */
export function sway(speed = 7, damp = 0.4) {
  let at = null, pace = 0;
  return {
    add(goal, dt) {
      if (at === null || Math.abs(goal - at) > 12) { at = goal; pace = 0; }
      // Pas courts : le ressort reste juste même quand une image arrive en retard.
      for (let left = dt; left > 1e-5; left -= 0.008) { const h = Math.min(left, 0.008); pace += ((goal - at) * speed * speed - 2 * damp * speed * pace) * h; at += pace * h; }
      return at - goal;
    },
    still() { at = null; pace = 0; }
  };
}

/** Limite progressive : `v` plie en approchant de `most` au lieu de buter dessus, sans cassure de vitesse. */
export const yields = (v, most) => most * Math.tanh(v / most);

// Écran montré par une étape.
const screenOf = i => (i > TEAM ? HOME : Math.max(0, i - 1));

/**
 * État du studio pour l'avancement p ; `local` (0 à 1) est le temps passé à l'étape, pour un mouvement lent ; `open` (0 à 1), l'ouverture
 * des blocs ; `trip` : étapes reliées par un trajet direct. La lumière du mois n'est pas mélangée : les deux mois sont rendus (`month`,
 * `soie`, `astre` vont par deux) et le second gagne le mur cannelure après cannelure, derrière un front (`tide`) qui suit l'iPhone.
 */
export function direct(p, {wide = true, local = 0.5, open = smooth(clamp(0.35 + local * 1.5)), trip = null} = {}) {
  const [i, j, f] = leg(p, trip), a = STEPS[i], b = STEPS[j], t = mix(f, smooth(f), 0.6), val = key => mix(a[key] || 0, b[key] || 0, t);
  const place = s => (!wide && s.tall?.pose) || s.pose, blend = (u, v) => u.map((q, k) => mix(q, v[k], t)), from = place(a), to = [...place(b)];
  // Jamais plus d'un tour sur lui-même, même d'un bout à l'autre de l'année.
  while (to[4] - from[4] > 400) to[4] -= TURN;
  const pose = blend(from, to), arc = Math.sin(Math.PI * f), cross = wide ? b.dx - a.dx : 0;
  // En traversant l'écran, l'iPhone prend du recul, se penche et regarde où il va ; son inertie s'y ajoute (sway).
  pose[2] -= arc * (0.7 + 2.6 * Math.abs(cross)); pose[4] += arc * cross * 40; pose[5] -= arc * cross * 11;
  // Dérive lente pendant la lecture ; à l'ouverture il n'y en a pas, elle s'installe en route.
  const adrift = (i ? 1 : smooth(clamp(f / 0.4))) * (local - 0.5);
  pose[4] += adrift * 13; pose[3] += adrift * 3;
  // Les blocs se referment avant de tourner et ne se rouvrent qu'une fois l'écran suivant en place.
  const out = open * (f < 0.5 ? a.out * smooth(clamp(1 - f * 3.4)) : b.out * smooth(clamp((f - 0.72) / 0.28)));
  // En portrait, le texte est en haut et le téléphone en bas : l'astre se rapproche de lui.
  const sky = ({astre: s}) => (wide ? s : [0.5 + (s[0] - 0.5) * 0.7, 0.1 + s[1] * 0.42, s[2] * 0.62, s[3]]);
  // Arrivé, il ne reste qu'un mois.
  const now = f < 1 ? a : b;
  return {
    leg: [i, j, f], at: f < 0.5 ? i + f : j - 1 + f, turn: t,
    pose: pose.map((v, k) => (k > 2 && k < 6 ? v * RAD : v)), out, screen: [screenOf(i), screenOf(j), smooth(clamp((f - 0.42) / 0.16))], month: [now.month, b.month], level: val('level'), dark: val('dark'), trio: val('trio'), mark: val('mark'), team: TEAM, spread: wide ? 2.12 : 1.2,
    coin: blend(COINS[a.coin], COINS[b.coin]), soie: [now.soie, b.soie], astre: [sky(now), sky(b)], air: [now.air, b.air], tide: [mix(-0.16, 1.16, smooth(clamp((f - 0.1) / 0.78))), cross < 0 ? -1 : 1], grow: wide ? 1 : mix(a.tall?.grow || 1, b.tall?.grow || 1, t),
    scale: wide ? 1 : 0.66, dx: wide ? val('dx') : 0, dy: wide ? 0.005 : -0.17, front: f > 0.5 ? smooth((f - 0.5) / 0.5) : 1
  };
}
