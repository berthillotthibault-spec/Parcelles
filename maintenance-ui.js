// 10.61 — Entretien d'un engin : saisie (formulaire sorti d'app.js) et échéances par opération, en heures, à une date
// ou en bottes pour une presse. Module différé (clé « maintenance ») ; logique dans materiel-refonte-model.js.
import {ctx} from './app-context.js';
import {html} from './safe-html.js';
import {normalize, toNumber, toNullableNumber, formatNumber, localDate} from './utils.js';
import {draftKey, persistFormDraft} from './form-drafts.js';
import {maintenanceDefaults} from './smart-defaults.js';
import {maintenanceDues, dueText, machineDuePatch, isBaler, baleCounter} from './materiel-refonte-model.js';

const $ = s => document.querySelector(s);
export const OPERATIONS = ['Vidange', 'Filtres', 'Graissage', 'Courroies', 'Pneus', 'Freins', 'Contrôle technique', 'Réparation', 'Autre'];
const live = list => (list || []).filter(x => x && !x.deletedAt);
const recordsOf = id => live(ctx.state().maintenanceRecords).filter(r => r.equipmentId === id);
const duesOf = m => maintenanceDues(m, recordsOf(m.id), {today: ctx.todayIso(), works: live(ctx.state().interventions)});

/** Bloc « À prévoir » de la fiche d'un engin. */
export function duesHtml(machine) {
  const dues = duesOf(machine), counter = baleCounter(machine, live(ctx.state().interventions));
  if (!dues.length && counter === null) return '';
  return String(html`<h3>À prévoir</h3>${counter !== null ? html`<p class="form-note">Compteur de bottes : ${formatNumber(counter)}</p>` : ''}
    <div class="stack-list">${dues.length ? dues.map(d => html`<div class="list-row"><div><strong>${d.type}</strong><small>${dueText(d, {fmt: formatNumber, dateFr: localDate})}</small></div>
      <div><span class="badge ${d.level === 'late' ? 'danger' : d.level === 'soon' ? 'warning' : ''}">${d.level === 'late' ? 'À faire' : d.level === 'soon' ? 'Bientôt' : 'Prévu'}</span>
        <button type="button" class="small-button" data-action="new-maintenance" data-id="${machine.id}" data-type="${d.type}">Fait</button></div></div>`)
    : html`<div class="empty-state">Aucune échéance : indiquez-la en enregistrant un entretien.</div>`}</div>`);
}

export function openMaintenanceForm(equipmentId, record = null, {returnTo = 'detail', type = ''} = {}) {
  const store = ctx.store, m = store.get('materiels', equipmentId), fmt = formatNumber;
  if (!m) return;
  const back = () => (returnTo === 'list' ? ctx.openEquipment() : ctx.openEquipmentDetail(equipmentId));
  const works = live(ctx.state().interventions), baler = isBaler(m), counter = baleCounter(m, works);
  const r = record || {equipmentId, date: ctx.todayIso(), meter: m.currentMeter ?? '', type: type || 'Entretien', cost: 0, note: '', nextDue: '', bales: counter ?? ''};
  const defaults = kind => maintenanceDefaults(ctx.state(), equipmentId, kind, {today: ctx.todayIso()});
  const md = record ? {interval: null, counter: null} : defaults(r.type);
  const meterChip = md.counter && String(md.counter.value) !== String(r.meter ?? '');
  const operations = [...new Set([...OPERATIONS, r.type && r.type !== 'Entretien' ? r.type : ''].filter(Boolean))];
  const gap = (next, base) => (toNullableNumber(next) !== null && toNullableNumber(base) !== null ? Math.max(0, toNumber(next) - toNumber(base)) : '');
  ctx.modal(record ? 'Modifier l’entretien' : 'Nouvel entretien', m.nom, String(html`<form id="maintenance-form" class="form-grid">
    <div class="field-label span-2"><span>Opération *</span><input type="hidden" name="type" value="${r.type && r.type !== 'Entretien' ? r.type : ''}"><div class="chip-choices" data-chip-target="type">${operations.map(o => html`<button type="button" class="choice-chip${r.type === o ? ' is-on' : ''}" data-value="${o}" aria-pressed="${r.type === o}">${o}</button>`)}</div></div>
    <label>Date<input name="date" type="date" value="${r.date || ctx.todayIso()}"></label>
    <label>Compteur (h)<input name="meter" type="number" min="0" step="any" inputmode="decimal" value="${r.meter ?? ''}"></label>
    ${meterChip ? html`<div class="field-label"><span>Compteur estimé</span><div class="chip-choices" role="group"><button type="button" class="choice-chip" data-md-meter="${md.counter.value}" title="${md.counter.from}" aria-pressed="false">${fmt(md.counter.value)} h</button></div><small class="form-note">${md.counter.from}</small></div>` : ''}
    ${baler ? html`<label>Compteur de bottes<input name="bales" type="number" min="0" step="1" inputmode="numeric" value="${r.bales ?? ''}"></label>` : ''}
    <label>Coût (€)<input name="cost" type="number" min="0" step=".01" inputmode="decimal" value="${r.cost ?? 0}"></label>
    <fieldset class="span-2 form-grid maintenance-next"><legend>À refaire (facultatif)</legend>
      <label>À (h compteur)<input name="nextDue" type="number" min="0" step="any" inputmode="decimal" value="${r.nextDue ?? ''}"></label>
      <label>Le<input name="nextDate" type="date" value="${r.nextDate || ''}"></label>
      ${baler ? html`<label class="span-2">Dans combien de bottes<input name="baleGap" type="number" min="1" step="1" inputmode="numeric" value="${gap(r.nextBales, r.bales)}" placeholder="Ex. 5000 (graissage des noueurs)"></label>` : ''}
      <p class="form-note span-2">Plusieurs échéances possibles : la première atteinte prévient.</p></fieldset>
    <label class="span-2">Pièces / commentaire<textarea name="note">${r.note || ''}</textarea></label>
    <p class="form-error span-2 hidden" id="maintenance-error" role="alert"></p></form>`),
  String(html`<button class="button secondary" id="cancel-maintenance">Annuler</button>${record ? html`<button class="button danger" id="delete-maintenance">Supprimer</button>` : ''}<button class="button primary" id="save-maintenance">Enregistrer</button>`), 'small');

  const form = $('#maintenance-form'), error = $('#maintenance-error');
  const fail = (message, focus) => { error.textContent = message; error.classList.remove('hidden'); error.scrollIntoView?.({block: 'center', behavior: 'smooth'}); focus?.focus?.({preventScroll: true}); };
  ctx.bindChipChoices(form);
  form.querySelector('[data-md-meter]')?.addEventListener('click', event => {
    const b = event.currentTarget;
    form.elements.meter.value = b.dataset.mdMeter; form.elements.meter.dispatchEvent(new Event('input', {bubbles: true}));
    b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true');
  });
  const suggestNext = () => {
    const interval = defaults(form.elements.type.value).interval, raw = form.elements.meter.value, meter = Number(raw);
    form.elements.nextDue.placeholder = interval?.unit === 'h' && raw !== '' && Number.isFinite(meter) ? `Habituel ${fmt(meter + interval.value)} h` : '';
    form.elements.nextDue.title = interval ? `Tous les ${fmt(interval.value)} ${interval.unit} (${interval.from})` : '';
  };
  form.querySelector('[data-chip-target="type"]').addEventListener('click', suggestNext);
  if (!record) suggestNext();
  const draft = persistFormDraft(form, draftKey('maintenanceRecords', r.id || `nouveau-${equipmentId}`), {cancelSelector: '#cancel-maintenance'});
  $('#cancel-maintenance').onclick = back;
  $('#save-maintenance').onclick = async event => {
    const button = event.currentTarget, v = Object.fromEntries(new FormData(form));
    if (!String(v.type || '').trim()) return fail('Champ obligatoire : Opération', form.querySelector('[data-chip-target="type"] button'));
    const meter = toNullableNumber(v.meter), nextDue = toNullableNumber(v.nextDue), bales = baler ? toNullableNumber(v.bales) : r.bales ?? null, baleGap = toNullableNumber(v.baleGap);
    if (nextDue !== null && meter !== null && nextDue <= meter) return fail('L’échéance en heures doit dépasser le compteur.', form.elements.nextDue);
    if (v.nextDate && v.nextDate <= v.date) return fail('La date à refaire doit suivre celle de l’entretien.', form.elements.nextDate);
    if (baleGap !== null && bales === null) return fail('Indiquez d’abord le compteur de bottes.', form.elements.bales);
    button.disabled = true;
    try {
      await store.upsert('maintenanceRecords', {...r, equipmentId, type: v.type, date: v.date || ctx.todayIso(), meter, cost: toNumber(v.cost), note: v.note, nextDue, nextDate: v.nextDate || null,
        bales, nextBales: baleGap !== null ? bales + baleGap : baler ? null : r.nextBales ?? null, multiDue: true}, {label: `Entretien enregistré : ${m.nom}`});
      const patch = {...store.get('materiels', equipmentId)};
      if (v.type === 'Réparation' && normalize(patch.status).includes('panne')) patch.status = '';
      if (meter !== null && (toNullableNumber(patch.currentMeter) === null || meter > toNumber(patch.currentMeter))) patch.currentMeter = meter;
      // Le relevé de bottes remplace le comptage automatique à partir de sa date.
      if (baler && bales !== null && (toNullableNumber(patch.baleMeter) === null || String(v.date) >= String(patch.baleMeterDate || ''))) Object.assign(patch, {baleMeter: bales, baleMeterDate: v.date || ctx.todayIso()});
      await store.upsert('materiels', {...patch, ...machineDuePatch(patch, recordsOf(equipmentId))}, {label: `Échéances mises à jour : ${m.nom}`});
      draft.clear(); ctx.closeModal(); back(); ctx.savedToast('Entretien enregistré.');
    } catch (failure) { button.disabled = false; fail(failure.message); }
  };
  $('#delete-maintenance')?.addEventListener('click', () => ctx.confirmDelete('maintenanceRecords', r.id, 'cet entretien'));
}
