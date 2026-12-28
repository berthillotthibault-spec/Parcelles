// @ts-check
// Semis notés avec une autre culture que la leur (10.69.0). Avant la 10.62.17, la saisie proposait la culture en place
// sur la parcelle : un « Semis blé » pouvait s'enregistrer en soja. On les retrouve, l'agriculteur décide ; rien n'est
// corrigé tout seul. Logique pure ; la carte d'accueil et la fenêtre sont dans sowing-check-ui.js.
import {typeFamily, sownCropOf, cropFits, farmCrops} from './quick-entry.js';
import {CROP_COLORS, isCropName, isCoverName} from './crop-colors.js';
import {normalize, campaignFor} from './utils.js';

const live = list => (list || []).filter(item => item && !item.deletedAt);
const dayOf = work => String(work.date || work.plannedDate || '').slice(0, 10);
const isSowing = work => work.status === 'Terminé' && typeFamily(work.type || '') === 'seed' && !isCoverName(work.type || '') && !/engrais vert|derobee/.test(normalize(work.type || ''));

// Deux noms d'une même culture (orge et escourgeon, blé tendre et blé dur), une prairie semée de ray-grass ou de luzerne,
// un méteil et une de ses céréales : dans le doute, on ne signale pas.
const rank = crop => CROP_COLORS.findIndex(([, rule]) => rule.test(normalize(crop)));
const GRASS = CROP_COLORS.flatMap(([label], i) => (/prairie|luzerne/i.test(label) ? [i] : [])), MIX = CROP_COLORS.findIndex(([label]) => /méteil/i.test(label));
const alike = (a, b) => { const i = rank(a), j = rank(b); return i === j || i === MIX || j === MIX || (GRASS.includes(i) && GRASS.includes(j)); };

// Mois où cette culture ne se sème pas en France : un semis sans nom (« Semis ») noté ainsi porte la culture précédente.
/** @type {[RegExp, number[]][]} */
const NEVER_SOWN = [[/mais|soja|tournesol|sorgho|betterave|pomme de terre/, [9, 10, 11, 12, 1]], [/\bble\b(?! noir)|epeautre|\borge\b|triticale|seigle/, [5, 6, 7, 8]]];
const outOfSeason = (crop, date) => NEVER_SOWN.some(([rule, months]) => rule.test(normalize(crop)) && months.includes(Number(date.slice(5, 7))));

/**
 * Semis à vérifier, du plus récent au plus ancien. suggestion : culture que nomme le travail, ou celle de la rotation ;
 * '' quand rien ne la donne. last : dernier semis de la parcelle dans la campagne, donc la culture en place.
 * @param {any} data
 */
export function wrongSowings(data) {
  const parcels = new Map(live(data?.parcelles).filter(p => !p.archived).map(p => [p.id, p]));
  const sowings = live(data?.interventions).filter(w => isSowing(w) && parcels.has(w.parcelId) && dayOf(w));
  if (!sowings.length) return [];
  const known = farmCrops(data), rotations = live(data?.rotations), out = [];
  for (const work of sowings) {
    const noted = String(work.culture || '').trim(), date = dayOf(work);
    if (!noted || work.cropChecked === noted) continue; // rien de noté : rien de faux ; déjà confirmé
    const named = sownCropOf(work.type, known), campaign = campaignFor(date);
    let suggestion = '';
    if (named) {
      if (cropFits(noted, named) || cropFits(named, noted) || !isCropName(noted) || alike(noted, named)) continue;
      suggestion = named;
    } else {
      if (!outOfSeason(noted, date)) continue;
      const planned = rotations.find(r => r.parcelId === work.parcelId && r.campaignId === campaign)?.culture || '';
      suggestion = planned && normalize(planned) !== normalize(noted) && !outOfSeason(planned, date) ? planned : '';
    }
    const last = !sowings.some(o => o !== work && o.parcelId === work.parcelId && dayOf(o) > date && campaignFor(dayOf(o)) === campaign);
    out.push({work, parcel: parcels.get(work.parcelId), date, noted, suggestion, last,
      crops: known.filter(c => normalize(c) !== normalize(noted) && c !== suggestion && isCropName(c) && !outOfSeason(c, date)).slice(0, 3)});
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || String(a.parcel.nom || '').localeCompare(String(b.parcel.nom || ''), 'fr'));
}

/**
 * Écritures des choix : culture choisie par travail, ou la culture notée quand elle est juste (elle ne sera plus
 * signalée). La rotation et la parcelle suivent comme à la saisie d'un semis (sowingWrites), sauf s'il y en a eu un autre depuis.
 * @param {any} data @param {Map<string, string>} choices @param {{today: string, sowingWrites: Function}} options
 */
export function sowingFixes(data, choices, {today, sowingWrites}) {
  const out = {interventions: /** @type {any[]} */ ([]), rotations: /** @type {any[]} */ ([]), parcelles: /** @type {any[]} */ ([]), fixed: 0};
  for (const item of wrongSowings(data)) {
    const crop = String(choices.get(item.work.id) || '').trim();
    if (!crop) continue;
    if (normalize(crop) === normalize(item.noted)) { out.interventions.push({...item.work, cropChecked: item.noted}); continue; }
    out.interventions.push({...item.work, culture: crop});
    out.fixed++;
    if (!item.last) continue;
    const {rotations, parcels} = sowingWrites(data, {parcels: [item.parcel], culture: crop, date: item.date, today});
    out.rotations.push(...rotations); out.parcelles.push(...parcels);
  }
  return out;
}

/** Carte de l'accueil, ou null s'il n'y a rien à vérifier. @param {any} data */
export function sowingHome(data) {
  const items = wrongSowings(data), n = items.length;
  if (!n) return null;
  const {work, parcel, noted} = items[0];
  return {id: String(n), title: 'Semis à vérifier', action: 'Vérifier',
    text: n > 1 ? `${n} semis notés avec une autre culture que la leur` : `${work.type}, ${parcel.nom || 'parcelle'}, noté en « ${noted} »`,
    detail: 'La rotation, l’azote et la PAC en dépendent'};
}
