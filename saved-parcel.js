// @ts-check
// Confirmation d'un travail (10.63.0) : la silhouette de la parcelle se remplit à la couleur de sa culture, avec
// l'avancement du chantier (« Blé : 3 parcelles semées sur 4 »). Lecture seule. Chargé au premier enregistrement :
// sans ce module, la confirmation reste un simple message.
import {animateElement} from './motion.js';
import {campaignFor, formatNumber} from './utils.js';
import {cultureColor} from './crop-colors.js';
import {isPending, agendaDate} from './home-priorities.js';
import {silhouettePath} from './parcel-silhouette.js';
import {workFamily} from './quick-work.js';

const SIZE = 48, SHOWN = 3, FILL_MS = 420, STAGGER_MS = 60;
// Au-delà de trois semaines, deux passages du même type ne sont plus le même chantier (semis et récolte : la campagne).
const SITE_DAYS = 21;
const CANCELLED = ['Annulé', 'Annulée'];
const VERBS = {seed: 'semée', harvest: 'récoltée'};
const key = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const dayOf = work => String(isPending(work) ? agendaDate(work) || '' : work.date || '').slice(0, 10);
const gap = (a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5;
const s = n => (n > 1 ? 's' : '');

/**
 * Avancement du chantier dont ce travail fait partie : parcelles faites sur parcelles faites ou prévues.
 * Semis et récolte : même culture, même campagne. Autres travaux : même type, à trois semaines près.
 * Une parcelle qui a encore un passage prévu n'est pas comptée faite. null si le chantier s'arrête aux `saved` parcelles
 * qui viennent d'être enregistrées : il n'y a alors rien de plus à dire.
 * @param {any} data @param {any} work @param {number} [saved] @returns {{done: number, total: number, text: string} | null}
 */
export function workProgress(data, work, saved = 1) {
  const day = dayOf(work), family = workFamily(work?.type || '', work?.kind || ''), crop = VERBS[family] ? String(work?.culture || '').trim() : '';
  if (!work?.parcelId || !day) return null;
  const same = other => {
    const date = dayOf(other);
    if (other.deletedAt || !other.parcelId || !date || CANCELLED.includes(other.status)) return false;
    if (crop) return workFamily(other.type || '', other.kind || '') === family && key(other.culture) === key(crop) && campaignFor(date) === campaignFor(day);
    return key(other.type) === key(work.type) && gap(date, day) <= SITE_DAYS;
  };
  const all = new Set(), open = new Set();
  for (const other of data?.interventions || []) if (same(other)) { all.add(other.parcelId); if (isPending(other)) open.add(other.parcelId); }
  const total = all.size, done = total - open.size, verb = crop ? VERBS[family] : 'faite';
  if (total <= Math.max(1, saved) || !done) return null;
  const what = crop || work.type;
  return {done, total, text: done === total ? `${what} : les ${total} parcelles sont ${verb}s` : `${what} : ${done} parcelle${s(done)} ${verb}${s(done)} sur ${total}`};
}

/**
 * Ce que la confirmation montre : jusqu'à trois silhouettes, leur couleur, faites (pleines) ou prévues (teintées), et une ligne.
 * @param {any} data état après l'enregistrement @param {any[]} works
 * @param {boolean} [named] sans avancement à dire : nommer le travail et la parcelle, que le message ne dit pas (sinon, la surface)
 */
export function savedModel(data, works, named = false) {
  const parcels = new Map((data?.parcelles || []).map(p => [p.id, p])), seen = new Set(), shapes = [];
  let ha = 0;
  for (const work of works || []) {
    const parcel = parcels.get(work?.parcelId);
    if (!parcel || seen.has(parcel.id)) continue;
    seen.add(parcel.id);
    ha += Number(work.surfaceWorked) || Number(parcel.surfaceHa) || 0;
    const d = silhouettePath(parcel.geometry, SIZE), crop = workFamily(work.type || '', work.kind || '') === 'seed' && work.culture || parcel.culture;
    if (d) shapes.push({d, color: cultureColor(crop), done: !isPending(work)});
  }
  if (!shapes.length) return null; // aucun contour : le message seul
  const [one] = works, name = `${one.type || 'Travail'} · ${parcels.get(one.parcelId)?.nom || 'Parcelle'}`;
  const first = works.find(work => work && !isPending(work)), progress = first && workProgress(data, first, seen.size);
  return {shapes: shapes.slice(0, SHOWN), more: Math.max(0, shapes.length - SHOWN), text: progress?.text || (named ? name : ha ? `${formatNumber(ha)} ha` : '')};
}

/**
 * Habillage du message (option `decorate` de toast) : ajoute silhouettes et ligne, rend le texte à annoncer. null s'il n'y a rien à montrer.
 * @param {any} data @param {any[]} works @param {boolean} [named]
 * @returns {((item: HTMLElement) => string) | null}
 */
export function savedParcel(data, works, named = false) {
  let model = null;
  try { model = savedModel(data, works, named); } catch { /* contour illisible : le travail est enregistré, le message seul le dit */ }
  if (!model) return null;
  return item => {
    const doc = item.ownerDocument, art = doc.createElement('span');
    item.classList.add('is-parcel');
    art.className = 'saved-parcel';
    art.setAttribute('aria-hidden', 'true');
    const svg = (cls, d) => `<svg class="${cls}" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" focusable="false"><path d="${d}" fill-rule="evenodd"/></svg>`;
    art.innerHTML = model.shapes.map(shape => `<i style="--crop:${shape.color}">${svg('saved-parcel-base', shape.d)}${shape.done ? svg('saved-parcel-fill', shape.d) : ''}</i>`).join('') + (model.more ? `<b>+${model.more}</b>` : '');
    item.append(art);
    if (model.text) {
      const line = doc.createElement('small');
      line.textContent = model.text;
      item.firstElementChild?.append(line);
    }
    // Le niveau monte du bas de la parcelle, en moins d'une demi-seconde ; pleine d'emblée si les animations sont réduites.
    art.querySelectorAll('.saved-parcel-fill').forEach((fill, i) => animateElement(fill, [{clipPath: 'inset(100% 0 0 0)'}, {clipPath: 'inset(0 0 0 0)'}],
      {duration: FILL_MS - i * STAGGER_MS, delay: i * STAGGER_MS, fill: 'backwards'}));
    return model.text;
  };
}
