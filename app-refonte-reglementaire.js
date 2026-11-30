// Accroche de la refonte, appli Réglementaire (passe 2, socle). Contrat : voir app-refonte.js.
// homeHtml : accueil maquette (reglementaire.png) quand le ctx fournit appTools / appAlerts (hook app.js, voir
// fragments-applis-p2/reglementaire/HOOKS.md). Sans ces fonctions, renvoie null : le rendu actuel reste affiché.
import {icon} from './ui.js';
import {escapeHtml as e} from './utils.js';
import {regulatoryHomeHtml} from './reglementaire-refonte-space.js';

export function homeHtml(ctx) {
  if (typeof ctx.appTools !== 'function' || typeof ctx.appAlerts !== 'function') return null;
  const info = ctx.currentApp || {};
  const tools = ctx.appTools('reglementaire') || [];
  const alerts = ctx.appAlerts('reglementaire') || [];
  const otherApps = Array.isArray(ctx.otherApps) ? ctx.otherApps : [];
  const hero = `<header class="app-space-hero reg-hero" style="--app-color:${e(info.color || '')}">`
    + `<span class="app-space-icon" aria-hidden="true">${icon(info.icon || 'shield', {size: 30})}</span>`
    + `<div><h1 id="app-space-title" class="page-title">${e(info.title || 'Réglementaire')}</h1><p class="lead">${e(info.desc || '')}</p></div></header>`;
  return hero + regulatoryHomeHtml({tools, alerts, otherApps, icon});
}

// Actions propres à Réglementaire : {nomAction: (el, ctx) => …}. Vide tant que l'appli n'en a pas.
export const actions = {};
