// 10.46 : écran « Offres et tarifs » (Plus › Compte & application). Chargé à la demande (lazy-modules.js).
// Principes : fonctions principales sur chaque carte, le reste dans un tableau à part ; prix gros et lisibles ;
// offre du milieu mise en avant (couleur d'accent) ; bascule mensuel / annuel avec l'économie affichée ;
// boutons qui disent ce qui se passe ; réassurance juste avant le choix.
import {escapeHtml as e} from './utils.js';
import {loadSheet} from './lazy-styles.js';
import {PLANS, COMPARISON, REASSURANCE, PRICES_PROVISIONAL, ANNUAL_MONTHS_PAID, planPrice, formatPrice, priceNote, ctaLabel} from './pricing.js';

const CHECK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7"/></svg>';

function cell(value) {
  if (value === true) return `<td class="n">${CHECK}<span class="sr-only">Inclus</span></td>`;
  if (value === false) return '<td class="n"><span aria-hidden="true">–</span><span class="sr-only">Non inclus</span></td>';
  return `<td class="n">${e(value)}</td>`;
}

function priceHtml(plan, cycle) {
  const p = planPrice(plan, cycle);
  return `<span class="pricing-amount">${e(formatPrice(p.perMonth))}</span><span class="pricing-period">${p.perMonth ? '/ mois' : ''}</span>`;
}

function cardHtml(plan, cycle) {
  const disabled = plan.id === 'free' || (plan.monthly && PRICES_PROVISIONAL);
  return `<article class="pricing-card${plan.popular ? ' is-popular' : ''}" data-plan="${e(plan.id)}" aria-labelledby="pricing-${e(plan.id)}">
    ${plan.popular ? '<p class="pricing-badge">Recommandé</p>' : ''}
    <h3 id="pricing-${e(plan.id)}" class="pricing-name">${e(plan.name)}</h3>
    <p class="pricing-price" data-price>${priceHtml(plan, cycle)}</p>
    <p class="pricing-note" data-note>${e(priceNote(plan, cycle))}</p>
    <p class="pricing-pitch">${e(plan.pitch)}</p>
    <ul class="pricing-features">${plan.highlights.map(item => `<li>${CHECK}<span>${e(item)}</span></li>`).join('')}</ul>
    <button type="button" class="button ${plan.popular ? 'primary pricing-cta-accent' : 'secondary'} pricing-cta"${disabled ? ' disabled' : ''}>${e(ctaLabel(plan))}</button>
  </article>`;
}

export function pricingBodyHtml(cycle = 'monthly') {
  const savings = planPrice(PLANS.find(p => p.popular), 'annual').savingsPerYear;
  return `<div class="pricing" data-cycle="${e(cycle)}">
    ${PRICES_PROVISIONAL ? '<p class="notice info pricing-provisional">Aperçu : ces offres et ces prix sont provisoires. Rien n’est facturé aujourd’hui et toutes les fonctions restent accessibles.</p>' : ''}
    <fieldset class="pricing-cycle"><legend class="sr-only">Périodicité du paiement</legend>
      <label><input type="radio" name="pricing-cycle" value="monthly"${cycle === 'monthly' ? ' checked' : ''}><span>Mensuel</span></label>
      <label><input type="radio" name="pricing-cycle" value="annual"${cycle === 'annual' ? ' checked' : ''}><span>Annuel <b class="pricing-save">${12 - ANNUAL_MONTHS_PAID} mois offerts</b></span></label>
    </fieldset>
    <p class="pricing-save-line" data-save-line>${cycle === 'annual' ? `Avec l’annuel, l’offre Exploitation vous fait économiser ${e(formatPrice(savings))} par an.` : `Passez à l’annuel : ${12 - ANNUAL_MONTHS_PAID} mois offerts, soit ${e(formatPrice(savings))} économisés par an sur l’offre Exploitation.`}</p>
    <div class="pricing-grid">${PLANS.map(plan => cardHtml(plan, cycle)).join('')}</div>
    <ul class="pricing-reassurance">${REASSURANCE.map(text => `<li>${CHECK}<span>${e(text)}</span></li>`).join('')}</ul>
    <details class="pricing-compare"><summary>Comparer toutes les fonctions</summary>
      <div class="pricing-scroll"><table class="pricing-table"><thead><tr><th scope="col">Fonction</th>${PLANS.map(p => `<th scope="col" class="n">${e(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${COMPARISON.map(([label, ...values]) => `<tr><th scope="row">${e(label)}</th>${values.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
    </details>
  </div>`;
}

export function createPricingUI({modal, doc = globalThis.document} = {}) {
  let cycle = 'monthly';

  // Changement de périodicité : seuls les prix changent, en place, avec un court flou (pas de nouveau rendu).
  function update(root) {
    root.dataset.cycle = cycle;
    for (const card of root.querySelectorAll('[data-plan]')) {
      const plan = PLANS.find(p => p.id === card.dataset.plan);
      const price = card.querySelector('[data-price]');
      price.innerHTML = priceHtml(plan, cycle);
      price.classList.remove('is-swapping'); void price.offsetWidth; price.classList.add('is-swapping');
      card.querySelector('[data-note]').textContent = priceNote(plan, cycle);
    }
    const savings = formatPrice(planPrice(PLANS.find(p => p.popular), 'annual').savingsPerYear);
    root.querySelector('[data-save-line]').textContent = cycle === 'annual'
      ? `Avec l’annuel, l’offre Exploitation vous fait économiser ${savings} par an.`
      : `Passez à l’annuel : ${12 - ANNUAL_MONTHS_PAID} mois offerts, soit ${savings} économisés par an sur l’offre Exploitation.`;
  }

  async function open() {
    await loadSheet('pricing.css');
    modal('Offres et tarifs', 'Choisissez la formule qui correspond à votre exploitation.', pricingBodyHtml(cycle),
      '<button type="button" class="button secondary" data-action="close-modal">Fermer les tarifs</button>', 'large');
    const root = doc.querySelector('.pricing');
    root?.querySelector('.pricing-cycle')?.addEventListener('change', event => {
      if (event.target?.name !== 'pricing-cycle') return;
      cycle = event.target.value === 'annual' ? 'annual' : 'monthly';
      update(root);
    });
  }

  return {open};
}
