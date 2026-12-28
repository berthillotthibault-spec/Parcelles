// Phase 3 : centre d'aide (logique pure, testée par test-help-center.mjs).
// Guides par thème : étapes courtes, capture réelle de la ferme d'exemple (aide-*.jpg, générées par
// tools/captures-refonte.mjs puis converties : voir tools/make-help-captures.mjs) ou infographie (help-art.js),
// et une action existante (data-action) pour passer à la pratique. Recherche sans accents sur tout le texte.
// Support : message à l'équipe (Firestore supportMessages, mêmes contraintes que firestore.rules).
import {FAQ} from './help.js';

export const HELP_CATEGORIES = Object.freeze([
  {id: 'debut', label: 'Bien commencer'},
  {id: 'jour', label: 'Au quotidien'},
  {id: 'carte', label: 'Carte et parcelles'},
  {id: 'applis', label: 'Applis métier'},
  {id: 'donnees', label: 'Données et équipe'}
]);

export const GUIDES = Object.freeze([
  {id: 'premiers-pas', cat: 'debut', title: 'Se repérer dans Parcelles', art: 'tabs', capture: 'aide-accueil.jpg',
    summary: 'La barre du bas mène à tout : Accueil, Carte, le bouton « + », Parcelles et Planning.',
    steps: ['Accueil montre d’abord la prochaine action, avec les parcelles du jour numérotées. La météo tient sur une ligne : touchez-la pour voir les prévisions.', 'Le bouton « + » au centre ajoute un travail, une observation ou un point.', 'La pastille d’initiales, en haut à droite, ouvre les applis, les réglages et votre compte.'],
    action: ['Voir la Découverte', 'open-discovery'], keywords: 'onglets menu navigation barre accueil début'},
  {id: 'parcelles', cat: 'debut', title: 'Ajouter vos parcelles', capture: 'aide-fiche.jpg',
    summary: 'Retrouvez-les sur la carte PAC, importez un fichier ou dessinez-les.',
    steps: ['Le plus rapide : la carte PAC de votre commune, touchez vos îlots puis « Ajouter ».', 'Un export telepac (ZIP SHP), un fichier Excel, GeoJSON ou CSV s’importe aussi.', 'Chaque parcelle a sa fiche : culture, surface, historique, photos et notes.'],
    action: ['Importer mes parcelles', 'choose-import'], keywords: 'import pac rpg telepac shp excel fichier contour dessiner ilot'},
  {id: 'saisie', cat: 'jour', title: 'Saisir un travail', art: 'saisie', capture: 'aide-saisie.jpg',
    summary: 'Trois gestes : le type, la parcelle proposée, enregistrer.',
    steps: ['Touchez « + », choisissez le type (semis, traitement, récolte…).', 'La parcelle est proposée d’après votre position ou le planning : changez-la si besoin.', 'Produits, doses, matériel et temps sont facultatifs ; « Annuler » dans le message du bas défait un oubli.'],
    action: ['Saisir un travail', 'new-work'], keywords: 'travail intervention semis traitement récolte ajouter saisie dictée voix'},
  {id: 'planning', cat: 'jour', title: 'Planifier et suivre les travaux', art: 'planning',
    summary: 'Le Planning réunit ce qui est à faire, en retard et fait.',
    steps: ['La barre du haut montre aujourd’hui, la semaine ou le calendrier ; l’icône de filtre ouvre l’historique, les retards, les tâches et la recherche.', 'Un travail prévu garde sa date d’échéance ; terminé, il prend la date du jour.', 'Glissez une ligne pour la marquer faite ou la reporter ; appui long pour en traiter plusieurs en une fois.'],
    action: ['Ouvrir le Planning', 'open-planning'], keywords: 'planning à faire retard reporter terminer calendrier semaine tâche'},
  {id: 'hors-ligne', cat: 'jour', title: 'Travailler sans réseau', art: 'offline',
    summary: 'Tout est gardé dans le téléphone ; l’envoi part seul au retour du réseau.',
    steps: ['Saisissez normalement au champ, même sans réseau.', 'Météo, carte PAC et images satellite attendent le réseau.', 'Pour la carte hors ligne, téléchargez les fonds de vos parcelles avant de partir.'],
    action: ['Carte hors ligne', 'open-offline-map'], keywords: 'hors ligne réseau connexion offline sans internet zone blanche'},
  {id: 'carte', cat: 'carte', title: 'La carte, les repères et les mesures', capture: 'aide-carte.jpg',
    summary: 'Vos parcelles, les couches (PAC, cadastre, satellite) et vos repères terrain.',
    steps: ['Touchez une parcelle : sa fiche courte s’ouvre en bas.', 'Le bouton de couches choisit le fond et les couches affichées.', 'Les outils mesurent une distance ou une surface et posent des repères (entrée, fossé, bâtiment…).'],
    action: ['Mes points', 'open-points'], keywords: 'carte couches satellite cadastre repère point mesure distance surface gps'},
  {id: 'partage', cat: 'carte', title: 'Sélectionner et partager', art: 'partage',
    summary: 'Appui long sur une ligne pour en sélectionner plusieurs.',
    steps: ['Appui long sur une parcelle, un travail, un client ou un point.', 'Touchez les autres lignes à ajouter, puis choisissez l’action dans la barre.', 'Des points se partagent par message (liens GPS) ou par une page web qui expire.'],
    keywords: 'sélection multiple appui long partager envoyer lien gps message page'},
  {id: 'campagne', cat: 'carte', title: 'Rejouer et envoyer la campagne', art: 'partage',
    summary: 'La carte se colore du 1er août à aujourd’hui, d’après vos travaux faits.',
    steps: ['Touchez « Lire », ou tirez le curseur jusqu’à une date : semis, cultures en place, récoltes et hectares du jour.', '« Image » et « Vidéo » préparent un fichier à envoyer à un associé, un propriétaire ou votre banquier. Rien ne part avant « Envoyer ».', '« Bilan d’une page » donne cultures, rendements et travaux par mois, sans aucun montant.'],
    action: ['Rejouer la campagne', 'open-replay'], keywords: 'campagne film rejouer vidéo image bilan assolement partager banquier propriétaire associé'},
  {id: 'troupeau', cat: 'applis', title: 'Troupeau et pâturage', capture: 'aide-troupeau-pature.jpg',
    summary: 'Lots au pré, rotations, santé et fourrage.',
    steps: ['Mettez un lot au pré : animaux, parcelle et date d’entrée.', 'Les jours de présence et la charge s’affichent sur la parcelle.', 'Le carnet sanitaire rappelle les délais d’attente en cours.'],
    action: ['Ouvrir le pâturage', 'open-grazing'], keywords: 'troupeau élevage pâturage lot animaux bovins santé fourrage ugb'},
  {id: 'facturation', cat: 'applis', title: 'Devis et factures', capture: 'aide-facturation-accueil.jpg',
    summary: 'Clients, devis, factures, acomptes et relances.',
    steps: ['Créez un client, puis un devis ou une facture à partir des travaux faits.', 'Le suivi montre ce qui est à encaisser et en retard.', 'Les relances se préparent en un geste.'],
    action: ['Factures', 'open-invoices'], keywords: 'facture devis client relance prestation eta paiement tva'},
  {id: 'reglementaire', cat: 'applis', title: 'Registre phyto et contrôles', capture: 'aide-reglementaire-phyto.jpg',
    summary: 'Registre phytosanitaire, azote, PAC et couverts.',
    steps: ['Chaque traitement saisi alimente le registre phyto.', 'Le registre officiel 2027 indique ce qui manque et s’exporte pour un contrôle.', 'Ces aides sont indicatives : la déclaration officielle se fait sur les services de l’État.'],
    action: ['Registre phyto', 'open-phyto-register'], keywords: 'phyto registre traitement azote pac contrôle réglementaire ift couverts'},
  {id: 'gestion', cat: 'applis', title: 'Trésorerie et marges', capture: 'aide-gestion-tresorerie.jpg',
    summary: 'Prévision de trésorerie, marges par culture et stocks.',
    steps: ['La trésorerie prévoit le point bas des prochains mois.', 'Les marges se calculent par culture, en €/ha.', 'Un travail sans coût n’est pas compté 0 € : la marge est dite « partielle ».'],
    action: ['Trésorerie', 'open-treasury'], keywords: 'trésorerie marge coût stock gestion argent banque prévision'},
  {id: 'tp', cat: 'applis', title: 'Chantiers de travaux publics', capture: 'aide-tp-chantiers.jpg',
    summary: 'Chantiers, engins, heures et quantités.',
    steps: ['Créez un chantier et ses parcelles ou son lieu.', 'Notez heures et quantités en fin de journée.', 'Le récapitulatif sert à la facturation.'],
    action: ['Chantiers', 'open-chantiers'], keywords: 'tp travaux publics chantier engin heures terrassement'},
  {id: 'sauvegarde', cat: 'donnees', title: 'Sauvegarder vos données', art: 'sauvegarde', capture: 'aide-reglages-donnees.jpg',
    summary: 'Une copie hors du téléphone, de temps en temps.',
    steps: ['Mes données › Sauvegarde complète crée un fichier avec tout.', 'Envoyez-le hors du téléphone : messagerie, disque, clé USB.', 'Avant de changer de téléphone, restaurez ce fichier sur le nouveau.'],
    action: ['Sauvegarder maintenant', 'backup-now'], keywords: 'sauvegarde restaurer changer téléphone copie export données perdre'},
  {id: 'equipe', cat: 'donnees', title: 'Compte et équipe', art: 'sync',
    summary: 'Avec un compte, toute l’équipe voit la même exploitation.',
    steps: ['Créez un compte dans Compte et synchronisation.', 'Invitez un associé, un salarié ou un conseiller, avec un rôle.', 'Si deux personnes modifient la même chose, l’application vous laisse choisir.'],
    action: ['Équipe et autorisations', 'open-team-roles'], keywords: 'compte équipe inviter salarié associé synchronisation rôle connexion'},
  {id: 'terrain', cat: 'donnees', title: 'Faire travailler sans compte', art: 'partage',
    summary: 'Un lien et un code à 6 chiffres suffisent à un saisonnier.',
    steps: ['Dans Accès sans compte, donnez un nom, une durée et ce que la personne voit.', 'Envoyez le lien par message et dites le code de vive voix.', 'Ses travaux faits, ses heures et ses remarques arrivent dans Retours du terrain : vous validez.'],
    action: ['Accès sans compte', 'open-field-access'], keywords: 'saisonnier salarié code accès sans compte qr heures chauffeur remplaçant'},
  {id: 'direct', cat: 'applis', title: 'Suivre un chantier en direct', art: 'planning',
    summary: 'Ensilage ou moisson : qui est où, quelle benne arrive, combien de tonnes.',
    steps: ['Ouvrez le chantier avec ses parcelles et le silo, chacun prend un poste.', 'Appelez une benne ou de l’aide ; pesez avec la photo du bon.', 'À la clôture, la récolte est déclarée par parcelle et le bilan sort en PDF.'],
    action: ['Chantiers en direct', 'open-live-sites'], keywords: 'ensilage moisson benne silo chantier direct pesée carte position'},
  {id: 'entraide', cat: 'donnees', title: 'Obtenir de l’aide', art: 'entraide',
    summary: 'Cherchez ici, demandez à la communauté ou écrivez au support.',
    steps: ['La recherche en haut de l’aide parcourt les guides et les questions fréquentes.', 'Le forum réunit les agriculteurs qui utilisent Parcelles.', 'Le support répond aux problèmes et aux questions sur votre compte.'],
    action: ['Proposer une idée', 'open-suggestions'], keywords: 'aide support contact forum communauté question problème bug idée'}
]);

/** Texte sans accents, en minuscules, pour la recherche. */
export const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ');

const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'en', 'au', 'aux', 'je', 'mon', 'ma', 'mes', 'comment', 'pour', 'sur']);
/** Guides et questions fréquentes dont le texte contient tous les mots cherchés (2 lettres au moins, mots vides ignorés). */
export function searchHelp(query, {guides = GUIDES, faq = FAQ} = {}) {
  const words = fold(query).split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !STOP.has(w));
  if (!words.length) return {guides: [...guides], faq: [...faq], query: ''};
  // Racine grossière : « changer », « parcelles », « travaux » trouvent « change », « parcelle », « travail ».
  const roots = words.map(w => (w.length >= 5 ? w.replace(/(?:er|es|ez|aux|s|x|r)$/, '') : w));
  const hit = hay => { const h = fold(hay); return roots.every(w => h.includes(w)); };
  return {
    guides: guides.filter(g => hit([g.title, g.summary, ...g.steps, g.keywords].join(' '))),
    faq: faq.filter(f => hit(`${f.q} ${f.a}`)),
    query: words.join(' ')
  };
}
export const guideById = id => GUIDES.find(g => g.id === id) || null;
/** Fichiers de captures cités par les guides (tous servis à la racine). */
export const CAPTURES = Object.freeze([...new Set(GUIDES.map(g => g.capture).filter(Boolean))]);

// ——— Support ———
export const SUPPORT_TOPICS = Object.freeze([
  {id: 'question', label: 'Une question'}, {id: 'probleme', label: 'Un problème'}, {id: 'idee', label: 'Une idée'},
  {id: 'compte', label: 'Mon compte'}, {id: 'abonnement', label: 'Mon abonnement'}, {id: 'autre', label: 'Autre chose'}
]);
export const SUPPORT_LIMITS = Object.freeze({body: [10, 4000], email: [3, 120], device: 200, version: 40});
// 10.58.1 : demandes RGPD (sujet « Mon compte ») ; le gérant les voit à part, avec l'échéance légale d'un mois.
export const SUPPORT_REQUESTS = Object.freeze([
  {id: '', label: 'Autre chose'}, {id: 'export', label: 'Une copie de mes données'}, {id: 'suppression', label: 'La suppression de mon compte'}
]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Contrôle du formulaire Support ; mêmes limites que firestore.rules (supportMessages). */
export function validateSupport({topic, body, contactEmail, request = ''} = {}) {
  const errors = [];
  const b = String(body ?? '').replace(/\r\n?/g, '\n').trim(), mail = String(contactEmail ?? '').trim();
  if (!SUPPORT_TOPICS.some(t => t.id === topic)) errors.push('Choisissez le sujet du message.');
  if (b.length < SUPPORT_LIMITS.body[0]) errors.push('Décrivez votre demande en quelques mots (10 caractères au moins).');
  if (b.length > SUPPORT_LIMITS.body[1]) errors.push('Le message doit faire 4 000 caractères au plus.');
  if (mail && (!EMAIL.test(mail) || mail.length > SUPPORT_LIMITS.email[1])) errors.push('L’adresse de réponse semble incorrecte.');
  const req = topic === 'compte' && SUPPORT_REQUESTS.some(r => r.id && r.id === request) ? request : '';
  return {ok: !errors.length, errors, value: {topic, body: b, contactEmail: mail, ...(req ? {request: req} : {})}};
}

/** Document Firestore d'un message au support ; now = horodatage serveur. */
export function supportDoc({topic, body, contactEmail, request}, {uid, now, appVersion, device = ''}) {
  const doc = {uid, topic, body, appVersion: String(appVersion || '?').slice(0, SUPPORT_LIMITS.version), createdAt: now, status: 'nouveau'};
  if (topic === 'compte' && (request === 'export' || request === 'suppression')) doc.request = request;
  if (contactEmail) doc.contactEmail = contactEmail;
  const d = String(device || '').slice(0, SUPPORT_LIMITS.device);
  if (d) doc.device = d;
  return doc;
}
export const SUPPORT_STATUS = Object.freeze({nouveau: 'Envoyé', 'en-cours': 'En cours', resolu: 'Résolu'});
