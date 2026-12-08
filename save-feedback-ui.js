// n° 18 : vibration, grande coche verte plein écran (600 ms) et bip optionnel après un enregistrement terrain.
// Réutilise haptic() de motion.js (plugin natif sinon navigator.vibrate ; iOS Safari l'ignore sans effet).
import {haptic} from './motion.js';
import {overlayHost} from './utils.js';
import {SAVED_OVERLAY_MS, beepNotes, feedbackPlan, isToggleControl, tapHaptic} from './save-feedback.js';

const CHECK = '<svg viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7"/></svg>';

export function createSaveFeedbackUI({preferences = () => ({}), native = () => null, fieldMode = () => false}) {
  let audio = null, overlayTimer = null;
  const reduced = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  function beep(kind) {
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Ctx) return;
      audio ||= new Ctx();
      if (audio.state === 'suspended') audio.resume?.();
      let t = audio.currentTime;
      for (const note of beepNotes(kind)) {
        const osc = audio.createOscillator(), gain = audio.createGain();
        osc.frequency.value = note.freq; osc.type = note.type || 'sine';
        gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(note.gain || 0.25, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + note.ms / 1000);
        osc.connect(gain).connect(audio.destination); osc.start(t); osc.stop(t + note.ms / 1000 + 0.02);
        t += note.ms / 1000 + 0.04;
      }
    } catch {}
  }

  function showCheck(animate) {
    let layer = document.getElementById('saved-check');
    if (!layer) {
      layer = document.createElement('div'); layer.id = 'saved-check'; layer.className = 'saved-check';
      layer.setAttribute('role', 'status'); layer.setAttribute('aria-live', 'polite');
      layer.innerHTML = `<span class="saved-check-disc">${CHECK}</span><span class="sr-only">Enregistré</span>`;
    }
    // n° 154 : au-dessus de la fenêtre <dialog> ouverte (couche supérieure), sinon dans la page.
    const host = overlayHost(); if (host && layer.parentNode !== host) host.append(layer);
    layer.classList.toggle('is-static', !animate);
    layer.classList.remove('is-visible'); void layer.offsetWidth; layer.classList.add('is-visible');
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => layer.classList.remove('is-visible'), SAVED_OVERLAY_MS);
  }

  // Appelé par toast() : décide seul s'il faut réagir (contexte terrain, message d'enregistrement).
  function onToast(message, type) {
    const prefs = preferences() || {};
    const plan = feedbackPlan({type, message, fieldMode: fieldMode(), pleinChamp: prefs.pleinChamp === true, reducedMotion: reduced(), haptics: prefs.nativeHaptics !== false, beep: prefs.saveBeep === true, sounds: prefs.uiSounds === true});
    if (plan.haptic) haptic(plan.haptic, {native: native()});
    if (plan.overlay) showCheck(plan.animate);
    if (plan.beep) beep(plan.beep);
    return plan;
  }

  // 10.46 : tic doux à la bascule d’une case ou d’un interrupteur, seulement avec « Sons d’interface ».
  // 10.51.1 : la bascule vibre aussi d'un tic (réglage « Vibration », actif par défaut).
  function onToggle(event) {
    if (!isToggleControl(event?.target)) return false;
    const prefs = preferences() || {};
    if (prefs.nativeHaptics !== false) haptic('tick', {native: native()});
    if (prefs.uiSounds !== true) return false;
    beep('toggle'); return true;
  }

  // 10.51.1 : tic au toucher des contrôles qui engagent une action (tapHaptic), pendant le geste lui-même :
  // c'est la seule fenêtre où l'iPhone accepte le retour haptique.
  function onTap(event) {
    const kind = tapHaptic(event?.target);
    if (!kind || (preferences() || {}).nativeHaptics === false) return null;
    haptic(kind, {native: native()});
    return kind;
  }

  return {onToast, onToggle, onTap, showCheck, beep};
}
