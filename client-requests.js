// Phase 7 (10.55) : demandes d'intervention des clients d'une ETA, vues en temps réel par l'ETA.
// Logique pure, sans DOM ni Firestore (test-client-requests.mjs). Partagée par l'appli (client-requests-ui.js)
// et la page publique demande.html (demande.js), qui écrit par l'API REST de Firestore, sans compte.
//
// Documents (firestore.rules) :
// - clientLinks/{jeton} : lien de demande d'un client, créé par l'ETA (propriétaire, responsable, collaborateur).
//   Le jeton (24 caractères base 62) est la seule clé : qui a le lien lit le nom de l'ETA, du client et la liste
//   des parcelles du client (nom, surface, centre), rien d'autre. lastRequestAt limite les envois (20 s).
// - workspaces/{id}/clientRequests/{id} : une demande. Créée par le client (même anonyme) dans le même lot que
//   la mise à jour de lastRequestAt ; lue par les membres (liste, temps réel) et par le client qui en garde
//   l'identifiant ; mise à jour par l'ETA (statut, date prévue, travail créé, mot pour le client).
import {shareId} from './selection.js';
import {geometryCentroid} from './utils.js';

export const LINKS = 'clientLinks';
export const REQUESTS = 'clientRequests';
export const REQUEST_STATUS = 'clientRequestStatus';
export const STATUSES = Object.freeze({
  nouvelle: 'Envoyée', vue: 'Vue par l’entreprise', planifiee: 'Planifiée', terminee: 'Terminée',
  refusee: 'Refusée', annulee: 'Annulée'
});
// Libellés côté ETA : « Envoyée » s'y lit « Nouvelle ».
export const ETA_STATUSES = Object.freeze({...STATUSES, nouvelle: 'Nouvelle', vue: 'Vue'});
export const OPEN = Object.freeze(['nouvelle', 'vue', 'planifiee']);
export const TO_HANDLE = Object.freeze(['nouvelle', 'vue']);
export const CANCELLABLE = Object.freeze(['nouvelle', 'vue']);
export const WORK_KINDS = Object.freeze(['Labour', 'Déchaumage', 'Semis', 'Épandage', 'Traitement', 'Fauche', 'Pressage',
  'Ensilage', 'Moisson', 'Broyage', 'Transport', 'Autre']);
// Rôles qui créent, mettent à jour ou arrêtent un lien et traitent les demandes (mêmes valeurs que firestore.rules).
export const LINK_ROLES = Object.freeze(['owner', 'manager', 'editor']);
export const LIMITS = Object.freeze({work: 80, place: 200, note: 1000, contact: 120, etaNote: 500, name: 120,
  parcels: 50, linkParcels: 300, rpg: 10, rpgGeometry: 20000});
export const THROTTLE_MS = 20000;

export const canHandle = role => LINK_ROLES.includes(role);
export const newToken = shareId;
export const validToken = t => /^[A-Za-z0-9]{24}$/.test(String(t || ''));
export const validRequestId = id => /^[A-Za-z0-9]{20,24}$/.test(String(id || ''));
export const linkUrl = (token, base = 'https://berthillotthibault-spec.github.io/Parcelles/') => `${new URL('demande.html', base).href}#${token}`;

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const num = v => (v === '' || v === null || v === undefined) ? null : (Number.isFinite(Number(v)) ? Number(v) : null);

// Parcelles du client recopiées dans le lien : seulement ce qui aide à choisir (nom, culture, surface, centre).
export function linkParcels(parcels = [], clientId) {
  return parcels.filter(p => p && !p.deletedAt && p.clientId === clientId)
    .sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'))
    .slice(0, LIMITS.linkParcels)
    .map(p => {
      const c = p.geometry ? geometryCentroid(p.geometry) : null;
      const lat = c?.latitude, lng = c?.longitude;
      const ok = Number.isFinite(lat) && Number.isFinite(lng);
      return {id: String(p.id), name: clip(p.nom || 'Parcelle', LIMITS.name), culture: clip(p.culture, 60),
        areaHa: Number.isFinite(Number(p.surfaceHa)) ? round(Number(p.surfaceHa), 2) : null,
        lat: ok ? round(lat, 2) : null, lng: ok ? round(lng, 2) : null};
    });
}

// Contenu du lien (createdAt / updatedAt sont posés par le serveur).
export function linkDoc({workspaceId, client, parcels, etaName, uid}) {
  return {v: 1, workspaceId: String(workspaceId), clientId: String(client.id), clientName: clip(client.name || 'Client', LIMITS.name),
    etaName: clip(etaName || 'Votre entreprise', LIMITS.name), parcels: linkParcels(parcels, client.id), active: true, createdBy: String(uid)};
}

const isoDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));

// Saisie du client → document de demande, ou liste d'erreurs en français.
export function buildRequest(values = {}, link = {}, {token = '', today = new Date().toISOString().slice(0, 10)} = {}) {
  const errors = [];
  const known = new Map((link.parcels || []).map(p => [p.id, p]));
  const ids = [...new Set([].concat(values.parcelIds || []).map(String))].filter(id => known.has(id)).slice(0, LIMITS.parcels);
  const chosen = ids.map(id => known.get(id));
  const work = clip(values.work, LIMITS.work), place = clip(values.place, LIMITS.place);
  if (work.length < 2) errors.push('Indiquez le travail à faire.');
  if (!ids.length && !place) errors.push('Choisissez une parcelle ou indiquez le lieu.');
  const wishedDate = clip(values.wishedDate, 10);
  if (wishedDate && !isoDay(wishedDate)) errors.push('Date souhaitée invalide.');
  else if (wishedDate && wishedDate < today) errors.push('La date souhaitée est déjà passée.');
  let lat = num(values.lat), lng = num(values.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) lat = lng = null;
  const given = num(values.areaHa);
  const sum = chosen.reduce((s, p) => s + (Number(p.areaHa) || 0), 0);
  const areaHa = given !== null && given >= 0 && given <= 100000 ? round(given, 2) : (sum ? round(sum, 2) : null);
  const rpgParcels = cleanRpgParcels(values.rpgParcels);
  const doc = {
    v: 1, linkToken: String(token), clientId: String(link.clientId || ''), clientName: clip(link.clientName, LIMITS.name),
    work, parcelIds: ids, parcelNames: chosen.map(p => clip(p.name, LIMITS.name)), place,
    lat: lat === null ? null : round(lat, 6), lng: lng === null ? null : round(lng, 6), areaHa,
    wishedDate, urgent: values.urgent === true || values.urgent === 'on',
    note: clip(values.note, LIMITS.note), contact: clip(values.contact, LIMITS.contact), status: 'nouvelle'
  };
  if (rpgParcels.length) doc.rpgParcels = rpgParcels;
  return {ok: !errors.length, errors, doc};
}

// --- Parcelles PAC (RPG) touchées par le client sur la carte de demande.html (10.61.2) ---
// Gardées dans la demande (champ facultatif rpgParcels, 10 au plus) avec leur contour, en texte JSON (Firestore refuse
// les tableaux imbriqués) : l'ETA peut y enregistrer le travail sans les rattacher au client, ou les rattacher.
const roundCoords = c => Array.isArray(c) ? c.map(roundCoords) : (Number.isFinite(c) ? round(c, 6) : c);
const VALID_TYPES = new Set(['Polygon', 'MultiPolygon']);
function cleanRpgParcels(list) {
  const out = [], seen = new Set();
  for (const p of [].concat(list || [])) {
    if (!p || typeof p !== 'object') continue;
    const rpgId = clip(p.rpgId, 60), year = Number(p.year);
    if (!rpgId || !Number.isInteger(year) || year < 2015 || year > 2100 || seen.has(`${year}:${rpgId}`)) continue;
    let geometry = typeof p.geometry === 'string' ? p.geometry : '';
    if (!geometry && p.geometry && VALID_TYPES.has(p.geometry.type)) geometry = JSON.stringify({type: p.geometry.type, coordinates: roundCoords(p.geometry.coordinates)});
    if (geometry.length > LIMITS.rpgGeometry) geometry = '';
    const areaHa = num(p.areaHa);
    seen.add(`${year}:${rpgId}`);
    out.push({rpgId, year, culture: clip(p.culture, 60), code: clip(p.code, 10), group: clip(p.group, 10), commune: clip(p.commune, 80),
      areaHa: areaHa !== null && areaHa >= 0 && areaHa <= 100000 ? round(areaHa, 2) : null, geometry});
    if (out.length >= LIMITS.rpg) break;
  }
  return out;
}
// Parcelle convertie par rpgFeatureToParcel (page de demande) → entrée de la demande.
export const rpgRequestEntry = (p, year) => ({rpgId: p.rpgId, year: p.rpgYear || year, culture: p.culture, code: p.rpgCodeCulture,
  group: p.rpgCodeGroup, commune: p.commune, areaHa: p.surfaceHa, geometry: p.geometry});
// Entrée de la demande → entité GeoJSON lue par addRpgParcel (même identifiant source que l'ajout depuis la carte), ou null.
export function rpgRequestFeature(e) {
  if (!e?.rpgId || !e.geometry) return null;
  let geometry; try { geometry = JSON.parse(e.geometry); } catch { return null; }
  if (!VALID_TYPES.has(geometry?.type) || !Array.isArray(geometry.coordinates)) return null;
  return {type: 'Feature', properties: {id_parcel: String(e.rpgId), code_cultu: e.code || '', nom_cultu: e.culture || '', code_group: e.group || '',
    lib_commune: e.commune || '', ...(Number.isFinite(e.areaHa) ? {surf_parc: e.areaHa} : {})}, geometry};
}
export const rpgRequestLabel = e => `n° ${e.rpgId}${e.culture ? `, ${e.culture}` : ''}${Number.isFinite(e.areaHa) ? `, ${String(e.areaHa).replace('.', ',')} ha` : ''}`;

// --- API REST de Firestore (page publique, sans SDK) ---
export function toRest(v) {
  if (v === null || v === undefined) return {nullValue: null};
  if (typeof v === 'boolean') return {booleanValue: v};
  if (typeof v === 'number') return Number.isInteger(v) ? {integerValue: String(v)} : {doubleValue: v};
  if (typeof v === 'string') return {stringValue: v};
  if (Array.isArray(v)) return {arrayValue: {values: v.map(toRest)}};
  if (v instanceof Date) return {timestampValue: v.toISOString()};
  return {mapValue: {fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toRest(x)]))}};
}
export function fromRest(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromRest);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromRest(x)]));
  return null;
}
export const fromRestDoc = d => ({id: String(d?.name || '').split('/').pop(), ...Object.fromEntries(Object.entries(d?.fields || {}).map(([k, x]) => [k, fromRest(x)]))});
export const restBase = projectId => `projects/${projectId}/databases/(default)/documents`;

// Un seul lot : lastRequestAt du lien (limite d'envoi, vérifiée par les règles) et création de la demande.
export function receiptPatch(status, plannedDate = '') {
  return {status, plannedDate:status === 'planifiee' ? String(plannedDate || '').slice(0, 10) : ''};
}
function receiptWrite(base, workspaceId, id, status, exists) {
  return {update:{name:`${base}/workspaces/${workspaceId}/${REQUEST_STATUS}/${id}`,fields:toRest(receiptPatch(status)).mapValue.fields},
    updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists}};
}
export function requestCommit(projectId, {token, workspaceId, id, doc}) {
  const base = restBase(projectId);
  return {writes: [
    {transform: {document: `${base}/${LINKS}/${token}`, fieldTransforms: [{fieldPath: 'lastRequestAt', setToServerValue: 'REQUEST_TIME'}]},
      currentDocument: {exists: true}},
    {update: {name: `${base}/workspaces/${workspaceId}/${REQUESTS}/${id}`, fields: toRest(doc).mapValue.fields},
      updateTransforms: [{fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'}, {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
      currentDocument: {exists: false}},
    receiptWrite(base, workspaceId, id, 'nouvelle', false)
  ]};
}
export function cancelCommit(projectId, {workspaceId, id}) {
  return {writes: [{update: {name: `${restBase(projectId)}/workspaces/${workspaceId}/${REQUESTS}/${id}`, fields: {status: toRest('annulee')}},
    updateMask: {fieldPaths: ['status']}, updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
    currentDocument: {exists: true}}, receiptWrite(restBase(projectId), workspaceId, id, 'annulee', true)]};
}
// Identifiant de demande : 20 caractères base 62, comme ceux de Firestore.
export const newRequestId = random => shareId(random).slice(0, 20);

// --- Côté ETA ---
const ms = v => typeof v === 'number' ? v : (v?.toMillis?.() ?? (Date.parse(v) || 0));
export function sortRequests(list = []) {
  const rank = r => r.status === 'nouvelle' ? 0 : r.status === 'vue' ? 1 : r.status === 'planifiee' ? 2 : 3;
  return [...list].sort((a, b) => rank(a) - rank(b) || (b.urgent === true) - (a.urgent === true) || ms(b.createdAt) - ms(a.createdAt));
}
export const FILTERS = Object.freeze({
  todo: {label: 'À traiter', test: r => TO_HANDLE.includes(r.status)},
  planned: {label: 'Planifiées', test: r => r.status === 'planifiee'},
  done: {label: 'Terminées', test: r => r.status === 'terminee'},
  closed: {label: 'Refusées, annulées', test: r => r.status === 'refusee' || r.status === 'annulee'},
  all: {label: 'Toutes', test: () => true}
});
export const filterRequests = (list, key = 'todo') => sortRequests(list.filter(FILTERS[key]?.test || FILTERS.todo.test));
export const newCount = list => list.filter(r => r.status === 'nouvelle').length;

// Préremplissage du formulaire de travail : un travail « À faire » à la date souhaitée, rattaché à la demande.
export function workPrefill(r, {today}) {
  const day = r.wishedDate && r.wishedDate >= today ? r.wishedDate : today;
  const gps = Number.isFinite(r.lat) && Number.isFinite(r.lng) ? `GPS ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}` : '';
  const note = [`Demande de ${r.clientName}${r.urgent ? ' (urgent)' : ''}`, r.place, gps, r.note, r.contact ? `Contact : ${r.contact}` : '']
    .filter(Boolean).join(' · ');
  return {type: r.work === 'Autre' ? '' : r.work, status: 'À faire', date: day, plannedDate: day, note: note.slice(0, 2000), clientRequestId: r.id};
}

// Demandes planifiées dont le travail est terminé (ou supprimé) dans l'appli : statut à renvoyer au client.
// Un travail groupé (plusieurs parcelles, même batchId) n'est terminé que quand toutes ses parcelles le sont.
export function reconcile(requests = [], works = [], isPending = w => w.status !== 'Terminé') {
  const byId = new Map(works.map(w => [w.id, w]));
  const out = [];
  for (const r of requests) {
    if (r.status !== 'planifiee' || !r.workId) continue;
    const w = byId.get(r.workId);
    // Absent : pas encore reçu d'un autre appareil, on attend. Mis à la corbeille : la demande revient « à traiter ».
    if (!w) continue;
    if (w.deletedAt) { out.push({id: r.id, status: 'vue', workId: '', plannedDate: ''}); continue; }
    const group = w.batchId ? works.filter(x => x.batchId === w.batchId && !x.deletedAt) : [w];
    if (group.every(x => !isPending(x))) out.push({id: r.id, status: 'terminee'});
  }
  return out;
}

// Mises à jour permises à l'ETA (mêmes clés que firestore.rules).
export function etaUpdate(patch = {}) {
  const out = {};
  if (patch.status !== undefined) out.status = String(patch.status);
  if (patch.plannedDate !== undefined) out.plannedDate = clip(patch.plannedDate, 10);
  if (patch.workId !== undefined) out.workId = clip(patch.workId, 256);
  if (patch.etaNote !== undefined) out.etaNote = clip(patch.etaNote, LIMITS.etaNote);
  return out;
}

// Texte d'envoi du lien au client (SMS, e-mail, partage).
export const linkMessage = ({clientName, etaName, url}) =>
  `Bonjour${clientName ? ' ' + clientName : ''}, pour nous demander un travail chez vous, utilisez ce lien : ${url}\nVous y suivez aussi vos demandes. ${etaName || ''}`.trim();

// --- Côté agriculteur (10.55) : « Mes prestataires », liens reçus de ses ETA ---
// Jeton lu dans un lien collé (adresse complète, avec ou sans texte autour) ou tapé seul.
export function tokenFromText(text = '') {
  const s = String(text).trim();
  const m = s.match(/demande\.html#([A-Za-z0-9]{24})(?![A-Za-z0-9])/) || s.match(/^([A-Za-z0-9]{24})$/);
  return m ? m[1] : '';
}
// Lien de demande prérempli depuis une parcelle : #jeton&lieu=…&ha=…&lat=…&lng=…
export function providerUrl(token, parcel = null, base) {
  const url = linkUrl(token, base);
  if (!parcel) return url;
  const p = new URLSearchParams();
  if (parcel.name) p.set('lieu', String(parcel.name).slice(0, 120));
  if (Number.isFinite(parcel.areaHa)) p.set('ha', String(Math.round(parcel.areaHa * 100) / 100));
  if (Number.isFinite(parcel.lat) && Number.isFinite(parcel.lng)) { p.set('lat', parcel.lat.toFixed(6)); p.set('lng', parcel.lng.toFixed(6)); }
  const q = p.toString();
  return q ? `${url}&${q}` : url;
}
export function parseHash(hash = '') {
  const [token = '', ...rest] = String(hash).replace(/^#/, '').split('&');
  const p = new URLSearchParams(rest.join('&'));
  const n = k => (p.get(k) !== null && p.get(k) !== '' && Number.isFinite(Number(p.get(k)))) ? Number(p.get(k)) : null;
  const lat = n('lat'), lng = n('lng');
  const ok = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return {token: decodeURIComponent(token), place: String(p.get('lieu') || '').slice(0, 120), areaHa: n('ha'), lat: ok ? lat : null, lng: ok ? lng : null};
}
// Liste gardée dans les préférences : un lien par jeton, le plus récent d'abord.
export function addProvider(list = [], entry) {
  return [entry, ...list.filter(x => x.token !== entry.token)].slice(0, 20);
}
