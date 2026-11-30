// Refonte Troupeau (maquette troupeau.png) : fonctions pures d'affichage, sans DOM.
// Accueil : tuile « Maintenant » (style Plein champ), « À venir » replié à 2 lignes, « Autres outils ».
// Fiche animal : identité en tête, tuile « Prochain événement », trois chiffres, détails repliés.

// Repli d'une liste : on montre les `shown` premiers, le reste est compté (« + N autre(s) »).
export function foldRows(items = [], shown = 2) {
  const list = Array.isArray(items) ? items : [];
  const n = Math.max(0, Math.floor(Number(shown) || 0));
  return {visible: list.slice(0, n), hidden: Math.max(0, list.length - n)};
}

// Style Plein champ : le premier événement passe dans la tuile « Maintenant », la liste garde le reste.
// Style Terroir épuré + : pas de tuile, la liste est complète.
export function splitUpcoming(upcoming = [], {champ = false} = {}) {
  const list = Array.isArray(upcoming) ? upcoming : [];
  if (!champ || !list.length) return {now: null, rest: list};
  return {now: list[0], rest: list.slice(1)};
}

// Lignes de la fiche animal : identité visible en tête, le reste replié dans « Détails ».
export const IDENTITY_LABELS = ['Numéro national', 'Sexe', 'Race', 'Naissance', 'Lot actuel', 'Dernière pesée'];
export function splitIdentity(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const identity = IDENTITY_LABELS.map(label => list.find(([k]) => k === label)).filter(Boolean);
  const folded = list.filter(([k]) => !IDENTITY_LABELS.includes(k));
  return {identity, folded};
}

// Trois chiffres de tête : poids de la dernière pesée, gain moyen quotidien, nombre de veaux nés.
// Une valeur absente s'affiche « — » (jamais 0 inventé).
const num = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
export function animalMetrics({weightKg = null, weightDate = '', gain = null, calves = 0} = {}) {
  const w = num(weightKg), g = num(gain), c = num(calves) ?? 0;
  const gainText = g === null ? '—' : `${g > 0 ? '+' : ''}${String(g).replace('.', ',')}`;
  return [
    {value: w === null ? '—' : String(w), unit: 'kg', label: w === null ? 'pas de pesée' : `pesée ${weightDate ? weightDate.slice(8, 10) + '/' + weightDate.slice(5, 7) : ''}`.trim()},
    {value: gainText, unit: 'kg/j', label: 'GMQ'},
    {value: String(c), unit: '', label: c > 1 ? 'veaux nés' : 'veau né'}
  ];
}
