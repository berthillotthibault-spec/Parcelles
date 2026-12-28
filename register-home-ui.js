// Accueil : carte « Registre 2027 », seulement quand il reste quelque chose à faire (règles dans register-gaps.js).
// Même forme que la carte des factures en retard. Chargée au repos, pour une ferme qui a noté des traitements.
import {html} from './safe-html.js';
import {registerHome} from './register-gaps.js';

const KEY = 'parcelles:registre-plus-tard', WEEK = 7 * 864e5;
const snoozed = card => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return s.id === `${card.kind}-${card.year}` && Date.now() - s.at < WEEK; } catch { return false; } };

export function renderRegisterHome(state, {today, allowed = true}) {
  const anchor = document.querySelector('[data-home-card="today"]');
  let box = document.getElementById('home-register');
  const card = allowed && anchor ? registerHome(state, {today}) : null;
  if (!card || snoozed(card)) { if (box) { box.hidden = true; box.replaceChildren(); } return; }
  if (!box) { box = document.createElement('article'); box.id = 'home-register'; box.className = 'panel bh-home-card'; box.setAttribute('aria-label', 'Registre phytosanitaire'); }
  box.hidden = false;
  box.innerHTML = String(html`<button type="button" class="bh-home-main" data-action="open-legal-register" data-year="${card.year}"><span class="bh-home-text"><strong>${card.title}</strong>
    <small>${card.text}</small><small>${card.detail}</small></span><span class="bh-home-cta">${card.action}</span></button><button type="button"
    class="text-button bh-home-hide" data-register-later>Plus tard</button>`);
  box.querySelector('[data-register-later]').onclick = () => {
    try { localStorage.setItem(KEY, JSON.stringify({id: `${card.kind}-${card.year}`, at: Date.now()})); } catch { /* stockage refusé : la carte reviendra */ }
    box.hidden = true; anchor.querySelector('button')?.focus({preventScroll: true});
  };
  const billing = document.getElementById('home-billing-card'), after = billing?.isConnected ? billing : anchor;
  if (after.nextElementSibling !== box) after.after(box);
}
