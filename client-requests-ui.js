// Phase 7 (10.55) : demandes des clients d'une ETA dans l'appli (chargé à la demande, hors démarrage).
// - Fiche client : « Demandes en ligne » (créer, envoyer, mettre à jour, arrêter le lien de demande) ;
// - écran « Demandes des clients » : à traiter, planifiées, terminées… ; « Planifier » ouvre le formulaire de travail
//   prérempli, « Refuser » avec un mot pour le client ;
// - temps réel : au premier plan et en ligne, onSnapshot sur workspaces/{id}/clientRequests ; une nouvelle demande
//   fait vibrer, affiche un message « Voir » et un bandeau sur l'accueil. Le client voit l'avancement sur sa page.
// Le jeton du lien est gardé sur la fiche client (requestLink), donc synchronisé entre les appareils de l'ETA.
import {ctx} from './app-context.js';
import {LINKS, REQUESTS, REQUEST_STATUS, receiptPatch, ETA_STATUSES, FILTERS, TO_HANDLE, canHandle, newToken, linkUrl, linkDoc, filterRequests,
  workPrefill, reconcile, etaUpdate, linkMessage, tokenFromText, providerUrl, addProvider, linkParcels, restBase, fromRestDoc, validToken, validRequestId, rpgRequestFeature, rpgRequestLabel} from './client-requests.js';
import {rpgFeatureId} from './rpg.js';
import {localDate, formatNumber} from './utils.js';
import {html} from './safe-html.js';
import {isPending} from './home-priorities.js';
import {haptic} from './motion.js';
import {loadSheet} from './lazy-styles.js';

loadSheet('client-requests.css');

const live = {requests: new Map(), unsubscribe: null, openedFor: '', primed: false, listening: false, filter: 'todo', error: ''};
const role = () => ctx.sync?.role || 'owner';
const pageBase = () => {
  const here = globalThis.location;
  return here && /^https?:$/.test(here.protocol) ? new URL('./', here.href).href : undefined;
};
function cloud() {
  const s = ctx.sync;
  if (!s || s.demoActive) return {ok: false, why: 'La ferme de démonstration ne reçoit pas de demandes.'};
  if (!s.db || !s.user || !s.workspaceId) return {ok: false, why: 'Les demandes en ligne demandent une exploitation cloud (Réglages › Synchronisation).'};
  return {ok: true, s};
}
const requestsRef = s => s.db.collection('workspaces').doc(s.workspaceId).collection(REQUESTS);
const linkStillActive = link => Boolean(link?.token && link.active !== false && Number(link.createdAt)+31*24*60*60*1000>Date.now());
const activeLinks = () => ctx.active('clients').filter(c => linkStillActive(c.requestLink));
const toMs = v => typeof v === 'number' ? v : (v?.toMillis?.() || 0);
const list = () => [...live.requests.values()];
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
function ago(ms, now = Date.now()) {
  const m = Math.round((now - ms) / 60000);
  if (!ms || m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `il y a ${h} h`;
  return `le ${localDate(new Date(ms).toISOString().slice(0, 10))}`;
}

// --- Temps réel ---
function shouldListen() {
  const c = cloud();
  return c.ok && document.visibilityState !== 'hidden' && navigator.onLine !== false && activeLinks().length > 0;
}
function close() { if (live.unsubscribe) { try { live.unsubscribe(); } catch { /* déjà fermé */ } live.unsubscribe = null; } }
function open() {
  const {s} = cloud();
  live.openedFor = `${s.user.uid}:${s.workspaceId}`;
  live.unsubscribe = requestsRef(s).orderBy('createdAt', 'desc').limit(200).onSnapshot(onSnapshot, error => {
    close(); live.error = error?.message || 'erreur'; console.warn('[Parcelles] demandes clients', error);
  });
}
function onSnapshot(snap) {
  const fresh = [];
  for (const change of snap.docChanges()) {
    if (change.type === 'removed') { live.requests.delete(change.doc.id); continue; }
    const data = change.doc.data({serverTimestamps: 'estimate'}) || {};
    const r = {...data, id: change.doc.id, createdAt: toMs(data.createdAt), updatedAt: toMs(data.updatedAt)};
    live.requests.set(r.id, r);
    if (live.primed && change.type === 'added' && r.status === 'nouvelle' && !snap.metadata.hasPendingWrites) fresh.push(r);
  }
  live.primed = true; live.error = '';
  if (fresh.length) notify(fresh);
  refreshViews();
  reconcileNow();
}
function notify(fresh) {
  haptic('success', {enabled: ctx.state().preferences?.nativeHaptics !== false}).catch(() => {});
  const r = fresh[0];
  const text = fresh.length > 1 ? `${fresh.length} nouvelles demandes de clients` : `Nouvelle demande de ${r.clientName} : ${r.work}`;
  ctx.toast(text, 'info', {label: 'Voir', run: () => openInbox()}, {persist: true});
}

// Appelé par app.js après chaque synchronisation et au retour au premier plan : idempotent.
export function watch() {
  if (!live.listening) {
    live.listening = true;
    for (const [target, type] of [[document, 'visibilitychange'], [window, 'online'], [window, 'offline']]) target.addEventListener(type, () => watch());
  }
  const c = cloud(), key = c.ok ? `${c.s.user.uid}:${c.s.workspaceId}` : '';
  if (live.unsubscribe && live.openedFor !== key) { close(); live.requests.clear(); live.primed = false; refreshViews(); }
  if (shouldListen()) { if (!live.unsubscribe) open(); } else close();
  if (!c.ok && live.requests.size) { live.requests.clear(); live.primed = false; refreshViews(); }
  reconcileNow();
  return Boolean(live.unsubscribe);
}

// Travail terminé dans l'appli → « Terminée » sur la page du client.
let reconciling = false;
async function reconcileNow() {
  const c = cloud();
  if (reconciling || !c.ok || !canHandle(role()) || !live.requests.size) return;
  const updates = reconcile(list(), ctx.state().interventions || [], w => isPending(w));
  if (!updates.length) return;
  reconciling = true;
  try { for (const {id, ...patch} of updates) await setStatus(id, patch); } catch (error) { console.warn('[Parcelles] demandes clients', error); }
  finally { reconciling = false; }
}
async function setStatus(id, patch) {
  const {ok, s} = cloud(); if (!ok) throw new Error('Exploitation cloud requise.');
  const ref = requestsRef(s).doc(id), statusRef=ref.parent.parent.collection(REQUEST_STATUS).doc(id);
  await s.db.runTransaction(async tx => {
    const current=(await tx.get(ref)).data();
    if(!current)throw new Error('Demande introuvable.');
    const values=etaUpdate(patch), next={...current,...values}, stamp=s.serverTimestamp();
    tx.update(ref,{...values,handledBy:s.user.uid,updatedAt:stamp});
    tx.set(statusRef,{...receiptPatch(next.status,next.plannedDate),updatedAt:stamp});
  });
}

const receiptRole = s => ['owner', 'manager'].includes(s.role);
const DAY_MS = 86400000;
function receiptCandidate(r) {
  return r.createdAt > Date.now() - 31 * DAY_MS && validRequestId(r.id);
}
// Une action à la fois, sans écrasement ; le serveur contrôle à nouveau le lien et l'échéance.
async function restoreReceipt(id) {
  const {ok,s} = cloud();
  if (!ok || !receiptRole(s) || !validRequestId(id)) throw new Error('Action réservée à la gestion.');
  const ref = requestsRef(s).doc(id), statusRef = ref.parent.parent.collection(REQUEST_STATUS).doc(id);
  return s.db.runTransaction(async tx => {
    const receipt = await tx.get(statusRef);
    if (receipt.exists) return false;
    const source = (await tx.get(ref)).data();
    if (!source) throw new Error('Demande introuvable.');
    tx.set(statusRef, {...receiptPatch(source.status, source.plannedDate), updatedAt: s.serverTimestamp()});
    return true;
  });
}

// --- Accueil : bandeau « n demandes de clients à traiter » ---
export function decorateHome(grid = document.querySelector('.today-grid')) {
  if (!grid) return;
  const todo = list().filter(r => TO_HANDLE.includes(r.status));
  let slot = grid.querySelector('#home-client-requests');
  if (!todo.length) { slot?.remove(); return; }
  if (!slot) { slot = document.createElement('div'); slot.id = 'home-client-requests'; slot.className = 'cr-home-slot'; grid.prepend(slot); }
  const last = filterRequests(todo, 'todo')[0];
  slot.innerHTML = String(html`<button type="button" class="home-late cr-home" data-action="open-client-requests" aria-label="${plural(todo.length, 'demande de client à traiter', 'demandes de clients à traiter')} : ouvrir">
    <span class="home-late-count" aria-hidden="true">${todo.length}</span>
    <span class="home-late-text"><b>${todo.length > 1 ? 'Demandes de clients' : 'Demande de client'}</b><span>${last.clientName} · ${last.work}${last.urgent ? ' · urgent' : ''}</span></span><span class="home-chevron" aria-hidden="true">›</span></button>`);
}
function refreshViews() {
  decorateHome();
  try { navigator.setAppBadge?.(list().filter(r => r.status === 'nouvelle').length || 0)?.catch?.(() => {}); } catch { /* pas de pastille */ }
  const inbox = document.getElementById('cr-inbox'); if (inbox) renderInbox(inbox);
  for (const box of document.querySelectorAll('[data-client-requests]')) renderClientSection(box, box.dataset.clientRequests);
}

// --- Écran « Demandes des clients » ---
export async function openInbox(filter = '') {
  if (filter) live.filter = filter;
  await loadSheet('client-requests.css');
  const c = cloud();
  const body = String(c.ok ? html`<div id="cr-inbox" class="cr-inbox"></div>` : html`<div class="empty-state">${c.why}</div>`);
  ctx.modal('Demandes des clients', 'Ce que vos clients vous demandent de faire chez eux, en temps réel.', body,
    '<button class="button secondary" data-action="open-clients">Clients</button><button class="button secondary" data-action="close-modal">Fermer</button>', 'large');
  const box = document.getElementById('cr-inbox'); if (!box) return;
  watch();
  box.addEventListener('click', onInboxClick);
  renderInbox(box);
  markSeen();
}
// Les nouvelles demandes affichées passent à « Vue » : le client sait que l'ETA l'a lue.
async function markSeen() {
  if (!canHandle(role())) return;
  const fresh = list().filter(r => r.status === 'nouvelle');
  for (const r of fresh) await setStatus(r.id, {status: 'vue'}).catch(() => {});
}
function where(r) {
  const pac = !r.parcelNames?.length && r.rpgParcels?.length;
  const parts = [r.parcelNames?.length ? r.parcelNames.join(', ') : '', pac ? String(r.place || '').split('\n').filter(l => !/^Parcelles? PAC /.test(l)).join(' ') : r.place].filter(Boolean);
  return parts.join(' · ') || (pac ? '' : 'Lieu non précisé');
}
function rowHtml(r) {
  const handle = canHandle(role()) && TO_HANDLE.includes(r.status);
  const when = r.wishedDate ? `souhaité le ${localDate(r.wishedDate)}` : 'dès que possible';
  const status = r.status === 'planifiee' && r.plannedDate ? `Planifiée le ${localDate(r.plannedDate)}` : ETA_STATUSES[r.status] || r.status;
  const gps = Number.isFinite(r.lat) && Number.isFinite(r.lng) ? `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}` : '';
  const phone = String(r.contact || '').replace(/[^\d+]/g, '');
  const actions = [
    handle && html`<button class="small-button" data-cr="plan" data-id="${r.id}">Planifier</button><button class="small-button" data-cr="refuse" data-id="${r.id}">Refuser</button>`,
    r.workId && ctx.store.get('interventions', r.workId) && html`<button class="small-button" data-action="edit-work" data-id="${r.workId}">Voir le travail</button>`,
    receiptRole(ctx.sync || {}) && receiptCandidate(r) && html`<button class="small-button" data-cr="restore-receipt" data-id="${r.id}">Rétablir le suivi client</button>`,
    phone.replace(/\D/g, '').length >= 6 && html`<a class="small-button" href="tel:${phone}">Appeler</a>`,
    gps && html`<a class="small-button" href="${gps}" target="_blank" rel="noopener">Position</a>`
  ].filter(Boolean);
  const pac = !r.parcelIds?.length ? rpgState(r) : [];
  const pacOwner = pac.length && canHandle(role()) && r.status !== 'refusee' && r.status !== 'annulee'
    && pac.some(x => x.feature && x.parcel?.clientId !== clientFor(r).id);
  if (pacOwner) actions.push(html`<button class="small-button" data-cr="attach" data-id="${r.id}">Rattacher à ${r.clientName}</button>`);
  return html`<article class="list-row cr-row${r.urgent ? ' is-urgent' : ''}" data-id="${r.id}">
    <div class="cr-main"><strong>${r.work} · ${r.clientName}${r.urgent ? html` <span class="cr-badge is-urgent">Urgent</span>` : ''}</strong>
      ${pac.length ? html`<small class="cr-pac">${pac.length > 1 ? 'Parcelles PAC' : 'Parcelle PAC'} : ${pac.map(x => rpgRequestLabel(x.e) + (x.parcel ? ` (${x.parcel.nom}${x.parcel.clientId ? '' : ', sans client'})` : ''))
        .join(' ; ')}</small>` : ''}
      <small>${[where(r), r.areaHa ? `${formatNumber(r.areaHa)} ha` : '', when].filter(Boolean).join(' · ')}</small>
      ${r.note ? html`<small class="cr-note">« ${r.note} »</small>` : ''}
      <small><span class="cr-badge is-${r.status}">${status}</span> · reçue ${ago(r.createdAt)}${r.contact ? ` · ${r.contact}` : ''}</small>
      ${r.etaNote ? html`<small>Votre mot : ${r.etaNote}</small>` : ''}
      <div class="cr-refuse" hidden><label>Mot pour le client (facultatif)<textarea maxlength="500" rows="2" placeholder="Par exemple : matériel indisponible cette semaine"></textarea></label>
        <div class="cr-actions"><button class="small-button" data-cr="refuse-cancel" data-id="${r.id}">Annuler</button><button class="small-button danger" data-cr="refuse-ok" data-id="${r.id}">Refuser la demande</button></div></div>
    </div>${actions.length ? html`<div class="cr-actions">${actions}</div>` : ''}</article>`;
}
function renderInbox(box) {
  const all = list();
  const chips = Object.entries(FILTERS).map(([key, f]) => {
    const n = all.filter(f.test).length, on = live.filter === key;
    return html`<button type="button" class="filter-chip${on ? ' is-active' : ''}" data-cr="filter" data-filter="${key}" aria-pressed="${String(on)}">${f.label}${n ? ` (${n})` : ''}</button>`;
  });
  const shown = filterRequests(all, live.filter);
  const links = activeLinks().length;
  const empty = !links
    ? 'Aucun lien de demande actif. Ouvrez un client puis « Créer le lien de demande » et envoyez-le-lui : ses demandes arriveront ici.'
    : live.unsubscribe && !live.primed ? 'Chargement…'
      : live.filter === 'todo' ? 'Aucune demande à traiter.' : 'Aucune demande ici.';
  const note = live.error ? `Réception interrompue (${live.error}). Elle reprend à la prochaine synchronisation.`
    : live.unsubscribe ? `Reçues en direct · ${plural(links, 'client relié', 'clients reliés')}.`
      : links ? 'Hors connexion : les demandes arriveront au retour du réseau.' : '';
  box.innerHTML = String(html`<div class="chip-row" role="group" aria-label="Filtrer les demandes">${chips}</div>
    <div class="stack-list">${shown.length ? shown.map(rowHtml) : html`<div class="empty-state">${empty}</div>`}</div>${note ? html`<p class="form-note">${note}</p>` : ''}${links && canHandle(role()) ? pushHtml() : ''}`);
}
async function onInboxClick(event) {
  const b = event.target.closest('[data-cr]'); if (!b) return;
  const what = b.dataset.cr, r = live.requests.get(b.dataset.id || ''), box = event.currentTarget;
  if (what === 'filter') { live.filter = b.dataset.filter; renderInbox(box); return; }
  if (what === 'push-on' || what === 'push-off') {
    b.disabled = true;
    try {
      if (what === 'push-on') { await pushOn(); ctx.toast('Cet appareil sera prévenu de chaque nouvelle demande, même appli fermée.', 'success'); }
      else { await pushOff(); ctx.toast('Cet appareil ne sera plus prévenu appli fermée.', 'success'); }
    } catch (error) { ctx.toast(error?.message || 'Notifications impossibles.', 'error'); }
    renderInbox(box); return;
  }
  if (!r) return;
  const row = b.closest('.cr-row'), refuse = row?.querySelector('.cr-refuse');
  if (what === 'refuse') { refuse.hidden = false; refuse.querySelector('textarea').focus(); return; }
  if (what === 'refuse-cancel') { refuse.hidden = true; return; }
  if (what === 'refuse-ok') {
    b.disabled = true;
    try { await setStatus(r.id, {status: 'refusee', etaNote: refuse.querySelector('textarea').value}); ctx.toast('Demande refusée : le client le voit sur sa page.', 'success'); }
    catch (error) { b.disabled = false; ctx.toast(`Refus impossible : ${error?.message || 'erreur'}`, 'error'); }
    return;
  }
  if (what === 'restore-receipt') {
    b.disabled = true;
    try {
      const restored = await restoreReceipt(r.id);
      ctx.toast(restored ? 'Suivi client rétabli. La demande n’a pas changé.' : 'Le suivi client existe déjà.', 'success');
    } catch { ctx.toast('Suivi non rétabli : vérifiez la connexion et que le lien client est encore actif.', 'error'); }
    finally { b.disabled = false; }
    return;
  }
  if (what === 'plan') plan(r);
  if (what === 'attach') {
    b.disabled = true;
    try {
      const {attached} = await ensureRpgParcels(r, {attach: true});
      ctx.toast(attached ? `${plural(attached, 'parcelle rattachée', 'parcelles rattachées')} à ${r.clientName}.` : `Les parcelles sont déjà à ${r.clientName}.`, 'success');
    } catch (error) { ctx.toast(error?.message || 'Rattachement impossible.', 'error'); }
    renderInbox(box);
  }
}
// --- Parcelles PAC choisies par le client sur sa carte (10.61.2) ---
// Chaque entrée de la demande, sa parcelle déjà dans l'appli (même identifiant RPG que l'ajout depuis la carte) ou null.
function rpgState(r) {
  const parcels = ctx.active('parcelles');
  return (r.rpgParcels || []).map(e => {
    const feature = rpgRequestFeature(e);
    let sourceId = ''; try { sourceId = feature ? rpgFeatureId(feature, {year: e.year}) : ''; } catch { sourceId = ''; }
    return {e, feature, parcel: sourceId ? parcels.find(p => p.sourceId === sourceId) || null : null};
  });
}
const sameName = (a, b) => String(a || '').trim().toLocaleLowerCase('fr') === String(b || '').trim().toLocaleLowerCase('fr');
// Client de la demande : sa fiche, sinon un client du même nom, sinon {name} à créer (nom donné dans la demande).
function clientFor(r) {
  const own = ctx.store.get('clients', r.clientId);
  if (own && !own.deletedAt) return own;
  return ctx.active('clients').find(c => sameName(c.name, r.clientName)) || {id: '', name: r.clientName || 'Client'};
}
// Crée les parcelles PAC absentes (« Prestation », sans client, sauf attach) ; attach : les rattache au client de la demande.
async function ensureRpgParcels(r, {attach = false} = {}) {
  const {addRpgParcel} = await import('./map-records.js');
  let client = attach ? clientFor(r) : null;
  if (client && !client.id) client = await ctx.store.upsert('clients', {name: client.name, source: 'local'}, {label: `Client créé : ${client.name}`});
  const ids = []; let created = 0, attached = 0;
  for (const {e, feature, parcel} of rpgState(r)) {
    if (!feature) continue;
    let p = parcel;
    if (!p) {
      const result = await addRpgParcel(ctx.store, feature, {year: e.year, nom: `RPG ${e.rpgId} · ${r.clientName}`, ownershipType: 'service',
        clientId: client?.id || '', allowNoClient: true});
      p = result.parcel; if (result.created) { created++; if (client) attached++; }
    } else if (client && p.clientId !== client.id) {
      p = await ctx.store.upsert('parcelles', {id: p.id, clientId: client.id, ownershipType: p.ownershipType === 'own' ? 'service' : p.ownershipType},
        {label: `Parcelle rattachée à ${client.name} : ${p.nom}`});
      attached++;
    }
    ids.push(p.id);
  }
  if (!ids.length) throw new Error('Le contour des parcelles PAC n’a pas été transmis : précisez la parcelle à la main.');
  if (client?.requestLink?.token && client.requestLink.active !== false && attached) updateLinkParcels(ctx.store.get('clients', client.id)).catch(() => {});
  return {ids, created, attached};
}
// Planifier : formulaire de travail prérempli (« À faire » à la date souhaitée) ; à l'enregistrement, la demande passe
// « Planifiée » avec la date et le travail, que le client voit.
async function plan(r) {
  let rpgIds = [];
  if (!r.parcelIds?.length && r.rpgParcels?.length) {
    try { rpgIds = (await ensureRpgParcels(r)).ids; } catch (error) { ctx.toast(error?.message || 'Parcelles PAC indisponibles.', 'error'); }
  }
  const data = ctx.state(), today = ctx.todayIso();
  const parcels = (rpgIds.length ? rpgIds : r.parcelIds || []).map(id => ctx.parcelById(id, data)).filter(Boolean);
  const own = ctx.active('parcelles', data).filter(p => p.clientId === r.clientId);
  const prefill = workPrefill(r, {today});
  const done = async work => {
    if (!work?.id) return;
    try {
      await setStatus(r.id, {status: 'planifiee', workId: work.id, plannedDate: work.plannedDate || work.date || prefill.plannedDate});
      ctx.toast(`Demande planifiée : ${r.clientName} voit la date sur sa page.`, 'success');
    } catch (error) { ctx.toast(`Travail enregistré, mais la demande n’a pas pu être mise à jour : ${error?.message || 'erreur'}`, 'error'); }
  };
  if (parcels.length > 1) {
    ctx.openBatchWorkForm(parcels.map(p => p.id), {type: prefill.type, status: 'À faire', date: prefill.date, note: prefill.note}, {onSaved: saved => {
      const batchId = saved?.[0]?.batchId;
      done(batchId ? ctx.active('interventions').find(w => w.batchId === batchId) : null);
    }});
    return;
  }
  const parcel = parcels[0] || own[0];
  if (!parcel) { ctx.toast('Rattachez d’abord une parcelle à ce client (fiche de la parcelle › Client).', 'error'); return; }
  if (!parcels.length) ctx.toast('Parcelle à préciser : le client a seulement décrit le lieu.', 'info');
  ctx.openWorkForm(prefill, parcel.id, {onSaved: done});
}

// --- Notifications appli fermée (10.55) : Web Push par le Worker PARCELLES_PASSKEY_ENDPOINT ---
const pushEndpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
const pushKey = () => String(globalThis.PARCELLES_PUSH_PUBLIC_KEY || '');
const pushSupported = () => Boolean(pushEndpoint() && pushKey() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
const pushStoreKey = () => `parcelles:push-demandes:${ctx.sync?.workspaceId || ''}`;
const pushOnHere = () => { try { return Boolean(localStorage.getItem(pushStoreKey())) && Notification.permission === 'granted'; } catch { return false; } };
const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
function pushHtml() {
  if (!pushSupported()) {
    return isIos() && !standalone() && pushEndpoint()
      ? html`<p class="form-note cr-push">Pour être prévenu appli fermée sur iPhone : Safari › Partager › « Sur l’écran d’accueil », puis ouvrez Parcelles depuis l’icône et revenez ici.</p>`
      : '';
  }
  return pushOnHere()
    ? html`<div class="cr-push"><p class="form-note">Cet appareil est prévenu de chaque nouvelle demande, même appli fermée.</p><button type="button" class="small-button" data-cr="push-off">Ne plus prévenir cet appareil</button></div>`
    : html`<div class="cr-push"><p class="form-note">Être prévenu sur ce téléphone même quand Parcelles est fermé.</p><button type="button" class="small-button" data-cr="push-on">Me prévenir appli fermée</button></div>`;
}
const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));
async function pushCall(path, body) {
  const res = await fetch(pushEndpoint() + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Service indisponible (${res.status}).`);
}
async function pushOn() {
  const {ok, why, s} = cloud(); if (!ok) throw new Error(why);
  // Demandée tout de suite, dans le geste de l'utilisateur (Safari l'exige).
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications refusées : autorisez-les pour Parcelles dans les réglages du téléphone.');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(pushKey())});
  await pushCall('/push/subscribe', {idToken: await s.user.getIdToken(), workspaceId: s.workspaceId, subscription: sub.toJSON()});
  localStorage.setItem(pushStoreKey(), sub.endpoint);
}
async function pushOff() {
  const {ok, why, s} = cloud(); if (!ok) throw new Error(why);
  const endpoint = localStorage.getItem(pushStoreKey()) || '';
  localStorage.removeItem(pushStoreKey());
  if (endpoint) await pushCall('/push/unsubscribe', {idToken: await s.user.getIdToken(), workspaceId: s.workspaceId, endpoint});
}

// --- Fiche client : « Demandes en ligne » ---
export async function clientSection(box, clientId) {
  if (!box) return;
  await loadSheet('client-requests.css');
  box.dataset.clientRequests = clientId;
  if (!box.dataset.crBound) { box.dataset.crBound = '1'; box.addEventListener('click', onSectionClick); }
  renderClientSection(box, clientId);
  watch();
}
function renderClientSection(box, clientId) {
  const client = ctx.store.get('clients', clientId); if (!client) return;
  const c = cloud(), link = client.requestLink, on = link?.token && link.active !== false;
  const mine = filterRequests(list().filter(r => r.clientId === clientId), 'all').slice(0, 5);
  const handle = canHandle(role());
  let inner;
  if (!c.ok) inner = html`<p class="form-note">${c.why}</p>`;
  else if (!on) inner = html`<p class="form-note">Un lien à envoyer au client : il y demande un travail chez lui (parcelle, date souhaitée, urgence, position), sans compte ni appli. Vous recevez la demande en direct et il suit où elle en est.</p>
      ${handle ? html`<button type="button" class="button primary" data-crs="create">Créer le lien de demande</button>` : html`<p class="form-note">Seuls le propriétaire, un responsable ou un collaborateur créent ce lien.</p>`}`;
  else {
    const url = linkUrl(link.token, pageBase());
    inner = html`<label class="cr-link">Lien du client<input type="text" readonly value="${url}" data-crs-url></label>
      <div class="cr-actions"><button type="button" class="small-button" data-crs="copy">Copier</button>
        ${client.phone ? html`<button type="button" class="small-button" data-crs="sms">Envoyer par SMS</button>` : ''}
        ${client.email ? html`<button type="button" class="small-button" data-crs="mail">Par e-mail</button>` : ''}
        ${navigator.share ? html`<button type="button" class="small-button" data-crs="share">Partager</button>` : ''}
        ${handle ? html`<button type="button" class="small-button" data-crs="refresh">Mettre à jour ses parcelles</button><button type="button" class="small-button danger" data-crs="stop">Arrêter le lien</button>` : ''}</div>
      ${mine.length ? html`<div class="stack-list">${mine.map(r => html`<button type="button" class="list-row is-button" data-crs="inbox"><div><strong>${r.work}</strong><small>${where(r) || 'Parcelle PAC'} · ${ETA_STATUSES[r.status] || r.status} · ${ago(r.createdAt)}</small></div><b>›</b></button>`)}</div>`
    : html`<p class="form-note">Aucune demande reçue pour l’instant.</p>`}`;
  }
  box.hidden = false;
  box.innerHTML = String(html`<h3>Demandes en ligne</h3>${inner}`);
}
async function onSectionClick(event) {
  const b = event.target.closest('[data-crs]'); if (!b) return;
  const box = event.currentTarget, clientId = box.dataset.clientRequests, client = ctx.store.get('clients', clientId);
  if (!client) return;
  const what = b.dataset.crs, url = client.requestLink?.token ? linkUrl(client.requestLink.token, pageBase()) : '';
  const message = () => linkMessage({clientName: client.contact || client.name, etaName: etaName(), url});
  try {
    if (what === 'create') { b.disabled = true; await createLink(client); ctx.toast('Lien créé : envoyez-le au client.', 'success'); }
    else if (what === 'copy') { await ctx.copyText(url); ctx.toast('Lien copié.', 'success'); }
    else if (what === 'sms') location.href = `sms:${encodeURIComponent(client.phone.replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(message())}`;
    else if (what === 'mail') location.href = `mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent('Vos demandes de travaux')}&body=${encodeURIComponent(message())}`;
    else if (what === 'share') await navigator.share({title: 'Demander un travail', text: message()}).catch(() => {});
    else if (what === 'refresh') { b.disabled = true; await updateLinkParcels(client); ctx.toast('Parcelles du lien mises à jour.', 'success'); }
    else if (what === 'stop') {
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Confirmer l’arrêt'; return; }
      b.disabled = true; await stopLink(client); ctx.toast('Lien arrêté : la page du client ne permet plus de demander.', 'success');
    } else if (what === 'inbox') openInbox('all');
  } catch (error) { b.disabled = false; ctx.toast(`Action impossible : ${error?.message || 'erreur inconnue'}`, 'error'); }
  renderClientSection(box, clientId);
}
const etaName = () => ctx.sync?.workspace?.name || ctx.state().exploitation?.nom || 'Votre entreprise';
export async function createLink(client) {
  const {ok, why, s} = cloud(); if (!ok) throw new Error(why);
  if (!canHandle(role())) throw new Error('Votre rôle ne permet pas de créer ce lien.');
  const token = newToken();
  const data = linkDoc({workspaceId: s.workspaceId, client, parcels: ctx.state().parcelles || [], etaName: etaName(), uid: s.user.uid});
  await s.db.collection(LINKS).doc(token).set({...data, createdAt: s.serverTimestamp(), updatedAt: s.serverTimestamp()});
  await ctx.store.upsert('clients', {id: client.id, requestLink: {token, active: true, createdAt: Date.now()}}, {label: `Lien de demande créé : ${client.name}`});
  watch();
  return token;
}
async function updateLinkParcels(client) {
  const {ok, why, s} = cloud(); if (!ok) throw new Error(why);
  const data = linkDoc({workspaceId: s.workspaceId, client, parcels: ctx.state().parcelles || [], etaName: etaName(), uid: s.user.uid});
  await s.db.collection(LINKS).doc(client.requestLink.token).update({clientName: data.clientName, etaName: data.etaName, parcels: data.parcels, updatedAt: s.serverTimestamp()});
}
async function stopLink(client) {
  const {ok, why, s} = cloud(); if (!ok) throw new Error(why);
  await s.db.collection(LINKS).doc(client.requestLink.token).update({active: false, updatedAt: s.serverTimestamp()});
  await ctx.store.upsert('clients', {id: client.id, requestLink: {...client.requestLink, active: false}}, {label: `Lien de demande arrêté : ${client.name}`});
  watch();
}

export const requestsSnapshot = () => list();

// --- Côté agriculteur (10.55) : « Mes prestataires » ---
// L'agriculteur qui utilise Parcelles garde ici les liens reçus de ses ETA ; « Demander un travail » ouvre la page de
// demande, préremplie avec la parcelle (nom, surface, position) quand on part d'une parcelle. Rien n'est écrit dans
// l'exploitation de l'ETA depuis l'appli : la page publique s'en charge, avec les mêmes contrôles.
const providers = () => (ctx.state().preferences?.providerLinks || []).filter(p => validToken(p?.token));
async function readLink(token) {
  const cfg = globalThis.PARCELLES_FIREBASE_CONFIG || {};
  if (!cfg.projectId) throw new Error('Service indisponible.');
  if (navigator.onLine === false) throw new Error('Connexion Internet nécessaire pour vérifier le lien.');
  const res = await fetch(`https://firestore.googleapis.com/v1/${restBase(cfg.projectId)}/${LINKS}/${token}?key=${encodeURIComponent(cfg.apiKey)}`, {cache: 'no-store', referrerPolicy: 'no-referrer'});
  if (res.status === 404) throw new Error('Ce lien n’existe pas ou a été supprimé : demandez-en un nouveau à votre prestataire.');
  if (!res.ok) throw new Error(`Vérification impossible (${res.status}).`);
  return fromRestDoc(await res.json());
}
function providerParcel(parcelId) {
  const p = parcelId ? ctx.parcelById(parcelId) : null;
  if (!p) return null;
  const [one] = linkParcels([{...p, clientId: '_'}], '_');
  return {name: one.name, areaHa: one.areaHa, lat: one.lat, lng: one.lng};
}
// Sans « noopener » dans window.open : avec, il renvoie toujours null et le repli quitterait l'appli.
function openUrl(url) { const w = window.open(url, '_blank'); if (w) w.opener = null; else location.href = url; }
export async function openProviders(parcelId = '') {
  await loadSheet('client-requests.css');
  const saved = providers(), parcel = providerParcel(parcelId);
  const rows = saved.map(p => html`<div class="list-row cr-row"><div class="cr-main"><strong>${p.etaName}</strong><small>Pour ${p.clientName || 'vous'}${p.active === false ? ' · lien arrêté' : ''}</small></div>
    <div class="cr-actions"><button type="button" class="small-button" data-pv="ask" data-token="${p.token}">${parcel ? `Demander pour ${parcel.name}` : 'Demander un travail'}</button><button type="button" class="small-button danger" data-pv="remove" data-token="${p.token}">Retirer</button></div></div>`);
  ctx.modal('Mes prestataires', parcel ? `Demander un travail sur ${parcel.name} à une entreprise de travaux.` : 'Les entreprises de travaux (ETA, CUMA…) qui vous ont envoyé leur lien de demande.',
    String(html`<div class="cr-inbox" id="cr-providers">${rows.length ? html`<div class="stack-list">${rows}</div>` : html`<p class="form-note">Votre ETA vous envoie un lien de demande (SMS ou e-mail). Collez-le ci-dessous : vous pourrez ensuite lui demander un travail depuis une parcelle, sans rien ressaisir.</p>`}
      <form class="cr-link" id="cr-provider-form" novalidate><label class="cr-link">Ajouter un lien reçu<input type="url" name="link" placeholder="https://…/demande.html#…" autocomplete="off" required></label>
        <p class="form-error" role="alert"></p><button type="submit" class="button secondary">Ajouter</button></form></div>`),
    '<button class="button secondary" data-action="close-modal">Fermer</button>', 'large');
  const box = document.getElementById('cr-providers'); if (!box) return;
  box.addEventListener('click', async event => {
    const b = event.target.closest('[data-pv]'); if (!b) return;
    const entry = providers().find(p => p.token === b.dataset.token); if (!entry) return;
    if (b.dataset.pv === 'ask') openUrl(providerUrl(entry.token, parcel, pageBase()));
    if (b.dataset.pv === 'remove') {
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Confirmer'; return; }
      await ctx.store.setPreferences({providerLinks: providers().filter(p => p.token !== entry.token)});
      ctx.toast(`${entry.etaName} retiré de vos prestataires.`, 'success'); openProviders(parcelId);
    }
  });
  box.querySelector('#cr-provider-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, error = form.querySelector('.form-error'), button = form.querySelector('button');
    const token = tokenFromText(form.elements.link.value);
    if (!token) { error.textContent = 'Lien non reconnu : collez l’adresse complète reçue (…/demande.html#…).'; return; }
    button.disabled = true;
    try {
      const link = await readLink(token);
      await ctx.store.setPreferences({providerLinks: addProvider(providers(), {token, etaName: String(link.etaName || 'Prestataire').slice(0, 120), clientName: String(link.clientName || '').slice(0, 120), active: link.active !== false, addedAt: Date.now()})});
      ctx.toast(`${link.etaName} ajouté à vos prestataires.`, 'success');
      openProviders(parcelId);
    } catch (e) { error.textContent = e?.message || 'Lien non reconnu.'; button.disabled = false; }
  });
}
// Fiche parcelle › Actions › « Demander un travail à un prestataire » : un seul lien, la page s'ouvre directement.
export function askProvider(parcelId) {
  const usable = providers().filter(p => p.active !== false);
  if (usable.length === 1) { openUrl(providerUrl(usable[0].token, providerParcel(parcelId), pageBase())); return; }
  openProviders(parcelId);
}

