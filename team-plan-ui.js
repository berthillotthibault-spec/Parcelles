// 10.60 — Planning de l’équipe : grille du jour, une colonne par personne, une ligne par heure, filtre sur
// une personne, ajout d’une tâche par type courant ou intitulé libre. Ouvert depuis team-work-ui.js (import()).
import {assignPatch, unassignPatch, runningEntry, itemTitle, normalizeName, isoDay} from './team-work.js';
import {planningPeople, dayPlanning, planSlot, newPlanEntry} from './team-plan.js';
import {BASE_TYPES} from './quick-work.js';
import {escapeHtml as e} from './utils.js';
import {loadSheet} from './lazy-styles.js';

loadSheet('team-plan.css');

// Types proposés en raccourci ; « Autre travail » accepte n’importe quel intitulé.
const PLAN_TYPES = BASE_TYPES.filter(t => t !== 'Observation');

export function createTeamPlanUI({store, state, modal, toast, bindChipChoices = () => {}, canWrite = () => true, doc = globalThis.document, now = () => Date.now(), identity = () => '', loadMembers = async () => [], getMembers = () => [], parcelName = () => '', machineName = () => ''} = {}) {
  const data = () => state() || {};
  const prefs = () => data().preferences || {};
  const today = () => isoDay(new Date(now()));
  const collection = kind => (kind === 'task' ? 'tasks' : 'interventions');
  const getItem = (kind, id) => store.get(collection(kind), id);
  let planDay = null, planPerson = '';
  const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
  const shiftDay = (iso, n) => {const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d);};
  const hh = h => `${String(h).padStart(2, '0')}:00`;
  const people = () => planningPeople(data(), {members: getMembers(), identity: identity(), extra: prefs().teamPeople});

  function planCard({kind, item, closed, start, end}) {
    const time = item.startTime ? `${item.startTime.replace(':', ' h ')}${item.endTime ? ` – ${item.endTime.replace(':', ' h ')}` : ''}` : '';
    const run = runningEntry(item);
    const meta = [time, parcelName(item.parcelId), machineName(item.equipmentId)].filter(Boolean).join(' · ');
    const span = start !== null && end - start > 1 ? ` style="--span:${end - start}"` : '';
    return `<button type="button" class="eq-card is-${closed ? 'done' : run ? 'running' : 'todo'}${span ? ' is-long' : ''}"${span} data-team="plan-edit" data-kind="${kind}" data-id="${e(item.id)}"><strong>${e(itemTitle(item, kind))}</strong>${meta ? `<small>${e(meta)}</small>` : ''}${closed ? '<small class="eq-state">Terminé</small>' : run ? '<small class="eq-state">En cours</small>' : ''}</button>`;
  }

  function planCell(col, hour, entries, busy = false) {
    const add = canWrite() ? `<button type="button" class="eq-add" data-team="plan-add" data-who="${e(col.unassigned ? '' : col.name)}" data-hour="${hour ?? ''}" aria-label="Ajouter${col.unassigned ? '' : ` pour ${e(col.name)}`}${hour === null ? ' sans heure' : ` à ${hour} h`}">+</button>` : '';
    return `<div class="eq-cell${busy ? ' is-busy' : ''}${entries.length ? ' has-items' : ''}" role="cell">${entries.map(planCard).join('')}${add}</div>`;
  }

  function planningBody() {
    const day = planDay || today();
    const all = dayPlanning(data(), day, {people: people()});
    const plan = planPerson ? dayPlanning(data(), day, {people: people(), person: planPerson}) : all;
    const options = all.people.map(p => `<option value="${e(p.name)}" ${normalizeName(p.name) === normalizeName(planPerson) ? 'selected' : ''}>${e(p.name)}${p.count ? ` (${p.count})` : ''}</option>`).join('');
    const nav = `<div class="eq-toolbar"><div class="eq-nav"><button type="button" class="icon-button" data-team="plan-prev" aria-label="Jour précédent">‹</button><strong class="eq-day">${e(longDay(day))}</strong><button type="button" class="icon-button" data-team="plan-next" aria-label="Jour suivant">›</button>${day !== today() ? '<button type="button" class="text-button" data-team="plan-today">Aujourd’hui</button>' : ''}</div>
      <label class="eq-filter">Afficher<select id="plan-person"><option value="">Tout le monde</option>${options}</select></label></div>`;
    const cols = plan.columns;
    if (!cols.length) return `${nav}<p class="team-empty">${planPerson ? 'Rien de prévu pour cette personne ce jour-là.' : 'Personne dans l’équipe pour l’instant : ajoutez une personne pour commencer le planning.'}</p>${addPersonHtml()}`;
    const head = `<div class="eq-row eq-head" role="row"><span class="eq-hour" role="columnheader"><span class="sr-only">Heure</span></span>${cols.map(c => `<span role="columnheader" class="eq-person${c.unassigned ? ' is-loose' : ''}">${e(c.name)}${c.count ? ` <small>${c.count}</small>` : ''}</span>`).join('')}</div>`;
    const none = `<div class="eq-row" role="row"><span class="eq-hour" role="rowheader">Sans heure</span>${cols.map(c => planCell(c, null, c.none)).join('')}</div>`;
    const rows = plan.hours.map(h => `<div class="eq-row" role="row"><span class="eq-hour" role="rowheader">${hh(h)}</span>${cols.map(c => planCell(c, h, c.slots[h], c.busy.has(h))).join('')}</div>`).join('');
    return `${nav}<div class="eq-scroll"><div class="eq-grid" role="table" aria-label="Planning du ${e(longDay(day))}" style="--cols:${cols.length}">${head}${none}${rows}</div></div>${planPerson ? '' : addPersonHtml()}`;
  }

  function addPersonHtml() {
    return canWrite() ? `<form id="plan-person-form" class="eq-person-form" novalidate><label>Ajouter une personne à l’équipe<span class="eq-inline"><input name="name" maxlength="60" autocomplete="off" placeholder="Ex. Paul"><button type="button" class="button secondary" data-team="plan-person-add">Ajouter</button></span></label><p class="form-error hidden" id="plan-person-error" role="alert"></p></form>` : '';
  }

  async function openPlanning(day = '') {
    await loadSheet('team-plan.css');
    if (day) planDay = day;
    planDay = planDay || today();
    modal('Planning de l’équipe', 'Répartissez les travaux du jour entre les personnes', `<div id="plan-body" class="eq-body">${planningBody()}</div>`,
      canWrite() ? `<button type="button" class="button primary" data-team="plan-add" data-who="${e(planPerson)}" data-hour="">Ajouter une tâche</button><button type="button" class="button secondary" data-msg="plan" data-date="${planDay}">Envoyer le planning (SMS)</button>` : '', 'large');
    if (!getMembers().length) loadMembers().then(list => {if (list.length) refreshPlanning();});
  }
  function refreshPlanning() {const body = doc.getElementById('plan-body'); if (body) body.innerHTML = planningBody();}

  async function addPerson() {
    const form = doc.getElementById('plan-person-form'), error = doc.getElementById('plan-person-error');
    const name = String(form?.elements.name.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) {error.textContent = 'Champ obligatoire : prénom.'; error.classList.remove('hidden'); form?.elements.name.focus(); return;}
    const list = Array.isArray(prefs().teamPeople) ? prefs().teamPeople : [];
    if (!list.some(n => normalizeName(n) === normalizeName(name))) await store.setPreferences({teamPeople: [...list, name].slice(0, 50)});
    refreshPlanning();
    toast(`${name} ajouté(e) au planning.`);
  }

  function openPlanEntry({kind = '', id = '', who = '', hour = ''} = {}) {
    const current = kind && id ? getItem(kind, id) : null;
    const list = people();
    const chosen = current ? current.assigneeName || '' : who;
    const start = current ? current.startTime || '' : hour !== '' ? hh(Number(hour)) : '';
    const end = current ? current.endTime || '' : hour !== '' ? hh(Math.min(23, Number(hour) + 1)) : '';
    const parcels = (data().parcelles || []).filter(p => p && !p.deletedAt && !p.archived).sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'));
    const machines = (data().materiels || []).filter(m => m && !m.deletedAt);
    const types = PLAN_TYPES;
    const whoOptions = `<option value="">À répartir (personne)</option>${list.map(p => `<option value="${e(p.name)}" data-uid="${e(p.id)}" ${normalizeName(p.name) === normalizeName(chosen) ? 'selected' : ''}>${e(p.name)}</option>`).join('')}${chosen && !list.some(p => normalizeName(p.name) === normalizeName(chosen)) ? `<option value="${e(chosen)}" selected>${e(chosen)}</option>` : ''}`;
    const what = current
      ? `<p class="span-2 eq-what"><strong>${e(itemTitle(current, kind))}</strong>${current.parcelId ? ` · ${e(parcelName(current.parcelId))}` : ''}</p>`
      : `<fieldset class="span-2"><legend>Quel travail ? *</legend><input type="hidden" name="type" value="">
          <div class="chip-choices" data-chip-target="type" role="group" aria-label="Types de travail">${types.map(t => `<button type="button" class="choice-chip" data-value="${e(t)}" aria-pressed="false">${e(t)}</button>`).join('')}</div>
          <label class="team-other">Autre travail (écrivez ce que vous voulez)<input name="typeOther" maxlength="120" autocomplete="off" list="recent-work-types" placeholder="Ex. Curer les fossés, aller chercher l’engrais…"></label></fieldset>
        <label class="span-2">Parcelle<select name="parcelId"><option value="">Aucune (tâche libre)</option>${parcels.map(p => `<option value="${e(p.id)}">${e(p.nom || 'Parcelle')}</option>`).join('')}</select></label>`;
    modal(current ? 'Modifier le planning' : 'Ajouter au planning', longDay(planDay || today()), `<form id="plan-entry-form" class="form-grid team-assign" novalidate>
      ${what}
      <label class="span-2">Personne<select name="who">${whoOptions}</select></label>
      <label>Début<input name="startTime" type="time" value="${e(start)}"></label>
      <label>Fin<input name="endTime" type="time" value="${e(end)}"></label>
      ${machines.length ? `<label class="span-2">Matériel<select name="equipmentId"><option value="">Aucun</option>${machines.map(m => `<option value="${e(m.id)}" ${current?.equipmentId === m.id ? 'selected' : ''}>${e(m.nom || 'Matériel')}</option>`).join('')}</select></label>` : ''}
      <label class="span-2">Consigne<textarea name="instructions" rows="2" maxlength="1000" placeholder="Ex. Commencer par le bas, attention au fossé côté route.">${e(current?.instructions || '')}</textarea></label>
      <p class="span-2 form-error hidden" id="plan-entry-error" role="alert"></p></form>`,
    `<button type="button" class="button secondary" data-team="plan-back">Retour au planning</button>${current ? `<button type="button" class="button secondary" data-action="${kind === 'task' ? 'edit-task' : 'edit-work'}" data-id="${e(id)}">Ouvrir la fiche</button>` : ''}<button type="button" class="button primary" data-team="plan-save" data-kind="${e(kind)}" data-id="${e(id)}">Enregistrer</button>`, 'small');
    const form = doc.getElementById('plan-entry-form');
    if (!current) {
      bindChipChoices(form);
      form.addEventListener('click', event => {if (event.target.closest('.choice-chip')) form.elements.typeOther.value = '';});
      form.elements.typeOther.addEventListener('input', () => {
        if (!form.elements.typeOther.value) return;
        form.elements.type.value = '';
        for (const chip of form.querySelectorAll('.choice-chip')) {chip.classList.remove('is-on'); chip.setAttribute('aria-pressed', 'false');}
      });
    }
  }

  async function savePlanEntry(kind, id) {
    const form = doc.getElementById('plan-entry-form'), error = doc.getElementById('plan-entry-error');
    if (!form) return;
    const fail = (message, field) => {error.textContent = message; error.classList.remove('hidden'); field?.focus?.();};
    const day = planDay || today();
    const whoSelect = form.elements.who, name = whoSelect.value;
    const uid = whoSelect.selectedOptions[0]?.dataset.uid || '';
    try {
      const slot = planSlot(form.elements.startTime.value, form.elements.endTime.value);
      let item;
      if (kind && id) {
        item = getItem(kind, id);
        if (!item) return fail('Ce travail n’existe plus.');
        item = {...item, ...slot};
      } else {
        const type = form.elements.typeOther.value.trim() || form.elements.type.value;
        if (!type) return fail('Champ obligatoire : quel travail (touchez un type ou écrivez-le).', form.elements.typeOther);
        ({kind, item} = newPlanEntry({type, parcelId: form.elements.parcelId.value, day, ...slot}));
      }
      const instructions = form.elements.instructions.value;
      item = name ? assignPatch(item, {name, id: uid, instructions, by: identity(), now: now()}) : {...unassignPatch(item), instructions: String(instructions || '').trim().slice(0, 1000)};
      if (form.elements.equipmentId) item.equipmentId = form.elements.equipmentId.value;
      await store.upsert(collection(kind), item, {label: `Planning : ${itemTitle(item, kind)}${name ? ` (${name})` : ''}`});
      toast(name ? `${itemTitle(item, kind)} : confié à ${name}.` : `${itemTitle(item, kind)} : à répartir.`);
      openPlanning(day);
    } catch (err) {fail(err?.message || 'Enregistrement impossible.');}
  }

  doc?.addEventListener('click', event => {
    const control = event.target.closest?.('[data-team^="plan-"]');
    if (!control) return;
    const action = control.dataset.team, kind = control.dataset.kind || '', id = control.dataset.id || '';
    if (action === 'plan-prev') {planDay = shiftDay(planDay || today(), -1); refreshPlanning();}
    else if (action === 'plan-next') {planDay = shiftDay(planDay || today(), 1); refreshPlanning();}
    else if (action === 'plan-today') {planDay = today(); refreshPlanning();}
    else if (action === 'plan-add') openPlanEntry({who: control.dataset.who || '', hour: control.dataset.hour ?? ''});
    else if (action === 'plan-edit') openPlanEntry({kind, id});
    else if (action === 'plan-save') savePlanEntry(kind, id);
    else if (action === 'plan-back') openPlanning(planDay || today());
    else if (action === 'plan-person-add') addPerson();
  });
  doc?.addEventListener('change', event => {
    if (event.target?.id !== 'plan-person') return;
    planPerson = event.target.value; refreshPlanning();
    doc.getElementById('plan-person')?.focus();
  });
  doc?.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT' || !event.target.closest?.('#plan-person-form')) return;
    event.preventDefault(); addPerson();
  });

  return {open: (day = '') => {planPerson = ''; return openPlanning(day);}};
}
