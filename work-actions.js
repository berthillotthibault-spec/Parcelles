// Actions du délégué de clics pour les travaux, les tâches, l'agenda et les filtres de l'écran Travaux
// (n° 147, sorties d'app.js sans changement de comportement). Enregistrées par app.js dans actions.js.
import {ctx} from './app-context.js';
import {isPending} from './home-priorities.js';
import {addDays} from './wide-layout.js'; // étape 2 : report d’une tâche à demain (postpone-task)
import {isGrazingType, isBalingType} from './quick-work.js';
import {isTreatment} from './phyto.js';
import {armCelebration} from './celebration-ui.js';

// Statut d’avant « fait », connu pendant la session, pour qu’une réouverture le rétablisse.
const statusBeforeDone = new Map();
// Fin en cours (double appui : le second clic arrive avant que la fiche soit marquée terminée).
const finishing = new Set();

// Confirmation illustrée (saved-parcel.js, chargé au premier besoin) ; sans lui, le message seul.
export const illustrated = async saved => {
  try { return {decorate: (await import('./saved-parcel.js')).savedParcel(ctx.state(), [saved], true)}; } catch { return {}; }
};
const work = id => ctx.store.get('interventions', id);
const task = id => ctx.store.get('tasks', id);
// Ne restaure pas une fiche placée entre-temps dans la corbeille (le snapshot n'a pas de deletedAt).
const restore = (type, entity) => () => {
  if (!ctx.store.get(type, entity.id)) { ctx.toast('Élément supprimé entre-temps : rien à annuler.', 'error'); return; }
  return ctx.store.upsert(type, entity, {label: 'Statut restauré'});
};
// Fête la fin (n° 22) et prépare le glissement vers la prochaine action (n° 104).
// Clavier et lecteur d'écran : le rendu remplace la ligne cochée ; le focus revient sur la nouvelle ligne (même data-id).
function keepFocus(control, id) {
  if (typeof document === 'undefined' || !control || document.activeElement !== control) return () => {};
  return () => requestAnimationFrame(() => {
    const key = CSS.escape(id);
    (document.querySelector(`.home-row-main[data-id="${key}"]`) || document.querySelector(`[data-action][data-id="${key}"]`))
      ?.focus?.({preventScroll: true});
  });
}

// Même règle que la saisie rapide et le formulaire : un traitement sans produit passe par la saisie des détails.
function finishToForm(w) {
  if (!isTreatment(w) || String(w.product || '').trim()) return false;
  ctx.closeModal?.();
  ctx.openWorkForm({...w, status: 'Terminé', plannedDate: w.plannedDate || w.date || '', date: ctx.todayIso()});
  return true;
}

function armDone(control, id, kind) {
  armCelebration(control, {id, kind, preferences: ctx.state().preferences, native: ctx.nativeBridge});
  ctx.nextAction().armFlip(control, id);
  return keepFocus(control, id);
}

// Pâturage prévu : la clôture met d'abord les animaux au pré (saisie préremplie), avec possibilité de terminer sans animaux.
function finishToGrazing(w, control) {
  if (!isGrazingType(w.type) || control?.dataset?.noAnimals) return false;
  ctx.closeModal();
  ctx.openGrazingEntry({parcelIds: [w.parcelId].filter(Boolean), type: w.type, workId: w.id, note: w.note || '', date: ctx.todayIso(),
    finishPlain: () => workActions['finish-work']({id: w.id, control: {dataset: {noAnimals: '1'}, classList: {add() {}}}})});
  return true;
}

// 10.61 : fins qui demandent un détail. Un pressage : nombre de bottes et produit ; un déplacement de lot confié : le
// lot change de pré en même temps que la tâche se ferme. Aussi appelée par le pointage (« Mes tâches du jour »).
export const needsFinishDetails = (kind, item) => (kind === 'task' ? Boolean(item?.moveLot) : isBalingType(item?.type));
export function finishWithDetails(kind, item, control = null) {
  if (control?.dataset?.plainFinish || !needsFinishDetails(kind, item)) return false;
  ctx.closeModal();
  if (kind === 'task') ctx.lazy.run('herdLot', () => ctx.lazy.get('herdLot').finishMove(item));
  else ctx.lazy.run('baleStacks', () => ctx.lazy.get('baleStacks').finishBaling(item, {
    openDetails: () => ctx.openWorkForm({...item, status: 'Terminé', plannedDate: item.plannedDate || item.date || '', date: ctx.todayIso()})}));
  return true;
}

export const workActions = {
  // Travaux : saisie, reprise, duplication
  // n° 160 : création par la saisie en 3 étapes (le formulaire complet reste joignable depuis elle et pour l'édition).
  'new-work'({id, control}) {
    // Fiche ou carte ouverte sur une parcelle : elle est reprise, comme pour une observation (PF-17).
    const pid = control.dataset.parcelId || id || (['parcel', 'map'].includes(ctx.currentView) ? ctx.selectedParcelId : null);
    ctx.closeModal(); ctx.closeFieldMode();
    ctx.openQuickWork({parcelIds: pid ? [pid] : []});
  },
  'quick-work'({control}) {
    const fieldParcel = ctx.fieldModeOpen ? (ctx.activeFieldSession()?.parcelId || ctx.$('#field-parcel-choice')?.value || null) : null;
    ctx.closeModal(); ctx.closeFieldMode();
    const pid = fieldParcel || control.dataset.parcelId;
    ctx.openQuickWork({parcelIds: pid ? [pid] : []});
  },
  'batch-work'() { ctx.closeModal(); ctx.openBatchWorkForm(); },
  // Fil « À décider » : travail de saison habituel, formulaire groupé prérempli (parcelles, type, date), rien n'est enregistré seul.
  'plan-habit-work'({control}) {
    let p = {};
    try { p = JSON.parse(control.dataset.payload || '{}'); } catch { /* charge illisible : formulaire vide */ }
    ctx.closeModal();
    ctx.openBatchWorkForm(Array.isArray(p.parcelIds) ? p.parcelIds : [], {type: p.type || '', date: p.date || '', status: 'À faire'});
  },
  'map-multiple-work'() { const ids = [...ctx.parcelMap.selectedIds]; if (ids.length) ctx.openQuickWork({parcelIds: ids, fromMap: true}); },
  'edit-work'({id}) { ctx.closeModal(); ctx.openWorkForm(work(id)); },
  'duplicate-work'({id}) {
    const w = work(id);
    ctx.closeModal();
    if (w && isGrazingType(w.type)) ctx.openGrazingEntry({parcelIds: [w.parcelId].filter(Boolean), type: w.type});
    else ctx.openWorkForm(w, null, {duplicate: true});
  },
  'review-finished-work'({id}) { const w = work(id); if (w) ctx.openWorkForm({...w, status: 'Terminé', date: ctx.todayIso()}); },
  'start-planned-work'({id}) {
    const w = work(id);
    if (w && isPending(w)) { ctx.closeFieldMode(); ctx.closeModal(); ctx.openWorkForm({...w, status: 'En cours'}); }
  },
  'work-actions'({id}) { ctx.openWorkActions(id); },
  async 'postpone-work'({id}) { ctx.closeModal(); await ctx.workSwipe().postpone(id); },
  // Tâche reportée d’un jour : échéance (dueDate) = demain, sans toucher au reste de la tâche.
  async 'postpone-task'({id}) {
    const t = task(id);
    if (!t || !isPending(t, 'task')) return;
    const dueDate = addDays(ctx.todayIso(), 1);
    await ctx.store.upsert('tasks', {...t, dueDate}, {label: `Tâche reportée : ${t.title}`});
    if (ctx.$('#modal-root').classList.contains('has-modal')) ctx.openTasks(); else ctx.renderToday(ctx.state());
    ctx.toast('Tâche reportée à demain.', 'success', {label: 'Annuler', run: restore('tasks', t)});
  },
  'open-team-work'() { ctx.closeModal(); ctx.teamWorkUI?.open(); },
  // Terminer et rouvrir : la date d'échéance reste dans plannedDate (finish-work).
  async 'finish-work'({id, control}) {
    const w = work(id);
    if (!w || !isPending(w) || finishing.has(`work:${id}`)) return; // double appui
    if (finishToGrazing(w, control) || finishToForm(w) || finishWithDetails('work', w, control)) return;
    finishing.add(`work:${id}`);
    let doneWork, refocus;
    try {
      refocus = armDone(control, id, 'work');
      statusBeforeDone.set(`work:${id}`, w.status);
      doneWork = await ctx.store.upsert('interventions', {...w, status: 'Terminé', plannedDate: w.plannedDate || w.date || '', date: ctx.todayIso()},
        {label: `Travail terminé : ${w.type}`});
    } finally { finishing.delete(`work:${id}`); }
    ctx.toast('Travail marqué terminé.', 'success', {label: 'Annuler', run: restore('interventions', w)}, await illustrated(doneWork));
    refocus();
    ctx.lazy.need('habits', {silent: true}).then(ok => ok && ctx.habitsUI.afterFinish(doneWork));
  },
  async 'reopen-work'({id, control}) {
    const w = work(id);
    if (!w) return;
    const refocus = keepFocus(control, id);
    const previous = statusBeforeDone.get(`work:${id}`);
    statusBeforeDone.delete(`work:${id}`);
    await ctx.store.upsert('interventions', {...w, status: previous && isPending({status: previous}) ? previous : 'À faire', date: w.plannedDate || w.date},
      {label: `Travail rouvert : ${w.type}`});
    ctx.toast('Travail rouvert.', 'success', {label: 'Annuler', run: restore('interventions', w)});
    refocus();
  },
  'add-photo'({id}) { ctx.closeModal(); ctx.photoGeo().open(id); },
  'attach-file'({id}) { ctx.closeModal(); ctx.openAttachmentForm(id); },
  // Tâches
  'open-tasks'() { ctx.openTasks(); },
  'new-task'() { ctx.closeModal(); ctx.openTaskForm(); },
  'edit-task'({id}) { ctx.closeModal(); ctx.openTaskForm(task(id)); },
  'map-multiple-task'() { const ids = [...ctx.parcelMap.selectedIds]; if (ids.length) ctx.openTaskForm(null, {parcelIds: ids}); },
  async 'finish-task'({id, control}) {
    const t = task(id);
    if (!t || !isPending(t, 'task') || finishing.has(`task:${id}`) || finishWithDetails('task', t, control)) return;
    finishing.add(`task:${id}`);
    let refocus;
    try {
      refocus = armDone(control, id, 'task');
      statusBeforeDone.set(`task:${id}`, t.status);
      await ctx.store.upsert('tasks', {...t, status: 'Terminé'}, {label: `Tâche terminée : ${t.title}`});
    } finally { finishing.delete(`task:${id}`); }
    if (ctx.$('#modal-root').classList.contains('has-modal')) ctx.openTasks(); else ctx.renderToday(ctx.state());
    ctx.toast('Tâche terminée.', 'success', {label: 'Annuler', run: restore('tasks', t)});
    refocus();
  },
  async 'reopen-task'({id, control}) {
    const t = task(id);
    if (!t) return;
    const refocus = keepFocus(control, id);
    const previous = statusBeforeDone.get(`task:${id}`);
    statusBeforeDone.delete(`task:${id}`);
    await ctx.store.upsert('tasks', {...t, status: previous && isPending({status: previous}, 'task') ? previous : 'À faire'},
      {label: `Tâche rouverte : ${t.title}`});
    ctx.toast('Tâche rouverte.', 'success', {label: 'Annuler', run: restore('tasks', t)});
    refocus();
  },
  // Agenda
  'open-calendar'() { ctx.openCalendar(); },
  'calendar-day-overview'() { ctx.openCalendar(new Date(), 'week'); },
  'calendar-mode'({control}) { ctx.workSubviews().setCalendar({mode: control.dataset.mode || 'month'}); },
  'calendar-today'() { ctx.workSubviews().setCalendar({date: new Date()}); },
  'calendar-day'({control}) { ctx.workSubviews().selectDay(control.dataset.date); },
  // Filtres de l'écran Travaux
  'work-filters'() { ctx.workSubviews().toggle(); },
  'clear-work-filter'({control}) {
    if (control.dataset.filter === 'query') ctx.$('#work-search').value = '';
    else ctx.workFilters = {...ctx.workFilters, [control.dataset.filter]: ''};
    ctx.renderWork(ctx.state());
  },
  'clear-work-filters'() {
    ctx.workFilters = {parcel: '', type: ''};
    if (ctx.$('#work-search')) ctx.$('#work-search').value = '';
    ctx.renderWork(ctx.state());
  }
};
