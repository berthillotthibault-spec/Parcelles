// @ts-check
// « Ma campagne en trente secondes » (10.64) : l'année rejouée travail par travail sur le plan de la ferme, puis le bilan.
// Logique pure : ce qui passe, quand, et ce que disent les compteurs. L'écran et l'image sont dans campaign-film-ui.js.
import {campaignCardModel} from './campaign-card.js';
import {cultureColor} from './crop-colors.js';
import {cultureForCampaign, workCampaignOf} from './pilotage.js';
import {typeFamily} from './quick-entry.js';
import {toTonnes} from './sales.js';
import {campaignFor} from './utils.js';
import {miniMapShapes} from './wide-layout.js';

export const FILM_SECONDS = 30;
export const MIN_WORKS = 5;
const LEAD = 1.2, LAST = 25.5, FAINT = 0.16, HELD = 1.1; // secondes ; teinte de départ ; durée d'un travail à l'écran
const EDGE = 12; // marge autour de la ferme
const DONE = ['Terminé', 'Terminée', 'Fait', 'Réalisé'];
const HARVEST = /recolt|moisson|ensil|battage|vendange/;
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const live = list => (list || []).filter(item => item && !item.deletedAt);
const round = value => Math.round(value * 10) / 10;
const ownFields = state => live(state?.parcelles).filter(p => !p.archived && (p.ownershipType || 'own') === 'own' && p.geometry);

function doneWorks(state, campaign, ids) {
  return live(state?.interventions).filter(w => ids.has(w.parcelId) && w.date && DONE.includes(w.status || 'Terminé') && (!campaign || workCampaignOf(w) === campaign));
}

/** Campagnes qui ont assez de travaux pour un film, la plus récente d'abord. @param {any} state @returns {string[]} */
export function filmCampaigns(state) {
  const counts = new Map();
  for (const w of doneWorks(state, '', new Set(ownFields(state).map(p => p.id)))) { const id = workCampaignOf(w); counts.set(id, (counts.get(id) || 0) + 1); }
  return [...counts].filter(([, n]) => n >= MIN_WORKS).map(([id]) => id).sort().reverse();
}

/** Tonnes d'une parcelle récoltée : rendement saisi, dans une unité de poids. */
function harvestTonnes(parcel, campaign, area) {
  const econ = parcel.economicsByCampaign?.[campaign] || (campaign === campaignFor() ? parcel.economics : null) || {};
  return (toTonnes(econ.yield, String(econ.yieldUnit || 't/ha').split('/')[0].trim()) || 0) * area;
}

/** @param {any} state @param {{campaign?: string, role?: string, width?: number, height?: number}} [options] */
export function campaignFilm(state, {campaign = campaignFor(), role = 'owner', width = 360, height = 300} = {}) {
  const fields = ownFields(state), byId = new Map(fields.map(p => [p.id, p])), area = p => Number(p?.surfaceHa) || 0;
  const plan = miniMapShapes(fields, [], {width, height, pad: 14}), shapes = plan?.shapes || [];
  const works = doneWorks(state, campaign, new Set(shapes.map(s => s.id)))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.startTime || '').localeCompare(String(b.startTime || '')) || String(a.type).localeCompare(String(b.type), 'fr'));
  const passes = new Map(), harvested = new Set(), scenes = [];
  for (const w of works) {
    const parcel = byId.get(w.parcelId), date = String(w.date).slice(0, 10), last = scenes.at(-1);
    const scene = last?.date === date && last.type === w.type ? last : {date, type: String(w.type || 'Travail'), family: typeFamily(w.type || ''), parcelIds: [], works: 0, hectares: 0, tonnes: 0, at: 0};
    if (scene !== last) scenes.push(scene);
    if (!scene.parcelIds.includes(parcel.id)) scene.parcelIds.push(parcel.id);
    scene.works += 1; scene.hectares += Number(w.surfaceWorked) || area(parcel);
    if (HARVEST.test(fold(w.type)) && !harvested.has(parcel.id)) { harvested.add(parcel.id); scene.tonnes += harvestTonnes(parcel, campaign, area(parcel)); }
    passes.set(parcel.id, (passes.get(parcel.id) || 0) + 1);
  }
  // Ni la date seule (tout au printemps, rien l'hiver) ni l'ordre seul (les saisons s'effacent) : les deux, l'ordre d'abord.
  const day = scene => Date.parse(`${scene.date}T12:00:00Z`), from = scenes.length ? day(scenes[0]) : 0, span = scenes.length ? day(scenes.at(-1)) - from : 0;
  scenes.forEach((scene, i) => { const rank = i / Math.max(1, scenes.length - 1); scene.at = LEAD + (LAST - LEAD) * (.7 * rank + .3 * (span ? (day(scene) - from) / span : rank)); });
  const crops = new Map();
  const parcels = shapes.map(s => {
    const parcel = byId.get(s.id), culture = cultureForCampaign(state, parcel, campaign), color = cultureColor(culture);
    crops.set(culture, {culture, color, hectares: (crops.get(culture)?.hectares || 0) + area(parcel)});
    return {id: s.id, name: s.nom, d: s.d, x: s.x, y: s.y, color, passes: passes.get(s.id) || 0};
  });
  // Une ferme tout en longueur laisserait la moitié de la scène vide : le cadre suit les parcelles.
  const points = parcels.flatMap(p => [...p.d.matchAll(/([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]));
  const low = i => points.reduce((n, q) => Math.min(n, q[i]), Infinity) - EDGE, high = i => points.reduce((n, q) => Math.max(n, q[i]), 0) + EDGE;
  const box = points.length ? [round(low(0)), round(low(1)), round(high(0) - low(0)), round(high(1) - low(1))] : [0, 0, width, height];
  const card = campaignCardModel(state, {campaign, role}), sum = key => round(scenes.reduce((n, s) => n + s[key], 0));
  return {
    campaign, box, parcels, scenes, crops: [...crops.values()].sort((a, b) => b.hectares - a.hectares),
    totals: {area: round(fields.reduce((n, p) => n + area(p), 0)), works: sum('works'), hectares: sum('hectares'), tonnes: sum('tonnes'), margin: card.hidden || !card.reliable ? null : card.margin}
  };
}

const monthOf = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'});

/** L'image à l'instant `t` (secondes). @param {ReturnType<typeof campaignFilm>} film @param {number} t */
export function frameAt(film, t) {
  const seen = film.scenes.filter(s => s.at <= t), scene = seen.at(-1) || null, done = t >= FILM_SECONDS, passes = new Map();
  for (const s of seen) for (const id of s.parcelIds) passes.set(id, (passes.get(id) || 0) + 1);
  const total = new Map();
  for (const s of film.scenes) for (const id of s.parcelIds) total.set(id, (total.get(id) || 0) + 1);
  const fill = Object.fromEntries(film.parcels.map(p => [p.id, done ? 1 : FAINT + (1 - FAINT) * (total.get(p.id) ? (passes.get(p.id) || 0) / total.get(p.id) : 0)]));
  const sum = key => round(seen.reduce((n, s) => n + s[key], 0)), current = scene && !done && t - scene.at < HELD ? scene : null;
  const names = new Map(film.parcels.map(p => [p.id, p.name]));
  return {
    scene, done, fill, active: current?.parcelIds || [], works: sum('works'), hectares: sum('hectares'), tonnes: sum('tonnes'),
    month: film.scenes.length ? monthOf((scene || film.scenes[0]).date) : '',
    caption: scene ? `${scene.type} · ${scene.parcelIds.length > 1 ? `${scene.parcelIds.length} parcelles` : names.get(scene.parcelIds[0])}` : ''
  };
}

/** Chiffres de l'image à partager, [valeur, légende]. Aucun montant sauf demande. @param {ReturnType<typeof campaignFilm>} film */
export function imageLines(film, {margin = false} = {}) {
  const {totals} = film, n = value => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: value < 100 ? 1 : 0}).format(value);
  return [[`${n(totals.area)} ha`, 'exploités'], [n(totals.works), totals.works > 1 ? 'travaux' : 'travail'],
    ...(totals.tonnes > 0 ? [[`${n(totals.tonnes)} t`, 'récoltées']] : []),
    ...(margin && totals.margin !== null ? [[`${n(Math.round(totals.margin))} €`, 'de marge estimée']] : [])];
}
