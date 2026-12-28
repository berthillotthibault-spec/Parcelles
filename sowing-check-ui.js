// Semis à vérifier (10.69.0) : carte d'accueil et fenêtre de correction. Règles dans sowing-check.js. Module différé.
import {ctx} from './app-context.js';
import {html} from './safe-html.js';
import {uid} from './utils.js';
import {wrongSowings, sowingFixes, sowingHome} from './sowing-check.js';
import {renderHomeNotice} from './home-notice.js';

const TITLE = 'Semis à vérifier', TYPES = ['interventions', 'rotations', 'parcelles'];
const frDate = iso => iso.split('-').reverse().join('/');
const plural = n => `${n} semis corrigé${n > 1 ? 's' : ''}`;

export function renderSowingHome(state, {allowed = true} = {}) {
  renderHomeNotice({boxId: 'home-sowings', key: 'parcelles:semis-plus-tard', label: TITLE, action: 'check-sowings', card: allowed ? sowingHome(state) : null});
}

export function openSowingCheck() {
  const items = wrongSowings(ctx.state());
  if (!items.length) { ctx.modal(TITLE, '', '<p class="empty-state">Tous vos semis portent la bonne culture.</p>', '<button class="button secondary" data-action="close-modal">Fermer</button>', 'small'); return; }
  const choices = new Map(items.filter(i => i.suggestion).map(i => [i.work.id, i.suggestion]));
  const pill = (item, crop, label = crop) => html`<button type="button" class="qw-pill${choices.get(item.work.id) === crop ? ' is-on' : ''}" data-crop="${crop}" aria-pressed="${String(choices.get(item.work.id) === crop)}">${label}</button>`;
  const row = item => html`<section class="sowing-row" data-sowing="${item.work.id}" role="group" aria-label="${`${item.work.type}, ${item.parcel.nom || 'parcelle'}`}">
    <p><strong>${item.work.type} · ${item.parcel.nom || 'Parcelle'}</strong><small>${frDate(item.date)}, noté « ${item.noted} »</small></p>
    <div class="qw-dates">${[item.suggestion, ...(item.suggestion ? [] : item.crops)].filter(Boolean).map(c => pill(item, c))}${pill(item, item.noted, `Garder ${item.noted}`)}</div></section>`;
  ctx.modal(TITLE, 'La culture notée n’est pas celle du travail. Rien ne change sans votre accord.',
    String(html`<div class="stack-list sowing-check">${items.map(row)}</div><p class="form-note">La culture de la parcelle et la rotation suivent, sauf si un autre semis a eu lieu depuis.</p><p class="form-error" role="alert"></p>`),
    '<button class="button secondary" data-action="close-modal">Plus tard</button><button class="button primary" id="sowing-fix">Corriger</button>', 'small');
  const root = document.querySelector('.sowing-check'), save = document.querySelector('#sowing-fix');
  const label = () => {
    const fixes = items.filter(i => choices.has(i.work.id) && choices.get(i.work.id) !== i.noted).length;
    save.textContent = fixes ? `Corriger ${fixes} semis` : 'Enregistrer'; save.disabled = !choices.size;
  };
  root.onclick = event => {
    const button = event.target.closest('[data-crop]'); if (!button) return;
    const group = button.closest('[data-sowing]');
    choices.set(group.dataset.sowing, button.dataset.crop);
    for (const b of group.querySelectorAll('[data-crop]')) { const on = b === button; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }
    label();
  };
  save.onclick = async () => {
    save.disabled = true;
    try { await apply(choices); } catch (error) { const box = document.querySelector('#modal-root .form-error'); if (box) box.textContent = error?.message || 'Correction impossible.'; label(); }
  };
  label();
}

async function apply(choices) {
  const {sowingWrites} = await import('./quick-work.js'), {store} = ctx;
  const {fixed, ...writes} = sowingFixes(ctx.state(), choices, {today: ctx.todayIso(), sowingWrites});
  for (const rotation of writes.rotations) rotation.id ||= uid('rotation');
  const before = TYPES.map(type => writes[type].map(e => ({id: e.id, old: store.get(type, e.id) && {...(type === 'interventions' ? {cropChecked: ''} : {}), ...store.get(type, e.id)}})));
  for (const type of TYPES) if (writes[type].length) await store.upsertMany(type, writes[type], {label: fixed ? plural(fixed) : 'Semis vérifiés'});
  ctx.closeModal();
  if (!fixed) { ctx.toast('Semis vérifiés : rien n’a changé.', 'success'); return; }
  ctx.toast(`${plural(fixed)}.`, 'success', {label: 'Annuler', run: async () => {
    for (const [i, type] of TYPES.entries()) {
      const old = before[i].filter(e => e.old).map(e => e.old);
      if (old.length) await store.upsertMany(type, old, {label: 'Correction des semis annulée'});
      for (const e of before[i]) if (!e.old) await store.remove(type, e.id);
    }
    ctx.toast('Correction annulée.');
  }});
}
