// n° 36 — Calendrier, Tâches et Chantiers en sous-vues de Travaux : logique pure (routes).
// #work = liste des travaux ; #work/week (n° 107), #work/calendar, #work/tasks, #work/chantiers = sous-vues intégrées.
export const WORK_SUBVIEWS = ['list', 'week', 'calendar', 'tasks', 'chantiers'];
export const WORK_SUBVIEW_LABELS = {list: 'Liste', week: 'Semaine', calendar: 'Calendrier', tasks: 'Tâches', chantiers: 'Chantiers agricoles'};
// 10.62.15 : trois choix dans la barre ; les autres listes derrière l'icône de filtre, leur nom rappelé sous la barre.
export const WORK_BAR = ['today', 'week', 'calendar'];
const SCOPE_LABELS = {upcoming: 'Planifiés', overdue: 'En retard', history: 'Historique', team: 'Équipe', tasks: 'Tâches', chantiers: 'Chantiers agricoles'};
/** Liste affichée : la sous-vue, ou la période quand c'est la liste des travaux. */
export const workScope = (sub, tab) => (normalizeSubview(sub) === 'list' ? tab || 'today' : sub);
export const scopeLabel = scope => SCOPE_LABELS[scope] || '';
export const CALENDAR_MODES = ['month', 'week', 'list'];

export const normalizeSubview = value => (WORK_SUBVIEWS.includes(value) ? value : 'list');

// Route (sans « # ») → sous-vue, ou null si la route n’est pas celle de Travaux.
export function parseWorkRoute(route) {
  const [view, sub = ''] = String(route ?? '').replace(/^#/, '').split('/');
  if (view !== 'work') return null;
  return normalizeSubview(sub || 'list');
}

export const workSubviewHash = sub => (normalizeSubview(sub) === 'list' ? '#work' : `#work/${normalizeSubview(sub)}`);

export const normalizeCalendarMode = mode => (CALENDAR_MODES.includes(mode) ? mode : 'month');

// Onglet suivant au clavier (flèches, Début, Fin), en boucle.
export function nextTabIndex(index, key, count) {
  if (!count) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  return index;
}
