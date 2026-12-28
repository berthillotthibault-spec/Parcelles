// Refonte, appli Réglages (passe 2). Accueil « Mon exploitation » et sections, page entière « Affichage ».
// Contrat : voir app-refonte.js. Modèle pur : reglages-refonte-model.js. Toutes les entrées gardent leur action.
import {escapeHtml} from './utils.js';
import {settingsHubModel, settingsHubHtml, themeOptions, comfortLine} from './reglages-refonte-model.js';

/** Entrées du groupe « Réglages » rangées dans l'accueil (libellés et actions de app.js / profile-menu.js). */
export const HUB_ITEMS = [
  {id: 'open-account', title: 'Compte et synchronisation', desc: 'Compte cloud, exploitations et appareils', action: 'open-account', icon: 'share'},
  {id: 'open-team-roles', title: 'Équipe et autorisations', desc: 'Grades, invitations et qui peut faire quoi', action: 'open-team-roles', icon: 'users'},
  {id: 'open-data-center', title: 'Mes données', desc: 'Import, sauvegardes et corbeille', action: 'open-data-center', icon: 'database'},
  {id: 'open-advanced-tools', title: 'Avancé & diagnostic', desc: 'Plateforme, iPhone et santé de l’application', action: 'open-advanced-tools', icon: 'tools'},
  {id: 'open-settings', title: 'Affichage', desc: 'Thème et confort', action: 'reglages-affichage', icon: 'settings'},
  {id: 'personalize', title: 'Personnaliser', desc: 'Accueil, raccourcis et activités', action: 'personalize', icon: 'settings'},
  {id: 'notifications', title: 'Notifications', desc: 'Alertes à surveiller', action: 'open-notifications', icon: 'bell'},
  {id: 'open-assistant', title: 'Assistant IA', desc: 'Analyse locale, actions et voix', action: 'open-assistant', icon: 'sparkles'},
  {id: 'open-mcp', title: 'Piloter avec une IA', desc: 'Claude ou un autre assistant, par le protocole MCP', action: 'open-mcp', icon: 'sparkles'},
  {id: 'open-automations', title: 'Automatisations', desc: 'Règles Si → Alors', action: 'open-automations', icon: 'automation'},
  {id: 'open-integrations', title: 'Intégrations agricoles', desc: 'GPX, KML, traces machine et météo', action: 'open-integrations', icon: 'tools'},
  {id: 'open-farm', title: 'Agriculture de précision', desc: 'Campagnes, modulation, missions et connexions', action: 'open-farm', icon: 'plan'},
  {id: 'new-machine-mission', title: 'Nouvelle mission machine', desc: 'Parcelles, opération, dose · export ISOXML TASKDATA', action: 'new-machine-mission', icon: 'tractor'},
  {id: 'open-telepac-import', title: 'Import telepac', desc: 'ZIP SHP des parcelles déclarées, guidé en 3 étapes', action: 'open-telepac-import', icon: 'files'},
  {id: 'open-regulated-ops', title: 'Opérateurs et échéances', desc: 'Certiphyto, contrôle pulvérisateur, assurances, conseil stratégique', action: 'open-regulated-ops', icon: 'users'},
  {id: 'open-log', title: 'Activité', desc: 'Qui a modifié quoi, quand et sur quel appareil', action: 'open-log', icon: 'history'},
  {id: 'gloves', title: 'Mode gants', desc: 'Boutons encore plus grands · dans Personnaliser', action: 'personalize', focus: 'glovesMode', icon: 'settings'},
  {id: 'open-pricing', title: 'Mon forfait', desc: 'Solo, Équipe ou ETA · 3 mois offerts', action: 'open-pricing', icon: 'wallet'},
  {id: 'open-privacy', title: 'Confidentialité', desc: 'Ce qui reste, ce qui part et vers qui', action: 'open-privacy', icon: 'account'},
  {id: 'open-app-lock', title: 'Verrouillage', desc: 'Code et Face ID après inactivité', action: 'open-app-lock', icon: 'shield'},
  {id: 'open-help', title: 'Aide', desc: 'Guides illustrés, questions fréquentes et communauté', action: 'open-help', icon: 'help'},
  {id: 'open-discovery', title: 'Découverte', desc: 'Revoir la présentation de Parcelles', action: 'open-discovery', icon: 'sparkles'},
  {id: 'open-support', title: 'Support', desc: 'Écrire à l’équipe de Parcelles', action: 'open-support', icon: 'message'}
];

/** Carte « Mon exploitation » : nom de l'exploitation et sauvegarde (action existante backup-now). */
function farmCardHtml(state) {
  const farm = state.exploitation || {};
  const place = farm.commune ? ` · ${escapeHtml(farm.commune)}` : '';
  return `<section class="reglages-farm" aria-labelledby="reglages-farm-title"><p class="reglages-eyebrow">Sur cet appareil</p>` +
    `<h2 id="reglages-farm-title" class="reglages-farm-title">Mon exploitation</h2>` +
    `<p class="reglages-farm-sub">${escapeHtml(farm.nom && farm.nom !== 'Mon exploitation' ? farm.nom : 'Nom à renseigner dans Compte')}${place}</p>` +
    `<button type="button" class="reglages-save" data-action="backup-now">Sauvegarder maintenant</button></section>`;
}

/** Accueil des réglages : remplace le corps de l'appli (la barre d'onglets reste). */
export function homeHtml(ctx) {if (typeof ctx?.state !== 'function') return null;
  const state = ctx.state();
  const prefs = state.preferences || {};
  const model = settingsHubModel(HUB_ITEMS, {values: {'reglages-affichage': (themeOptions('epure', prefs.theme).find(option => option.selected) || {label: 'Auto'}).label}});
  return `<div class="reglages-home"><header class="reglages-head"><h1 class="page-title">Réglages</h1>` +
    `<p class="lead">Compte, équipe, données et aide</p></header>${farmCardHtml(state)}${settingsHubHtml(model)}</div>`;
}


/** Page entière « Affichage » : thème (style unique Épuré), confort, autres options. */
function openAffichage(ctx) {
  const prefs = ctx.state().preferences || {};
  const themes = themeOptions(prefs.visualStyle, prefs.theme).map(option =>
    `<button type="button" class="theme-choice" data-action="reglages-theme" data-value="${option.id}" aria-pressed="${option.selected}"${option.disabled ? ' disabled' : ''}>${escapeHtml(option.label)}</button>`).join('');
  const comfort = comfortLine(prefs.pleinChamp);
  const more = settingsHubHtml({sections: [{id: 'more', title: 'Autres options', rows: [
    {action: 'personalize', focus: 'glovesMode', title: 'Mode gants', desc: 'Boutons encore plus grands', icon: 'settings', value: prefs.glovesMode ? 'Activé' : 'Désactivé'},
    {action: 'personalize', title: 'Personnaliser', desc: 'Accueil : blocs, raccourcis et activités', icon: 'settings', value: ''}
  ]}], folded: []});
  const body = `<div class="reglages-affichage">` +
    `<section class="reglages-block" aria-labelledby="affichage-theme"><h2 id="affichage-theme" class="reglages-kicker">Thème</h2>` +
    `<div class="theme-grid">${themes}</div></section>` +
    `<section class="reglages-block" aria-labelledby="affichage-confort"><h2 id="affichage-confort" class="reglages-kicker">Confort</h2>` +
    `<button type="button" class="comfort-row" role="switch" aria-checked="${prefs.pleinChamp === true}" data-action="reglages-confort">` +
    `<span class="comfort-text"><strong>${escapeHtml(comfort.label)}</strong><small>Texte agrandi, boutons plus grands, contraste renforcé</small></span>` +
    `<span class="comfort-switch" aria-hidden="true"></span></button></section>` +
    `<section class="reglages-block" aria-labelledby="affichage-more">${more}</section>` +
    `</div>`;
  ctx.modal('Affichage', 'Thème et confort d’utilisation', body, '', 'page', {back: 'Réglages'});
}

/** Enregistre une préférence puis redessine l'appli et la page Affichage. */
function savePref(ctx, patch) {
  return Promise.resolve(ctx.store.setPreferences(patch)).then(() => {
    ctx.rerender();
    openAffichage(ctx);
  });
}

/** Actions propres à Réglages (appelées seulement si l'action n'est gérée nulle part ailleurs). */
export const actions = {
  'reglages-affichage': (el, ctx) => openAffichage(ctx),
  'reglages-theme': (el, ctx) => savePref(ctx, {theme: el.dataset.value, visualStyle: 'epure'}),
  'reglages-confort': (el, ctx) => savePref(ctx, {pleinChamp: ctx.state().preferences?.pleinChamp !== true})
};
