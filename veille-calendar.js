// 10.44 : appli « Marchés » — dates clés, démarches, aides et conseils (contenu rédigé, sources officielles).
// Chaque date a été lue le 2026-12-06 sur la page officielle citée (source). « confirmé » : date publiée par
// l'administration ; « à confirmer » : date pas encore publiée, la règle habituelle est indiquée avec sa source.
// À la publication de nouvelles dates, mettre à jour VERIFIED_ON et les éléments concernés (test-veille.mjs).

export const VERIFIED_ON = '2026-12-06';
const IMPOTS_CAL = 'https://www.impots.gouv.fr/professionnel/calendrier-fiscal/';

export const KEY_DATES = Object.freeze([
  {date: '2026-12-15', title: 'CFE et IFER : paiement du solde', status: 'confirmé', topic: 'fiscal',
    detail: 'Date limite si vous n’êtes ni mensualisé ni prélevé à l’échéance. Les avis 2026 sont dans votre espace professionnel.',
    source: `${IMPOTS_CAL}2026-12`, sourceLabel: 'impots.gouv.fr · calendrier fiscal de décembre 2026'},
  {date: '2027-01-01', title: 'Fin du régime simplifié de TVA : les exploitants agricoles ne sont pas concernés', status: 'confirmé', topic: 'fiscal',
    detail: 'Les entreprises au régime simplifié de TVA passent au réel normal. Les exploitants agricoles conservent les mêmes obligations déclaratives.',
    source: 'https://entreprendre.service-public.gouv.fr/actualites/A19171', sourceLabel: 'Service Public Entreprendre · 3 décembre 2026'},
  {date: '2027-02-05', title: 'TVA agricole : bulletin d’échéance 3525 bis (4e trimestre 2026)', status: 'confirmé', topic: 'fiscal',
    detail: 'Agriculteurs au régime simplifié agricole qui déposent une déclaration CA12A annuelle : date limite de télétransmission.',
    source: `${IMPOTS_CAL}2027-02`, sourceLabel: 'impots.gouv.fr · calendrier fiscal de février 2027'},
  {date: '2027-05-04', title: 'Déclaration de résultats 2026 (bénéfices agricoles)', status: 'confirmé', topic: 'fiscal',
    detail: 'Formulaire 2139 (réel simplifié) ou 2143 (réel normal), résultat reporté sur la 2042-C-PRO. 15 jours de plus en télétransmission.',
    source: 'https://www.impots.gouv.fr/professionnel/questions/dans-le-cas-dune-entreprise-concernee-par-un-regime-reel-dimposition-limpot',
    sourceLabel: 'impots.gouv.fr · question mise à jour le 14/10/2026'},
  {date: '2027-05-04', title: 'TVA agricole : déclaration annuelle CA12A (n° 3517 AGR)', status: 'confirmé', topic: 'fiscal',
    detail: 'Régime simplifié agricole : date limite de souscription de la déclaration annuelle.',
    source: `${IMPOTS_CAL}2027-05`, sourceLabel: 'impots.gouv.fr · calendrier fiscal de mai 2027'},
  {date: '2027-05-05', title: 'TVA agricole : bulletin d’échéance 3525 bis (1er trimestre 2027)', status: 'confirmé', topic: 'fiscal',
    detail: 'Agriculteurs au régime simplifié agricole qui déposent une déclaration CA12A annuelle : date limite de télétransmission.',
    source: `${IMPOTS_CAL}2027-05`, sourceLabel: 'impots.gouv.fr · calendrier fiscal de mai 2027'},
  {date: '', title: 'Télédéclaration PAC 2027', status: 'à confirmer', topic: 'pac',
    detail: 'Dates 2027 pas encore publiées. Pour mémoire, en 2026 : aides surfaces du 1er avril au 18 mai, éligibilité appréciée au 15 mai.',
    source: 'https://agriculture.gouv.fr/pac-la-teledeclaration-des-demandes-daides-de-la-pac-au-titre-de-la-campagne-2026-est-ouverte',
    sourceLabel: 'agriculture.gouv.fr · 9 avril 2026'}
]);

export const LINK_GROUPS = Object.freeze([
  {id: 'demarches', title: 'Démarches', links: [
    {label: 'Telepac', detail: 'Déclaration PAC et demandes d’aides', url: 'https://www.telepac.agriculture.gouv.fr/'},
    {label: 'Telepac : questions et réponses', detail: 'Ministère de l’Agriculture', url: 'https://agriculture.gouv.fr/telepac-questions-reponses'},
    {label: 'MesDémarches', detail: 'Démarches en ligne du ministère de l’Agriculture', url: 'https://mesdemarches.agriculture.gouv.fr/'},
    {label: 'Espace professionnel impots.gouv', detail: 'Déclarations, paiements, avis', url: 'https://www.impots.gouv.fr/professionnel'},
    {label: 'Calendrier fiscal des professionnels', detail: 'Toutes les échéances, mois par mois', url: 'https://www.impots.gouv.fr/professionnel/calendrier-fiscal'},
    {label: 'MSA', detail: 'Protection sociale agricole, cotisations', url: 'https://www.msa.fr/'}
  ]},
  {id: 'aides', title: 'Aides', links: [
    {label: 'La PAC', detail: 'Politique agricole commune, ministère de l’Agriculture', url: 'https://agriculture.gouv.fr/politique-agricole-commune'},
    {label: 'Aides FranceAgriMer', detail: 'Aides des filières agricoles', url: 'https://www.franceagrimer.fr/aides'},
    {label: 'Aides-territoires', detail: 'Moteur de recherche des aides publiques (beta.gouv.fr)', url: 'https://aides-territoires.beta.gouv.fr/'},
    {label: 'Service Public Entreprendre', detail: 'Aides et obligations des entreprises', url: 'https://entreprendre.service-public.fr/'}
  ]},
  {id: 'conseils', title: 'Conseils et références', links: [
    {label: 'E-Phy (ANSES)', detail: 'Produits phytopharmaceutiques autorisés et leurs usages', url: 'https://ephy.anses.fr/'},
    {label: 'Chambres d’agriculture', detail: 'Conseil agricole de votre département', url: 'https://chambres-agriculture.fr/'},
    {label: 'Arvalis', detail: 'Institut technique des grandes cultures', url: 'https://www.arvalis.fr/'},
    {label: 'Idele', detail: 'Institut de l’élevage', url: 'https://idele.fr/'},
    {label: 'Agreste', detail: 'Statistiques agricoles officielles', url: 'https://agreste.agriculture.gouv.fr/'},
    {label: 'Visionet (FranceAgriMer)', detail: 'Cotations et données des marchés agricoles', url: 'https://visionet.franceagrimer.fr/'}
  ]}
]);

/** Échéances à venir (à partir d'aujourd'hui, ordre chronologique), puis éléments sans date « à confirmer ». */
export function upcomingDates(today, list = KEY_DATES) {
  const day = String(today || '').slice(0, 10);
  const dated = list.filter(d => d.date && d.date >= day).sort((a, b) => a.date.localeCompare(b.date));
  return [...dated, ...list.filter(d => !d.date)];
}
/** Nombre de jours entre aujourd'hui et une date (AAAA-MM-JJ), en jours civils. */
export function daysUntil(date, today) {
  const a = Date.UTC(...String(today).slice(0, 10).split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
  const b = Date.UTC(...String(date).slice(0, 10).split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
  return Math.round((b - a) / 86400000);
}
