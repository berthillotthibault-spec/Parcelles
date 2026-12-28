// Fiche basse de la carte (plan-carte §3, maquettes Carte A/B) : mise en forme pure.
// app.js (renderMapSheet) lui passe les blocs déjà produits (NDVI, pâturage, contexte, here-ui) : aucun bloc n'est retiré.
// Textes et actions : « Ajouter un travail », « Ouvrir la fiche », « Itinéraire », « Fermer » (data-action inchangés).
const defaultEsc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[ch]);

// parcel : {id, nom, culture, surfaceHa, commune, favorite} ; etat : etatCarte(...) ({key,label,color,detail}) ou null.
export function mapSheetHtml({parcel, etat = null, swatchColor = '', subline = '', ndviLine = '', closeIcon = '', routeIcon = '', favoriteHtml = '', grazingHtml = '', contextHtml = '', hereHtml = '', esc = defaultEsc} = {}) {
  const id = esc(parcel?.id);
  // Le détail reprend souvent le libellé (« Travail prévu » / « Travail prévu aujourd’hui ») : on ne l'affiche qu'une fois.
  const etatDetail = etat?.detail && etat.label && etat.detail.startsWith(etat.label) ? etat.detail.slice(etat.label.length).trim() : (etat?.detail || '');
  // L'état ne s'affiche que s'il apprend quelque chose : rien à signaler, « Prochain · Épandage · 19 janv. » ou les animaux
  // au pré sont déjà dits plus bas, et la parcelle garde sa place au-dessus de la fiche.
  const known = {ok: true, planned: contextHtml.includes('Prochain'), grazing: Boolean(grazingHtml)};
  const state = etat && !known[etat.key]
    ? `<p class="map-sheet-state" data-etat="${esc(etat.key)}"><span class="map-sheet-state-dot" style="background:${esc(etat.color)}" aria-hidden="true"></span><span><strong>${esc(etat.label)}</strong>${etatDetail ? ` · ${esc(etatDetail)}` : ''}</span></p>`
    : '';
  return `<div class="map-sheet-head"><span class="map-sheet-swatch" style="background:${esc(swatchColor)}" aria-hidden="true"></span><div><h2>${esc(parcel?.nom)}</h2><p>${esc(subline)}</p>${ndviLine}</div><div class="map-sheet-tools">${favoriteHtml}<button class="map-sheet-close" type="button" data-action="close-map-parcel-sheet" aria-label="Fermer la fiche de la carte">${closeIcon}</button></div></div>${state}${grazingHtml}<div class="map-sheet-context">${contextHtml}</div>${hereHtml}<div class="map-sheet-actions"><button class="button primary" data-action="new-work" data-parcel-id="${id}">Ajouter un travail</button><button class="button secondary" data-action="open-parcel" data-id="${id}">Ouvrir la fiche</button><button class="button secondary icon-only" data-action="route-parcel" data-id="${id}" aria-label="Itinéraire" title="Itinéraire">${routeIcon}</button></div>`;
}
