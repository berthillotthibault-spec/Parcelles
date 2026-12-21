// Accès sans compte (10.62) : logique pure, partagée par l'appli (field-access-ui.js) et la page terrain.html.
// Aucun DOM ni réseau ici. Une personne sans compte reçoit un lien (SMS ou QR) et un code à 6 chiffres donné de vive voix.
// Ce qu'elle voit tient dans une « planche » : ses travaux du jour, les fiches et docs publiés, jamais un client, un prix
// ou un numéro de téléphone. Ce qu'elle renvoie (fait, heures, note, lu) est un retour que le responsable accepte ou refuse.
import {finishPunch, isMine, isoDay, itemTitle, normalizeName} from './team-work.js';

import {ACCESS_ID_RE, BOARD_MAX_ITEMS, BOARD_MAX_SHEETS, BOARD_MAX_DOCS, parseDayIso, boardErrors} from './terrain-board-schema.js';
export {ACCESS_ID_RE, BOARD_MAX_ITEMS, BOARD_MAX_SHEETS, BOARD_MAX_DOCS, BOARD_MAX_LINES, parseDayIso, boardErrors, boardSignature} from './terrain-board-schema.js';
export const FIELD_CODE_RE = /^\d{6}$/;
export const MAX_ACCESS_DAYS = 366;
export const REPORT_KINDS = Object.freeze(['hours', 'done', 'note', 'ack']);
export const REPORT_TEXT_MAX = 1000;
export const QUEUE_MAX = 200;
export const ACCESS_CHOICES = Object.freeze([
  {id: 'today', label: 'Aujourd’hui', hint: 'Jusqu’à minuit ce soir'},
  {id: '8h', label: '8 heures', hint: 'Pendant 8 heures à partir de maintenant'},
  {id: 'date', label: 'Jusqu’à une date', hint: 'Jusqu’à la fin du jour choisi'}
]);
const DAY = 86400000, HOUR = 3600000, MINUTE = 60000;
const CLOSED = new Set(['Terminé', 'Terminée', 'Annulé', 'Annulée']);
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// --- Durée et validité ---

export function endOfDay(value) {
  const p = parseDayIso(value);
  return p ? new Date(p.y, p.mo - 1, p.d, 23, 59, 59, 999).getTime() : null;
}

// Fin de l'accès : aujourd'hui (minuit), 8 h, ou la fin d'un jour donné. Jamais au-delà de 366 jours, ni de sa propre fin d'accès.
export function accessEndFor({choice = 'today', now = Date.now(), date = '', memberExpiresAt = null} = {}) {
  let value;
  if (choice === 'today') value = endOfDay(isoDay(new Date(now)));
  else if (choice === '8h') value = now + 8 * HOUR;
  else if (choice === 'date') {
    value = endOfDay(date);
    if (!value) return {error: 'Choisissez une date valable.'};
    if (value <= now) return {error: 'Choisissez aujourd’hui ou un jour à venir.'};
  } else return {error: 'Choisissez la durée de l’accès.'};
  const own = Number(memberExpiresAt) > 0 ? Number(memberExpiresAt) : Infinity;
  const hard = now + MAX_ACCESS_DAYS * DAY;
  if (value > Math.min(own, hard)) {
    return {error: own < hard ? 'Votre propre accès se termine plus tôt : choisissez une date plus proche.' : 'Un accès ne peut pas dépasser 366 jours.'};
  }
  return {value};
}

export function validateAccess(input = {}, {now = Date.now(), memberExpiresAt = null} = {}) {
  const label = clip(input.label, 200);
  if (!label) return {error: 'Donnez un nom à cette personne.'};
  if (label.length > 60) return {error: 'Le nom ne doit pas dépasser 60 caractères.'};
  const end = accessEndFor({choice: input.choice, now, date: input.date, memberExpiresAt});
  if (end.error) return {error: end.error};
  const siteId = String(input.siteId || '');
  if (!/^[A-Za-z0-9_-]{0,80}$/.test(siteId)) return {error: 'Chantier inconnu.'};
  const showBoard = input.showBoard !== false;
  if (!showBoard && !siteId) return {error: 'Choisissez un chantier ou incluez les travaux et les fiches.'};
  return {value: {label, scopes: [...(showBoard ? ['board'] : []), ...(siteId ? ['site'] : [])], siteId, expiresAt: end.value}};
}

export function accessStatus(doc = {}, now = Date.now()) {
  if (doc?.active === false) return 'stopped';
  if (!(Number(doc?.expiresAt) > now)) return 'expired';
  return 'active';
}

export const hasFieldScope = (access, scope) => Array.isArray(access?.scopes) && access.scopes.includes(scope);
export function legacyBoardToClear(access) {
  return Boolean(hasFieldScope(access,'site') && !hasFieldScope(access,'board') && access?.board
    && typeof access.board === 'object' && Object.keys(access.board).length > 0);
}
export function localFieldView(access) {
  const board = access?.board;
  return {...access, board: hasFieldScope(access,'board') && board && !boardErrors(board).length ? board : {}};
}
export function cachedFieldView(entry, session, {now = Date.now(), age = 8*HOUR} = {}) {
  if (!session?.uid || !session.workspaceId || !Number.isFinite(session.expiresAt) || session.expiresAt <= now
    || entry?.uid !== session.uid || entry.workspaceId !== session.workspaceId
    || !Number.isFinite(entry.at) || entry.at > now || now-entry.at >= age
    || !entry.doc || entry.doc.active !== true || !Number.isFinite(entry.doc.expiresAt) || entry.doc.expiresAt <= now) return null;
  return localFieldView(entry.doc);
}
export function terrainSections(access) {
  return [...(hasFieldScope(access,'board') ? [['travail','Mon travail'],['fiches','Fiches']] : []),
    ...(hasFieldScope(access,'site') && access.siteId ? [['chantier','Chantier']] : [])];
}

export function remainingText(expiresAt, now = Date.now()) {
  const left = Number(expiresAt) - now;
  if (!(left > 0)) return 'expiré';
  const min = Math.ceil(left / MINUTE);
  if (min < 60) return `reste ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return `reste ${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`;
  return `jusqu’au ${new Date(Number(expiresAt)).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long'})}`;
}

export const normalizeCode = value => String(value ?? '').replace(/\D/g, '').slice(0, 6);

// Messages de la route /field/join (tools/worker-passkeys.example.js). Jamais de détail technique.
export function joinErrorMessage(status) {
  if (status === 403) return 'Code ou lien incorrect.';
  if (status === 410) return 'Cet accès n’est plus valable. Demandez un nouveau code à votre responsable.';
  if (status === 429) return 'Trop d’essais : demandez un nouveau code.';
  return 'Connexion impossible pour le moment. Réessayez quand le réseau revient.';
}

// --- Planche : ce que la personne voit ---
// Candidats : travaux et tâches ouverts, en retard ou du jour (ou sans date). « auto » = confié à cette personne par son nom,
// ou marqué pour tous (forAll). Le responsable peut décocher ou ajouter d'autres travaux avant de publier.
export function candidateItems(state = {}, {day = isoDay(), person = ''} = {}) {
  const rows = [];
  const me = {name: person};
  for (const [kind, list] of [['work', state.interventions], ['task', state.tasks]]) {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || item.deletedAt || CLOSED.has(item.status)) continue;
      const date = String((kind === 'task' ? item.dueDate : item.plannedDate || item.date) || '').slice(0, 10);
      if (date && date > day) continue;
      const ref = `${kind === 'work' ? 'interventions' : 'tasks'}:${item.id}`;
      rows.push({ref, kind, item, date, auto: item.forAll === true || (Boolean(normalizeName(person)) && isMine(item, me))});
    }
  }
  return rows.sort((a, b) => Number(b.auto) - Number(a.auto) || String(a.date || '9999').localeCompare(String(b.date || '9999'))
    || String(a.ref).localeCompare(String(b.ref))).slice(0, 200);
}

export const defaultSelection = rows => (Array.isArray(rows) ? rows : []).filter(r => r.auto).map(r => r.ref);

const parcelOf = (state, item) => {
  const pid = item.parcelId || (Array.isArray(item.parcelIds) ? item.parcelIds[0] : '') || '';
  const parcel = (Array.isArray(state.parcelles) ? state.parcelles : []).find(p => p && p.id === pid && !p.deletedAt);
  return {pid, name: parcel ? clip(parcel.nom || parcel.name, 120) : ''};
};

// Planche publiée pour une personne. centres : {parcelId: {lat, lng}} calculé par l'appli (centroïde des contours).
export function boardFromSelection(state = {}, {farmName = '', day = isoDay(), refs = [], sheets = [], docs = [], centres = {}, now = Date.now()} = {}) {
  const wanted = new Set(Array.isArray(refs) ? refs : []);
  const items = candidateItems(state, {day, person: ''}).filter(r => wanted.has(r.ref)).slice(0, BOARD_MAX_ITEMS).map(r => {
    const {pid, name} = parcelOf(state, r.item);
    const centre = centres[pid] || null;
    return {
      ref: r.ref, title: clip(itemTitle(r.item, r.kind), 120), parcel: name,
      lat: Number.isFinite(centre?.lat) ? centre.lat : null, lng: Number.isFinite(centre?.lng) ? centre.lng : null,
      date: r.date || day, note: clip(r.item.instructions || r.item.note || '', 300)
    };
  });
  return {
    farmName: clip(farmName, 120), day, items,
    sheets: (Array.isArray(sheets) ? sheets : []).slice(0, BOARD_MAX_SHEETS).map(s => ({token: String(s.token || ''), title: clip(s.title, 120)})),
    docs: (Array.isArray(docs) ? docs : []).slice(0, BOARD_MAX_DOCS),
    publishedAt: now
  };
}



// --- Retours : ce que la personne renvoie ---
export function refKind(refId = '') {
  const m = /^(interventions|tasks):([^:]{1,120})$/.exec(String(refId || ''));
  return m ? {collection: m[1], id: m[2]} : null;
}

export function randomId(length = 20, random = Math.random) {
  let out = '';
  for (let i = 0; i < length; i++) out += BASE62[Math.floor(random() * 62) % 62];
  return out;
}

// Document fieldReports à créer (le serveur ajoute createdAt). Renvoie {id, doc} ou {error}.
export function reportDoc(kind, input = {}, {accessId = '', authorUid = '', authorName = '', now = Date.now(), random = Math.random} = {}) {
  if (!REPORT_KINDS.includes(kind)) return {error: 'Type de retour inconnu.'};
  if (!ACCESS_ID_RE.test(String(accessId))) return {error: 'Accès introuvable. Ouvrez à nouveau votre lien.'};
  if (!authorUid) return {error: 'Connexion perdue : ouvrez à nouveau votre lien.'};
  const name = clip(authorName, 60);
  if (!name) return {error: 'Indiquez votre nom.'};
  const refId = clip(input.refId, 200);
  const text = clip(input.text, REPORT_TEXT_MAX);
  if ((kind === 'done' || kind === 'hours' || kind === 'ack') && !refId) return {error: 'Ce retour ne correspond à aucun travail.'};
  if (kind === 'note' && !text) return {error: 'Écrivez votre note.'};
  let minutes = 0;
  if (kind === 'hours') {
    minutes = Math.round(Number(input.minutes));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) return {error: 'Indiquez une durée entre 1 minute et 24 heures.'};
  }
  const refVersion = Math.max(0, Math.round(Number(input.refVersion) || 0));
  const doc = {v: 1, kind, accessId, authorUid, authorName: name, refId, refVersion, text, minutes, clientAt: Number(now), status: 'new'};
  return {id: randomId(20, random), doc};
}

// File d'attente hors connexion (localStorage de la page). Une entrée = {id, doc, queuedAt}. Rien n'est jeté silencieusement.
export function queueAdd(queue = [], entry = {}) {
  const list = (Array.isArray(queue) ? queue : []).filter(e => e && e.id !== entry.id);
  if (list.length >= QUEUE_MAX) return {queue: list, full: true};
  return {queue: [...list, entry], full: false};
}
export const queueRemove = (queue = [], id = '') => (Array.isArray(queue) ? queue : []).filter(e => e && e.id !== id);
export const queuePending = (queue = []) => (Array.isArray(queue) ? queue : []).filter(e => e && e.id && e.doc);

// Acceptation : décide quoi faire côté appli. Les effets sont idempotents (identifiants déterministes fr-<id>, fin ignorée si déjà close).
export function observationFor(report = {}, item = null) {
  return {
    id: `fr-${report.id || randomId(12)}`, type: 'Observation', title: `Retour du terrain : ${clip(report.authorName, 60)}`,
    parcelId: item?.parcelId || '', date: isoDay(new Date(Number(report.clientAt) || Date.now())), note: clip(report.text, REPORT_TEXT_MAX), source: 'terrain'
  };
}

export function planAccept(report = {}, item = null, {needsForm = false, now = Date.now(), today = isoDay(new Date(now))} = {}) {
  if (report.kind === 'ack') {
    return {kind: 'ack', args: {refId: report.refId, refVersion: report.refVersion, authorUid: report.authorUid, authorName: report.authorName, source: 'field', at: report.clientAt}};
  }
  if (report.kind === 'note') return {kind: 'observation', observation: observationFor(report, item)};
  const ref = refKind(report.refId);
  if (!ref || !item) return {kind: 'missing'};
  if (report.kind === 'hours') {
    const id = `fr-${report.id}`, log = Array.isArray(item.timeLog) ? item.timeLog : [];
    if (log.some(e => e?.id === id)) return {kind: 'noop'};
    const end = Number(report.clientAt) || now;
    const entry = {id, personName: clip(report.authorName, 60), personId: '', start: end - Number(report.minutes) * MINUTE, end, source: 'terrain'};
    return {kind: 'hours', patch: {...item, timeLog: [...log, entry]}};
  }
  if (report.kind === 'done') {
    if (CLOSED.has(item.status)) return {kind: 'noop'};
    if (needsForm) return {kind: 'form'};
    const {item: next} = finishPunch(item, {name: report.authorName}, {kind: ref.collection === 'tasks' ? 'task' : 'work', now, today});
    return {kind: 'finish', patch: next};
  }
  return {kind: 'none'};
}

// Message SMS / partage : contient le lien, jamais le code (il est dit de vive voix).
export function shareMessage({farmName = '', label = '', link = '', expiresAt = 0, now = Date.now()} = {}) {
  const farm = clip(farmName, 120), who = clip(label, 60);
  return `Parcelles${farm ? ` · ${farm}` : ''} : bonjour${who ? ` ${who}` : ''}, voici votre lien pour le travail du jour : ${link}`
    + ` Le code à 6 chiffres vous sera donné de vive voix, il n’est pas dans ce message. Accès ${remainingText(expiresAt, now)}.`;
}

export function terrainUrl(base, hash = '') {
  const url = new URL('terrain.html', base);
  url.hash = hash;
  return url.href;
}

// --- Lecture REST (page #fiche, sans SDK) : valeurs Firestore au format JSON de l'API REST ---
export function decodeRest(value) {
  if (!value || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return Date.parse(value.timestampValue);
  if ('arrayValue' in value) return (value.arrayValue?.values || []).map(decodeRest);
  if ('mapValue' in value) return decodeRestFields(value.mapValue?.fields);
  return null;
}
export const decodeRestFields = (fields = {}) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, decodeRest(v)]));
export const decodeRestDoc = doc => decodeRestFields(doc?.fields);
