// Refonte « Réglementaire » (maquette reglementaire.png) : registre phytosanitaire en feuille pleine.
// Chaque traitement tient sur trois lignes (date et parcelle, produit et dose, cible ou champ manquant) ;
// la ligne « Règles et indicateurs » reste sous la liste et ouvre les valeurs IFT, ZNT et zones vulnérables.
// Fonctions pures : aucun accès au DOM ni au store.
import {escapeHtml as e, localDate, formatNumber} from './utils.js';

export const REGISTER_RULES_LABEL = 'Règles et indicateurs';
export const REGISTER_RULES_DETAIL = 'IFT · ZNT · zones vulnérables';
export const REGISTER_RULES_COUNT = 3;

/** Ligne du registre réduite à ce qui s'affiche : aucun champ de la ligne d'origine n'est perdu. */
export function registerRowModel(row) {
  const cells = row.cells || {};
  const work = row.work || {};
  const dose = cells.Dose !== undefined && cells.Dose !== '' ? `${typeof cells.Dose === 'number' ? formatNumber(cells.Dose) : cells.Dose} ${cells.Unité || ''}`.trim() : '';
  const product = work.product || work.type || 'Traitement';
  const when = [localDate(work.date), cells.Début].filter(Boolean).join(' · ');
  const parcel = row.parcel?.nom || 'Parcelle inconnue';
  const target = cells.Cible ? `Cible : ${cells.Cible}` : '';
  const derogation = cells.Dérogation ? 'dérogation motivée' : '';
  return {
    workId: work.id || '',
    complete: Boolean(row.complete),
    when,
    parcel,
    product,
    dose,
    line1: [when, parcel].filter(Boolean).join(' · '),
    line2: [product, dose].filter(Boolean).join(' · '),
    line3: [target, derogation].filter(Boolean).join(' · '),
    missing: row.complete ? '' : String(cells.Manquants || '').trim(),
  };
}

/** Une ligne repliée : trois lignes de texte, champs manquants en brique sous la ligne. */
export function registerRowHtml(model) {
  return `<li><button type="button" class="phyto-register-row reg-register-row" data-action="edit-work" data-id="${e(model.workId)}">`
    + `<span class="reg-register-lines"><strong class="reg-register-line1">${e(model.line1)}</strong>`
    + `<small class="reg-register-line2">${e(model.line2)}</small>`
    + (model.line3 ? `<small class="reg-register-line3">${e(model.line3)}</small>` : '')
    + (model.missing ? `<small class="phyto-missing reg-register-missing">Manque : ${e(model.missing)}</small>` : '')
    + `</span><span class="badge ${model.complete ? 'success' : 'warning'}">${model.complete ? 'complet' : 'incomplet'}</span></button></li>`;
}

/** Ligne « Règles et indicateurs · 3 » : fixe sous la liste, ouverte au toucher. */
export function registerRulesRowHtml() {
  return `<button type="button" class="reg-rules-row" data-action="open-regulatory-rules">`
    + `<span class="reg-rules-icon" aria-hidden="true">IFT</span>`
    + `<span class="reg-rules-text"><strong>${e(REGISTER_RULES_LABEL)}</strong><small>${e(REGISTER_RULES_DETAIL)}</small></span>`
    + `<span class="reg-rules-count">${REGISTER_RULES_COUNT}</span><b aria-hidden="true">›</b></button>`;
}

/** Corps de la feuille : campagnes en pilules, avertissement « Indicatif » en ambre, liste, règles. */
export function registerBodyHtml({campaigns = [], current = '', rows = [], disclaimer = ''} = {}) {
  const models = rows.map(registerRowModel);
  const pills = campaigns.map(c => `<button type="button" class="choice-chip reg-campaign-pill ${c === current ? 'is-on' : ''}" aria-pressed="${c === current}" data-phyto-campaign="${e(c)}">${e(c)}</button>`).join('');
  const list = models.map(registerRowHtml).join('') || '<li class="empty-state">Aucun traitement terminé pour cette campagne.</li>';
  return `<div class="phyto-register-view reg-register-view">`
    + `<div class="chip-choices phyto-campaigns reg-campaigns" role="group" aria-label="Campagne">${pills}</div>`
    + `<div class="reg-exports" role="group" aria-label="Autres formats de la campagne"><button type="button" class="button secondary" id="phyto-register-pdf">PDF imprimable</button><button type="button" class="button secondary" id="phyto-register-csv">CSV</button></div>`
    + `<details class="indicative reg-warning"><summary>Indicatif</summary><p>${e(disclaimer)}</p></details>`
    + `<ul class="phyto-register-list reg-register-list">${list}</ul>`
    + registerRulesRowHtml()
    + `</div>`;
}

/** Ligne de titre de la feuille (repris dans la description de la fenêtre). */
export function registerSummary(campaign, rows) {
  const done = rows.filter(r => r.complete).length;
  return `Campagne ${campaign} · ${rows.length} traitement${rows.length > 1 ? 's' : ''} · ${done} complet${done > 1 ? 's' : ''}`;
}
