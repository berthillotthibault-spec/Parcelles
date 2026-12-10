// 10.61 — Bottes au champ : poser un tas, le rentrer au stock, terminer un pressage (module différé « baleStacks »).
import {ctx} from './app-context.js';
import {html} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {saveFarmRecord} from './farm-records.js';
import {FORAGE_KIND, forageType} from './forage.js';
import {workActions} from './work-actions.js';
import {balesLeft} from './map-points.js';
import {BALE_PRODUCTS, baleProduct, balesText, stackTitle, parseBales, stacksLeft, stacksTotal, guessProduct, stackPatch, haulPlan,
  placedBales, finishBalingPlan} from './bale-stacks.js';

const $ = s => document.querySelector(s);
const fr1 = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 1});
const frDay = iso => (iso ? iso.split('-').reverse().join('/') : '');
const parcelName = id => ctx.parcelById(id)?.nom || '';
const allowed = operation => !ctx.store.writeGuard || ctx.store.writeGuard(operation);
const me = () => String(ctx.state().preferences?.teamIdentity || '').trim();

const productChips = current => html`<div class="field-label span-2"><span id="bale-product-label">Quoi ?</span>
  <div class="bale-products" role="group" aria-labelledby="bale-product-label">${BALE_PRODUCTS.map(p => html`<button type="button" class="bale-product${p.key === current ? ' is-on' : ''}" data-bale-product="${p.key}" aria-pressed="${p.key === current}"><span class="bale-pin is-${p.key}" aria-hidden="true"><i></i><i></i><i></i></span>${p.label}</button>`)}</div></div>`;
const countField = (label, value, {max = '', id = 'bale-count'} = {}) => html`<label class="span-2">${label}<input id="${id}" name="bales" type="number" inputmode="numeric" min="1" step="1" max="${max}" value="${value ?? ''}" autocomplete="off"></label>`;
const errorLine = html`<p class="form-error span-2 hidden" id="bale-error" role="alert"></p>`;
function fail(message) {
  const el = $('#bale-error');
  if (!el) return ctx.toast(message, 'error');
  el.textContent = message; el.classList.remove('hidden');
  $('#bale-count')?.focus();
}
function bindProducts(onChange = () => {}) {
  document.querySelectorAll('[data-bale-product]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-bale-product]').forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    onChange(b.dataset.baleProduct);
  }));
}
const chosenProduct = () => $('[data-bale-product].is-on')?.dataset.baleProduct || 'paille';
const readForm = () => ({bales: $('#bale-count')?.value, product: chosenProduct(), note: $('#bale-note')?.value || ''});
const prepare = () => loadSheet('bale-stacks.css');

/** Poser un tas : nombre et produit d'abord, puis l'endroit (position actuelle ou toucher sur la carte). */
export async function openNew({parcelId = null, product = ''} = {}) {
  await prepare();
  const parcel = parcelId ? parcelName(parcelId) : '';
  ctx.modal('Poser un tas de bottes', parcel || 'Le tas s’affiche sur la carte avec son nombre de bottes.', String(html`<form id="bale-form" class="form-grid" novalidate>
    ${countField('Nombre de bottes dans ce tas', '')}${productChips(product || guessProduct(ctx.state(), {parcelId}))}
    <label class="span-2">Note (facultatif)<input id="bale-note" maxlength="200" placeholder="Accès, bâche, côté de la route…"></label>${errorLine}</form>`),
  String(html`${navigator.geolocation ? html`<button type="button" class="button secondary" id="bale-here">À ma position</button>` : ''}<button type="button" class="button primary" id="bale-place">Choisir sur la carte</button>`), 'small');
  bindProducts();
  const draft = () => { try { return stackPatch(readForm(), null, {today: ctx.todayIso()}); } catch (error) { fail(error.message); return null; } };
  $('#bale-form').addEventListener('submit', event => { event.preventDefault(); $('#bale-place').click(); });
  $('#bale-place').onclick = () => { const d = draft(); if (d) ctx.startMapPointPlacement({draft: d}); };
  $('#bale-here')?.addEventListener('click', event => {
    const d = draft(), button = event.currentTarget;
    if (!d) return;
    button.disabled = true; button.textContent = 'Position…';
    navigator.geolocation.getCurrentPosition(async pos => {
      const coords = {latitude: pos.coords.latitude, longitude: pos.coords.longitude};
      try {
        const near = ctx.nearestParcel(coords, ctx.state());
        const saved = await ctx.store.upsert('points', {...d, ...coords, parcelId: near?.distance < 100 ? near.parcel.id : parcelId, source: 'local'}, {label: `Tas posé : ${stackTitle(d)}`});
        ctx.closeModal(); ctx.savedToast(`Tas de ${stackTitle(saved)} posé ici.`);
      } catch (error) { fail(error.message); button.disabled = false; button.textContent = 'À ma position'; }
    }, () => { button.disabled = false; button.textContent = 'À ma position'; fail('Position introuvable : choisissez l’endroit sur la carte.'); }, {enableHighAccuracy: true, timeout: 12000, maximumAge: 15000});
  });
}

export async function openEdit(id) {
  await prepare();
  const point = ctx.store.get('points', id);
  if (!point) return ctx.toast('Ce tas n’est plus disponible.', 'error');
  ctx.parcelMap.map?.closePopup();
  ctx.modal('Modifier le tas', parcelName(point.parcelId) || 'Tas de bottes', String(html`<form id="bale-form" class="form-grid" novalidate>
    ${countField('Bottes encore au champ', balesLeft(point))}${productChips(baleProduct(point.product).key)}
    <label class="span-2">Note (facultatif)<input id="bale-note" maxlength="200" value="${point.note || ''}"></label>${errorLine}</form>`),
  `<button type="button" class="button danger" id="bale-delete">Supprimer</button><button type="button" class="button primary" id="bale-save">Enregistrer</button>`, 'small');
  bindProducts();
  $('#bale-delete').onclick = () => ctx.confirmDelete('points', id, 'ce tas de bottes');
  $('#bale-form').addEventListener('submit', event => { event.preventDefault(); $('#bale-save').click(); });
  $('#bale-save').onclick = async () => {
    try {
      const next = stackPatch(readForm(), ctx.store.get('points', id) || point, {today: ctx.todayIso()});
      await ctx.store.upsert('points', next, {label: `Tas modifié : ${stackTitle(next)}`});
      ctx.closeModal(); ctx.savedToast('Tas enregistré.');
    } catch (error) { fail(error.message); }
  };
}

/** Rentrer un tas : tout ou partie, ajouté à un article de stock compté en bottes. */
export async function openHaul(id) {
  await prepare();
  const point = ctx.store.get('points', id);
  if (!point || !balesLeft(point)) return ctx.toast('Ce tas est déjà rentré.', 'info');
  ctx.parcelMap.map?.closePopup();
  const left = balesLeft(point), label = baleProduct(point.product).label;
  const canStock = allowed({entity: 'stockMovements', action: 'create'}) && allowed({entity: 'stockItems', action: 'update'}) && allowed({entity: 'stockItems', action: 'create'});
  ctx.modal('Rentrer les bottes', [parcelName(point.parcelId), stackTitle(point)].filter(Boolean).join(' · '), String(html`<form id="bale-form" class="form-grid" novalidate>
    ${countField('Bottes rentrées', left, {max: left})}
    <label class="span-2">Date<input id="bale-date" type="date" value="${ctx.todayIso()}" max="${ctx.todayIso()}"></label>
    <p class="form-note span-2">${canStock ? `Elles s’ajoutent au stock « ${label} en bottes ».` : 'Votre rôle ne modifie pas le stock : le tas est mis à jour, un responsable ajoutera les bottes au stock.'}</p>${errorLine}</form>`),
  `<button type="button" class="button secondary" data-action="close-modal">Annuler</button><button type="button" class="button primary" id="bale-haul">Rentrer</button>`, 'small');
  const button = $('#bale-haul');
  $('#bale-form').addEventListener('submit', event => { event.preventDefault(); button.click(); });
  button.onclick = async () => {
    const store = ctx.store, before = store.get('points', id);
    let plan;
    try {
      if (!before) throw new Error('Ce tas n’est plus disponible.');
      const date = $('#bale-date').value || ctx.todayIso();
      if (date > ctx.todayIso()) throw new Error('La date est dans le futur.');
      plan = haulPlan(ctx.state(), before, {bales: $('#bale-count').value, date, by: me()});
      button.disabled = true;
      let item = null;
      await store.upsert('points', plan.point, {label: `${balesText(plan.bales)} rentrées`});
      if (canStock) {
        try {
          item = plan.newItem ? await store.upsert('stockItems', plan.item, {label: `Stock créé : ${plan.item.name}`}) : plan.item;
          await store.recordStockMovement({stockItemId: item.id, type: 'Entrée', date, quantity: plan.bales, note: ['Rentrée du champ', parcelName(before.parcelId)].filter(Boolean).join(' · ')});
        } catch (error) { await store.upsert('points', before, {label: 'Rentrée annulée'}); throw error; }
      }
      ctx.closeModal();
      ctx.toast(plan.emptied ? `Tas rentré : ${balesText(plan.bales)}.` : `${balesText(plan.bales)} rentrées, il en reste ${balesLeft(plan.point)}.`, 'success', {label: 'Annuler', run: async () => {
        if (item) await store.recordStockMovement({stockItemId: item.id, type: 'Sortie', date, quantity: plan.bales, note: 'Annulation de la rentrée'});
        await store.upsert('points', {...store.get('points', id), bales: before.bales, hauls: before.hauls || []}, {label: 'Rentrée annulée'});
      }});
    } catch (error) { button.disabled = false; fail(error.message); }
  };
}

/** Liste des tas au champ : total par produit, puis chaque tas avec ses actions. */
export async function openList() {
  await prepare();
  const stacks = stacksLeft(ctx.state()).sort((a, b) => parcelName(a.parcelId).localeCompare(parcelName(b.parcelId), 'fr') || balesLeft(b) - balesLeft(a));
  const totals = BALE_PRODUCTS.map(p => [p, stacksTotal(stacks.filter(s => baleProduct(s.product).key === p.key))]).filter(([, n]) => n);
  ctx.modal('Bottes au champ', stacks.length ? `${stacks.length} tas · ${balesText(stacksTotal(stacks))}` : 'Aucun tas à rentrer', String(html`
    ${totals.length ? html`<div class="bale-totals">${totals.map(([p, n]) => html`<div><span class="bale-pin is-${p.key}" aria-hidden="true"><i></i><i></i><i></i></span><strong>${n}</strong><small>${p.label}</small></div>`)}</div>` : ''}
    <div class="stack-list">${stacks.length ? stacks.map(s => html`<div class="list-row bale-row"><div><strong>${stackTitle(s)}</strong><small>${[parcelName(s.parcelId), s.date ? `posé le ${frDay(s.date)}` : '', s.note].filter(Boolean).join(' · ')}</small></div>
      <div class="bale-row-actions"><button type="button" class="small-button" data-action="bale-show" data-id="${s.id}">Voir</button><button type="button" class="small-button" data-action="bale-haul" data-id="${s.id}">Rentrer</button></div></div>`)
    : html`<p class="empty-state">Posez un tas depuis la carte ou à la fin d’un pressage : il apparaît ici jusqu’à ce qu’il soit rentré.</p>`}</div>`),
  `<button type="button" class="button secondary" data-action="close-modal">Fermer</button><button type="button" class="button primary" data-action="bale-new">Poser un tas</button>`, 'small');
}

export function showOnMap(id) {
  const point = ctx.store.get('points', id);
  if (!point) return;
  ctx.closeModal(); ctx.switchView('map');
  requestAnimationFrame(() => { ctx.parcelMap.map?.setView([Number(point.latitude), Number(point.longitude)], 17); ctx.parcelMap.flashPoint?.(id); });
}

/** Fin de pressage : produit, nombre (prérempli par les tas posés) et bottes par hectare. */
export async function finishBaling(work, {openDetails = () => {}} = {}) {
  await prepare();
  const data = ctx.state(), today = ctx.todayIso(), parcel = ctx.parcelById(work.parcelId), area = Number(parcel?.surfaceHa) || 0;
  let product = guessProduct(data, {type: `${work.type || ''} ${work.note || ''}`, parcelId: work.parcelId});
  const placedOf = key => (work.parcelId ? placedBales(data, work.parcelId, {product: key, today}) : 0);
  // Produit des tas déjà posés sur la parcelle, s'il n'y en a qu'un seul.
  const placedProducts = BALE_PRODUCTS.filter(p => placedOf(p.key));
  if (placedProducts.length === 1) product = placedProducts[0].key;
  ctx.modal('Pressage terminé', [work.type, parcel?.nom, area ? `${fr1.format(area)} ha` : ''].filter(Boolean).join(' · '), String(html`<form id="bale-form" class="form-grid" novalidate>
    ${productChips(product)}${countField('Nombre de bottes sur la parcelle', placedOf(product) || work.bales || '')}
    <p class="form-note span-2" id="bale-info" aria-live="polite"></p>
    <label class="span-2">Fait le<input id="bale-date" type="date" value="${today}" max="${today}"></label>${errorLine}
    <button type="button" class="text-button span-2 bale-details" id="bale-details">Modifier les détails du travail</button></form>`),
  `<button type="button" class="button secondary" id="bale-skip">Terminer sans compter</button><button type="button" class="button primary" id="bale-done">C’est fait</button>`, 'small');
  const input = $('#bale-count'), info = $('#bale-info');
  let touched = false;
  const refresh = () => {
    const key = chosenProduct(), n = parseBales(input.value), placed = placedOf(key);
    const lines = [placed ? `${balesText(placed)} déjà posées en tas.` : '', n && area ? `${fr1.format(n / area)} bottes/ha.` : ''];
    if (n) {
      try {
        const plan = finishBalingPlan(data, work, {bales: n, product: key, date: $('#bale-date').value || today});
        if (plan.mode === 'update') lines.push(`La récolte du ${frDay(plan.existing.date)} (${balesText(plan.existing.bales)}) reçoit ce comptage.`);
        else if (plan.mode === 'kept') lines.push('La récolte déjà saisie en tonnes est conservée.');
        else lines.push(`Récolte enregistrée : ≈ ${fr1.format(plan.record.tms)} t de matière sèche.`);
      } catch { /* saisie incomplète : message à l'enregistrement */ }
    }
    info.textContent = lines.filter(Boolean).join(' ');
  };
  bindProducts(key => { if (!touched) input.value = placedOf(key) || ''; refresh(); });
  input.addEventListener('input', () => { touched = true; refresh(); });
  $('#bale-date').addEventListener('change', refresh);
  refresh();
  $('#bale-form').addEventListener('submit', event => { event.preventDefault(); $('#bale-done').click(); });
  $('#bale-details').onclick = () => { ctx.closeModal(); openDetails(); };
  $('#bale-skip').onclick = () => { ctx.closeModal(); workActions['finish-work']({id: work.id, control: {dataset: {plainFinish: '1'}, classList: {add() {}}}}); };
  $('#bale-done').onclick = async event => {
    const button = event.currentTarget, store = ctx.store;
    try {
      const current = store.get('interventions', work.id);
      if (!current) throw new Error('Ce travail n’est plus disponible.');
      const date = $('#bale-date').value || today;
      if (date > today) throw new Error('La date est dans le futur.');
      const plan = finishBalingPlan(ctx.state(), current, {bales: input.value, product: chosenProduct(), date});
      button.disabled = true;
      await store.upsert('interventions', plan.work, {label: `Travail terminé : ${current.type}`});
      let saved = null;
      if (plan.record) {
        try { saved = await saveFarmRecord(store, FORAGE_KIND, plan.record, plan.existing); }
        catch (error) { await store.upsert('interventions', current, {label: 'Statut restauré'}); throw error; }
      }
      ctx.closeModal();
      const type = forageType(plan.work.baleProduct)?.label || 'Bottes';
      ctx.toast(`${type} : ${balesText(plan.work.bales)}${plan.perHa ? `, ${fr1.format(plan.perHa)} par hectare` : ''}.`, 'success', {label: 'Annuler', run: async () => {
        if (store.get('interventions', current.id)) await store.upsert('interventions', {...current, bales: current.bales ?? null, baleProduct: current.baleProduct ?? null}, {label: 'Statut restauré'});
        if (plan.existing) await store.upsert('integrationImports', plan.existing, {label: 'Récolte restaurée'});
        else if (saved && allowed({entity: 'integrationImports', action: 'delete', entityId: saved.id})) await store.remove('integrationImports', saved.id);
      }});
    } catch (error) { button.disabled = false; fail(error.message); }
  };
}
