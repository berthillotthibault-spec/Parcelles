// Phase 3 : « Découverte », présentation de Parcelles au premier lancement (avant la configuration de
// l'exploitation), à revoir depuis Réglages ou l'Aide. Logique pure, testée par test-discovery.mjs.
// Infographies : help-art.js. Préférence : preferences.discoverySeenAt (date ISO de la dernière présentation vue).

export const DISCOVERY_SLIDES = Object.freeze([
  {id: 'bienvenue', art: 'tabs', title: 'Votre exploitation dans la poche',
    text: 'Parcelles, travaux, carte et météo au même endroit. La barre du bas mène à tout ; le bouton « + » ajoute ce que vous venez de faire.'},
  {id: 'saisie', art: 'saisie', title: 'Saisir en trois gestes',
    text: 'Le type de travail, la parcelle proposée d’après votre position, enregistrer. Le reste est facultatif et se complète plus tard.'},
  {id: 'hors-ligne', art: 'offline', title: 'Même sans réseau',
    text: 'Tout est gardé dans le téléphone. Au retour du réseau, l’envoi vers vos autres appareils part tout seul.'},
  {id: 'equipe', art: 'sync', title: 'Toute l’équipe à jour',
    text: 'Avec un compte, associés et salariés voient la même exploitation, chacun avec son rôle. Sans compte, rien ne quitte ce téléphone.'},
  {id: 'applis', art: 'apps', title: 'Des applis pour votre métier',
    text: 'Troupeau, Facturation, Matériel, Gestion, Réglementaire, Marchés, Travaux publics : n’affichez que celles qui vous servent.'},
  {id: 'aide', art: 'entraide', title: 'Jamais seul',
    text: 'L’aide explique chaque écran, la communauté répond aux questions et le support règle les problèmes. Vos idées se proposent dans Suggestions.'}
]);

/** Au premier lancement seulement : ni présentation déjà vue, ni configuration faite, ni parcelle. */
export function shouldShowDiscovery(preferences = {}, {parcelCount = 0, readOnly = false, demo = false} = {}) {
  if (readOnly || demo) return false;
  if (preferences.discoverySeenAt || preferences.onboardingComplete) return false;
  return !(Number(parcelCount) > 0);
}

/** Index suivant ou précédent, borné aux diapositives. */
export function stepTo(index, delta, count = DISCOVERY_SLIDES.length) {
  return Math.min(count - 1, Math.max(0, (Number(index) || 0) + delta));
}

/** Geste de balayage horizontal : -1 (suivant), 1 (précédent) ou 0 (trop court, ou surtout vertical). */
export function swipeDirection(dx, dy, {min = 48} = {}) {
  if (Math.abs(dx) < min || Math.abs(dx) < Math.abs(dy) * 1.2) return 0;
  return dx < 0 ? -1 : 1;
}
