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
  if (type === 'error') return {haptic: field && haptics ? 'error' : null, overlay: false, beep: (field && beep) || sounds ? 'error' : null};
  if (type !== 'success' || !isSaveMessage(message)) return {haptic: null, overlay: false, beep: null};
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

// Contrôles qui sonnent à la bascule : cases à cocher, interrupteurs et boutons radio, jamais un champ texte.
export function isToggleControl(target) {
  const type = String(target?.type || '').toLowerCase();
  return target?.tagName === 'INPUT' && (type === 'checkbox' || type === 'radio') && !target.disabled;
}
