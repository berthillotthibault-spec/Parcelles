// Refonte « Réglementaire » : accueil de l'appli, outils rangés en trois groupes (maquette reglementaire.png).
// Aucun outil n'est retiré : un outil inconnu des groupes tombe dans « Autres outils ».
import {escapeHtml as e} from './utils.js';

export const REGULATORY_TOOL_GROUPS = [
  {id: 'pac', label: 'PAC et parcelles', actions: ['open-pac', 'open-telepac-import', 'open-parcel-check']},
  {id: 'phyto', label: 'Phyto et azote', actions: ['open-phyto-register', 'open-phyto-catalog', 'open-nitrogen', 'open-covers']},
  {id: 'controls', label: 'Contrôles et registres', actions: ['open-traceability', 'open-compliance', 'open-green-indicators', 'open-regulated-ops', 'open-duer']},
];

/** tools : tuples [titre, description, action, icône] (comme appTools). Renvoie les groupes non vides, dans l'ordre. */
export function groupRegulatoryTools(tools = []) {
  const placed = new Set();
  const groups = REGULATORY_TOOL_GROUPS.map(group => {
    const items = tools.filter(tool => group.actions.includes(tool[2]));
    items.forEach(tool => placed.add(tool));
    return {id: group.id, label: group.label, tools: items};
  });
  const rest = tools.filter(tool => !placed.has(tool));
  if (rest.length) groups.push({id: 'other', label: 'Autres outils', tools: rest});
  return groups.filter(group => group.tools.length);
}

/** HTML des groupes. icon(name, {size}) fournit le SVG (fonction de l'appelant, pour rester pur). */
export function regulatoryToolsHtml(tools = [], icon = () => '') {
  return `<div class="reg-tool-groups">${groupRegulatoryTools(tools).map(group => `<section class="reg-tool-group" aria-labelledby="reg-tool-group-${group.id}">`
    + `<h3 id="reg-tool-group-${group.id}" class="reg-tool-group-title">${e(group.label)}<span class="reg-tool-group-count">${group.tools.length}</span></h3>`
    + `<div class="menu-list">${group.tools.map(([title, desc, action, ico]) => `<button class="menu-row" data-action="${e(action)}"><span>${icon(ico, {size: 19})}</span><span><strong>${e(title)}</strong><small>${e(desc)}</small></span><b aria-hidden="true">›</b></button>`).join('')}</div>`
    + `</section>`).join('')}</div>`;
}

// Accueil maquette (reglementaire.png) : « À surveiller » (alertes), trois tuiles d'outils avec compteurs, « Autres applis » en pastilles.
// Données fournies par l'appelant (app-refonte-reglementaire.js) : tools (tuples comme appTools), alerts (lignes comme appAlerts),
// otherApps [{id, title}]. Aucun outil n'est retiré : les outils hors groupes tombent dans une tuile « Autres outils ».
export const REGULATORY_TILE_LABELS = Object.freeze({pac: 'PAC et parcellaire', phyto: 'Phyto et azote', controls: 'Contrôles et suivi', other: 'Autres outils'});

export function regulatoryHomeHtml({tools = [], alerts = [], otherApps = [], icon = () => ''} = {}) {
  const groups = groupRegulatoryTools(tools);
  const toolRow = ([title, desc, action, ico]) => `<button class="menu-row" data-action="${e(action)}"><span>${icon(ico, {size: 19})}</span><span><strong>${e(title)}</strong><small>${e(desc)}</small></span><b aria-hidden="true">›</b></button>`;
  const alertRow = n => `<button class="menu-row app-watch-row is-${e(n.level || 'info')}" data-action="notification-open" data-entity="${e(n.entity || '')}" data-id="${e(n.entityId || '')}"><span>${icon(n.level === 'info' ? 'bell' : 'alert', {size: 19})}</span><span><strong>${e(n.title || '')}</strong><small>${e(n.message || '')}</small></span><b aria-hidden="true">›</b></button>`;
  const watch = alerts.length
    ? `<div class="menu-list app-watch">${alerts.map(alertRow).join('')}</div>`
    : `<p class="app-watch-calm">${icon('check', {size: 18})}<span>Rien à signaler.</span></p>`;
  const tiles = groups.map(group => `<section class="reg-tile" aria-labelledby="reg-tile-${group.id}">`
    + `<h3 id="reg-tile-${group.id}" class="reg-tile-title">${e(REGULATORY_TILE_LABELS[group.id] || group.label)}</h3>`
    + `<p class="reg-tile-count"><span>${group.tools.length}</span> outil${group.tools.length > 1 ? 's' : ''}</p>`
    + `<div class="reg-tile-actions">${group.tools.map(([title, , action]) => `<button class="reg-tile-link" data-action="${e(action)}">${e(title)}</button>`).join('')}</div>`
    + `</section>`).join('');
  const others = otherApps.length
    ? `<div class="reg-app-pills">${otherApps.map(a => `<button class="reg-app-pill" data-action="switch-app" data-app="${e(a.id)}">${e(a.title)}</button>`).join('')}</div>`
    : '';
  return `<section class="app-space-section" aria-labelledby="app-space-watch-title"><h2 id="app-space-watch-title" class="section-title">À surveiller</h2>${watch}</section>`
    + `<section class="app-space-section" aria-labelledby="app-space-tools"><h2 id="app-space-tools" class="section-title">Outils · ${tools.length}</h2>`
    + `<div class="reg-tiles">${tiles}</div>`
    + (groups.length ? `<details class="app-more-tools"><summary>Liste complète</summary><div class="reg-tool-groups">${groups.map(group => `<div class="reg-tool-group"><h3 class="reg-tool-group-title">${e(group.label)}<span class="reg-tool-group-count">${group.tools.length}</span></h3><div class="menu-list">${group.tools.map(toolRow).join('')}</div></div>`).join('')}</div></details>` : '')
    + `</section>`
    + `<section class="app-space-section" aria-labelledby="app-space-others"><h2 id="app-space-others" class="section-title">Autres applis</h2>${others}</section>`;
}
