// Mise en scène du studio : pose de chaque objet et couleur de la lumière selon le défilement (logique pure).
// L'avancement p vaut 0 à l'ouverture, 1 à 7 devant les écrans de l'appli, 8 pour la marque.
const RAD = Math.PI / 180, TURN = 360;

// Écrans du récit, puis celui des téléphones de l'équipe. Blocs qui s'en soulèvent : [x0, y0, x1, y1, arrondi, hauteur], en points d'iPhone (402 × 874).
export const SCREENS = [
  {media: 'video-saisie', video: true, cuts: []},
  {media: 'facturation', cuts: [[16.3, 473, 385.7, 639.5, 20, 0.5], [16.3, 360.5, 133.8, 458.5, 16, 0.75], [142.3, 360.5, 259.7, 458.5, 16, 0.9], [268, 360.5, 385.7, 458.5, 16, 1]]},
  {media: 'registre', cuts: [[16.3, 188, 385.7, 590.5, 20, 0.7]]},
  {media: 'troupeau', cuts: [[20.5, 400.5, 381.5, 497, 20, 0.95], [20.5, 507, 381.5, 603.5, 20, 0.7], [20.5, 614, 381.5, 689.5, 20, 0.45]]},
  {media: 'video-carte', video: true, cuts: []},
  {media: 'planning', cuts: [[20.5, 280, 381.5, 415, 20, 0.45], [20.5, 424.5, 381.5, 544, 20, 0.7], [20.5, 553, 381.5, 657, 20, 0.95]]},
  {media: 'fiche', cuts: []},
  {media: 'planning-equipe', cuts: []}
];
export const TEAM = SCREENS.length - 1;

// Pose du téléphone : [x, y, z, bascule, cap, roulis, taille] (angles en degrés), blocs détachés, mois de la lumière (0 = octobre).
export const STEPS = [
  {id: 'ouverture', month: 0, pose: [0.1, -0.3, 0, -5, -27, 5, 0.92], out: 0, level: 1},
  {id: 'octobre', month: 0, pose: [0, 0, 0, 5, 27, -3, 0.98], out: 0, level: 0.5},
  {id: 'janvier', month: 3, pose: [0.1, 0.02, -0.2, 6, TURN - 34, 3, 0.96], out: 1, level: 0.46},
  {id: 'avril', month: 6, pose: [0.05, 0.12, -0.2, -36, TURN + 12, 15, 1], out: 0.9, level: 0.46},
  {id: 'mai', month: 7, pose: [-0.05, 0, 0.2, 7, TURN + 31, -4, 0.98], out: 1, level: 0.46},
  {id: 'juillet', month: 9, pose: [0, 0, 0, 3, TURN - 20, 2, 1], out: 0, level: 0.48},
  {id: 'aout', month: 10, pose: [0, 0, 0.3, 2, TURN * 2 - 4, 0, 0.9], out: 0.6, level: 0.36, dark: 1, trio: 1},
  {id: 'septembre', month: 11, pose: [0.05, 0, 0, 6, TURN * 2 - 30, 4, 0.97], out: 1, level: 0.46},
  {id: 'final', month: 4, pose: [0, -7, -1, 0, TURN * 2, 0, 0.9], out: 0, level: 0.5, mark: 1}
];

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = t => t * t * (3 - 2 * t);
export const mix = (a, b, t) => a + (b - a) * t;

/** État du studio pour l'avancement p ; `local` (0 à 1) est la position dans le palier, pour un mouvement lent continu. */
export function direct(p, {wide = true, local = 0.5} = {}) {
  const i = Math.min(STEPS.length - 1, Math.floor(p)), j = Math.min(STEPS.length - 1, i + 1), f = clamp(p - i), t = smooth(f), a = STEPS[i], b = STEPS[j], val = key => mix(a[key] || 0, b[key] || 0, t);
  const pose = a.pose.map((v, k) => mix(v, b.pose[k], t));
  // À l'ouverture, l'écran montre déjà l'accueil ; dérive lente pendant la lecture, liée au défilement.
  if (i > 0 || f > 0) { pose[4] += (local - 0.5) * 13; pose[3] += (local - 0.5) * 3; }
  // Les blocs se referment avant de tourner et ne se rouvrent qu'une fois l'écran suivant en place.
  const out = f === 0 ? a.out * smooth(clamp(0.35 + local * 1.5)) : f < 0.5 ? a.out * smooth(clamp(1 - f * 3.4)) : b.out * 0.35 * smooth(clamp((f - 0.72) / 0.28));
  const screen = clamp(p - 1, 0, TEAM - 1), base = Math.floor(screen), swap = smooth(clamp((screen - base - 0.34) / 0.34));
  return {
    pose: pose.map((v, k) => (k > 2 && k < 6 ? v * RAD : v)), out, screen: [base, Math.min(TEAM - 1, base + 1), swap], month: val('month'), level: val('level'), dark: val('dark'), trio: val('trio'), mark: val('mark'), team: TEAM, spread: wide ? 2.12 : 1.2,
    scale: wide ? 1 : 0.66, dx: wide ? 0.215 : 0, dy: wide ? 0.005 : -0.17, front: f > 0.45 ? smooth((f - 0.45) / 0.55) : 1
  };
}
