// Accueil « Aujourd’hui » (refonte, étape 2) : modèle de vue pur, sans DOM ni stockage.
// Partagé par le style A « Terroir épuré + » (frise) et le style B « Plein champ » (tuiles) : seul le gabarit change.
// Ne réécrit aucune règle métier : l’état à faire vient de dailySituation / isPending (home-priorities.js).
import {isPending} from './home-priorities.js';

const OPTIONAL_COUNTERS = new Set(['decisions', 'calvings', 'alerts', 'grazing']);
const timeOf = entry => String(entry?.item?.startTime || '');
const dueOf = entry => String(entry?.kind === 'work' ? (entry.item.plannedDate || entry.item.date || '') : (entry?.item?.dueDate || ''));

/**
 * Frise « Aujourd’hui » : le retard en tête, puis les travaux et tâches datés (par heure), puis « Journée »
 * (sans heure), puis les éléments faits du jour. Un élément n’apparaît jamais deux fois.
 * @param {{pending?: {kind: string, item: any, overdue?: boolean}[], done?: {kind: string, item: any}[]}} lists
 */
export function homeRows({pending = [], done = []} = {}) {
  const late = pending.filter(e => e.overdue);
  const open = pending.filter(e => !e.overdue);
  const byTime = (a, b) => timeOf(a).localeCompare(timeOf(b)) || dueOf(a).localeCompare(dueOf(b));
  const timed = open.filter(e => timeOf(e)).sort(byTime);
  const day = open.filter(e => !timeOf(e)).sort(byTime);
  const seen = new Set(open.map(e => e.item.id));
  const finished = done.filter(d => !seen.has(d.item.id)).map(d => ({...d, isDone: true}));
  return {late, timed, day, done: finished};
}

/**
 * Numéro de chaque parcelle du jour, dans l’ordre de la liste (retards, heures, journée) : le même sur le plan et sur la ligne.
 * Une parcelle sans contour n’en a pas (rien à montrer sur le plan) ; neuf au plus.
 * @param {{kind: string, item: any, overdue?: boolean}[]} pending @param {(id: string) => boolean} drawn
 * @returns {Map<string, number>}
 */
export function dayNumbers(pending = [], drawn = () => true) {
  const {late, timed, day} = homeRows({pending}), out = new Map();
  for (const {item} of [...late, ...timed, ...day]) {
    if (item.parcelId && !out.has(item.parcelId) && out.size < 9 && drawn(item.parcelId)) out.set(item.parcelId, out.size + 1);
  }
  return out;
}

/**
 * Repère « Maintenant » : le travail en cours, sinon le premier travail daté pas encore commencé à partir de l’heure.
 * Renvoie l’entrée (ou null) ; `now` au format HH:MM.
 * @param {{timed: any[]}} rows @param {string} now
 */
export function homeNow(rows, now = '') {
  const timed = rows?.timed || [];
  const running = timed.find(e => e.kind === 'work' && e.item.status === 'En cours');
  if (running) return running;
  return timed.find(e => timeOf(e) >= String(now || '00:00')) || null;
}

/**
 * Compteurs de la ligne d’accueil (A : « Tout le reste », B : tuiles). Les compteurs facultatifs sans valeur sont masqués.
 * @param {{today?: number, late?: number, decisions?: number, calvings?: number, alerts?: number, animals?: number}} n
 */
export function homeCounts({today = 0, late = 0, decisions = 0, calvings = 0, alerts = 0, animals = 0} = {}) {
  const list = [
    {key: 'today', value: today, label: 'à faire', target: 'today'},
    {key: 'late', value: late, label: 'en retard', target: 'overdue', tone: late ? 'late' : ''},
    {key: 'decisions', value: decisions, label: 'À décider', target: 'decisions'},
    {key: 'calvings', value: calvings, label: 'Vêlages', target: 'calvings'},
    {key: 'alerts', value: alerts, label: 'À surveiller', target: 'notifications'},
    {key: 'grazing', value: animals, label: animals > 1 ? 'animaux au pré' : 'animal au pré', target: 'grazing'},
  ];
  return list.map(c => ({...c, hidden: OPTIONAL_COUNTERS.has(c.key) && !c.value}));
}

/**
 * Actions d’une carte « Prochaine action » : Démarrer (travail en attente seulement), Reporter (à demain),
 * Marquer comme fait. Un travail déjà en cours s’ouvre sans être redémarré. Élément fait : aucune action de cette liste.
 * @param {{kind: string, item: any}} entry @param {{running?: boolean}} [options]
 */
export function homeActions({kind, item}, {running = false} = {}) {
  const work = kind === 'work';
  const pending = Boolean(item) && isPending(item, kind);
  if (!pending) return {start: null, postpone: null, finish: null, open: null};
  const ongoing = work && item.status === 'En cours';
  return {
    start: running
      ? {action: 'open-field-mode', label: 'Ouvrir le terrain'}
      : ongoing ? {action: work ? 'edit-work' : 'edit-task', label: 'Ouvrir'}
        : work ? {action: 'start-planned-work', label: 'Démarrer'} : {action: 'edit-task', label: 'Ouvrir'},
    postpone: {action: work ? 'postpone-work' : 'postpone-task', label: 'Reporter à demain'},
    finish: {action: work ? 'finish-work' : 'finish-task', label: 'Marquer comme fait'},
    open: {action: work ? 'edit-work' : 'edit-task', label: 'Ouvrir'},
  };
}
