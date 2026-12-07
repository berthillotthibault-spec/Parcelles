// 10.46 : offres et tarifs (logique pure). Prix PROVISOIRES, à définir avant toute vente : rien n'est facturé.
// L'écran (pricing-ui.js) montre les fonctions principales par offre ; le reste va dans le tableau comparatif.

export const PRICES_PROVISIONAL = true;
// Formule annuelle : 10 mois payés pour 12.
export const ANNUAL_MONTHS_PAID = 10;

export const PLANS = Object.freeze([
  {id: 'free', name: 'Gratuit', monthly: 0, pitch: 'Pour tenir le carnet de son exploitation, seul et hors connexion.',
    highlights: ['Parcelles, carte et travaux sans limite', 'Fonctionne sans réseau', 'Import PAC, SHP et Excel', 'Export et sauvegardes complètes']},
  {id: 'farm', name: 'Exploitation', monthly: 12, popular: true, pitch: 'Pour travailler à plusieurs sur une exploitation.',
    highlights: ['Tout le gratuit', 'Synchronisation sur tous vos appareils', 'Équipe jusqu’à 5 personnes', 'Devis, factures et relances']},
  {id: 'group', name: 'Groupe', monthly: 29, pitch: 'Pour une ETA, une CUMA ou plusieurs exploitations.',
    highlights: ['Tout Exploitation', 'Plusieurs exploitations', 'Membres sans limite', 'Assistance prioritaire']}
]);

// Tableau comparatif : [fonction, gratuit, exploitation, groupe] ; true = inclus, false = non, texte = précision.
export const COMPARISON = Object.freeze([
  ['Parcelles, carte et travaux', true, true, true],
  ['Mode hors connexion', true, true, true],
  ['Import PAC, SHP, Excel et GeoJSON', true, true, true],
  ['Export et sauvegardes', true, true, true],
  ['Pâturage, troupeau et matériel', true, true, true],
  ['Synchronisation cloud', false, true, true],
  ['Membres de l’équipe', '1', '5', 'Sans limite'],
  ['Grades et journal d’activité', false, true, true],
  ['Devis, factures et relances', false, true, true],
  ['Images satellite', false, true, true],
  ['Plusieurs exploitations', false, false, true],
  ['Assistance', 'Aide en ligne', 'Par e-mail', 'Prioritaire']
]);

export const REASSURANCE = Object.freeze([
  'Sans engagement : vous arrêtez quand vous voulez.',
  'Vos données restent à vous : export complet à tout moment, même en offre gratuite.',
  'Parcelles marche hors connexion, avec ou sans abonnement.'
]);

const round2 = value => Math.round(value * 100) / 100;

/** Prix d'une offre selon la périodicité ('monthly' ou 'annual'). */
export function planPrice(plan, cycle = 'monthly') {
  const monthly = Number(plan?.monthly) || 0;
  const yearlyAtMonthly = monthly * 12;
  if (cycle !== 'annual') return {perMonth: monthly, perYear: yearlyAtMonthly, billed: monthly, savingsPerYear: 0};
  const perYear = monthly * ANNUAL_MONTHS_PAID;
  return {perMonth: round2(perYear / 12), perYear, billed: perYear, savingsPerYear: round2(yearlyAtMonthly - perYear)};
}

/** Montant en euros sans décimales inutiles : 12 → « 12 € », 8.33 → « 8,33 € ». */
export function formatPrice(value) {
  const n = Number(value) || 0;
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',');
  return `${text} €`;
}

/** Ligne sous le prix : ce qui est réellement payé et l'économie de l'annuel. */
export function priceNote(plan, cycle = 'monthly') {
  const p = planPrice(plan, cycle);
  if (!p.billed) return 'Gratuit, sans limite de durée';
  if (cycle !== 'annual') return `Payé chaque mois · ${formatPrice(p.perYear)} par an`;
  return `${formatPrice(p.billed)} payés une fois par an · ${formatPrice(p.savingsPerYear)} économisés`;
}

/** Libellé du bouton : dit exactement ce qui se passe. */
export function ctaLabel(plan, {current = 'free'} = {}) {
  if (plan?.id === current) return 'Votre offre actuelle';
  if (!plan?.monthly) return 'Rester en gratuit';
  return PRICES_PROVISIONAL ? `${plan.name} : disponible bientôt` : `Passer à ${plan.name}`;
}
