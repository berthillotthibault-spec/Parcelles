// n° 18 : retour « enregistré » perceptible avec des gants et au soleil.
// Logique pure : quand vibrer, afficher la grande coche, biper (option), selon le contexte.

export const SAVED_OVERLAY_MS = 600;
// Messages de confirmation d'un enregistrement (toasts de succès).
const SAVE_WORDS = /(enregistr|ajout|cré[ée]|termin|déplac|mise? au pré|sortie|entrée|pointage|consign|sauvegard|mis à jour|mise à jour)/i;

export function isSaveMessage(message) {
  return SAVE_WORDS.test(String(message || ''));
}

// Contexte terrain : mode terrain ouvert ou réglage « Plein champ ».
// 10.46 : `sounds` = réglage « Sons d’interface » (partout, désactivé par défaut) ; `beep` reste le bip terrain.
export function feedbackPlan({type = 'success', message = '', fieldMode = false, pleinChamp = false, reducedMotion = false, haptics = true, beep = false, sounds = false} = {}) {
  const field = Boolean(fieldMode || pleinChamp);
  // 10.51.1 : une erreur vibre partout (trois temps), une confirmation qui n'enregistre rien (« Copié »…) d'un tic.
  if (type === 'error') return {haptic: haptics ? 'error' : null, overlay: false, beep: (field && beep) || sounds ? 'error' : null};
  if (type !== 'success') return {haptic: null, overlay: false, beep: null};
  if (!isSaveMessage(message)) return {haptic: haptics ? 'tick' : null, overlay: false, beep: null};
  return {
    haptic: haptics ? 'saved' : null,
    // La grande coche n'apparaît qu'en mode terrain ; mouvement réduit : affichée sans animation.
    overlay: Boolean(fieldMode),
    animate: !reducedMotion,
    beep: (field && beep) || sounds ? 'saved' : null
  };
}

// Bip court : aigu pour « enregistré », deux notes graves pour une erreur.
// 10.46 : « toggle », un tic très bref et doux pour un interrupteur ou une case (sons d’interface).
export function beepNotes(kind = 'saved') {
  if (kind === 'toggle') return [{freq: 1320, ms: 28, gain: 0.06, type: 'triangle'}];
  return kind === 'error' ? [{freq: 330, ms: 120}, {freq: 247, ms: 160}] : [{freq: 880, ms: 90}];
}

// 10.51.1 : touchers qui vibrent d'un tic, pour sentir que l'action est prise en compte : bouton principal, « + »,
// onglets, pastilles de choix, actions des fiches de la carte, bulles de l'aide, soutien d'une idée, Découverte.
// Pas sur chaque bouton : un tic partout ne voudrait plus rien dire. Rien sur un contrôle désactivé.
export const TAP_HAPTIC_SELECTOR = '.button.primary,.nav-plus,.nav-item,[role="tab"],.choice-chip,.chip,.filter-chip,.map-popup-actions button,.hc-bubble,.fo-vote,[data-dc],[data-action="finish-work"],[data-action="quick-work"]';
export function tapHaptic(target) {
  const control = target?.closest?.(TAP_HAPTIC_SELECTOR);
  if (!control || control.disabled || control.getAttribute?.('aria-disabled') === 'true') return null;
  return control.classList?.contains('danger') ? null : 'tick';
}

// Contrôles qui sonnent à la bascule : cases à cocher, interrupteurs et boutons radio, jamais un champ texte.
export function isToggleControl(target) {
  const type = String(target?.type || '').toLowerCase();
  return target?.tagName === 'INPUT' && (type === 'checkbox' || type === 'radio') && !target.disabled;
}
