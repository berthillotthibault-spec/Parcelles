// Refonte, appli Réglages (passe 2). Accueil « Mon exploitation » et sections, page entière « Affichage ».
// Contrat : voir app-refonte.js. Modèle pur : reglages-refonte-model.js. Toutes les entrées gardent leur action.
import {escapeHtml} from './utils.js';
import {settingsHubModel, settingsHubHtml, styleLabel, styleChoices, themeOptions, comfortLine} from './reglages-refonte-model.js';

/** Entrées du groupe « Réglages » rangées dans l'accueil (libellés et actions de app.js / profile-menu.js). */
export const HUB_ITEMS = [
  {id: 'open-account', title: 'Compte et synchronisation', desc: 'Compte cloud, exploitations et appareils', action: 'open-account', icon: 'share'},
  {id: 'open-team-roles', title: 'Équipe et autorisations', desc: 'Grades, invitations et qui peut faire quoi', action: 'open-team-roles', icon: 'users'},
  {id: 'open-data-center', title: 'Mes données', desc: 'Import, sauvegardes et corbeille', action: 'open-data-center', icon: 'database'},
  {id: 'open-advanced-tools', title: 'Avancé & diagnostic', desc: 'Plateforme, iPhone et santé de l’application', action: 'open-advanced-tools', icon: 'tools'},
  {id: 'open-settings', title: 'Affichage', desc: 'Style visuel, thème et confort', action: 'reglages-affichage', icon: 'settings'},
  {id: 'personalize', title: 'Personnaliser', desc: 'Accueil, raccourcis et activités', action: 'personalize', icon: 'settings'},
  {id: 'notifications', title: 'Notifications', desc: 'Alertes à surveiller', action: 'open-notifications', icon: 'bell'},
  {id: 'open-assistant', title: 'Assistant IA', desc: 'Analyse locale, actions et voix', action: 'open-assistant', icon: 'sparkles'},
  {id: 'open-automations', title: 'Automatisations', desc: 'Règles Si → Alors', action: 'open-automations', icon: 'automation'},
  {id: 'open-integrations', title: 'Intégrations agricoles', desc: 'GPX, KML, traces machine et météo', action: 'open-integrations', icon: 'tools'},
  {id: 'open-farm', title: 'Pilotage avancé', desc: 'Campagnes, précision, missions et connexions', action: 'open-farm', icon: 'plan'},
  {id: 'new-machine-mission', title: 'Nouvelle mission machine', desc: 'Parcelles, opération, dose · export ISOXML TASKDATA', action: 'new-machine-mission', icon: 'tractor'},
  {id: 'open-telepac-import', title: 'Import telepac', desc: 'ZIP SHP des parcelles déclarées, guidé en 3 étapes', action: 'open-telepac-import', icon: 'files'},
  {id: 'open-regulated-ops', title: 'Opérateurs et échéances', desc: 'Certiphyto, contrôle pulvérisateur, assurances, conseil stratégique', action: 'open-regulated-ops', icon: 'users'},
  {id: 'open-log', title: 'Activité', desc: 'Qui a modifié quoi, quand et sur quel appareil', action: 'open-log', icon: 'history'},
  {id: 'gloves', title: 'Mode gants', desc: 'Boutons encore plus grands · dans Personnaliser', action: 'personalize', icon: 'settings'},
  {id: 'open-pricing', title: 'Offres et tarifs', desc: 'Gratuit, Exploitation ou Groupe', action: 'open-pricing', icon: 'wallet'},
  {id: 'open-privacy', title: 'Confidentialité', desc: 'Ce qui reste, ce qui part et vers qui', action: 'open-privacy', icon: 'account'},
  {id: 'open-app-lock', title: 'Verrouillage', desc: 'Code et Face ID après inactivité', action: 'open-app-lock', icon: 'shield'},
  {id: 'open-help', title: 'Aide', desc: 'Guide rapide et fonctionnement hors connexion', action: 'open-help', icon: 'help'}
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
  const model = settingsHubModel(HUB_ITEMS, {values: {'reglages-affichage': styleLabel(prefs.visualStyle)}});
  return `<div class="reglages-home"><header class="reglages-head"><h1 class="page-title">Réglages</h1>` +
    `<p class="lead">Compte, équipe, données et aide</p></header>${farmCardHtml(state)}${settingsHubHtml(model)}</div>`;
}

const THEME_HINT = 'Le style change seulement l’apparence. Plein champ est toujours sombre : Auto et Clair sont inactifs dans ce style.';

/** Page entière « Affichage » : style en cartes, thème, confort (réglage distinct du style), autres options. */
function openAffichage(ctx) {
  const prefs = ctx.state().preferences || {};
  const cards = styleChoices(prefs.visualStyle).map(style =>
    `<button type="button" class="style-card" data-action="reglages-style" data-value="${style.value}" aria-pressed="${style.checked}">` +
    `<span class="style-card-title">${escapeHtml(style.title)}</span><span class="style-card-sub">${escapeHtml(style.sub)}</span></button>`).join('');
  const themes = themeOptions(prefs.visualStyle, prefs.theme).map(option =>
    `<button type="button" class="theme-choice" data-action="reglages-theme" data-value="${option.id}" aria-pressed="${option.selected}"${option.disabled ? ' disabled' : ''}>${escapeHtml(option.label)}</button>`).join('');
  const comfort = comfortLine(prefs.pleinChamp);
  const more = settingsHubHtml({sections: [{id: 'more', title: 'Autres options', rows: [
    {action: 'personalize', title: 'Mode gants', desc: 'Boutons encore plus grands', icon: 'settings', value: prefs.glovesMode ? 'Activé' : 'Désactivé'},
    {action: 'personalize', title: 'Personnaliser l’accueil', desc: 'Blocs, raccourcis et activités', icon: 'settings', value: ''}
  ]}], folded: []});
  const body = `<div class="reglages-affichage">` +
    `<section class="reglages-block" aria-labelledby="affichage-style"><h2 id="affichage-style" class="reglages-kicker">Style visuel</h2>` +
    `<div class="style-choice-grid">${cards}</div><p class="form-note">${escapeHtml(THEME_HINT)}</p></section>` +
    `<section class="reglages-block" aria-labelledby="affichage-theme"><h2 id="affichage-theme" class="reglages-kicker">Thème</h2>` +
    `<div class="theme-grid">${themes}</div></section>` +
    `<section class="reglages-block" aria-labelledby="affichage-confort"><h2 id="affichage-confort" class="reglages-kicker">Confort</h2>` +
    `<button type="button" class="comfort-row" role="switch" aria-checked="${prefs.pleinChamp === true}" data-action="reglages-confort">` +
    `<span class="comfort-text"><strong>${escapeHtml(comfort.label)}</strong><small>Texte agrandi, boutons plus grands, contraste renforcé</small></span>` +
    `<span class="comfort-switch" aria-hidden="true"></span></button></section>` +
    `<section class="reglages-block" aria-labelledby="affichage-more">${more}</section>` +
    `</div>`;
  ctx.modal('Affichage', 'Style visuel et confort d’utilisation', body, '', 'page', {back: 'Réglages'});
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
  'reglages-style': (el, ctx) => {
    const value = el.dataset.value;
    const champ = value === 'champ';
    const theme = (ctx.state().preferences || {}).theme;
    const patch = {visualStyle: champ || value === 'epure' ? value : 'terroir'};
    // Plein champ est toujours sombre : un thème clair ou automatique passe en sombre.
    if (champ && !['dark', 'night'].includes(theme)) patch.theme = 'dark';
    return savePref(ctx, patch);
  },
  'reglages-theme': (el, ctx) => {
    const prefs = ctx.state().preferences || {};
    const value = el.dataset.value;
    if (prefs.visualStyle === 'champ' && !['dark', 'night'].includes(value)) return undefined;
    return savePref(ctx, {theme: value});
  },
  'reglages-confort': (el, ctx) => savePref(ctx, {pleinChamp: ctx.state().preferences?.pleinChamp !== true})
};
