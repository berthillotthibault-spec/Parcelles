// 10.60 — Planning de l’équipe : grille du jour, une colonne par personne, une ligne par heure, filtre sur
// une personne, ajout d’une tâche par type courant ou intitulé libre. Chargé par team-work-ui.js (import()).
// 10.60.2 : affiché dans la page (onglet « Équipe » de Planning, mount()), même grille sur téléphone et grand écran.
import {assignPatch, unassignPatch, runningEntry, itemTitle, normalizeName, isoDay} from './team-work.js';
import {planningPeople, dayPlanning, planSlot, newPlanEntry} from './team-plan.js';
import {BASE_TYPES} from './quick-work.js';
import {escapeHtml as e} from './utils.js';
import {loadSheet} from './lazy-styles.js';

loadSheet('team-plan.css');

// Types proposés en raccourci ; « Autre travail » accepte n’importe quel intitulé.
const PLAN_TYPES = BASE_TYPES.filter(t => t !== 'Observation');

export function createTeamPlanUI({store, state, modal, closeModal = () => {}, toast, bindChipChoices = () => {}, canWrite = () => true, doc = globalThis.document, now = () => Date.now(), identity = () => '', uid: uidOf = () => '', loadMembers = async () => [], getMembers = () => [], parcelName = () => '', machineName = () => ''} = {}) {
  const data = () => state() || {};
  const prefs = () => data().preferences || {};
  const today = () => isoDay(new Date(now()));
  const collection = kind => (kind === 'task' ? 'tasks' : 'interventions');
  const getItem = (kind, id) => store.get(collection(kind), id);
  let planDay = null, planPerson = '', mounted = null;
  const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
  const shiftDay = (iso, n) => {const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d);};
  const hh = h => `${String(h).padStart(2, '0')}:00`;
  const people = () => planningPeople(data(), {members: getMembers(), identity: identity(), extra: prefs().teamPeople});

  // Couleur d’une personne : rang dans la liste de l’équipe (stable d’un jour à l’autre), six teintes en boucle.
  const colorOf = name => {const i = people().findIndex(p => normalizeName(p.name) === normalizeName(name)); return `var(--team-c${(i < 0 ? 0 : i) % 6})`;};
  const initials = name => String(name || '?').split(/[\s-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const avatar = (name, loose = false) => loose ? '<span class="eq-avatar is-loose" aria-hidden="true">?</span>' : `<span class="eq-avatar" style="--p:${colorOf(name)}" aria-hidden="true">${e(initials(name))}</span>`;
  // « 08:30 » → « 8 h 30 », « 12:00 » → « 12 h ».
  const fmt = time => {const [h, m] = String(time || '').split(':'); return h ? `${Number(h)} h${m && m !== '00' ? ` ${m}` : ''}` : '';};
  const timeRange = item => item.startTime ? `${fmt(item.startTime)}${item.endTime ? ` – ${fmt(item.endTime)}` : ''}` : '';
  const ICON_DONE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const tasksLabel = n => `${n} ${n > 1 ? 'tâches' : 'tâche'}`;

  function planCard({kind, item, closed}, {name = '', loose = false, showTime = true} = {}) {
    const run = !closed && runningEntry(item);
    const time = showTime ? timeRange(item) : '';
    const meta = [parcelName(item.parcelId), machineName(item.equipmentId)].filter(Boolean).join(' · ');
    const status = closed ? `<span class="eq-state">${ICON_DONE}Terminé</span>` : run ? '<span class="eq-state is-run"><i aria-hidden="true"></i>En cours</span>' : '';
    const tone = loose ? ' is-loose' : closed ? ' is-done' : run ? ' is-running' : '';
    return `<button type="button" class="eq-card${tone}" style="--p:${loose ? 'var(--warning)' : colorOf(name)}" data-team="plan-edit" data-kind="${kind}" data-id="${e(item.id)}">${time ? `<span class="eq-time">${e(time)}</span>` : ''}<strong>${e(itemTitle(item, kind))}</strong>${meta ? `<small>${e(meta)}</small>` : ''}${status}</button>`;
  }

  // Heures montrées : de 7 h (ou plus tôt si besoin) à 19 h (ou plus tard), dans les bornes de PLAN_HOURS.
  function visibleHours(plan) {
    let first = 7, last = 19;
    for (const col of plan.columns) for (const h of plan.hours) for (const entry of col.slots[h]) {first = Math.min(first, entry.start); last = Math.max(last, entry.end);}
    return plan.hours.filter(h => h >= first && h < last);
  }

  // Grand écran : agenda en grille, une colonne par personne ; une carte couvre toute sa durée.
  function calendarHtml(cols, hours, day) {
    const write = canWrite();
    const rowOf = h => hours.indexOf(h) + 3;
    // En-tête de colonne : toucher un nom n’affiche que cette personne, le toucher à nouveau rend toute l’équipe.
    const head = cols.map((c, i) => {const only = Boolean(planPerson); return `<div class="eq-colhead" role="columnheader" style="grid-column:${i + 2}"><button type="button" class="eq-colbtn" data-team="plan-person" data-who="${only ? '' : e(c.name)}" aria-pressed="${only}" title="${only ? 'Revoir toute l’équipe' : `Ne voir que ${e(c.name)}`}">${avatar(c.name)}<span class="eq-name"><strong>${e(c.name)}</strong><small>${c.count ? tasksLabel(c.count) : 'Libre'}</small></span></button></div>`;}).join('');
    const allDay = cols.map((c, i) => `<div class="eq-allday" style="grid-column:${i + 2}">${c.none.map(entry => planCard(entry, {name: c.name})).join('')}${write ? `<button type="button" class="eq-slot is-day" data-team="plan-add" data-who="${e(c.name)}" data-hour="" aria-label="Ajouter pour ${e(c.name)}, dans la journée"><span aria-hidden="true">+</span></button>` : ''}</div>`).join('');
    const labels = hours.map(h => `<span class="eq-hourlabel" style="grid-row:${rowOf(h)}">${h} h</span>`).join('');
    // Pas de case d’ajout sous une carte : les heures déjà occupées ne se touchent que par la carte.
    const taken = c => new Set(hours.filter(h => c.slots[h].length || c.busy.has(h)));
    const slots = write ? cols.map((c, i) => {const busy = taken(c); return hours.filter(h => !busy.has(h)).map(h => `<button type="button" class="eq-slot" style="grid-row:${rowOf(h)};grid-column:${i + 2}" data-team="plan-add" data-who="${e(c.name)}" data-hour="${h}" aria-label="Ajouter pour ${e(c.name)} à ${h} h"><span aria-hidden="true">+</span></button>`).join('');}).join('') : '';
    const lines = hours.map(h => `<span class="eq-line" style="grid-row:${rowOf(h)}" aria-hidden="true"></span>`).join('');
    const cards = cols.map((c, i) => hours.filter(h => c.slots[h].length).map(h => {
      const list = c.slots[h], end = Math.min(hours[hours.length - 1] + 1, Math.max(...list.map(x => x.end)));
      return `<div class="eq-stack" style="grid-row:${rowOf(h)} / span ${Math.max(1, end - h)};grid-column:${i + 2}">${list.map(entry => planCard(entry, {name: c.name})).join('')}</div>`;
    }).join('')).join('');
    const clock = new Date(now());
    const nowLine = day === today() && hours.includes(clock.getHours()) ? `<span class="eq-now" style="grid-row:${rowOf(clock.getHours())};--m:${(clock.getMinutes() / 60).toFixed(3)}" aria-hidden="true"><b>${fmt(`${clock.getHours()}:${String(clock.getMinutes()).padStart(2, '0')}`)}</b></span>` : '';
    return `<div class="eq-calwrap"><div class="eq-cal" style="--cols:${cols.length};--rows:${hours.length}" aria-label="Planning du ${e(longDay(day))}"><span class="eq-corner" aria-hidden="true"></span>${head}<span class="eq-daylabel">Journée</span>${allDay}${lines}${labels}${slots}${cards}${nowLine}</div></div>`;
  }

  function planningBody() {
    const day = planDay || today();
    const all = dayPlanning(data(), day, {people: people()});
    const plan = planPerson ? dayPlanning(data(), day, {people: people(), person: planPerson}) : all;
    const loose = all.columns.find(c => c.unassigned);
    const looseEntries = loose ? [...loose.none, ...Object.values(loose.slots).flat()] : [];
    const total = all.columns.reduce((n, c) => n + c.count, 0);
    const isToday = day === today();
    const summary = [`${all.people.length} ${all.people.length > 1 ? 'personnes' : 'personne'}`, total ? `${total} ${total > 1 ? 'travaux' : 'travail'}` : 'rien de prévu', looseEntries.length ? `${looseEntries.length} à répartir` : ''].filter(Boolean).join(' · ');
    const nav = `<div class="eq-top"><div class="eq-daynav"><button type="button" class="eq-arrow" data-team="plan-prev" aria-label="Jour précédent"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="eq-day"><small>${isToday ? 'Aujourd’hui' : day < today() ? 'Passé' : 'À venir'}</small><strong>${e(longDay(day))}</strong></span><button type="button" class="eq-arrow" data-team="plan-next" aria-label="Jour suivant"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>${isToday ? '' : '<button type="button" class="eq-today" data-team="plan-today">Revenir à aujourd’hui</button>'}<p class="eq-summary">${e(summary)}</p>${mounted && planPerson ? '<button type="button" class="eq-today" data-team="plan-person" data-who="">Toute l’équipe</button>' : ''}${actionsHtml()}</div>`;
    const chips = all.people.length > 1 ? `<div class="eq-people" role="group" aria-label="Afficher le planning de">${[{name: '', count: total}, ...all.people].map(p => `<button type="button" class="eq-chip" data-team="plan-person" data-who="${e(p.name)}" aria-pressed="${normalizeName(p.name) === normalizeName(planPerson)}">${p.name ? avatar(p.name) : ''}${p.name ? e(p.name) : 'Toute l’équipe'}${p.count ? ` <small>${p.count}</small>` : ''}</button>`).join('')}</div>` : '';
    const tray = looseEntries.length && !planPerson ? `<section class="eq-tray" aria-label="À répartir"><h2>À répartir <small>${looseEntries.length}</small></h2><div class="eq-traylist">${looseEntries.map(entry => planCard(entry, {loose: true})).join('')}</div></section>` : '';
    const cols = plan.columns.filter(c => !c.unassigned);
    if (!cols.length) return `${nav}${mounted ? '' : chips}${tray}<div class="eq-empty"><strong>${planPerson ? 'Rien de prévu pour cette personne ce jour-là.' : 'Votre équipe est vide.'}</strong><span>${planPerson ? 'Touchez « Ajouter une tâche » pour lui confier un travail.' : 'Ajoutez les personnes qui travaillent avec vous pour leur répartir les travaux.'}</span></div>${planPerson ? '' : addPersonHtml()}`;
    return `${nav}${mounted ? '' : chips}${tray}${calendarHtml(cols, visibleHours(plan), day)}${planPerson ? '' : addPersonHtml()}`;
  }

  // Dans la page, les actions de la fenêtre (Ajouter, SMS) passent sous l’en-tête.
  function actionsHtml() {
    if (!mounted || !canWrite()) return '';
    return `<button type="button" class="eq-addbtn" data-team="plan-add" data-who="${e(planPerson)}" data-hour=""><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="eq-addlabel">Ajouter une tâche</span></button>`;
  }

  function addPersonHtml() {
    return canWrite() ? `<form id="plan-person-form" class="eq-person-form" novalidate><label for="plan-person-name">Ajouter une personne à l’équipe</label><span class="eq-inline"><input id="plan-person-name" name="name" maxlength="60" autocomplete="off" placeholder="Prénom, ex. Paul"><button type="button" class="button secondary" data-team="plan-person-add">Ajouter</button></span><p class="form-error hidden" id="plan-person-error" role="alert"></p></form>` : '';
  }

  async function openPlanning(day = '') {
    await loadSheet('team-plan.css');
    if (day) planDay = day;
    planDay = planDay || today();
    modal('Planning de l’équipe', 'Répartissez les travaux du jour entre les personnes', `<div id="plan-body" class="eq-body">${planningBody()}</div>`,
      canWrite() ? `<button type="button" class="button primary" data-team="plan-add" data-who="${e(planPerson)}" data-hour="">Ajouter une tâche</button><button type="button" class="button secondary" data-msg="plan" data-date="${planDay}">Envoyer par SMS</button>` : '', 'large');
    if (!getMembers().length) loadMembers().then(list => {if (list.length) refreshPlanning();});
  }
  function refreshPlanning() {const body = doc.getElementById('plan-body'); if (body) body.innerHTML = planningBody();}

  // Onglet « Équipe » de Planning : le tableau occupe la page ; rappelé à chaque rendu de la vue Travaux.
  async function mount(root, day = '') {
    if (!root) return;
    await loadSheet('team-plan.css');
    if (day) planDay = day;
    planDay = planDay || today();
    const first = mounted !== root || !root.querySelector('#plan-body');
    mounted = root;
    if (first) {
      root.innerHTML = '<div id="plan-body" class="eq-body is-page"></div>';
      if (!getMembers().length) loadMembers().then(list => {if (list.length) refreshPlanning();});
    }
    const keep = doc.activeElement && root.contains(doc.activeElement) ? doc.activeElement : null;
    const scroller = root.querySelector('.eq-calwrap'), pos = scroller ? [scroller.scrollLeft, scroller.scrollTop] : null;
    refreshPlanning();
    const next = root.querySelector('.eq-calwrap');
    if (next && pos) [next.scrollLeft, next.scrollTop] = pos;
    else if (next && first) scrollToMorning(next);
    if (keep?.dataset?.team) root.querySelector(`[data-team="${keep.dataset.team}"]${keep.dataset.who !== undefined ? `[data-who="${CSS.escape(keep.dataset.who)}"]` : ''}`)?.focus?.();
  }
  // Première ouverture : la grille commence à l’heure actuelle (ou au premier travail du matin).
  // Sans tâche « Journée » et si le premier travail est hors de vue, la grille commence juste au-dessus de lui.
  function scrollToMorning(wrap) {
    if (wrap.querySelector('.eq-allday .eq-card')) return;
    const head = wrap.querySelector('.eq-colhead'), marks = [...wrap.querySelectorAll('.eq-stack, .eq-now')].map(el => el.offsetTop);
    if (!head || !marks.length || Math.min(...marks) + 80 <= wrap.clientHeight) return;
    wrap.scrollTop = Math.max(0, Math.min(...marks) - head.offsetHeight - 24);
  }
  const inPage = () => Boolean(mounted && mounted.isConnected && doc.getElementById('plan-body')?.closest('.eq-body.is-page'));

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
    const whoList = [...list.map(p => p.name), ...(chosen && !list.some(p => normalizeName(p.name) === normalizeName(chosen)) ? [chosen] : [])];
    const whoChip = (value, label, icon) => `<button type="button" class="choice-chip eq-whochip${normalizeName(value) === normalizeName(chosen) ? ' is-on' : ''}" data-value="${e(value)}" aria-pressed="${normalizeName(value) === normalizeName(chosen)}">${icon}${e(label)}</button>`;
    const whoChips = `<fieldset class="span-2 eq-whofield"><legend>Qui s’en occupe ?</legend><input type="hidden" name="who" value="${e(chosen)}"><div class="chip-choices" data-chip-target="who" role="group" aria-label="Personne">${whoChip('', 'À répartir', avatar('', true))}${whoList.map(n => whoChip(n, n, avatar(n))).join('')}</div></fieldset>`;
    const what = current
      ? `<p class="span-2 eq-what"><strong>${e(itemTitle(current, kind))}</strong>${current.parcelId ? ` · ${e(parcelName(current.parcelId))}` : ''}</p>`
      : `<fieldset class="span-2"><legend>Quel travail ? *</legend><input type="hidden" name="type" value="">
          <div class="chip-choices" data-chip-target="type" role="group" aria-label="Types de travail">${types.map(t => `<button type="button" class="choice-chip" data-value="${e(t)}" aria-pressed="false">${e(t)}</button>`).join('')}</div>
          <label class="team-other">Autre travail (écrivez ce que vous voulez)<input name="typeOther" maxlength="120" autocomplete="off" list="recent-work-types" placeholder="Ex. Curer les fossés, aller chercher l’engrais…"></label></fieldset>`;
    const parcelField = current ? '' : `<label class="span-2">Parcelle<select name="parcelId"><option value="">Aucune (tâche libre)</option>${parcels.map(p => `<option value="${e(p.id)}">${e(p.nom || 'Parcelle')}</option>`).join('')}</select></label>`;
    modal(current ? 'Modifier le planning' : 'Ajouter au planning', longDay(planDay || today()), `<form id="plan-entry-form" class="form-grid team-assign" novalidate>
      ${what}
      ${whoChips}
      <div class="span-2 eq-times"><label>Début<input name="startTime" type="time" value="${e(start)}"></label><label>Fin<input name="endTime" type="time" value="${e(end)}"></label></div>
      ${parcelField}
      ${machines.length ? `<label class="span-2">Matériel<select name="equipmentId"><option value="">Aucun</option>${machines.map(m => `<option value="${e(m.id)}" ${current?.equipmentId === m.id ? 'selected' : ''}>${e(m.nom || 'Matériel')}</option>`).join('')}</select></label>` : ''}
      <label class="span-2">Consigne<textarea name="instructions" rows="2" maxlength="1000" placeholder="Ex. Commencer par le bas, attention au fossé côté route.">${e(current?.instructions || '')}</textarea></label>
      <p class="span-2 form-error hidden" id="plan-entry-error" role="alert"></p></form>`,
    `<button type="button" class="button secondary" data-team="plan-back">${inPage() ? 'Annuler' : 'Retour au planning'}</button>${current ? `<button type="button" class="button secondary" data-action="${kind === 'task' ? 'edit-task' : 'edit-work'}" data-id="${e(id)}">Ouvrir la fiche</button>` : ''}<button type="button" class="button primary" data-team="plan-save" data-kind="${e(kind)}" data-id="${e(id)}">Enregistrer</button>`, 'small');
    const form = doc.getElementById('plan-entry-form');
    if (current) bindChipChoices(form);
    else {
      bindChipChoices(form);
      form.addEventListener('click', event => {if (event.target.closest('[data-chip-target="type"] .choice-chip')) form.elements.typeOther.value = '';});
      form.elements.typeOther.addEventListener('input', () => {
        if (!form.elements.typeOther.value) return;
        form.elements.type.value = '';
        for (const chip of form.querySelectorAll('[data-chip-target="type"] .choice-chip')) {chip.classList.remove('is-on'); chip.setAttribute('aria-pressed', 'false');}
      });
    }
  }

  async function savePlanEntry(kind, id) {
    const form = doc.getElementById('plan-entry-form'), error = doc.getElementById('plan-entry-error');
    if (!form) return;
    const fail = (message, field) => {error.textContent = message; error.classList.remove('hidden'); field?.focus?.();};
    const day = planDay || today();
    const name = form.elements.who.value;
    const uid = people().find(p => normalizeName(p.name) === normalizeName(name))?.id || '';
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
      item = name ? assignPatch(item, {name, id: uid, instructions, by: identity(), byId: uidOf(), now: now()}) : {...unassignPatch(item), instructions: String(instructions || '').trim().slice(0, 1000)};
      if (form.elements.equipmentId) item.equipmentId = form.elements.equipmentId.value;
      await store.upsert(collection(kind), item, {label: `Planning : ${itemTitle(item, kind)}${name ? ` (${name})` : ''}`});
      toast(name ? `${itemTitle(item, kind)} : confié à ${name}.` : `${itemTitle(item, kind)} : à répartir.`);
      if (inPage()) {closeModal(); refreshPlanning();} else openPlanning(day);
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
    else if (action === 'plan-back') {if (inPage()) closeModal(); else openPlanning(planDay || today());}
    else if (action === 'plan-person-add') addPerson();
    else if (action === 'plan-person') {
      planPerson = control.dataset.who || ''; refreshPlanning();
      [...doc.querySelectorAll('#plan-body [data-team="plan-person"]')].find(b => b.dataset.who === planPerson)?.focus();
    }
  });
  doc?.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.target?.tagName !== 'INPUT' || !event.target.closest?.('#plan-person-form')) return;
    event.preventDefault(); addPerson();
  });

  return {open: (day = '') => {planPerson = ''; return openPlanning(day);}, mount};
}
