import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANS, COMPARISON, ANNUAL_MONTHS_PAID, planPrice, formatPrice, priceNote, ctaLabel, addMonths, declareSubscription, isSubscription,
  subscriptionStatus, needsTrialReminder, bubbleFor, subscriptionSummary, trialTerms, canCancelTrial, cancelTrial, PAYMENT_READY, REASSURANCE} from './pricing.js';
import {pricingBodyHtml, buttonLabel, createPricingUI} from './pricing-ui.js';

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const DAY = 86400000;

test('trois forfaits payants, celui du milieu mis en avant', () => {
  assert.deepEqual(PLANS.map(p => [p.id, p.name, p.monthly, p.users]), [['solo', 'Solo', 12, 1], ['team', 'Équipe', 29, 5], ['pro', 'ETA', 59, Infinity]]);
  assert.equal(PLANS.filter(p => p.popular).length, 1);
  assert.equal(PLANS[1].popular, true);
  for (const row of COMPARISON) assert.equal(row.length, 1 + PLANS.length, row[0]);
});

test('annuel : 10 mois payés sur 12, économie affichée', () => {
  const team = PLANS.find(p => p.id === 'team');
  assert.equal(ANNUAL_MONTHS_PAID, 10);
  assert.deepEqual(planPrice(team, 'monthly'), {perMonth: 29, perYear: 348, billed: 29, savingsPerYear: 0});
  assert.deepEqual(planPrice(team, 'annual'), {perMonth: 24.17, perYear: 290, billed: 290, savingsPerYear: 58});
  assert.equal(formatPrice(24.17), '24,17 €');
  assert.match(priceNote(team, 'annual'), /290 € payés une fois par an · 58 € économisés/);
  assert.match(priceNote(team, 'monthly'), /après l’essai/);
});

test('mois de calendrier : fin de mois ramenée au dernier jour', () => {
  assert.equal(new Date(addMonths(at(2026, 11, 30), 3)).getDate(), 28); // 30 novembre + 3 mois = 28 février 2027
  assert.equal(new Date(addMonths(at(2026, 12, 8), 3)).getMonth(), 2); // mars
  assert.equal(new Date(addMonths(at(2026, 12, 8), 12)).getFullYear(), 2027);
});

test('déclaration : essai de 3 mois, engagement d’un an, dates gardées au changement de forfait', () => {
  const now = at(2026, 12, 8);
  const sub = declareSubscription('team', 'monthly', {now, uid: 'u1'});
  assert.ok(isSubscription(sub));
  assert.equal(sub.trialEndsAt, at(2027, 3, 8));
  assert.equal(sub.commitmentEndsAt, at(2027, 12, 8));
  assert.equal(sub.declaredBy, 'u1');
  const later = declareSubscription('pro', 'annual', {now: now + 10 * DAY, previous: sub});
  assert.equal(later.plan, 'pro');
  assert.equal(later.cycle, 'annual');
  assert.equal(later.trialEndsAt, sub.trialEndsAt);
  assert.equal(later.commitmentEndsAt, sub.commitmentEndsAt);
  assert.throws(() => declareSubscription('free'), /inconnu/);
  assert.equal(isSubscription({...sub, plan: 'free'}), false);
  assert.equal(isSubscription({...sub, trialEndsAt: sub.startedAt}), false);
});

test('état : essai, rappel dans les 7 derniers jours, abonnement après l’essai, trop d’utilisateurs', () => {
  const sub = declareSubscription('solo', 'monthly', {now: at(2026, 12, 8)});
  assert.equal(subscriptionStatus(null).state, 'none');
  const early = subscriptionStatus(sub, {now: at(2027, 1, 1)});
  assert.equal(early.state, 'trial');
  assert.equal(early.reminder, false);
  const week = subscriptionStatus(sub, {now: at(2027, 3, 1)});
  assert.deepEqual([week.state, week.daysLeft, week.reminder], ['trial', 7, true]);
  assert.equal(subscriptionStatus(sub, {now: at(2027, 3, 8, 9)}).daysLeft, 0);
  assert.equal(subscriptionStatus(sub, {now: at(2027, 3, 9)}).state, 'active');
  const crowded = subscriptionStatus(sub, {now: at(2027, 1, 1), members: 3});
  assert.equal(crowded.overLimit, true);
  assert.equal(crowded.upgrade.id, 'team');
  assert.equal(subscriptionStatus({...sub, plan: 'team'}, {members: 8}).upgrade.id, 'pro');
});

test('rappel de fin d’essai : une seule fois par essai', () => {
  const sub = declareSubscription('team', 'monthly', {now: at(2026, 12, 8)});
  assert.equal(needsTrialReminder(sub, undefined, {now: at(2027, 2, 20)}), false);
  assert.equal(needsTrialReminder(sub, undefined, {now: at(2027, 3, 2)}), true);
  assert.equal(needsTrialReminder(sub, sub.trialEndsAt, {now: at(2027, 3, 3)}), false);
});

test('bulle de la pastille : aucun forfait (paiement ouvert), fin d’essai ; masquée 7 jours', () => {
  const sub = declareSubscription('team', 'monthly', {now: at(2026, 12, 8)});
  assert.match(bubbleFor(null, {now: at(2026, 12, 8), paymentReady: true}).text, /3 mois offerts/);
  assert.equal(bubbleFor(null, {now: at(2026, 12, 8), paymentReady: false}), null, 'pas d’essai possible sans paiement');
  assert.equal(bubbleFor(sub, {now: at(2027, 1, 10)}), null);
  assert.equal(bubbleFor(sub, {now: at(2027, 3, 4)}).text, 'Essai : 4 jours restants');
  assert.equal(bubbleFor(sub, {now: at(2027, 3, 8, 9)}).text, 'Essai : dernier jour');
  assert.equal(bubbleFor(sub, {now: at(2027, 4, 1)}), null, 'abonnement en cours');
  assert.equal(bubbleFor(sub, {now: at(2027, 1, 10), members: 6}).text, '6 utilisateurs pour 5');
  assert.equal(bubbleFor(null, {now: at(2026, 12, 10), dismissedAt: at(2026, 12, 8), paymentReady: true}), null);
  assert.ok(bubbleFor(null, {now: at(2026, 12, 16), dismissedAt: at(2026, 12, 8), paymentReady: true}));
  // Masquée avant la dernière semaine d'essai : revient dès que le rappel commence.
  assert.ok(bubbleFor(sub, {now: at(2027, 3, 3), dismissedAt: at(2027, 2, 27)}));
  assert.equal(bubbleFor(sub, {now: at(2027, 3, 4), dismissedAt: at(2027, 3, 3)}), null);
});

test('résumé et récapitulatif datés', () => {
  const now = at(2026, 12, 8);
  assert.match(subscriptionSummary(null), /Aucun forfait/);
  const sub = declareSubscription('team', 'annual', {now});
  assert.equal(subscriptionSummary(sub, {now}), 'Équipe · essai gratuit jusqu’au 8 mars 2027');
  const {lines} = trialTerms('team', 'annual', {now});
  assert.match(lines[0], /Carte bancaire demandée maintenant.*aucun débit aujourd’hui/);
  assert.match(lines[1], /jusqu’au 8 mars 2027/);
  assert.match(lines[2], /Résiliez avant le 8 mars 2027/);
  assert.match(lines[3], /premier débit le 8 mars 2027 : 290\s€ par an.*8 décembre 2027/);
  assert.ok(REASSURANCE.some(text => /carte bancaire demandée/.test(text)));
  assert.ok(!REASSURANCE.some(text => /sans carte/.test(text)));
});

test('résiliation de l’essai : avant la fin seulement, aucun débit, accès gardé jusqu’à la fin', () => {
  const sub = declareSubscription('team', 'monthly', {now: at(2026, 12, 8)});
  assert.equal(canCancelTrial(sub, {now: at(2027, 3, 1)}), true);
  assert.equal(canCancelTrial(sub, {now: at(2027, 3, 9)}), false, 'essai fini : abonnement engagé');
  const canceled = cancelTrial(sub, {now: at(2027, 3, 1)});
  assert.ok(isSubscription(canceled));
  assert.equal(canCancelTrial(canceled, {now: at(2027, 3, 2)}), false);
  assert.throws(() => cancelTrial(canceled, {now: at(2027, 3, 2)}), /déjà résilié/);
  const status = subscriptionStatus(canceled, {now: at(2027, 3, 2)});
  assert.equal(status.state, 'canceled');
  assert.equal(status.reminder, false, 'pas de rappel de débit après résiliation');
  assert.match(subscriptionSummary(canceled, {now: at(2027, 3, 2)}), /essai résilié, aucun débit/);
  assert.equal(subscriptionStatus(canceled, {now: at(2027, 3, 9)}).state, 'none');
  assert.equal(needsTrialReminder(canceled, undefined, {now: at(2027, 3, 2)}), false);
});

test('boutons explicites : jamais « Valider » ni « Choisir » seul', () => {
  const sub = declareSubscription('team', 'monthly', {now: at(2026, 12, 8)});
  assert.equal(ctaLabel(PLANS[1]), 'Essayer Équipe 3 mois');
  assert.equal(buttonLabel(PLANS[1], 'monthly', {current: sub}), 'Votre forfait actuel');
  assert.equal(buttonLabel(PLANS[1], 'annual', {current: sub}), 'Passer au paiement annuel');
  assert.equal(buttonLabel(PLANS[2], 'monthly', {current: sub}), 'Passer à ETA');
  assert.equal(buttonLabel(PLANS[2], 'monthly', {current: sub, canChoose: false}), 'Choisi par le propriétaire');
  const html = pricingBodyHtml('annual', {reason: 'created'});
  assert.equal(PAYMENT_READY, false);
  assert.match(html, /paiement par carte n’est pas encore ouvert/);
  assert.match(html, /Votre exploitation est prête/);
  assert.match(html, /Comparer toutes les fonctions/);
  assert.doesNotMatch(html, />(Valider|OK|Choisir)</);
  assert.match(html, /value="annual" checked/);
  assert.doesNotMatch(html, /Gratuit/);
  const member = pricingBodyHtml('monthly', {canChoose: false, reason: 'joined'});
  assert.match(member, /c’est son propriétaire qui le fait/);
  assert.equal((member.match(/data-pricing-choose="[a-z]+" disabled/g) || []).length, 3);
  const current = pricingBodyHtml('monthly', {current: sub, now: at(2027, 1, 22), members: 6, cloud: true});
  assert.match(current, /aria-valuenow="50"/);
  assert.match(current, /6 utilisateurs sur 5 prévus : le forfait ETA convient mieux/);
  assert.match(current, /premier débit le 8 mars 2027 sauf résiliation/);
  assert.match(current, /data-pricing-cancel>Résilier l’essai avant le 8 mars 2027</);
  assert.doesNotMatch(pricingBodyHtml('monthly', {current: sub, canChoose: false, now: at(2027, 1, 22)}), /data-pricing-cancel/, 'résiliation réservée au propriétaire');
  assert.doesNotMatch(pricingBodyHtml('monthly', {current: sub, now: at(2027, 3, 9)}), /data-pricing-cancel/, 'trop tard après l’essai');
});

// Faux DOM minimal : seulement ce que check() lit (modale ouverte ? en-tête ?).
const fakeDoc = () => ({querySelector: () => null, querySelectorAll: () => []});
function harness(prefs, {cloud = null, paymentReady = true, works = 5} = {}) {
  const calls = {opened: [], toasts: [], saved: []};
  const store = {preferences: {...prefs}, async setPreferences(patch) { Object.assign(this.preferences, patch); calls.saved.push(patch); }};
  const ui = createPricingUI({modal: (title, desc) => calls.opened.push(title), toast: (msg) => calls.toasts.push(msg), store,
    state: () => ({preferences: store.preferences, interventions: Array.from({length: works}, (_, i) => ({id: `w${i}`}))}), paymentReady, getSync: () => cloud, doc: fakeDoc(), now: () => at(2027, 3, 3)});
  return {ui, store, calls};
}

test('check : propose le forfait une fois l’appli utilisée, toujours après une création', async () => {
  const {ui, store, calls} = harness({onboardingComplete: true});
  await ui.check();
  assert.ok(store.preferences.subscriptionOfferAt);
  await ui.check();
  await ui.check({reason: 'created'});
  // open() attend la feuille de style (sans document réel : résolue tout de suite) puis appelle modal.
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(calls.opened, ['Choisissez votre forfait', 'Choisissez votre forfait']);
  const fresh = harness({onboardingComplete: false});
  await fresh.ui.check();
  assert.equal(fresh.calls.opened.length, 0);
});

test('check : aucune offre avant d’avoir rendu service, ni tant que rien ne peut être souscrit', async () => {
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const early = harness({onboardingComplete: true}, {works: 4});
  await early.ui.check(); await settle();
  assert.deepEqual(early.calls.opened, [], 'quatre travaux : trop tôt');
  assert.equal(early.store.preferences.subscriptionOfferAt, undefined, 'l’offre reste à faire');
  const closed = harness({onboardingComplete: true}, {paymentReady: false});
  await closed.ui.check(); await closed.ui.check({reason: 'created'}); await closed.ui.check({reason: 'joined'}); await settle();
  assert.deepEqual(closed.calls.opened, [], 'paiement pas encore ouvert');
  assert.equal(closed.store.preferences.subscriptionOfferAt, undefined);
});

test('check : rappel de fin d’essai une seule fois, recopie du forfait cloud', async () => {
  const sub = declareSubscription('team', 'monthly', {now: at(2026, 12, 8)});
  const local = harness({onboardingComplete: true, subscription: sub});
  await local.ui.check();
  await local.ui.check();
  assert.equal(local.calls.toasts.length, 1);
  assert.match(local.calls.toasts[0], /se termine le 8 mars/);
  const cloud = {status: {connected: true}, workspaceId: 'w1', workspace: {id: 'w1', subscription: sub}, role: 'editor', listMembers: async () => []};
  const member = harness({onboardingComplete: true, subscriptionOfferAt: 1}, {cloud});
  await member.ui.check();
  assert.deepEqual(member.store.preferences.subscription, sub);
  assert.equal(member.calls.toasts.length, 0, 'le rappel est pour le propriétaire');
  // Propriétaire d'une exploitation créée depuis un espace local qui avait un forfait : reporté sur le cloud.
  const pushed = [];
  const owner = {status: {connected: true}, workspaceId: 'w2', workspace: {id: 'w2'}, role: 'owner', listMembers: async () => [{}, {}],
    async setSubscription(s) { pushed.push(s); this.workspace = {...this.workspace, subscription: s}; }};
  const created = harness({onboardingComplete: true, subscription: sub, subscriptionOfferAt: 1, trialRemindedFor: sub.trialEndsAt}, {cloud: owner});
  await created.ui.check();
  assert.deepEqual(pushed, [sub]);
});

test('reprise après résiliation : la carte est redemandée, les dates d’essai restent', () => {
  const sub = cancelTrial(declareSubscription('team', 'monthly', {now: at(2026, 12, 8)}), {now: at(2027, 1, 5)});
  const html = pricingBodyHtml('monthly', {current: sub, now: at(2027, 1, 6)});
  assert.match(html, /essai résilié, rien ne sera débité/);
  assert.match(html, /Essayer Équipe 3 mois/, 'plus de « forfait actuel » après résiliation');
  assert.doesNotMatch(html, /data-pricing-cancel/);
  const again = trialTerms('team', 'monthly', {now: at(2027, 1, 6), previous: sub});
  assert.equal(again.sub.trialEndsAt, sub.trialEndsAt);
  assert.equal(again.sub.canceledAt, undefined);
});
