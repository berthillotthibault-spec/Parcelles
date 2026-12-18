// 10.62 — Chantier en direct : accès aux données (Firestore compat ou base en mémoire pour la démo et les tests).
// Ce module ne connaît ni l’écran ni l’appli : il reçoit db, FieldValue, Timestamp, Blob et le stockage local par paramètres.
// Hors ligne : les événements, pesées et annulations sont gardés dans une file (ids fixes, rejouables) ; les positions
// jamais. Les appels de benne expirent après 15 min ; une aide part toujours, avec son heure d’origine.
import {LIVE_POSTS, canManage, canTakePost, cleanText, safeId, shouldSendPosition, outboxRow, outboxPrune, weighTicket, reopenAllowed,
  purgeAtMs, positionRows, POSITION_POLL_MS, POSITION_POLL_CALL_MS, CALL_WINDOW_MS, PHOTO_MAX_BYTES} from './live-site.js';

const ms = value => (typeof value === 'number' ? value : (value?.toMillis?.() || 0));
const rand = () => Math.random().toString(36).slice(2, 10);
export const newLiveId = (prefix, at, uid = '') => safeId(`${prefix}_${safeId(uid).slice(0, 24)}_${Number(at).toString(36)}_${rand()}`);
const isOfflineError = error => ['unavailable', 'failed-precondition', 'deadline-exceeded'].includes(error?.code)
  || /offline|network|unavailable|Failed to fetch/i.test(String(error?.message || ''));
const isGone = error => error?.code === 'not-found' || error?.code === 'permission-denied';

// Un document de site, tel que l’écran le lit (dates en millisecondes).
export function siteFromDoc(snap) {
  if (!snap?.exists) return null;
  const d = snap.data();
  return {...d, id: snap.id, createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt), closedAt: ms(d.closedAt) || null, purgeAt: ms(d.purgeAt) || null};
}

// Crée le chantier en direct (fiche + positions) : une seule action pour le responsable.
export async function createLiveSiteDoc({db, FieldValue, workspaceId, siteId, uid, payload}) {
  const siteRef = db.collection('workspaces').doc(workspaceId).collection('liveSites').doc(siteId);
  const posRef = siteRef.collection('live').doc('positions');
  const site = {...payload, v: 1, posts: {}, status: 'open', createdBy: uid, createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(), closedAt: null, purgeAt: null};
  if (db.batch) {
    const batch = db.batch();
    batch.create(siteRef, site);
    batch.create(posRef, {p: {}, updatedAt: FieldValue.serverTimestamp()});
    await batch.commit();
  } else {
    await siteRef.create(site);
    await posRef.create({p: {}, updatedAt: FieldValue.serverTimestamp()});
  }
  return siteId;
}

// Liste des chantiers en direct (pour l’écran de l’appli) : les plus récents d’abord.
export async function listLiveSites({db, workspaceId, limit = 30}) {
  const snap = await db.collection('workspaces').doc(workspaceId).collection('liveSites').orderBy('createdAt', 'desc').limit(limit).get();
  return snap.docs.map(siteFromDoc).filter(Boolean);
}

// Stockage de secours en mémoire quand aucun stockage local n’est fourni (test, démo).
export function memoryStorage() {
  const values = new Map(), blobs = new Map();
  return {
    get: async key => values.get(key), set: async (key, value) => { values.set(key, value); },
    blobPut: async (key, blob) => { blobs.set(key, blob); }, blobGet: async key => blobs.get(key), blobDelete: async key => { blobs.delete(key); },
  };
}

export function createLiveBackend(options = {}) {
  const {db, FieldValue, Timestamp, Blob: FirestoreBlob, workspaceId, siteId, uid, name = '', role = 'operator', inApp = false, notify = () => {},
    storage = memoryStorage(), now = () => Date.now(), geo = globalThis.navigator?.geolocation, wakeLock = globalThis.navigator?.wakeLock,
    tileUrl = '', onFix = () => {}} = options;
  if (!db || !workspaceId || !siteId || !uid) throw new Error('Chantier en direct : paramètres manquants.');
  const ws = db.collection('workspaces').doc(workspaceId);
  const siteRef = ws.collection('liveSites').doc(siteId);
  const posRef = siteRef.collection('live').doc('positions');
  const eventsCol = siteRef.collection('events'), ticketsCol = siteRef.collection('tickets'), photosCol = siteRef.collection('ticketPhotos');
  const outboxKey = `live-outbox:${workspaceId}:${siteId}:${uid}`;
  const subscribers = new Set(), unsubscribers = [];
  const state = {site: null, events: [], tickets: [], positions: {}, names: {}, loaded: false, error: '', outbox: [], refused: 0,
    sharing: false, sharingError: '', lastFix: null, callAt: 0, removePending: false, myPost: null, wakeLocked: false};
  let lastSent = null, consentAt = 0, watchId = null, wakeSentinel = null, pollTimer = null, flushing = false, destroyed = false;

  const snapshot = () => ({...state, outbox: state.outbox.slice(), canManage: canManage(role), canTakePost: canTakePost(role),
    online: typeof navigator === 'undefined' || navigator.onLine !== false, inApp, tileUrl});
  function emit() { const view = snapshot(); for (const fn of [...subscribers]) { try { fn(view); } catch { /* écran fermé */ } } }
  function subscribe(fn) { subscribers.add(fn); fn(snapshot()); return () => subscribers.delete(fn); }
  function fail(error) { state.error = isOfflineError(error) ? '' : 'Le chantier ne répond pas pour le moment. Nouvel essai automatique.'; emit(); }

  // --- Lecture temps réel : fiche, événements, pesées ; positions relues par petits intervalles ---
  function start() {
    unsubscribers.push(siteRef.onSnapshot(snap => {
      state.site = siteFromDoc(snap); state.loaded = true; state.error = '';
      state.names = Object.fromEntries(Object.entries(state.site?.posts || {}).map(([id, p]) => [id, p.name || 'Personne']));
      state.myPost = state.site?.posts?.[uid] || null;
      emit();
    }, fail));
    unsubscribers.push(eventsCol.orderBy('createdAt', 'desc').limit(50).onSnapshot(snap => {
      state.events = snap.docs.map(d => ({...d.data(), id: d.id, clientAt: Number(d.data().clientAt) || 0, createdAt: ms(d.data().createdAt)}))
        .sort((a, b) => a.clientAt - b.clientAt);
      emit();
    }, fail));
    unsubscribers.push(ticketsCol.orderBy('createdAt', 'desc').limit(200).onSnapshot(snap => {
      state.tickets = snap.docs.map(d => ({...d.data(), id: d.id, createdAt: ms(d.data().createdAt)})).sort((a, b) => a.clientAt - b.clientAt);
      emit();
    }, fail));
    loadOutbox().then(() => flush());
    schedulePoll();
  }
  function stop() {
    destroyed = true;
    for (const off of unsubscribers.splice(0)) { try { off(); } catch { /* déjà coupé */ } }
    clearTimeout(pollTimer);
    stopSharing({silent: true});
    subscribers.clear();
  }
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (destroyed) return;
    const wait = now() - state.callAt < CALL_WINDOW_MS ? POSITION_POLL_CALL_MS : POSITION_POLL_MS;
    pollTimer = setTimeout(async () => {
      if (globalThis.document?.visibilityState !== 'hidden') await refreshPositions();
      schedulePoll();
    }, wait);
  }
  async function refreshPositions() {
    try {
      const snap = await posRef.get();
      state.positions = snap.exists ? (snap.data().p || {}) : {};
      emit();
      return state.positions;
    } catch (error) {
      if (!isOfflineError(error)) fail(error);
      return state.positions;
    }
  }

  // --- File d’envoi : une entrée par action, persistée localement, rejouée sans doublon ---
  async function loadOutbox() {
    const stored = await storage.get(outboxKey).catch(() => null);
    state.outbox = outboxPrune(Array.isArray(stored) ? stored : [], {now: now(), uid, workspaceId});
  }
  async function saveOutbox() { await storage.set(outboxKey, state.outbox.map(r => ({...r}))).catch(() => {}); }
  async function enqueue(row, {send = true} = {}) {
    state.outbox = [...state.outbox, row];
    await saveOutbox();
    emit();
    if (send) await flush();
  }
  async function sendRow(row) {
    if (row.kind === 'event') {
      const ref = eventsCol.doc(row.id);
      if (!(await ref.get()).exists) await ref.create({...row.data, v: 1, createdAt: FieldValue.serverTimestamp()});
      if (row.data.type === 'benne' || row.data.type === 'aide') Promise.resolve().then(() => notify(row.id)).catch(() => {});
      return;
    }
    if (row.kind === 'ticket') {
      if (!row.done.ticket) {
        const ref = ticketsCol.doc(row.id);
        if (!(await ref.get()).exists) await ref.create({...row.data, v: 1, createdAt: FieldValue.serverTimestamp()});
        row.done.ticket = true;
      }
      if (row.photoKey && !row.done.photo) {
        const blob = await storage.blobGet(row.photoKey);
        if (!blob) { row.done.photo = true; return; }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const ref = photosCol.doc(row.id);
        if (!(await ref.get()).exists) await ref.create({jpeg: FirestoreBlob.fromUint8Array(bytes), by: uid, createdAt: FieldValue.serverTimestamp()});
        row.done.photo = true;
        await storage.blobDelete(row.photoKey);
      }
      return;
    }
    if (row.kind === 'cancel') {
      await ticketsCol.doc(row.data.ticketId).update({cancelled: true, cancelledBy: uid, updatedAt: FieldValue.serverTimestamp()});
    }
  }
  async function flush() {
    if (flushing || destroyed) return;
    flushing = true;
    try {
      state.outbox = outboxPrune(state.outbox, {now: now(), uid, workspaceId});
      for (const row of state.outbox.slice()) {
        if (row.refused) continue;
        try {
          await sendRow(row);
          state.outbox = state.outbox.filter(r => r.id !== row.id);
        } catch (error) {
          if (isOfflineError(error)) break;
          row.tries += 1;
          if (isGone(error) && row.tries >= 3) row.refused = true;
        }
        await saveOutbox();
      }
      await removeOwnPosition();
    } finally {
      flushing = false;
      await saveOutbox();
      emit();
    }
  }
  const pendingCount = () => state.outbox.filter(r => !r.refused).length;

  // --- Événements, pesées, annulations (toujours via la file) ---
  const eventData = (type, {refId = '', note = '', at = now()} = {}) => ({type, by: uid, byName: cleanText(name, 60) || 'Personne', refId,
    lat: state.lastFix?.lat ?? null, lng: state.lastFix?.lng ?? null, note: cleanText(note, 300), clientAt: at});
  async function callTrailer({note = ''} = {}) {
    const at = now();
    state.callAt = at;
    await enqueue(outboxRow({kind: 'event', id: newLiveId('ev', at, uid), uid, workspaceId, siteId, clientAt: at,
      data: eventData('benne', {note, at})}));
  }
  async function takeCall(eventId) {
    const at = now();
    await enqueue(outboxRow({kind: 'event', id: newLiveId('ev', at, uid), uid, workspaceId, siteId, clientAt: at,
      data: eventData('prise', {refId: String(eventId), at})}));
  }
  async function help({note = ''} = {}) {
    const at = now();
    state.callAt = at;
    await enqueue(outboxRow({kind: 'event', id: newLiveId('ev', at, uid), uid, workspaceId, siteId, clientAt: at,
      data: eventData('aide', {note, at})}));
  }
  async function resolveHelp(eventId) {
    const at = now();
    await enqueue(outboxRow({kind: 'event', id: newLiveId('ev', at, uid), uid, workspaceId, siteId, clientAt: at,
      data: eventData('resolu', {refId: String(eventId), at})}));
  }
  async function addNote(text) {
    const at = now();
    await enqueue(outboxRow({kind: 'event', id: newLiveId('ev', at, uid), uid, workspaceId, siteId, clientAt: at,
      data: eventData('note', {note: text, at})}));
  }
  async function addTicket(input, {photoBytes = null} = {}) {
    const check = weighTicket(input);
    if (!check.ok) throw new Error(check.error);
    if (photoBytes && photoBytes.byteLength > PHOTO_MAX_BYTES) throw new Error('Photo trop lourde : 250 ko au plus.');
    const at = now(), id = newLiveId('tk', at, uid);
    const photoKey = photoBytes ? `live-photo:${safeId(siteId)}:${id}` : '';
    if (photoBytes) await storage.blobPut(photoKey, new globalThis.Blob([photoBytes], {type: 'image/jpeg'}));
    const data = {...check.value, by: uid, byName: cleanText(name, 60) || 'Personne', clientAt: at, hasPhoto: Boolean(photoBytes), cancelled: false};
    await enqueue(outboxRow({kind: 'ticket', id, uid, workspaceId, siteId, clientAt: at, data, photoKey}));
    return {id, ...check.value};
  }
  async function cancelTicket(ticketId) {
    if (!canManage(role)) throw new Error('Seul le responsable peut annuler une pesée.');
    const at = now();
    await enqueue(outboxRow({kind: 'cancel', id: newLiveId('cx', at, uid), uid, workspaceId, siteId, clientAt: at, data: {ticketId: String(ticketId)}}));
  }
  async function readTicketPhoto(ticketId) {
    const snap = await photosCol.doc(String(ticketId)).get();
    if (!snap.exists) return null;
    const raw = snap.data().jpeg;
    return raw?.toUint8Array ? raw.toUint8Array() : (raw?.bytes || null);
  }

  // --- Postes (en ligne seulement : les autres doivent les voir) ---
  async function takePost({post, equipment = ''}) {
    if (!LIVE_POSTS.includes(post)) throw new Error('Poste inconnu.');
    if (!canTakePost(role)) throw new Error('Votre rôle ne permet pas de prendre un poste sur ce chantier.');
    if (state.site?.status !== 'open') throw new Error('Ce chantier est clôturé.');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Pas de connexion : le poste se prend en ligne.');
    try {
      await siteRef.update({[`posts.${uid}`]: {name: cleanText(name, 60) || 'Personne', post, equipment: cleanText(equipment, 80), at: now()},
        updatedAt: FieldValue.serverTimestamp()});
    } catch (error) {
      if (isOfflineError(error)) throw new Error('Pas de connexion : le poste se prend en ligne.');
      throw error;
    }
  }
  async function leavePost() {
    await siteRef.update({[`posts.${uid}`]: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp()});
    if (state.sharing) stopSharing();
  }

  // --- Position : consentement, suivi, envoi seulement si utile, jamais en file ---
  function locateOnce({timeout = 8000} = {}) {
    return new Promise(resolve => {
      if (!geo?.getCurrentPosition) return resolve(state.lastFix);
      geo.getCurrentPosition(pos => resolve(toFix(pos)), () => resolve(state.lastFix), {enableHighAccuracy: true, timeout, maximumAge: 15000});
    }).then(fix => { if (fix) state.lastFix = fix; return fix; });
  }
  const toFix = pos => ({lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy ?? null,
    hdg: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null, at: now()});
  async function startSharing({consent = false} = {}) {
    if (!consent) { state.sharingError = 'Le partage demande votre accord.'; emit(); return false; }
    if (state.site?.status !== 'open') { state.sharingError = 'Ce chantier est clôturé.'; emit(); return false; }
    if (!geo?.watchPosition) { state.sharingError = 'Ce téléphone ne donne pas sa position.'; emit(); return false; }
    consentAt = now();
    state.sharing = true; state.sharingError = '';
    watchId = geo.watchPosition(async pos => {
      const fix = toFix(pos);
      state.lastFix = fix;
      onFix(fix);
      if (shouldSendPosition(lastSent, fix, now())) await sendPosition(fix);
      emit();
    }, () => { state.sharingError = 'Position indisponible. Vérifiez l’accès à la localisation.'; emit(); },
    {enableHighAccuracy: true, maximumAge: 15000, timeout: 30000});
    await acquireWake();
    emit();
    return true;
  }
  async function sendPosition(fix) {
    try {
      const entry = {lat: fix.lat, lng: fix.lng, acc: fix.acc, hdg: fix.hdg, at: now(), consentAt};
      await posRef.update({[`p.${uid}`]: entry, updatedAt: FieldValue.serverTimestamp()});
      lastSent = {lat: fix.lat, lng: fix.lng, at: now()};
    } catch (error) {
      if (error?.code === 'not-found' || error?.code === 'permission-denied') {
        stopSharing({message: 'Le chantier n’accepte plus votre position : le partage s’arrête.'});
      }
      // Hors ligne : la position est perdue volontairement ; la suivante partira à la reconnexion.
    }
  }
  function stopSharing({silent = false, message = ''} = {}) {
    if (watchId !== null && geo?.clearWatch) geo.clearWatch(watchId);
    watchId = null;
    lastSent = null;
    state.sharing = false;
    state.sharingError = message;
    state.removePending = true;
    releaseWake();
    if (!silent) removeOwnPosition().finally(() => emit());
  }
  async function removeOwnPosition() {
    if (!state.removePending) return;
    try {
      await posRef.update({[`p.${uid}`]: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp()});
      state.removePending = false;
    } catch (error) {
      if (error?.code === 'not-found') state.removePending = false;
    }
  }
  async function acquireWake() {
    try {
      if (wakeLock?.request) { wakeSentinel = await wakeLock.request('screen'); state.wakeLocked = true; }
    } catch { state.wakeLocked = false; }
  }
  function releaseWake() {
    try { wakeSentinel?.release?.(); } catch { /* déjà relâché */ }
    wakeSentinel = null; state.wakeLocked = false;
  }

  // --- Responsable : clôture, réouverture (les totaux et la suppression des positions se font ici) ---
  async function closeSite(at = now()) {
    if (!canManage(role)) throw new Error('Seuls le propriétaire, le responsable et les collaborateurs peuvent clôturer.');
    if (state.site?.status !== 'open') throw new Error('Ce chantier est déjà clôturé.');
    if (state.sharing) stopSharing({silent: true});
    await siteRef.update({status: 'closed', closedAt: FieldValue.serverTimestamp(), purgeAt: Timestamp.fromMillis(purgeAtMs(at)),
      updatedAt: FieldValue.serverTimestamp()});
    try { await posRef.delete(); } catch (error) { if (error?.code !== 'not-found') throw error; }
    state.positions = {};
    emit();
  }
  async function reopenSite(at = now()) {
    const check = reopenAllowed({site: state.site || {}, role, now: at});
    if (!check.ok) throw new Error(check.error);
    await siteRef.update({status: 'open', closedAt: null, purgeAt: null, updatedAt: FieldValue.serverTimestamp()});
    await posRef.set({p: {}, updatedAt: FieldValue.serverTimestamp()});
    emit();
  }

  return {start, stop, subscribe, refreshPositions, schedulePoll, flush, pendingCount, locateOnce, startSharing, stopSharing,
    takePost, leavePost, callTrailer, takeCall, help, resolveHelp, addNote, addTicket, cancelTicket, readTicketPhoto, closeSite, reopenSite,
    get state() { return snapshot(); }, get tileUrl() { return tileUrl; }, get role() { return role; }, get uid() { return uid; },
    get inApp() { return inApp; }, get siteId() { return siteId; },
    positionRows: (opts = {}) => positionRows(state.positions, {now: now(), names: state.names, ...opts})};
}

// --- Base en mémoire : même forme que l’API Firestore utilisée ici (test, démo sans cloud). ---
// Une « connexion » par personne (createMemoryLiveDb().client(uid)) : setOffline(true) simule un téléphone sans réseau.
const SERVER_TIME = Object.freeze({__serverTime: true});
const DELETE_FIELD = Object.freeze({__deleteField: true});
class MemBlob {
  constructor(bytes) { this.bytes = Uint8Array.from(bytes); }
  toUint8Array() { return Uint8Array.from(this.bytes); }
}
const memTimestamp = millis => ({toMillis: () => millis, seconds: Math.floor(millis / 1000)});
const copyValue = value => {
  if (Array.isArray(value)) return value.map(copyValue);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copyValue(v)]));
  }
  return value;
};
export const MEMORY_SDK_FIELDS = {serverTimestamp: () => SERVER_TIME, delete: () => DELETE_FIELD};

export function createMemoryLiveDb({now = () => Date.now()} = {}) {
  const docs = new Map();
  const listeners = new Set();
  const unavailable = () => Object.assign(new Error('Hors connexion.'), {code: 'unavailable'});
  const notFound = () => Object.assign(new Error('Document inexistant.'), {code: 'not-found'});
  const resolve = value => {
    if (value === SERVER_TIME) return memTimestamp(now());
    if (Array.isArray(value)) return value.map(resolve);
    if (value && typeof value === 'object' && !(value instanceof MemBlob) && typeof value.toMillis !== 'function') {
      return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== DELETE_FIELD).map(([k, v]) => [k, resolve(v)]));
    }
    return value;
  };
  const applyPatch = (base, patch) => {
    const out = copyValue(base || {});
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      let target = out;
      for (const part of parts.slice(0, -1)) { target[part] = {...(target[part] || {})}; target = target[part]; }
      const last = parts.at(-1);
      if (value === DELETE_FIELD) delete target[last]; else target[last] = resolve(value);
    }
    return out;
  };
  const toMs = v => (typeof v === 'number' ? v : (v?.toMillis?.() ?? 0));
  function client(uid, {offline = false} = {}) {
    let isOffline = offline;
    const run = (fn, {write = false} = {}) => {
      if (isOffline) return Promise.reject(unavailable());
      try {
        const result = fn();
        if (write) notifyAll();
        return Promise.resolve(result);
      } catch (error) { return Promise.reject(error); }
    };
    const snapOf = (path, id) => {
      const exists = docs.has(path);
      const data = exists ? copyValue(docs.get(path)) : undefined;
      return {id, exists, data: () => (exists ? copyValue(data) : undefined), ref: path};
    };
    const listen = (readFn, next, error) => {
      const entry = {deliver: () => { if (isOffline) return; try { next(readFn()); } catch (e) { error?.(e); } }};
      listeners.add(entry);
      Promise.resolve().then(entry.deliver);
      return () => listeners.delete(entry);
    };
    class DocRef {
      constructor(path) { this.path = path; this.id = path.split('/').pop(); }
      collection(name) { return new ColRef(`${this.path}/${name}`); }
      get() { return run(() => snapOf(this.path, this.id)); }
      set(data) { return run(() => { docs.set(this.path, resolve(data)); }, {write: true}); }
      create(data) {
        return run(() => {
          if (docs.has(this.path)) throw Object.assign(new Error('Existe déjà.'), {code: 'already-exists'});
          docs.set(this.path, resolve(data));
        }, {write: true});
      }
      update(patch) {
        return run(() => {
          if (!docs.has(this.path)) throw notFound();
          docs.set(this.path, applyPatch(docs.get(this.path), patch));
        }, {write: true});
      }
      delete() { return run(() => { docs.delete(this.path); }, {write: true}); }
      onSnapshot(next, error) { return listen(() => snapOf(this.path, this.id), next, error); }
    }
    class ColRef {
      constructor(path) { this.path = path; }
      doc(id) { return new DocRef(`${this.path}/${id}`); }
      orderBy(field, dir = 'asc') { return new Query(this.path, [{field, dir}], Infinity); }
      limit(n) { return new Query(this.path, [], n); }
      get() { return new Query(this.path, [], Infinity).get(); }
      onSnapshot(next, error) { return new Query(this.path, [], Infinity).onSnapshot(next, error); }
    }
    class Query {
      constructor(path, orders, max) { this.path = path; this.orders = orders; this.max = max; }
      orderBy(field, dir = 'asc') { return new Query(this.path, [...this.orders, {field, dir}], this.max); }
      limit(n) { return new Query(this.path, this.orders, n); }
      read() {
        const prefix = `${this.path}/`;
        let rows = [...docs.keys()].filter(p => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
          .map(p => ({id: p.slice(prefix.length), snap: snapOf(p, p.slice(prefix.length)), raw: docs.get(p)}));
        for (const {field, dir} of this.orders.slice().reverse()) {
          rows.sort((a, b) => (toMs(a.raw[field]) - toMs(b.raw[field])) * (dir === 'desc' ? -1 : 1));
        }
        rows = rows.slice(0, this.max).map(r => r.snap);
        return {docs: rows, empty: rows.length === 0, size: rows.length};
      }
      get() { return run(() => this.read()); }
      onSnapshot(next, error) { return listen(() => this.read(), next, error); }
    }
    class Batch {
      constructor() { this.ops = []; }
      create(ref, data) { this.ops.push(() => ref.create(data)); return this; }
      set(ref, data) { this.ops.push(() => ref.set(data)); return this; }
      update(ref, data) { this.ops.push(() => ref.update(data)); return this; }
      delete(ref) { this.ops.push(() => ref.delete()); return this; }
      async commit() {
        if (isOffline) throw unavailable();
        for (const op of this.ops) await op();
      }
    }
    const root = {collection: name => new ColRef(name), batch: () => new Batch(), uid,
      setOffline(value) { isOffline = Boolean(value); if (!isOffline) notifyAll(); }, isOffline: () => isOffline};
    return root;
  }
  function notifyAll() { for (const entry of [...listeners]) entry.deliver(); }
  return {client, docs, notifyAll, sdk: {FieldValue: MEMORY_SDK_FIELDS, Timestamp: {fromMillis: memTimestamp}, Blob: {fromUint8Array: b => new MemBlob(b)}}};
}

// Chantier de démonstration : fiche, deux parcelles, un silo et trois personnes déjà en poste (aucun cloud).
export const DEMO_LIVE_SITE_ID = 'demo_chantier_ensilage';
export function seedDemoLiveSite(memory, {now = Date.now()} = {}) {
  const base = `workspaces/demo_live/liveSites/${DEMO_LIVE_SITE_ID}`;
  const at = now - 4 * 60000;
  memory.docs.set(base, {v: 1, title: 'Ensilage maïs (démo)', crop: 'Maïs fourrage', kind: 'ensilage',
    parcels: [{id: 'demo_p1', name: 'Les Grands Champs', lat: 47.1, lng: 6.2, ha: 12.4}, {id: 'demo_p2', name: 'Pré du Moulin', lat: 47.11, lng: 6.21, ha: 8}],
    silo: {label: 'Silo de la cour', lat: 47.098, lng: 6.19},
    posts: {demo_u1: {name: 'Paul', post: 'machine', equipment: 'Ensileuse', at}, demo_u2: {name: 'Marie', post: 'benne', equipment: 'Benne 1', at},
      demo_u3: {name: 'Jules', post: 'silo', equipment: '', at}},
    status: 'open', createdBy: 'demo_u1', createdAt: memTimestamp(now - 3600000), updatedAt: memTimestamp(at), closedAt: null, purgeAt: null});
  memory.docs.set(`${base}/live/positions`, {p: {
    demo_u1: {lat: 47.1, lng: 6.2, acc: 6, hdg: 90, at: now - 3 * 60000, consentAt: now - 3600000},
    demo_u2: {lat: 47.104, lng: 6.205, acc: 8, hdg: 0, at: now - 40000, consentAt: now - 3600000},
  }, updatedAt: memTimestamp(now)});
  return base;
}

// Écran de démo : même backend, base locale, aucune écriture distante.
export function createDemoLiveBackend({uid = 'demo_moi', name = 'Vous', role = 'manager', inApp = true, now = () => Date.now(), ...rest} = {}) {
  const memory = createMemoryLiveDb({now});
  seedDemoLiveSite(memory, {now: now()});
  const db = memory.client(uid);
  return createLiveBackend({db, FieldValue: MEMORY_SDK_FIELDS, Timestamp: memory.sdk.Timestamp, Blob: memory.sdk.Blob, workspaceId: 'demo_live',
    siteId: DEMO_LIVE_SITE_ID, uid, name, role, inApp, now, geo: null, wakeLock: null, ...rest});
}
