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

// Après le choix du type : avec une parcelle (choisie, proposée ou imposée), on va directement au dernier écran.
export function afterTypeStep({parcelIds = []} = {}) {
  return parcelIds.length ? 3 : 2;
}

// « Produit, dose, notes » s'ouvre de force quand un traitement n'a pas de produit : sans lui, rien ne s'enregistre.
export function foldMustOpen({needsProduct = false, product = ''} = {}) {
  return Boolean(needsProduct) && !String(product ?? '').trim();
}

// Parcelle proposée (pas choisie) : libellée « suggérée » dans le résumé.
export function isSuggested(s = {}) {
  return Boolean(s.suggestedId) && s.parcelIds?.length === 1 && s.parcelIds[0] === s.suggestedId;
}
