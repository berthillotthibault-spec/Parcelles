// 10.46, refondu en 10.54 (phase 6) : forfaits et essai (logique pure). Prix PROVISOIRES.
// Essai de 3 mois : la carte bancaire est demandée au début (Stripe Checkout, jamais saisie ni stockée par Parcelles),
// aucun débit avant la fin de l'essai, résiliable jusque-là ; sans résiliation, engagement d'un an. Tant que le paiement
// n'est pas branché (PAYMENT_READY), personne ne peut commencer l'essai : le parcours s'affiche, le bouton de carte est désactivé.
// L'écran (pricing-ui.js) montre les fonctions principales par forfait ; le reste va dans le tableau comparatif.

export const PRICES_PROVISIONAL = true;
// Passe à true quand Stripe Checkout (carte seulement) sera branché.
export const PAYMENT_READY = false;
// Formule annuelle : 10 mois payés pour 12.
export const ANNUAL_MONTHS_PAID = 10;
// Essai offert, engagement compté depuis le début de l'essai, rappel avant la fin de l'essai.
export const TRIAL_MONTHS = 3;
export const COMMITMENT_MONTHS = 12;
export const REMINDER_DAYS = 7;
const DAY = 86400000;

export const PLANS = Object.freeze([
  {id: 'solo', name: 'Solo', monthly: 12, users: 1, pitch: 'Pour l’exploitant qui travaille seul, sur tous ses appareils.',
    highlights: ['Parcelles, carte et travaux sans limite', 'Synchronisation sur vos appareils', 'Hors connexion, import PAC, SHP et Excel', 'Export et sauvegardes complètes']},
  {id: 'team', name: 'Équipe', monthly: 29, users: 5, popular: true, pitch: 'Pour travailler à plusieurs sur une exploitation.',
    highlights: ['Tout Solo', 'Jusqu’à 5 utilisateurs', 'Grades, consignes et journal d’activité', 'Devis, factures et relances']},
  {id: 'pro', name: 'ETA', monthly: 59, users: Infinity, pitch: 'Pour les ETA, les CUMA et les très grandes exploitations.',
    highlights: ['Tout Équipe', 'Utilisateurs sans limite', 'Plusieurs exploitations et clients', 'Demandes de vos clients en temps réel', 'Travaux publics et facturation des prestations', 'Assistance prioritaire']}
]);

// Tableau comparatif : [fonction, solo, équipe, ETA] ; true = inclus, false = non, texte = précision.
export const COMPARISON = Object.freeze([
  ['Parcelles, carte et travaux', true, true, true],
  ['Mode hors connexion', true, true, true],
  ['Import PAC, SHP, Excel et GeoJSON', true, true, true],
  ['Export et sauvegardes', true, true, true],
  ['Pâturage, troupeau et matériel', true, true, true],
  ['Synchronisation cloud', true, true, true],
  ['Utilisateurs', '1', '5', 'Sans limite'],
  ['Grades et journal d’activité', false, true, true],
  ['Devis, factures et relances', false, true, true],
  ['Images satellite', true, true, true],
  ['Plusieurs exploitations et clients', false, false, true],
  ['Demandes des clients en temps réel', false, false, true],
  ['Travaux publics, prestations facturées', false, false, true],
  ['Assistance', 'Par e-mail', 'Par e-mail', 'Prioritaire']
]);

export const REASSURANCE = Object.freeze([
  `${TRIAL_MONTHS} mois offerts : carte bancaire demandée au début de l’essai, aucun débit avant la fin.`,
  `Pas convaincu ? Résiliez avant la fin de l’essai, sans frais ; rappel ${REMINDER_DAYS} jours avant.`,
  'Sans résiliation, l’abonnement continue avec un engagement d’un an à partir du début de l’essai.',
  'Vos données restent à vous : export complet à tout moment.',
  'Parcelles marche hors connexion, avec ou sans réseau.'
]);

export const planById = id => PLANS.find(plan => plan.id === id) || null;

const round2 = value => Math.round(value * 100) / 100;

/** Prix d'un forfait selon la périodicité ('monthly' ou 'annual'). */
export function planPrice(plan, cycle = 'monthly') {
  const monthly = Number(plan?.monthly) || 0;
  const yearlyAtMonthly = monthly * 12;
  if (cycle !== 'annual') return {perMonth: monthly, perYear: yearlyAtMonthly, billed: monthly, savingsPerYear: 0};
  const perYear = monthly * ANNUAL_MONTHS_PAID;
  return {perMonth: round2(perYear / 12), perYear, billed: perYear, savingsPerYear: round2(yearlyAtMonthly - perYear)};
}

/** Montant en euros sans décimales inutiles : 12 → « 12 € », 24.17 → « 24,17 € ». */
export function formatPrice(value) {
  const n = Number(value) || 0;
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',');
  return `${text} €`;
}

/** Ligne sous le prix : ce qui sera réellement payé après l'essai, et l'économie de l'annuel. */
export function priceNote(plan, cycle = 'monthly') {
  const p = planPrice(plan, cycle);
  if (cycle !== 'annual') return `Payé chaque mois après l’essai · ${formatPrice(p.perYear)} par an`;
  return `${formatPrice(p.billed)} payés une fois par an · ${formatPrice(p.savingsPerYear)} économisés`;
}

/** Ajoute des mois de calendrier ; le jour est ramené au dernier du mois si besoin (31 janvier + 1 mois = 28/29 février). */
export function addMonths(time, months) {
  const d = new Date(time);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

/** Nouveau forfait déclaré : essai de 3 mois et engagement d'un an à partir de maintenant. Un changement de forfait garde les dates. */
export function declareSubscription(planId, cycle = 'monthly', {now = Date.now(), previous = null, uid = ''} = {}) {
  if (!planById(planId)) throw new Error('Forfait inconnu.');
  const keep = isSubscription(previous);
  const startedAt = keep ? previous.startedAt : now;
  return {plan: planId, cycle: cycle === 'annual' ? 'annual' : 'monthly', startedAt,
    trialEndsAt: keep ? previous.trialEndsAt : addMonths(startedAt, TRIAL_MONTHS),
    commitmentEndsAt: keep ? previous.commitmentEndsAt : addMonths(startedAt, COMMITMENT_MONTHS),
    declaredAt: now, ...(uid ? {declaredBy: uid} : {})};
}

/** Forme attendue (mêmes contrôles que firestore.rules). */
export function isSubscription(sub) {
  return Boolean(sub && typeof sub === 'object' && planById(sub.plan) && ['monthly', 'annual'].includes(sub.cycle)
    && Number.isFinite(sub.startedAt) && Number.isFinite(sub.trialEndsAt) && Number.isFinite(sub.commitmentEndsAt)
    && sub.trialEndsAt > sub.startedAt && sub.commitmentEndsAt >= sub.trialEndsAt
    && (sub.canceledAt === undefined || Number.isFinite(sub.canceledAt)));
}

/** Résiliation pendant l'essai : possible jusqu'à la fin de l'essai, une seule fois. */
export function canCancelTrial(sub, {now = Date.now()} = {}) {
  return isSubscription(sub) && !sub.canceledAt && now < sub.trialEndsAt;
}

export function cancelTrial(sub, {now = Date.now()} = {}) {
  if (!canCancelTrial(sub, {now})) throw new Error('L’essai ne peut plus être résilié : il est terminé ou déjà résilié.');
  return {...sub, canceledAt: now};
}

const startOfDay = time => { const d = new Date(time); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * État du forfait pour l'affichage : none (aucun forfait, ou essai résilié et terminé), trial (essai en cours),
 * canceled (essai résilié, encore en cours : aucun débit), active (essai terminé, abonnement payant).
 * daysLeft compte les jours de calendrier jusqu'à la fin de l'essai (0 = se termine aujourd'hui).
 */
export function subscriptionStatus(sub, {now = Date.now(), members = 0} = {}) {
  const none = {state: 'none', plan: null, daysLeft: 0, reminder: false, overLimit: false, upgrade: planById('solo')};
  if (!isSubscription(sub) || (sub.canceledAt && now >= sub.trialEndsAt)) return none;
  const plan = planById(sub.plan);
  const daysLeft = Math.max(0, Math.round((startOfDay(sub.trialEndsAt) - startOfDay(now)) / DAY));
  const state = sub.canceledAt ? 'canceled' : now < sub.trialEndsAt ? 'trial' : 'active';
  const overLimit = Number(members) > plan.users;
  const upgrade = overLimit ? PLANS.find(p => p.users >= members) || planById('pro') : null;
  return {state, plan, daysLeft, reminder: state === 'trial' && daysLeft <= REMINDER_DAYS, overLimit, upgrade};
}

/** Faut-il montrer le rappel de fin d'essai ? Une fois par essai, dans les 7 derniers jours. */
export function needsTrialReminder(sub, remindedFor, {now = Date.now()} = {}) {
  const status = subscriptionStatus(sub, {now});
  return status.reminder && remindedFor !== sub.trialEndsAt;
}

/**
 * Bulle « Améliorer mon forfait » sur la pastille d'initiales : aucun forfait (seulement quand l'essai peut commencer),
 * fin d'essai proche, trop d'utilisateurs.
 */
export function bubbleFor(sub, {now = Date.now(), members = 0, dismissedAt = 0, paymentReady = PAYMENT_READY} = {}) {
  const status = subscriptionStatus(sub, {now, members});
  let text = '';
  if (status.state === 'none') text = paymentReady ? `${TRIAL_MONTHS} mois offerts` : '';
  else if (status.overLimit) text = `${members} utilisateurs pour ${status.plan.users}`;
  else if (status.reminder) text = status.daysLeft ? `Essai : ${status.daysLeft} jour${status.daysLeft > 1 ? 's' : ''} restant${status.daysLeft > 1 ? 's' : ''}` : 'Essai : dernier jour';
  if (!text) return null;
  // Masquée par la personne : revient au bout de 7 jours, ou dès que la fin d'essai entre dans les 7 derniers jours.
  if (dismissedAt && now - dismissedAt < REMINDER_DAYS * DAY && !(status.reminder && dismissedAt < sub.trialEndsAt - REMINDER_DAYS * DAY)) return null;
  return {title: 'Améliorer mon forfait', text};
}

const dateFr = time => new Date(time).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});

/** Résumé du forfait en une ligne, pour l'en-tête de l'écran et le menu. */
export function subscriptionSummary(sub, {now = Date.now()} = {}) {
  const status = subscriptionStatus(sub, {now});
  if (status.state === 'none') return `Aucun forfait choisi · ${TRIAL_MONTHS} mois offerts`;
  if (status.state === 'trial') return `${status.plan.name} · essai gratuit jusqu’au ${dateFr(sub.trialEndsAt)}`;
  if (status.state === 'canceled') return `${status.plan.name} · essai résilié, aucun débit · fin le ${dateFr(sub.trialEndsAt)}`;
  return `${status.plan.name} · abonnement depuis le ${dateFr(sub.trialEndsAt)}`;
}

/** Récapitulatif avant de commencer l'essai : ce qui se passe, dates comprises. */
export function trialTerms(planId, cycle = 'monthly', {now = Date.now(), previous = null} = {}) {
  const sub = declareSubscription(planId, cycle, {now, previous});
  const plan = planById(planId), price = planPrice(plan, sub.cycle);
  const after = sub.cycle === 'annual' ? `${formatPrice(price.billed)} par an (${formatPrice(price.perMonth)} par mois)` : `${formatPrice(price.billed)} par mois`;
  return {sub, lines: [
    `Carte bancaire demandée maintenant, sur la page sécurisée de notre prestataire de paiement : aucun débit aujourd’hui.`,
    `Essai gratuit jusqu’au ${dateFr(sub.trialEndsAt)}. Rappel ${REMINDER_DAYS} jours avant.`,
    `Pas convaincu ? Résiliez avant le ${dateFr(sub.trialEndsAt)} depuis « Mon forfait » : rien ne sera débité.`,
    `Sinon, premier débit le ${dateFr(sub.trialEndsAt)} : ${after}, engagement jusqu’au ${dateFr(sub.commitmentEndsAt)}.`
  ]};
}

/** Libellé du bouton : dit exactement ce qui se passe. */
export function ctaLabel(plan, {current = null, canChoose = true} = {}) {
  if (plan?.id === current?.plan) return 'Votre forfait actuel';
  if (!canChoose) return 'Choisi par le propriétaire';
  if (current) return `Passer à ${plan.name}`;
  return `Essayer ${plan.name} ${TRIAL_MONTHS} mois`;
}
