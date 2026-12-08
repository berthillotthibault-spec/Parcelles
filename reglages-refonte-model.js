// @ts-check
// Réglages, refonte : modèle pur (sans DOM) de l'accueil des réglages et de la page Affichage.
// L'accueil range les entrées du groupe « Réglages » du menu profil (profile-menu.js) en trois sections
// visibles et un bloc replié « Autres réglages · N repliés ». Chaque entrée garde son action (data-action).
import {escapeHtml} from './utils.js';
import {THEMES} from './theme.js';

/** Sections visibles de l'accueil, dans l'ordre. `ids` : actions du groupe « Réglages » (profile-menu.js). */
export const SETTINGS_HUB_SECTIONS = [
  {id: 'account', title: 'Compte et équipe', ids: ['network', 'open-account', 'open-team-roles']},
  {id: 'data', title: 'Données et diagnostic', ids: ['open-data-center', 'open-advanced-tools']},
  {id: 'preferences', title: 'Préférences', ids: ['open-settings', 'personalize']}
];

/** Libellés propres à l'accueil (l'action reste la même). */
export const SETTINGS_HUB_LABELS = {
  'open-settings': ['Affichage', 'Style visuel, thème et confort'],
  'personalize': ['Personnaliser', 'Accueil, raccourcis et activités']
};

/** Styles visuels : valeur stockée et libellés (Terroir épuré + d'abord). */
export const VISUAL_STYLES = [
  {value: 'terroir', title: 'Terroir épuré +', sub: 'Clair, crème et vert'},
  {value: 'champ', title: 'Plein champ', sub: 'Sombre, contrastes francs'},
  {value: 'epure', title: 'Épuré', sub: 'Blanc, noir et une touche de couleur'}
];
const knownStyle = value => VISUAL_STYLES.some(style => style.value === value) ? value : 'terroir';

/**
 * Entrées du groupe « Réglages » rangées dans l'accueil. Toute entrée non listée en section tombe dans le bloc replié,
 * donc aucune action n'est perdue.
 * @param {Array<{id: string, title: string, desc: string, action?: string, view?: string, icon: string}>} items
 *   entrées du groupe « Réglages » (buildProfileMenu)
 * @param {{values?: Record<string, string>}} [options] valeur courante affichée à droite (par action)
 */
export function settingsHubModel(items, {values = {}} = {}) {
  // Clé par entrée (id), pas par action : « Mode gants » et « Personnaliser » partagent l'action personalize.
  const byId = new Map();
  for (const item of items) byId.set(item.id, item);
  const used = new Set();
  const sections = SETTINGS_HUB_SECTIONS.map(section => {
    const rows = [];
    for (const id of section.ids) {
      const item = byId.get(id);
      if (!item || used.has(id)) continue;
      used.add(id);
      const action = item.action || item.id;
      const [title, desc] = SETTINGS_HUB_LABELS[id] || [item.title, item.desc];
      rows.push({action, title, desc, icon: item.icon, value: values[action] || ''});
    }
    return {id: section.id, title: section.title, rows};
  }).filter(section => section.rows.length);
  const folded = [];
  for (const item of items) {
    if (used.has(item.id)) continue;
    used.add(item.id);
    folded.push({action: item.action || item.id, title: item.title, desc: item.desc, icon: item.icon});
  }
  return {sections, folded};
}

/** Titre du bloc replié : « Autres réglages · N repliés ». @param {number} count */
export function foldedTitle(count) {
  return `Autres réglages · ${count} replié${count > 1 ? 's' : ''}`;
}

/**
 * HTML de l'accueil des réglages. Hauteur de ligne 56 px (CSS dans fragments reglages/a.css et b.css).
 * Les boutons portent data-action ; le clic est traité par le gestionnaire délégué de l'appli.
 * @param {ReturnType<typeof settingsHubModel>} model
 */
export function settingsHubHtml(model) {
  const row = r => `<button type="button" class="settings-hub-row" data-action="${escapeHtml(r.action)}">` +
    `<span class="settings-hub-text"><strong>${escapeHtml(r.title)}</strong>${r.desc ? `<small>${escapeHtml(r.desc)}</small>` : ''}</span>` +
    `${r.value ? `<span class="settings-hub-value">${escapeHtml(r.value)}</span>` : ''}` +
    `<svg class="settings-hub-chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`;
  const sections = model.sections.map(section =>
    `<section class="settings-hub-section" aria-labelledby="hub-${section.id}"><h3 id="hub-${section.id}" class="settings-hub-title">${escapeHtml(section.title)}</h3>` +
    `${section.rows.map(row).join('')}</section>`).join('');
  const folded = model.folded.length
    ? `<details class="settings-hub-folded"><summary><span>${escapeHtml(foldedTitle(model.folded.length))}</span></summary>` +
      `<div class="settings-hub-folded-list">${model.folded.map(row).join('')}</div></details>`
    : '';
  return `<div class="settings-hub">${sections}${folded}</div>`;
}

/**
 * Cartes « Style visuel » : Terroir épuré + d'abord, puis Plein champ et Épuré.
 * @param {string} visualStyle valeur enregistrée ('terroir' par défaut, 'champ', 'epure')
 */
export function styleChoices(visualStyle) {
  const current = knownStyle(visualStyle);
  return VISUAL_STYLES.map(style => ({...style, checked: style.value === current}));
}

/**
 * Choix de thème selon le style : en Plein champ (toujours sombre), Auto et Clair sont grisés ; Sombre et Cabine de nuit restent actifs.
 * @param {string} visualStyle
 * @param {string} theme thème enregistré
 */
export function themeOptions(visualStyle, theme) {
  const champ = visualStyle === 'champ';
  return THEMES.map(option => ({
    id: option.id,
    label: option.label,
    disabled: champ && !['dark', 'night'].includes(option.id),
    selected: (theme || 'system') === option.id
  }));
}

/**
 * Ligne de confort « Grands boutons et texte plus lisible » : réglage distinct du style, réglé dans Personnaliser.
 * @param {boolean} pleinChamp
 */
export function comfortLine(pleinChamp) {
  return {
    label: 'Grands boutons et texte plus lisible',
    state: pleinChamp === true ? 'Activé' : 'Désactivé',
    note: 'Réglé dans Personnaliser. Le style visuel ne change pas ce réglage.'
  };
}

/** Libellé court du style courant, affiché à droite de la ligne « Affichage » de l'accueil. @param {string} visualStyle */
export function styleLabel(visualStyle) {
  return (VISUAL_STYLES.find(style => style.value === knownStyle(visualStyle)) || VISUAL_STYLES[0]).title;
}
