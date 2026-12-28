// Accueil : carte « à faire » affichée seulement quand il y a quelque chose à faire, avec « Plus tard » (une semaine).
// Même forme que la carte des factures en retard. Servie avec les modules qui s'en servent (registre, semis).
import {html} from './safe-html.js';

const WEEK = 7 * 864e5;
const snoozed = (key, id) => { try { const s = JSON.parse(localStorage.getItem(key) || '{}'); return s.id === id && Date.now() - s.at < WEEK; } catch { return false; } };

/**
 * @param {{boxId: string, key: string, label: string, action: string, card: null|{id: string, title: string, text: string, detail: string, action: string}, data?: Record<string, any>}} options
 * card.id : ce qui a été mis de côté ; un autre id (autre année, autre nombre) refait paraître la carte.
 */
export function renderHomeNotice({boxId, key, label, action, card, data = {}}) {
  const anchor = document.querySelector('[data-home-card="today"]');
  let box = document.getElementById(boxId);
  if (!card || !anchor || snoozed(key, card.id)) { if (box) { box.hidden = true; box.replaceChildren(); } return; }
  if (!box) { box = document.createElement('article'); box.id = boxId; box.className = 'panel bh-home-card home-notice'; box.setAttribute('aria-label', label); }
  box.hidden = false;
  box.innerHTML = String(html`<button type="button" class="bh-home-main" data-action="${action}"><span class="bh-home-text"><strong>${card.title}</strong>
    <small>${card.text}</small><small>${card.detail}</small></span><span class="bh-home-cta">${card.action}</span></button><button type="button"
    class="text-button bh-home-hide" data-notice-later>Plus tard</button>`);
  Object.assign(box.querySelector('.bh-home-main').dataset, data);
  box.querySelector('[data-notice-later]').onclick = () => {
    try { localStorage.setItem(key, JSON.stringify({id: card.id, at: Date.now()})); } catch { /* stockage refusé : la carte reviendra */ }
    box.hidden = true; anchor.querySelector('button')?.focus({preventScroll: true});
  };
  const billing = document.getElementById('home-billing-card'), after = billing?.isConnected ? billing : anchor;
  if (!box.isConnected || (after.nextElementSibling !== box && !box.previousElementSibling?.matches('.home-notice'))) after.after(box);
}
