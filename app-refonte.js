// Points d'accroche de la refonte des applis (passe 2, socle). Logique sans DOM : les modules app-refonte-<cle>.js
// sont importés ici, et apps-ui.js (accueil d'une appli) et le délégué de clics d'app.js s'y branchent.
//
// Contrat (chaque app-refonte-<cle>.js) :
//   export function homeHtml(ctx) → chaîne HTML qui REMPLACE le corps de l'accueil de l'appli (la barre d'onglets
//                                    propre à l'appli reste), ou null : rendu actuel inchangé.
//   export const actions = {nomAction: (el, ctx) => …} : appelée par le délégué quand data-action = nomAction, seulement si
//                                    l'action n'est gérée nulle part ailleurs (les actions existantes gardent la priorité).
// ctx (fourni par app.js, voir refonteCtx) : state(), store, modal(titre, description, corps, pied, taille, {back}),
//   closeModal(), toast(message, type, action?, options?), escapeHtml(), formatNumber(), localDate(), style()
//   ('terroir' | 'champ'), rerender(), openApp(cle, vue?).
// Ouvrir une page entière : modal(titre, description, corpsHtml, pieddeHtml, 'page', {back: 'Troupeau'}).
import * as troupeau from './app-refonte-troupeau.js';
import * as facturation from './app-refonte-facturation.js';
import * as materiel from './app-refonte-materiel.js';
import * as gestion from './app-refonte-gestion.js';
import * as reglementaire from './app-refonte-reglementaire.js';
import * as tp from './app-refonte-tp.js';
import * as reglages from './app-refonte-reglages.js';

/** Appli (id de apps.js) → module d'accroche. */
const MODULES = Object.freeze({troupeau, facturation, materiel, gestion, reglementaire, tp, reglages});

/** Table des actions de tous les modules (les noms doivent être uniques). */
const ACTIONS = Object.freeze(Object.assign({}, ...Object.values(MODULES).map(m => m.actions || {})));

/**
 * @param {() => object} getCtx construit le contexte au moment de l'appel (état à jour)
 * @returns {{homeHtml(appId: string): string|null, action(name: string): ((el: Element) => void)|null}}
 */
export function refonteHooks(getCtx) {
  return {
    homeHtml(appId) {
      const home = MODULES[appId]?.homeHtml;
      if (typeof home !== 'function') return null;
      const out = home(getCtx());
      return typeof out === 'string' ? out : null;
    },
    action(name) {
      const fn = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
      return fn ? el => fn(el, getCtx()) : null;
    },
  };
}

export const REFONTE_APP_IDS = Object.freeze(Object.keys(MODULES));
