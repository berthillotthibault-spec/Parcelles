// Phase 4 (feuille de route 11) : repères de la carte. Types, couleur par type, échéance des points « à faire »
// et filtre d'affichage. Module pur : aucun accès au DOM ni au stockage.

export const TODO_POINT_TYPE = 'À faire';
// 10.61 : tas de bottes laissé au champ (bales, balesTotal, product) ; logique et écran dans bale-stacks*.js, chargés à la demande.
export const BALE_POINT_TYPE = 'Tas de bottes';
export const POINT_TYPES = ['À faire', BALE_POINT_TYPE, 'Entrée de champ', 'Bâtiment', 'Fossé', 'Zone humide', 'Point d’eau', 'Cours d’eau', 'Arbre', 'Regard / équipement', 'Habitation', 'Rucher (contact apiculteur)', 'Établissement sensible', 'Autre'];

// Une couleur franche par type, lisible sur le plan comme sur la photo aérienne (disque cerclé de blanc).
// Les types d'eau partagent la famille des bleus ; un type inconnu (import, ancienne version) garde l'ancien brun.
export const DEFAULT_POINT_COLOR = '#824510';
const POINT_COLORS = {
  'À faire': '#e0242f',
  [BALE_POINT_TYPE]: '#a16207',
  'Entrée de champ': '#16a34a',
  'Bâtiment': '#57534e',
  'Fossé': '#0891b2',
  'Zone humide': '#0f766e',
  'Point d’eau': '#3b82f6',
  'Cours d’eau': '#1d4ed8',
  'Arbre': '#65a30d',
  'Regard / équipement': '#7c3aed',
  'Habitation': '#ea580c',
  'Rucher (contact apiculteur)': '#ca8a04',
  'Établissement sensible': '#db2777',
  'Autre': DEFAULT_POINT_COLOR
};

export function pointColor(type) {
  return POINT_COLORS[String(type || '').trim()] || DEFAULT_POINT_COLOR;
}

export function isTodoPoint(point) {
  return String(point?.type || '').trim() === TODO_POINT_TYPE;
}

export const isBaleStack = point => String(point?.type || '').trim() === BALE_POINT_TYPE;
/** Bottes encore au champ ; un tas vidé (tout rentré) n'est plus affiché mais garde son historique. */
export const balesLeft = point => Math.max(0, Math.round(Number(point?.bales) || 0));
export const balePinHtml = point => `<span class="bale-pin is-${['foin', 'enrubannage'].includes(point?.product) ? point.product : 'paille'}"><i></i><i></i><i></i><b>${balesLeft(point)}</b></span>`;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Échéance facultative d'un point « à faire » (AAAA-MM-JJ) ; null si absente ou invalide. */
export function pointDueDate(point) {
  const value = String(point?.dueDate || '').trim();
  return ISO_DAY.test(value) ? value : null;
}

/** Un point « à faire » disparaît le lendemain de son échéance ; sans échéance, il reste. */
export function isExpiredPoint(point, today) {
  const due = isTodoPoint(point) ? pointDueDate(point) : null;
  return Boolean(due && today && due < today);
}

// Filtre des repères sur la carte : 'all' (tous), 'none' (aucun) ou un type de repère.
export function normalizePointFilter(value) {
  return typeof value === 'string' && value.trim() ? value : 'all';
}

export function visiblePoints(points, {filter = 'all', today = ''} = {}) {
  const wanted = normalizePointFilter(filter);
  if (wanted === 'none') return [];
  return (points || []).filter(point => point && !point.deletedAt && !isExpiredPoint(point, today) && !(isBaleStack(point) && !balesLeft(point)) && (wanted === 'all' || String(point.type || '').trim() === wanted));
}

/** Types présents parmi les points affichables, dans l'ordre de POINT_TYPES puis les autres par ordre alphabétique. */
export function pointTypesInUse(points, today = '') {
  const used = new Set(visiblePoints(points, {today}).map(point => String(point.type || '').trim() || 'Autre'));
  const known = POINT_TYPES.filter(type => used.has(type));
  const other = [...used].filter(type => !POINT_TYPES.includes(type)).sort((a, b) => a.localeCompare(b, 'fr'));
  return [...known, ...other];
}

/** Points « à faire » non supprimés (échus compris), pour « Supprimer les points à faire ». */
export function todoPoints(points) {
  return (points || []).filter(point => point && !point.deletedAt && isTodoPoint(point));
}

/** Points « à faire » dont l'échéance est passée : ils partent à la corbeille au lancement. */
export function expiredPoints(points, today) {
  return (points || []).filter(point => point && !point.deletedAt && isExpiredPoint(point, today));
}

/** Libellé court de l'échéance pour une fiche ou une liste (« à faire avant le 12/12/2026 »). */
export function dueLabel(point) {
  const due = isTodoPoint(point) ? pointDueDate(point) : null;
  if (!due) return '';
  const [y, m, d] = due.split('-');
  return `jusqu’au ${d}/${m}/${y}`;
}
