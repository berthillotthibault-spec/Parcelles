// Recopier un registre papier : une ligne du cahier à la fois, plusieurs parcelles d'un coup. Chargé avec le registre
// officiel (phyto-register-ui.js). Les règles sont dans register-catchup.js.
import {ctx} from './app-context.js';
import {escapeHtml as e, formatNumber, normalize} from './utils.js';
import {catchupWorks, DOSE_UNITS, knownProducts, sheetTotals} from './register-catchup.js';

const SEARCH_FROM = 12;
let session = {year: 0, date: '', operator: '', onBack: null};

export function openCatchup({year, onBack = null}) {
  const operator = ctx.state().preferences?.defaultOperator || '';
  session = {year: Number(year), date: session.year === Number(year) ? session.date : '', operator: session.operator || operator, onBack};
  render();
}

const dayLabel = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {weekday: 'short', day: 'numeric', month: 'short'});

function linesHtml(state) {
  const {lines, works} = sheetTotals(state, session.year);
  if (!lines.length) return '<p class="pr-note">Vos lignes recopiées s’afficheront ici.</p>';
  return `<h3>${lines.length} ligne${lines.length > 1 ? 's' : ''} · ${works} traitement${works > 1 ? 's' : ''}</h3><ul class="pr-list pr-clines">${lines.slice(0, 30).map(l =>
    `<li><button type="button" class="pr-row" data-action="edit-work" data-id="${e(l.ids[0])}"><strong>${e(dayLabel(l.date))} · ${e(l.product)}</strong><span>${e(l.parcels)}</span></button></li>`).join('')}</ul>`;
}

function render() {
  const state = ctx.state(), parcels = (state.parcelles || []).filter(p => !p.deletedAt && !p.archived)
    .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', {numeric: true}));
  const products = knownProducts(state), today = ctx.todayIso(), last = `${session.year}-12-31`;
  ctx.modal('Recopier un registre papier', `Traitements ${session.year}. Rien n’est retiré de votre stock.`, `<form id="pr-cform" class="pr-cform" novalidate>
      <div class="form-grid">
        <label>Date *<input name="date" type="date" min="${session.year}-01-01" max="${last < today ? last : today}" value="${e(session.date)}"></label>
        <label>Produit *<input name="product" list="pr-cproducts" autocomplete="off" placeholder="Nom de l’étiquette"></label>
        <datalist id="pr-cproducts">${products.map(p => `<option value="${e(p.name)}">`).join('')}</datalist>
        <div class="pr-cpair"><label>N° AMM *<input name="amm" inputmode="numeric" autocomplete="off" placeholder="7 chiffres"></label>
          <label>Dose *<input name="dose" inputmode="decimal" autocomplete="off" placeholder="1,5"></label></div>
        <div class="field-label"><span>Unité *</span><input type="hidden" name="doseUnit" value="${e(DOSE_UNITS[0])}"><div class="chip-choices" data-chip-target="doseUnit">${DOSE_UNITS.map((u, i) =>
          `<button type="button" class="choice-chip${i ? '' : ' is-on'}" data-value="${e(u)}" aria-pressed="${!i}">${e(u)}</button>`).join('')}</div></div>
        <div class="pr-cpair"><label>Cible<input name="target" autocomplete="off" placeholder="Septoriose, chardon…"></label>
          <label>Applicateur<input name="operator" autocomplete="name" value="${e(session.operator)}"></label></div>
      </div>
      <fieldset class="pr-cparcels"><legend>Parcelles traitées *</legend>
        ${parcels.length > SEARCH_FROM ? '<input type="search" class="pr-csearch" placeholder="Rechercher une parcelle" aria-label="Rechercher une parcelle">' : ''}
        <div class="pr-cgrid">${parcels.map(p => `<label class="pr-cparcel" data-name="${e(normalize(p.nom))}"><input type="checkbox" name="parcelIds" value="${e(p.id)}"><span>${e(p.nom || 'Parcelle')}<small>${e(p.culture || '')}${p.culture ? ' · ' : ''}${formatNumber(p.surfaceHa)} ha</small></span></label>`).join('')}</div>
        <label class="pr-csurface" hidden>Surface traitée (ha)<input name="surface" inputmode="decimal" autocomplete="off"></label>
      </fieldset>
      <p class="form-error" role="alert" hidden></p>
    </form>
    <section class="pr-cdone" id="pr-cdone" aria-live="polite">${linesHtml(state)}</section>`,
  '<button type="submit" form="pr-cform" class="button primary">Enregistrer la ligne</button><button type="button" class="button secondary" id="pr-cback">J’ai fini</button>', 'page');
  bind(products);
}

function setUnit(form, unit) {
  form.elements.doseUnit.value = unit;
  form.querySelectorAll('[data-chip-target="doseUnit"] .choice-chip').forEach(chip => {
    const on = chip.dataset.value === unit; chip.classList.toggle('is-on', on); chip.setAttribute('aria-pressed', String(on));
  });
}

function bind(products) {
  const form = document.getElementById('pr-cform'), el = form.elements;
  form.querySelectorAll('.choice-chip').forEach(chip => { chip.onclick = () => setUnit(form, chip.dataset.value); });
  // Produit connu : son AMM, sa dose et son unité reviennent, sans écraser ce qui est déjà écrit.
  el.product.addEventListener('change', () => {
    const known = products.find(p => normalize(p.name) === normalize(el.product.value));
    if (!known) return;
    if (!el.amm.value) el.amm.value = known.amm;
    if (!el.dose.value && known.dose !== null) el.dose.value = String(known.dose).replace('.', ',');
    if (DOSE_UNITS.includes(known.doseUnit)) setUnit(form, known.doseUnit);
    if (!el.target.value) el.target.value = known.target;
  });
  const surface = form.querySelector('.pr-csurface');
  form.addEventListener('change', event => {
    if (event.target.name !== 'parcelIds') return;
    const chosen = [...form.querySelectorAll('[name="parcelIds"]:checked')];
    surface.hidden = chosen.length !== 1;
    el.surface.value = ''; el.surface.placeholder = chosen.length === 1 ? formatNumber(ctx.state().parcelles.find(p => p.id === chosen[0].value)?.surfaceHa) : '';
  });
  form.querySelector('.pr-csearch')?.addEventListener('input', event => {
    const query = normalize(event.target.value);
    form.querySelectorAll('.pr-cparcel').forEach(p => { p.hidden = Boolean(query) && !p.dataset.name.includes(query) && !p.querySelector('input').checked; });
  });
  form.addEventListener('submit', save);
  document.getElementById('pr-cback').onclick = () => session.onBack?.();
}

async function save(event) {
  event.preventDefault();
  const form = event.currentTarget, el = form.elements, error = form.querySelector('.form-error'), data = new FormData(form);
  const line = {...Object.fromEntries(data), parcelIds: data.getAll('parcelIds')};
  const result = catchupWorks(ctx.state(), line, {today: ctx.todayIso()});
  error.hidden = !result.error; error.textContent = result.error;
  if (result.error) { (result.field === 'parcelIds' ? form.querySelector('[name="parcelIds"]') : el[result.field])?.focus?.(); return; }
  try { await ctx.store.upsertMany('interventions', result.works, {label: `Registre papier : ${line.product.trim()}`}); }
  catch (failure) { error.textContent = failure?.message || 'Ligne non enregistrée.'; error.hidden = false; return; }
  Object.assign(session, {date: line.date, operator: line.operator});
  ctx.toast(`${line.product.trim()} noté sur ${result.works.length} parcelle${result.works.length > 1 ? 's' : ''}.${result.skipped ? ` ${result.skipped} déjà dans le registre.` : ''}`);
  render();
  document.querySelector('#pr-cform [name="date"]')?.focus({preventScroll: true});
}
