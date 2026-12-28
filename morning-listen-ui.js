// Accueil du matin (10.68) : « Écouter ma journée », gros bouton en tête, de 5 h à 11 h (textes dans morning-listen.js).
// La lecture elle-même est celle de home-story-ui.js : un seul lecteur, donc un seul bouton « Arrêter ».
import {html} from './safe-html.js';
import {isMorning, morningScript} from './morning-listen.js';

const canSpeak = () => 'speechSynthesis' in globalThis && typeof globalThis.SpeechSynthesisUtterance === 'function';
let bound = false;

export function renderMorningListen({data, weather, cockpit = null, shown = true, onScript = null, now = Date.now()}) {
  const page = document.querySelector('#view-today .today-page');
  let button = document.getElementById('home-listen');
  if (!page || !shown || !canSpeak() || !isMorning(now) || !(data?.parcelles || []).length) { if (button) button.hidden = true; return; }
  const {text, seconds} = morningScript(data, weather, {now, cockpit}), speaking = globalThis.speechSynthesis.speaking;
  onScript?.(text);
  if (!button) {
    button = document.createElement('button');
    button.type = 'button'; button.id = 'home-listen'; button.className = 'home-listen'; button.dataset.story = 'listen';
  }
  button.hidden = false;
  button.setAttribute('aria-pressed', String(speaking));
  button.innerHTML = String(html`<i aria-hidden="true"><svg class="is-idle" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg><svg
    class="is-on" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg></i>
    <span><strong><span class="is-idle">Écouter ma journée</span><span class="is-on">Arrêter la lecture</span></strong><small>Météo et travaux du jour, ${seconds} secondes</small></span>`);
  // Avec les gants, tout est plus grand : l'action du jour reste la première, le bouton se met dessous.
  const head = page.querySelector(':scope > .today-welcome'), after = (data.preferences?.glovesMode === 'on' && page.querySelector('#next-action')) || head;
  if (after && after.nextElementSibling !== button) after.after(button);
  // À onze heures, le bouton s'en va même si rien d'autre ne change à l'écran.
  if (!bound) { bound = true; document.addEventListener('visibilitychange', () => { if (!isMorning(Date.now())) document.getElementById('home-listen')?.setAttribute('hidden', ''); }); }
}
