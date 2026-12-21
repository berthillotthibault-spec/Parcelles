// Accès sans compte (10.62) : donner un accès du jour à quelqu’un sans compte, publier sa planche, recevoir ses retours.
// Chargé à la demande (lazy-modules.js : fieldAccess). Actions : open-field-access, open-field-reports.
// Le code à 6 chiffres n’est affiché qu’une fois ; le message d’envoi contient le lien, jamais le code.
import {ctx} from './app-context.js';
import {
  ACCESS_CHOICES, validateAccess, accessEndFor, accessStatus, remainingText, candidateItems, defaultSelection, boardFromSelection,
  boardErrors, boardSignature, hasFieldScope, legacyBoardToClear, planAccept, refKind, shareMessage, terrainUrl
} from './field-access.js';
import {qrSvg} from './qr.js';
import {confirmInPlace, haptic} from './motion.js';
import {escapeHtml as e, geometryCentroid} from './utils.js';
import {loadSheet} from './lazy-styles.js';
import {itemTitle} from './team-work.js';
import {isTreatment} from './phyto.js';
import {isGrazingType} from './quick-work.js';
import {needsFinishDetails, finishWithDetails} from './work-actions.js';

loadSheet('field-access.css');

const PICK_KEY = ws => `parcelles.fieldPick:${ws}`;
const KIND_LABEL = {hours: 'Heures', done: 'Travail fait', note: 'Note', ack: 'Lu'};
const live = {unsub: null, listening: false, reports: new Map(), primed: false, active: -1, checkedAt: 0, openedFor: ''};
const dateFr = ms => new Date(ms).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});

// --- État du cloud : chaque cas a son message clair ---
export function cloudState() {
  const s = ctx.sync;
  if (!s || s.demoActive) return {ok: false, reason: 'demo', message: 'La ferme de démonstration ne donne pas d’accès. Passez à une exploitation cloud.'};
  if (!s.user || !s.workspaceId || !s.db) {
    return {ok: false, reason: 'nocloud', message: 'Les accès sans compte demandent une exploitation cloud (Réglages › Synchronisation).'};
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {ok: false, reason: 'offline', message: 'Hors connexion : les accès se créent et s’arrêtent en ligne. Les accès existants restent valables jusqu’à leur fin.'};
  }
  return {ok: true, s};
}
const role = () => ctx.sync?.role || 'viewer';
const canManage = () => ['owner', 'manager'].includes(role());
const canPublish = () => ['owner', 'manager', 'editor'].includes(role());
const accessesRef = s => s.db.collection('workspaces').doc(s.workspaceId).collection('fieldAccess');
const reportsRef = s => s.db.collection('workspaces').doc(s.workspaceId).collection('fieldReports');
const memberEnd = () => ctx.sync?.member?.memberExpiresAt ?? null;
const endpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
const todayIso = () => ctx.todayIso();
const farmName = () => ctx.sync?.workspace?.name || ctx.state()?.exploitation?.nom || '';
const pageHref = () => globalThis.location?.href || 'https://parcelles.invalid/';

// Appel du Worker (routes /field/*). Le jeton ne voyage que dans le corps JSON.
async function callWorker(path, body) {
  const base = endpoint();
  if (!base) throw new Error('Accès sans compte indisponible sur cet appareil.');
  const response = await fetch(`${base}${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Action impossible pour le moment.'), {status: response.status});
  return data;
}
const idToken = () => ctx.sync.user.getIdToken();
const fail = error => ctx.toast(error?.message || String(error), 'error');

// --- Planche : sélection, publication (jamais de contenu inchangé republié) ---
function centresOf(state) {
  const out = {};
  for (const p of Array.isArray(state.parcelles) ? state.parcelles : []) {
    const c = p?.geometry ? geometryCentroid(p.geometry) : null;
    if (p?.id && c) out[p.id] = {lat: c.latitude, lng: c.longitude};
  }
  return out;
}
async function sheetsFor(state) {
  try { const m = await import('./machine-sheets.js'); return (await m.boardSheets?.(state)) || []; }
  catch (error) { console.warn('[Parcelles] fiches absentes de la planche', error); return []; }
}
async function docsFor(state) {
  try { const m = await import('./duer.js'); const doc = m.duerBoardDoc?.(state); return doc ? [doc] : []; }
  catch (error) { console.warn('[Parcelles] DUER absent de la planche', error); return []; }
}
function selectionFor(access, rows) {
  try {
    const saved = JSON.parse(localStorage.getItem(PICK_KEY(access.id)) || 'null');
    if (Array.isArray(saved)) return saved.filter(x => typeof x === 'string');
  } catch { /* choix illisible : sélection automatique */ }
  return defaultSelection(rows);
}

// Publie la planche de chaque accès actif (ou de celui donné). Renvoie le nombre de planches republiées.
export async function publishBoards({only = ''} = {}) {
  const c = cloudState();
  if (!c.ok || !canPublish()) return 0;
  const {s} = c;
  const snap = await accessesRef(s).where('active', '==', true).get();
  const state = ctx.state(), now = Date.now(), day = todayIso();
  const sheets = await sheetsFor(state), docs = await docsFor(state), centres = centresOf(state);
  let published = 0;
  for (const d of snap.docs) {
    const access = {...d.data(), id: d.id};
    if (only && access.id !== only) continue;
    if (accessStatus(access, now) !== 'active' || !hasFieldScope(access,'board')) continue;
    const rows = candidateItems(state, {day, person: access.label});
    const board = boardFromSelection(state, {farmName: farmName(), day, refs: selectionFor(access, rows), sheets, docs, centres, now});
    const errors = boardErrors(board);
    if (errors.length) {
      if (only) throw new Error(errors[0]);
      console.warn('[Parcelles] planche refusée', errors); continue;
    }
    const signature = boardSignature(board);
    if (access.boardServerAt && boardSignature(access.board) === signature) continue;
    const result = await callWorker('/field/board',{idToken:await s.user.getIdToken(),workspaceId:s.workspaceId,accessId:access.id,board});
    if (result.ok!==true || typeof result.changed!=='boolean') throw new Error('Publication serveur non confirmée.');
    if (result.changed) published++;
  }
  return published;
}

// --- Retours du terrain : écoute temps réel, seulement s’il existe un accès actif ---
async function refreshActiveCount(s) {
  live.checkedAt = Date.now();
  try { live.active = (await accessesRef(s).where('active', '==', true).limit(20).get()).size; }
  catch { live.active = 0; }
}
function closeListener() {
  if (live.unsub) { try { live.unsub(); } catch { /* déjà fermé */ } live.unsub = null; }
}
function onReports(snap) {
  const fresh = [];
  for (const change of snap.docChanges()) {
    if (change.type === 'removed') { live.reports.delete(change.doc.id); continue; }
    const r = {...change.doc.data(), id: change.doc.id};
    live.reports.set(r.id, r);
    if (live.primed && change.type === 'added' && !snap.metadata.hasPendingWrites) fresh.push(r);
  }
  live.primed = true;
  if (fresh.length) {
    haptic('success', {enabled: ctx.state().preferences?.nativeHaptics !== false}).catch(() => {});
    ctx.toast(fresh.length > 1 ? `${fresh.length} nouveaux retours du terrain` : `Retour du terrain : ${fresh[0].authorName}`, 'info',
      {label: 'Voir', run: () => openFieldReports()}, {persist: true});
  }
  refreshOpenReports();
}
// Appelé après chaque synchronisation et au retour au premier plan : idempotent.
export function watchFieldReports() {
  if (!live.listening) {
    live.listening = true;
    for (const [target, type] of [[document, 'visibilitychange'], [window, 'online'], [window, 'offline']]) target.addEventListener(type, () => watchFieldReports());
  }
  const c = cloudState();
  if (!c.ok || !canManage()) { closeListener(); live.reports.clear(); live.primed = false; return false; }
  const key = `${c.s.user.uid}:${c.s.workspaceId}`;
  if (live.unsub && live.openedFor !== key) { closeListener(); live.reports.clear(); live.primed = false; }
  if (!live.checkedAt || Date.now() - live.checkedAt > 10 * 60000) {
    refreshActiveCount(c.s).then(() => watchFieldReports());
    return Boolean(live.unsub);
  }
  const listen = live.active > 0 && document.visibilityState !== 'hidden' && navigator.onLine !== false;
  if (listen && !live.unsub) {
    live.openedFor = key;
    live.unsub = reportsRef(c.s).where('status', '==', 'new').limit(100).onSnapshot(onReports, error => {
      closeListener(); console.warn('[Parcelles] retours du terrain', error);
    });
  } else if (!listen) closeListener();
  return Boolean(live.unsub);
}

// --- Écran : donner un accès ---
// Puces de la même famille que les autres choix de l’appli (44 px minimum) ; la description du choix est dans une note.
const hintOf = id => ACCESS_CHOICES.find(c => c.id === id)?.hint || '';
const choiceChips = (picked) => ACCESS_CHOICES.map(c => `<button type="button" class="choice-chip${c.id === picked ? ' is-on' : ''}" aria-pressed="${c.id === picked}"
  data-fa-choice="${c.id}">${e(c.label)}</button>`).join('');
const choiceBox = (picked) => `<div class="chip-choices tr-role-pick fa-choices" data-fa-choices>${choiceChips(picked)}</div>
      <p class="form-note fa-hint" data-fa-hint aria-live="polite">${e(hintOf(picked))}</p>`;
// Un seul écouteur par formulaire : l’option choisie, le champ de date et la note suivent.
function wireChoices(form) {
  const box = form.querySelector('[data-fa-choices]');
  box.addEventListener('click', ev => {
    const b = ev.target.closest('[data-fa-choice]'); if (!b) return;
    form.elements.choice.value = b.dataset.faChoice;
    box.querySelectorAll('[data-fa-choice]').forEach(x => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
    form.querySelector('[data-fa-date]').hidden = b.dataset.faChoice !== 'date';
    form.querySelector('[data-fa-hint]').textContent = hintOf(b.dataset.faChoice);
  });
}

function chantierOptions(selected) {
  const open = (ctx.active('chantiers') || []).filter(c => c?.live?.openedAt && !c.live.closedAt);
  return `<option value="">Aucun chantier</option>${open.map(c => `<option value="${e(c.id)}"${c.id === selected ? ' selected' : ''}>${e(c.title || c.name || c.nom || 'Chantier')}</option>`).join('')}`;
}

function formHtml(siteId) {
  return `<form id="fa-form" class="form-grid fa-form" novalidate>
    <label>Nom de la personne<input name="label" maxlength="60" autocomplete="off" required></label>
    <fieldset class="fa-fieldset"><legend>Durée de l’accès</legend>${choiceBox('today')}
      <input type="hidden" name="choice" value="today"><label class="fa-date" data-fa-date hidden>Jusqu’au<input name="date" type="date"></label></fieldset>
    <label>Chantier à suivre (facultatif)<select name="siteId">${chantierOptions(siteId)}</select></label>
    <label class="fa-pick"><input name="showBoard" type="checkbox" checked> Inclure les travaux et les fiches</label>
    <p class="form-note">Décochez cette option pour donner accès uniquement au chantier choisi.</p>
    <p class="form-error hidden" role="alert"></p>
    <button class="button primary fa-submit" type="submit">Créer l’accès</button></form>`;
}

function rowHtml(a, now) {
  const status = accessStatus(a, now);
  const label = status === 'active' ? remainingText(a.expiresAt, now) : status === 'stopped' ? 'arrêté' : 'expiré';
  const manage = canManage() && status === 'active';
  const details = [label, hasFieldScope(a,'site') ? 'chantier suivi' : '', hasFieldScope(a,'board') ? 'travaux et fiches' : ''].filter(Boolean).join(' · ');
  return `<li class="fa-row fa-${status}"><div class="fa-who"><strong>${e(a.label || 'Sans nom')}</strong><small>${e(details)}</small></div>
    <div class="fa-row-actions">${manage ? `${hasFieldScope(a,'board') ? `<button class="button secondary" data-fa-act="pick" data-fa-id="${e(a.id)}">Travaux</button>` : ''}
    ${legacyBoardToClear(a) ? `<button class="button secondary" data-fa-act="clean-board" data-fa-id="${e(a.id)}">Retirer l’ancienne planche</button>` : ''}
    <button class="button secondary" data-fa-act="code" data-fa-id="${e(a.id)}">Nouveau code</button>
    <button class="button secondary" data-fa-act="end" data-fa-id="${e(a.id)}">Changer la fin</button>
    <button class="button secondary" data-fa-act="stop" data-fa-id="${e(a.id)}">Arrêter</button>` : ''}</div></li>`;
}

export async function openFieldAccess({siteId = ''} = {}) {
  const c = cloudState();
  if (!c.ok) { ctx.modal('Accès sans compte', 'Non disponible', `<div class="notice warning" role="status">${e(c.message)}</div>`,
    '<button class="button secondary" data-action="close-modal">Fermer</button>', 'small'); return; }
  const {s} = c;
  let docs = [];
  try { docs = (await accessesRef(s).orderBy('createdAt', 'desc').limit(50).get()).docs.map(d => ({...d.data(), id: d.id})); }
  catch (error) { fail(error); }
  const now = Date.now();
  const list = docs.length ? `<ul class="tr-list fa-list">${docs.map(a => rowHtml(a, now)).join('')}</ul>` : '<p class="form-note">Aucun accès pour le moment.</p>';
  const body = `<div class="fa-screen">
    ${canManage() ? `<section class="fa-section"><h3>Nouvel accès</h3>${formHtml(siteId)}</section>`
      : '<div class="notice" role="status">Seuls le propriétaire et les responsables créent ou arrêtent un accès. Vous pouvez publier les travaux.</div>'}
    <section class="fa-section" aria-labelledby="fa-list-title"><h3 id="fa-list-title">Accès en cours</h3>${list}</section>
    <p class="fa-live" aria-live="polite" id="fa-status"></p></div>`;
  ctx.modal('Accès sans compte', 'Donner un accès du jour à quelqu’un qui n’a pas de compte', body,
    '<button class="button secondary" data-action="close-modal">Fermer</button>', 'large');
  wireScreen(s);
  publishBoards().catch(error => console.warn('[Parcelles] planches', error));
}

function wireScreen(s) {
  const form = document.querySelector('#fa-form');
  if (form) {
    wireChoices(form);
    form.onsubmit = ev => { ev.preventDefault(); createAccess(form, s); };
  }
  document.querySelectorAll('[data-fa-act]').forEach(b => { b.onclick = () => rowAction(b.dataset.faAct, b.dataset.faId, s); });
}

async function createAccess(form, s) {
  const err = form.querySelector('.form-error'), submit = form.querySelector('.fa-submit');
  const check = validateAccess({label: form.elements.label.value, choice: form.elements.choice.value, date: form.elements.date.value,
    siteId: form.elements.siteId.value, showBoard: form.elements.showBoard.checked}, {now: Date.now(), memberExpiresAt: memberEnd()});
  if (check.error) { err.textContent = check.error; err.classList.remove('hidden'); return; }
  err.classList.add('hidden');
  submit.disabled = true;
  try {
    const data = await callWorker('/field/create', {idToken: await idToken(), workspaceId: s.workspaceId, label: check.value.label,
      expiresAt: check.value.expiresAt, scopes: check.value.scopes, siteId: check.value.siteId});
    await publishBoards({only: data.accessId}).catch(() => 0);
    codePanel({accessId: data.accessId, code: data.code, label: check.value.label, expiresAt: check.value.expiresAt, created: true});
  } catch (error) { err.textContent = error.message; err.classList.remove('hidden'); submit.disabled = false; }
}

// Affiche le code une seule fois, avec le lien, le QR et le message (sans le code).
function codePanel({accessId, code, label, expiresAt, created = false}) {
  const link = terrainUrl(pageHref(), `acces/${accessId}`);
  const message = shareMessage({farmName: farmName(), label, link, expiresAt, now: Date.now()});
  ctx.modal(created ? 'Accès créé' : 'Nouveau code', label, `<div class="fa-code-panel">
    <p>Donnez ce code <strong>de vive voix</strong>. Il n’est affiché qu’ici : notez-le.</p>
    <p class="fa-code" aria-label="Code à six chiffres">${e(code)}</p>
    <p class="form-note">Le lien seul ne suffit pas : la personne doit aussi saisir ce code.</p>
    <div class="qr-preview fa-qr">${qrSvg(link, {label: `QR code de l’accès de ${label}`})}</div>
    <p class="fa-link">${e(link).replace(/([/#?])/g, '$1<wbr>')}</p>
    <div class="notice info fa-message" aria-label="Message à envoyer" tabindex="0"><span>${e(message)}</span></div>
    <div class="fa-buttons"><button class="button secondary" data-fa-copy-link>Copier le lien</button>
    <button class="button secondary" data-fa-copy-message>Copier le message</button></div></div>`,
  `<button class="button secondary" data-fa-back>Retour aux accès</button>`, 'small');
  // Message trop long pour sa zone : le fondu du bas signale qu’il défile.
  const msg = document.querySelector('.fa-message');
  msg.classList.toggle('is-clipped', msg.scrollHeight > msg.clientHeight + 1);
  document.querySelector('[data-fa-back]').onclick = () => openFieldAccess();
  document.querySelector('[data-fa-copy-link]').onclick = async ev => { const ok = await ctx.copyText(link); if (ok) confirmInPlace(ev.currentTarget, 'Lien copié'); else ctx.toast('Copie impossible : sélectionnez le lien.', 'error'); };
  document.querySelector('[data-fa-copy-message]').onclick = async ev => { const ok = await ctx.copyText(message); if (ok) confirmInPlace(ev.currentTarget, 'Message copié'); else ctx.toast('Copie impossible.', 'error'); };
}

async function rowAction(act, id, s) {
  const a = await accessesRef(s).doc(id).get().then(d => (d.exists ? {...d.data(), id} : null)).catch(fail);
  if (!a) return;
  try {
    if (act === 'code') {
      const data = await callWorker('/field/code', {idToken: await idToken(), workspaceId: s.workspaceId, accessId: id});
      codePanel({accessId: id, code: data.code, label: a.label, expiresAt: a.expiresAt});
    } else if (act === 'stop') {
      ctx.modal('Arrêter cet accès ?', a.label, '<p>Cette personne ne pourra plus rien lire ni envoyer, sur son téléphone comme ailleurs. Vous pourrez créer un nouvel accès.</p>',
        '<button class="button secondary fa-stop-cancel" data-action="close-modal">Annuler</button><button class="button danger fa-stop-ok" data-fa-stop-ok>Arrêter l’accès</button>', 'small');
      document.querySelector('[data-fa-stop-ok]').onclick = async () => {
        await accessesRef(s).doc(id).update({active: false, updatedAt: s.serverTimestamp()});
        ctx.toast('Accès arrêté.', 'success'); openFieldAccess();
      };
    } else if (act === 'end') endScreen(a, s);
    else if (act === 'pick' && hasFieldScope(a,'board')) pickScreen(a, s);
    else if (act === 'clean-board' && canManage()) {
      const ref = accessesRef(s).doc(id);
      const cleaned = await s.db.runTransaction(async tx => {
        if (!legacyBoardToClear((await tx.get(ref)).data())) return false;
        tx.update(ref,{board:{},updatedAt:s.serverTimestamp()});
        return true;
      });
      if (cleaned) ctx.toast('Ancienne planche retirée. Le chantier reste accessible.', 'success');
      await openFieldAccess();
    }
  } catch (error) { fail(error); }
}

function endScreen(a, s) {
  ctx.modal('Changer la fin de l’accès', a.label, `<form id="fa-end" class="form-grid fa-form" novalidate>
    ${choiceBox('8h')}<input type="hidden" name="choice" value="8h">
    <label class="fa-date" data-fa-date hidden>Jusqu’au<input name="date" type="date"></label>
    <p class="form-error hidden" role="alert"></p></form>`,
  '<button class="button secondary" data-action="close-modal">Annuler</button><button class="button primary" data-fa-end-save>Enregistrer</button>', 'small');
  const form = document.querySelector('#fa-end');
  wireChoices(form);
  document.querySelector('[data-fa-end-save]').onclick = async ev => {
    const err = form.querySelector('.form-error');
    const end = accessEndFor({choice: form.elements.choice.value, now: Date.now(), date: form.elements.date.value, memberExpiresAt: memberEnd()});
    if (end.error) { err.textContent = end.error; err.classList.remove('hidden'); return; }
    ev.currentTarget.disabled = true;
    try { await accessesRef(s).doc(a.id).update({expiresAt: end.value, updatedAt: s.serverTimestamp()}); ctx.toast('Fin d’accès enregistrée.', 'success'); openFieldAccess(); }
    catch (error) { err.textContent = error.message; err.classList.remove('hidden'); ev.currentTarget.disabled = false; }
  };
}

// Choix des travaux de la planche (coché = affiché). Le choix reste sur cet appareil et sert aux publications suivantes.
function pickScreen(a, s) {
  const rows = candidateItems(ctx.state(), {day: todayIso(), person: a.label});
  const picked = new Set(selectionFor(a, rows));
  const list = rows.length ? rows.map(r => `<label class="fa-pick"><input type="checkbox" value="${e(r.ref)}"${picked.has(r.ref) ? ' checked' : ''}>
    <span><strong>${e(itemTitle(r.item, r.kind))}</strong><small>${e(r.date || 'sans date')}${r.auto ? ' · confié à cette personne' : ''}</small></span></label>`).join('')
    : '<p class="form-note">Aucun travail ouvert à montrer aujourd’hui.</p>';
  ctx.modal('Travaux montrés', a.label, `<form id="fa-pick" class="form-grid fa-form">${list}</form>`,
    '<button class="button secondary" data-action="close-modal">Annuler</button><button class="button primary" data-fa-pick-save>Publier ce choix</button>', 'small');
  document.querySelector('[data-fa-pick-save]').onclick = async () => {
    const refs = [...document.querySelectorAll('#fa-pick input[type=checkbox]:checked')].map(x => x.value);
    localStorage.setItem(PICK_KEY(a.id), JSON.stringify(refs));
    try { await publishBoards({only:a.id}); ctx.toast('Planche à jour.', 'success'); openFieldAccess(); }
    catch (error) { fail(error); }
  };
}

// --- Retours : liste, accepter, refuser ---
const liveReports = () => [...live.reports.values()].sort((x, y) => Number(y.clientAt || 0) - Number(x.clientAt || 0));
function targetOf(r) {
  const ref = refKind(r.refId);
  const item = ref ? ctx.store.get(ref.collection, ref.id) : null;
  return {ref, item, title: item ? itemTitle(item, ref.collection === 'tasks' ? 'task' : 'work') : (r.refId ? 'Travail introuvable' : '')};
}
function reportRow(r) {
  const {title, item, ref} = targetOf(r);
  const needs = r.kind === 'done' && item && needsFinishDetails(ref.collection === 'tasks' ? 'task' : 'work', item);
  const act = r.kind === 'ack' ? 'Enregistrer comme lu' : needs ? 'Ouvrir pour compléter' : 'Accepter';
  const head = [`<strong>${e(r.authorName || 'Quelqu’un')}</strong>`, e(KIND_LABEL[r.kind] || r.kind), r.minutes ? `${e(String(r.minutes))} min` : '']
    .filter(Boolean).join(' · ');
  const foot = [e(title), r.clientAt ? e(dateFr(Number(r.clientAt))) : ''].filter(Boolean).join(' · ');
  return `<li class="fa-report"><div class="fa-who"><span>${head}</span><small>${foot}</small>
    ${r.text ? `<p>${e(r.text)}</p>` : ''}</div>
    <div class="fa-row-actions"><button class="button primary" data-fa-accept="${e(r.id)}">${e(act)}</button>
    <button class="button secondary" data-fa-refuse="${e(r.id)}">Refuser</button></div></li>`;
}
function reportsBody() {
  const rows = liveReports();
  return rows.length ? `<ul class="tr-list fa-list">${rows.map(reportRow).join('')}</ul>` : '<p class="form-note">Aucun retour à traiter.</p>';
}
function refreshOpenReports() {
  const box = document.querySelector('[data-fa-reports]');
  if (box) { box.innerHTML = reportsBody(); wireReports(); }
}
function wireReports() {
  document.querySelectorAll('[data-fa-accept]').forEach(b => { b.onclick = () => acceptReport(b.dataset.faAccept, b); });
  document.querySelectorAll('[data-fa-refuse]').forEach(b => { b.onclick = () => setReportStatus(b.dataset.faRefuse, 'refused').catch(fail); });
}

export async function openFieldReports() {
  const c = cloudState();
  if (!c.ok || !canManage()) {
    ctx.modal('Retours du terrain', 'Non disponible', `<div class="notice" role="status">${e(c.ok ? 'Seuls le propriétaire et les responsables reçoivent les retours.' : c.message)}</div>`,
      '<button class="button secondary" data-action="close-modal">Fermer</button>', 'small');
    return;
  }
  if (!live.unsub) {
    try { (await reportsRef(c.s).where('status', '==', 'new').limit(100).get()).docs.forEach(d => live.reports.set(d.id, {...d.data(), id: d.id})); }
    catch (error) { fail(error); }
  }
  ctx.modal('Retours du terrain', 'Acceptez ce qui est vrai : un fait termine le travail, des heures sont ajoutées au pointage.',
    `<div data-fa-reports>${reportsBody()}</div><p class="fa-live" aria-live="polite" id="fa-status"></p>`,
    '<button class="button secondary" data-action="close-modal">Fermer</button>', 'large');
  wireReports();
}

async function setReportStatus(id, status) {
  const c = cloudState(); if (!c.ok) throw new Error(c.message);
  const {s} = c;
  await reportsRef(s).doc(id).update({status, handledBy: s.user.uid, updatedAt: s.serverTimestamp()});
  live.reports.delete(id);
  refreshOpenReports();
}

// Accepter : l’effet est idempotent (même identifiant, fin ignorée si déjà faite), puis le statut passe à « accepted ».
async function acceptReport(id, button) {
  const r = live.reports.get(id); if (!r) return;
  const c = cloudState(); if (!c.ok) { fail(new Error(c.message)); return; }
  const {ref, item} = targetOf(r);
  const kind = ref?.collection === 'tasks' ? 'task' : 'work';
  const needsForm = r.kind === 'done' && Boolean(item) && (needsFinishDetails(kind, item) || (kind === 'work' && isTreatment(item)
    && !String(item.product || '').trim()) || (kind === 'work' && isGrazingType(item.type)));
  const plan = planAccept(r, item, {needsForm, now: Date.now(), today: todayIso()});
  button.disabled = true;
  try {
    if (plan.kind === 'form') {
      ctx.closeModal();
      if (needsFinishDetails(kind, item) && finishWithDetails(kind, item)) return;
      if (kind === 'task') ctx.openTaskForm(item); else ctx.openWorkForm({...item, status: 'Terminé', plannedDate: item.plannedDate || item.date || '', date: todayIso()});
      ctx.toast('Complétez le travail : ensuite, acceptez le retour.', 'info');
      return;
    }
    if (plan.kind === 'missing') { ctx.toast('Ce travail n’existe plus : refusez le retour.', 'error'); button.disabled = false; return; }
    if (plan.kind === 'finish' || plan.kind === 'hours') await ctx.store.upsert(kind === 'task' ? 'tasks' : 'interventions', plan.patch,
      {label: plan.kind === 'finish' ? `Travail terminé depuis le terrain` : 'Heures ajoutées depuis le terrain'});
    else if (plan.kind === 'observation') await ctx.store.upsert('observations', plan.observation, {label: 'Note du terrain'});
    else if (plan.kind === 'ack') {
      const mod = await import('./read-acks.js').catch(() => null);
      if (!mod?.saveAck) { ctx.toast('Accusés de lecture indisponibles sur cette version.', 'error'); button.disabled = false; return; }
      await mod.saveAck(ctx.store, plan.args);
    }
    await setReportStatus(id, 'accepted');
    haptic('success', {enabled: ctx.state().preferences?.nativeHaptics !== false}).catch(() => {});
    ctx.toast('Retour accepté.', 'success');
  } catch (error) { fail(error); button.disabled = false; }
}
