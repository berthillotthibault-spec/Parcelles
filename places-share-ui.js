// Phase 2 (feuille de route 11) : liste des points repérés et partage de lieux avec quelqu'un qui n'a pas l'appli.
// 1. Par message : texte + un lien de navigation par lieu (partage du téléphone, SMS, e-mail ou copie).
// 2. Page web en lecture seule (partage.html) : document publicShares/{id} lisible par quiconque a le lien,
//    jusqu'à son expiration (firestore.rules refuse la lecture après expiresAt). Réservé aux comptes cloud.
// Chargé à la demande (lazy-modules.js : placesShare).
import {ctx} from './app-context.js';
import {placesFor, shareText, publicShareDoc, shareId, shareUrl, SHARE_DAYS} from './selection.js';
import {escapeHtml as e, localDate, normalize} from './utils.js';
import {icon} from './ui.js';
import {html} from './safe-html.js';
import {pointColor, dueLabel, todoPoints, isBaleStack, balesLeft} from './map-points.js'; // phase 4
import {haptic} from './motion.js';

const TITLES = {point: 'Points repérés', parcel: 'Parcelles', work: 'Travaux à faire'};
const live = (data, type) => (data?.[type] || []).filter(x => !x.deletedAt);
const pageBase = () => {
  const here = globalThis.location;
  return here && /^https?:$/.test(here.protocol) ? new URL('./', here.href).href : undefined;
};

function cloud() {
  const s = ctx.sync;
  if (!s || s.demoActive) return {ok: false, why: 'La ferme de démonstration ne peut pas créer de page web.'};
  if (!navigator.onLine) return {ok: false, why: 'Hors connexion : la page web se crée quand le réseau revient. Le message, lui, fonctionne.'};
  if (!s.db || !s.user) return {ok: false, why: 'Une page web demande un compte cloud (Réglages › Synchronisation). Le message ci-dessus fonctionne sans compte.'};
  return {ok: true, s};
}

export function openPlacesShare({kind, ids}) {
  const {places, missing} = placesFor(kind, ids, ctx.state());
  if (!places.length) { ctx.toast('Aucune position connue pour cette sélection.', 'error'); return; }
  const n = places.length, c = cloud();
  ctx.modal(`Partager ${n > 1 ? `${n} lieux` : 'un lieu'}`, 'Pour quelqu’un qui n’a pas l’appli : chaque lieu s’ouvre dans son GPS.', `
    <form id="share-form" class="form-grid share-form" novalidate>
      <label class="span-2">Titre du message<input name="title" maxlength="120" value="${e(TITLES[kind] || 'Lieux')}"></label>
      <ol class="share-places span-2">${places.map(p => `<li><strong>${e(p.name)}</strong>${p.detail ? `<small>${e(p.detail)}</small>` : ''}</li>`).join('')}</ol>
      ${missing.length ? `<p class="form-note span-2">Sans position connue, non partagé${missing.length > 1 ? 's' : ''} : ${e(missing.join(', '))}.</p>` : ''}
      <fieldset class="span-2 share-block"><legend>Par message</legend>
        <div class="share-buttons">
          ${navigator.share ? `<button type="button" class="button primary" data-share="native">${icon('share', {size: 18})}Envoyer…</button>` : ''}
          <a class="button secondary" data-share="sms" href="#">SMS</a>
          <a class="button secondary" data-share="mail" href="#">E-mail</a>
          <button type="button" class="button secondary" data-share="copy">Copier le texte</button>
        </div>
      </fieldset>
      <fieldset class="span-2 share-block"><legend>Page web en lecture seule</legend>
        <p class="form-note">Une carte avec les lieux, sans le reste de votre exploitation. Elle s’efface à la date choisie ; vous pouvez l’arrêter avant.</p>
        <div class="share-web-row"><label>Disponible<select name="days">${SHARE_DAYS.map(d => `<option value="${d}"${d === 7 ? ' selected' : ''}>${d > 1 ? `${d} jours` : '1 jour'}</option>`).join('')}</select></label>
        <button type="button" class="button secondary" data-share="web"${c.ok ? '' : ' disabled'}>Créer le lien</button></div>
        ${c.ok ? '' : `<p class="form-note">${e(c.why)}</p>`}
        <div id="share-web-result" class="share-web-result" aria-live="polite"></div>
        ${c.ok ? '<details class="share-active"><summary>Pages en cours</summary><div id="share-active-list"><p class="form-note">Chargement…</p></div></details>' : ''}
      </fieldset>
      <p class="form-error hidden span-2" role="alert"></p>
    </form>`, '<button class="button secondary" data-action="close-modal">Fermer</button>', 'small');

  const form = document.getElementById('share-form'); if (!form) return;
  let link = '';
  const title = () => form.elements.title.value.trim() || TITLES[kind] || 'Lieux';
  const text = () => shareText(places, {title: title(), link});
  const fail = message => { const box = form.querySelector('.form-error'); box.textContent = message; box.classList.remove('hidden'); };
  const refreshLinks = () => {
    form.querySelector('[data-share="sms"]').href = `sms:?&body=${encodeURIComponent(text())}`;
    form.querySelector('[data-share="mail"]').href = `mailto:?subject=${encodeURIComponent(title())}&body=${encodeURIComponent(text())}`;
  };
  refreshLinks();
  form.elements.title.addEventListener('input', refreshLinks);
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('click', async event => {
    const b = event.target.closest('[data-share]'); if (!b) return;
    const what = b.dataset.share;
    if (what === 'sms' || what === 'mail') return; // lien natif, déjà à jour
    if (what === 'native') { try { await navigator.share({title: title(), text: text()}); } catch (error) { if (error?.name !== 'AbortError') fail('Partage impossible : copiez le texte.'); } return; }
    if (what === 'copy' || what === 'copy-link') {
      try { await navigator.clipboard.writeText(what === 'copy' ? text() : link); ctx.toast(what === 'copy' ? 'Texte copié.' : 'Lien copié.', 'success'); } catch { fail('Copie impossible sur cet appareil.'); }
      return;
    }
    if (what === 'web') {
      b.disabled = true;
      try {
        const created = await createPublicShare(places, {title: title(), days: Number(form.elements.days.value)});
        link = created.url; refreshLinks();
        form.querySelector('#share-web-result').innerHTML = String(html`<label>Lien de la page<input readonly value="${link}"></label>
          <p class="form-note">Disponible jusqu’au ${localDate(new Date(created.expiresAtMs).toISOString().slice(0, 10))}. Le message inclut maintenant ce lien.</p>
          <div class="share-buttons"><button type="button" class="button secondary" data-share="copy-link">Copier le lien</button>
          <button type="button" class="button secondary" data-share="stop" data-id="${created.id}">Arrêter ce partage</button></div>`);
        loadActive(form);
      } catch (error) { b.disabled = false; fail(`Page non créée : ${error?.message || 'erreur inconnue'}`); }
      return;
    }
    if (what === 'stop') {
      b.disabled = true;
      try { await stopPublicShare(b.dataset.id); ctx.toast('Partage arrêté : la page ne s’ouvre plus.', 'success');
        if (b.closest('#share-web-result')) { link = ''; refreshLinks(); form.querySelector('#share-web-result').innerHTML = '<p class="form-note">Partage arrêté.</p>'; form.querySelector('[data-share="web"]').disabled = false; }
        loadActive(form);
      } catch (error) { b.disabled = false; fail(`Arrêt impossible : ${error?.message || 'erreur inconnue'}`); }
    }
  });
  if (c.ok) form.querySelector('.share-active')?.addEventListener('toggle', ev => { if (ev.target.open) loadActive(form); });
}

export async function createPublicShare(places, {title, days}) {
  const c = cloud(); if (!c.ok) throw new Error(c.why);
  const {s} = c, doc = publicShareDoc(places, {title, days}), id = shareId();
  await s.db.collection('publicShares').doc(id).set({
    v: 1, title: doc.title, places: doc.places, ownerUid: s.user.uid,
    createdAt: s.serverTimestamp(), expiresAt: s.serverTimeAt(doc.expiresAtMs)
  });
  return {id, url: shareUrl(id, pageBase()), expiresAtMs: doc.expiresAtMs};
}

export async function stopPublicShare(id) {
  const c = cloud(); if (!c.ok) throw new Error(c.why);
  await c.s.db.collection('publicShares').doc(id).delete();
}

async function loadActive(form) {
  const box = form.querySelector('#share-active-list'), c = cloud(); if (!box || !c.ok) return;
  try {
    const snap = await c.s.db.collection('publicShares').where('ownerUid', '==', c.s.user.uid).get(), now = Date.now(), rows = [];
    for (const d of snap.docs) {
      const x = d.data(), end = x.expiresAt?.toMillis?.() || 0;
      if (end <= now) { d.ref.delete().catch(() => {}); continue; } // expirée : plus lisible, on fait le ménage
      rows.push({id: d.id, title: x.title, n: (x.places || []).length, end});
    }
    rows.sort((a, b) => a.end - b.end);
    box.innerHTML = String(rows.length ? html`<ul class="share-active-rows">${rows.map(r => html`<li><span><strong>${r.title}</strong><small>${r.n} lieu${r.n > 1 ? 'x' : ''} · jusqu’au ${localDate(new Date(r.end).toISOString().slice(0, 10))}</small></span><button type="button" class="small-button" data-share="stop" data-id="${r.id}">Arrêter</button></li>`)}</ul>` : html`<p class="form-note">Aucune page en cours.</p>`);
  } catch (error) { box.innerHTML = String(html`<p class="form-note">Liste indisponible : ${error?.message || 'erreur'}</p>`); }
}

// Cadre la carte sur des points (un seul : zoom serré).
export function showPointsOnMap(ids) {
  const data = ctx.state(), pts = live(data, 'points').filter(p => ids.includes(p.id) && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)));
  if (!pts.length) { ctx.toast('Aucune position connue pour ces points.', 'error'); return; }
  ctx.closeModal(); ctx.switchView('map');
  setTimeout(() => {
    const map = ctx.parcelMap?.map, L = globalThis.L; if (!map || !L) return;
    map.invalidateSize?.();
    const latlngs = pts.map(p => [Number(p.latitude), Number(p.longitude)]);
    if (latlngs.length === 1) map.setView(latlngs[0], Math.max(map.getZoom?.() || 0, 17));
    else map.fitBounds(L.latLngBounds(latlngs).pad(0.25), {maxZoom: 17});
  }, 80);
}

// Phase 4 : « Supprimer les points à faire » (Outils de la carte), tous d'un coup, vers la corbeille, avec Annuler.
export function clearTodoPoints() {
  const store = ctx.store, ids = todoPoints(ctx.state().points).map(point => point.id), n = ids.length;
  if (!n) { ctx.toast('Aucun point « à faire » sur la carte.', 'info'); return; }
  ctx.modal('Supprimer les points à faire ?', `${n} point${n > 1 ? 's' : ''} « à faire »`, `<p>${n > 1 ? 'Ils passent' : 'Il passe'} à la corbeille : vous pourrez ${n > 1 ? 'les' : 'le'} restaurer.</p>`,
    `<button class="button secondary" data-action="close-modal">Annuler</button><button class="button danger" id="confirm-clear-todo">Supprimer ${n > 1 ? `les ${n} points` : 'le point'}</button>`, 'small');
  const button = document.getElementById('confirm-clear-todo');
  button.onclick = async () => {
    if (button.disabled) return; button.disabled = true; const done = [];
    try { for (const id of ids) if (store.get('points', id)) { await store.remove('points', id); done.push(id); } } catch (error) { ctx.toast(error.message, 'error'); }
    ctx.closeModal(); if (!done.length) return;
    haptic('tick', {enabled: ctx.state().preferences.nativeHaptics !== false});
    ctx.toast(`${done.length} point${done.length > 1 ? 's' : ''} « à faire » supprimé${done.length > 1 ? 's' : ''}.`, 'success', {label: 'Annuler', run: async () => {
      for (const id of done) if (store.get('points', id, {includeDeleted: true})?.deletedAt) await store.restore('points', id);
      ctx.toast('Points restaurés.', 'success');
    }});
  };
}

// Liste des points repérés : appui long pour en sélectionner plusieurs, puis Partager, Carte ou Corbeille.
export function openPointsList() {
  const data = ctx.state(), parcels = new Map(live(data, 'parcelles').map(p => [p.id, p.nom]));
  const pts = live(data, 'points').filter(p => !isBaleStack(p) || balesLeft(p)).sort((a, b) => String(a.type || '').localeCompare(String(b.type || ''), 'fr') || String(a.nom || a.name || '').localeCompare(String(b.nom || b.name || ''), 'fr'));
  const row = p => {
    const name = p.nom || p.name || p.type || 'Point', meta = [p.type && p.type !== name ? p.type : '', dueLabel(p), parcels.get(p.parcelId) || '', p.note || p.notes || ''].filter(Boolean).join(' · ');
    return `<button type="button" class="menu-row point-row" data-select="point" data-action="show-point" data-id="${e(p.id)}" data-search="${e(normalize(`${name} ${meta}`))}"><span class="point-row-icon" style="--point-color:${pointColor(p.type)}">${icon('flag', {size: 19})}</span><span><strong>${e(name)}</strong>${meta ? `<small>${e(meta)}</small>` : ''}</span></button>`;
  };
  ctx.modal('Points repérés', `${pts.length} point${pts.length > 1 ? 's' : ''} · appui long pour en sélectionner plusieurs, puis les partager.`, pts.length ? `
    ${pts.length > 8 ? '<label class="points-search">Rechercher<input type="search" id="points-search" autocomplete="off" placeholder="Nom, type, parcelle"></label>' : ''}
    <div class="stack-list points-list" id="points-list">${pts.map(row).join('')}</div>
    <p class="form-note" id="points-empty" hidden>Aucun point ne correspond.</p>` : '<div class="empty-state">Aucun point repéré. Ajoutez-en depuis la carte (Outils › Repère).</div>',
  `<button class="button secondary" data-action="close-modal">Fermer</button>${pts.length ? '<button class="button secondary" data-action="select-points">Sélectionner</button>' : ''}<button class="button primary" data-action="add-point">＋ Point</button>`, 'small');
  const search = document.getElementById('points-search');
  search?.addEventListener('input', () => {
    const q = normalize(search.value.trim()); let shown = 0;
    for (const r of document.querySelectorAll('#points-list .point-row')) { const ok = !q || r.dataset.search.includes(q); r.hidden = !ok; if (ok) shown++; }
    document.getElementById('points-empty').hidden = shown > 0;
  });
}
