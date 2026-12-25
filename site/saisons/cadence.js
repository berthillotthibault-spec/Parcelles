// Cadence : la finesse que la machine tient, mesurée sur ses propres images. En trajet, une image en retard se voit plus qu'un pixel
// un peu gros ; à l'arrêt, c'est l'inverse. Deux réglages indépendants, un pour chaque cas (logique pure).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const middle = list => [...list].sort((u, v) => u - v)[list.length >> 1];
const LOT = 12;

/** Rythme de l'écran, en millisecondes par image : mesuré sur les images presque gratuites, quand la page est au repos. */
export function pulse() {
  let list = [], beat = 1000 / 60;
  return {
    get beat() { return beat; },
    tick(gap) { if (gap > 3 && gap < 60) list.push(gap); if (list.length >= 24) { beat = clamp(middle(list), 4, 34); list = []; } }
  };
}

/**
 * Finesse entre `floor` et 1. `late` : une image est en retard au-delà de tant de fois le rythme de l'écran. Un tiers d'images en retard sur
 * douze, et la finesse baisse d'un cran ; un trajet sans retard la remonte, sans revenir là où elle a déjà peiné. Si baisser ne change rien,
 * le frein est ailleurs (processeur, économie d'énergie) : la finesse revient et n'y touche plus.
 */
export function governor({floor = 0.55, start = 1, late = 1.45} = {}) {
  let value = start, list = [], top = 1, clean = true, past = 0, vain = 0;
  return {
    get value() { return value; },
    /** Image dessinée, `gap` millisecondes après la précédente. */
    feed(gap, beat) {
      if (vain > 1 || gap > 400) return value;
      list.push(gap);
      if (list.length < LOT) return value;
      const mean = list.reduce((s, g) => s + g, 0) / LOT, slow = list.filter(g => g > beat * late).length, least = beat < 13 ? Math.max(floor, 0.7) : floor;
      list = [];
      if (past) { vain = mean > past * 0.93 ? vain + 1 : 0; past = 0; if (vain > 1) { value = start; return value; } }
      if (slow) clean = false;
      if (slow > LOT / 3 && value > least) { past = mean; top = value * 0.92; value = Math.max(least, value * 0.84); }
      return value;
    },
    /** Fin d'un trajet : s'il a coulé sans retard, le suivant sera un peu plus fin. */
    rest() { if (clean && vain < 2) value = Math.min(top, value * 1.08); clean = true; list = []; past = 0; },
    /** Mesure interrompue (onglet caché, fenêtre changée). */
    drop() { list = []; past = 0; }
  };
}
