// n° 123 : page Confidentialité. Logique pure, fidèle au code (relu le 2026-10-12) :
// app.js (météo Open-Meteo, géocodage), agro-weather.js / soil-water.js / claims.js (archives météo),
// basemaps.js / offline-map.js / rpg.js (IGN Géoplateforme, Esri), satellite.js (Worker, contour + jeton),
// remote-ai.js (assistant distant configuré par l'utilisateur), messaging-ui.js (liens sms:/wa.me/mailto: et
// passerelle d'envoi facultative de l'utilisateur), sync.js (Firebase, SDK chargé depuis gstatic
// seulement si la synchronisation est activée), utils.js (itinéraires Apple, Google, Waze).

// Ce qui reste sur l'appareil.
export const LOCAL_ITEMS = [
  'Parcelles, contours, travaux, tâches, stocks, matériel, clients et observations',
  'Photos et documents joints',
  'Votre position GPS en direct (envoyée seulement si vous la partagez pendant un chantier en direct)',
  'Sauvegardes automatiques et historique des modifications',
  'Règles d’automatisation, évaluées sur l’appareil',
  'Carnet de contacts, accords RGPD, modèles et journal des messages ; le jeton de la passerelle d’envoi (jamais dans les sauvegardes)'
];

// Données sur des personnes (section de la page Confidentialité). n° 114 : heures pointées et affectation des
// salariés, fidèles à team-work.js (assigneeName, assigneeId, instructions, timeLog sur les travaux et tâches) et à
// firestore.rules (advisorReadable : le conseiller lit les travaux et les tâches, donc ces champs ; le cloisonnement
// se fait par document, pas par champ). Aucune donnée n'est déplacée : cette liste décrit l'existant.
// title, text, who (qui voit), keep (conseil).
export const PEOPLE_ITEMS = [
  {title: 'Bailleurs (foncier)', text: 'Noms et coordonnées, sur cet appareil et dans le cloud si la synchronisation est active.',
    keep: 'Informez vos bailleurs, limitez-vous au nécessaire et supprimez-les en fin de bail.'},
  {title: 'Riverains et apiculteurs', text: 'Nom, téléphone et e-mail seulement avec l’accord daté de la personne.',
    keep: 'Modifiez le point pour les effacer sur demande.'},
  {title: 'Équipe', text: 'E-mail, rôle et éventuelle date de fin d’accès des membres.', who: 'Les membres de l’exploitation cloud.'},
  {title: 'Heures pointées et affectation des salariés', text: 'Nom ou compte de la personne à qui un travail ou une tâche est confié, consigne, horodatages Démarrer / Terminer et feuille d’heures qui en découle. Ces informations sont rangées dans les fiches des travaux et des tâches.',
    who: 'Sur cet appareil, toute personne qui l’utilise. Dans l’exploitation cloud, tous les membres qui lisent les travaux et les tâches : propriétaire, responsable, collaborateur, opérateur, comptabilité, lecteur, et aussi le conseiller / technicien (il voit les travaux, donc les noms et les heures, même si l’écran « Consignes & heures » lui est masqué).',
    keep: 'Informez vos salariés de ce suivi, n’en faites qu’un usage de gestion (paie, coût de main-d’œuvre) et retirez les pointages devenus inutiles. Pour un conseiller, préférez un accès limité dans le temps.'},
  {title: 'Salariés sans compte (accès par code)', text: 'Nom saisi par la personne, travaux marqués faits, heures, remarques et fiches lues.',
    who: 'Les propriétaires, responsables et collaborateurs de l’exploitation. La personne ne voit que ce que vous lui publiez.',
    keep: 'Arrêtez l’accès à la fin du travail. L’accès et le compte technique sont effacés quelques jours après sa fin.'},
  {title: 'Positions pendant un chantier en direct', text: 'Dernière position connue de chaque personne qui a donné son accord sur son téléphone, sans trajet enregistré, et lieu des appels.',
    who: 'Les participants du chantier et l’équipe de l’exploitation, sauf le conseiller.',
    keep: 'Informez vos salariés avant le chantier. Les positions sont effacées à la clôture ; les appels et pesées en ligne, environ 30 jours après.'},
  {title: 'Lecture des fiches et du document unique', text: 'Nom de la personne, fiche, version et date de « J’ai lu ».', who: 'Les membres de l’exploitation cloud, sauf le conseiller.',
    keep: 'C’est un suivi d’information, pas une signature.'}
];

// Services externes : id, nom, destinataire, données envoyées, quand, pourquoi, réglage éventuel (clé de préférence).
export function privacyServices(prefs = {}, env = {}) {
  const p = prefs || {};
  const firebase = Boolean(env.firebaseConfigured), satellite = Boolean(env.satelliteEndpoint), connected = Boolean(env.cloudConnected);
  const sync = Boolean(p.syncEnabled);
  return [
    {id: 'cloud', name: 'Synchronisation cloud', recipient: 'Google Firebase (projet Parcelles : authentification, base Firestore)',
      data: 'Votre adresse e-mail de connexion et les données de l’exploitation partagée (parcelles, travaux, observations et leurs positions enregistrées…)',
      when: 'Seulement si vous activez la synchronisation et vous connectez', why: 'Partager l’exploitation entre appareils et avec l’équipe',
      state: !firebase ? 'off' : sync ? (connected ? 'on' : 'ready') : 'off', setting: null, manage: 'open-account',
      note: 'Visible par les membres invités de l’exploitation, selon leur rôle (propriétaire, éditeur, lecteur).'},
    {id: 'attachments', name: 'Photos et documents dans le cloud', recipient: 'Google Firebase Storage',
      data: 'Les fichiers joints (photos, PDF…)', when: 'Lors de la synchronisation, si l’option est cochée', why: 'Retrouver les pièces jointes sur les autres appareils',
      state: sync && p.syncAttachments ? 'on' : 'off', setting: 'syncAttachments', requires: 'cloud'},
    {id: 'live', name: 'Modifications de l’équipe en direct', recipient: 'Google Firebase (écoute Firestore)',
      data: 'Aucune donnée en plus : réception des changements des autres membres', when: 'Application ouverte, synchronisation active', why: 'Voir les modifications sans attendre',
      state: sync && p.syncLive !== false ? 'on' : 'off', setting: 'syncLive', settingDefault: true, requires: 'cloud'},
    {id: 'team-push', name: 'Notifications de l’équipe', recipient: 'Worker Parcelles (Cloudflare), puis le service de notification du navigateur (Apple, Google, Mozilla…), message chiffré pour l’appareil',
      data: 'Le travail, la parcelle, la date, la consigne, votre prénom et votre jeton de connexion cloud', when: 'Quand un travail est confié à une personne qui a un compte sur l’exploitation, ou quand ce travail est terminé',
      why: 'Prévenir la personne concernée même si son application est fermée', state: connected ? 'on' : sync ? 'ready' : 'off', setting: null, requires: 'cloud'},
    {id: 'field-access', name: 'Accès par code et chantier en direct', recipient: 'Google Firebase et Worker Parcelles (Cloudflare)',
      data: 'Travaux, parcelles et fiches que vous publiez pour la personne ; pendant un chantier : postes, appels, pesées avec photo, et position de ceux qui l’acceptent',
      when: 'Seulement si vous créez un accès ou ouvrez un chantier en direct', why: 'Faire travailler une personne sans compte et coordonner un chantier',
      state: connected ? 'on-demand' : sync ? 'ready' : 'off', setting: null, requires: 'cloud'},
    {id: 'machine-pages', name: 'Fiches machine par QR', recipient: 'Google Firebase',
      data: 'Nom de la machine et de la ferme, texte des fiches publiées : lisibles par toute personne qui a le QR ou le lien', when: 'Seulement quand vous publiez une fiche, jusqu’à son arrêt',
      why: 'Lire les consignes devant la machine, sans compte', state: connected ? 'on-demand' : sync ? 'ready' : 'off', setting: null, requires: 'cloud'},
    {id: 'bsv', name: 'Bulletin de santé du végétal', recipient: 'Relais Parcelles (Cloudflare), puis sites des DRAAF (agriculture.gouv.fr)',
      data: 'La région choisie, sans identité ni parcelle', when: 'À l’ouverture de l’écran, et au démarrage si « Me prévenir » est activé', why: 'Lister les bulletins de votre région',
      state: 'on-demand', setting: null},
    {id: 'communes', name: 'Codes des communes', recipient: 'geo.api.gouv.fr (DINUM, service public)',
      data: 'Les coordonnées du centre des parcelles sans code commune, ou de l’exploitation pour trouver la région', when: 'Seulement quand vous touchez le bouton de recherche', why: 'Remplir le code commune du registre, trouver votre région',
      state: 'on-demand', setting: null},
    {id: 'weather', name: 'Météo', recipient: 'Open-Meteo (service public de prévisions, sans compte)',
      data: 'Coordonnées de l’exploitation, ou nom de la commune pour la retrouver ; coordonnées du centre d’une parcelle pour sa météo ou son bilan hydrique',
      when: `${p.weatherAutoRefresh === false ? 'Quand vous actualisez la météo' : 'Au démarrage, au retour du réseau ou de l’application au premier plan si la météo a plus d’1 h, quand vous actualisez la météo'} et à l’ouverture d’un écran qui en a besoin (phénologie, bilan hydrique, semis, sinistres)`,
      why: 'Prévisions, fenêtres de traitement, cumuls et archives de pluie et de températures',
      state: p.weatherAutoRefresh === false ? 'on-demand' : 'on', setting: 'weatherAutoRefresh', settingDefault: true, settingLabel: 'Actualiser automatiquement au démarrage'},
    {id: 'map', name: 'Fonds de carte et parcelles PAC', recipient: 'IGN (Géoplateforme) ; Sandre pour les zones vulnérables ; Esri si vous choisissez le fond « Satellite Esri »',
      data: 'La zone affichée (numéros de tuiles), le contour d’une zone pour chercher les îlots RPG ou le cadastre',
      when: 'Quand la carte s’affiche ou que vous lancez une recherche RPG ou cadastre ; carte hors connexion renouvelée en tâche de fond (tuiles de plus de 30 jours, en Wi-Fi hors économiseur de données)', why: 'Afficher la carte et importer les parcelles déclarées',
      state: 'on-demand', setting: null},
    {id: 'zones-vulnerables', name: 'Zones vulnérables (nitrates)', recipient: 'Sandre (services.sandre.eaufrance.fr, service public de l’eau)',
      data: 'Le centre approximatif de chaque parcelle (boîte d’environ 100 m sur 75 m), sans nom ni surface', when: 'Au plus une fois tous les 30 jours par parcelle, et après un nouveau contour, quand le réseau est disponible (pas en économiseur de données ni en démonstration)', why: 'Détecter les parcelles en zone vulnérable, à confirmer dans la fiche PPF ; résultat gardé sur l’appareil, non synchronisé',
      state: 'on', setting: null},
    {id: 'references', name: 'Données de référence (RPG, codes cultures PAC, cours d’eau BCAE)', recipient: 'IGN (Géoplateforme) ; data.gouv.fr (DINUM, service public)',
      data: 'Aucune donnée de l’exploitation : simple lecture du dernier millésime RPG publié, de l’édition des cours d’eau BCAE et de la nomenclature officielle des codes cultures PAC',
      when: 'Au plus une fois par semaine (millésime RPG, BCAE ; une fois par jour en janvier pour la BCAE) et une fois par mois (codes cultures), quand le réseau est disponible', why: 'Proposer le dernier registre parcellaire publié et des libellés de cultures à jour',
      state: 'on', setting: null},
    {id: 'fuel-price', name: 'Prix du gazole', recipient: 'data.economie.gouv.fr (prix des carburants, flux instantané, service public)',
      data: 'Aucune donnée de l’exploitation : seulement le code du département s’il est renseigné, sinon la moyenne nationale', when: 'Au plus une fois par 24 h, au démarrage ou à l’ouverture des Paramètres (pas en économiseur de données)', why: 'Suggérer le prix du gazole routier du moment pour le coût des engins',
      state: 'on', setting: null},
    {id: 'companies', name: 'Annuaire des entreprises', recipient: 'recherche-entreprises.api.gouv.fr (DINUM, service public)',
      data: 'Le texte que vous cherchez (nom, SIREN, commune ou code postal)', when: 'Seulement quand vous touchez « Rechercher » dans une fiche client', why: 'Préremplir raison sociale, SIREN, TVA et adresse du client',
      state: 'on-demand', setting: null},
    {id: 'satellite', name: 'Satellite (NDVI)', recipient: 'Worker Parcelles (Cloudflare), qui interroge Copernicus Data Space',
      data: 'Le contour de la parcelle, la période demandée et votre jeton de connexion cloud', when: p.ndviAutoRefresh === false ? 'Seulement quand vous cliquez sur « Charger les données » ou « Mettre à jour »' : 'Une fois par jour au plus (au démarrage, au retour du réseau ou à la connexion au compte) et quand vous cliquez sur « Charger les données »', why: 'Calculer l’indice de végétation de la parcelle',
      state: !satellite ? 'off' : connected ? (p.ndviAutoRefresh === false ? 'on-demand' : 'on') : 'ready', setting: 'ndviAutoRefresh', settingDefault: true, settingLabel: 'Actualiser les indices satellite chaque jour'},
    {id: 'assistant', name: 'Assistant distant', recipient: p.remoteAiEndpoint ? `Votre service : ${hostOf(p.remoteAiEndpoint)}` : 'Le service HTTPS que vous configurez (aucun par défaut)',
      data: 'Votre question et un contexte réduit aux données utiles (parcelles citées, travaux, tâches…), visible avant le premier envoi (« Ce que j’envoie »), noms remplaçables par des alias ; l’image ou le PDF seulement pour une lecture de document que vous confirmez',
      when: 'Seulement si vous l’activez et posez une question', why: 'Réponses et lecture de documents par une IA de votre choix',
      state: p.remoteAiEnabled && p.remoteAiEndpoint ? 'on' : 'off', setting: 'remoteAiEnabled', needsEndpoint: !p.remoteAiEndpoint},
    {id: 'messages', name: 'Messages depuis le téléphone', recipient: 'Votre application SMS, WhatsApp ou de messagerie, puis votre opérateur',
      data: 'Le texte du message et les numéros ou adresses des destinataires choisis', when: 'Seulement quand vous touchez « Ouvrir le SMS », « WhatsApp », « Ouvrir l’e-mail » ou « Partager »',
      why: 'Envoyer le planning, une consigne ou un document à l’équipe et aux clients', state: 'on-demand', setting: null, manage: 'open-messages',
      note: 'Les destinataires. L’accord ou l’opposition de chaque contact est noté dans sa fiche ; une opposition bloque l’envoi par ce canal.'},
    {id: 'messages-gateway', name: 'Passerelle d’envoi automatique', recipient: p.messagingGatewayUrl ? `Votre passerelle : ${hostOf(p.messagingGatewayUrl)}, puis votre fournisseur SMS / e-mail` : 'La passerelle HTTPS que vous déployez (aucune par défaut)',
      data: 'Numéros ou adresses, texte du message et jeton de l’exploitation (pas de pièce jointe)', when: 'Seulement si vous l’activez et choisissez l’envoi automatique, ou pour réessayer un envoi en attente',
      why: 'Envoyer sans manipuler le téléphone, ou à une heure programmée', state: p.messagingGatewayEnabled && p.messagingGatewayUrl ? 'on' : 'off', setting: null, manage: 'open-messages'},
    {id: 'ephy', name: 'Catalogue phyto E-Phy', recipient: 'data.gouv.fr (www.data.gouv.fr et static.data.gouv.fr, service public)',
      data: 'Aucune donnée de l’exploitation : simple lecture de la liste des publications E-Phy, puis téléchargement du fichier (environ 4 Mo)', when: 'Vérification au plus une fois par jour ; téléchargement seulement si une nouvelle version paraît ou si vos cultures changent (reporté si l’économiseur de données est actif)', why: 'Garder à jour hors connexion les AMM, doses, DAR, ZNT et retraits',
      state: 'on', setting: null},
    {id: 'routes', name: 'Itinéraires', recipient: 'Apple Plans, Google Maps ou Waze (selon votre choix)',
      data: 'Les coordonnées de la parcelle de destination', when: 'Seulement quand vous touchez « Itinéraire »', why: 'Guider jusqu’à la parcelle',
      state: 'on-demand', setting: null}
  ];
}

function hostOf(url) {try {return new URL(url).hostname;} catch {return 'adresse invalide';}}

export const STATE_LABELS = {on: 'Actif', 'on-demand': 'À la demande', ready: 'Prêt, non connecté', off: 'Désactivé'};

// « 100 % local » : rien n'est stocké hors de l'appareil (cloud et assistant distant éteints).
export function isLocalOnly(prefs = {}) {
  return !prefs?.syncEnabled && !(prefs?.remoteAiEnabled && prefs?.remoteAiEndpoint) && !(prefs?.messagingGatewayEnabled && prefs?.messagingGatewayUrl);
}

// Valeur effective d'un interrupteur (les préférences absentes prennent leur valeur par défaut).
export function settingValue(prefs, service) {
  const v = prefs?.[service.setting];
  return v === undefined ? Boolean(service.settingDefault) : Boolean(v);
}

// Clés de localStorage propres à Parcelles (pour « Tout effacer de cet appareil »).
export function ownLocalKeys(keys) {
  return (keys || []).filter(k => /^parcelles[:.\-_]/i.test(String(k)));
}
