// Refonte « Matériel » (maquette materiel.png) : rendu HTML de l’accueil Matériel et de la liste Engins (page entière).
// Fonction pure : renvoie des chaînes. `icon` (ui.js) et `esc` sont injectés ; à défaut, rien d’illustré et pas d’échappement.
// Actions (data-action) : existantes (farm-actions.js) pour les outils, les entretiens, les pannes et les étiquettes ;
// `materiel-engins` et `materiel-filter` ouvrent la liste Engins en page entière (app-refonte-materiel.js).
import {EQUIPMENT_FILTERS, MATERIEL_TOOLS, filterRows, heroRow} from './materiel-refonte-model.js';

const plain = s => String(s ?? '');
const noIcon = () => '';
const fr = (n, max = 2) => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: max, minimumGroupingDigits: 1}).format(Number(n) || 0);

// Liste Engins (page) : actions en tête, filtres, une ligne par engin, « Étiquettes QR / NFC » en pied.
// Style A : boutons côte à côte (48 px) ; style B : pleine largeur (56 px) et lignes de 80 px (CSS).
export function renderEnginsHtml({rows = [], counts = {tous: 0, due: 0, panne: 0}, filter = 'tous', qrCount = 0, esc = plain, icon = noIcon} = {}) {
  const shown = filterRows(rows, filter);
  const chips = EQUIPMENT_FILTERS.map(([key, label]) => {
    const n = counts[key];
    const active = key === filter;
    return `<button type="button" class="chip mat-chip${active ? ' is-active' : ''}" data-action="materiel-filter" data-filter="${key}" aria-pressed="${active}">${esc(label)} · ${esc(n)}</button>`;
  }).join('');
  const list = shown.length
    ? shown.map(r => `<div class="list-row equipment-row mat-row"><button type="button" class="row-main" data-action="open-equipment-detail" data-id="${esc(r.id)}" aria-label="Ouvrir la fiche : ${esc(r.nom)}"><strong>${esc(r.nom)}</strong><small>${esc(r.parts.join(' · ') || 'Touchez pour noter un entretien')}</small></button><span class="mat-pill mat-pill-${esc(r.status.key)}${r.status.tone ? ' ' + esc(r.status.tone) : ''}">${esc(r.status.label)}</span><span class="mat-chevron" aria-hidden="true">›</span></div>`).join('')
    : '<div class="empty-state">Aucun engin dans ce filtre.</div>';
  return `<div class="mat-engins">`
    + `<div class="mat-actions"><button type="button" class="button primary mat-cta" data-action="new-equipment">${icon('plus', {size: 20})}<span>Nouveau matériel</span></button><button type="button" class="button secondary mat-cta" data-action="report-breakdown">${icon('alert', {size: 20})}<span>Signaler une panne</span></button></div>`
    + `<div class="mat-chips" role="group" aria-label="Filtrer les engins">${chips}</div>`
    + `<div class="stack-list mat-list">${list}</div>`
    + `<button type="button" class="mat-qr-row" data-action="print-qr-labels"><span class="mat-qr-label">${icon('locate', {size: 20})}<span>Étiquettes QR / NFC · ${esc(qrCount)}</span></span><span class="mat-chevron" aria-hidden="true">›</span></button>`
    + `</div>`;
}

// Accueil Matériel (page d’accueil de l’appli) : tuile « Maintenant » (entretien le plus urgent), consommation, outils.
// style 'terroir' : carte unique, consommation en ligne, outils visibles ; style 'champ' : tuiles, grand chiffre, outils repliés.
export function renderMaterielHubHtml({rows = [], consumption = null, style = 'terroir', esc = plain, icon = noIcon} = {}) {
  const champ = style === 'champ';
  const hero = heroRow(rows);
  const heroBody = hero
    ? `${champ ? '<p class="mat-kicker mat-now-kicker">Maintenant</p>' : ''}`
      + `<h3 id="mat-now-title" class="mat-now-title">${icon(hero.status.key === 'panne' ? 'alert' : 'alert', {size: 22})}<span>${esc(hero.status.key === 'panne' ? 'Panne' : 'Entretien dû')} · ${esc(hero.nom)}</span></h3>`
      + (champ ? `<p class="mat-now-big">${esc(hero.meter === null ? '—' : fr(hero.meter))} <span>h</span></p>` : '')
      + `<p class="mat-now-meta">${hero.meter === null ? 'compteur non renseigné' : `${esc(fr(hero.meter))} h${hero.remaining === null ? '' : `, entretien prévu à ${esc(fr(hero.meter + hero.remaining))} h`}`}</p>`
      + `<div class="mat-now-actions"><button type="button" class="button primary mat-cta" data-action="new-maintenance" data-id="${esc(hero.id)}" data-return="list">Nouvel entretien</button><button type="button" class="button secondary mat-cta" data-action="open-equipment-detail" data-id="${esc(hero.id)}">Fiche</button></div>`
    : '<p class="mat-now-meta">Aucun entretien à faire.</p>';
  const heroHtml = `<section class="mat-now${hero ? '' : ' is-empty'}" aria-labelledby="mat-now-title">${heroBody}`
    + (!champ && consumption ? consumptionLine(consumption, esc, icon, fr) : '')
    + `</section>`;
  const conso = champ && consumption
    ? `<section class="mat-conso" aria-labelledby="mat-conso-title"><p class="mat-kicker" id="mat-conso-title">Consommation</p><p class="mat-conso-big">${esc(fr(consumption.lph, 1))} <span>l/h</span></p>`
      + `<p class="mat-conso-meta">${esc(consumption.nom)} : ${esc(fr(consumption.lph, 1))} l/h au dernier plein${consumption.reference ? `, contre ${esc(fr(consumption.reference, 1))} l/h de moyenne` : ''}</p></section>`
    : '';
  const tools = MATERIEL_TOOLS.map(t => `<li><button type="button" class="mat-tool" data-action="${esc(t.action)}">${icon(t.icon, {size: 20})}<span class="mat-tool-text"><strong>${esc(t.label)}</strong><small>${esc(t.hint)}</small></span><span class="mat-chevron" aria-hidden="true">›</span></button></li>`).join('');
  const toolsBlock = champ
    ? `<details class="mat-tools"><summary><span class="mat-tools-title">Outils · ${MATERIEL_TOOLS.length}</span><small>${esc(MATERIEL_TOOLS.map(t => t.label).join(' · '))}</small></summary><ul class="mat-tool-list">${tools}</ul></details>`
    : `<section class="mat-tools-open" aria-labelledby="mat-tools-title"><h3 id="mat-tools-title" class="mat-section-title">Outils</h3><ul class="mat-tool-list">${tools}</ul></section>`;
  return `<div class="mat-hub mat-style-${champ ? 'champ' : 'terroir'}">`
    + `<header class="mat-head"><p class="mat-kicker">Mon exploitation</p><h2 class="mat-title">Matériel</h2><p class="mat-sub">Engins, carburant, coûts et missions</p></header>`
    + heroHtml + conso + toolsBlock
    + `</div>`;
}

// Ligne « consommation » (style A), dans la carte « Maintenant ».
function consumptionLine(c, esc, icon, fr) {
  const drift = typeof c.drift === 'number' ? `, ${c.drift > 0 ? '+' : ''}${fr(c.drift, 0)} % par rapport à sa moyenne${c.reference ? ` (${fr(c.reference, 1)} l/h)` : ''}` : (c.reference ? `, contre ${fr(c.reference, 1)} l/h de moyenne` : '');
  return `<p class="mat-conso-line${c.alert ? ' is-alert' : ''}">${icon('package', {size: 18})}<span>${esc(c.nom)} : ${esc(fr(c.lph, 1))} l/h au dernier plein${drift}</span></p>`;
}
