// 10.61 — Lots d'animaux : peser un lot entier, confier un déplacement et le faire (module différé « herdLot »).
// Un déplacement confié est une tâche (moveLot : {sessionId, toParcelId, lotName}) : elle suit donc « Mes tâches du
// jour », le planning de l'équipe et les rappels ; la terminer déplace le lot.
import {ctx} from './app-context.js';
import {html} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {animalLabel, filterAnimals} from './herd.js';
import {lotWeighingEvents, lastWeighing, gainSince} from './herd-lot.js';
import {herdLots, animalsInside, moveDestinations} from './herd-home.js';
import {moveGrazingLot, endGrazingSession, grazingReentryAlert} from './grazing-records.js';
import {assignPatch, knownPeople} from './team-work.js';
import {workActions} from './work-actions.js';

const $ = s => document.querySelector(s);
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const frDay = iso => (iso ? iso.split('-').reverse().join('/') : '');
const fr = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 1});
const parcelName = id => ctx.parcelById(id)?.nom || '';
const byNumber = (a, b) => animalLabel(a).localeCompare(animalLabel(b), 'fr', {numeric: true});
const prepare = () => loadSheet('herd-lot.css');
const fail = (message, focus) => { const el = $('#lot-error'); if (!el) return ctx.toast(message, 'error'); el.textContent = message; el.classList.remove('hidden'); focus?.focus(); };
const gainText = g => (g === null ? '' : `${g > 0 ? '+' : ''}${fr.format(g)} g/j`);

/** Animaux d'un lot au pré, ou au bâtiment (sessionId vide). */
const animalsOf = (data, sessionId, today) => (sessionId ? filterAnimals(data, {status: 'present', sessionId, today}) : animalsInside(data, {today})).slice().sort(byNumber);

/** Choix du lot à peser, lu par « Pesée » (herd-home-ui.js) : seuls les lots dont les animaux ont une fiche. */
export function weighableLots(data, today) {
  const lots = herdLots(data, {today}).map(l => ({id: l.id, name: l.name, place: l.parcelName, n: animalsOf(data, l.id, today).length}));
  return [...lots, {id: '', name: 'Au bâtiment', place: '', n: animalsInside(data, {today}).length}].filter(l => l.n > 0);
}

export async function openLotWeigh(sessionId = '') {
  await prepare();
  const data = ctx.state(), today = ctx.todayIso(), animals = animalsOf(data, sessionId, today);
  const lot = sessionId ? herdLots(data, {today}).find(l => l.id === sessionId) : {name: 'Au bâtiment', parcelName: ''};
  if (!lot || !animals.length) return ctx.toast('Aucun animal enregistré dans ce lot.', 'info');
  ctx.modal(`Pesée · ${lot.name}`, [plural(animals.length, 'animal', 'animaux'), lot.parcelName].filter(Boolean).join(' · '), String(html`<form id="lot-weigh" class="form-grid lot-weigh" novalidate>
    <label>Date de la pesée<input type="date" name="date" value="${today}" max="${today}"></label>
    <p class="form-note">Laissez vide un animal non pesé. Le gain se calcule depuis sa pesée précédente.</p>
    <div class="lot-weigh-list">${animals.map(a => {
      const last = lastWeighing(data, a.id);
      return html`<label class="lot-weigh-row"><span class="lot-weigh-name"><b>${a.name || a.nationalId || 'Animal'}</b><small>${[a.name ? a.nationalId : '', last ? `${fr.format(last.weightKg)} kg le ${frDay(last.date)}` : 'première pesée'].filter(Boolean).join(' · ')}</small></span>
        <output class="lot-weigh-gain" data-gain="${a.id}"></output>
        <span class="lot-weigh-input"><input type="text" inputmode="decimal" data-animal="${a.id}" autocomplete="off" enterkeyhint="next" aria-label="Poids de ${animalLabel(a)} en kg"><span aria-hidden="true">kg</span></span></label>`;
    })}</div>
    <p class="lot-weigh-sum" id="lot-sum" aria-live="polite"></p><p class="form-error hidden" id="lot-error" role="alert"></p></form>`),
  `<button type="button" class="button secondary" data-action="close-modal">Annuler</button><button type="button" class="button primary" id="lot-save">Enregistrer</button>`, 'herd-move-sheet');
  const form = $('#lot-weigh'), inputs = [...form.querySelectorAll('[data-animal]')];
  const refresh = () => {
    const date = form.elements.date.value || today, kilos = [], gains = [];
    for (const input of inputs) {
      const kg = Number(input.value.replace(',', '.')), g = gainSince(lastWeighing(data, input.dataset.animal, {before: date}), input.value, date);
      const out = form.querySelector(`[data-gain="${CSS.escape(input.dataset.animal)}"]`);
      out.textContent = gainText(g); out.classList.toggle('is-down', g !== null && g < 0);
      if (kg > 0) kilos.push(kg);
      if (g !== null) gains.push(g);
    }
    const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
    $('#lot-sum').textContent = kilos.length ? [`${plural(kilos.length, 'animal pesé', 'animaux pesés')} sur ${inputs.length}`, `moyenne ${fr.format(mean(kilos))} kg`, gains.length ? `gain moyen ${gainText(Math.round(mean(gains)))}` : ''].filter(Boolean).join(' · ') : '';
  };
  form.addEventListener('input', refresh);
  // Entrée passe à l'animal suivant ; au dernier, au bouton Enregistrer.
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.dataset.animal) return;
    event.preventDefault();
    (inputs[inputs.indexOf(event.target) + 1] || $('#lot-save')).focus();
  });
  form.addEventListener('submit', event => event.preventDefault());
  $('#lot-save').onclick = async event => {
    const button = event.currentTarget, store = ctx.store;
    try {
      const events = lotWeighingEvents(ctx.state(), inputs.map(i => ({animalId: i.dataset.animal, weightKg: i.value})), {date: form.elements.date.value, today: ctx.todayIso()});
      button.disabled = true;
      await store.upsertMany('animalEvents', events, {label: `Pesée du lot ${lot.name} : ${plural(events.length, 'animal', 'animaux')}`});
      ctx.closeModal(); ctx.savedToast(`${plural(events.length, 'pesée enregistrée', 'pesées enregistrées')}.`);
    } catch (error) { button.disabled = false; fail(error.message); }
  };
}

/** « Confier ce déplacement » : destination, date, personne et consigne. */
export async function openPlanMove(sessionId) {
  await prepare();
  const data = ctx.state(), today = ctx.todayIso(), lot = herdLots(data, {today}).find(l => l.id === sessionId);
  if (!lot) return ctx.toast('Ce lot n’est plus au pré.', 'error');
  let members = [];
  if (ctx.sync?.workspaceId) { try { members = await ctx.sync.listMembers(); } catch { /* hors connexion : personnes déjà connues */ } }
  const people = knownPeople(data, {members, identity: data.preferences?.teamIdentity || ''}).slice(0, 8);
  const places = moveDestinations(data, {fromParcelId: lot.parcelId, today});
  ctx.modal('Confier le déplacement', `${lot.name} · ${plural(lot.n, 'tête', 'têtes')} · ${lot.parcelName}`, String(html`<form id="lot-plan" class="form-grid" novalidate>
    <label class="span-2">Vers *<select name="to"><option value="">Choisir…</option>${places.map(r => html`<option value="${r.parcel.id}">${r.parcel.nom} (${r.status})</option>`)}<option value="inside">Rentrer au bâtiment</option></select></label>
    <label class="span-2">Date prévue<input type="date" name="date" value="${today}" min="${today}"></label>
    <input type="hidden" name="who" value="">${people.length ? html`<div class="field-label span-2"><span id="lot-who">Qui s’en occupe ?</span><div class="chip-choices" data-chip-target="who" role="group" aria-labelledby="lot-who">${people.map(p => html`<button type="button" class="choice-chip" data-value="${p.name}" data-uid="${p.id}" aria-pressed="false">${p.name}</button>`)}</div></div>` : ''}
    <label class="span-2">${people.length ? 'Autre personne' : 'Qui s’en occupe ? (facultatif)'}<input name="other" maxlength="60" autocomplete="off" placeholder="Ex. Paul"></label>
    <label class="span-2">Consigne<input name="instructions" maxlength="300" placeholder="Ex. poser le fil avant, remplir l’abreuvoir"></label>
    <p class="form-error span-2 hidden" id="lot-error" role="alert"></p></form>`),
  `<button type="button" class="button secondary" data-action="close-modal">Annuler</button><button type="button" class="button primary" id="lot-plan-save">Planifier</button>`, 'small');
  const form = $('#lot-plan');
  ctx.bindChipChoices(form);
  form.addEventListener('submit', event => { event.preventDefault(); $('#lot-plan-save').click(); });
  $('#lot-plan-save').onclick = async event => {
    const button = event.currentTarget, to = form.elements.to.value, date = form.elements.date.value;
    if (!to) return fail('Choisissez la destination.', form.elements.to);
    if (!date || date < today) return fail('Choisissez une date à partir d’aujourd’hui.', form.elements.date);
    const other = form.elements.other.value.trim(), chip = form.querySelector('.choice-chip.is-on'), name = other || form.elements.who.value;
    const toParcelId = to === 'inside' ? null : to, instructions = form.elements.instructions.value.trim();
    let task = {title: `Déplacer ${lot.name} → ${toParcelId ? parcelName(toParcelId) : 'bâtiment'}`, parcelId: toParcelId || lot.parcelId, dueDate: date, status: 'À faire', priority: 'Normale', note: '', instructions,
      moveLot: {sessionId: lot.id, toParcelId, lotName: lot.name}};
    if (name) task = assignPatch(task, {name, id: other ? '' : chip?.dataset.uid || '', instructions, by: data.preferences?.teamIdentity || '', byId: ctx.sync?.user?.uid || ''});
    button.disabled = true;
    try {
      const saved = await ctx.store.upsert('tasks', task, {label: `Déplacement prévu : ${lot.name}`});
      ctx.closeModal();
      ctx.toast(name ? `Déplacement confié à ${name} pour le ${frDay(date)}.` : `Déplacement prévu le ${frDay(date)}.`, 'success', {label: 'Annuler', run: () => ctx.store.remove('tasks', saved.id)});
    } catch (error) { button.disabled = false; fail(error.message); }
  };
}

/** Lot visé par la tâche : son passage d'origine, sinon le lot du même nom (déplacé entre-temps). */
export function taskLot(data, task, today) {
  const lots = herdLots(data, {today}), same = lots.filter(l => l.name === task.moveLot?.lotName);
  return lots.find(l => l.id === task.moveLot?.sessionId) || (same.length === 1 ? same[0] : null);
}

/** Fin d'un déplacement confié : le lot change de pré et la tâche se ferme ensemble. */
export async function finishMove(task) {
  await prepare();
  const today = ctx.todayIso(), lot = taskLot(ctx.state(), task, today), toId = task.moveLot?.toParcelId || '';
  const target = toId ? ctx.parcelById(toId) : null, plain = {dataset: {plainFinish: '1'}, classList: {add() {}}};
  const closeOnly = () => workActions['finish-task']({id: task.id, control: plain});
  const gone = !lot ? 'Ce lot n’est plus au pré.' : toId && !target ? 'La parcelle prévue n’existe plus.' : lot.parcelId === toId ? `${lot.name} est déjà sur ${lot.parcelName}.` : '';
  if (gone) {
    ctx.modal('Déplacement du lot', task.title || '', `<p>${gone} Vous pouvez simplement fermer la tâche.</p>`, '<button type="button" class="button secondary" data-action="close-modal">Annuler</button><button type="button" class="button primary" id="lot-close">Fermer la tâche</button>', 'small');
    $('#lot-close').onclick = () => { ctx.closeModal(); closeOnly(); };
    return;
  }
  ctx.modal('Déplacement fait ?', `${lot.name} · ${plural(lot.n, 'tête', 'têtes')}`, String(html`<form id="lot-finish" class="form-grid" novalidate>
    <p class="span-2 lot-trip"><b>${lot.parcelName}</b><span aria-hidden="true">→</span><span class="sr-only">vers</span><b>${target ? target.nom : 'Bâtiment'}</b></p>
    ${task.instructions ? html`<p class="span-2 notice info">${task.instructions}</p>` : ''}
    <label class="span-2">Fait le<input type="date" name="date" value="${today}" min="${lot.startDate}" max="${today}"></label>
    <p class="span-2 notice warning hidden" id="lot-alert" role="alert"></p><p class="form-error span-2 hidden" id="lot-error" role="alert"></p></form>`),
  '<button type="button" class="button secondary" data-action="close-modal">Pas encore</button><button type="button" class="button primary" id="lot-done">C’est fait</button>', 'small');
  const form = $('#lot-finish'), button = $('#lot-done');
  let warned = '';
  form.addEventListener('submit', event => { event.preventDefault(); button.click(); });
  button.onclick = async () => {
    const date = form.elements.date.value, store = ctx.store;
    if (!date || date > today || date < lot.startDate) return fail(`Date entre le ${frDay(lot.startDate)} et aujourd’hui.`, form.elements.date);
    const alert = toId && warned !== date ? grazingReentryAlert(ctx.state(), toId, date) : null;
    if (alert) {
      warned = date; button.textContent = 'Confirmer quand même';
      const el = $('#lot-alert'); el.textContent = alert.message || 'Parcelle encore sous délai de rentrée après un traitement.'; el.classList.remove('hidden');
      return;
    }
    button.disabled = true;
    const before = {...lot.session}, current = store.get('tasks', task.id) || task;
    let created = null;
    try {
      if (toId) created = await moveGrazingLot(store, lot.session, toId, {date}); else await endGrazingSession(store, lot.id, {date});
      await store.upsert('tasks', {...current, status: 'Terminé', completedAt: Date.now()}, {label: `Tâche terminée : ${current.title}`});
    } catch (error) { button.disabled = false; return fail(error.message); }
    ctx.closeModal();
    const canUndo = !created || !store.writeGuard || store.writeGuard({entity: 'grazingSessions', action: 'delete', entityId: created.id});
    ctx.toast(`${lot.name} → ${target ? target.nom : 'bâtiment'}`, 'success', canUndo ? {label: 'Annuler', run: async () => {
      if (created) await store.remove('grazingSessions', created.id);
      await store.upsert('grazingSessions', {...before, endDate: before.endDate || null}, {label: `Déplacement annulé : ${lot.name}`});
      await store.upsert('tasks', current, {label: 'Tâche rouverte'});
    }} : undefined);
  };
}
