// 10.62 — Chantier en direct : l’écran partagé par l’appli et terrain.html.
// Aucun import d’appli (app-context, state, store) : tout passe par le backend (live-site-backend.js) et les options.
// Leaflet vient de globalThis.L. Les classes sont préfixées ls-. Les zones de données se mettent à jour sans
// redessiner l’écran (le formulaire de pesée garde ce qui est saisi).
import {escapeText as esc} from './safe-html.js';
import {LIVE_POSTS, POST_LABELS, CONSENT_TEXT, WAKE_TEXT, LIVE_KIND_LABELS, PRIVACY_NOTE, positionRows, openTrailerCalls, openHelps,
  travelEstimate, formatDistance, distanceM, ticketTotals, weighTicket, canManage, ageLabel, PHOTO_MAX_BYTES, PHOTO_SIDE_PX} from './live-site.js';

const fmtNumber = (value, digits = 2) => Number(value || 0).toLocaleString('fr-FR', {maximumFractionDigits: digits});
const fmtTonnes = value => `${fmtNumber(value, 2)} t`;
const timeOf = ms => (ms ? new Date(ms).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : '');

const SHELL = `
<section class="ls-live" data-ls="root">
  <header class="ls-head">
    <p class="ls-kicker" data-ls="kind"></p>
    <h2 class="ls-title" data-ls="title" tabindex="-1"></h2>
    <p class="ls-meta" data-ls="meta"></p>
    <p class="ls-status" data-ls="status" role="status"></p>
    <div class="ls-banner" data-ls="banner" role="alert" hidden></div>
  </header>
  <p class="ls-notice" data-ls="notice" aria-live="polite" hidden></p>

  <section class="ls-block" aria-labelledby="ls-h-post">
    <h3 id="ls-h-post">Mon poste</h3>
    <p class="ls-hint" data-ls="mypost"></p>
    <div class="ls-posts" role="group" aria-label="Choisir un poste" data-ls="posts"></div>
    <label class="ls-field"><span>Matériel (facultatif)</span><input type="text" maxlength="80" data-ls="equipment" autocomplete="off"></label>
    <div class="ls-row">
      <button type="button" class="ls-btn ls-btn-primary" data-ls-action="take-post">Prendre ce poste</button>
      <button type="button" class="ls-btn" data-ls-action="leave-post" hidden>Quitter le poste</button>
    </div>
  </section>

  <section class="ls-block" aria-labelledby="ls-h-share">
    <h3 id="ls-h-share">Ma position</h3>
    <div data-ls="share"></div>
  </section>

  <section class="ls-block" aria-labelledby="ls-h-map">
    <h3 id="ls-h-map">Carte et équipe</h3>
    <div class="ls-map" data-ls="map" role="img" aria-label="Carte du chantier"></div>
    <ul class="ls-list" data-ls="people"></ul>
  </section>

  <section class="ls-block" aria-labelledby="ls-h-benne">
    <h3 id="ls-h-benne">Benne</h3>
    <div class="ls-row"><button type="button" class="ls-btn ls-btn-primary" data-ls-action="call-trailer">Appeler une benne</button></div>
    <ul class="ls-list" data-ls="calls" aria-live="polite"></ul>
  </section>

  <section class="ls-block ls-help" aria-labelledby="ls-h-help">
    <h3 id="ls-h-help">Besoin d’aide ?</h3>
    <div class="ls-row"><button type="button" class="ls-btn ls-btn-danger" data-ls-action="help">À l’aide</button></div>
    <div class="ls-confirm" data-ls="help-confirm" hidden>
      <p>Envoyer l’appel à l’aide à tout le chantier ?</p>
      <div class="ls-row">
        <button type="button" class="ls-btn ls-btn-danger" data-ls-action="help-yes">Oui, envoyer</button>
        <button type="button" class="ls-btn" data-ls-action="help-no">Annuler</button>
      </div>
    </div>
    <ul class="ls-list" data-ls="helps" aria-live="polite"></ul>
  </section>

  <section class="ls-block" aria-labelledby="ls-h-weigh">
    <h3 id="ls-h-weigh">Pesées</h3>
    <form class="ls-form" data-ls="weigh" novalidate>
      <label class="ls-field"><span>Parcelle</span><select name="parcelId" data-ls="parcel-select" required></select></label>
      <div class="ls-grid">
        <label class="ls-field"><span>Brut (kg)</span><input name="grossKg" type="text" inputmode="decimal" required></label>
        <label class="ls-field"><span>Tare (kg)</span><input name="tareKg" type="text" inputmode="decimal" required></label>
        <label class="ls-field"><span>Humidité (%)</span><input name="humidity" type="text" inputmode="decimal"></label>
        <label class="ls-field"><span>N° du ticket</span><input name="number" type="text" maxlength="40" required></label>
      </div>
      <p class="ls-net" data-ls="net" aria-live="polite"></p>
      <label class="ls-field"><span>Photo du ticket (facultatif)</span><input name="photo" type="file" accept="image/*" capture="environment"></label>
      <p class="form-error" data-ls="weigh-error" hidden></p>
      <div class="ls-row"><button type="submit" class="ls-btn ls-btn-primary">Enregistrer la pesée</button></div>
    </form>
    <div class="ls-totals" data-ls="totals"></div>
    <ol class="ls-list" data-ls="tickets"></ol>
  </section>

  <section class="ls-block" data-ls="manage" hidden aria-labelledby="ls-h-manage">
    <h3 id="ls-h-manage">Responsable</h3>
    <div class="ls-row" data-ls="manage-buttons"></div>
    <p class="ls-hint">${esc(PRIVACY_NOTE)}</p>
  </section>
  <p class="ls-hint" data-ls="result" aria-live="polite"></p>
</section>`;

export function mountLiveSite(root, backend, options = {}) {
  const {canClose = false, onClose = () => {}, haptic = () => {}, tiles = null, now = () => Date.now()} = options;
  root.innerHTML = SHELL;
  const $ = sel => root.querySelector(`[data-ls="${sel}"]`);
  const result = (text, tone = 'info') => { const el = $('result'); el.textContent = text; el.dataset.tone = tone; };
  const notice = text => { const el = $('notice'); el.hidden = !text; el.textContent = text || ''; };
  let view = null, chosenPost = 'machine', pendingCancel = '', shareConsent = false, audio = null;
  const seenHelps = new Set();
  const markers = new Map();
  let parcelsKey = '', map = null, layers = null, fitted = false, destroyed = false;
  const L = globalThis.L;

  // --- Son et vibration de l’alerte (AudioContext débloqué au premier geste « Prendre ce poste ») ---
  function unlockAudio() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx || audio) return;
    try { audio = new Ctx(); audio.resume?.(); } catch { audio = null; }
  }
  function ring() {
    haptic('alert');
    if (!audio || audio.state === 'closed') return;
    try {
      [0, 0.45, 0.9].forEach(offset => {
        const osc = audio.createOscillator(), gain = audio.createGain();
        osc.type = 'square'; osc.frequency.value = 880; gain.gain.value = 0.18;
        osc.connect(gain); gain.connect(audio.destination);
        osc.start(audio.currentTime + offset); osc.stop(audio.currentTime + offset + 0.25);
      });
    } catch { /* pas de son sur cet appareil : l’alerte visuelle reste */ }
  }

  // --- Carte (Leaflet fourni par la page) ---
  function ensureMap() {
    if (map || !L || destroyed) return;
    const el = $('map');
    if (!el) return;
    map = L.map(el, {zoomControl: true, attributionControl: false, scrollWheelZoom: false});
    if (tiles || backend.tileUrl) L.tileLayer(tiles || backend.tileUrl, {maxZoom: 19}).addTo(map);
    layers = {parcels: L.layerGroup().addTo(map), people: L.layerGroup().addTo(map)};
    map.setView([47, 2], 5);
  }
  function drawMap(site, rows) {
    if (!map || !site) return;
    if (parcelsKey !== String(site.parcels?.length) + (site.parcels?.[0]?.id || '')) {
      layers.parcels.clearLayers();
      for (const p of site.parcels || []) {
        L.circleMarker([p.lat, p.lng], {radius: 7, color: '#1f4d2f', weight: 2, fillOpacity: 0.5})
          .bindTooltip(esc(p.name || 'Parcelle'), {permanent: true, direction: 'top', className: 'ls-tip'}).addTo(layers.parcels);
      }
      if (site.silo) {
        L.marker([site.silo.lat, site.silo.lng], {icon: L.divIcon({className: 'ls-silo', html: `<span>${esc(site.silo.label || 'Silo')}</span>`,
          iconSize: null})}).addTo(layers.parcels);
      }
      parcelsKey = String(site.parcels?.length) + (site.parcels?.[0]?.id || '');
      if (!fitted) {
        const points = (site.parcels || []).map(p => [p.lat, p.lng]);
        if (points.length) { map.fitBounds(points, {padding: [24, 24], maxZoom: 16}); fitted = true; }
      }
    }
    const keep = new Set();
    for (const row of rows) {
      keep.add(row.uid);
      const html = `<span class="ls-pin${row.stale ? ' is-stale' : ''}">${esc(row.name)} · ${esc(row.label)}</span>`;
      if (markers.has(row.uid)) {
        const m = markers.get(row.uid);
        m.setLatLng([row.lat, row.lng]); m.setIcon(L.divIcon({className: 'ls-person', html, iconSize: null}));
      } else {
        markers.set(row.uid, L.marker([row.lat, row.lng], {icon: L.divIcon({className: 'ls-person', html, iconSize: null}), keyboard: false})
          .addTo(layers.people));
      }
    }
    for (const [uid, m] of markers) if (!keep.has(uid)) { layers.people.removeLayer(m); markers.delete(uid); }
  }

  // --- Zones de données ---
  function renderHead(s) {
    const site = s.site;
    $('kind').textContent = site ? (LIVE_KIND_LABELS[site.kind] || 'Chantier') : 'Chantier en direct';
    $('title').textContent = site?.title || (s.loaded ? 'Chantier introuvable' : 'Chargement…');
    $('meta').textContent = site ? [site.crop, `${site.parcels?.length || 0} parcelle(s)`, site.silo ? `silo : ${site.silo.label || 'oui'}` : '']
      .filter(Boolean).join(' · ') : '';
    const people = Object.keys(site?.posts || {}).length;
    let status = '';
    if (!s.loaded) status = 'Connexion au chantier…';
    else if (site?.status === 'closed') status = `Chantier clôturé${site.closedAt ? ` le ${new Date(site.closedAt).toLocaleDateString('fr-FR')}` : ''}.`;
    else if (site) status = `Chantier ouvert · ${people} personne(s) en poste`;
    if (s.online === false) status += ' Hors connexion : pesées et appels partent dès le retour du réseau.';
    const waiting = s.outbox.filter(r => !r.refused).length;
    if (waiting) status += ` ${waiting} envoi(s) en attente. Ne fermez pas l’appli.`;
    if (s.outbox.some(r => r.refused)) status += ' Un envoi n’a pas été accepté : prévenez le responsable.';
    $('status').textContent = status.trim();
    const helps = openHelps(s.events).filter(e => e.by !== backend.uid);
    const banner = $('banner');
    banner.hidden = !helps.length;
    const names = helps.map(h => `${h.byName || 'Personne'} (${ageLabel(h.clientAt, now())})`);
    banner.textContent = helps.length ? `À l’aide demandée : ${names.join(', ')}` : '';
    if (site && site.status === 'closed') {
      root.querySelectorAll('[data-ls-action="take-post"],[data-ls-action="call-trailer"],[data-ls-action="help"]').forEach(b => { b.disabled = true; });
    }
    notice(s.error || (site?.status === 'closed' ? 'Ce chantier est clôturé : lecture seule.' : ''));
  }
  function renderPosts(s) {
    const mine = s.site?.posts?.[backend.uid];
    if (mine?.post && !root.dataset.postTouched) chosenPost = mine.post;
    $('posts').innerHTML = LIVE_POSTS.map(p => `<button type="button" class="ls-post${p === chosenPost ? ' is-on' : ''}" data-ls-post="${esc(p)}"
      aria-pressed="${p === chosenPost}">${esc(POST_LABELS[p])}</button>`).join('');
    const equipment = mine?.equipment ? ` (${mine.equipment})` : '';
    $('mypost').textContent = mine ? `En poste : ${POST_LABELS[mine.post] || mine.post}${equipment}.` : 'Vous n’êtes à aucun poste.';
    root.querySelector('[data-ls-action="leave-post"]').hidden = !mine;
    root.querySelector('[data-ls-action="take-post"]').disabled = !s.canTakePost || s.site?.status === 'closed';
    if (!s.canTakePost) $('mypost').textContent += ' Votre rôle ne permet pas de prendre un poste.';
  }
  function renderShare(s) {
    const box = $('share');
    if (s.sharing) {
      box.innerHTML = `<p class="ls-share-on" role="status">Partage en cours : votre position est visible sur le chantier.</p>
        <p class="ls-hint">${esc(WAKE_TEXT)}</p>
        <p class="ls-hint">${s.wakeLocked ? 'L’écran reste allumé.' : 'L’écran ne peut pas rester allumé : gardez-le ouvert.'}</p>
        <div class="ls-row"><button type="button" class="ls-btn ls-btn-danger" data-ls-action="stop-share">Arrêter le partage</button></div>`;
      return;
    }
    if (s.site?.status === 'closed') { box.innerHTML = '<p class="ls-hint">Le partage n’est plus possible : chantier clôturé.</p>'; return; }
    if (box.dataset.ready === '1') {
      const err = box.querySelector('[data-ls="share-error"]');
      if (err) err.textContent = s.sharingError || '';
      return;
    }
    box.dataset.ready = '1';
    box.innerHTML = `<div class="ls-consent">
        <label class="ls-check"><input type="checkbox" data-ls="consent"> <span>${esc(CONSENT_TEXT)}</span></label>
        <p class="ls-hint">${esc(WAKE_TEXT)}</p>
        <p class="ls-error" data-ls="share-error" role="alert"></p>
        <div class="ls-row"><button type="button" class="ls-btn ls-btn-primary" data-ls-action="start-share" disabled>Partager ma position</button></div>
      </div>`;
    box.querySelector('[data-ls="consent"]').addEventListener('change', e => {
      shareConsent = e.target.checked;
      box.querySelector('[data-ls-action="start-share"]').disabled = !shareConsent;
    });
  }
  function renderPeople(s, rows) {
    const posts = s.site?.posts || {};
    const byUid = new Map(rows.map(r => [r.uid, r]));
    const list = Object.entries(posts).map(([uid, p]) => ({uid, p, pos: byUid.get(uid)}))
      .sort((a, b) => String(a.p.name).localeCompare(String(b.p.name), 'fr'));
    $('people').innerHTML = list.length ? list.map(({uid, p, pos}) => `<li class="ls-person-row${pos?.stale ? ' is-stale' : ''}">
        <span class="ls-name">${esc(p.name || 'Personne')}${uid === backend.uid ? ' (vous)' : ''}</span>
        <span>${esc(POST_LABELS[p.post] || p.post || '')}${p.equipment ? ` · ${esc(p.equipment)}` : ''}</span>
        <span class="ls-age">${pos ? esc(pos.label) + (pos.stale ? ' · ancienne position' : '') : 'pas de position partagée'}</span></li>`).join('')
      : '<li class="ls-hint">Personne n’est encore à un poste.</li>';
    drawMap(s.site, rows);
  }
  function renderCalls(s) {
    const calls = openTrailerCalls(s.events, now());
    const here = s.lastFix;
    $('calls').innerHTML = calls.length ? calls.map(c => {
      const dist = here && c.lat !== null && c.lat !== undefined ? distanceM(here, {lat: c.lat, lng: c.lng}) : NaN;
      const travel = travelEstimate(dist);
      const where = Number.isFinite(dist) ? `${formatDistance(dist)}, ${travel.label}` : 'distance inconnue';
      const taker = s.events.find(e => e.type === 'prise' && e.refId === c.id);
      const when = ageLabel(c.clientAt, now());
      return `<li class="ls-item"><span><strong>${esc(c.byName || 'Personne')}</strong> demande une benne · ${esc(where)} · ${esc(when)}</span>
        ${taker ? '' : `<button type="button" class="ls-btn" data-ls-call="${esc(c.id)}" ${s.canTakePost ? '' : 'disabled'}>Je prends l’appel</button>`}
        ${taker ? `<span class="ls-tag">Pris par ${esc(taker.byName || 'Personne')}</span>` : ''}</li>`;
    }).join('') : '<li class="ls-hint">Aucun appel de benne en attente.</li>';
  }
  function renderHelps(s) {
    const helps = s.events.filter(e => e.type === 'aide');
    const open = new Set(openHelps(s.events).map(h => h.id));
    for (const h of helps) {
      if (!seenHelps.has(h.id)) {
        seenHelps.add(h.id);
        if (open.has(h.id) && h.by !== backend.uid && s.loaded && view) ring();
      }
    }
    const rows = helps.slice().reverse().slice(0, 10);
    $('helps').innerHTML = rows.length ? rows.map(h => {
      const isOpen = open.has(h.id);
      const when = ageLabel(h.clientAt, now());
      return `<li class="ls-item${isOpen ? ' is-open' : ''}"><span><strong>${esc(h.byName || 'Personne')}</strong> : aide demandée ${esc(when)}
        ${isOpen ? '' : ' · traitée'}</span>${isOpen && h.by !== backend.uid
        ? `<button type="button" class="ls-btn" data-ls-resolve="${esc(h.id)}">Je m’en occupe</button>` : ''}</li>`;
    }).join('') : '<li class="ls-hint">Aucune demande d’aide.</li>';
  }
  function renderParcelSelect(s) {
    const key = JSON.stringify((s.site?.parcels || []).map(p => [p.id, p.name]));
    if (root.dataset.selKey === key) return;
    const select = $('parcel-select');
    const current = select.value;
    const choices = (s.site?.parcels || []).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    select.innerHTML = `<option value="">Choisir…</option>${choices}`;
    select.value = current;
    root.dataset.selKey = key;
  }
  function renderTickets(s) {
    const totals = ticketTotals(s.tickets, {crop: s.site?.crop});
    $('totals').innerHTML = totals.count ? `<p class="ls-total"><strong>Total net : ${esc(fmtTonnes(totals.tonnes))}</strong> sur ${totals.count} pesée(s)${
      totals.humidity !== null ? `, humidité moyenne ${esc(fmtNumber(totals.humidity, 1))} %` : ''}</p>
      <ul class="ls-list">${totals.byParcel.map(p => `<li>${esc(p.parcelName || 'Sans parcelle')} : ${esc(fmtTonnes(p.tonnes))}
        (${p.count} pesée(s))</li>`).join('')}</ul>
      ${totals.byCrop.map(c => `<p class="ls-hint">${esc(c.crop || 'Culture')} : ${esc(fmtTonnes(c.tonnes))}</p>`).join('')}`
      : '<p class="ls-hint">Aucune pesée pour le moment.</p>';
    $('tickets').innerHTML = s.tickets.slice().reverse().map(t => {
      const parcel = (s.site?.parcels || []).find(p => p.id === t.parcelId);
      const parcelLabel = parcel?.name || t.parcelName || 'Sans parcelle';
      return `<li class="ls-item${t.cancelled ? ' is-cancelled' : ''}"><span><strong>Ticket ${esc(t.number)}</strong> · ${esc(parcelLabel)}
        · net ${esc(fmtNumber(t.netKg, 0))} kg${t.humidity !== null && t.humidity !== undefined ? ` · ${esc(fmtNumber(t.humidity, 1))} %` : ''}
        · ${esc(t.byName || '')} ${esc(timeOf(t.clientAt))}${t.hasPhoto ? ' · photo jointe' : ''}${t.cancelled ? ' · annulée' : ''}</span>
        ${!t.cancelled && s.canManage && s.site?.status === 'open' ? `<button type="button" class="ls-btn" data-ls-cancel="${esc(t.id)}">${
          pendingCancel === t.id ? 'Confirmer l’annulation' : 'Annuler cette pesée'}</button>` : ''}</li>`;
    }).join('') || '<li class="ls-hint">Aucune pesée.</li>';
    const manage = $('manage');
    const open = s.site?.status === 'open';
    manage.hidden = !((canClose && open) || (canManage(s.role) && !open && s.site));
    $('manage-buttons').innerHTML = open && canClose
      ? '<button type="button" class="ls-btn ls-btn-primary" data-ls-action="close">Clôturer le chantier</button>'
      : (!open && canManage(s.role) ? '<button type="button" class="ls-btn" data-ls-action="reopen">Rouvrir le chantier</button>' : '');
    const form = $('weigh');
    form.hidden = !(open && s.site);
  }
  function renderAll(s = view) {
    if (!s || destroyed) return;
    const rows = positionRows(s.positions, {now: now(), names: s.names});
    renderHead(s); renderPosts(s); renderShare(s); renderParcelSelect(s); renderPeople(s, rows);
    renderCalls(s); renderHelps(s); renderTickets(s);
  }
  function onState(s) {
    view = s;
    if (destroyed) return;
    renderAll(s);
  }

  // --- Actions ---
  // Une action : son résultat (ou son refus, en français) est annoncé dans la zone « result ».
  async function act(fn, {ok = ''} = {}) {
    try {
      await fn();
      if (ok) result(ok, 'ok');
    } catch (error) {
      result(error?.message || 'Action impossible pour le moment.', 'error');
    }
  }
  async function compressPhoto(file) {
    if (!file) return null;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, PHOTO_SIDE_PX / Math.max(bitmap.width, bitmap.height));
      const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
        : Object.assign(document.createElement('canvas'), {width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale)});
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65, 0.5, 0.4]) {
        const blob = canvas.convertToBlob ? await canvas.convertToBlob({type: 'image/jpeg', quality})
          : await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= PHOTO_MAX_BYTES) return new Uint8Array(await blob.arrayBuffer());
      }
      return null;
    } catch { return null; }
  }
  async function submitWeigh(form) {
    const error = form.querySelector('[data-ls="weigh-error"]');
    const values = Object.fromEntries(new FormData(form));
    const parcel = $('parcel-select').selectedOptions[0];
    const check = weighTicket({...values, parcelName: parcel?.textContent || ''});
    if (!check.ok) { error.hidden = false; error.textContent = check.error; return; }
    error.hidden = true;
    const file = form.querySelector('input[name="photo"]').files?.[0] || null;
    const photoBytes = await compressPhoto(file);
    await act(() => backend.addTicket({...values, parcelName: parcel?.textContent || ''}, {photoBytes}), {
      ok: photoBytes || !file ? 'Pesée enregistrée.' : 'Pesée enregistrée sans photo : la photo était trop lourde.',
    });
    if (!error.hidden) return;
    form.reset(); $('net').textContent = '';
  }
  function updateNet() {
    const form = $('weigh');
    const check = weighTicket({grossKg: form.grossKg.value, tareKg: form.tareKg.value, parcelId: $('parcel-select').value || 'x', number: 'x'});
    $('net').textContent = check.ok ? `Net : ${fmtNumber(check.value.netKg, 0)} kg` : '';
  }

  const onClick = async event => {
    const post = event.target.closest('[data-ls-post]');
    if (post) {
      chosenPost = post.dataset.lsPost; root.dataset.postTouched = '1'; renderPosts(view); return;
    }
    const cancel = event.target.closest('[data-ls-cancel]');
    if (cancel) {
      const id = cancel.dataset.lsCancel;
      if (pendingCancel !== id) { pendingCancel = id; renderTickets(view); return; }
      pendingCancel = '';
      await act(() => backend.cancelTicket(id), {ok: 'Pesée annulée.'}); return;
    }
    const call = event.target.closest('[data-ls-call]');
    if (call) { await act(() => backend.takeCall(call.dataset.lsCall), {ok: 'Appel repris.'}); return; }
    const resolveBtn = event.target.closest('[data-ls-resolve]');
    if (resolveBtn) { await act(() => backend.resolveHelp(resolveBtn.dataset.lsResolve), {ok: 'Noté : vous vous en occupez.'}); return; }
    const button = event.target.closest('[data-ls-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.lsAction;
    if (action === 'take-post') {
      unlockAudio();
      await act(() => backend.takePost({post: chosenPost, equipment: $('equipment').value}), {ok: 'Vous êtes à ce poste.'});
    } else if (action === 'leave-post') {
      await act(() => backend.leavePost(), {ok: 'Vous avez quitté le poste.'});
    } else if (action === 'start-share') {
      unlockAudio();
      const started = await backend.startSharing({consent: shareConsent});
      if (started) { shareConsent = false; root.querySelector('[data-ls="share"]').dataset.ready = '0'; }
      result(started ? 'Partage démarré.' : 'Le partage n’a pas démarré.', started ? 'ok' : 'error');
    } else if (action === 'stop-share') {
      backend.stopSharing();
      root.querySelector('[data-ls="share"]').dataset.ready = '0';
      result('Partage arrêté. Votre position n’est plus visible.', 'ok');
    } else if (action === 'call-trailer') {
      await act(() => backend.callTrailer({}), {ok: 'Appel envoyé. Il reste valable 15 minutes.'});
    } else if (action === 'help') {
      $('help-confirm').hidden = false; button.hidden = true;
      $('help-confirm').querySelector('[data-ls-action="help-yes"]').focus();
    } else if (action === 'help-no') {
      $('help-confirm').hidden = true; root.querySelector('[data-ls-action="help"]').hidden = false;
    } else if (action === 'help-yes') { $('help-confirm').hidden = true; root.querySelector('[data-ls-action="help"]').hidden = false;
      await act(() => backend.help({}), {ok: 'Appel à l’aide envoyé à tout le chantier.'});
    } else if (action === 'close') {
      onClose(backend);
    } else if (action === 'reopen') {
      await act(() => backend.reopenSite(), {ok: 'Chantier rouvert.'});
    }
  };
  const onSubmit = event => { event.preventDefault(); submitWeigh(event.target); };
  const onInput = event => { if (event.target.closest('[data-ls="weigh"]')) updateNet(); };
  const onVisible = () => { if (globalThis.document?.visibilityState === 'visible') renderAll(); };

  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onInput);
  globalThis.document?.addEventListener('visibilitychange', onVisible);
  // Les âges (« il y a 3 min ») se recalculent sans redessiner le formulaire.
  const clock = setInterval(() => {
    if (!view) return;
    renderPeople(view, positionRows(view.positions, {now: now(), names: view.names}));
    renderCalls(view);
    renderHelps(view);
  }, 30000);
  const unsub = backend.subscribe(onState);
  ensureMap();
  backend.start?.(); // le backend est créé pour cet écran seul : il démarre ici et s’arrête à la fermeture.

  return {
    destroy() {
      destroyed = true;
      clearInterval(clock);
      unsub?.();
      globalThis.document?.removeEventListener('visibilitychange', onVisible);
      root.removeEventListener('click', onClick);
      root.removeEventListener('submit', onSubmit);
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onInput);
      try { map?.remove(); } catch { /* carte déjà retirée */ }
      map = null;
      backend.stop?.();
      try { audio?.close?.(); } catch { /* audio déjà fermé */ }
      root.innerHTML = '';
    },
    refresh: () => renderAll(),
  };
}
