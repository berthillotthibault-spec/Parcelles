// Phase 2 (feuille de route 11) : sélection multiple par appui long et partage de lieux.
// Logique pure (aucun DOM) : genres sélectionnables, lieux partageables, texte du message, document public.
import {geometryCentroid, normalize, formatNumber} from './utils.js';

// Genre de ligne -> collection de l'état, libellés et actions proposées dans la barre de sélection.
export const SELECT_KINDS = Object.freeze({
  parcel: {type: 'parcelles', one: 'parcelle', many: 'parcelles', actions: ['share', 'favorite', 'trash']},
  work: {type: 'interventions', one: 'travail', many: 'travaux', actions: ['finish', 'share', 'trash']},
  client: {type: 'clients', one: 'client', many: 'clients', actions: ['copy', 'trash']},
  stock: {type: 'stockItems', one: 'article', many: 'articles', actions: ['copy', 'trash']},
  point: {type: 'points', one: 'point', many: 'points', actions: ['share', 'map', 'trash']}
});

export const isSelectKind = kind => Object.hasOwn(SELECT_KINDS, kind);
export const countLabel = (kind, n) => {
  const k = SELECT_KINDS[kind];
  return `${n} ${n > 1 ? k.many : k.one} sélectionné${kind === 'parcel' ? 'e' : ''}${n > 1 ? 's' : ''}`;
};

// Petit automate : un genre actif à la fois, des identifiants uniques.
export function createSelection() {
  let kind = null; const ids = new Set();
  return {
    get kind() { return kind; },
    get size() { return ids.size; },
    get ids() { return [...ids]; },
    has: id => ids.has(id),
    start(nextKind, id) {
      if (!isSelectKind(nextKind)) return false;
      if (kind !== nextKind) ids.clear();
      kind = nextKind; if (id) ids.add(id); return true;
    },
    toggle(id) { if (!kind || !id) return false; if (ids.has(id)) ids.delete(id); else ids.add(id); return ids.has(id); },
    setAll(list) { if (!kind) return; ids.clear(); for (const id of list) if (id) ids.add(id); },
    keepOnly(list) { const keep = new Set(list); for (const id of [...ids]) if (!keep.has(id)) ids.delete(id); },
    clear() { kind = null; ids.clear(); }
  };
}

const finite = v => v !== null && v !== '' && Number.isFinite(Number(v));
const round6 = v => Math.round(Number(v) * 1e6) / 1e6;
const live = (data, type) => (data?.[type] || []).filter(x => !x.deletedAt);

// Lieu d'une parcelle : son entrée de champ si elle est repérée, sinon le centre de son contour.
export function parcelPlace(parcel, data) {
  const entry = live(data, 'points').find(pt => pt.parcelId === parcel.id && normalize(pt.type).includes('entree') && finite(pt.latitude) && finite(pt.longitude));
  if (entry) return {latitude: Number(entry.latitude), longitude: Number(entry.longitude), source: 'Entrée de champ'};
  const c = parcel.geometry ? geometryCentroid(parcel.geometry) : null;
  return c && finite(c.latitude) && finite(c.longitude) ? {...c, source: 'Centre de la parcelle'} : null;
}

// Lieux partageables d'une sélection, dans l'ordre choisi. Les fiches sans position sont comptées à part.
export function placesFor(kind, ids, data) {
  const places = [], missing = [];
  const parcels = new Map(live(data, 'parcelles').map(p => [p.id, p]));
  for (const id of ids) {
    if (kind === 'point') {
      const pt = live(data, 'points').find(x => x.id === id); if (!pt) continue;
      const name = pt.nom || pt.name || pt.type || 'Point';
      if (!finite(pt.latitude) || !finite(pt.longitude)) { missing.push(name); continue; }
      places.push({name, detail: [pt.type && pt.type !== name ? pt.type : '', pt.note || pt.notes || ''].filter(Boolean).join(' · '), latitude: Number(pt.latitude), longitude: Number(pt.longitude)});
    } else if (kind === 'parcel') {
      const p = parcels.get(id); if (!p) continue;
      const at = parcelPlace(p, data), name = p.nom || 'Parcelle';
      if (!at) { missing.push(name); continue; }
      places.push({name, detail: [p.culture, p.surfaceHa ? `${formatNumber(p.surfaceHa)} ha` : '', at.source].filter(Boolean).join(' · '), latitude: at.latitude, longitude: at.longitude});
    } else if (kind === 'work') {
      const w = live(data, 'interventions').find(x => x.id === id); if (!w) continue;
      const p = parcels.get(w.parcelId), name = `${w.type || 'Travail'}${p ? ` · ${p.nom}` : ''}`;
      const at = p ? parcelPlace(p, data) : null;
      if (!at) { missing.push(name); continue; }
      const due = w.plannedDate || w.date || '';
      places.push({name, detail: [due ? `prévu le ${due.split('-').reverse().join('/')}` : '', w.product || '', at.source].filter(Boolean).join(' · '), latitude: at.latitude, longitude: at.longitude});
    }
  }
  return {places, missing};
}

export const mapsLink = ({latitude, longitude}) => `https://www.google.com/maps/search/?api=1&query=${round6(latitude)},${round6(longitude)}`;

// Message lisible sans l'appli : un lieu par paragraphe, avec un lien qui ouvre la navigation du téléphone.
export function shareText(places, {title = '', link = ''} = {}) {
  const lines = [title || (places.length > 1 ? `${places.length} lieux` : 'Un lieu')];
  places.forEach((p, i) => { lines.push('', `${places.length > 1 ? `${i + 1}. ` : ''}${p.name}${p.detail ? ` (${p.detail})` : ''}`, mapsLink(p)); });
  if (link) lines.push('', `Carte : ${link}`);
  return lines.join('\n');
}

export const SHARE_DAYS = Object.freeze([1, 7, 30]);
export const SHARE_MAX_PLACES = 200;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Document public (collection publicShares) : seulement ce que le destinataire voit, rien d'autre de la ferme.
export function publicShareDoc(places, {title = '', days = 7, now = Date.now()} = {}) {
  const d = SHARE_DAYS.includes(Number(days)) ? Number(days) : 7;
  return {
    v: 1,
    title: clip(title, 120) || 'Lieux partagés',
    places: places.slice(0, SHARE_MAX_PLACES).map(p => ({name: clip(p.name, 80) || 'Lieu', detail: clip(p.detail, 280), lat: round6(p.latitude), lng: round6(p.longitude)})),
    expiresAtMs: now + d * 86400000
  };
}

// Identifiant non devinable (24 caractères base 62) : le lien est la seule clé de lecture.
export function shareId(random = n => crypto.getRandomValues(new Uint8Array(n))) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return [...random(24)].map(b => abc[b % 62]).join('');
}

export const shareUrl = (id, base = 'https://berthillotthibault-spec.github.io/Parcelles/') => `${new URL('partage.html', base).href}#${id}`;

// Lecture d'un document Firestore servi par l'API REST (page publique, sans SDK).
export function fromFirestoreRest(doc) {
  const val = v => {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('nullValue' in v) return null;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
    return null;
  };
  const f = doc?.fields || {};
  const places = (val(f.places) || []).filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  return {title: val(f.title) || 'Lieux partagés', places, expiresAt: val(f.expiresAt) || 0};
}
