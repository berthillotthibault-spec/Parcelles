// Constantes de l'année et de la marque : données pures, contrôlées par test-site-saisons.mjs.
/** Marque de l'appli (parcelles.svg) : trois parcelles dans un carré de 512. */
export const MARK = [
  {color: '#286a4a', poly: [[86, 112], [262, 96], [244, 286], [110, 304]]},
  {color: '#4f8f69', poly: [[292, 84], [420, 132], [438, 330], [300, 306]]},
  {color: '#8fb89b', poly: [[140, 332], [262, 318], [270, 420], [168, 438]]}
];

export function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length]; s += ax * by - bx * ay; }
  return Math.abs(s) / 2;
}
export const centroid = poly => {
  let x = 0, y = 0, w = 0;
  for (let i = 1; i + 1 < poly.length; i++) { const a = area([poly[0], poly[i], poly[i + 1]]); x += a * (poly[0][0] + poly[i][0] + poly[i + 1][0]) / 3; y += a * (poly[0][1] + poly[i][1] + poly[i + 1][1]) / 3; w += a; }
  return [x / w, y / w];
};
/** Lumière de chaque mois, d'octobre à septembre : ombre, teinte, éclat. */
export const LIGHT = [
  ['#140a06', '#8f4a26', '#ffd9b0'], ['#100d0b', '#5e4f44', '#e6dace'], ['#090e14', '#3d5061', '#dbe6ef'], ['#0a1119', '#64809c', '#f7fbff'],
  ['#0a1211', '#4a6d66', '#dcece5'], ['#091410', '#3b6a49', '#d3e8c4'], ['#10120a', '#86803a', '#fbf2c0'], ['#08140d', '#33704a', '#cdebc2'],
  ['#0d150b', '#6c8446', '#eef0c0'], ['#171008', '#a87a3a', '#ffebc6'], ['#05070d', '#283c66', '#c3d0f2'], ['#140d08', '#855c3c', '#ffe0c2']
];

/** Durée du jour (heures) au milieu de chaque mois, d'octobre à septembre, à 46,3° N : hauteur des lamelles. */
export const DAY_HOURS = [10.8, 9.3, 8.6, 9, 10.3, 11.8, 13.5, 15, 15.8, 15.4, 14.1, 12.5];

/** Durée du jour calculée (déclinaison usuelle, réfraction comprise), pour vérifier DAY_HOURS. */
export function dayLength(dayOfYear, latitude) {
  const decl = 23.44 * Math.sin(2 * Math.PI * (dayOfYear - 81) / 365) * Math.PI / 180, phi = latitude * Math.PI / 180;
  const cosH = (Math.sin(-0.833 * Math.PI / 180) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  return 24 / Math.PI * Math.acos(Math.min(1, Math.max(-1, cosH)));
}
