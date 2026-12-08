// Phase 3 : « Découverte », présentation en six écrans (discovery.js). Chargée à la demande (lazy-modules.js) :
// au premier lancement, avant la configuration de l'exploitation (onDone), et depuis Réglages ou l'Aide.
// Suivant / Précédent, balayage horizontal, flèches du clavier ; pastilles de progression ; mouvement réduit respecté.
import {html, raw} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {art} from './help-art.js';
import {DISCOVERY_SLIDES, stepTo, swipeDirection} from './discovery.js';

export function createDiscoveryUI({store, modal, closeModal, doc = globalThis.document} = {}) {
  let index = 0, done = null;

  const slideHtml = (s, i) => html`<section class="dc-slide" id="dc-slide-${s.id}" role="group" aria-roledescription="diapositive"
      aria-label="${i + 1} sur ${DISCOVERY_SLIDES.length} : ${s.title}"${i === index ? '' : raw(' hidden')}>
    <div class="dc-art">${raw(art(s.art))}</div><h3 class="dc-title" tabindex="-1">${s.title}</h3><p class="dc-text">${s.text}</p></section>`;

  /** first : premier lancement (le bouton final enchaîne sur la configuration via onDone). */
  async function open({first = false, onDone = null} = {}) {
    index = 0; done = onDone;
    await loadSheet('help-center.css');
    if (store && !store.tabReadOnly) store.setPreferences({discoverySeenAt: new Date().toISOString()}).catch(() => {});
    const last = DISCOVERY_SLIDES.length - 1;
    modal('Découverte de Parcelles', '', String(html`<div class="dc" data-dc-root aria-roledescription="carrousel" aria-label="Découverte de Parcelles">
        <div class="dc-track">${DISCOVERY_SLIDES.map(slideHtml)}</div>
        <div class="dc-dots" role="tablist" aria-label="Écrans">${DISCOVERY_SLIDES.map((s, i) => html`<button type="button" role="tab" class="dc-dot" data-dc-go="${i}" aria-label="Écran ${i + 1} : ${s.title}" aria-controls="dc-slide-${s.id}" aria-selected="${i === index}"></button>`)}</div>
      </div>`),
    String(html`<button type="button" class="button secondary" data-dc="skip">${first ? 'Passer' : 'Fermer'}</button>
      <button type="button" class="button secondary" data-dc="prev" hidden>Précédent</button>
      <button type="button" class="button primary" data-dc="next" data-last-label="${first ? 'Configurer mon exploitation' : 'C’est parti'}">Suivant</button>`), 'small dc-modal');
    const dialog = doc.querySelector('[data-dc-root]')?.closest('.modal');
    if (!dialog) return;
    dialog.addEventListener('click', event => {
      const go = event.target.closest?.('[data-dc-go]');
      if (go) return show(Number(go.dataset.dcGo), dialog);
      const b = event.target.closest?.('[data-dc]');
      if (!b) return;
      if (b.dataset.dc === 'next') { if (index >= last) finish(); else show(stepTo(index, 1), dialog); }
      else if (b.dataset.dc === 'prev') show(stepTo(index, -1), dialog);
      else if (b.dataset.dc === 'skip') finish();
    });
    dialog.addEventListener('keydown', event => {
      if (event.target.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowRight') { event.preventDefault(); show(stepTo(index, 1), dialog); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); show(stepTo(index, -1), dialog); }
    });
    let start = null;
    const track = dialog.querySelector('.dc-track');
    track?.addEventListener('pointerdown', event => { start = {x: event.clientX, y: event.clientY}; });
    track?.addEventListener('pointerup', event => {
      if (!start) return;
      const dir = swipeDirection(event.clientX - start.x, event.clientY - start.y);
      start = null;
      if (dir) show(stepTo(index, -dir), dialog);
    });
    track?.addEventListener('pointercancel', () => { start = null; });
    show(0, dialog, {focus: false});
  }

  function show(next, dialog, {focus = true} = {}) {
    const previous = index;
    index = stepTo(next, 0);
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    // Entrée de la diapositive du côté d'où l'on vient (Web Animations : pas d'images clés dans la feuille différée).
    dialog.querySelectorAll('.dc-slide').forEach((el, i) => {
      el.hidden = i !== index;
      if (i === index && !reduce && previous !== index) el.animate?.([{opacity: 0, transform: `translateX(${index > previous ? 28 : -28}px)`}, {opacity: 1, transform: 'none'}], {duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)'});
    });
    dialog.querySelectorAll('[data-dc-go]').forEach((dot, i) => dot.setAttribute('aria-selected', String(i === index)));
    const last = index === DISCOVERY_SLIDES.length - 1;
    const forward = dialog.querySelector('[data-dc="next"]'), prev = dialog.querySelector('[data-dc="prev"]');
    if (forward) forward.textContent = last ? forward.dataset.lastLabel : 'Suivant';
    if (prev) prev.hidden = index === 0;
    if (focus) dialog.querySelector(`.dc-slide:not([hidden]) .dc-title`)?.focus({preventScroll: true});
  }

  function finish() {
    const next = done;
    done = null;
    if (typeof next === 'function') next(); else closeModal();
  }

  return {open};
}
