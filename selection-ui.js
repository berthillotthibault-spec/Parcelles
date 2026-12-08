// Phase 2 (feuille de route 11) : sélection multiple, partout où une ligne porte data-select.
// Chargé à la demande par selection-hold.js (appui long, clic droit, touche Menu) qui lui transmet les appuis.
// Une barre d'actions s'affiche en bas ; Échap ou ✕ la referme. Les lignes sont redessinées par leurs écrans :
// la coche est repeinte après chaque changement du DOM.
import {ctx} from './app-context.js';
import {SELECT_KINDS, countLabel, createSelection} from './selection.js';
import {icon} from './ui.js';
import {html, raw} from './safe-html.js';
import {isTreatment} from './phyto.js';
import {isPending} from './home-priorities.js';
import {summarizeParcelGrazing} from './grazing.js';

const CONFIRM_MS = 4000;
const LABELS = {
  share: ['share', 'Partager'], favorite: ['star', 'Favori'], finish: ['check', 'Terminer'],
  copy: ['files', 'Copier'], map: ['map', 'Carte'], trash: ['trash', 'Corbeille']
};
const WRITE_ACTIONS = new Set(['favorite', 'finish', 'trash']);

export function createSelectionUI({doc = globalThis.document} = {}) {
  const sel = createSelection();
  let bar = null, observer = null, frame = 0, armed = null, armTimer = null;
  const root = doc.documentElement;
  const idOf = row => row?.dataset.selectId || row?.dataset.id || row?.querySelector?.('[data-id]')?.dataset.id || '';
  const visible = el => el.getClientRects().length > 0;
  const rows = () => sel.kind ? [...doc.querySelectorAll(`[data-select="${sel.kind}"]`)].filter(visible) : [];
  const viewer = () => root.dataset.role === 'viewer';

  function enter(kind, id) {
    if (!SELECT_KINDS[kind]) return;
    // Sans identifiant (bouton « Sélectionner ») : le mode démarre, rien n'est coché.
    if (sel.kind === kind) { if (id) sel.toggle(id); } else sel.start(kind, id || null);
    root.dataset.selecting = kind;
    if (!observer) {
      observer = new MutationObserver(list => {
        if (list.some(m => !bar?.contains(m.target))) schedule();
        if (list.some(m => m.attributeName === 'data-view')) setTimeout(schedule, 450); // l'ancien écran reste visible pendant la transition
      });
      observer.observe(doc.body, {childList: true, subtree: true});
      observer.observe(root, {attributes: true, attributeFilter: ['data-view']}); // changement d'onglet
    }
    paint();
  }

  function exit() {
    if (!sel.kind) return;
    sel.clear(); disarm();
    delete root.dataset.selecting;
    observer?.disconnect(); observer = null;
    for (const row of doc.querySelectorAll('[data-select].is-selected')) row.classList.remove('is-selected');
    for (const el of doc.querySelectorAll('[data-select-pressed]')) { el.removeAttribute('aria-pressed'); delete el.dataset.selectPressed; }
    bar?.remove(); bar = null;
  }

  function schedule() { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; paint(); }); }

  // La coche : classe + état annoncé (aria-pressed) sur le bouton de la ligne.
  function pressTarget(row) { return row.matches('button,[role="button"]') ? row : row.querySelector('button.row-main,button') || row; }
  function mark(row, on) {
    row.classList.toggle('is-selected', on);
    const target = pressTarget(row);
    target.setAttribute('aria-pressed', on ? 'true' : 'false'); target.dataset.selectPressed = '1';
  }

  function paint() {
    if (!sel.kind) return;
    const list = rows();
    if (!list.length) { exit(); return; } // écran quitté : la sélection n'a plus de sens
    const shown = new Set(list.map(idOf));
    sel.keepOnly([...sel.ids].filter(id => shown.has(id) || ctx.store?.get?.(SELECT_KINDS[sel.kind].type, id)));
    for (const row of list) mark(row, sel.has(idOf(row)));
    renderBar(list.length);
  }

  // Barre construite une fois par genre, puis mise à jour sur place : le focus clavier reste sur le bouton appuyé
  // et la zone « N sélectionnés » (aria-live) annonce chaque changement.
  function renderBar(total) {
    const kind = SELECT_KINDS[sel.kind], n = sel.size, all = n >= total && total > 0;
    if (!bar || bar.dataset.kind !== sel.kind) {
      bar?.remove();
      const actions = kind.actions.filter(a => !(WRITE_ACTIONS.has(a) && viewer()));
      bar = doc.createElement('div');
      bar.className = 'selection-bar'; bar.dataset.kind = sel.kind; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Sélection');
      bar.innerHTML = String(html`<button type="button" class="selection-close" data-sel="close" aria-label="Quitter la sélection">${raw(icon('close', {size: 20}))}</button>
        <p class="selection-count" aria-live="polite"></p>
        <button type="button" class="selection-all" data-sel="all">Tout</button>
        <div class="selection-actions">${actions.map(a => html`<button type="button" class="selection-action${a === 'trash' ? ' is-danger' : ''}" data-sel="${a}">${raw(icon(LABELS[a][0], {size: 20}))}<span></span></button>`)}</div>`);
      bar.addEventListener('click', onBarClick);
    }
    // Fenêtre ouverte (<dialog> modal, couche supérieure) : la barre doit y être, sinon elle est inerte dessous.
    const host = doc.querySelector('#modal-root.has-modal[open]') || doc.body;
    if (bar.parentNode !== host) host.append(bar);
    bar.querySelector('.selection-count').textContent = n ? countLabel(sel.kind, n) : 'Touchez les lignes à sélectionner';
    bar.querySelector('.selection-all').textContent = all ? 'Aucun' : 'Tout';
    for (const b of bar.querySelectorAll('.selection-action')) {
      const a = b.dataset.sel, confirm = armed === a;
      b.disabled = !n; b.classList.toggle('is-armed', confirm);
      b.querySelector('span').textContent = confirm ? `Confirmer (${n})` : LABELS[a][1];
    }
  }

  function disarm() { clearTimeout(armTimer); armTimer = null; armed = null; }

  async function onBarClick(event) {
    const button = event.target.closest('[data-sel]'); if (!button || button.disabled) return;
    const action = button.dataset.sel;
    if (action === 'close') { exit(); return; }
    if (action === 'all') { const list = rows().map(idOf); sel.setAll(sel.size >= list.length ? [] : list); paint(); return; }
    // Corbeille : un second appui confirme (la liste reste visible, rien ne se ferme).
    if (action === 'trash' && armed !== 'trash') { armed = 'trash'; clearTimeout(armTimer); armTimer = setTimeout(() => { disarm(); paint(); }, CONFIRM_MS); paint(); return; }
    disarm();
    const kind = sel.kind, ids = sel.ids;
    try { await runAction(action, kind, ids); } catch (error) { ctx.toast?.(error?.message || 'Action impossible.', 'error'); }
  }

  async function runAction(action, kind, ids) {
    const {store} = ctx, type = SELECT_KINDS[kind].type;
    if (action === 'share') { exit(); (await ctx.lazy.load('placesShare')).openPlacesShare({kind, ids}); return; }
    if (action === 'map') { exit(); (await ctx.lazy.load('placesShare')).showPointsOnMap(ids); return; }
    if (action === 'copy') {
      const text = copyText(kind, ids);
      try { await navigator.clipboard.writeText(text); ctx.toast(`${ids.length > 1 ? `${ids.length} lignes copiées` : 'Ligne copiée'} dans le presse-papiers.`, 'success'); }
      catch { if (navigator.share) await navigator.share({text}).catch(() => {}); else ctx.toast('Copie impossible sur cet appareil.', 'error'); }
      exit(); return;
    }
    if (action === 'favorite') {
      const list = ids.map(id => store.get(type, id)).filter(Boolean), on = !list.every(p => p.favorite);
      await store.upsertMany(type, list.map(p => ({...p, favorite: on})), {label: on ? 'Parcelles ajoutées aux favoris' : 'Parcelles retirées des favoris'});
      ctx.toast(`${list.length} parcelle${list.length > 1 ? 's' : ''} ${on ? 'en favori' : 'retirée' + (list.length > 1 ? 's' : '') + ' des favoris'}.`, 'success', {label: 'Annuler', run: () => store.upsertMany(type, list.filter(p => store.get(type, p.id)), {label: 'Favoris rétablis'})});
      exit(); return;
    }
    if (action === 'finish') {
      const today = ctx.todayIso(), list = ids.map(id => store.get(type, id)).filter(Boolean);
      const pending = list.filter(w => isPending(w)), blocked = pending.filter(needsForm), ready = pending.filter(w => !needsForm(w));
      if (ready.length) {
        await store.upsertMany(type, ready.map(w => ({...w, status: 'Terminé', plannedDate: w.plannedDate || w.date || '', date: today})), {label: `${ready.length} travaux terminés`});
      }
      const note = blocked.length ? ` ${blocked.length} traitement${blocked.length > 1 ? 's' : ''} sans produit à compléter un par un.` : '';
      ctx.toast(ready.length ? `${ready.length} ${ready.length > 1 ? 'travaux' : 'travail'} marqué${ready.length > 1 ? 's' : ''} terminé${ready.length > 1 ? 's' : ''}.${note}` : `Rien à terminer.${note}`, ready.length ? 'success' : 'info',
        ready.length ? {label: 'Annuler', run: () => store.upsertMany(type, ready.filter(w => store.get(type, w.id)), {label: 'Statuts restaurés'})} : undefined);
      exit(); return;
    }
    if (action === 'trash') {
      const done = [], grazing = ctx.state().grazingSessions || [];
      // Une parcelle avec des animaux au pré reste en place (même règle que la suppression d'une seule parcelle).
      const kept = kind === 'parcel' ? ids.filter(id => (summarizeParcelGrazing(grazing, id).total || 0) > 0) : [];
      for (const id of ids) { if (kept.includes(id) || !store.get(type, id)) continue; await store.remove(type, id); done.push(id); }
      exit();
      const keptNote = kept.length ? ` ${kept.length} parcelle${kept.length > 1 ? 's' : ''} avec des animaux au pré ${kept.length > 1 ? 'restent' : 'reste'} en place.` : '';
      if (!done.length) { ctx.toast(`Rien n'a été retiré.${keptNote}`, 'info'); return; }
      const fem = kind === 'parcel' ? 'e' : '';
      ctx.toast(`${done.length} ${done.length > 1 ? SELECT_KINDS[kind].many : SELECT_KINDS[kind].one} placé${fem}${done.length > 1 ? 's' : ''} dans la corbeille.${keptNote}`, 'success', {
        label: 'Annuler',
        run: async () => { for (const id of done) if (store.get(type, id, {includeDeleted: true})?.deletedAt) await store.restore(type, id); ctx.toast('Éléments restaurés.', 'success'); }
      });
    }
  }

  function copyText(kind, ids) {
    const type = SELECT_KINDS[kind].type;
    return ids.map(id => ctx.store.get(type, id)).filter(Boolean).map(x => kind === 'client'
      ? [x.name, x.contact, x.phone, x.email, x.address].filter(Boolean).join(' · ')
      : `${x.name || 'Article'} : ${x.quantity ?? 0} ${x.unit || ''}`.trim()).join('\n');
  }

  function toggle(id) { if (!sel.kind || !id) return; sel.toggle(id); if (!sel.size) { exit(); return; } disarm(); paint(); }

  return {exit, enter, toggle, get active() { return sel.kind; }, get ids() { return sel.ids; }};
}

// Traitement sans produit : la fiche doit être complétée (même règle que « Terminer » ligne par ligne).
function needsForm(w) { return isTreatment(w) && !String(w.product || '').trim(); }
