import {normalizeType, typeFamily} from './quick-entry.js';

// Saisie rapide (refonte, étape 3) : parcelle proposée d'avance et étape suivant le choix du type.
// Fonctions pures, sans DOM ni stockage : testées par test-quick-start.mjs.
// Ordre de la parcelle proposée : imposée par le contexte (fiche, carte, terrain), puis GPS précis,
// puis prévu du jour, puis dernière parcelle utilisée. Une parcelle proposée est affichée comme « suggérée » :
// rien n'est enregistré sans qu'elle soit visible, et « Annuler » du toast la défait.
export function quickStartPlan({fixedIds = [], gpsId = null, plannedIds = [], recentId = null, liveIds = []} = {}) {
  const alive = id => Boolean(id) && liveIds.includes(id);
  if (fixedIds.length) return {parcelIds: [...fixedIds], source: 'context'};
  if (alive(gpsId)) return {parcelIds: [gpsId], source: 'gps'};
  const planned = plannedIds.find(alive);
  if (planned) return {parcelIds: [planned], source: 'planned'};
  if (alive(recentId)) return {parcelIds: [recentId], source: 'recent'};
  return {parcelIds: [], source: 'none'};
}

// Cultures en place pour des années : ni labour, ni semis, ni moisson. Une prairie temporaire ou une luzerne se retourne.
const PERMANENT = /permanent|prairie naturelle|vigne|verger|\bbois\b|foret|parcours|\blandes?\b|estive/;
const FORAGE = /prairie|herbe|patur|luzerne|trefle|ray.?grass|fetuque|dactyle|fourrag|sainfoin|meteil|jachere|couvert/;
const DONE_ON_MEADOW = /hers|roul|emous|aer|decompact|sursemi|resemi|regarni|foin|herbe|enrub/;

/**
 * Le travail va-t-il avec la culture en place ? Sert seulement à choisir la parcelle proposée d'avance : la liste
 * les montre toutes. Sans culture connue, ou au moindre doute, la réponse est oui.
 */
export function workFitsCrop(type, culture) {
  const work = normalizeType(type), crop = normalizeType(culture), family = typeFamily(type);
  if (!work || !crop) return true;
  if (PERMANENT.test(crop)) return !['soil', 'seed', 'harvest'].includes(family) || DONE_ON_MEADOW.test(work);
  return !/fauch|fana|foin/.test(work) || FORAGE.test(crop);
}

/** Où le travail a été enregistré : le nom de la parcelle, ou leur nombre. */
export function savedWhere(parcels = [], ids = []) {
  const name = ids.length === 1 && parcels.find(p => p?.id === ids[0])?.nom;
  return name || `${ids.length} parcelle${ids.length > 1 ? 's' : ''}`;
}

// Après le choix du type : toujours l'étape 2 (parcelles). Une parcelle proposée ou imposée y est déjà cochée ;
// l'utilisateur la garde, la décoche ou en ajoute, puis continue vers l'étape 3.
export function afterTypeStep() {
  return 2;
}

// « Produit, dose, notes » s'ouvre de force quand un traitement n'a pas de produit : sans lui, rien ne s'enregistre.
export function foldMustOpen({needsProduct = false, product = ''} = {}) {
  return Boolean(needsProduct) && !String(product ?? '').trim();
}

// Parcelle proposée (pas choisie) : libellée « suggérée » dans le résumé.
export function isSuggested(s = {}) {
  return Boolean(s.suggestedId) && s.parcelIds?.length === 1 && s.parcelIds[0] === s.suggestedId;
}
