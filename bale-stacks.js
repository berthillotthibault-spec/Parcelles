// 10.61 — Bottes au champ : tas posés sur la carte, rentrée au stock et fin de pressage. Logique pure.
// Un tas est un point de la carte (entité points, type « Tas de bottes ») : {bales (restantes), balesTotal (posées),
// product, parcelId, date, hauls:[{date, bales, by}]}. Aucune nouvelle collection ni règle Firestore.
// La récolte (tonnes de matière sèche) vient de la fin de pressage (farmKind « forage ») ; la rentrée n'alimente
// qu'un article de stock compté en bottes, que le bilan fourrager (articles en tonnes) ne recompte pas.
import {normalize} from './utils.js';
import {BALE_POINT_TYPE, isBaleStack, balesLeft} from './map-points.js';
import {forageRecords, forageType, validateForage} from './forage.js';

export const BALE_PRODUCTS = Object.freeze([
  {key: 'paille', label: 'Paille', category: 'Litière'},
  {key: 'foin', label: 'Foin', category: 'Aliment'},
  {key: 'enrubannage', label: 'Enrubannage', category: 'Aliment'}
]);
export const BALE_UNIT = 'bottes';
export const MAX_BALES = 5000;
// Une récolte déjà saisie à la fauche est complétée par le comptage du pressage si elle a moins de trois semaines.
const SAME_CUT_DAYS = 21;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const live = list => (Array.isArray(list) ? list : []).filter(x => x && !x.deletedAt);
const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export const baleProduct = key => BALE_PRODUCTS.find(p => p.key === key) || BALE_PRODUCTS[0];
export const balesText = n => `${new Intl.NumberFormat('fr-FR').format(n)} botte${n > 1 ? 's' : ''}`;
export const stackTitle = point => `${balesText(balesLeft(point))} · ${baleProduct(point?.product).label.toLowerCase()}`;

export function parseBales(value) {
  const n = Number(String(value ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isInteger(n) && n > 0 && n <= MAX_BALES ? n : null;
}

/** Tas encore au champ (au moins une botte), éventuellement d'une seule parcelle. */
export const stacksLeft = (state, parcelId = null) => live(state?.points)
  .filter(p => isBaleStack(p) && balesLeft(p) > 0 && (!parcelId || p.parcelId === parcelId));
export const stacksTotal = stacks => stacks.reduce((sum, s) => sum + balesLeft(s), 0);

/** Produit proposé : d'après le travail, sinon la dernière fauche, sinon la culture. */
export function guessProduct(state, {type = '', parcelId = null} = {}) {
  const t = normalize(type);
  if (/enrub/.test(t)) return 'enrubannage';
  if (/foin|regain/.test(t)) return 'foin';
  if (/paille/.test(t)) return 'paille';
  const culture = normalize(live(state?.parcelles).find(p => p.id === parcelId)?.culture || '');
  return /prairie|pature|herbe|luzerne|trefle|ray.?grass|fetuque|dactyle|foin/.test(culture) ? 'foin' : 'paille';
}

/** Nouveau tas (brouillon de point) ou tas modifié. Modifier le compte corrige aussi le total posé. */
export function stackPatch(values, existing = null, {today = ''} = {}) {
  const bales = parseBales(values?.bales);
  if (bales === null) throw new Error(`Indiquez le nombre de bottes (1 à ${MAX_BALES}).`);
  const hauled = (existing?.hauls || []).reduce((s, h) => s + (Number(h.bales) || 0), 0);
  return {...(existing || {}), type: BALE_POINT_TYPE, nom: existing?.nom || '', bales, balesTotal: bales + hauled,
    product: baleProduct(values?.product).key, note: String(values?.note || '').trim().slice(0, 200), date: existing?.date || today};
}

/** Rentrée d'une partie ou de la totalité du tas : point mis à jour, article et mouvement de stock à écrire. */
export function haulPlan(state, point, {bales, date, by = ''}) {
  const n = parseBales(bales), left = balesLeft(point);
  if (n === null) throw new Error('Indiquez le nombre de bottes rentrées.');
  if (n > left) throw new Error(`Il ne reste que ${balesText(left)} dans ce tas.`);
  const product = baleProduct(point.product);
  const item = live(state?.stockItems).find(i => /^bottes?$/i.test(String(i.unit || '').trim()) && normalize(i.name).includes(product.key)) || null;
  return {
    point: {...point, bales: left - n, hauls: [...(point.hauls || []), {date, bales: n, by: String(by || '').slice(0, 60)}]},
    item: item || {name: `${product.label} en bottes`, category: product.category, quantity: 0, unit: BALE_UNIT, unitPrice: null, alertBelow: null, note: ''},
    newItem: !item, bales: n, emptied: left === n
  };
}

/** Bottes posées en tas sur la parcelle pour ce chantier (rentrées comprises), tous produits ou un seul. */
export function placedBales(state, parcelId, {product = null, today, since = shift(today, -SAME_CUT_DAYS)} = {}) {
  return live(state?.points).filter(p => isBaleStack(p) && p.parcelId === parcelId && (!product || p.product === product)
    && String(p.date || '') >= since && String(p.date || '') <= today)
    .reduce((sum, p) => sum + (Number(p.balesTotal) || balesLeft(p)), 0);
}

/**
 * Fin de pressage : travail terminé (nombre, produit) et récolte de fourrage ou de paille correspondante.
 * mode « update » : la récolte saisie à la fauche reçoit le comptage ; « kept » : elle est en tonnes, on n'y touche pas.
 */
export function finishBalingPlan(state, work, {bales, product, date}) {
  const n = parseBales(bales);
  if (!ISO_DAY.test(String(date || ''))) throw new Error('Date invalide.');
  if (n === null) throw new Error('Indiquez le nombre de bottes.');
  const key = baleProduct(product).key, parcel = live(state?.parcelles).find(p => p.id === work.parcelId);
  const area = Number(parcel?.surfaceHa) || 0;
  const done = {...work, status: 'Terminé', plannedDate: work.plannedDate || work.date || '', date, bales: n, baleProduct: key};
  const same = work.parcelId ? forageRecords(state, 'harvest').filter(r => r.parcelId === work.parcelId && r.type === key
    && r.date <= date && r.date >= shift(date, -SAME_CUT_DAYS)).at(-1) || null : null;
  // Autre pressage déjà compté sur la même parcelle : ses bottes ne doivent pas être remplacées par celles-ci.
  const counted = same?.workId && same.workId !== work.id;
  let mode = 'create', record = null;
  if (same && !counted) mode = same.mode === 'bales' ? 'update' : 'kept';
  if (mode !== 'kept') {
    const base = mode === 'update' ? same : {};
    const res = validateForage({...base, entry: 'harvest', type: key, date: base.date || date, mode: 'bales', bales: n, parcelId: work.parcelId || null,
      cut: base.cut ?? null, baleKg: base.baleKg ?? null, msPct: base.msPct ?? null, note: base.note || ''});
    if (res.error) throw new Error(res.error);
    record = {...res.value, workId: work.id, name: base.name || `${forageType(key).label} ${res.value.date}`};
  }
  return {work: done, record, existing: mode === 'update' ? same : null, mode, perHa: area > 0 ? Math.round(n / area * 10) / 10 : null};
}
