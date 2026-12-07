import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANS, COMPARISON, ANNUAL_MONTHS_PAID, planPrice, formatPrice, priceNote, ctaLabel} from './pricing.js';
import {pricingBodyHtml} from './pricing-ui.js';

test('trois offres, celle du milieu mise en avant', () => {
  assert.deepEqual(PLANS.map(p => p.name), ['Gratuit', 'Exploitation', 'Groupe']);
  assert.equal(PLANS.filter(p => p.popular).length, 1);
  assert.equal(PLANS[1].popular, true);
  for (const row of COMPARISON) assert.equal(row.length, 1 + PLANS.length, row[0]);
});

test('annuel : 10 mois payés sur 12, économie affichée', () => {
  const farm = PLANS.find(p => p.id === 'farm');
  assert.equal(ANNUAL_MONTHS_PAID, 10);
  assert.deepEqual(planPrice(farm, 'monthly'), {perMonth: 12, perYear: 144, billed: 12, savingsPerYear: 0});
  assert.deepEqual(planPrice(farm, 'annual'), {perMonth: 10, perYear: 120, billed: 120, savingsPerYear: 24});
  assert.equal(planPrice(PLANS.find(p => p.id === 'group'), 'annual').perMonth, 24.17);
  assert.equal(formatPrice(24.17), '24,17\u00a0€');
  assert.equal(formatPrice(0), '0\u00a0€');
  assert.match(priceNote(farm, 'annual'), /120\u00a0€ payés une fois par an · 24\u00a0€ économisés/);
  assert.equal(priceNote(PLANS[0], 'annual'), 'Gratuit, sans limite de durée');
});

test('boutons explicites : jamais « Valider » ni « Choisir » seul', () => {
  assert.equal(ctaLabel(PLANS[0]), 'Votre offre actuelle');
  assert.equal(ctaLabel(PLANS[1]), 'Exploitation : disponible bientôt');
  const html = pricingBodyHtml('annual');
  assert.match(html, /provisoires/);
  assert.match(html, /Comparer toutes les fonctions/);
  assert.doesNotMatch(html, />(Valider|OK|Choisir)</);
  assert.match(html, /value="annual" checked/);
});
