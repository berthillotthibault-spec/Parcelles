// Page terrain.html, accès sans compte (10.62) : code à 6 chiffres, puis « Mon travail », « Fiches », « Chantier ».
// Chargée par terrain.js seulement pour #acces/<id>. Firebase : application nommée « terrain » (jamais l’application par défaut
// de l’appli). Les saisies partent d’une file locale (localStorage) et sont rejouées sans doublon (identifiant choisi à l’avance).
import {accessStatus, cachedFieldView, localFieldView, terrainSections, hasFieldScope, joinErrorMessage, normalizeCode, queueAdd, queuePending, queueRemove, remainingText, reportDoc} from './field-access.js';
import {html} from './safe-html.js';
import {cachedSheet, fetchSheet, publicSheetParts} from './terrain-fiche.js';
import {ignWmtsUrl} from './basemaps.js';

// Carte du chantier : Leaflet et les feuilles du chantier ne sont chargés qu’à l’ouverture de l’onglet Chantier.
function addSheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; document.head.append(link);
}
function loadLeaflet() {
  addSheet('./leaflet.min.css');
  if (globalThis.L) return Promise.resolve(globalThis.L);
  return new Promise(resolve => {
    const script = document.createElement('script'); script.src = './leaflet.min.js';
    script.onload = () => resolve(globalThis.L || null);
    script.onerror = () => resolve(null); // sans carte, le reste du chantier marche
    document.head.append(script);
  });
}

const APP = 'terrain';
const SDK_VERSION = '10.14.1'; // même version que sync.js
const SDK_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
const KEY = {
  session: id => `parcelles.terrain.session:${id}`, queue: id => `parcelles.terrain.queue:${id}`, board: id => `parcelles.terrain.board:${id}`,
  acks: id => `parcelles.terrain.acks:${id}`, sheet: token => `parcelles.terrain.sheet:${token}`, name: 'parcelles.terrain.name'
};
const TOPIC = {reglages: 'Réglages', securite: 'Sécurité', entretien: 'Entretien', protocole: 'Protocole'};
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage plein : la saisie reste à l’écran */ } };
const endpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

let st = null; // état de la page : accessId, root, doc, queue, fb (SDK), session, tab, form, timer, unsub, live, shell, sheets

// --- Firebase (chargé seulement à la demande, pas pour #fiche) ---
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.onload = resolve; el.onerror = () => reject(new Error('Chargement impossible.'));
    document.head.append(el);
  });
}
async function firebaseApp() {
  if (st.fb) return st.fb;
  const base = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;
  if (!globalThis.firebase?.initializeApp) for (const file of SDK_FILES) await loadScript(`${base}/${file}`);
  const firebase = globalThis.firebase;
  const config = globalThis.PARCELLES_FIREBASE_CONFIG;
  if (!config?.projectId) throw new Error('Configuration absente.');
  const app = firebase.apps.find(a => a.name === APP) || firebase.initializeApp(config, APP);
  const db = app.firestore();
  try { db.settings({ignoreUndefinedProperties: true}); } catch { /* réglages déjà posés */ }
  // Pas de cache persistant du SDK pour Terrain : un seul cache, borné et lié à la session ci-dessous.
  st.fb = {firebase, app, auth: app.auth(), db};
  return st.fb;
}
const waitUser = (auth, ms) => new Promise(resolve => {
  const timer = setTimeout(() => { off(); resolve(null); }, ms);
  const off = auth.onAuthStateChanged(user => { clearTimeout(timer); off(); resolve(user); });
});

// --- Montage ---
export async function mountAccess(root, {accessId}) {
  st = {accessId, root, doc: null, queue: read(KEY.queue(accessId), []), session: read(KEY.session(accessId), null), tab: 'travail',
    form: null, timer: null, unsub: null, live: null, fb: null, flushing: false, shell: false, sheets: new Map()};
  window.addEventListener('online', () => { if (st.session && !st.unsub) resume(); else flush(); });
  if (st.session?.workspaceId) await resume();
  else codeForm();
}

// --- Code : nom + six chiffres, lien donné par le responsable ---
function codeForm(message = '') {
  st.root.innerHTML = html`<section class="tp-card"><h1>Accéder au travail du jour</h1>
    <p class="tp-note">Saisissez votre prénom et votre nom, puis le code à 6 chiffres donné par votre responsable.</p>
    <form id="tp-join" class="tp-form" novalidate>
      <label class="tp-field">Prénom et nom<input name="name" maxlength="60" autocomplete="name" required value="${read(KEY.name, '')}"></label>
      <label class="tp-field">Code à 6 chiffres<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>
      <p class="tp-error" role="alert" id="tp-join-error" hidden></p>
      <button class="tp-btn primary" type="submit">Ouvrir</button></form>
    ${message ? html`<p class="tp-note" role="status">${message}</p>` : ''}</section>`;
  const form = st.root.querySelector('#tp-join');
  form.addEventListener('submit', ev => { ev.preventDefault(); join(form); });
  form.addEventListener('input', () => { const p = form.querySelector('#tp-join-error'); if (!p.hidden) { p.hidden = true; p.textContent = ''; } });
  form.elements.name.focus();
}
const joinError = (form, text) => { const p = form.querySelector('#tp-join-error'); p.textContent = text; p.hidden = false; };

async function join(form) {
  const name = clip(form.elements.name.value, 60), code = normalizeCode(form.elements.code.value);
  if (!name) return joinError(form, 'Indiquez votre prénom et votre nom.');
  if (!/^\d{6}$/.test(code)) return joinError(form, 'Le code a 6 chiffres. Il vous a été donné par votre responsable.');
  const submit = form.querySelector('[type=submit]'); submit.disabled = true;
  let data;
  try {
    const response = await fetch(`${endpoint()}/field/join`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({accessId: st.accessId, code})});
    data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(joinErrorMessage(response.status)), {status: response.status});
  } catch (error) {
    submit.disabled = false;
    return joinError(form, error.status ? error.message : joinErrorMessage(0));
  }
  try {
    const f = await firebaseApp();
    await f.auth.signInWithCustomToken(data.token);
    st.session = {workspaceId: data.workspaceId, label: data.label || '', name, uid: f.auth.currentUser.uid, expiresAt: data.expiresAt};
    write(KEY.session(st.accessId), st.session);
    write(KEY.name, name);
    st.tab = 'travail';
    await resume();
  } catch {
    submit.disabled = false;
    joinError(form, 'Connexion impossible pour le moment. Réessayez quand le réseau revient.');
  }
}

// --- Reprise de session : cache borné de cette identité, puis écoute de l'accès.
async function resume() {
  const now=Date.now(), session=st.session;
  if (!session?.uid || !Number.isFinite(session.expiresAt) || session.expiresAt <= now)
    return stopped('Votre accès doit être confirmé à nouveau.');
  const cached = cachedFieldView(read(KEY.board(st.accessId),null),session,{now});
  const showCache=()=>{ if (cached && !st.doc) { st.doc=cached; renderShell(); schedule(Math.min(cached.expiresAt,session.expiresAt)); } };
  if (!cached) { try { localStorage.removeItem(KEY.board(st.accessId)); } catch {} }
  let f;
  try { f = await firebaseApp(); }
  catch {
    if (!cached) st.root.innerHTML = html`<section class="tp-card"><p class="tp-note" role="status">Connexion nécessaire pour ouvrir votre travail ici.</p></section>`;
    else { showCache(); banner('Hors connexion : affichage de la dernière planche reçue. Vos saisies partiront au retour du réseau.'); }
    return;
  }
  const user = f.auth.currentUser || await waitUser(f.auth, 5000);
  if (!user || user.uid !== session.uid) return stopped('Votre accès doit être confirmé à nouveau.');
  showCache();
  if (!st.unsub) watch(f);
  flush();
}

function banner(text) {
  const el = st.root.querySelector('#tp-banner');
  if (el) el.textContent = text;
  else if (st.shell) st.root.querySelector('.tp-head')?.insertAdjacentHTML('afterend', html`<p class="tp-banner" id="tp-banner" role="status">${text}</p>`.toString());
}

// Écoute l’accès lui-même : arrêt ou fin = sortie propre, sur ce téléphone.
function watch(f) {
  const ref = f.db.collection('workspaces').doc(st.session.workspaceId).collection('fieldAccess').doc(st.accessId);
  st.unsub = ref.onSnapshot({includeMetadataChanges:true},snap => {
    if (snap.metadata.fromCache) return; // ne jamais proroger le cache à partir du cache
    if (!snap.exists) return stopped('Cet accès n’existe plus.');
    const doc=localFieldView(snap.data());
    const status = accessStatus(doc, Date.now());
    if (status === 'stopped') return stopped('Votre responsable a arrêté cet accès.');
    if (status === 'expired') return stopped('Votre accès est terminé pour aujourd’hui.');
    const scopeChanged = st.doc && (st.doc.siteId !== doc.siteId
      || JSON.stringify(terrainSections(st.doc)) !== JSON.stringify(terrainSections(doc)));
    st.doc = doc;
    write(KEY.board(st.accessId), {doc, at: Date.now(), uid:st.session.uid, workspaceId:st.session.workspaceId});
    // L'échéance reçue du serveur prime sur celle annoncée à l'ouverture.
    st.session.expiresAt = doc.expiresAt;
    write(KEY.session(st.accessId),st.session);
    schedule(doc.expiresAt);
    if (scopeChanged) {
      try { st.live?.destroy?.(); } catch {}
      st.live=null; st.form=null; st.sheets.clear();
    }
    // Une saisie en cours est conservée tant que son périmètre ne change pas.
    if (!st.shell || scopeChanged) renderShell();
    else if (!st.form) renderPanel();
    flush();
  }, error => {
    if (error?.code === 'permission-denied') stopped('Votre accès n’est plus valable.');
    else banner('Hors connexion : affichage de la dernière planche reçue.');
  });
  flush();
}
function schedule(expiresAt) {
  clearTimeout(st.timer);
  const delay = Math.min(Math.max(0, Number(expiresAt) - Date.now()), 2147483647);
  st.timer = setTimeout(() => { if (st.doc && accessStatus(st.doc, Date.now()) !== 'active') stopped('Votre accès est terminé pour aujourd’hui.'); else schedule(expiresAt); }, delay);
}

// Sortie propre : écoute coupée, session oubliée, déconnexion Firebase de cette application seulement.
async function signOut() {
  clearTimeout(st.timer);
  try { st.unsub?.(); } catch { /* déjà fermé */ }
  st.unsub = null;
  try { st.live?.destroy?.(); } catch { /* chantier déjà fermé */ }
  st.live = null;
  const auth=st.fb?.auth;
  st.session = null;
  try { localStorage.removeItem(KEY.session(st.accessId)); localStorage.removeItem(KEY.board(st.accessId)); } catch {}
  st.doc=null; st.shell=false; st.sheets.clear();
  try { await auth?.signOut(); } catch { /* l'accès local est déjà fermé */ }
}
async function stopped(message) {
  const waiting = queuePending(st.queue).length;
  const signingOut=signOut();
  st.root.innerHTML = html`<section class="tp-card"><h1>Accès arrêté</h1><p role="alert">${message}</p>
    ${waiting ? html`<p class="tp-error">${waiting} saisie${waiting > 1 ? 's' : ''} n’${waiting > 1 ? 'ont' : 'a'} pas pu être envoyée${waiting > 1 ? 's' : ''}. Prévenez votre responsable.</p>` : ''}
    <p class="tp-note">Vous pouvez fermer cette page.</p>
    ${waiting ? html`<button class="tp-btn secondary" type="button" data-tp-clear>Effacer les saisies de ce téléphone</button>` : ''}</section>`;
  st.root.querySelector('[data-tp-clear]')?.addEventListener('click', () => {
    st.queue = []; localStorage.removeItem(KEY.queue(st.accessId)); localStorage.removeItem(KEY.board(st.accessId));
    st.root.querySelector('[data-tp-clear]').disabled = true;
  });
  await signingOut;
}

// --- File hors connexion : une saisie = un identifiant fixé d’avance, donc rejeu sans doublon ---
async function send(kind, input = {}) {
  if (!hasFieldScope(st.doc,'board')) return {error:'Cet accès ne permet pas de transmettre des retours de planche.'};
  const made = reportDoc(kind, input, {accessId: st.accessId, authorUid: st.session?.uid || '', authorName: st.session?.name || read(KEY.name, ''), now: Date.now()});
  if (made.error) return {error: made.error};
  const next = queueAdd(st.queue, {id: made.id, doc: made.doc, queuedAt: Date.now()});
  if (next.full) return {error: 'Trop de saisies en attente : attendez le réseau avant d’en ajouter.'};
  st.queue = next.queue;
  write(KEY.queue(st.accessId), st.queue);
  flush();
  return {ok: true};
}

async function flush() {
  if (!st?.session || !hasFieldScope(st.doc,'board') || !st.fb || st.flushing || navigator.onLine === false) return;
  const pending = queuePending(st.queue).filter(entry=>entry.doc.authorUid===st.session.uid);
  if (!pending.length) return;
  st.flushing = true;
  const {firebase, db} = st.fb;
  try {
    for (const entry of pending) {
      const ref = db.collection('workspaces').doc(st.session.workspaceId).collection('fieldReports').doc(entry.id);
      try {
        await ref.set({...entry.doc, createdAt: firebase.firestore.FieldValue.serverTimestamp()});
      } catch {
        // Déjà reçue (rejeu) : le document existe et son auteur peut le lire. Sinon on garde la saisie pour plus tard.
        const received = await ref.get().then(s => s.exists).catch(() => false);
        if (!received) break;
      }
      if (entry.doc.kind === 'ack') {
        const key = `${entry.doc.refId}@${entry.doc.refVersion}`, acks = read(KEY.acks(st.accessId), []);
        write(KEY.acks(st.accessId), [...acks.filter(a => a !== key), key]);
      }
      st.queue = queueRemove(st.queue, entry.id);
      write(KEY.queue(st.accessId), st.queue);
    }
  } finally {
    st.flushing = false;
    if (st.shell) renderPanel();
  }
}

// --- Écran ---
function renderShell() {
  const doc = st.doc || {}, board = doc.board || {};
  const tabs = terrainSections(doc);
  if (!tabs.some(([id]) => id === st.tab)) st.tab = tabs[0]?.[0] || '';
  st.shell = true;
  st.root.innerHTML = html`<header class="tp-head"><h1>${st.session?.name || doc.label || 'Mon travail'}</h1>
    <p class="tp-note">${[board.farmName, remainingText(doc.expiresAt, Date.now())].filter(Boolean).join(' · ')}</p></header>
    <div class="tp-tabs" role="tablist" aria-label="Sections">${tabs.map(([id, label]) => html`<button type="button" role="tab" class="tp-tab choice-chip" id="tp-tab-${id}"
      aria-selected="${st.tab === id}" aria-controls="tp-panel" tabindex="${st.tab === id ? 0 : -1}" data-tp-tab="${id}">${label}</button>`)}</div>
    <section id="tp-panel" class="tp-panel" role="tabpanel" aria-labelledby="tp-tab-${st.tab}"></section>
    <footer class="tp-foot"><button type="button" class="tp-btn secondary" data-tp-signout>Fermer mon accès sur ce téléphone</button></footer>`;
  st.root.querySelectorAll('[data-tp-tab]').forEach(b => b.addEventListener('click', () => selectTab(b.dataset.tpTab)));
  st.root.querySelector('[data-tp-signout]').addEventListener('click', () => leaveScreen());
  renderPanel();
}
function selectTab(id) {
  if (id !== 'chantier') { try { st.live?.destroy?.(); } catch { /* déjà fermé */ } st.live = null; }
  st.tab = id; st.form = null;
  st.root.querySelectorAll('[data-tp-tab]').forEach(b => { const on = b.dataset.tpTab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  st.root.querySelector('#tp-panel').setAttribute('aria-labelledby', `tp-tab-${id}`);
  renderPanel();
}
function leaveScreen() {
  if (!confirm('Fermer votre accès sur ce téléphone ? Vous devrez ressaisir le code pour revenir.')) return;
  signOut().then(() => { st.root.innerHTML = html`<section class="tp-card"><p class="tp-note" role="status">Accès fermé sur ce téléphone.</p></section>`; });
}

function renderPanel() {
  const panel = st.root.querySelector('#tp-panel');
  if (!panel) return;
  const pending = queuePending(st.queue).length;
  const status = pending ? html`<p class="tp-status" role="status">${pending} saisie${pending > 1 ? 's' : ''} en attente d’envoi${navigator.onLine === false ? ' (hors connexion)' : ''}.</p>` : '';
  if (st.tab === 'travail') panel.innerHTML = html`${status}${travailHtml()}`;
  else if (st.tab === 'fiches') {
    panel.innerHTML = html`${status}<p class="tp-note">Chargement des fiches…</p>`;
    loadSheets().then(() => { if (st.tab === 'fiches' && st.shell && panel.isConnected && hasFieldScope(st.doc,'board')) { panel.innerHTML = html`${status}${fichesHtml()}`; wirePanel(panel); } });
  } else if (st.tab === 'chantier') { panel.innerHTML = html`<p class="tp-note">Chargement du chantier…</p>`; mountChantier(panel); }
  wirePanel(panel);
}

const queued = (ref, kind) => queuePending(st.queue).some(e => e.doc.refId === ref && e.doc.kind === kind);
function travailHtml() {
  const items = Array.isArray(st.doc?.board?.items) ? st.doc.board.items : [];
  if (!items.length) return html`<p class="tp-note">Rien de prévu pour vous aujourd’hui. Votre responsable publie ici vos travaux.</p>`;
  return html`<ul class="tp-list">${items.map(itemHtml)}</ul>`;
}
function itemHtml(item) {
  const done = queued(item.ref, 'done');
  const where = [item.parcel, item.date].filter(Boolean).join(' · ');
  const open = st.form?.ref === item.ref ? formHtml(st.form) : '';
  return html`<li class="tp-item"><div><strong>${item.title}</strong>${where ? html`<small>${where}</small>` : ''}${item.note ? html`<p>${item.note}</p>` : ''}</div>
    <div class="tp-actions"><button type="button" class="tp-btn primary" data-tp-do="done" data-tp-ref="${item.ref}"${done ? ' disabled' : ''}>${done ? 'Fait, en attente' : 'Fait'}</button>
    <button type="button" class="tp-btn secondary" data-tp-do="hours" data-tp-ref="${item.ref}">Heures</button>
    <button type="button" class="tp-btn secondary" data-tp-do="note" data-tp-ref="${item.ref}">Note</button></div>${open}</li>`;
}
function formHtml(form) {
  const hours = form.kind === 'hours';
  return html`<form class="tp-form tp-inline" data-tp-form="${form.kind}" data-tp-ref="${form.ref}" novalidate>
    ${hours ? html`<label class="tp-field">Durée en minutes<input name="minutes" inputmode="numeric" pattern="[0-9]*" maxlength="4" required></label>`
      : html`<label class="tp-field">Votre note<textarea name="text" rows="3" maxlength="1000" required></textarea></label>`}
    <p class="tp-error" role="alert" hidden></p>
    <div class="tp-actions"><button type="submit" class="tp-btn primary">Envoyer</button><button type="button" class="tp-btn secondary" data-tp-cancel>Annuler</button></div></form>`;
}

async function loadSheets() {
  const local=st, board=local.doc?.board;
  await Promise.all((board?.sheets || []).map(async sheet=>{
    if (!sheet?.token || !hasFieldScope(local.doc,'board')) return;
    const token=sheet.token, old=local.sheets.get(token), now=Date.now();
    if (old?.pending) return old.pending;
    if (old?.at && now-old.at < 30_000) return;
    const key=KEY.sheet(token);
    const stillVisible=()=>st===local && Boolean(local.session) && hasFieldScope(local.doc,'board')
      && local.doc.board?.sheets?.some(s=>s.token===token);
    const pending=(async()=>{
      try {
        const result=await fetchSheet(token);
        if (!stillVisible()) return;
        if (result.state === 'gone') {
          try { localStorage.removeItem(key); } catch {}
          local.sheets.set(token,{data:null,at:Date.now()});
        } else {
          write(key,{doc:result.doc,at:Date.now()});
          local.sheets.set(token,{data:result.doc,at:Date.now(),stale:false});
        }
      } catch {
        if (stillVisible()) {
          const saved=read(key,null);
          local.sheets.set(token,{data:cachedSheet(saved),at:Date.now(),saved,stale:true});
        }
      }
    })();
    local.sheets.set(token,{...old,pending});
    return pending;
  }));
}

const topicLabel = t => Object.hasOwn(TOPIC,t) ? TOPIC[t] : 'Fiche';
const paragraphs = text => html`${String(text ?? '').split(/\n+/).filter(Boolean).map(line => html`<p>${line}</p>`)}`;
function fichesHtml() {
  const board = st.doc?.board || {};
  const machine = (Array.isArray(board.sheets) ? board.sheets : []).map(sheet => {
    const got = st.sheets.get(sheet.token);
    const data=got?.stale ? cachedSheet(got.saved) : got?.data;
    if (!data) return html`<section class="tp-sheet"><h2>${sheet.title}</h2><p class="tp-note">Fiche indisponible pour le moment.</p></section>`;
    const parts = publicSheetParts(data).map(s => html`<article class="tp-sheet-part"><h3>${topicLabel(s.topic)} · ${s.title}</h3>
      <div class="tp-body">${paragraphs(s.body)}</div>${ackHtml(s.id, Number(s.version) || 0)}</article>`);
    return html`<section class="tp-sheet"><h2>${data.machineName || sheet.title}</h2>${got.stale ? html`<p class="tp-note">Version gardée sur ce téléphone.</p>` : ''}${parts}</section>`;
  });
  const docs = (Array.isArray(board.docs) ? board.docs : []).map(d => html`<section class="tp-sheet"><h2>${d.title}</h2>
    ${(Array.isArray(d.lines) ? d.lines : []).map(l => (l.t === 'h' ? html`<h3>${l.x}</h3>` : l.t === 'li' ? html`<li>${l.x}</li>` : html`<p>${l.x}</p>`))}
    ${ackHtml(d.id, Number(d.version) || 0)}</section>`);
  const all = [...machine, ...docs];
  return all.length ? html`${all}` : html`<p class="tp-note">Aucune fiche publiée pour vous.</p>`;
}
function ackHtml(refId, version) {
  if (!refId) return '';
  if (read(KEY.acks(st.accessId), []).includes(`${refId}@${version}`)) return html`<p class="tp-note">Lu.</p>`;
  const waiting = queuePending(st.queue).some(e => e.doc.kind === 'ack' && e.doc.refId === refId && e.doc.refVersion === version);
  return waiting ? html`<p class="tp-note">J’ai lu : en attente d’envoi.</p>`
    : html`<button type="button" class="tp-btn primary" data-tp-ack="${refId}" data-tp-ver="${version}">J’ai lu</button>`;
}

function wirePanel(panel) {
  panel.querySelectorAll('[data-tp-do]').forEach(b => b.addEventListener('click', () => {
    const kind = b.dataset.tpDo, ref = b.dataset.tpRef;
    // Le travail est repéré par sa référence ; la version est 0 (la planche ne porte pas de version de travail).
    if (kind === 'done') { send('done', {refId: ref, refVersion: 0}).then(report); return; }
    st.form = {kind, ref}; renderPanel(); panel.querySelector('.tp-inline input, .tp-inline textarea')?.focus();
  }));
  panel.querySelectorAll('[data-tp-cancel]').forEach(b => b.addEventListener('click', () => { st.form = null; renderPanel(); }));
  panel.querySelectorAll('[data-tp-form]').forEach(form => form.addEventListener('submit', ev => {
    ev.preventDefault();
    const kind = form.dataset.tpForm, ref = form.dataset.tpRef, errorEl = form.querySelector('.tp-error');
    const input = kind === 'hours' ? {refId: ref, minutes: form.elements.minutes.value} : {refId: ref, text: form.elements.text.value};
    send(kind === 'hours' ? 'hours' : 'note', input).then(result => {
      if (result.error) { errorEl.textContent = result.error; errorEl.hidden = false; return; }
      st.form = null; report({ok: true});
    });
  }));
  panel.querySelectorAll('[data-tp-ack]').forEach(b => b.addEventListener('click', () => {
    send('ack', {refId: b.dataset.tpAck, refVersion: Number(b.dataset.tpVer) || 0}).then(report);
  }));
}
// Retour affiché : l’état « en attente d’envoi » vient de la file (renderPanel), pas d’un texte séparé.
function report(result) {
  if (result.error) { banner(result.error); return; }
  renderPanel();
}

// --- Chantier : même vue que l’appli, lue et écrite sous l’identité de cette session ---
async function mountChantier(panel) {
  let view, backend;
  try {
    addSheet('./live-site.css');
    [view, backend] = await Promise.all([import('./live-site-view.js'), import('./live-site-backend.js'), loadLeaflet()]);
  } catch {
    panel.innerHTML = html`<p class="tp-note">Le suivi de chantier demande une connexion. Réessayez en réseau.</p>`;
    return;
  }
  let f;
  try { f = await firebaseApp(); }
  catch { panel.innerHTML = html`<p class="tp-note">Connexion nécessaire pour voir le chantier.</p>`; return; }
  if (!panel.isConnected || st.tab !== 'chantier' || !st.session || !hasFieldScope(st.doc,'site')) return;
  try { st.live?.destroy?.(); } catch { /* déjà fermé */ }
  const {firebase, db, auth} = f;
  const be = backend.createLiveBackend({db, FieldValue: firebase.firestore.FieldValue, Timestamp: firebase.firestore.Timestamp,
    Blob: firebase.firestore.Blob, workspaceId: st.session.workspaceId, siteId: st.doc.siteId, uid: auth.currentUser?.uid || st.session.uid,
    name: st.session.name, canManage: false, notify: null, storage: null});
  st.live = view.mountLiveSite(panel, be, {tiles: ignWmtsUrl({layer: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg'})});
}
