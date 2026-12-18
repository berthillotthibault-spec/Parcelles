// 10.62 — Chantier en direct, côté appli (module différé « liveSite ») : liste, création, écran, clôture, nettoyage.
// L’écran lui-même est dans live-site-view.js (partagé avec terrain.html). Ici : droits, données de l’appli, PDF, alerte.
import {ctx} from './app-context.js';
import {html, escapeText} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {haptic} from './motion.js';
import {saveFarmRecord} from './farm-records.js';
import {validateForage, FORAGE_KIND} from './forage.js';
import {flowPdf, pdfFile, sharePdf} from './pdf-lite.js';
import {campaignFor, geometryCentroid, uid as newUid} from './utils.js';
import {LIVE_KIND_LABELS, LIVE_KINDS, canManage, normalizeSiteInput, siteInputFromChantier, closingPlan, liveReportBlocks, ticketTotals,
  localCleanupRows, PURGE_MS, purgeDue, safeId, cleanText, parseNumber, isLatLng} from './live-site.js';
import {createLiveBackend, createLiveSiteDoc, listLiveSites, createDemoLiveBackend, memoryStorage} from './live-site-backend.js';
import {mountLiveSite} from './live-site-view.js';
import {ignWmtsUrl} from './basemaps.js';

loadSheet('live-site.css');

const $ = (sel, root = document) => root.querySelector(sel);
const esc = escapeText;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const endpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '');

// Contexte cloud : sans exploitation cloud, l’écran ne s’ouvre pas (sauf la démo, locale).
function cloud() {
  const s = ctx.sync;
  if (s?.demoActive) return {demo: true};
  if (!s?.db || !s.user || !s.workspaceId) return {error: 'Le chantier en direct demande une exploitation cloud (Réglages › Synchronisation).'};
  return {db: s.db, workspaceId: s.workspaceId, uid: s.user.uid, name: ctx.state().preferences?.teamIdentity || s.user.displayName || '', role: s.role || 'owner', s};
}
const role = () => cloud().role || 'owner';

// Notification : le Worker prévient les autres personnes du chantier (aide, benne), une fois par événement.
async function notifySite(siteId, eventId) {
  const c = cloud();
  if (c.demo || !c.s || !endpoint()) return;
  const idToken = await c.s.user.getIdToken();
  await fetch(`${endpoint()}/push/site`, {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({idToken, workspaceId: c.workspaceId, siteId, eventId})}).catch(() => {});
}

function backendFor(siteId) {
  const c = cloud();
  if (c.demo) return createDemoLiveBackend({uid: 'demo_moi', name: 'Vous (démo)', role: 'manager', inApp: true});
  if (c.error) return null;
  return createLiveBackend({db: c.db, FieldValue: globalThis.firebase.firestore.FieldValue, Timestamp: globalThis.firebase.firestore.Timestamp,
    Blob: globalThis.firebase.firestore.Blob, workspaceId: c.workspaceId, siteId, uid: c.uid, name: c.name, role: c.role, inApp: true,
    notify: id => notifySite(siteId, id), storage: ctx.store?.storage || memoryStorage(), geo: globalThis.navigator?.geolocation,
    wakeLock: globalThis.navigator?.wakeLock});
}

// --- Liste des chantiers en direct et création ---
export async function openLiveSites() {
  const c = cloud();
  if (c.error) return ctx.toast(c.error, 'error');
  let rows;
  if (!c.demo) {
    try { rows = await listLiveSites({db: c.db, workspaceId: c.workspaceId}); } catch { return ctx.toast('Liste indisponible pour le moment.', 'error'); }
  } else {
    rows = [{id: 'demo_chantier_ensilage', title: 'Ensilage maïs (démo)', kind: 'ensilage', status: 'open', crop: 'Maïs fourrage'}];
  }
  const list = rows.map(r => `<li><button type="button" class="ls-row-button" data-ls-open="${esc(r.id)}">
    <span class="ls-name">${esc(r.title || 'Chantier')}</span>
    <span class="ls-meta">${esc(LIVE_KIND_LABELS[r.kind] || '')} · ${esc(r.crop || '')} · ${r.status === 'closed' ? 'clôturé' : 'ouvert'}</span></button></li>`).join('');
  const create = canManage(c.role || 'owner') && !c.demo
    ? '<button type="button" class="ls-btn ls-btn-primary" data-ls-new="1">Nouveau chantier en direct</button>' : '';
  ctx.modal('Chantiers en direct', 'Ouvrez un chantier pour le suivre à plusieurs : postes, carte, benne, pesées.',
    `<div class="ls-list-wrap">${create}<ul class="ls-list">${list || '<li class="ls-hint">Aucun chantier en direct pour le moment.</li>'}</ul></div>`, '', 'large');
  const root = document.querySelector('#modal-root') || document.body;
  root.addEventListener('click', event => {
    const open = event.target.closest('[data-ls-open]');
    if (open) { openLiveSite(open.dataset.lsOpen); return; }
    if (event.target.closest('[data-ls-new]')) openNewLiveSite();
  }, {once: true});
}

export function openNewLiveSite({chantierId = '', prefill = null} = {}) {
  const c = cloud();
  if (c.error || c.demo) return ctx.toast(c.error || 'La démo ne crée pas de chantier.', 'info');
  if (!canManage(c.role)) return ctx.toast('Seuls le propriétaire, le responsable et les collaborateurs ouvrent un chantier en direct.', 'error');
  const parcels = ctx.active('parcelles');
  const pre = prefill || {};
  const preSet = new Set(pre.parcelIds || []);
  const parcelChecks = parcels.map(p => `<label class="ls-check"><input type="checkbox" name="parcel" value="${esc(p.id)}" ${preSet.has(p.id) ? 'checked' : ''}>
    <span>${esc(p.nom || 'Parcelle')}</span></label>`).join('');
  const kinds = LIVE_KINDS.map(k => `<option value="${k}" ${pre.kind === k ? 'selected' : ''}>${esc(LIVE_KIND_LABELS[k])}</option>`).join('');
  const body = `<form id="ls-new-form" class="ls-form" novalidate>
    <label class="ls-field"><span>Titre</span><input name="title" maxlength="120" required value="${esc(pre.title || '')}"></label>
    <label class="ls-field"><span>Type</span><select name="kind">${kinds}</select></label>
    <label class="ls-field"><span>Culture</span><input name="crop" maxlength="80" value="${esc(pre.crop || '')}"></label>
    <fieldset class="ls-fieldset"><legend>Parcelles</legend>${parcelChecks || '<p class="ls-hint">Aucune parcelle.</p>'}</fieldset>
    <fieldset class="ls-fieldset"><legend>Silo (facultatif)</legend>
      <label class="ls-field"><span>Nom du silo</span><input name="siloLabel" maxlength="120"></label>
      <div class="ls-grid">
        <label class="ls-field"><span>Latitude</span><input name="siloLat" inputmode="decimal"></label>
        <label class="ls-field"><span>Longitude</span><input name="siloLng" inputmode="decimal"></label>
      </div>
      <div class="ls-row"><button type="button" class="ls-btn" data-ls-here="1">Utiliser ma position</button></div>
    </fieldset>
    <p class="form-error" id="ls-new-error" hidden></p>
    <div class="ls-row"><button type="submit" class="ls-btn ls-btn-primary">Ouvrir le chantier</button></div>
  </form>`;
  ctx.modal('Nouveau chantier en direct', 'Les positions de l’équipe ne restent pas : elles sont supprimées à la clôture.', body, '', 'large');
  const form = $('#ls-new-form');
  form.addEventListener('click', event => {
    if (!event.target.closest('[data-ls-here]')) return;
    globalThis.navigator?.geolocation?.getCurrentPosition(pos => {
      form.siloLat.value = pos.coords.latitude.toFixed(6); form.siloLng.value = pos.coords.longitude.toFixed(6);
    }, () => ctx.toast('Position indisponible : saisissez le silo à la main.', 'error'), {enableHighAccuracy: true, timeout: 8000});
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('#ls-new-error', form);
    const checked = [...form.querySelectorAll('input[name="parcel"]:checked')].map(x => x.value);
    const points = checked.map(id => parcelPoint(id)).filter(Boolean);
    const siloLabel = cleanText(form.siloLabel.value, 120);
    const siloLat = parseNumber(form.siloLat.value), siloLng = parseNumber(form.siloLng.value);
    const siloGiven = siloLabel || form.siloLat.value.trim() || form.siloLng.value.trim();
    const check = normalizeSiteInput({title: form.title.value, kind: form.kind.value, crop: form.crop.value, parcels: points,
      silo: siloGiven ? {label: siloLabel, lat: siloLat, lng: siloLng} : null});
    if (!check.ok) { error.hidden = false; error.textContent = check.error; return; }
    error.hidden = true;
    const siteId = chantierId || safeId(newUid('live'));
    try {
      await createLiveSiteDoc({db: c.db, FieldValue: globalThis.firebase.firestore.FieldValue, workspaceId: c.workspaceId, siteId, uid: c.uid,
        payload: check.value});
      if (chantierId) {
        const chantier = ctx.store.get('chantiers', chantierId);
        if (chantier) await ctx.store.upsert('chantiers', {...chantier, live: {...(chantier.live || {}), openedAt: Date.now(), closedAt: null}},
          {label: 'Chantier en direct ouvert.'});
      }
      ctx.closeModal();
      openLiveSite(siteId);
    } catch (e) {
      error.hidden = false;
      error.textContent = 'Le chantier n’a pas pu être ouvert. Vérifiez la connexion et réessayez.';
    }
  });
}

function parcelPoint(id) {
  const p = ctx.parcelById(id);
  if (!p) return null;
  const centre = p.geometry ? geometryCentroid(p.geometry) : null;
  const lat = centre?.latitude ?? p.lat ?? p.latitude, lng = centre?.longitude ?? p.lng ?? p.longitude;
  if (!isLatLng(Number(lat), Number(lng))) return null;
  return {id: p.id, name: p.nom || 'Parcelle', lat: Number(lat), lng: Number(lng), ha: Number(p.surfaceHa) || 0};
}

// --- Ouvrir un chantier : depuis un chantier agricole (id du chantier) ou directement (id du chantier en direct) ---
export async function openLiveSite(siteId) {
  const c = cloud();
  if (c.error) return ctx.toast(c.error, 'error');
  const id = String(siteId || '');
  if (!id) return;
  if (!c.demo) {
    const {getDoc} = {};
    void getDoc;
    const exists = await c.db.collection('workspaces').doc(c.workspaceId).collection('liveSites').doc(id).get().catch(() => null);
    if (!exists?.exists) {
      const chantier = ctx.store.get('chantiers', id);
      if (chantier && canManage(c.role)) {
        const points = (chantier.parcelIds || []).map(parcelPoint).filter(Boolean);
        return openNewLiveSite({chantierId: id, prefill: siteInputFromChantier(chantier, points, {crop: '', silo: null})});
      }
      return ctx.toast('Ce chantier en direct n’est pas encore ouvert.', 'info');
    }
  }
  const backend = backendFor(id);
  if (!backend) return;
  ctx.modal('Chantier en direct', 'Les postes, la carte, les bennes et les pesées de ce chantier.', '<div id="ls-mount" class="ls-mount"></div>', '', 'large');
  const container = $('#ls-mount');
  if (!container) return backend.stop();
  const mounted = mountLiveSite(container, backend, {
    canClose: canManage(c.role || role()) && !c.demo,
    onClose: b => closeLiveSite(b),
    haptic: kind => haptic(kind === 'alert' ? 'error' : 'success'),
    tiles: ignWmtsUrl({layer: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg'}),
  });
  // Quand la fenêtre se ferme, l’écran s’arrête et le partage de position aussi.
  const watch = new MutationObserver(() => {
    if (!container.isConnected) { mounted.destroy(); watch.disconnect(); }
  });
  watch.observe(document.body, {childList: true, subtree: true});
}

// --- Clôture (responsable) : relit les pesées, écrit les lots, l’intervention et le chantier, puis supprime les positions ---
export async function closeLiveSite(backend) {
  const site = backend.state.site;
  if (!site || site.status !== 'open') return;
  const today = todayIso();
  const plan = closingPlan({site, siteId: backend.siteId, tickets: backend.state.tickets, today, campaignId: campaignFor(today)});
  if (!plan.ok) return ctx.toast(plan.error, 'error');
  const forages = [];
  for (const f of plan.forages) {
    const res = validateForage({...f, entry: 'harvest'});
    if (res.error) return ctx.toast(`Ensilage « ${site.title} » : ${res.error}`, 'error');
    forages.push({...res.value, id: f.id});
  }
  const count = plan.summary.ticketCount;
  ctx.modal('Clôturer le chantier', `${count} pesée(s), ${plan.summary.tonnes.toLocaleString('fr-FR')} t net sur ${plan.parcelRows.length} parcelle(s).`,
    `<div class="ls-confirm"><p>La clôture enregistre les lots, les travaux terminés et le rapport. Les positions de l’équipe sont supprimées
      (au plus tard 30 jours après). Les pesées restent dans le chantier.</p>
      <div class="ls-row"><button type="button" class="ls-btn ls-btn-primary" id="ls-close-go">Clôturer le chantier</button></div></div>`, '', 'large');
  $('#ls-close-go')?.addEventListener('click', async () => {
    const button = $('#ls-close-go');
    if (button) button.disabled = true;
    try {
      for (const h of plan.harvests) await saveFarmRecord(ctx.store, 'harvest', h);
      for (const f of forages) await saveFarmRecord(ctx.store, FORAGE_KIND, f);
      for (const w of plan.works) await ctx.store.upsert('interventions', {...(ctx.store.get('interventions', w.id) || {}), ...w},
        {label: `Travail terminé : ${site.title}`});
      const chantier = ctx.store.get('chantiers', backend.siteId);
      if (chantier) {
        await ctx.store.upsert('chantiers', {...chantier, status: 'Terminé', completedAt: today,
          live: {...(chantier.live || {}), closedAt: Date.now(), summary: plan.summary}}, {label: 'Chantier clôturé.'});
      }
      await copyPhotos(backend, site);
      const bytes = flowPdf(liveReportBlocks({site, tickets: backend.state.tickets, summary: {parcelRows: plan.parcelRows},
        closedLabel: new Date().toLocaleDateString('fr-FR')}), {title: site.title, footer: 'Chantier en direct', accent: '#1f4d2f'});
      await backend.closeSite();
      ctx.closeModal();
      await sharePdf(pdfFile(bytes, `Chantier ${site.title} ${today}`), {title: site.title});
      ctx.toast('Chantier clôturé.', 'success');
    } catch (e) {
      if (button) button.disabled = false;
      ctx.toast(e?.message || 'Clôture interrompue : relancez-la, rien ne sera doublé.', 'error');
    }
  });
}

async function copyPhotos(backend, site) {
  for (const t of backend.state.tickets) {
    if (!t.hasPhoto || t.cancelled) continue;
    const bytes = await backend.readTicketPhoto(t.id).catch(() => null);
    if (!bytes) continue;
    const id = safeId(`live_photo_${site.id}_${t.id}`);
    await ctx.store.storage.blobPut(id, new globalThis.Blob([bytes], {type: 'image/jpeg'}));
    await ctx.store.upsert('photos', {id, parcelId: t.parcelId || null, chantierId: site.id, name: `Ticket ${t.number}`,
      mimeType: 'image/jpeg', size: bytes.byteLength, category: 'Photo / constat', documentDate: todayIso(), kind: 'photo', note: 'Ticket de pesée'},
      {label: 'Photo du ticket gardée.'});
  }
}

// --- Nettoyage local (responsable, à l’inactivité) : envois et photos de chantiers clôturés depuis plus de 30 jours ---
export async function cleanupLiveSitesIdle() {
  const c = cloud();
  if (c.error || c.demo || !canManage(c.role) || !ctx.store?.storage) return 0;
  const chantiers = ctx.active('chantiers').filter(x => x.live?.openedAt);
  const sitesById = Object.fromEntries(chantiers.map(x => [x.id, {status: x.live?.closedAt ? 'closed' : 'open', purgeAt: x.live?.closedAt ? x.live.closedAt + PURGE_MS : null}]));
  let removed = 0;
  for (const x of chantiers) {
    const key = `live-outbox:${c.workspaceId}:${x.id}:${c.uid}`;
    const rows = await ctx.store.storage.get(key).catch(() => null);
    if (!Array.isArray(rows)) continue;
    const {keep, drop} = localCleanupRows(rows, sitesById, Date.now());
    if (!drop.length) continue;
    for (const row of drop) if (row.photoKey) await ctx.store.storage.blobDelete(row.photoKey).catch(() => {});
    await ctx.store.storage.set(key, keep);
    removed += drop.length;
  }
  return removed + (purgeDue({status: 'open'}, Date.now()) ? 0 : 0);
}

// --- Alerte sur les appareils ouverts : une aide ou une benne qui arrive sur un chantier où l’on a un poste ---
const watching = new Map();
let unsubscribeSites = null;
export function watchLiveSites() {
  const c = cloud();
  if (c.error || c.demo || unsubscribeSites || typeof document === 'undefined' || document.visibilityState === 'hidden') return;
  const sitesRef = c.db.collection('workspaces').doc(c.workspaceId).collection('liveSites');
  unsubscribeSites = sitesRef.orderBy('createdAt', 'desc').limit(10).onSnapshot(snap => {
    const mine = new Set();
    for (const d of snap.docs) {
      const data = d.data();
      if (data.status === 'open' && data.posts?.[c.uid]) mine.add(d.id);
    }
    for (const [id, off] of watching) if (!mine.has(id)) { off(); watching.delete(id); }
    for (const id of mine) if (!watching.has(id)) watching.set(id, watchEvents(c, id));
  }, () => {});
}
function watchEvents(c, siteId) {
  let primed = false;
  return c.db.collection('workspaces').doc(c.workspaceId).collection('liveSites').doc(siteId).collection('events')
    .orderBy('createdAt', 'desc').limit(1).onSnapshot(snap => {
      if (!primed) { primed = true; return; }
      for (const change of snap.docs) {
        const e = change.data();
        if (e.by === c.uid || !['aide', 'benne'].includes(e.type)) continue;
        haptic(e.type === 'aide' ? 'error' : 'success');
        ctx.toast(e.type === 'aide' ? `${e.byName || 'Quelqu’un'} demande de l’aide sur un chantier en direct.`
          : `${e.byName || 'Quelqu’un'} demande une benne sur un chantier en direct.`, 'info', {
          label: 'Ouvrir', run: () => openLiveSite(siteId)});
      }
    }, () => {});
}
export function unwatchLiveSites() {
  for (const off of watching.values()) off();
  watching.clear();
  unsubscribeSites?.();
  unsubscribeSites = null;
}

void html; void ticketTotals; void LIVE_KIND_LABELS;
