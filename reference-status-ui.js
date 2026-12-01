// @ts-check
// Liste « Données de référence » (chantier A0) : état de chaque source du registre auto-update.js.
// Rendu pur (HTML échappé) ; le bouton data-action="ref-refresh" relance la vérification d'une source.
// Affiche aussi les sources « en direct » (lues à chaque consultation, hors registre) pour que tout
// l'appareil de données soit visible au même endroit, avec la date de la dernière lecture connue.
import {escapeHtml} from './utils.js';
import {AUTO_RENEW_AGE_MS, RENEW_MAX_TILES_PER_SESSION, offlineSummary} from './offline-map.js';

const pad = n => String(n).padStart(2, '0');

/** JJ/MM/AAAA en heure locale. */
export function frenchDay(ms) {
  const d = new Date(Number(ms));
  if (!Number.isFinite(d.getTime())) return '';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Phrase d'état d'une source (sans HTML). */
export function referenceStatusLine(item, now = Date.now()) {
  const parts = [];
  if (item.origin === 'embarque' || !item.okAt) {
    const version = item.version ?? item.embeddedVersion;
    parts.push(`valeur embarquée${version != null && version !== '' ? ` (${version})` : ''}`);
  } else {
    parts.push(`à jour le ${frenchDay(item.okAt)}`);
    if (item.stale || (item.ttlMs && now - item.okAt > item.ttlMs)) parts.push('à revérifier');
  }
  if (item.pending) parts.push('vérification en cours');
  if (item.error) parts.push('vérification en échec');
  return parts.join(' · ');
}

/**
 * Quand la source sera revérifiée. La vérification a lieu au démarrage, au retour en ligne et au retour
 * sur l'appli, dès que la durée de validité (ttlMs) est écoulée ; un échec reprend après son délai de repli.
 */
export function referenceNextCheckLine(item, now = Date.now()) {
  if (item.pending) return 'vérification en cours';
  if (!item.okAt) return 'jamais vérifiée : au prochain démarrage ou retour en ligne';
  const ttl = Number(item.ttlMs);
  if (!Number.isFinite(ttl) || ttl <= 0) return 'prochaine vérification : au prochain démarrage';
  const due = Number(item.okAt) + ttl;
  if (due <= now) return 'prochaine vérification : au prochain démarrage ou retour en ligne';
  return `prochaine vérification après le ${frenchDay(due)}`;
}

/**
 * Sources lues en direct (hors registre) : pas de cache à rafraîchir, la date est celle de la consultation.
 * Liste fixe, mise à jour à la main si une couche change de mode.
 */
export const LIVE_SOURCES = Object.freeze([
  {id: 'cadastre', label: 'Cadastre (IGN, Parcellaire Express)', detail: 'Lu en direct à chaque consultation de la carte. Hors connexion, seules les tuiles déjà chargées s’affichent.'},
  {id: 'fonds-ign', label: 'Fonds de carte IGN', detail: 'Tuiles servies en direct. Le téléchargement hors connexion reste décidé par vous.'},
  {id: 'reglementaire', label: 'Cours d’eau, hydrographie, Natura 2000', detail: 'Évalués en direct pour chaque parcelle (IGN, Sandre). Hors connexion, la dernière évaluation reste affichée.'},
  {id: 'meteo', label: 'Météo (Open-Meteo)', detail: 'Actualisée à l’ouverture, au retour en ligne et au retour sur l’appli.'}
]);

/** Lignes HTML des sources en direct (sans bouton). */
export function liveSourcesHtml(sources = LIVE_SOURCES) {
  const rows = sources.map(source => `<div class="list-row ref-status-row ref-live" data-live="${escapeHtml(source.id)}">`
    + `<div><strong>${escapeHtml(source.label)}</strong><small>${escapeHtml(source.detail)}</small></div></div>`).join('');
  return `<h4 class="ref-live-title">Sources en direct</h4><div class="stack-list">${rows}</div>`;
}

/** HTML de la section « Données de référence » ; chaîne vide si aucune source. */
export function referenceStatusHtml(statusList, now = Date.now()) {
  const list = Array.isArray(statusList) ? statusList : [];
  if (!list.length) return '';
  const rows = list.map(item => {
    const error = item.error ? ` title="${escapeHtml(item.error)}"` : '';
    return `<div class="list-row ref-status-row${item.error ? ' warn' : ''}"${error}><div><strong>${escapeHtml(item.label || item.id)}</strong>`
      + `<small>${escapeHtml(referenceStatusLine(item, now))}</small>`
      + `<small class="ref-next">${escapeHtml(referenceNextCheckLine(item, now))}</small></div>`
      + `<button class="button secondary small" type="button" data-action="ref-refresh" data-id="${escapeHtml(item.id)}"`
      + `${item.pending ? ' disabled' : ''} aria-label="Vérifier ${escapeHtml(item.label || item.id)}">Vérifier</button></div>`;
  }).join('');
  return `<section class="reference-status" aria-label="Données de référence"><h3>Données de référence</h3>`
    + `<div class="stack-list">${rows}</div>${liveSourcesHtml()}</section>`;
}

// --- Millésimes des parcelles RPG déjà importées (sourceId « rpg:<année>:… », cf. rpgFeatureId) ---
const RPG_SOURCE_YEAR=/^rpg:(\d{4}):/;
/** Nombre de parcelles RPG importées par millésime : {2024: 812}. Les parcelles saisies à la main sont ignorées. */
export function rpgImportedMillesimes(parcels){
  const counts={};
  for(const p of Array.isArray(parcels)?parcels:[]){
    if(!p||p.deletedAt||p.source!=='rpg')continue;
    const match=RPG_SOURCE_YEAR.exec(String(p.sourceId??''));
    if(!match)continue;
    const year=Number(match[1]);
    counts[year]=(counts[year]||0)+1;
  }
  return counts;
}
/**
 * Avis sur les parcelles RPG importées face au dernier millésime publié (latestYear, registre auto-update).
 * Ne réimporte rien : un nouveau millésime réécrit les identifiants de parcelles, donc il reste une action
 * de l’utilisateur. behind = vrai si une parcelle importée est d’un millésime plus ancien que latestYear.
 */
export function rpgMillesimeNotice(parcels,published){
  const counts=rpgImportedMillesimes(parcels);
  const years=Object.keys(counts).map(Number).sort((a,b)=>a-b);
  const latest=Number(published);
  const total=years.reduce((sum,y)=>sum+counts[y],0);
  if(!years.length||!Number.isSafeInteger(latest))return{years,counts,total,latest:null,behind:false,text:''};
  const behind=years.some(y=>y<latest);
  const text=behind
    ?`RPG ${latest} disponible, vos parcelles viennent du RPG ${years.join(', ')} (${total} parcelle${total>1?'s':''}).`
    :`Parcelles RPG importées : millésime ${latest}, à jour.`;
  return{years,counts,total,latest,behind,text};
}

/** Ligne « Carte hors ligne » : date de la dernière mise à jour complète et règle de renouvellement (meta : normalizeMeta). */
export function offlineMapRowHtml(meta, now = Date.now()){
  const summary = meta ? offlineSummary(meta, now) : 'Pas encore téléchargée';
  const next = meta
    ? `renouvellement automatique après ${Math.round(AUTO_RENEW_AGE_MS / (24 * 3600 * 1000))} jours, par lots de ${RENEW_MAX_TILES_PER_SESSION} tuiles au plus, en ligne seulement`
    : 'téléchargement décidé par vous, dans Plus › Mes données › Carte hors ligne';
  return `<div class="list-row ref-status-row ref-live" data-live="carte-hors-ligne"><div><strong>Carte hors ligne (fonds IGN)</strong>`
    + `<small>${escapeHtml(summary)}</small><small class="ref-next">${escapeHtml(next)}</small></div></div>`;
}

/** Avis RPG (rpgMillesimeNotice) avec le bouton de réimport, qui demande confirmation ; chaîne vide si rien à dire. */
export function rpgNoticeHtml(notice){
  if(!notice||!notice.behind)return '';
  return `<div class="notice warning ref-rpg" role="status"><p>${escapeHtml(notice.text)}</p>`
    + `<button class="button secondary small" type="button" data-action="rpg-reimport-ask">Réimporter le RPG…</button></div>`;
}
