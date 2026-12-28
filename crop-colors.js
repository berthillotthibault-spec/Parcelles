// 10.61.1 — Couleur de chaque culture : une seule table pour la carte, les listes, l'assolement et les contours PAC.
// Les cultures courantes ont des teintes franchement différentes (écart mesuré par test-crop-colors.mjs, y compris
// pour un daltonien) ; les plus rares complètent. Première règle qui correspond : l'ordre compte.
import {normalize} from './utils.js';

export const CROP_COLORS = Object.freeze([
  ['Luzerne, trèfle', /luzerne|trefle|sainfoin|lotier/, '#00a79d'],
  ['Prairie temporaire', /prairie temp|temporaire|ray ?grass|dactyle|fetuque|fleole|rotation longue/, '#8ee04e'],
  ['Prairie', /prairie|pature|paturage|herbe|parcours|estive/, '#14803c'],
  ['Méteil', /meteil|melange/, '#8f8f1f'],
  ['Orge', /\borge\b|escourgeon/, '#8a4b14'],
  ['Triticale', /triticale/, '#e3c39a'],
  ['Sarrasin', /sarrasin|ble noir/, '#5b6b80'],
  ['Blé', /\bble\b|epeautre/, '#e8a200'],
  ['Maïs ensilage', /\bmais\b.*(ensil|fourrag|plante entiere)/, '#f07898'],
  ['Maïs', /\bmais\b/, '#f04e23'],
  ['Colza', /colza|navette|moutarde/, '#f5dd00'],
  ['Tournesol', /tournesol/, '#d6247f'],
  ['Soja', /soja/, '#6a3fc7'],
  ['Pois, féverole', /\bpois\b|feverole|\bfeve|lentille|lupin|haricot/, '#2f7fe6'],
  ['Avoine', /avoine/, '#c9a3f0'],
  ['Seigle', /seigle/, '#5b6b80'],
  ['Sorgho', /sorgho|millet/, '#8f1320'],
  ['Betterave', /betterave/, '#a21caf'],
  ['Pomme de terre', /pomme de terre|legume|maraich/, '#f9a8c9'],
  ['Lin, chanvre', /\blin\b|chanvre/, '#8fd0ff'],
  ['Vigne', /vigne|verger|fruit/, '#4a1259'],
  ['Couvert', /couvert|cipan|interculture/, '#0e5f73'],
  ['Jachère', /jachere|gel\b/, '#a3a3a3'],
  ['Sans culture', /^(sans|aucune?)\b/, '#78716c']
].map(Object.freeze));
// Autres libellés (cultures rares, clients, types de travaux) : couleur stable tirée du nom.
const FALLBACK = ['#2f7fe6', '#f04e23', '#14803c', '#a21caf', '#e8a200', '#00a79d', '#8a4b14', '#6a3fc7', '#d6247f', '#0e5f73', '#8f8f1f', '#8f1320'];

// Couvert, jachère, « sans culture » : semés ou laissés, jamais la culture de la campagne. La moutarde se sème en couvert.
const NOT_A_CROP = /couvert|cipan|interculture|jachere|\bgel\b|^(sans|aucune?)\b|moutarde/;
export const isCoverName = (label = '') => NOT_A_CROP.test(normalize(label));
/** Ce libellé nomme-t-il une culture connue (« blé », « pommes de terre ») ? */
export function isCropName(label = '') {
  const key = normalize(label), singular = key.replace(/(\w{4,})s\b/g, '$1');
  return Boolean(key) && !isCoverName(label) && CROP_COLORS.some(([, rule]) => rule.test(key) || rule.test(singular));
}

export function cultureColor(culture = '') {
  const key = normalize(culture), known = CROP_COLORS.find(([, rule]) => rule.test(key));
  if (known) return known[2];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

/** Rappel des couleurs, par ordre alphabétique : une ligne par couleur (seigle et sarrasin partagent la leur). */
export function cropKey() {
  const byColor = new Map();
  for (const [label, , color] of CROP_COLORS) byColor.set(color, byColor.has(color) ? `${label}, ${byColor.get(color).toLowerCase()}` : label);
  return [...byColor].map(([color, label]) => [label, color]).sort((a, b) => a[0].localeCompare(b[0], 'fr'));
}
