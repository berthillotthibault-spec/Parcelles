// Refonte Facturation (écran Suivi) : logique pure, sans DOM.
// Les rubriques « Tout le reste » sont repliées et comptent leurs lignes (maquette : « Exports comptables · 3 »).

export const SUIVI_RUBRIQUES = Object.freeze([
  {key: 'chiffres', label: 'Chiffres détaillés'},
  {key: 'exports', label: 'Exports comptables'},
  {key: 'controles', label: 'Contrôles'}
]);

// Nombre d'éléments d'une rubrique : valeur entière positive, 0 sinon (jamais NaN).
export function rubriqueCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Rubriques repliées avec leur compte, dans l'ordre fixe de la maquette.
// counts : {chiffres, exports, controles} (nombre de blocs ou de lignes contenus).
export function rubriquesRepliees(counts = {}) {
  return SUIVI_RUBRIQUES.map(r => ({key: r.key, label: r.label, count: rubriqueCount(counts[r.key])}));
}

// Titre du résumé replié : « Exports comptables · 3 ».
export function rubriqueTitre(rubrique) {
  return `${rubrique.label} · ${rubrique.count}`;
}

// Libellé « n rubriques » de l'en-tête « TOUT LE RESTE ».
export function rubriquesLabel(rubriques) {
  const n = rubriques.length;
  return `${n} rubrique${n > 1 ? 's' : ''}`;
}
