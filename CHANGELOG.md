# Changelog

## 10.69.0 · La première visite, et les semis remis d’aplomb — 2026-12-28

Suite et fin de l’audit : ce qui restait de la liste (`test-sowing-check.mjs`, `test-startup.mjs`, `test-quick-work.mjs`, `tests-visual/premiere-visite.spec.mjs`, `semis-a-verifier.spec.mjs`, `carte-fiches.spec.mjs`, `arrivee.spec.mjs`, `saisie-plus.spec.mjs`).

**Première visite**

- L’écran d’attente s’affiche tout de suite, avec ce qui se télécharge et où on en est. Mesuré en campagne simulée (1,6 Mbit/s, téléphone quatre fois plus lent) : 0,5 s au lieu de 6,7 s d’écran blanc, et la carte PAC en 8,5 s au lieu de 11,8 s.
- L’appli ne se télécharge plus trois fois : la vérification et la copie pour le hors-ligne passent après le premier écran.
- L’écran de secours vient seulement si plus rien n’arrive pendant 12 s, et non plus au bout de 9 s dans tous les cas.
- Premier écran : « Autour de moi » est l’action principale au téléphone, la commune juste dessous. À l’ordinateur, la commune d’abord. La ferme d’exemple, la présentation et les fichiers sont derrière « Autre façon ».

**Saisie**

- « + » : « Plus tard aujourd’hui » prévoit un travail pour le jour même, avec son heure, sans le compter comme fait.
- Le champ date ne s’affiche que pour « Autre date ». Il restait visible et montrait la date du jour, même après « Hier » ; même correction dans la saisie d’un pâturage.

**Semis à vérifier**

- Les semis notés avec une autre culture que la leur (« Semis blé » noté en soja, possible avant la 10.62.17) sont retrouvés. Une carte de l’accueil le dit, seulement s’il y en a. L’agriculteur choisit, la culture de la parcelle et la rotation suivent, et tout s’annule d’un toucher. Rien n’est corrigé sans son accord.

**Le « + » et le mode sombre**

- Le « + » reprend la couleur de son appli : bleu en Facturation, orange pour le Troupeau, rouge pour le Matériel, vert dans les Champs. De même pour « Ajouter » dans le menu de gauche et « Nouvelle facture » en tête d’appli. Les autres boutons principaux restent verts.
- Carte, thème sombre et Cabine de nuit : la fiche d’une parcelle PAC s’écrivait en vert foncé sur fond noir (contraste de 1,06, il en faut 4,5). Même défaut corrigé pour « En retard » et « À éviter » dans la fiche d’une parcelle, le résumé de pâturage et trois textes de la Cabine de nuit.
- Fiche PAC : les deux boutons viennent avant les détails et ne passent plus sous l’échelle ni sous les crédits de la carte, qui suivent aussi le thème. « Ajouter et saisir un travail » redevient un bouton en contour.
- Un test interdit désormais une encre foncée fixe sur un fond qui change avec le thème.

**Petits écrans (moins de 375 px)**

- Fiche parcelle : les cinq onglets ne se chevauchent plus, le bouton « … » reste à l’écran.
- Vérification du parcellaire, stocks, engins : le texte passe à la ligne au lieu de se réduire à « … ».
- Fiche parcelle : les nombres des groupes sont alignés à droite.

**Site**

- Treize captures et la vidéo de la saisie refaites sur l’appli actuelle. Restent la carte et sa vidéo, qui demandent les photos aériennes de l’IGN.

**Outils de développement**

- Playwright 1.65.2, axe-core 4.14.1, globals 17.15.0, TypeScript 7.0.2 et actions GitHub à jour (les neuf propositions de Dependabot). Photos de référence refaites dans l’image correspondante.
- `make-site-media.mjs` marche aussi sous Linux et écrit la ferme avant d’ouvrir l’appli.

## 10.68.0 · La parcelle en photo, le registre qui se complète — 2026-12-28

Suite de l’audit complet (`test-parcel-photo.mjs`, `test-register-gaps.mjs`, `test-register-catchup.mjs`, `test-first-work.mjs`, `test-morning-listen.mjs`, `tests-visual/parcelle-carte.spec.mjs`, `registre-2027.spec.mjs`, `moments-forts.spec.mjs`).

**Parcelle et carte**

- Fiche parcelle : la photo aérienne IGN de la parcelle, découpée à son contour. S’il existe des images satellite, le doigt sur la photo passe d’une date à l’autre. Sans réseau, le contour coloré reste à la même place.
- Carte : la parcelle choisie reste entière au-dessus de sa fiche.
- Maïs ensilage et maïs grain ont chacun leur couleur.

**Registre phytosanitaire 2027**

- Accueil : une carte « Registre 2027 », seulement quand il reste quelque chose à faire.
- Registre officiel 2027 : l’état d’abord, puis une question par information manquante. Une réponse complète tous les traitements concernés. XML et JSON passent en fin de page.
- Recopier un cahier papier : une ligne à la fois, plusieurs parcelles d’un coup. Rien n’est retiré du stock.
- Conformité : ce qui est à faire d’abord, le reste replié, et un dossier PDF avec le plan des parcelles.

**Deux moments**

- Première ouverture : une fois les parcelles choisies, « Et hier, qu’avez-vous fait ? » propose les travaux de saison. Le premier travail se note en quatre touchers.
- Le matin, de 5 h à 11 h, sur téléphone : « Écouter ma journée ». La météo, trois travaux au plus et un créneau de traitement, lus à voix haute. Avec le mode gants, le bouton se place sous la prochaine action, qui reste entière à l’écran.

**Corrections**

- Recherche : les outils renommés en 10.64.0 se retrouvent aussi par leur ancien nom (« coût réel du matériel », « campagne suivante », « bulletin de santé »).
- Téléphone, dans un outil : le message de confirmation se pose au-dessus de la barre du bas. Il couvrait l’en-tête et les onglets.
- Une fenêtre sans bouton se fait défiler au clavier, que l’astuce du jour soit affichée ou non.

**Site**

- Le registre 2027 et les tarifs sont accessibles dès l’ouverture ; les tarifs suivent les applis.

## 10.67.0 · La campagne se rejoue — 2026-12-28

Quatrième et dernier lot de l’audit d’interface (`test-campaign-replay.mjs`, `tests-visual/campagne.spec.mjs`). À ouvrir depuis l’accueil des Champs, le menu ou Pilotage.

- « Rejouer la campagne » : la carte se colore du 1er août à aujourd’hui, parcelle par parcelle. Semis, cultures en place, récoltes hachurées, sol nu ; les travaux font une onde sur leur parcelle. Un curseur va à la date voulue, avec les hectares semés et récoltés à ce jour. Les semaines sans travail passent plus vite.
- Rien n’est supposé : seuls les travaux notés comme faits sont rejoués. Une culture dont le semis n’est pas noté s’affiche dès le 1er août, et l’écran le dit. En août, le film s’ouvre sur la campagne qui vient de finir.
- Image : la carte, les chiffres et les cultures, prêts à envoyer. Vidéo : une dizaine de secondes, au format MP4 quand le navigateur sait l’écrire, WebM sinon (l’écran prévient). Rien ne quitte l’appareil avant l’appui sur « Envoyer ».
- Bilan d’une page : cultures, surfaces, rendements, travaux par mois, dates repères, à imprimer ou en PDF. Aucun montant : la marge reste dans le « Dossier de campagne ».
- Fonctionne hors connexion. La photo aérienne en fond est en option et demande une connexion.
- Animations réduites : le film ne part pas seul et « Lire » avance d’un mois à la fois.
- Remplace le « Replay de campagne » d’Agriculture de précision, qui demandait une date et affichait un texte.
- Corrigé au passage. Trésorerie, téléphone : « Décaissements prévus » sortait de sa case. Registre phyto : « Indicatif » tient en un mot, comme dans les autres outils. Mes données : les étiquettes SHP et KML débordaient. « 3 travail(aux) prévu(s) » s’écrit « 3 travaux prévus ».
- Contrôle d’accessibilité étendu à Rejouer la campagne, Pilotage, Azote, PAC, Chiffres verts et Trésorerie.

## 10.66.0 · Six tailles de texte — 2026-12-28

Dernier volet du troisième lot de l’audit d’interface (`test-type-scale.mjs`).

- L’application utilisait 80 tailles de texte ; il en reste six : 13, 15, 17, 20, 28 et 34 pixels.
- Tout ce qui se lit fait au moins 15 pixels : dates, produits, surfaces, consignes, messages d’aide. 13 pixels est réservé aux étiquettes (pastilles, compteurs, surtitres, barre du bas, axes de graphiques, noms sur la carte).
- Un test échoue dès qu’une feuille de style sort de cette échelle ou met une phrase à 13 pixels.
- Planning : l’heure prend moins de place sur téléphone. Mode gants : elle passe au-dessus du travail, dont le nom n’avait que 64 pixels de large. Sous 350 pixels de large (385 en mode gants), le filtre passe sous les onglets.
- Carte : une étiquette s’affiche dès que son texte tient dans la parcelle ; le bord de la pastille peut dépasser un peu.
- « Aller plus loin » (Azote, PAC, Pilotage) : les lignes prennent toute la largeur, elles s’écrasaient à gauche.
- « Pourquoi ce chiffre » : « Fermer » n’est plus un bouton vert.

## 10.65.0 · Une page par outil, le chiffre d’abord — 2026-12-28

Deuxième volet du troisième lot de l’audit d’interface (`test-result-first.mjs`, `tests-visual/outils-menu.spec.mjs`, `tests-visual/ordinateur.spec.mjs`).

- Un outil s’ouvre toujours en page entière, avec une flèche qui nomme l’écran retrouvé. La feuille qui monte du bas est réservée à la saisie. La même barre d’onglets ouvrait tantôt l’une, tantôt l’autre.
- Paramètres : chaque réglage est enregistré au moment du changement, il n’y a plus de bouton « Enregistrer ». Une ligne par sujet, avec ce qu’on y trouve ; la recherche déplie la bonne. « Connexions », qui passait en premier, vient en dernier.
- Azote, PAC, Chiffres verts : le résultat ouvre la page (azote restant à apporter, éco-régime en euros, thèmes au seuil). L’avertissement tient en un mot, « Indicatif », qui se déplie. L’astuce vient après le chiffre, pas avant.
- Pilotage : la marge en grand, puis d’où elle vient, puis une ligne par question à déplier. L’écran faisait 11 700 pixels de haut, sous six boutons fixes ; ces boutons sont devenus des lignes en fin de page.
- Chiffres verts : sans gazole ni engrais saisi, l’écran ne dit plus « 0 t de CO2 ».
- Ordinateur : le menu de gauche reste affiché et utilisable dans tous les outils. Trésorerie et Facturation le cachaient. Les applis y portent leur nom sur tous les écrans, portables de 768 pixels de haut compris, et les cinq onglets tiennent sans défiler.
- Ordinateur, à partir de 1 280 pixels : la liste des parcelles reste à gauche de la fiche ouverte, avec sa recherche et ses filtres.
- Ordinateur : les boutons du bas prennent la taille de leur texte ; « Émettre la facture » s’étirait sur 1 400 pixels.

## 10.64.0 · Un outil, un nom ; un bouton, une couleur — 2026-12-28

Premier volet du troisième lot de l’audit d’interface, contrôlé sur tous les outils par `tests-visual/outils-menu.spec.mjs`.

- Le titre de l’écran est mot pour mot le libellé touché, dans le menu, sur l’accueil des applis et dans les raccourcis. Trente outils changeaient de nom en s’ouvrant : « Agriculture de précision » s’appelait aussi « Pilotage avancé » et « Pilotage de l’exploitation », « Conformité » s’ouvrait sur « Prêt pour un contrôle ? ».
- Deux écrans différents s’intitulaient « Registre phytosanitaire » : ils se nomment « Registre phyto » et « Registre officiel 2027 », et le « ? » du second ouvre enfin sa propre aide.
- Les cinq pages de Marchés portent chacune leur nom au lieu de « Marchés et veille ». L’onglet « Calendrier » devient « Échéances », pour ne plus se confondre avec celui du Planning.
- Le nom d’un onglet se retrouve dans le titre de sa page : « Sanitaire », « Actualités », « Coûts ». Hors de l’accueil, l’en-tête de Champs affiche « Champs », comme les autres applis.
- Tous les boutons d’action sont verts, dans les neuf applis. Ils étaient rouges dans Matériel (la couleur d’une suppression), gris dans Réglages, violets dans Gestion. La couleur d’une appli reste sur son icône et son onglet. Ce choix remplace celui de la 10.48.1.
- « Fermer » n’est plus jamais présenté comme l’action principale (20 écrans).
- « Mode gants » mène au réglage lui-même au lieu du haut de « Personnaliser ».

## 10.63.0 · L’accueil dit quoi faire, la parcelle confirme — 2026-12-28

Deuxième lot de l’audit d’interface (`test-accueil-jour.mjs`, `tests-visual/accueil-jour.spec.mjs`).

- Accueil, téléphone et tablette : le premier travail et ses boutons se voient sans défiler, même sur un écran de 320 × 568. Il fallait descendre de plus de trois écrans et ouvrir « Tout le reste ». Ordre par défaut : météo sur une ligne, plan du jour, prochaine action, puis la liste. L’ordre choisi dans « Personnaliser l’accueil » est maintenant suivi à la lettre, météo comprise : elle restait toujours en tête.
- Plan du jour : les parcelles du jour à la couleur de leur culture, pâles si elles sont à faire, pleines une fois faites, avec le numéro de leur ligne dans la liste. Un appui ouvre la carte. Le plan se cadre sur ces parcelles. Il s’efface quand la fenêtre est trop basse. Sur ordinateur, « Parcelles du jour » prend les mêmes couleurs et les mêmes numéros.
- Météo sur une ligne : température, pluie, vent et créneau de traitement. Un appui déplie les prévisions, et l’appareil retient ce choix.
- Le « + » annonce l’effet du bouton : « Enregistrer comme fait » si la date est passée ou du jour, « Planifier » sinon. Même chose pour une entrée au pré.
- Confirmation : la parcelle se remplit à la couleur de sa culture en moins d’une demi-seconde, avec l’avancement du chantier (« Blé tendre : 3 parcelles semées sur 4 »). « Annuler » reste à sa place et les lecteurs d’écran entendent la phrase entière. Sans contour de parcelle, le message reste simple. Rien ne bouge si les animations sont réduites.
- Pastille rouge : elle ne compte plus les travaux du jour ni la météo, déjà à l’écran, et revient à zéro quand on ouvre les notifications. Une alerte nouvelle, aggravée ou revenue compte de nouveau. Chaque exploitation a la sienne, sur chaque appareil.
- Thème sombre : le nombre de la pastille était écrit en sombre sur rouge foncé. Il est blanc.

## 10.62.17 · Le bon blé au bon endroit — 2026-12-27

Treize défauts relevés par l’audit d’interface, chacun avec son essai (`test-defauts-audit.mjs`, `tests-visual/defauts-audit.spec.mjs`).

- « Semis blé » sur une parcelle en soja enregistrait un semis de soja : la culture en place était recopiée. Elle vient maintenant du nom du travail (« Blé tendre » si c’est le seul blé de la ferme), sinon du semis prévu ou de la rotation. Rien n’est supposé pour « Semis » seul ou un couvert. Quatre cultures à toucher évitent de l’écrire. Même correction dans le formulaire complet, les habitudes et la dictée. **Les semis déjà enregistrés ne sont pas modifiés : vérifiez ceux de cette campagne.**
- Pilotage copiait toute la ferme une fois par parcelle avant de s’ouvrir. Avec 195 parcelles et 3 600 travaux, l’attente passe de 1,9 s à 0,15 s sur ordinateur.
- L’accueil annonçait des prestations à facturer, la Facturation répondait « Tout est à jour ». Les prestations récentes ont leur section dans « À faire », et les trois écrans comptent la même chose. Seuls les clients au-delà du délai restent signalés comme urgents.
- Téléphone : le message de confirmation s’affichait au milieu de la liste. Il se pose sur la barre du bas, ou au-dessus des boutons Micro et IA s’ils sont affichés.
- Notifications, téléphone : « Pas utile » passe sous le texte, qu’il serrait sur dix lignes.
- Ordinateur : le nom de la ferme et le titre de l’écran étaient cachés sous le menu de gauche.
- Accueil, « À surveiller » : les carrés gris sans légende sont retirés ; chaque alerte a son pictogramme.
- Gestion : les interrupteurs étaient étirés comme des boutons.
- Planning, téléphone : le nom d’un travail se lit sur deux lignes au lieu de « Curage des f… ».
- Saisie, filtre « Prairies » : un maïs pâturé une fois n’y est plus. La surface fourragère ne change pas.
- « Ma campagne » : « fin juil. 27 » ne se coupe plus entre deux lignes.
- Fiche parcelle : le fond n’est ambre ou rouge que s’il y a quelque chose à surveiller.
- Confirmations : « Enregistré : Récolte soja » au lieu de « Récolte soja enregistré ».

## 10.62.16 · La barre du bas partout, un menu court, vos parcelles d’abord — 2026-12-27

- Téléphone et tablette : la barre du bas reste là dans les outils. Avant, elle disparaissait dans tous ceux qui s’ouvrent en feuille ou en page, et il fallait fermer pour changer d’écran. L’onglet de l’appli ouverte est marqué. Elle s’efface dans les cinq outils qui sont un formulaire à enregistrer (Nouvelle mission machine, Personnaliser, Paramètres, Verrouillage, Opérateurs et échéances) et sur un téléphone couché, où la place manque.
- Menu profil : douze lignes au plus au lieu de 66. Les trois derniers outils ouverts sur cet appareil, Mes applis, Notifications avec leur nombre, l’équipe, le compte, les données, les réglages, le forfait et l’aide. Tous les autres outils sont dans « Tous les outils », dessous ; la recherche les trouve sans l’ouvrir.
- Première ouverture : le premier écran est la carte. On donne sa commune (ou « Autour de moi »), on touche ses parcelles PAC : chacune prend la couleur de sa culture, celle de la carte et de l’assolement, et le nombre d’hectares monte à côté. Le nom de l’exploitation se demande après, il est facultatif.
- Carte PAC : le total est au-dessus de la carte et les cultures choisies dessous, avec leurs hectares. Avant, il fallait défiler pour les voir sur un téléphone. Une légère vibration confirme chaque parcelle touchée, si les vibrations sont activées.
- Carte PAC, quand l’IGN ne répond pas : la recherche de commune attendait sans fin, et la carte jusqu’à une minute (20 s par millésime). Elles s’arrêtent après 10 et 20 secondes. Une phrase simple remplace le message technique, avec « Réessayer » et « Importer un fichier » ; la ferme d’exemple reste à portée. « Réessayer » reprend la même recherche ou le même endroit (après « Autour de moi », il réclamait une commune). Une recherche en retard n’efface plus la suivante.

## 10.62.15 · Les premiers pas, et un Planning qui va droit au but — 2026-12-27

- Matériel, première ligne du menu profil, ne s’ouvrait plus : `materiel-refonte.js` demandait à `fuel-ui.js` une fonction qu’il ne donnait pas. Un essai ouvre maintenant les 82 entrées du menu profil et les outils de chaque appli, sur téléphone et ordinateur (`tests-visual/outils-menu.spec.mjs`).
- Première ouverture : un écran (nom de la ferme et commune), puis la carte PAC. Avant, quatre fenêtres s’enchaînaient et la dernière laissait un écran vide. Le reste (activités, sauvegarde, installation) attend dans « Bien démarrer », et la carte sans parcelle dit quoi faire.
- « Vos données ne sont pas protégées… » s’affichait dès l’ouverture, ferme vide comprise. L’appli demande la protection au navigateur au premier travail ou à la première parcelle, sans message ; elle prévient une seule fois si le navigateur refuse. La fenêtre des forfaits ne s’ouvre plus d’elle-même avant cinq travaux, ni tant que le paiement n’est pas ouvert.
- Ferme d’exemple : une météo d’exemple datée du jour et de saison, calculée sans réseau et jamais mélangée à la vôtre ; montants de « Ma campagne » lisibles ; « Créer ma ferme » pour qui n’en a pas encore, « Revenir à ma ferme » sinon.
- Facturation et Travaux publics : le nom de votre exploitation remplace « mon exploitation ».
- Registre phytosanitaire, téléphone : trois boutons aux textes coupés en bas de l’écran. Il n’en reste qu’un, « Exporter le registre officiel » ; le PDF et le CSV sont en haut de la page.
- Nouveau travail : l’appli proposait de labourer une prairie permanente parce que c’était la dernière parcelle utilisée. Elle écarte les parcelles dont la culture ne va pas avec le travail (la liste les montre toujours toutes). Le nom de la parcelle est écrit à la dernière étape et dans le message d’enregistrement ; il n’y avait que « 1 parcelle ».
- Planning : une seule barre, Aujourd’hui, Semaine, Calendrier. Planifiés, retards, historique, équipe, tâches, chantiers, recherche et filtres sont derrière l’icône à côté, et le nom de la liste ouverte s’écrit sous la barre. Sur un iPhone 14, trois travaux tiennent à l’écran au lieu d’un.
- L’accueil initial est passé dans un module chargé à la demande (`onboarding-ui.js`).

## 10.62.14 · Des écrans vérifiés un par un — 2026-12-26

- Chaque écran a maintenant sa photo de référence : 31 écrans, sur téléphone et ordinateur, en clair et en sombre. GitHub les compare à chaque modification et refuse un écran qui change sans qu’on l’ait voulu. Les défauts ci-dessous ont été trouvés en regardant ces photos.
- Accueil : « Position de l’exploitation inconnue » et « Prévisions non chargées » s’écrivaient en blanc sur blanc en clair.
- Thème sombre : coches de « Mes activités » et de « Bien démarrer », logo du menu et poignée de la comparaison satellite étaient blancs sur blanc.
- Facturation, ordinateur : dans la fiche d’une facture ou d’un devis émis, l’aperçu était coupé à droite, montants compris. Il est maintenant à l’échelle de sa colonne, comme dans l’éditeur.
- Carte : toucher une culture dans la légende cadrait la parcelle sous la barre de recherche. Tous les cadrages laissent maintenant libre la bande du haut.
- Recherche : « maïs » listait sept outils parlant de « mois » ou de « moisson » avant la parcelle. Une faute reste tolérée à partir de cinq lettres.
- Téléphone : l’onglet Planning s’allume quand le Planning est ouvert (Accueil restait allumé), et les deux boutons du bas de la fiche parcelle ne touchent plus les bords.
- Ordinateur : « À faire aujourd’hui » n’est plus collé au bord de sa carte, le nom du menu profil est à côté de la pastille, et le trait noir à gauche de l’écran après un changement de vue au clavier a disparu.
- Contrôle d’accessibilité (`npm run a11y`) : la fenêtre des forfaits s’ouvrait devant chaque écran et il ne regardait qu’elle. Il la ferme, et signale aussi un texte de la même couleur que son fond.
- Essais d’écran : les données sont écrites avant d’ouvrir l’appli, plus pendant. La scène 3D du site a son contrôle à part, non bloquant.

## 10.62.13 · L’accueil s’ouvre tout en haut, audit de la maquette remis à jour — 2026-12-26

- Accueil, téléphone et tablette : après un rechargement (donc après « Mettre à jour »), la page s’ouvrait 35 px trop bas et le début de la météo restait caché sous l’en-tête (mesuré dans Chrome). Le navigateur gardait la suite en place pendant que la météo se remplissait ; le titre de la page, de nouveau rendu, le retient en haut.
- Accessibilité : ce titre « Aujourd’hui » était masqué avec l’ancien bloc de salutation depuis la 10.41, et les lecteurs d’écran ne trouvaient aucun titre sur l’accueil.
- Écran de lancement et couleur de barre (`manifest.webmanifest`, `index.html`) : fond d’Épuré (#f5f5f7) à la place de l’ancien crème.
- `npm run audit` : 16 points attendaient encore la maquette d’octobre, remplacée depuis (menu profil 10.25, accueil 10.41, style Épuré 10.48 et 10.49). Chacun contrôle maintenant l’écran actuel ; l’audit exige que l’élément soit affiché, et plus seulement présent dans la page, et regarde aussi l’accueil sur ordinateur. Correspondance point par point dans `AUDIT_MAQUETTE.md`.
- Le même audit ne compte plus comme erreurs les refus normaux du relais « veille » hors de GitHub Pages.
- Essai du lanceur (`tests-visual/applis.spec.mjs`) : il attendait 8 applis et s’arrêtait là depuis l’arrivée de Marchés (10.44) ; il en attend 9 et va de nouveau jusqu’au bout.

## 10.62.12 · Des mises à jour qui aboutissent — 2026-12-26

- Un seul fichier en échec sur 589 annulait l’installation de la nouvelle version : l’invite « Mettre à jour » n’apparaissait pas, et tout repartait de zéro à la vérification suivante, au moins 15 minutes plus tard. Chaque fichier est maintenant redemandé deux fois.
- « Mettre à jour » restait sans effet tant qu’une connexion longue vers un autre site était ouverte. Le service worker prenait toutes les requêtes externes sans rien en garder ; il les laisse maintenant au navigateur.
- Après chaque mise à jour, la même version se réinstallait en entier (3,2 Mo) et l’invite revenait. L’appli garde désormais la version déjà active.
- `npm run offline-check` publiait la nouvelle version juste après le retour du réseau, d’où un échec de temps en temps. Il vérifie en plus une connexion longue ouverte et l’absence de seconde installation.

## 10.62.11 · Retour au site en un appui — 2026-12-26

- Depuis un écran ouvert par un lien du site (« Essayer… », `?ouvrir=…`), « précédent » ramène au site en un seul appui, au même chapitre. Il en fallait deux à quatre : l’appli ajoutait à l’historique l’adresse du lien, son accueil, puis l’écran demandé.
- Tant que le visiteur n’a rien touché, l’écran ouvert remplace l’entrée d’arrivée. Dès son premier geste, chaque écran qu’il ouvre redevient une étape que « précédent » défait.

## 10.62.10 · La ferme d’exemple est remplie partout — 2026-12-25

- La facturation affichait 0 €, le registre « 0 complet » et le troupeau « 0 présents ». La ferme d’exemple a maintenant cinq factures dont deux à encaisser, un registre complet, des apports d’azote, 24 animaux avec leurs soins et leurs vêlages, cinq engins et quatre contrats de vente.
- L’accueil ne signale plus « 5 parcelles sans rendement ni prix » : les fourrages ont une valeur par tonne, et la part de récolte vendue n’est plus à 0 %.
- Tout reste juste quel que soit le jour de la visite : aucune facture en retard, aucun entretien dépassé, aucun soin en souffrance (vérifié sur 366 jours). Produits, numéros AMM, animaux et clients sont fictifs.
- Nouveaux liens `?ouvrir=exemple&ecran=…` (saisie, travaux, carte, parcelles, parcelle, facturation, registre, azote, troupeau, sante, materiel, tresorerie, marches, chantiers) : ils ouvrent un écran de la ferme d’exemple, jamais de la vraie.

## Site vitrine · Chaque écran s’essaie — 2026-12-25

- Chaque chapitre et chacune des huit applis a son lien « Essayer… » : il ouvre l’écran dont on parle, dans la ferme d’exemple déjà remplie. Sur téléphone, il se place sous le pouce, devant le bas de l’iPhone.
- En août, sur téléphone, les arcs de lumière ne traversent plus la ligne « Réseau retrouvé ».

## 10.62.9 · La ferme d’exemple a une vraie trésorerie — 2026-12-25

- L’accueil de la ferme d’exemple n’annonce plus une trésorerie négative : elle n’avait que des dépenses, sans solde ni recette.
- Elle a maintenant une année complète : ventes de blé, colza, maïs, soja et génisses, aides PAC, et les charges aux bons mois. Le point bas tombe en juillet, avant la moisson, et reste positif quel que soit le jour de la visite.
- Le solde de départ suit le mois : la même année se lit en décembre comme en mai.
- Les aides PAC de l’exemple comptent aussi dans ses marges par culture.

## 10.62.8 · Une ferme d’exemple au rythme des saisons — 2026-12-25

- La ferme d’exemple s’ouvre sur une journée normale : deux travaux à 8 h 30 et 14 h, une tâche, aucun retard. Avant, elle affichait quatre lignes « Retard » en rouge.
- Ses travaux suivent un calendrier de campagne, d’août à juillet. Avant, c’étaient ceux d’octobre toute l’année : un semis d’orge le jour de Noël.
- « Voir une ferme d’exemple », quand une visite d’un autre jour est encore ouverte, repart d’une ferme à la date du jour au lieu de montrer d’anciens travaux devenus des retards.

## 10.62.7 · La ferme d’exemple s’ouvre depuis le site — 2026-12-25

- Nouveau lien `?ouvrir=exemple` : il ouvre la ferme d’exemple, dans son espace à part. Les données de l’exploitation ne sont ni lues ni écrites, et « Revenir à ma ferme » ramène au point de départ.

## Site vitrine · Une arrivée soignée, et une ferme d’exemple à essayer — 2026-12-25

- Un lien vers un mois (`accueil.html#janvier`) y mène dès la première image. Avant, l’accueil s’affichait, la page défilait toute seule, le texte attendait sur un fond vide, puis la scène surgissait d’un coup.
- En attendant la 3D, chaque chapitre montre un fond aux couleurs de son mois ; la scène apparaît dessous, en fondu, et l’iPhone finit de monter.
- L’iPhone n’arrive plus avec un écran blanc : sa première capture est demandée avec la page, et la scène l’attend (2,5 s au plus). En 4G lente, simulée, elle arrive à 1,3 s au lieu de 4,4 s ; les modules, demandés ensemble, à 1,1 s au lieu de 1,6 s.
- Le grand titre de l’accueil ne s’éteint plus pour se rallumer pendant qu’on le lit.
- « Voir une ferme d’exemple » à l’ouverture, dans Démarrer et à la fin : l’appli s’essaie déjà remplie, sans rien saisir.
- Sur téléphone, les lamelles des forfaits passent à côté du nom : la section des tarifs raccourcit de 15 %.

## 10.62.6 · Plusieurs onglets ouverts en même temps — 2026-12-25

- Deux onglets de Parcelles ouverts au même moment (navigateur qui rouvre ses onglets, appli installée et onglet lancés ensemble) : l’un des deux affichait « Mode récupération, Parcelles n’a pas pu démarrer ». Depuis 10.62.5, un stockage modifié pendant l’ouverture arrêtait tout. L’appli relit maintenant les données depuis le début et repart de la version de l’autre onglet, sans jamais l’écraser (`Store.init`, six essais au plus, puis le même refus qu’avant).
- Mise à jour du format avec trois onglets ouverts : la sauvegarde d’avant conversion d’un onglet pouvait être retirée par un autre, et l’ouverture échouait. Elle est refaite ; aucune conversion ne se fait sans elle.

## Site vitrine · Un iPhone qui a du poids, un air propre à chaque saison — 2026-12-25

- L’iPhone ne glisse plus : il traîne un peu derrière son trajet, se penche en route, puis se balance une fois à l’arrivée avant de se poser. En pause, rien de tout cela.
- Flou de mouvement, comme sur un film : seul l’iPhone s’étale sur le chemin qu’il parcourt, le mur et les textes restent nets. À l’arrêt, l’image est aussi nette qu’avant. Il sert aussi quand on fait tourner l’iPhone dans la section des applis.
- Chaque chapitre a son air : poussière de semis en octobre, neige en décembre-janvier, giboulée de février à avril, pollen en mai-juin, balle de blé à la moisson, lueurs qui clignotent les nuits d’août. En route, le vent du trajet emporte les grains, et l’air du nouveau mois arrive avec sa lumière. Ils s’effacent derrière les textes et ne se voient pas sur un écran clair.
- Les blocs de l’écran se détachent l’un après l’autre, plus vite, avec un léger élan ; ils montaient tous ensemble, lentement.
- Couleurs plus franches, soleil bas qui a du volume et une lueur plus large.
- De septembre aux applis, le menu clair coupait la nuit d’un trait : son fond reste plein, son bord se fond maintenant dans la page.
- Même coût de calcul qu’avant, à la mesure près : le mur n’est plus calculé là où l’iPhone le cache. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · Des passages d’un mois à l’autre refaits, plus fluides — 2026-12-25

- D’un chapitre au suivant, la lumière du nouveau mois gagne le mur cannelure après cannelure, du côté où va l’iPhone, et l’écran du téléphone change au passage de ce front. Avant, les couleurs se mélangeaient et le drapé tourbillonnait.
- Les textes ne se croisent plus et ne passent plus derrière le menu ni sur l’iPhone : l’un s’efface sur place, l’iPhone traverse, l’autre se pose bloc après bloc. Un lien de la frise qui saute des chapitres y va tout droit, sans feuilleter les mois passés.
- Fluidité : la page, les textes et la scène avancent dans la même image (deux boucles se suivaient avec une image de retard). Captures décodées hors du fil principal et envoyées à la carte graphique à l’arrêt seulement, vidéos prêtes d’avance, nuanceurs compilés sans bloquer la page puis essayés une fois avant l’arrivée du visiteur.
- Netteté : une machine qui peine dessine moins fin pendant le trajet seulement, et l’image redevient pleine dès l’arrivée (`site/saisons/cadence.js`). La finesse perdue ne revenait jamais, et chaque baisse figeait l’image.
- Halo lumineux plus doux et moins coûteux, dégradés sombres sur dix bits par couleur. L’iPhone monte avec la page claire à la fin de l’année.
- Plus bas, étapes, forfaits et questions finissent de monter en entrant dans l’écran, au rythme du défilement (navigateurs récents).
- Corrigé : bande noire qui revenait entre septembre et les applis, petit saut de l’iPhone en quittant l’ouverture, assombrissement qui changeait d’un coup autour d’août, chapitres cachés aux lecteurs d’écran, page qui reculait sous un doigt resté posé, chapitre perdu quand la fenêtre changeait en plein trajet, vidéo qui continuait après la perte de la carte graphique. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · Un geste, une étape, et une image nette — 2026-12-25

- L’année se parcourt chapitre par chapitre : un cran de molette, un coup de doigt, une flèche ou la barre d’espace, et la page va seule de décembre-janvier à février-avril. Il fallait faire défiler 14,6 écrans pour traverser l’année, il en reste 8, un geste chacun. L’élan d’un pavé tactile ne compte qu’une fois ; un geste à rebours fait demi-tour ; des applis aux questions, la page se lit librement (`site/saisons/pas.js`).
- Devant chaque étape, la suite se joue seule : blocs qui se détachent, saisies d’août qui partent, icône qui se pose à la fin. En pause, on change de chapitre d’un coup, sans mouvement.
- Netteté : la scène est affichée à la définition exacte de l’écran (un iPhone n’en recevait que 44 % des pixels), dessinée plus fine qu’affichée sur un écran ordinaire, puis réduite par un filtre qui garde les contours francs. Sur une machine lente, la finesse baisse moins, et seulement si cela aide.
- Corrigé : bande noire en travers de la scène quand le menu clair ou la section des applis la recouvrait (vue dans Chromium), liseré fantôme autour des blocs soulevés, reflets en pointillés sur les bords du téléphone, menu clair posé sur la nuit en fin de page, iPhone couché qui perdait la 3D en arrivant par un lien. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · Les douze lamelles servent à quelque chose — 2026-12-24

- Les lamelles restent dans tous les chapitres : petites, au-dessus des mois, à la hauteur de la durée du jour, celles du chapitre allumées. Sur téléphone, un seul repère (« févr. – avr. ») remplace les noms qui se touchaient ou sortaient de l’écran.
- Tarifs : « Et ensuite, combien serez-vous ? ». Une lamelle par personne, au doigt, à la souris ou au clavier ; le forfait et son prix suivent les limites de `pricing.js`.
- « Vos données » devient une section de nuit : un dessin montre ce qui reste dans le téléphone, ce que l’appli demande au réseau, la copie d’un compte et ce qui ne sort jamais (`site/saisons/donnees.js`). Les trois étapes pour démarrer se posent sur la carte.
- Fin de page : l’icône se pose sur l’iPhone, puis l’appli s’ouvre. Soleils adoucis, plus de disque coupé par le bord.
- Textes : registre phytosanitaire au format officiel 2027 et ses exports, reprise des données existantes, qui fait Parcelles. Corrigé : la légende de l’ouverture recouvrait le texte sur la plupart des ordinateurs portables, menu translucide où les titres se devinaient, texte sous l’iPhone à 320 px. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · Lamelles de jour et carte à toucher — 2026-12-24

- Le langage des douze lamelles tient toute la page : elles se lèvent entre la nuit et le jour, éclairent les applis derrière l’iPhone à la couleur de chacune, et comptent les utilisateurs des forfaits. Les vides entre les chapitres sont resserrés.
- L’iPhone se tourne au doigt ou à la souris, dans l’année comme dans les applis ; un demi-tour passe à l’appli voisine. Les huit descriptions sont dans la page, avec précédent et suivant.
- « Vos parcelles sont déjà sur la carte » devient une vraie carte à toucher : parcellaire imaginaire de 81 parcelles, relevé des hectares qui suit, clavier et lecteur d’écran compris. Tracé : `node tools/make-parcellaire.mjs`.
- « Vos données restent à vous » : un registre en quatre lignes, conforme à la page Confidentialité, y compris ce que le gérant voit des comptes synchronisés. Conditions, Confidentialité et page 404 prennent l’identité du site (`site/annexes.css`), sans changer un mot de leur texte.
- Corrigé : noms des mois et bulles coupés au survol de l’ouverture, écran blanc quand une capture n’arrive pas (l’iPhone reste en veille, puis s’allume), prix qui changeait de format, anneau de focus peu visible sur fond clair, débordements à très petite largeur ou en texte agrandi. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · Audit complet — 2026-12-24

- Chaque chapitre a son cadrage et sa lumière : le texte et l’iPhone changent de côté, un soleil suit l’année derrière le verre (bas l’hiver, haut l’été, lune en août). À la fin, les douze lamelles se rouvrent et l’icône se pose sur l’iPhone.
- Nouvelles sections « Vos parcelles sont déjà sur la carte » (trois étapes), « Gratuit aujourd’hui » et « Questions ». Menu complet sur téléphone et tablette étroite.
- Plus rapide : écrans en WebP (1,1 Mo au lieu de 2,7), seuls l’écran affiché et son voisin sont chargés, la scène s’endort quand rien ne bouge. La mise en page ne saute plus au défilement.
- Plus solide : la scène revient après une perte du contexte graphique, un changement de réglage d’animation ou une rotation ; modules versionnés par une table d’importation ; contraste forcé et impression pris en charge ; iPhone couché et tablette recadrés.
- Titre, description, image de partage et données structurées refaits. Captures et image de partage : `node tools/make-site-media.mjs`. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · iPhone 18 Pro et écrans refaits — 2026-12-24

- Le téléphone est modelé aux cotes de l’iPhone 18 Pro : châssis en aluminium, bouton de l’appareil photo, plateau à trois objectifs, écran de 402 × 874 points.
- Les huit applis se parcourent au doigt ou au clavier : l’iPhone se retourne sur l’écran choisi. Marchés montre les cours, qui manquaient.
- Tous les écrans sont refaits dans une ferme d’exemple complète (`tools/site-farm.mjs`) : quinze parcelles, un calendrier de cultures, registre, soins, trésorerie, chantiers et cours fictifs. Les vidéos de la saisie et de la carte montrent les touchers.
- Corrigé : menu illisible sur les sections claires quand la 3D est coupée, débordement sur petit écran, téléphones de l’équipe coupés sur mobile, reflets en pointillés sur le cadre. Tarifs, données et logo repris.
- Captures et vidéos : `node tools/make-site-media.mjs`. L’appli, son cache et son numéro de version ne changent pas.

## Site vitrine · « Douze mois de ferme dans la poche » — 2026-12-24

- Nouvel accueil du site (`site/accueil.html`, même adresse) : douze lamelles de verre, une par mois, dont la hauteur suit la durée du jour, puis l’année d’octobre à septembre racontée au défilement par un téléphone en 3D et les vrais écrans de l’appli. Suivent les huit applis, les tarifs au mois ou à l’année, les données et la marque en volume.
- Studio 3D dans `site/saisons/`, en WebGL2 sans dépendance ni appel extérieur. Sans WebGL2 ou avec les animations réduites, la même page reste immobile et chaque chapitre montre sa capture. Bouton de pause.
- Textes corrigés : plus de « trois touchers », facturation annoncée dès le forfait Équipe, services extérieurs interrogés sans compte (météo, carte, zones vulnérables) annoncés, compte demandé pour écrire au support.
- L’appli, son cache et son numéro de version ne changent pas. Tests : `test-site-saisons.mjs` (page), `test-site.mjs` (médias, liens, adresse, service worker), `tests-visual/site-recit.spec.mjs` (scène en marche et repli).

## 10.62.5 · Intégrité des données locales — 2026-12-23

- La restauration du cloud enregistre ensemble les données et les pièces jointes.
- Les modifications concurrentes d'une même fiche ou d'une rotation sont refusées plutôt qu'écrasées.
- Le changement d’espace et la migration au démarrage vérifient les données présentes avant d'enregistrer ; une sauvegarde de migration est contrôlée avant conversion.

## 10.62.4 · Accès et partages — 2026-12-21

- Renforce les droits des liens clients, des accès Terrain et des fiches ouvertes par QR.
- Un QR remplacé est retiré au moment où le nouveau est publié. Les anciens QR encore valides restent lisibles.
- Renforce les contrôles de la synchronisation, de la restauration et de l’import.

## 10.62.3 · Import des parcelles SHP — 2026-12-20

- Les fiches supprimées dans un fichier DBF ne décalent plus les noms et les contours des parcelles dans l’aperçu.
- Si le SHP et le DBF ne contiennent pas le même nombre d’entrées, le lot est refusé avec un message qui invite à les réexporter ensemble. Fichiers séparés et ZIP pris en charge.

## 10.62.2 · Zoom satellite — 2026-12-19

- Au zoom maximal, le fond satellite reste visible en agrandissant l’image du dernier niveau disponible.

## 10.62.1 · écrans de la 10.62 alignés sur le reste de l’appli — 2026-12-19

- Registre phytosanitaire, accès de l’équipe, fiches et consignes, document unique, chantier en direct, bulletins de santé du végétal et page terrain : champs, listes et zones de texte arrondis comme dans le reste de l’appli (plus de champs carrés), boutons en pilule à la couleur de l’appli, cibles d’au moins 44 px.
- Thèmes sombre et cabine de nuit respectés partout, page terrain comprise (elle suit le thème choisi sur l’appareil).
- Fiches et consignes : boutons Modifier, Dupliquer et Supprimer sur une grille régulière.
- Page terrain : le message d’erreur de l’accès s’efface dès que l’on corrige la saisie.
- Vérifié avec la sonde CVDS en clair, sombre et nuit, à 390 et 1280 px.

## 10.62.0 · registre 2027, équipe sans compte, chantier en direct — 2026-12-18

- **Registre phyto officiel (2027)** : `phyto-register.js` + `phyto-register-ui.js`, les 26 champs de la notice du ministère du 22/09/2026, dans l’ordre (tableau 3.1). Dates JJ/MM/AAAA, stade BBCH à 2 chiffres, SIRET de l’exploitation et du client d’une ETA, îlot, n° de parcelle, code commune INSEE ou GPS, bio oui/non (à la date du traitement, d’après « Bio depuis »), codes OEPP des cultures (`oepp-codes.js`). Fichiers CSV, XML et JSON, PDF à relire ou à envoyer au client. Ce qui manque est listé et se complète sur place. Les tableaux C et D (semences traitées, semis) ne sont pas faits.
- Corrections d’un traitement enregistré : motif obligatoire, ancienne valeur, date et auteur gardés dans `phytoRevisions` (`phyto-revisions.js`, appelé par `state.js`). Un traitement de moins de 5 ans ne part plus définitivement de la corbeille.
- Fiche de parcelle : n° de parcelle dans l’îlot, code commune INSEE, conduite bio et date de passage en bio. Fiche client : bouton « Registre phyto 2027 ».
- **Accès sans compte** (`field-access*.js`, page `terrain.html`) : un lien et un code à 6 chiffres donné de vive voix, valables jusqu’à une heure ou une date. La personne voit son travail du jour, ses fiches et le chantier suivi, jamais les clients, les prix ni le reste de la ferme ; ses heures, travaux faits et remarques arrivent dans « Retours du terrain » à valider. Le code n’est jamais stocké (HMAC dans le Worker), 50 essais au plus.
- **Chantier en direct** (`live-site*.js`) : un poste par personne, carte commune, appel de benne, appel à l’aide (son et vibration), pesées avec photo du bon, bilan PDF et déclaration de la récolte par parcelle à la clôture. La position n’est partagée qu’après accord, seule la dernière est gardée, effacée à la clôture ; le reste est effacé 30 jours après. Même écran dans l’appli et sur `terrain.html`.
- **Fiches et consignes par machine** (`machine-sheets*.js`, `read-acks.js`) : réglages, sécurité, entretien, protocole, avec « J’ai lu ». Publiées, elles s’ouvrent par le QR de l’engin sans compte (`terrain.html#fiche/<jeton>`). Une fiche qui contient un téléphone, un e-mail ou un code ne peut pas être publiée.
- **Document unique** (`duer*.js`) : unités de travail, risques notés, mesures, versions figées (PDF), avis d’affichage, fiches à lire par l’équipe, rappel de mise à jour annuelle dès 11 salariés, ligne dans Conformité.
- **Bulletin de santé du végétal** (`bsv*.js`) : bulletins de votre région pour vos cultures, via le relais veille (`/bsv`). « Me prévenir » signale un nouveau bulletin à l’ouverture de Parcelles.
- À déployer **avant** de publier : `firestore.rules`, `storage.rules` et `firestore.indexes.json` ; le Worker des clés d’accès (`/field/*`, `/push/site`, purge quotidienne : ajouter un déclencheur cron) ; le relais veille (`/bsv`). Sans eux, les accès sans compte, le chantier en direct et les bulletins restent indisponibles ; le reste marche.

## 10.61.3 · demandes des clients sur téléphone — 2026-12-15

- Écran « Demandes des clients » : les boutons d’une demande (Voir le travail, Appeler, Position, Rattacher à…) passent à la ligne au lieu de sortir de l’écran ; « Rattacher à… » était caché. La règle générale `.stack-list>.list-row>div:last-child:has(>.small-button){flex:none}` de `design-v3.css` l’emportait sur `client-requests.css` (?v=2).
- Une demande faite sur une parcelle PAC n’affiche plus « Lieu non précisé ».
- Page de demande du client : sur iPhone, le champ « Date souhaitée » dépassait du cadre (contrôle natif de Safari). Même correctif que dans l’appli. Vérifié avec la sonde CVDS à 390 px, en clair et en sombre.

## 10.61.2 · parcelles PAC des demandes de clients — 2026-12-14

- Quand le client touche ses parcelles sur la carte PAC de sa page de demande, la demande garde ces parcelles (identifiant, culture, surface, contour ; 10 au plus) dans un champ facultatif `rpgParcels`, le contour en texte JSON arrondi au micromètre de degré (20 000 caractères au plus par parcelle).
- Côté ETA, la demande liste les parcelles PAC. « Planifier » enregistre le travail directement sur elles : elles sont ajoutées à l’exploitation en « Prestation », sans client (une parcelle déjà présente n’est pas recréée). « Rattacher à {client} » les rattache au client de la demande ; si sa fiche a disparu, un client du même nom est repris ou créé avec le nom de la demande. Le lien de demande du client est mis à jour.
- `firestore.rules` à redéployer avant de publier la page de demande : sans cela, une demande avec parcelles PAC est refusée. Les anciennes pages (sans le champ) restent acceptées.

## 10.61.1 · couleurs des cultures bien distinctes — 2026-12-11

- Nouvelle palette des cultures : blé doré, orge brune, maïs rouge orangé, colza jaune vif, tournesol framboise, prairie permanente vert foncé, prairie temporaire vert clair, luzerne turquoise, soja violet, pois bleu… (avant : cinq jaunes orangés et deux verts voisins). L’écart minimal entre cultures courantes est contrôlé par `test-crop-colors.mjs`, en aplat et posé sur la photo aérienne.
- Une seule table (`crop-colors.js`) pour la carte, les listes, l’assolement, la fiche et les plans ; `app.js` et `map.js` en avaient chacun une copie.
- Contours PAC/RPG : chaque parcelle prend la couleur de sa culture (ils étaient tous jaunes), avec un trait sombre en tirets pour les distinguer des vôtres. Rappel des couleurs dans Couches › « Couleurs des cultures ».
- Les tests de la 10.61.0 (`test-bottes-equipe.mjs`) étaient absents de `npm test` : ajoutés.
- Remplissage des parcelles un peu plus soutenu sur la carte. L’image des cultures de l’IGN garde ses propres couleurs.

## 10.61.0 · bottes au champ, échéances d’entretien, lots et équipe prévenue — 2026-12-10

- Bottes au champ (Carte › Outils › « Bottes », ou un repère « Tas de bottes ») : on pose un tas de paille, foin ou enrubannage sur la carte ou à sa position, avec son nombre de bottes. La bulle du tas propose l’itinéraire et « Rentrer » (tout ou partie), qui ajoute les bottes à un article de stock compté en bottes. Un tas vidé quitte la carte. Aucune règle Firestore à redéployer (entité `points`).
- Terminer un pressage ou un enrubannage demande le produit et le nombre de bottes, prérempli par les tas posés, affiche les bottes par hectare et enregistre la récolte. Une récolte déjà saisie à la fauche (moins de 21 jours) est complétée, pas doublée. Nouveau type « Paille » dans les récoltes, jamais compté dans le bilan fourrager.
- Entretien : une échéance par opération (vidange, graissage, courroies…), en heures, à une date ou en bottes pour une presse ; la première atteinte compte. Bloc « À prévoir » sur la fiche de l’engin. Le compteur de bottes avance avec les pressages terminés. `maintenanceDue` et `maintenanceDate` de l’engin suivent la prochaine échéance (accueil, calendrier, rappels).
- Troupeau : « Pesée » propose un lot entier, avec le dernier poids et le gain quotidien calculé pendant la saisie. « Déplacer le lot » permet de confier le déplacement à quelqu’un (date, consigne) ; terminer la tâche déplace le lot.
- Équipe : la personne à qui l’on confie un travail est prévenue, et celle qui l’a confié l’est quand il est terminé, même appli fermée (Consignes & heures › « Me prévenir sur cet appareil »). Il faut un compte sur l’exploitation. Worker à redéployer : routes `/push/team`, `/push/team/subscribe`, `/push/team/unsubscribe`.
- Parcelles PAC/RPG : les contours se chargent en déplaçant la carte (à la place du rayon de 5 ou 10 km). Nouvelle couche « Image des cultures » (IGN), visible de loin. Un contour propose aussi « Ajouter et saisir un travail ».
- Bulles de la carte : leur titre et leur croix ne passent plus sous la rangée légende et boutons (défaut trouvé par la sonde CVDS, tous types de repères).
- Le formulaire d’entretien est sorti d’`app.js` (chargé à la demande). Vérifié par un parcours de 19 contrôles en clair, sombre et Cabine de nuit (390 et 1280 px) avec la sonde CVDS. Tests : `test-bottes-equipe.mjs`.

## 10.60.2 · planning de l’équipe dans la page — 2026-12-10

- Le planning de l’équipe devient l’onglet « Équipe » de Planning, à côté d’Aujourd’hui, Planifiés, En retard et Historique : le tableau s’affiche dans la page (plus de fenêtre), donc plus grand et plus lisible. Le bouton « Planning équipe » de la barre d’outils disparaît ; celui de Consignes & heures ouvre l’onglet.
- Une seule grille pour tout le monde, sur téléphone comme sur grand écran : une colonne par salarié, une ligne par heure, chaque travail en bloc plein à la couleur de la personne (heure, travail, parcelle, matériel). Sur téléphone, trois personnes tiennent à l’écran, les suivantes en faisant glisser le tableau.
- Toucher le nom d’une personne en tête de colonne n’affiche que son planning ; le toucher à nouveau (ou « Toute l’équipe ») revient à tout le monde. « Ajouter une tâche » est à côté du jour ; « À répartir » tient sur une ligne.
- Les cinq onglets tiennent sur téléphone sans points de suspension. Vérifié avec la sonde CVDS (clair, sombre, Cabine de nuit, 390 et 1280 px) : aucun défaut sur la grille en grand écran.

## 10.60.1 · planning de l’équipe redessiné — 2026-12-10

- Planning de l’équipe refait dans le style Épuré : jour dans une pastille (‹ jour ›, « Aujourd’hui », « Revenir à aujourd’hui »), résumé (personnes, travaux, à répartir), une puce par personne avec son avatar coloré à la place du menu « Afficher ».
- Les travaux confiés à personne sont regroupés au-dessus, dans « À répartir » : on touche un travail pour le confier.
- Sur grand écran, vrai agenda : chaque personne a sa couleur, une carte couvre toute sa durée (8 h 30 – 12 h occupe ses quatre heures), ligne rouge de l’heure actuelle, de 7 h à 19 h (élargi si un travail déborde). Les cases vides restent sans « + » tant qu’on ne les survole pas ; une case occupée ne se touche que par sa carte.
- Sur téléphone, un agenda par personne (heure à gauche, travaux dans l’ordre de la journée) avec un bouton « + » pour lui ajouter une tâche, au lieu d’une grille où l’on ne voyait qu’une colonne.
- Ajout au planning : « Qui s’en occupe ? » en puces avec avatars, début et fin côte à côte, dans l’ordre quoi / qui / quand puis parcelle. Bouton « Envoyer par SMS ».
- Vérifié avec la sonde CVDS en clair, sombre et Cabine de nuit (390 et 1280 px) : aucun défaut de contraste, plus de cases d’ajout cachées sous les cartes (20 signalements « recouvert » avant, il ne reste que du contenu sous le pied de la fenêtre).

## 10.60.0 · planning de l’équipe, parcelle PAC dans les demandes d’ETA — 2026-12-09

- Planning de l’équipe (onglet Travaux › « Planning équipe », ou Consignes & heures) : grille du jour avec une colonne par personne et une ligne par heure (6 h à 20 h, plus « Sans heure »). Un travail occupe les heures de son début à sa fin. La colonne « À répartir » montre les travaux du jour confiés à personne. Navigation jour par jour.
- Menu déroulant « Afficher » : tout le monde, ou une seule personne pour ne voir que son planning.
- Toucher une case vide ajoute une tâche pour cette personne à cette heure. On choisit Semis, Traitement, Fertilisation… ou on écrit ce que l’on veut sur la ligne « Autre travail ». Avec une parcelle, c’est un travail prévu ; sans parcelle, une tâche libre. Toucher une tâche permet de la confier à quelqu’un d’autre, de changer ses heures ou sa consigne. « Ajouter une personne » complète l’équipe (préférence `teamPeople`).
- Demande de travail à une ETA (`demande.html`) : « Montrer la parcelle sur la carte (PAC) » affiche la photo aérienne IGN avec les contours du RPG. Le client touche sa ou ses parcelles (10 au plus) : numéro PAC, culture et surface remplissent le lieu, la surface et la position de la demande. Les champs envoyés ne changent pas, donc rien à redéployer côté règles Firestore.

## 10.59.0 · site vitrine (phase 10) — 2026-12-09

- Nouveau site vitrine, servi à `/Parcelles/site/` (dossier `site/`, hors de l’appli et de son cache hors connexion) : héros « Parcelles » avec un téléphone qui suit la souris et montre une saisie en vidéo, bandeaux de 20 captures qui glissent avec la page, texte révélé lettre par lettre, les 8 applis, trois usages en cartes empilées (grandes cultures, élevage, ETA et travaux publics) avec vidéos, tarifs, aide (infographies de la Découverte et guides, tirés de l’appli), vos données et RGPD, contact. Mouvements inspirés d’un modèle « portfolio 3D » (fond noir, police Kanit, titres géants en dégradé), écrits sans bibliothèque et coupés si l’on réduit les animations.
- Images et vidéos produites par `node tools/make-site-media.mjs` à partir de la ferme d’exemple (captures Épuré clair, vidéos WebM VP9 de 7 à 10 s avec leur affiche JPEG, enregistrées image par image puis encodées par le ffmpeg livré avec Playwright). Police Kanit servie depuis `site/fonts/` (licence OFL jointe) : aucune ressource chargée chez un tiers.
- Liens d’ouverture de l’appli : `?ouvrir=support`, `suggestions`, `aide`, `forfaits` ou `decouverte` ouvre directement l’écran voulu, puis le paramètre est retiré de l’adresse. Le contact du site passe par le support de l’appli (aucun formulaire public, aucune adresse personnelle affichée).
- Première page du site refaite en récit au défilement (techniques reprises d’un modèle « scroll fly-in ») : la scène reste épinglée pendant que l’on fait défiler, le téléphone posé sur le titre PARCELLES grandit jusqu’à remplir l’écran, la vidéo de la carte y défile image par image au rythme du défilement (images mises en cache au chargement), deux tuiles d’applis frôlent la caméra, une phrase sort du flou mot à mot, un texte s’écrit sur la carte avec quatre repères à toucher, puis une carte vitrée compte les travaux d’une ferme d’exemple à côté de cinq points forts. Menu fixe, panneau qui remonte par-dessus la fin du récit, chiffres comptés sous « Les applis », forfaits qui s’inclinent sous la souris. Sans script ou si l’on réduit les animations, seul le premier écran s’affiche, immobile.
- Récit retravaillé : vidéo tournée pour lui (`video-recit`, vol au-dessus des parcelles de la ferme d’exemple puis fiche de Les Noues), repères et carte vitrée tirés de cette ferme (5 parcelles, 34,1 ha, travaux du jour), bouton « Essayer Parcelles » dès le premier écran, menu sur téléphone, points forts accessibles au clavier, boucle d’animation arrêtée hors de l’écran. Si l’on réduit les animations, la phrase et les points forts s’affichent sous le premier écran. Feuille et script du site versionnés (`?v=`) : un service worker de l’appli antérieur à 10.59 servait l’ancienne mise en forme. Test Playwright `tests-visual/site-recit.spec.mjs`.
- Correctif du même jour : la page du site est `site/accueil.html` (`site/index.html` y renvoie). Une appli installée encore en 10.58.3 ou avant (mise à jour pas encore appliquée) remplaçait `/site/` par l’appli sans mise en forme ; elle laisse passer `accueil.html`. Adresse à partager : `/Parcelles/site/accueil.html`.
- Service worker : les adresses sous `site/` passent toujours par le réseau ; avant, une personne ayant installé l’appli aurait vu l’appli à la place du site. `sitemap.xml` cite le site. Tests : `test-site.mjs` (liens, médias, prix identiques à `pricing.js`, liens `?ouvrir=`, passage du service worker, aucune ressource tierce), `test-static.mjs` admet le dossier `site/` et ses seules extensions de site.

## 10.58.3 · aide à distance sans stockage de fichiers, suppression complète des réponses du forum — 2026-12-09

- Aide à distance d’une exploitation locale : si la copie des données ne peut pas partir (Firebase Storage pas activé sur le projet, ou copie de plus de 50 Mo), l’accès s’ouvre quand même avec le seul diagnostic, et l’utilisateur en est prévenu (avant : l’accord échouait).
- Index Firestore `replies.authorUid` (groupe de collections, `firestore.indexes.json`) : la suppression d’un compte efface aussi ses réponses sous les sujets des autres. Déployé.
- Déployé le 2026-12-09 : règles Firestore, index, Worker (contrôle des comptes vérifié de bout en bout sur deux comptes jetables). Règles Storage non déployées : Storage n’est pas activé sur le projet.

## 10.58.2 · espace gérant : aide à distance avec accord, contrôle des comptes, raccourcis, mobile — 2026-12-09

- Aide à distance, **avec l’accord de l’utilisateur** : Aide › Support › « Aide à distance » ouvre l’accès pour 24 h au plus (propriétaire d’une exploitation cloud, ou titulaire d’une exploitation locale avec envoi facultatif d’une copie de ses données). L’appli rappelle au lancement que l’accès est ouvert (« Arrêter ») ; à l’échéance, l’accord et la copie sont effacés. Nouveaux fichiers servis : `support-access.js`, `support-access-ui.js` (dans `CORE`).
- Espace gérant › « Fiche compte » (depuis la fiche client, l’encadré du support) : identité, exploitations, diagnostic envoyé par l’appli (version, appareil, espace, service worker, envois en attente, conflits, dernières erreurs), commandes à distance (synchroniser, renvoyer le diagnostic, recharger, nettoyer le cache ; l’utilisateur voit un message), « Ouvrir les données » : fiches par type, recherche, correction des champs simples et restauration d’une fiche supprimée, écrites au format de la synchronisation (l’appli les reçoit normalement). Chaque lecture, correction et commande est inscrite au journal.
- Contrôle du compte : lien de mot de passe, déconnexion partout, suspension et réactivation, **suppression complète** (aperçu de ce qui sera effacé, saisie de l’adresse, case « prévenu ») : exploitations possédées et leurs données, fichiers, appartenances, messages du support, sujets du forum, clés d’accès, puis compte de connexion. Worker : routes `/admin/account/*`. **Redéployer le Worker** (voir `PASSKEYS_SETUP.md` § 2 ter).
- Raccourcis clavier (`/`, `g` puis une lettre, `j`/`k`, `r`, `?`) et vue mobile de l’espace gérant (onglets défilants, fenêtres plein écran).
- Firestore : `supportAccess`, lecture et correction des fiches pendant l’accord (`supportGranted`). Storage : `supportCopies`, pièces jointes lues pendant l’accord. **Déployer `firestore.rules` et `storage.rules` avec cette version.** Tests : `test-admin.mjs` (30), 2 tests de règles de plus.

## 10.58.1 · espace gérant : activité, annonces, demandes RGPD, étiquettes — 2026-12-09

- Nouvel onglet « Activité » : versions installées (version publiée en tête, comptes venus depuis 30 jours mais pas à jour), fidélité par mois d’inscription (part des comptes revenus après 7, 30 et 90 jours, indicateur approché), résiliations par mois avec leur taux, fonctions utilisées (part des comptes qui ont au moins une fiche de travaux, pâturage, matériel, stocks…).
- La fiche de compte envoie désormais le **nombre** de fiches par grand type (`features`, 17 types, jamais leur contenu) ; page Confidentialité inchangée sur le fond (aucune donnée agricole).
- Tableau de bord : « Abonnés payants sans visite depuis 14 jours » et « Demandes RGPD en cours » avec l’échéance.
- Annonces (`announcements`, onglet « Annonces ») : titre, texte, public (tout le monde, essai, payants, sans forfait, Solo, Équipe, ETA), niveau, début et durée (90 jours au plus) ; arrêter ou supprimer ; inscrites au journal. L’appli les lit au lancement sans compte (API REST, au plus toutes les 6 h) et montre chacune une seule fois (« Lire »).
- Demandes RGPD : Aide › Support › « Mon compte » propose « Une copie de mes données » ou « La suppression de mon compte » ; le gérant les filtre (« RGPD ») avec l’échéance légale d’un mois.
- Étiquettes libres sur les clients (`clientTags`, fiche client), filtre par étiquette, recherche et export CSV.
- Firestore : `announcements` (lecture publique), `clientTags`, champ `request` des messages, `features` de la fiche de compte. **Déployer `firestore.rules` avec cette version.** Nouveau fichier servi : `announcements.js` (dans `CORE`). Tests : `test-admin.mjs` (27), 1 test de règles de plus.

## 10.58.0 · espace gérant : plus rapide, support en direct, réponses types — 2026-12-09

- Plus rapide et moins de lectures Firestore : les données de l’espace gérant restent en mémoire pendant la session (30 min) ; rouvrir la page ou changer d’onglet ne relit que les fiches de compte revues depuis. Nouveau bouton « Actualiser » en haut pour tout relire.
- Les conversations du support ne sont plus toutes lues au démarrage : « Voir la conversation » la charge à la demande (et automatiquement avant « Répondre dans l’appli »).
- Plus de plafond caché : messages du support et journal se chargent par 100, avec « Charger les 100 plus anciens ».
- Nouveaux messages et relances en temps réel (écoute des messages « Nouveau ») : la liste se met à jour, ou un avis « Afficher » apparaît si vous êtes en train d’écrire ; écoute coupée quand la page est cachée.
- Support : pastille « Attend depuis 3 h / 2 j » (orange au-delà de 48 h), ordre « Plus longue attente » ou « Plus récents », vue « Par personne », délai moyen et médian de première réponse sur 30 jours (aussi en tuile du tableau de bord), encadré client à côté de chaque message (exploitation, forfait, dernière visite, parcelles, version, appareil, « Ouvrir la fiche »).
- Réponses types (`adminTemplates`) : créées, modifiées et supprimées dans le support, insérées depuis le formulaire de réponse ; `{nom}` devient le prénom de l’utilisateur.
- Firestore : `adminTemplates`, `firstRepliedAt` sur les messages (posé une fois, heure du serveur). **Déployer `firestore.rules` avec cette version.** Tests : `test-admin.mjs` (21), 1 test de règles de plus.

## 10.57.2 · espace gérant : conversation du support, actions sur les forfaits, modération, journal — 2026-12-09

- Support en conversation : chaque réponse du gérant s’ajoute à un fil (`supportMessages/{id}/thread`), « Marquer Résolu » au choix ; l’utilisateur voit tout le fil dans « Mes messages » et peut « Répondre » (le message repasse « Nouveau », même délai anti-spam de 30 s que le forum) ; le gérant est notifié de la relance (Worker `/push/support` avec `entryId`, relance relue : écrite par l’auteur, de moins de 10 minutes, annoncée une fois). Les réponses uniques de la 10.57.0 apparaissent comme premier échange.
- Notes internes par message (`supportNotes`, jamais lues par l’auteur) et recherche dans les messages, les échanges et les notes (accents ignorés).
- Fiche client › « Actions sur le forfait » (exploitations cloud) : « Prolonger l’essai de 15 jours » (essai en cours), « Offrir un mois » (essai ou abonné : fin d’essai, donc chaque débit, et fin d’engagement décalées d’un mois), « Corriger le forfait » (forfait et périodicité, dates gardées). Confirmation, puis forfait et journal écrits dans le même lot ; le propriétaire voit le changement à sa prochaine synchronisation. Un forfait local reste modifiable par l’utilisateur seul. Historique des actions dans la fiche.
- Onglet « Modération » : signalements du forum avec le message signalé (Masquer / Afficher, Supprimer le message, Classer le signalement) et suggestions classées par soutiens avec leur statut (À l’étude, Prévu, Disponible, Pas retenu). Le gérant a désormais les droits des modérateurs.
- Onglet « Journal » : actions du gérant (forfaits, modération), 300 dernières ; ni modifiables ni effaçables (`adminLog`).
- Firestore : `thread`, `supportNotes`, `adminLog`, mise à jour du forfait par le gérant, relance de l’auteur. **Déployer `firestore.rules` et redéployer le Worker avec cette version.** Tests : `test-admin.mjs` (15), 3 tests de règles de plus.

## 10.57.1 · espace gérant : activité, forfaits locaux, notifications du support — 2026-12-09

- Fiche de compte `profiles/{uid}` tenue par l’appli une fois connectée (`account-presence.js`, différé ; au plus toutes les 6 h, ou dès que les chiffres changent) : dernière visite (date serveur), version, forfait de l’exploitation locale, et par exploitation le nombre de parcelles et la surface. Aucune autre donnée agricole. Lue par son titulaire et le gérant ; adresse imposée = celle du compte connecté.
- Espace gérant : les forfaits des exploitations **locales** comptent enfin dans le revenu (ligne « Exploitation locale de … », filtre « Locales ») ; colonnes Surface et Dernière visite (en orange après 14 jours), filtre « Inactives 14 j » ; tuile « Comptes » (comptes connus, venus ce mois-ci, sans exploitation cloud) ; tableau « Essais sans visite depuis 7 jours » à côté des essais qui finissent ; comptes sans exploitation cloud dans les Contacts ; exports CSV complétés. Les visites ne sont connues qu’à partir de cette version.
- Support : « Me prévenir des nouveaux messages » (onglet Support) abonne l’appareil du gérant ; à chaque message envoyé depuis l’appli, le Worker relit le message (nouveau, de moins de 10 minutes, annoncé une fois) et notifie, même page fermée ; toucher la notification ouvre `admin.html#support`. Service worker propre à la page (`admin-sw.js`, portée `./admin`, sans cache). Worker : routes `/push/admin/subscribe`, `/push/admin/unsubscribe` (document `admins/{uid}` vérifié), `/push/support`. **Redéployer le Worker.**
- Côté utilisateur : au lancement suivant une réponse, « Le support vous a répondu » avec « Voir » (ouvre « Mes messages ») ; rien n’est lu tant qu’aucun message n’attend de réponse.
- Firestore : `profiles/{uid}`. **Déployer `firestore.rules` avec cette version.** Page Confidentialité complétée. Tests : `test-admin.mjs` (12), 1 test de règles de plus.

## 10.57.0 · espace gérant admin.html (phase 9) — 2026-12-09

- Nouvelle page `admin.html`, hors de l’appli (aucun lien, pas dans le cache hors connexion, non indexée) : Tableau de bord, Clients, Contacts, Support. Connexion Google ou e-mail (même session que l’appli sur ce navigateur), puis vérification du document `admins/{uid}` ; sans lui, « Accès réservé » avec l’identifiant du compte à ajouter.
- Tableau de bord : revenu mensuel récurrent, sur un an, encaissé ce mois-ci et depuis le début, essais en cours (et ce qu’ils rapporteraient), exploitations sans forfait et résiliations, taux de transformation des essais, histogramme des encaissements des 12 derniers mois et prévision des 6 suivants (avec tableau), répartition par forfait, essais qui se terminent dans les 30 jours, dépassements du nombre d’utilisateurs. Montants **calculés** sur les forfaits déclarés et les prix provisoires : aucun paiement n’est branché.
- Clients : une ligne par exploitation cloud (propriétaire, utilisateurs, forfait, état, fin d’essai, montant mensuel), recherche sans accents, filtres par état, fiche détaillée (dates, membres et rôles, autres exploitations du même propriétaire), export CSV pour Excel.
- Contacts : propriétaires et membres uniques par adresse, plus les adresses laissées au support ; filtre « Propriétaires seulement », « Copier les adresses », export CSV.
- Support : messages Nouveaux / En cours / Résolus, auteur retrouvé, changement de statut, « Écrire par e-mail » prérempli, « Répondre dans l’appli » : la réponse s’affiche dans Aide › Support › « Mes messages » de l’auteur et le message passe « Résolu ».
- `admin.html#demo` : démonstration sur données fictives, sans Firebase.
- Firestore : `admins/{uid}` (aucune écriture depuis un client ; à créer dans la console), lecture des fiches `workspaces/{id}` et de tous les `members` par le gérant (jamais `data/`, `settings/`…), réponse au support (`reply`, `repliedAt` = date serveur, `repliedBy` = le gérant). **Déployer `firestore.rules` avec cette version.** La page Confidentialité le mentionne.
- Nouveaux fichiers : `admin.html`, `admin.js`, `admin-stats.js` (logique pure). Tests : `test-admin.mjs`, 2 tests de règles (`tools/test-rules.mjs`).

## 10.56.0 · piloter Parcelles avec une IA, serveur MCP (phase 8) — 2026-12-09

- Nouvel écran « Piloter avec une IA » (Réglages, menu des initiales › Réglages, outils de Champs) : ce que l’IA peut faire et ne pas faire, installation en 4 étapes, code d’appairage, options, journal des 20 derniers appels, état de la connexion (Déconnectée, Recherche du serveur, Connectée, Code refusé, En pause dans un autre onglet).
- Serveur MCP `tools/parcelles-mcp.mjs` : un seul fichier, sans dépendance, Node 18 ou plus récent, téléchargeable depuis l’écran. Lancé par le client MCP (Claude Desktop, Claude Code ou autre) en stdio ; il répond aux versions du protocole 2024-11-05 à 2025-11-25 (`initialize`) et 2026-07-28 (`server/discover`). L’écran donne la commande `claude mcp add` et la configuration Claude Desktop, code compris. Deux clients en même temps : le second serveur passe par le premier.
- Le serveur relaie chaque appel d’outil vers l’appli ouverte sur le même ordinateur, en HTTP sur 127.0.0.1 seulement (longue attente, code d’appairage obligatoire, origine GitHub Pages ou localhost seulement, en-tête d’accès au réseau local de Chrome). L’appli exécute l’outil sur ses données : rien ne passe par les serveurs de Parcelles.
- 15 outils : lecture (`farm_overview`, `list_parcels`, `get_parcel`, `list_works`, `list_tasks`, `list_observations`, `list_stock`, `list_grazing`, sans contours ni factures, 200 lignes au plus), navigation (`open_screen`, `open_parcel`, `show_parcels_on_map`, jamais par-dessus une fenêtre ouverte) et propositions (`create_observation`, `record_stock_movement`, `end_grazing`, `plan_works`). Une proposition ouvre une fiche « avant → après » (brouillons de l’assistant distant, mêmes droits par rôle) ; « Confirmer » enregistre avec « Annuler », « Refuser », ✕ ou 9 minutes sans réponse n’écrivent rien et l’IA reçoit la réponse. Si une fenêtre est déjà ouverte, un message « Voir » attend. Origine des saisies : `assistant-mcp`.
- Options de l’appareil (localStorage, jamais synchronisées) : l’IA peut changer l’écran, l’IA peut proposer des saisies, port local (47821 par défaut). La connexion reprend au lancement si elle était active, seulement dans l’onglet qui enregistre.
- Navigateurs : Chrome et Edge sur ordinateur (autorisation « réseau local » demandée une fois). Safari bloque l’accès à 127.0.0.1 depuis une page https : non pris en charge, l’écran le dit. Pas sur iPhone.
- Nouveaux fichiers : `mcp-tools.js` (logique pure), `mcp-bridge-ui.js` et `mcp-bridge.css` (différés), `tools/parcelles-mcp.mjs`. `assistant-remote-ui.js` exporte `applyActionDraft` (écriture d’un brouillon confirmé, partagée). Tests : `test-mcp.mjs` (catalogue identique serveur/appli, outils sur la ferme de démonstration, protocole, pont HTTP, serveur lancé en stdio).

## 10.55.0 · demandes des clients d’une ETA en temps réel (phase 7) — 2026-12-08

- Lien de demande par client (fiche client › « Demandes en ligne ») : « Créer le lien de demande », puis Copier, Envoyer par SMS, Par e-mail ou Partager ; « Mettre à jour ses parcelles » ; « Arrêter le lien » (confirmation). Réservé au propriétaire, aux responsables et aux collaborateurs d’une exploitation cloud. Le jeton est gardé sur la fiche client, donc sur tous les appareils de l’ETA.
- Page publique `demande.html#<jeton>`, sans compte ni appli : le client choisit le travail (Labour, Semis, Épandage… ou Autre), coche ses parcelles (recopiées dans le lien : nom, culture, surface, centre) ou décrit le lieu, ajoute sa position GPS, une date souhaitée, « C’est urgent », un message et son téléphone. « Mes demandes » montre l’avancement (Envoyée, Vue par l’entreprise, Planifiée le…, Terminée, Refusée avec le mot de l’ETA) et permet d’annuler tant que ce n’est pas planifié. Rafraîchie toutes les 30 s.
- Côté ETA, temps réel : au premier plan et en ligne, l’appli écoute les demandes (seulement si un lien est actif). Une nouvelle demande fait vibrer, affiche « Nouvelle demande de … » avec « Voir », un bandeau « Demandes de clients » sur l’accueil et la pastille de l’icône. Écran Clients › « Demandes » : À traiter, Planifiées, Terminées, Refusées et annulées, Toutes ; les demandes affichées passent « Vues ».
- « Planifier » ouvre le formulaire de travail prérempli (« À faire » à la date souhaitée, jamais dans le passé ; plusieurs parcelles : saisie groupée ; note avec lieu, GPS, message et téléphone) ; à l’enregistrement la demande passe « Planifiée » avec la date. Quand le travail est terminé (toutes les parcelles d’un travail groupé), la demande passe « Terminée » ; un travail mis à la corbeille la remet « à traiter ». « Refuser » avec un mot facultatif pour le client.
- Firestore : `clientLinks/{jeton}` et `workspaces/{id}/clientRequests/{id}`. Les règles imposent un lien actif de la même exploitation et du même client, la forme de la demande, un envoi toutes les 20 s par lien (lastRequestAt écrit dans le même lot), et limitent l’ETA au statut, à la date prévue, au travail et à son mot. **Déployer `firestore.rules` avec le client.**
- Entrées : fiche client de l’appli Facturation (« Demandes en ligne », comme la fiche client de Gestion), outils de Facturation et menu Gestion (« Demandes des clients »), lien direct `#demandes`. Les menus suivent l’activité « Prestations / travaux publics ».
- Notifications appli fermée : « Me prévenir appli fermée » dans l’écran des demandes (propriétaire, responsable, collaborateur) abonne l’appareil (Web Push). Après chaque envoi, la page du client prévient le Worker, qui relit la demande dans Firestore (nouvelle, de moins de 10 minutes, annoncée une seule fois) et notifie les appareils abonnés de l’exploitation : « Demande de … », travail et lieu ; toucher la notification ouvre les demandes. Sur iPhone : appli installée sur l’écran d’accueil (iOS 16.4+). Worker `tools/worker-passkeys.example.js` (routes `/push/*`, chiffrement aes128gcm et VAPID sans bibliothèque) redéployé, clé publique dans `config.js`.
- Côté agriculteur, « Mes prestataires » (menu Gestion) : coller le lien reçu de son ETA ou de sa CUMA (vérifié en ligne, gardé dans les préférences) ; fiche parcelle › Actions › « Demander un travail à un prestataire » ouvre la page de demande préremplie (parcelle cochée si l’ETA la connaît sous ce nom, sinon nom et surface, et position du centre de la parcelle).
- Nouveaux fichiers : `client-requests.js` (logique pure), `client-requests-ui.js` (différé), `demande.html` + `demande.js`. Tests : `test-client-requests.mjs`, 4 tests de règles dont l’envoi REST exact de la page publique (`tools/test-rules.mjs`).

## 10.54.0 · forfaits et essai de 3 mois (phase 6) — 2026-12-08

- Trois forfaits payants remplacent Gratuit / Exploitation / Groupe : Solo 12 €/mois (1 utilisateur), Équipe 29 €/mois (5 utilisateurs, mis en avant), ETA 59 €/mois (utilisateurs sans limite, plusieurs exploitations et clients, travaux publics, assistance prioritaire). Annuel = 10 mois payés. Prix toujours provisoires : aucun paiement n’est branché (Stripe plus tard).
- Essai de 3 mois offerts : la carte bancaire est demandée au début (page Stripe Checkout, carte seulement ; jamais de champ de carte dans Parcelles), aucun débit avant la fin de l’essai, résiliation possible jusque-là depuis « Mon forfait » (« Résilier l’essai avant le … », confirmation, rien n’est débité, accès gardé jusqu’à la fin de l’essai). Sans résiliation : premier débit à la fin de l’essai et engagement d’un an compté depuis le début de l’essai. Avant de commencer : récapitulatif daté. Changer de forfait ou de périodicité garde les dates.
- Stripe n’est pas encore branché (`PAYMENT_READY = false` dans `pricing.js`) : le parcours s’affiche mais « Renseigner ma carte bancaire » reste désactivé (« Paiement par carte bientôt disponible ») ; personne ne peut commencer l’essai d’ici là. Reste à faire : compte Stripe, Worker de création de session Checkout (essai 90 jours, `payment_method_collection: always`) et webhook qui inscrit le forfait, puis `startCheckout` à fournir à `createPricingUI`.
- « Mon forfait » (ancien « Offres et tarifs ») : encart du forfait en cours avec l’avancement de l’essai et le nombre d’utilisateurs de l’exploitation cloud (conseil du forfait adapté au-delà de la limite). Seul le propriétaire choisit ; les autres membres voient le forfait sans pouvoir le changer.
- L’écran des forfaits s’ouvre après la création d’une exploitation (fin de l’accueil « Terminer », création d’une exploitation cloud), après l’adhésion à une exploitation sans forfait, et une fois au lancement pour les exploitations existantes.
- Bulle « Améliorer mon forfait » sous la pastille d’initiales (propriétaire) : aucun forfait (seulement une fois le paiement ouvert), fin d’essai dans 7 jours, ou plus d’utilisateurs que prévu ; « × » la masque 7 jours. Rappel persistant 7 jours avant la fin de l’essai, une fois par essai : montant qui sera débité et invitation à résilier si besoin.
- Où vit le forfait : exploitation locale → préférences de l’espace ; exploitation cloud → champ `subscription` du document `workspaces/{id}` (lu par la future interface admin), recopié localement pour le hors-ligne. `firestore.rules` vérifie sa forme et qu’il est déclaré par le propriétaire lui-même : **déployer les règles avec le client**.
- Tests : `test-pricing.mjs` réécrit (dates d’essai, rappel, bulle, recopie cloud), 2 tests de règles (`tools/test-rules.mjs`).

## 10.53.0 · connexion : Google, lien par e-mail, mot de passe, clés d’accès (phase 5) — 2026-12-08

- Lien de connexion par e-mail (« Recevoir un lien par e-mail », sans mot de passe ; crée le compte au besoin) : ouvert sur l’appareil, il connecte seul (`?connexion=lien`, adresse retenue sur l’appareil) ; ouvert ailleurs, l’adresse est redemandée ; sur l’appli installée d’un iPhone (le lien s’ouvre dans Safari), on peut coller le lien dans l’écran de connexion. Lien expiré ou déjà utilisé : message clair.
- « Continuer avec Microsoft » (comptes personnels et Microsoft 365) codé, masqué tant que `PARCELLES_AUTH_MICROSOFT` est faux (application Microsoft Entra à créer, cf. `PASSKEYS_SETUP.md`). Liaison Google / Microsoft / Apple depuis Connexion et sécurité.
- Firebase : domaine GitHub Pages ajouté aux domaines autorisés (il manquait : Google échouait sur le site publié), lien par e-mail activé, règle de mot de passe imposée côté serveur (mêmes conditions que les pastilles ; liste exacte des caractères spéciaux acceptés par Firebase, le tiret n’en fait pas partie). Worker des clés d’accès déployé et renseigné dans `config.js` : Face ID est disponible.

- Écran « Se connecter » refait : « Continuer avec Google » (fenêtre surgissante, redirection si elle est bloquée ; association au compte e-mail de même adresse), séparateur « ou avec votre e-mail », « Mot de passe oublié ? » (lien Firebase en français, même réponse que l’adresse soit inscrite ou non). « Continuer avec Apple » est codé mais masqué (`PARCELLES_AUTH_APPLE`, compte Apple Developer requis).
- Création de compte : conditions du mot de passe en pastilles vertes (remplie) ou grises sous le champ (8 caractères minimum, un chiffre, une majuscule, un caractère spécial) ; « Créer un compte » refuse un mot de passe qui ne les remplit pas toutes. La connexion d’un compte existant n’est pas concernée.
- Messages d’erreur de connexion traduits (mot de passe incorrect, compte existant, trop de tentatives, pas de réseau…) ; une annulation (fenêtre fermée, Face ID refusé) n’affiche plus d’erreur.
- Clés d’accès (Face ID, Touch ID, Windows Hello, empreinte) : connexion sans e-mail ni mot de passe, vérifiée par un Worker (`tools/worker-passkeys.example.js` : signatures ES256/RS256, défis signés de 5 minutes, jeton personnalisé Firebase du même compte). Ajout depuis Compte › Connexion et sécurité ou proposé après une connexion ; liste et suppression des clés. Bouton masqué tant que `PARCELLES_PASSKEY_ENDPOINT` est vide (mise en place : `PASSKEYS_SETUP.md`).
- Nouveaux modules : `passkeys.js`, `account-auth-ui.js`, `sync-auth.js` (chargés avec l’écran de compte, hors démarrage). Tests : `test-passkeys.mjs` (authentificateur simulé, parcours complet et refus).

## 10.52.0 · repères en couleur, points à faire datés (phase 4) — 2026-12-08

- Couleur par type de repère sur la carte, sur la fiche, dans « Mes points » et sur le repère provisoire avant « Placer le point ici » : à faire en rouge, entrée de champ en vert, bâtiment en gris, fossé en cyan, eau en bleus, arbre, regard, habitation, rucher, établissement sensible… Un type inconnu (import, ancienne version) garde l’ancien brun. Nouveau type « Fossé ».
- Point « à faire » : échéance facultative (champ visible seulement pour ce type, à la création et à la modification ; date inconnue = laisser vide). Le point disparaît de la carte et de la liste le lendemain de cette date ; au lancement suivant, il passe à la corbeille (restaurable). L’échéance figure sur la fiche et dans « Mes points ».
- Outils de la carte › « Repères affichés » : Tous, chaque type présent (avec sa couleur) ou Aucun. Poser un point d’un type masqué remet « Tous » pour qu’il reste visible.
- « Supprimer les points à faire (n) » dans les Outils de la carte : tous d’un coup après confirmation, vers la corbeille, avec Annuler.
- Nouveau module pur `map-points.js` (types, couleurs, échéance, filtre) et ses tests `test-map-points.mjs`.

## 10.51.2 · voir son repère avant de le placer (phase 4) — 2026-12-08

- Placer ou déplacer un repère : après le toucher, un repère provisoire (même dessin que le repère enregistré, avec un halo qui pulse) marque l’endroit choisi. Avant, une fenêtre assombrissait la carte et ne montrait que des coordonnées.
- Confirmation dans le panneau de la carte (Annuler, Placer le point ici ; plus de « Rechoisir » ni de second « Annuler »), carte visible : le repère se fait glisser au doigt, ou un nouveau toucher le déplace ; la carte se recadre pour qu’il ne soit caché ni par la barre du haut ni par le panneau. Quitter la carte ou changer d’outil retire le repère provisoire.
- Le point est enregistré à la position ajustée, sans déplacer la carte ; il apparaît avec un court effet (sauf mouvement réduit) et une vibration. Même effet et même vibration à chaque point en pose en série.
- Pose en série : bouton « Précédent » à côté de « Terminer », qui retire le dernier point posé, puis le précédent, jusqu’au premier ; la pose continue ensuite normalement. Il remplace le « Annuler » du message de chaque point.
- Vérifié dans Chromium (thème sombre) : toucher, glisser (60 px), nouveau toucher, Placer, Annuler, série de 3 points puis 3 × Précédent et reprise, Terminer, changement d’onglet ; aucune erreur de page.

## 10.51.1 · repères lisibles, partage d’un point, vibrations — 2026-12-08

- Fiches de la carte (repères, parcelles, RPG) aux couleurs du thème : en sombre et en Cabine de nuit, la fiche restait blanche et « Modifier » / « Déplacer » étaient blanc sur blanc. Fond, texte, croix et boutons suivent maintenant les jetons ; « Supprimer » en contour rouge. Vérifié avec la sonde CVDS en clair, sombre et Cabine de nuit : aucun défaut de contraste.
- Bouton « Partager » (couleur de l’appli) sur la fiche d’un repère : ouvre le partage de lieux (message avec lien GPS, ou page web avec un compte). Avant, le partage n’existait que par l’appui long dans « Mes points ».
- Vibrations sur iPhone : Safari n’a pas navigator.vibrate ; depuis iOS 18, un interrupteur invisible (input switch) basculé au toucher donne un tic du moteur haptique. Utilisé partout où l’appli vibrait déjà (Android inchangé).
- Plus de retours au toucher : bouton principal, « + », onglets, pastilles de choix, cases et interrupteurs, actions des fiches de la carte, bulles de l’aide, soutien d’une idée, Découverte ; une erreur vibre partout (trois temps) et une confirmation sans enregistrement d’un tic. Rien sur « Supprimer ». Réglage « Vibrations » dans Personnaliser (actif par défaut).
- Outils : écran `carte-point` dans `tools/captures-refonte.mjs` (fiche d’un repère de la ferme d’exemple).

## 10.51.0 · aide illustrée, Découverte, suggestions et support — 2026-12-08

- Centre d’aide (Réglages › Aide, « Toute l’aide » des « ? ») : recherche sans accents dans les guides et les questions fréquentes, 15 guides par thème (bien commencer, au quotidien, carte et parcelles, applis métier, données et équipe), chacun en trois étapes avec une capture réelle de la ferme d’exemple et/ou une infographie, et un bouton pour passer à la pratique.
- Deux bulles fixes en bas de l’aide : « Communauté » (forum de Marchés) et « Support » : message à l’équipe (sujet, texte, adresse de réponse facultative), envoyé avec la version de l’appli et le type d’appareil, jamais les données d’exploitation ; « Mes messages » montre leur suivi. Réservé aux comptes connectés, même délai anti-spam de 30 s que le forum.
- Découverte : six écrans illustrés au premier lancement, avant la configuration de l’exploitation (Passer ou « Configurer mon exploitation »), balayage, flèches du clavier et pastilles ; mouvement réduit respecté. À revoir dans Réglages › Découverte ou depuis l’Aide.
- Marchés › Suggestions : nouvel onglet pour proposer une idée et la soutenir (+1, un soutien par compte) ; les idées les plus soutenues d’abord, statut posé par un modérateur (À l’étude, Prévu, Disponible, Pas retenu). Aussi dans Gestion du menu et du lanceur.
- Règles Firestore à déployer avec cette version : rubrique « suggestions », soutiens forum/{sujet}/votes/{uid} liés au compteur dans le même lot, statut réservé aux modérateurs, nouvelle collection supportMessages (lecture par l’auteur et les modérateurs). 87 tests de l’émulateur passent.
- Démarrage : seules les entrées des menus sont chargées au lancement ; aide, Découverte, infographies (help-art.js) et captures (aide-*.jpg, hors du cache de démarrage) sont chargées à la demande.
- Contrôlé avec la sonde CVDS (centre d’aide, guide, recherche, support, Découverte premier et dernier écran, onglet Suggestions) en clair, sombre et Cabine de nuit : aucun défaut de contraste, de cible recouverte, d’ordre des titres ni d’identifiant en double. Premier lancement vérifié dans Chromium : Découverte, puis configuration, non remontrée au lancement suivant.
- Outils : `node tools/make-help-captures.mjs` régénère les captures des guides ; `tools/captures-refonte.mjs --app aide` capture les nouveaux écrans.

## 10.50.0 · sélection multiple par appui long, partage de lieux — 2026-12-08

- Sélection multiple : un appui long (ou un clic droit, la touche Menu, Maj+F10) sur une parcelle, un travail du Planning, un client (Clients et Facturation), un article de stock ou un point démarre la sélection ; chaque appui suivant coche ou décoche une ligne du même genre au lieu de l’ouvrir. La barre du bas affiche le nombre sélectionné, « Tout / Aucun » et les actions du genre : Partager, Favori et Corbeille (parcelles) ; Terminer, Partager et Corbeille (travaux) ; Copier et Corbeille (clients, stocks) ; Partager, Carte et Corbeille (points). Échap, ✕ ou un changement d’onglet referment la sélection. La corbeille demande un second appui (« Confirmer (3) ») et propose Annuler. Un lecteur (viewer) ne voit que les actions sans écriture.
- Terminer en série : les traitements sans produit restent à compléter un par un (même règle qu’à l’unité) ; une parcelle avec des animaux au pré n’est pas mise à la corbeille.
- Nouvelle liste « Mes points » (Carte › Outils) : points repérés par type, recherche au-delà de 8 points, bouton « Sélectionner », appui sur une ligne = centrer la carte.
- Partager des lieux avec quelqu’un qui n’a pas l’appli : message avec un lien GPS par lieu (partage du téléphone, SMS, e-mail ou copie). Une parcelle est partagée par son entrée de champ, sinon par le centre de son contour ; un travail par sa parcelle.
- Page web en lecture seule (partage.html) : avec un compte cloud, « Créer le lien » publie une carte des lieux (photo ou plan IGN, itinéraire Google ou Plans) pour 1, 7 ou 30 jours ; « Pages en cours » permet de l’arrêter avant. Seuls les noms, le détail et les coordonnées sont publiés. Collection Firestore `publicShares` : lecture d’un document par son identifiant (24 caractères aléatoires) jusqu’à `expiresAt`, liste et suppression par l’auteur, 31 jours au plus, aucune modification (firestore.rules, 2 tests d’émulateur de plus : 84/84). **Les règles doivent être déployées pour que la page fonctionne.**
- Service worker : une navigation vers une page autonome (partage.html, cgu.html, confidentialite.html) n’est plus remplacée par l’appli installée.
- Démarrage : seul le déclencheur (selection-hold.js, ~3 Ko) est chargé au lancement ; la barre (selection-ui.js) et le partage (places-share-ui.js) sont différés.
- Contrôlé avec la sonde CVDS (parcelles sélectionnées, corbeille à confirmer, points, feuille de partage) en clair, sombre et Cabine de nuit, téléphone et ordinateur : aucun défaut de contraste, aucune erreur dans la page ; la page publique contrôlée en clair et en sombre (lien incomplet, expiré, valide, noms échappés).

## 10.49.0 · un seul style (Épuré), onglet Planning, recherche partout, points en série — 2026-12-08

- Un seul style : Épuré, avec ses quatre thèmes (Auto, Clair, Sombre, Cabine de nuit), tous actifs. Terroir épuré + et Plein champ sont retirés : une préférence enregistrée « terroir » ou « champ » s'affiche en Épuré sans rien perdre. Réglages › Affichage et Paramètres n'ont plus de cartes de style ; la ligne « Affichage » indique le thème choisi. Les huit feuilles CSS propres à Plein champ ne sont plus chargées au lancement (elles ne visaient que `data-style="champ"`). Le réglage de confort « Grands boutons et texte plus lisible » reste disponible.
- Champs : l'onglet Planning remplace Troupeau dans la barre du bas et dans la barre latérale, que le module élevage soit actif ou non. Troupeau reste une appli à part entière (lanceur, barre latérale).
- Recherche partout (⌘K, loupe) : en plus des fiches, des outils et des actions, elle trouve les couches de la carte (cadastre, bâtiments, PAC/RPG, fonds Photo/Plan IGN, Satellite, OSM, BCAE, hydrographie, Natura 2000, zones vulnérables, pentes, photos, noms, plan A4, NDVI) et les réglages (thèmes, confort, exploitation, carburant, météo, itinéraire, synchronisation, assistant…). « cadastre » ouvre la carte et la feuille Couches, défile jusqu'à l'interrupteur et l'entoure de la couleur de l'appli ; « cabine de nuit » ouvre les Paramètres filtrés sur Affichage. Une faute de frappe est tolérée (« cadstre »). L'index (search-deep.js) est chargé à l'ouverture de la recherche, pas au démarrage.
- Ajouter un point : nouvelle case « Placer plusieurs points à la suite ». Chaque toucher sur la carte enregistre un point du type choisi, sans fenêtre de confirmation ; le bandeau compte les points (« 3 points placés · À faire ») et « Terminer » arrête la pose. Un nom saisi est numéroté (« Clôture 1 », « Clôture 2 »…) ; chaque point peut être annulé depuis son message.
- Cabine de nuit : --brand, --danger, --text-tertiary et le fond des puces actives relevés juste au-dessus de 4,5:1 (initiales du profil, bandeau de tournée, compteur de retards, « … » des lignes, flèches des indicateurs, puce active de Matériel › Engins : 3,5 à 4,4:1 avant). La cabine reste sombre.
- Contrôlé avec la sonde CVDS : 35 écrans × clair, sombre et Cabine de nuit, téléphone et ordinateur, plus les nouveaux parcours (barre, recherche « cadastre » et « cabine de nuit », Affichage, pose de 3 points) : aucun défaut de contraste, aucune erreur dans la page. tools/captures-refonte.mjs ne propose plus que epure, epure-sombre et epure-nuit.

## 10.48.1 · couleur d'appli vive, identique à ses boutons — 2026-12-08

- Chaque appli a une couleur vive, et c'est aussi son accent : icône de l'appli (lanceur, barre latérale, en-tête), « + », boutons d'action et repère d'onglet ont la même couleur. Champs vert #34c759, Troupeau orange #ff9f0a, Facturation bleu #4aa3ff, Matériel rouge #ff5a4f, Gestion violet #b98cff, Réglementaire rose #ff6fb1, Marchés turquoise #2fd0c2, Travaux publics jaune #ffcc00, Réglages gris #a1a1a6. Avant : couleurs sourdes pour les icônes et un accent complémentaire différent pour les boutons.
- Même couleur en clair, en sombre et en Plein champ ; atténuée en Cabine de nuit. Texte et icônes posés dessus en presque noir (contraste de 6,1:1 à 12,5:1, au moins 4,5:1 la nuit) ; l'accent en texte (--accent-text) est assombri ou éclairci pour garder 4,5:1 sur chaque surface.
- Le bouton principal (« Enregistrer », « Nouvel engin », « Chantier TP », touche « Suivant » de la fin de journée…) prend lui aussi la couleur de l'appli, dans les trois styles, y compris sur les cartes noires (« Maintenant », sélection et tracé sur la carte). Avant : vert du style en Terroir et en Plein champ.
- Une seule source par appli : `color` dans apps.js = `--accent` dans tokens.css (test-theme.mjs le vérifie). Gestion n'impose plus le vert du style à ses onglets.
- Onglet actif des applis en couleur de texte (barre du bas et barre latérale, tous styles) : la couleur d'appli en texte passait sous 4,5:1 (Matériel, Travaux publics). Lien « Leaflet » de l'attribution lisible en sombre dans tous les styles (3,3:1 avant).
- Tuiles « Autres applis » en mode compact : « Réglementaire » débordait de sa case (113 px de texte pour ~100 px). Icône plus petite et titre en 15 px ; quand la grille est étroite (requête de conteneur), l'icône passe au-dessus du titre ; jamais de coupure au milieu d'un mot (contrôlé de 320 à 1280 px).
- Plein champ : l'heure en cours de la bande météo était illisible (texte clair sur vert vif, 1,38:1) ; texte foncé.
- Contrôlé avec la sonde CVDS sur les cinq styles (Terroir clair et sombre, Plein champ, Épuré clair et sombre), téléphone et ordinateur : aucun défaut de contraste.
- tools/captures-refonte.mjs : l'écran « carte » échouait les jours sans travail prévu (il ne trouvait à cliquer que la pastille « travail du jour », les parcelles étant dessinées dans un canvas depuis le n° 52) ; il clique maintenant à l'intérieur d'une parcelle peinte dans le canvas.
- `tokens.css?v=` n'avait pas été relevé en 10.48.0 : corrigé avec les autres feuilles modifiées.

## 10.48.0 · style « Épuré » (règle 60/30/10, principes Apple), pour toutes les applis — 2026-12-07

- Troisième style au choix dans Réglages › Affichage (et Paramètres) : « Épuré ». Les deux autres styles ne changent pas.
- Règle 60/30/10 : 60 % de fond parchemin (#f5f5f7) et de cartes blanches, 30 % de noir (#1d1d1f) pour le texte, les blocs et les éléments actifs, 10 % pour l'accent de chaque appli (ocre blé, vert prairie, orange…), réservé au « + », aux boutons d'action et aux mises en avant.
- Principes Apple : police du système (SF Pro sur iPhone et Mac), texte courant à 17 px, titres en graisse 600 avec une approche serrée, boutons en pilule qui se tassent à l'appui, cartes avec un filet de 1 px et sans ombre, en-tête et barre du bas en verre dépoli.
- Toutes les applis (Champs, Troupeau, Facturation, Matériel, Gestion, Réglementaire, Marchés, Travaux publics, Réglages) en clair et en sombre (noir pur, cartes #1d1d1f). La Cabine de nuit garde ses couleurs ; le contraste renforcé et « Grands boutons » restent actifs.
- Contrôlé avec la sonde qualité de CVDS sur 35 écrans × clair/sombre, téléphone et ordinateur : aucun défaut de contraste. Au passage : l'onglet actif des applis passe au noir (avant : couleur de l'appli, sous 4,5:1 pour Matériel et Travaux publics sur ordinateur) ; le libellé des indicateurs de Facturation › Suivi lisait une variable inexistante (`--muted`) et restait gris foncé en sombre, il suit maintenant `--text-secondary` dans tous les styles.
- Technique : `<html data-style="terroir" data-look="epure">` (mises en page de Terroir, apparence propre) ; jetons dans tokens.css, règles dans style-epure.css (couche overrides). L'outil tools/captures-refonte.mjs connaît les styles epure et epure-sombre et accepte une sonde (CAPTURE_PROBE) lancée sur chaque écran.

## 10.47.2 · accueil, fiche parcelle et liste rapides sur les grosses exploitations — 2026-12-07

Mesures sur une exploitation de 500 parcelles et 3 000 travaux, mobile simulé ×4 :
- Accueil : 16 s → 0,25 s. Le repérage des postes de coûts en dérive (cost-drift.js) reparcourait tous les travaux pour chaque parcelle, chaque campagne et chaque autre parcelle ; il les indexe désormais une seule fois. Résultats identiques (vérifiés sur 60 exploitations aléatoires). L’appli est aussi prête plus tôt au lancement (4,5 s → 0,8 s).
- Fiche parcelle : 1,5 s → 0,25 s. Les conseils de semis ne sont calculés que pour la parcelle ouverte, et les semis des années passées une seule fois ; les cartes « Analyse de sol » et « Semis » lisent les données sans les recopier.
- Liste des parcelles : ~30 % plus rapide. Au-delà de la 20e ligne, les lignes hors écran ne sont ni mises en page ni peintes tant qu’on n’y fait pas défiler.

## 10.47.1 · enregistrements et navigation plus rapides — 2026-12-07

- Enregistrer une modification ne recopie plus toutes les données de l’exploitation : seules les collections modifiées sont recopiées pour l’affichage, et le point de retour en cas d’échec réutilise la copie d’affichage. Sur une grosse exploitation (500 parcelles, 3 000 travaux, mobile simulé ×4), un enregistrement passe de 154 ms à 19 ms.
- Changer d’écran ou rafraîchir l’affichage ne refait plus de copie complète des données tant que rien n’a changé depuis le dernier enregistrement (de ~67 ms à moins d’1 ms sur la même exploitation).
- La synchronisation et le satellite lisent les réglages sans copier toutes les données.

## 10.47.0 · une couleur d’accent par appli, politique de confidentialité — 2026-12-07

- Chaque appli a maintenant sa couleur d’accent, choisie pour trancher avec sa couleur propre : ocre blé (Champs, Réglages), vert prairie (Troupeau), orange (Facturation), bleu ciel (Matériel), or (Gestion), menthe (Réglementaire), corail (Marchés), bleu chantier (Travaux publics).
- L’accent marque le « + » principal, le bouton « Nouveau » sur ordinateur et le repère sous l’onglet actif : on voit à chaque changement d’onglet où l’on est. Aussi en style Plein champ, en mode sombre et en cabine de nuit, avec des contrastes vérifiés.
- Nouvelle page publique « Confidentialité et mentions légales » (confidentialite.html) : données traitées et pourquoi, services extérieurs, durées de conservation, cookies (aucun bandeau nécessaire : seul le stockage indispensable au fonctionnement est utilisé), droits RGPD et recours CNIL, paiement (rien n’est facturé), accessibilité, hébergeurs. Liée depuis l’inscription, les conditions d’utilisation et l’écran Confidentialité.
- Le navigateur charge toujours les ressources en HTTPS, même si un lien en http se glissait dans l’application.

## 10.46.0 · boutons explicites, sons d’interface, offres et tarifs — 2026-12-07

- Les boutons vagues (« Valider », « Confirmer », « Continuer », « Appliquer », « OK ») disent maintenant ce qu’ils font : « Enregistrer le contour », « Créer le travail », « Activer la localisation », « Filtrer les parcelles », « Utiliser ce prix »…
- Recherche sans résultat (parcelles, pâturage, activité) : un bouton remet la liste complète.
- Sons d’interface, désactivés par défaut (Personnaliser › Confort d’utilisation) : enregistrement, erreur et un tic doux quand on coche une case. Sons générés par le navigateur, aucun fichier.
- Nouvel écran « Offres et tarifs » (Plus › Compte & application) : Gratuit, Exploitation, Groupe, bascule mensuel/annuel avec l’économie affichée, tableau comparatif et réassurance. Prix provisoires : rien n’est facturé.
- Couleur d’accent ocre blé sur le « + » principal et l’offre mise en avant. Ombres plus douces, en plusieurs couches teintées.
- Copie d’un lien ou d’un code d’invitation : le bouton confirme sur place (« Lien copié ») au lieu d’un message en bas d’écran.
- Animations : l’entrée en cascade d’un écran ne se joue qu’à la première visite de la session et s’ouvre par un balayage ; les prix changent avec un court flou.
- Détails : chiffres alignés dans les tableaux, titres équilibrés, bouton de suppression éloigné de l’enregistrement dans les fenêtres.

## 10.45.3 · sécurité du compte et du forum, pages publiques — 2026-12-07

- Connexion : un seul message, « L’adresse ou le mot de passe ne correspond pas », que le compte existe ou non. On ne peut plus deviner les adresses inscrites.
- Inscription : un e-mail de confirmation de l’adresse est envoyé. Le formulaire renvoie vers les nouvelles conditions d’utilisation.
- Forum : 30 secondes au moins entre deux messages d’un même compte, imposées par les règles Firestore (à déployer avec cette version).
- Nouvelles pages : conditions d’utilisation (cgu.html) et page « introuvable » (404.html).
- Partage d’un lien vers Parcelles : aperçu avec image, titre et description dans les messageries et réseaux sociaux. Plan du site (sitemap.xml) pour les moteurs de recherche.
- Console du navigateur silencieuse au démarrage. Dépendances de développement corrigées et suivies chaque mois par Dependabot.

## 10.45.2 · fiche RPG qui se laisse glisser, pseudo du forum modifiable — 2026-12-06

- La carte se déplace aussi quand on fait glisser le doigt sur une fiche RPG, comme pour les fiches cadastre et bâtiment.
- Forum : bouton « Changer de pseudo ». Le nouveau pseudo s’applique aux prochains messages ; les messages déjà publiés gardent l’ancien.

## 10.45.1 · fiches cadastre et bâtiment plus simples, carte sans parcelles — 2026-12-06

- Fiche d’une parcelle cadastrale raccourcie : référence, commune et surface, « Voir le propriétaire » et « Créer une parcelle ». Feuille, identifiant et code INSEE ne sont plus affichés.
- Fiche d’un bâtiment raccourcie : type, emprise au sol, sélection en cours et actions.
- La carte se déplace aussi quand on fait glisser le doigt sur une fiche cadastre ou bâtiment : plus besoin de toucher ailleurs.
- Propriétaire (personnes morales) : la fiche s’agrandit et la carte se recadre quand le résultat arrive. Auparavant, la fiche grandissait sans se recadrer et le propriétaire pouvait passer sous l’en-tête, hors de l’écran. Texte plus court : nom, forme juridique, SIREN.
- Couches › Colorer par › Aucune masque désormais vos parcelles (au lieu de contours neutres) ; le badge du bouton Couches le rappelle.

## 10.45.0 · plus de cours, actualités agricoles à jour à chaque lancement — 2026-12-06

- Appli Marchés, Cours : 91 indices officiels de l’INSEE au lieu de 20, rangés par rubrique. Intrants : engrais (dont urée, phosphate d’ammoniaque, NPK, amendements), énergie (GNR, électricité, gaz, lubrifiants), semences par culture, protection des cultures (fongicides, herbicides, insecticides, régulateurs, biocontrôle), alimentation animale (tourteaux, aliments par espèce), matériel et services (vétérinaire, entretien, tracteurs, bâtiments). Produits : grandes cultures (blé dur, orge de brasserie, triticale, avoine, sorgho, soja, lin, betteraves, fourrages, pommes de terre…), élevage et lait (lait de chèvre, bovins maigres, jeunes bovins, vaches, génisses, poulets, œufs…), vins, fruits et légumes.
- Cours et actualités sont rafraîchis à chaque lancement de l’application, en tâche de fond (sauf hors connexion ou en mode économie de données), puis gardés en cache pendant la session. La date et l’heure du relevé sont affichées sous les données.
- Actualités centrées sur l’agriculture : seuls les articles qui parlent d’agriculture sont gardés (fini l’enseignement, les courses hippiques, la forêt ou les articles d’entreprise générale de Service Public). Nouveaux thèmes : PAC et aides, Élevage, Cultures, Climat et environnement, Réglementation, Fiscal et social.

## 10.44.1 · relais « veille » en service — 2026-12-06

- Appli Marchés : le relais officiel est en service. Les prix des céréales sur les marchés français et des engrais dans l’UE, les actualités officielles et la recherche des propriétaires personnes morales (fiche cadastre) fonctionnent désormais.
- Relais : nouvelle tentative automatique quand une source officielle répond une erreur passagère (l’API de la Commission européenne en renvoie parfois une au premier appel).

## 10.44.0 · carte sans filtre, fiches RPG et cadastre, bâtiments, appli Marchés — 2026-12-06

- Carte : « Aucune » dans Couches › Colorer par (contours neutres, sans légende) et dans Outils › Parcelles affichées (vos parcelles masquées, il reste le fond, le RPG et le cadastre).
- Fiche RPG détaillée : culture et code, groupe de cultures, catégorie (terres arables, prairies permanentes, cultures permanentes), cultures dérobées, agriculture biologique, prairie permanente, éligibilité IAE, îlot, identifiant et millésime (tables officielles de l’IGN). Le RPG public est anonyme : aucun nom d’exploitant n’est publié.
- Fiche cadastre complète (référence, commune et code INSEE, feuille, contenance, IDU) et propriétaire quand c’est une personne morale (commune, société, GFA, État…), d’après le fichier officiel de la DGFiP : dénomination, forme juridique, droit et SIREN. Le fichier du département (quelques Mo) est téléchargé une seule fois, après accord. Pour un particulier, aucune donnée personnelle : la démarche officielle (relevé de propriété en mairie) est indiquée.
- Bâtiments du cadastre : Couches › Bâtiments du cadastre, à partir d’un zoom rapproché. Touchez un ou plusieurs bâtiments pour les sélectionner (type, emprise au sol, total) et enregistrez-les comme repères « Bâtiment ».
- Nouvelle appli « Marchés » : indices officiels INSEE des intrants (engrais, ammonitrates, solutions azotées, GNR, aliments, semences, phyto) et des produits (céréales, oléagineux, lait, bovins, porcins, ovins), prix des céréales sur les marchés français et des engrais dans l’UE (Commission européenne), avec des repères « quand acheter / quand vendre » tirés de 10 ans de données (statistiques, jamais des prévisions).
- Appli Marchés : actualités officielles (ministère de l’Agriculture, Service Public Entreprendre) classées par thème, échéances fiscales et PAC vérifiées avec leur source, liens vers les démarches, les aides et les conseils officiels.
- Appli Marchés : forum entre agriculteurs connectés, par rubrique, avec charte, signalement et modération.

## 10.43.2 · rappel du SIREN des clients professionnels — 2026-12-01

- Facturation › Clients : un client qui semble professionnel (GAEC, EARL, SCEA, SARL, commune, coopérative…) et n’a ni SIREN ni n° de TVA français est marqué « SIREN à compléter » ; sa fiche explique pourquoi (mention obligatoire sur les factures à partir du 1er septembre 2027) avec un bouton « Compléter la fiche ».
- À l’émission d’une facture ou d’un devis, le même rappel apparaît même si le type « Professionnel » n’est pas coché (avertissement, sans bloquer).

## 10.43.1 · légende de la vigueur — 2026-12-01

- Carte › Vigueur (NDVI) : la légende reprend la bande défilante des autres légendes (en haut à gauche, à côté des outils), une ligne courte par niveau (« Moyenne · 2 · 6,7 ha ») ; la note s’ouvre par « Détails » dans une bulle, sans repousser la carte.
- Parcelles sans image : trois cas distincts (« Pas encore chargée », « Image trop ancienne », « Image trop nuageuse ») ; un bouton « Charger les images » lance la mise à jour quand des parcelles n’ont jamais été chargées, avec la raison s’il est indisponible (compte en ligne requis, hors connexion).
- Une image jusqu’à 30 % de nuages est maintenant prise en compte (le seuil de 20 % écartait des images valides).

## 10.43.0 · vigueur NDVI expliquée, partage entre comptes — 2026-12-01

- Vigueur NDVI : chargement plus fiable (nouvelles tentatives, parcelle affichée en premier, reprise dans la journée et au retour d’Internet, bouton « Réessayer », progression « 12 / 110 parcelles »). Sur un essai à 110 parcelles avec un serveur instable : 106 parcelles chargées au lieu de 79.
- Vigueur NDVI expliquée : dans la fiche parcelle, « Ce que cela veut dire » (niveau en mots selon la culture et la saison, évolution sur 15 jours, écart avec les parcelles comparables, confiance, conseil) ; synthèse de la ferme (parcelles par niveau, « À regarder cette semaine ») ; légende de la carte en mots avec la date de l’image. Aucune conclusion sur une image trop nuageuse ou trop ancienne.
- Exploitation partagée : les réglages de facturation (identité, TVA, banque, numérotation, modèle) passent d’un compte à l’autre ; un même numéro de facture ne peut plus être émis par deux appareils.
- Exploitation partagée : les données saisies sur un téléphone avant de rejoindre l’exploitation en ligne peuvent y être envoyées, après aperçu et confirmation (Compte et synchronisation).
- Synchronisation : une fiche reçue invalide ne bloque plus la réception des autres données ; une modification refusée par le rôle du compte est signalée au lieu d’être ignorée.
- Barème du matériel : Nouvelle-Aquitaine ajoutée (barème régional 2025) ; épandeur rempli à l’hectare ; la presse, chiffrée à la balle, est indiquée en note sans conversion.
- Références : avis quand un millésime RPG plus récent est disponible (réimport avec confirmation) ; les cartes hors connexion se renouvellent seules par petits lots au-delà de 30 jours.

## 10.42.0 · barème CUMA, recherche de clients, nouvelle icône — 2026-12-01

- Barème du matériel : rempli automatiquement d’après l’adresse de l’exploitation, à partir du barème d’entraide officiel de la région (édition Est 2024-2025 du réseau CUMA et des chambres d’agriculture pour l’Auvergne-Rhône-Alpes, la Bourgogne-Franche-Comté, le Grand Est et les Hauts-de-France ; édition 2025-2026 des chambres d’agriculture pour le Centre-Val de Loire ; dans les autres régions, la saisie reste manuelle). Chaque montant affiche sa source (page, matériel, volume, main-d’œuvre comprise ou non) ; aucun montant n’est inventé, les montants saisis ne sont jamais écrasés, et une nouvelle édition se charge toute seule.
- Facturation › Clients : recherche par nom, commune, SIREN, e-mail ou téléphone, sans tenir compte des accents.
- Nouvelle icône de l’application (écran d’accueil iPhone et Android) : parcelles vues du ciel, style Terroir.
- Données de référence : chaque source se met à jour seule en arrière-plan (hors connexion et économiseur de données respectés) ; l’écran des références montre la date de dernière mise à jour et la prochaine vérification. Le cadastre et les fonds IGN s’affichent en direct.
- Facturation : les pages Suivi, À faire et Clients recouvrent la barre du bas, comme les autres applis. Toutes les sections (Suivi, À faire avec son compteur, Clients, Catalogue, Récurrences, Réglages) sont dans les onglets du haut ; « ‹ Accueil » ramène à l’accueil de l’appli.
- Gestion : la page Trésorerie recouvre aussi la barre du bas ; « ‹ Gestion » ramène à l’accueil de l’appli.

## 10.41.2 · saisie, météo et barres — 2026-11-30

- Saisie « + » : les noms des travaux s’affichent en entier (pictogramme au-dessus du nom, deux colonnes sur téléphone).
- Saisie « + » : l’étape 2 « Sur quelles parcelles ? » n’est plus jamais sautée ; la parcelle suggérée y est seulement cochée d’avance.
- Accueil : les prévisions sont visibles dans le bloc « Ce matin » (prochaines heures et cinq jours : ciel, températures, pluie), sans ouvrir de fenêtre.
- Facturation : la barre du bas est la même sur l’accueil de l’appli et sur ses pages (Suivi, À faire, Clients) ; dans les Réglages, le bouton « Enregistrer » ne recouvre plus les champs.
- Travaux publics : l’en-tête montre le nom de l’appli et la flèche pour changer d’appli, comme les autres applis ; le titre n’est plus affiché deux fois.

## 10.41.1 · retours après la refonte — 2026-11-30

- Mise à jour plus sûre : le téléphone ne peut plus garder un ancien fichier de l’application à côté des nouveaux juste après une publication (écrans mélangés, ancienne météo).
- Accueil : l’encadré « Satellite · À vérifier » et la section « À décider » sont retirés. Les signaux satellite restent dans la fiche parcelle, le panneau Satellite de la carte et l’appli Satellite.
- Accueil, style Terroir : le bloc « Portance » est de nouveau lisible.
- Facture en brouillon : la feuille tient entière dans l’écran du téléphone ; le tableau et les totaux restent dans la feuille, à la même échelle que le reste.
- Gestion : la barre du bas garde le même style sur la page Trésorerie que sur l’accueil de l’appli.
- Carte › Couches › Parcelles PAC/RPG : fermer la feuille ne coupe plus le chargement, qui continue jusqu’au bout avec sa progression visible sur la carte ; la progression n’apparaît plus en double derrière la feuille.
- Troupeau : « Registre complet », « Import » et « Atelier bovin » (achats et ventes) refaits dans les deux styles, en page entière.
- Plein champ : le dossier et le plan de ferme imprimés n’utilisent plus de police serif. Les factures gardent la police de leur modèle.

## 10.41.0 · deux styles visuels, écrans refaits (refonte, étape 2) — 2026-11-29

- Nouveau réglage « Style visuel » (Réglages › Affichage) : « Terroir épuré + » (par défaut, clair ou sombre selon le thème) ou « Plein champ » (toujours sombre, textes et cibles plus grands). Le choix est mémorisé sur l’appareil et ne touche à aucune donnée.
- Aujourd’hui, saisie rapide, fiche parcelle et carte sont refaits dans les deux styles. La salutation de l’accueil est retirée ; la tuile du haut s’appelle « Maintenant » en Plein champ. La saisie rapide garde son assistant en trois étapes.
- Troupeau, Facturation, Matériel, Gestion, Réglementaire, Travaux publics et Réglages : accueils et écrans refaits dans les deux styles. La fiche animal, le suivi de facturation, la trésorerie, le registre phyto, la fin de journée et la page Affichage s’ouvrent en page entière, avec un bouton « Retour ».
- Facturation : trois modèles visuels de facture (Épuré, Terroir, Contraste), choisis dans Facturation › Réglages › Modèle visuel des documents. Fond blanc pour l’impression, aucun bandeau plein. Les factures émises avant restent dans leur mise en page d’origine. L’aperçu à l’écran et le PDF exporté suivent le modèle choisi.
- Polices : Space Grotesk et IBM Plex Mono sont embarquées pour Plein champ (licence OFL, fichier `space-plex-fonts-LICENSE.txt`).
- Contraste du texte secondaire et tertiaire relevé en Terroir (cible ≥ 4,5:1). La couleur des parcelles sur la carte est plus pleine en Plein champ.
- Téléphone : le micro et l’assistant IA quittent l’écran flottant. Ils restent dans la feuille de saisie (appui long sur « + » pour la dictée) et dans le menu profil ; sur ordinateur, ils restent à l’écran.
- Rien ne disparaît : les éléments repliés (menus, notifications, préférences) restent accessibles depuis le menu profil ou la fiche concernée. Les données et le format de sauvegarde ne changent pas : aucune migration, aucune réimportation.
- Non encore repris : les écrans Troupeau « Registre », « Import » et « Achats et ventes » gardent leur mise en page actuelle ; l’impression garde sa police habituelle.

## 10.40.3 · palette « Terroir épuré + » (refonte, étape 1) — 2026-11-24

- Apparence seule, d’après la proposition retenue de la refonte Figma : seules les variables de `tokens.css` changent, aucun écran ni aucune action n’est modifié.
- Thème clair : encre un peu plus verte (#1e2a23), texte secondaire plus contrasté (#5a645e), filets plus chauds (#e6e1d6), ambre, brique et ardoise plus nets pour les alertes, retards et informations (contrastes AA conservés).
- Cartes aux coins moins arrondis (22 → 16 px), plus sobres.
- Nouveaux jetons pour les étapes suivantes : `--info-soft` (clair et sombre) et `--hit-primary` (56 px, actions principales). Thème sombre, Plein champ et contraste renforcé inchangés.

## 10.40.2 · en-tête et assistant allégés — 2026-11-24

- Apparence seule, d’après la maquette « Parcelles — refonte » : aucun bouton retiré, aucune action déplacée, la saisie rapide (« + ») et le formulaire de travail sont inchangés.
- En-tête : le badge « 100 % local » perd sa bordure verte et la pastille de profil passe du vert foncé au vert pâle ; l’état de synchronisation reste le seul repère coloré.
- Téléphone : le micro et l’assistant IA deviennent deux ronds de 48 px (au lieu d’une pilule de 136 px) et masquent moins le contenu ; le nom accessible « Assistant IA » est inchangé.
- Liste des parcelles (téléphone) : chaque parcelle qui a un contour affiche sa forme réelle, teintée par la culture, à la place de la barre de couleur (gardée pour une parcelle sans contour).
- Accueil (téléphone) : en-tête plus court (titre de 44 à 34 px, marges resserrées, pastille de profil allégée), les travaux du jour remontent d’environ 80 px.
- Titres des autres écrans (Parcelles, Planning, Troupeau, fiche parcelle) ramenés à 34 px sur téléphone, comme l’accueil.

## 10.40.1 · retour au visuel de la 10.39.0 — 2026-11-23

- Le nouveau visuel de la 10.40.0 (verre, tuiles, grands chiffres) est retiré : l’application retrouve exactement l’apparence et les écrans de la 10.39.0. Aucune donnée n’est touchée (format inchangé).
- Retrait de la dépendance @dataconnect/generated ajoutée par erreur dans package.json.

## 10.39.0 · démarrage signature, mouvement cohérent, finitions — 2026-11-23

- Démarrage plus rapide : le premier écran part des données locales ; la synchronisation cloud dispose de 600 ms, puis l’écran se met à jour dès qu’elle répond (avant, une connexion lente bloquait l’ouverture plusieurs secondes).
- Plus de flash clair : le thème (sombre, cabine de nuit) est posé avant le premier affichage ; couleurs du lancement Android alignées sur le fond crème ; nom d’application « Parcelles ».
- Nouvelle signature au lancement : une parcelle se dessine, puis le nom apparaît en serif. Elle se joue pendant le chargement et accélère dès que l’application est prête (jamais plus de 160 ms d’attente) ; l’accueil monte pendant que la marque s’efface, sans double apparition. Aucun mouvement en « réduire les animations ».
- Le message « Ouverture automatique… » ne s’affiche plus ; un message n’apparaît qu’après 3 s de chargement. L’étape « synchronisation » n’est montrée que si elle est activée.
- Feuilles : sur téléphone, elles montent du bas ; la fermeture est animée (croix, fond, Échap, glissé depuis la position du doigt) et une feuille relâchée trop tôt revient en douceur.
- Onglets de Travaux et filtres de Parcelles : seule la liste se renouvelle, l’écran ne clignote plus. Arrivée sur la Carte : les contrôles apparaissent en fondu (la carte elle-même ne bouge pas).
- Micro-retours : coche « fait » de l’accueil, voile « Enregistré » en fondu, toasts qui s’effacent et se replacent en glissant, compteurs qui partent de l’ancienne valeur.
- Socle : durées et courbes de mouvement partagées (tokens.css, motion.js), un seul effet d’appui, barres et interrupteurs animés sans recalcul de mise en page.
- Finitions : boutons désactivés et occupés distincts, zones tactiles de 48 px (interrupteurs des couches et du suivi terrain, « Utiliser ici » compris), petits textes plus contrastés, graisses ramenées à 700, squelette de chargement pour les travaux d’une ferme cloud en première synchronisation, bandeau hors ligne sur les jetons de couleur.
- Typographie : échelle de tailles en jetons (--fs-caption à --fs-title), appliquée à l’accueil, aux Parcelles, au Planning et aux feuilles n° 160 (écarts d’un demi-pixel supprimés). Saisie rapide sans parcelle : le message et ses actions passent à la ligne au lieu d’écraser le texte en colonne.

## 10.38.0 · contrôle phyto selon le terrain, budget de performance — 2026-11-13

- Contrôle d'un traitement : la ZNT est comparée à la distance réelle au cours d'eau (dernière évaluation réglementaire de la parcelle, 5 m minimum si la fiche ne précise rien) et indique la bande à ne pas traiter.
- Règle abeilles : sur une culture attractive en floraison (stade saisi, ou stade estimé à ± 7 jours), alerte si le produit n'a pas la mention abeilles et si l'heure de début sort du créneau de 2 h avant à 3 h après le coucher du soleil, calculé sur l'appareil pour la parcelle.
- Délai avant récolte : sans récolte saisie, il est comparé à la maturité estimée de la culture.
- Ces alertes paraissent dans le formulaire de travail et dans la saisie rapide ; elles ne bloquent jamais l'enregistrement.
- Écran Parcelles plus rapide sur une grosse exploitation : travaux, tâches et pâturages sont regroupés par parcelle en un seul passage (`selectors.js`) au lieu d'être refiltrés pour chaque parcelle ; sur 400 parcelles et 8 000 interventions, le contexte de la liste passe de 282 ms à 3 ms et le tri « récent » de 38 ms à 8 ms.
- Levée contrôlée par satellite (`ndvi-phenology.js`), dans la carte « Sommes de températures » de la parcelle : le NDVI de Sentinel-2 voit la végétation quand elle couvre le sol (blé vers 2-3 feuilles), pas la levée elle-même, et des repousses peuvent verdir juste après le semis ; il sert donc de contrôle, jamais de recalage d'office. Verdissement dans les délais : « cohérent avec la levée calculée » ; plus de 15 jours après : levée plus tardive, à vérifier ; sol encore nu 20 jours après la levée calculée sur au moins deux images : levée ratée ou tardive, à vérifier. Dans ces deux cas, « Saisir le stade observé » ouvre le formulaire habituel. Verdissement plus de 5 jours avant la levée calculée (repousses) : ignoré ; aucune conclusion si une température manque. La carte se met à jour quand les images satellite arrivent.
- Itinéraire de la campagne suivante d'après vos habitudes (`campaign-itinerary.js`, Plus › Planifier, appli Champs et Planifier la campagne) : pour chaque parcelle dont la culture est prévue, premiers travaux à leur date habituelle (semis vers le 10 oct., d'après 3 campagnes), puis l'enchaînement habituel (désherbage 21 jours après), avec produit, dose et matériel habituels ; besoins en intrants (dose × surface) et IFT prévisionnel. Un travail déjà prévu n'est pas reproposé ; les lignes cochées deviennent des travaux « À faire », la raison gardée en note.
- Rendement probable par parcelle (`yield-forecast.js`), en tête du panneau Rendement de l'onglet Économie : objectif saisi, sinon moyenne olympique des campagnes passées, corrigé du NDVI comparé aux parcelles de même culture (−25 % à +10 % au plus) et d'une réserve en eau basse à un stade sensible (−8 % au plus), avec une fourchette de ±15 % et chaque correction expliquée ; la récolte mesurée le remplace. Il part aussi dans le résumé envoyé à l'assistant distant. Calculé dans le module différé Rendement : rien de plus au démarrage.
- Factures électroniques fournisseurs lues hors ligne (`facturx.js`), sans envoi ni dépendance : PDF Factur-X / ZUGFeRD (XML embarqué) et XML CII ou UBL. Dans « Photo d'étiquette ou de facture », le champ « Facture électronique » affiche l'en-tête (fournisseur, numéro, date, HT, TVA par taux, TTC, échéance) et les lignes à rapprocher du stock, validées une à une comme une facture lue ; le document rangé porte le récapitulatif repris par le solde de TVA. Une facture PDF ou XML partagée depuis une autre application y arrive directement ; un PDF ordinaire reste rangé dans Documents. Prix ramenés à l'unité (« 180 € les 10 L » → 18 €/L) et, en cas de remise de ligne, au prix réellement payé ; unités UN/ECE traduites (TNE → t, LTR → L, XBG → sac…). Avoir (codes 381, 261, 262, 396, 532 ou CreditNote) : montants négatifs, sa TVA se retranche du solde, aucune entrée de stock proposée. Ligne sans quantité positive (consigne, remise) : signalée, comptée dans les totaux, pas dans le stock. « Ranger seulement la facture » pour une prestation ou un profil sans lignes. Trésorerie : une facture fournisseur avec une échéance à venir (document rangé ou achat lu) est comptée une seule fois (même clé d'achat, ou même fournisseur, numéro et date), pour son reste à payer (acompte ou paiement comptant déduits, rien si elle est réglée), un avoir en déduction ; une facture en devise étrangère est signalée, pas convertie ; les entrées de stock de cette facture ne sont plus recomptées comme achats d'appro, celles d'une facture sans échéance le restent. Lecture en un seul passage, sans expression régulière à retour arrière : un fichier piégé ou abîmé est refusé en quelques millisecondes.
- « Organise ma semaine » respecte les interdits (`placement-rules.js`) : épandage en période d'interdiction en zone vulnérable, traitement avec une récolte prévue dans le délai avant récolte ou une AMM retirée, traitement sur une parcelle où des animaux sont au pré, récolte dans le DAR d'un traitement, délai de rentrée. Le jour est écarté avec sa raison (« sam. : épandage interdit en zone vulnérable … jusqu'au 1 févr. 2027 ») ; un délai de rentrée qui finit dans la matinée devient une précision (« après 9 h »). Déplacer un travail à la main sur un jour interdit affiche l'avertissement.
- Assistant distant : un résumé de l'exploitation calculé sur l'appareil part avec chaque question (`assistant-summary.js`, 2,5 Ko au plus) : « À décider » de l'accueil, retards et prochain travail, IFT de la campagne, conformité, parcelles avec culture, surface et stade estimé. Il paraît dans l'aperçu « Ce que j'envoie » et suit l'anonymisation.
- Modèles de travaux (Plus › Planifier, et dans l'appli Champs) : liste des modèles, les plus repris en tête, avec Utiliser, Renommer et Supprimer (corbeille, annulable). La saisie rapide propose « Depuis un modèle » pour le type choisi : un appui remplit produit, dose, unité et matériel.
- Affichage plus rapide : les écrans lisent une seule copie partagée de l'état tant qu'il ne change pas (`Store.view()`), au lieu d'une copie complète par lecture. Sur 400 parcelles et 8 000 interventions, ouvrir Parcelles passe de 54 copies (251 ms) à 4 (19 ms), Aujourd'hui de 231 ms à 44 ms, Travaux de 88 ms à 29 ms.
- Premier chargement plus court : les 222 modules du démarrage sont préchargés dès l'en-tête (`tools/modulepreload.mjs`), au lieu d'être découverts étage par étage ; en 3G simulée, 34,6 s → 32,0 s. Les notes vocales (78 Ko) se chargent juste après le premier affichage.
- Correction : le bouton « Tester » d'une automatisation ne modifie plus l'état affiché.
- Mesure de performance réaliste : le serveur de test compresse en gzip comme GitHub Pages (957 Ko de JavaScript réellement transférés au démarrage, pas 2,7 Mo) ; `perf-budget.json` recalé. Démarrage depuis le cache, processeur ralenti ×4 : environ 0,3 s.
- Développement : `test-budget.mjs` (dans `npm test`) bloque toute hausse du poids chargé au démarrage (2,85 Mo, 223 modules), d'`app.js`, de `design-v3.css` et du coût de copie de l'état sur une grosse exploitation.

## 10.37.0 · seuils réglables, course contre la météo par parcelle — 2026-11-13

- Course contre la météo : les jours praticables sont calculés pour chaque parcelle (station la plus proche, bilan hydrique du sol prolongé avec la prévision) ; une parcelle détrempée est conseillée plus tard et « Pourquoi ? » dit quelles parcelles sont bloquées et jusqu'à quand.
- Réglages : « Proposer de facturer après » (15, 30, 45 ou 60 jours) dans les réglages de la facturation, et « Protection d'un fongicide » (7, 10, 14 ou 21 jours) dans les seuils des alertes sanitaires ; « couvert jusqu'au … » suit la valeur réglée.
- Automatisations proposées : le délai entre les deux gestes se règle (7, 14, 21 ou 30 jours) et la meilleure proposition paraît dans « À décider », seulement pour les rôles qui peuvent créer une règle ; « Pas pertinent » vaut « Non merci ».

## 10.36.0 · course contre la météo, maladies selon le stade, NDVI comparé, durées GPS, automatisations proposées, facturation en un geste — 2026-11-13

- Course contre la météo : quand une récolte, un ensilage, une fauche, un semis ou un travail du sol sur plusieurs parcelles ne tient pas avant la pluie annoncée ou à cause d'un sol trop humide, l'accueil affiche les hectares restants, les jours de travail, les jours praticables et les parcelles par lesquelles commencer (`weather-race.js`).
- Alertes maladies calées sur le stade de la culture (septoriose dès 1-2 nœuds, fusariose à la floraison, sclérotinia en floraison) et sur la protection d'un fongicide récent : « couvert jusqu'au … » au lieu d'une alerte, puis alerte si le risque dure après (`disease-window.js`).
- Satellite : chaque parcelle est comparée à la médiane NDVI des parcelles de même culture mesurées à ± 5 jours ; une parcelle nettement en retard est signalée dans l'écran Satellite et dans « À décider » (`ndvi-peers.js`).
- Les durées estimées (planning de la semaine, charge de travail, planning du jour) utilisent le débit réel mesuré par vos passages GPS dès 3 passages du même travail, avec la source affichée (`gps-rates.js`).
- Automatisations : Parcelles repère vos enchaînements répétés (après un travail A sur une parcelle, vous créez B dans les 14 jours, au moins 3 fois sur 2 campagnes) et propose la règle correspondante, à créer après confirmation ou à écarter par « Non merci » (`gesture-rules.js`).
- Facturation : l'accueil propose de relancer une facture en retard (en tenant compte des habitudes de paiement du client) et de préparer la facture des travaux réalisés non facturés depuis plus de 30 jours, toujours avec confirmation (`billing-actions.js`).
- Correction : une tâche d'automatisation fermée avec le statut « Terminée » n'est plus recréée en double.
- Planning de la semaine : réglage « Journée » (6 à 14 h de travail par jour), utilisé pour la charge des jours, les propositions et la course contre la météo.
- Les statuts « Annulée » et « Terminée » (imports, autres outils, synchronisation) sont ramenés à « Annulé » et « Terminé » : un travail annulé importé ne compte plus dans les marges, l'IFT ou les retards.
- Durées : un matériel qui a son propre historique (3 références ou plus) garde son débit plutôt que le débit GPS de tous les matériels.
- Facturation : les cartes « Relancer » paraissent aussi quand les factures n'ont pas de fiche client.
- Test de l'assistant (« demain ») rendu indépendant du fuseau horaire.

## 10.35.0 · troupeau à surveiller, planning corrigé — 2026-11-13

### Troupeau
- **« À surveiller »** (`herd-watch.js`), dans l'onglet Troupeau (5 premiers) et dans le registre complet (tous, avec l'intervalle vêlage-vêlage moyen) : vache sans vêlage depuis plus de 400 jours et sans insémination ni saillie depuis ; génisse de plus de 36 mois jamais vêlée ni mise à la reproduction ; intervalle vêlage-vêlage du dernier vêlage au-delà de 420 jours (vêlage de moins d'un an) ; jeune de moins de 24 mois qui perd du poids, ou dont le GMQ des deux dernières pesées est sous 75 % de la médiane des jeunes du même sexe ; 3 soins ou plus en 12 mois. Une vache inséminée ou saillie depuis moins de 290 jours est présumée pleine ; au-delà, sans vêlage, le motif le dit (« inséminée le … sans vêlage enregistré depuis »). Les vêlages comptent aussi les naissances des veaux rattachés à la mère ; « génisse » ne vise que les femelles nées sur l'exploitation (une vache achetée ou importée a un passé inconnu). Dans l'onglet, une ligne par animal (« + 1 autre point »). Repères indicatifs d'un troupeau allaitant.
- **Croissance** (`herd.js` `dailyGain`) : deux pesées le même jour ne bloquent plus le calcul (la dernière saisie du jour est comparée à la pesée d'un jour antérieur).

### Planning (relecture)
- Le rattrapage des retards ne se fait que dans la semaine en cours (un retard n'est plus repoussé à une semaine lointaine) ; les heures d'un retard replacé quittent son ancien jour ; une carte déplacée à la main vers une parcelle détrempée, aujourd'hui ou demain, est signalée (« sol trop humide »).

## 10.34.0 · marges comparées à culture égale, rattrapage de la semaine — 2026-11-12

### Planning
- **Rattrapage des retards** (`week-planner.js`, « Proposer » de la semaine) : les travaux en attente dont l'échéance est passée sont replacés avec les travaux sans date, d'abord et du plus ancien au plus récent, avec la raison « en retard, prévu le 9 nov. » ; « Appliquer » ne change que l'échéance (comme « Reporter »), en une écriture annulable ; rien n'est rattrapé sur une semaine déjà passée ; l'ancien jour n'affiche plus la carte déplacée ;
- **Portance des sols** : avec un bilan hydrique de moins de 24 h (écran Portance), une parcelle « à éviter » n'est pas proposée aujourd'hui ni demain (raison donnée dans « Non placés »), une parcelle « limite » passe après les autres ces deux jours ; au-delà, le sol peut se ressuyer et rien n'est conclu.

### Correction
- **Marges** (`pilotage.js`) : un travail « Annulée » (au féminin) n'est plus compté dans les charges, comme « Annulé » ; toutes les marges (parcelles, cultures, historique, écarts) en bénéficient.

### Économie
- **Historique des campagnes, vue par parcelle** (`campaign-history.js`) : chaque année, la parcelle est comparée à la moyenne (pondérée par la surface) des autres parcelles de la même culture cette campagne-là, et non plus à la moyenne de toute l'exploitation (une prairie paraissait toujours « sous la moyenne » face au blé) ; sans autre parcelle de sa culture, l'année n'est pas comparable ; la vue par culture garde la moyenne de l'exploitation ;
- **Écarts à culture égale** (`margin-gap.js`), section de l'historique pour la dernière campagne : « Les Brosses : −400 €/ha par rapport aux 2 autres parcelles de Blé tendre, dont produit −200 €/ha (rendement 6 contre 7 t/ha), engrais −200 €/ha » ; postes produit, engrais, phyto, semences, mécanisation et autres travaux, forfait, calculés sur les mêmes travaux et le même forfait que le moteur de marge ; écarts signalés à partir de 50 €/ha et 10 % ; comparaison, pas cause certaine (valeurs partielles marquées).

## 10.33.0 · le fil « À décider » apprend de vos réponses, travaux de saison, garde-fou de saisie, pousse de l'herbe — 2026-11-12

### Saisie
- **Garde-fou fondé sur l'historique** (`entry-guard.js`), dans le formulaire complet et dans la saisie rapide du « + » : surface travaillée supérieure de plus de 5 % à la parcelle ; dose au moins 3 fois plus forte ou plus faible que la médiane des doses passées (même produit et même unité, sinon même culture et même type, 2 saisies au moins) ; même produit déjà appliqué ou prévu sur la parcelle à moins de 7 jours (échéance du travail prévu, report compris) ;
- **Jamais bloquant** : les points à vérifier s'affichent en tête du formulaire (« Enregistrer quand même ») ; un second appui confirme les mêmes points, une correction relance la vérification ; les travaux d'une même saisie ne se comparent pas entre eux.

### Habitudes
- **Calendrier des travaux de saison** (`habits.js`, `learnCalendar` / `calendarDue`) : pour chaque couple culture et type de travail, date du premier passage par parcelle et par campagne sur les 3 campagnes passées (médiane par campagne, au moins 2 campagnes, dates groupées sur 45 jours au plus) ; comble l'angle mort des travaux sans travail habituel avant eux (semis, première fauche), les autres restant au rappel « travail habituel non fait » ;
- **Rappel** « Semis de saison à prévoir · Blé tendre » de 7 jours avant la période habituelle à 10 jours après (« en retard » au-delà de la période), pour les parcelles de la culture (rotation de la campagne, sinon culture de la parcelle) sans ce travail prévu, en cours ou fait ; toutes les parcelles en une carte, avec leurs hectares ; même réglage que les autres rappels d'habitude ; une période à cheval sur le 1er août (moisson) est suivie d'une campagne à l'autre ; un travail prévu ou fait à moins de 60 jours de la période compte (date de réalisation s'il est fait, échéance s'il est prévu) ; une culture de parcelle restée celle de la campagne passée, sans rotation saisie, n'est pas prise pour la culture de la campagne ;
- **« Planifier »** ouvre le travail groupé prérempli (parcelles cochées, type, date de début de période, statut « À faire »), depuis le fil comme depuis la cloche des notifications : rien n'est enregistré sans validation.

### Pâturage
- **Pousse de l'herbe estimée** (`grass-growth.js`) : repère mensuel d'une prairie de plaine (de 3 kg MS/ha/j en janvier à 70 en mai), corrigé par la température moyenne des 7 derniers jours (nul sous 4 °C, plein de 10 à 22 °C, freiné au-delà) et par la réserve en eau moyenne des prairies (bilan hydrique, plein au-dessus de 50 %, nul sous 10 %) ; calculé sur l'appareil à partir des caches météo, sans appel réseau ; un bilan hydrique de plus de 10 jours est ignoré ;
- **Branchée dans le conseil de rotation** (écran Pâturage et fil « À décider ») : la repousse allonge les jours d'herbe restants et ceux des paddocks proposés ; « Pourquoi ? » donne l'estimation et ses hypothèses ; la confiance reste « moyenne » (estimation, pas mesure) ; sans température récente, calcul inchangé ; un lot au-delà du seuil de pression reste « à sortir » même si la repousse estimée couvre sa consommation.
- **Herbe insuffisante** (`grassShortfall`) : pousse estimée × surface en herbe face aux besoins des lots au pré (UGB × 15 kg MS/j) ; sous 80 %, carte « L'herbe ne suffit plus aux lots au pré : affourager ou réduire le chargement » dans le fil « À décider » (sous 50 % : à surveiller), avec les chiffres et les hypothèses ; jamais de novembre à février (affourager est alors la règle), ni quand un pré occupé n'a pas de surface, ni sans le module Élevage ;
- **Rupture du stock de fourrage** : le bilan fourrager (date de couverture et manque en t MS, déjà calculés dans l'écran Fourrage) devient une carte du fil quand le stock ne tient pas l'hivernage paramétré (urgente à 7 jours de la rupture, à surveiller à 30 jours) ; `forage.js` est chargé à la demande, seulement si des lots d'hivernage sont paramétrés et le module Élevage actif, et l'accueil est redessiné à son arrivée ;
- **Bilan fourrager corrigé** : un inventaire saisi pendant l'hivernage précédent ne sert plus de base au stock de l'hiver suivant (la consommation de la fin de l'hiver passé n'y était pas déduite, le stock était surestimé).

### Accueil
- **Retour sur chaque carte** (`decision-feedback.js`), dans le volet « Pourquoi ? · Votre avis » pour garder les cartes compactes sur téléphone : « Fait » masque la carte 7 jours, « Pas pertinent » 14 jours, « Plus tard » 1 jour (alerte urgente ou échéance à 2 jours ou moins) ou 3 jours ; une carte masquée revient tout de suite si sa gravité augmente ;
- **Rang appris par type d'alerte** : à partir du 2e « Pas pertinent » en 90 jours, le score du type baisse de 20 % par refus (plancher 40 %), jamais pour une alerte urgente ; chaque « Fait » le relève de 10 % (plafond 130 %) ; la raison est ajoutée dans « Pourquoi ? » ;
- **Réversible** : « Annuler » dans le message de confirmation, « Réafficher » en bas du fil (l'apprentissage par type est conservé) ; retour rangé dans les préférences de l'appareil (`preferences.decisionFeedback`), non synchronisé, purgé au-delà de 90 jours et de 200 cartes.

## 10.32.0 · TVA de bout en bout, TVA nette, point du matin, assistant qui apprend — 2026-11-12

### TVA
- **Client exploitant agricole** : choix Oui / Non / Ne sais pas sur les fiches client, pré-rempli par la recherche SIREN (code NAF 01.1 à 01.5, 02.1 à 02.3, ou GAEC / EARL / SCEA ; annulé si une entreprise non agricole est choisie ensuite, jamais à la place d'un choix manuel) ; prioritaire sur la déduction par le nom pour le taux forestier ;
- **Destination de la récolte** sur la fiche parcelle (humaine, animale, semences, énergie, autre), liée à la culture : prioritaire sur le libellé pour le taux des travaux à façon ;
- **Lignes créées depuis les travaux** : taux conseillé repris quand il est sûr ou probable (hors franchise et remboursement forfaitaire), sinon taux des paramètres ; le gazole refacturé suit le taux de son travail ; arrachage de vigne à 20 % ;
- **Apprentissage** : un taux corrigé à la main dans l'éditeur est retenu pour cette désignation (après le catalogue).

### Facturation
- **TVA nette** (`vat-balance.js`) : TVA collectée moins TVA déductible des factures d'achat lues par le lecteur de documents (une facture lue deux fois n'est comptée qu'une fois) ; achats sans TVA connue signalés ; sans objet en franchise ou au remboursement forfaitaire ;
- **Prix ou quantité anormaux** (`price-anomaly.js`) : avertissement non bloquant avant émission, comparé d'abord aux prix du client (devis refusés et factures annulées exclus) ;
- **Trésorerie** (`payment-habits.js`) : factures attendues à l'échéance plus le retard moyen réel du client (au moins 2 factures payées, jamais plus tôt que l'échéance) ; « quand vais-je être payé ? » dans l'assistant.

### Agronomie
- **Zones vulnérables** (`zv-calendar.js`) : calendrier national d'interdiction d'épandage (arrêté du 19 décembre 2011 modifié, annexe I, version consolidée après l'arrêté du 30 janvier 2023), périodes régionales facultatives qui prolongent la nationale ; alerte R12 sur les épandages prévus, R3B aligné, « puis-je épandre du lisier sur … ? » ;
- **Point du matin** (`morning-brief.js`) : travaux du jour rapprochés des créneaux de traitement, de la portance, des délais avant récolte et de rentrée, des risques et des interdictions d'épandage ; dans le fil « À décider » et dans l'assistant.

### Assistant
- **Questions de suivi** (`assistant-followup.js`) : « et Dupont ? », « et demain ? », « et le mois dernier ? », « et au Grand Champ ? » ; la question comprise est affichée ; une relance non comprise part à l'assistant distant s'il est configuré ;
- **« Pas utile »** sur les conseils des notifications (`learning.js`) : deux refus masquent le conseil pour la parcelle jusqu'à la fin de la campagne (jamais les conseils urgents), avec « Annuler ».

### Tests
- Les nouveaux fichiers de test (y compris ceux de la 10.31.0) sont ajoutés à `npm test`.

## 10.31.0 · TVA plus fine, assistant de facturation, conseil agronomique — 2026-11-12

### TVA
- **Conseil de taux** (`vat-advisor.js`) d'après le BOFiP BOI-TVA-SECT-80-70 (version du 25/03/2026) : opérations de façon (récolte, labour, hersage, binage, disquage, pressage, broyage de paille) au taux du produit obtenu (blé 5,5 %, céréales fourragères 10 %, chanvre et vin 20 %) ; semis, plantations, pulvérisations, désherbage, épandage, tri, stockage, terrassement, drainage toujours à 20 % ; transport, location, ensilage, fauche, enrubannage, séchage à 20 % « à vérifier » ; travaux forestiers à 10 % seulement pour un exploitant agricole et jusqu'au 31/12/2028 (LF 2026), 20 % pour un particulier ou une collectivité ; travaux dans un logement, franchise, frais refacturés au taux de la prestation principale ;
- **Correction** : moisson, labour, hersage et binage étaient proposés à 20 % ;
- **Éditeur** : la proposition tient compte du client et de la date, cite les autres taux possibles et l'explication ; un taux choisi à la main n'est jamais remplacé ;
- **Contrôle avant émission** : avertissements non bloquants (frais accessoires à un autre taux que la prestation, forestier à 10 % hors exploitant ou après 2028, taux réduit agricole pour un particulier, 0 % sans motif, client UE sans autoliquidation, logement à 10 % sans attestation, taux contraire à une règle sûre).

### Facturation
- **Saisie rapide** plus tolérante : prix sans « € » après une quantité (ligne « à vérifier »), forfaits, voyages et passages, prix TTC convertis en HT, remises par ligne ou sur le total ;
- **Assistant** (`billing-assistant.js`) : reste dû par client, impayés et retards, chiffre d'affaires et encaissements (mois, trimestre, année, campagne), travaux non facturés, devis à relancer, dernière facture, prix pratiqué, TVA collectée sur la période (selon encaissements ou débits, TVA déductible non connue).

### Agronomie
- **Assistant** (`agro-knowledge.js`, `agro-assistant.js`) : « puis-je traiter aujourd'hui / demain », délai avant récolte, délai de rentrée, semis et portance du sol, risques maladies, gel et chaleur, azote apporté, culture suivante ; les demandes de création (« planifie un traitement… ») ne sont jamais prises pour des questions ;
- **Veille quotidienne** : 5 nouvelles alertes (retour trop rapide d'une culture, nombre maximal d'applications dépassé, produit retiré prévu après sa date limite, analyse de sol de plus de 5 ans, parcelle travaillée sans culture renseignée pour la campagne).

## 10.30.0 · mises à jour automatiques partout, lecteur de documents, conseils chiffrés — 2026-11-12

### Mises à jour automatiques
- **Registre des données de référence** (`auto-update.js`) : chaque source a sa fréquence de vérification, un cache horodaté et un repli hors ligne (dernière valeur connue, puis valeur embarquée) ; état visible dans Mes données › Diagnostic › « Données de référence » (« à jour le … », « Vérifier », « Tout vérifier »). Vérifications au démarrage, au retour du réseau et au retour sur l'appli, seulement dans l'onglet qui écrit ;
- **RPG** : le dernier millésime publié est lu sur la couche `RPG.LATEST` de la Géoplateforme (le RPG 2025 est désormais utilisé ; 2026 le sera dès sa publication) ; années non publiées retenues 30 jours ; liste des années du contrôle des parcelles alignée ; libellés des codes cultures PAC tenus à jour depuis la nomenclature officielle (data.gouv) ;
- **Catalogue phyto E-Phy** : détection des nouvelles publications sur data.gouv et mise à jour automatique (réduite aux cultures de l'exploitation, jamais en 4G ni avec l'économiseur de données) ; correction de la lecture du fichier officiel (colonne « identifiant usage » : 0 usage importé auparavant) ; un catalogue vide ou réduit de moitié est refusé ;
- **Appli** : recherche d'une nouvelle version au retour sur l'appli, au retour du réseau et toutes les 30 min ; installation sans perdre une saisie en cours ;
- **Météo** : rafraîchie dès qu'elle vieillit, cache météo par parcelle ;
- **Zones vulnérables nitrates** : détectées pour chaque parcelle (Sandre), sans saisie ;
- **Carte hors ligne** : tuiles de plus de 30 jours renouvelées en tâche de fond, zone étendue aux nouvelles parcelles ;
- **Indices satellite (NDVI)** : actualisation automatique quand elle est due (désactivable dans les Paramètres) ;
- **Couches réglementaires** : édition des cours d'eau BCAE détectée, couche disparue signalée ;
- **Prix du gazole** : prix moyen du moment proposé (data.economie.gouv.fr), jamais appliqué sans appui ;
- **Barèmes non automatisables** (indice des fermages, barèmes publiés en PDF) : leur âge est signalé et une valeur périmée est indiquée comme telle.

### Intelligence et saisie
- **Lecteur de documents hors ligne** : « Scanner du texte » de l'iPhone (ou Google Lens, ou un collage) dans la fiche « Photo d'étiquette ou de facture » ; l'appli lit seule type de document, fournisseur, date, numéro, lignes (quantité, unité, prix, lot, AMM), totaux HT/TVA/TTC avec contrôle de cohérence, conditionnements (« 2 × 3 L = 6 L ») et retient les habitudes de chaque fournisseur ;
- **Fil « À décider »** sur l'accueil : les décisions du moment classées par enjeu (ha, €, jours restants), chacune avec « Pourquoi ? » et une action en un appui ;
- **Veille agronomique** (`conseils.js`) dans les notifications : délai avant récolte, dates limites de semis, retours trop rapides d'une culture, azote, travaux en retard critiques ;
- **Besoins en intrants** : le stock est comparé aux travaux prévus (manques datés, lots périmés avant l'emploi, AMM retirées) avec tâche de commande préremplie ;
- **Dérive des coûts** dans l'onglet Économie de la parcelle : postes qui s'écartent de l'historique, prix et rendement d'équilibre ;
- **Rotation du pâturage** : jours d'herbe restants par lot et prochain paddock conseillé, avec bouton de déplacement ;
- **Valeurs « comme la dernière fois »** pour le stock, le carburant et l'entretien ;
- **Correctif** : un délai avant récolte qui traverse le passage à l'heure d'hiver ne recule plus d'un jour.

### Vérifié sur les vrais services
- Les 6 sources de référence répondent depuis le site publié (RPG 2025, nomenclature 2026, E-Phy, BCAE 2026, gazole, zones vulnérables recoupées avec le Sandre) ;
- un rechargement de page pendant une vérification n'est plus compté comme un échec ;
- E-Phy : retéléchargement automatique au plus une fois par mois (fichier de ~4 Mo ; réseau mobile non détectable sur iPhone), sauf cultures changées ou « Mettre à jour maintenant » ;
- lecteur de documents : dates et numéros lus malgré un O à la place d'un 0, montants en milliers, numéro de facture après « FACTURE », brut et tare des tickets de pesée ;
- manques d'intrants : bouton « Préparer la commande » (tâche préremplie) ; couches réglementaires : erreur WFS renvoyée en HTTP 200 correctement signalée.

## 10.29.1 · saisie rapide : les actions ne sont plus prises pour des clients — 2026-11-12

- **Facturation, saisie rapide** : « Semis de blé », « Moisson de blé », « Fauchage de ray grass », « Pressage de paille »… ne déclenchent plus « Client introuvable » ; le premier mot n'est pris pour un client que s'il s'agit d'un nom propre qui n'est ni une action ni un produit (ou avec « pour », « chez », « client », « Nom : ») ; la désignation garde l'action (« Semis de blé » au lieu de « Blé ») ; « 200 balles » sert d'unité quand la désignation est déjà écrite ;
- **TVA proposée** : une prestation sur un produit (semis, moisson, transport de paille…) est proposée à 20 % et non au taux du produit ; « Vente de paille » reste à 10 %.

## 10.29.0 · PAC/RPG et nitrates rétablis, suppressions, import du troupeau, facturation plus intelligente — 2026-11-11

- **PAC/RPG** : API Carto (apicarto.ign.fr) a fermé ; les parcelles RPG sont lues sur le WFS de la Géoplateforme (`RPG.<année>:parcelles_graphiques`). Le millésime le plus récent est choisi tout seul : l'année en cours d'abord, puis les précédentes ; un millésime pas encore publié est écarté pour la session (le RPG 2025, puis 2026, sera pris dès sa mise en ligne) ;
- **Cadastre** : la parcelle cadastrale touchée sur la carte est lue sur le WFS « Parcellaire Express » de la Géoplateforme (mêmes champs qu'avant) ;
- **Zones vulnérables nitrates** : le service Sandre `zon_FXX` ne dessine plus la couche ; passage au service `zon` (`ZoneVuln_designation_FXX`) ;
- **Suppressions** : bouton « Supprimer » dans « Modifier le point » ; points de carte plus faciles à toucher ; haies, mares et autres éléments importés (IAE) ont une bulle avec « Supprimer » ; « Supprimer ce client » sur la fiche client de la facturation (corbeille, avec Annuler) ;
- **Import du troupeau** : fichiers Excel/ODS en plus du CSV, ligne de titre au-dessus des en-têtes acceptée, dates d'entrée et de sortie et motif de sortie reconnus, option « inventaire complet » qui marque comme sortis les animaux absents de la liste ; l'import général reconnaît une liste d'animaux et propose « Importer dans le troupeau » ;
- **Facturation, saisie rapide** : client reconnu n'importe où dans la phrase, nombres en lettres (« deux heures », « une demi-journée »), prix unitaires (« 55 € de l'heure », « 80 € la tonne », « 45 €/ha », « 4,5 € pièce »), quantité après la désignation (« fauchage 10 ha ») ;
- **Facturation, TVA proposée** : taux proposé selon la désignation (catalogue, habitude de l'exploitation, puis règle usuelle : 5,5 % alimentaire, 10 % paille, foin, bois de chauffage, animaux vivants, 20 % prestations), dans la saisie rapide et à la saisie d'une ligne ; franchise en base respectée ;
- **Facturation, clients** : recherche dans l'annuaire officiel des entreprises (nom, SIREN, SIRET, commune ou code postal) qui préremplit raison sociale, SIRET, n° de TVA et adresse ; la recherche des clients existants accepte aussi téléphone, n° de TVA et SIREN tapé avec espaces.

## 10.28.4 · champs qui dépassaient sur iPhone — 2026-11-11

- **Safari iOS** : les champs date et heure ne dépassent plus de leur bloc (Dates et conditions des factures et devis, travaux, tâches…) ; valeur alignée à gauche comme les autres champs ; les blocs de formulaire (fieldset) ne s'élargissent plus à leur contenu ;
- **listes déroulantes** : même hauteur, même bord et même chevron que les autres champs sur tous les navigateurs (sur iPhone, elles gardaient l'aspect natif, plus bas) ;
- outil : `tools/scan-webkit-champs.mjs` contrôle les dépassements de champs sous WebKit.

## 10.28.3 · défauts graphiques corrigés — 2026-11-11

Diagnostic visuel automatisé (`tools/scan-graphique.mjs` : débordements, textes coupés, icônes, cibles tactiles, chevauchements) sur plus de 300 écrans et fenêtres, téléphone 375 px et bureau, puis revue des captures une à une. Pas de changement de schéma (version 18).

- **icônes** : jeu redessiné ou complété dans `ui.js` (réglages, Parcelles, tracteur, route, cadrage, crayon, cadenas…), plus d’émojis ni de caractères (✓ ⚠ 🔒 ⚡ ＋) utilisés comme pictogrammes, pictogrammes par famille dans « Quel travail ? » à la place des deux lettres, icônes des notifications et du troupeau ; la pastille de la cloche ne masque plus l’icône ;
- **navigation** : libellés de la barre du bas qui ne se chevauchent plus à 375 px, sous-onglets du Planning en ruban défilant au lieu de se superposer ;
- **formulaires** : listes déroulantes et champs qui ne dépassent plus de leur colonne, champ fichier en vrai bouton, champs de recherche à la bonne hauteur, Échéance/Statut/Priorité de la tâche sur toute la largeur ;
- **fenêtres** : pieds de fenêtre en grille (boutons sur deux colonnes, libellés longs sur deux lignes au lieu d’être coupés), « Ajouter une rotation » lisible, croix et titre alignés, la feuille ne défile plus en entier ;
- **listes et cartes** : tuiles « Quel travail ? » sans mots coupés, chiffres des repères de l’accueil non rognés, bilan hydrique, Troupeau et Trésorerie sans débordement, « Modifier » et « Terminer » côte à côte dans les Tâches ;
- **carte** : outils en 3 colonnes sur téléphone, légende et bouton Outils masqués pendant la sélection multiple, aide de la sélection sur deux lignes et toast affiché en haut ;
- **fiche parcelle** : « Voir sur la carte » et « Ajouter un travail » de même hauteur, sur une ligne ;
- **textes** : espaces insécables avant « ? » et dans les guillemets pour éviter un signe seul à la ligne ; toast de réussite avec barre verte intérieure.

## 10.28.2 · débogage complet : 338 défauts corrigés — 2026-11-09

Audit de toute l’application (16 domaines, code et navigateur, téléphone et bureau, clair et sombre), chaque défaut reproduit avant d’être corrigé. Pas de changement de schéma (version 18). **Règles Firebase modifiées : redéployer `firestore.rules` et `storage.rules`.**

- **sécurité** : une pièce jointe « .pdf » qui contient du HTML n’exécute plus rien (affichée en PDF, et Storage refuse HTML, XML, SVG et JavaScript) ; les identifiants sont échappés dans les attributs et un identifiant contenant `< > " ' \`` est refusé (saisie, import, synchronisation, règles Firestore ; une sauvegarde piégée est écartée à l’ouverture) ; tous les exports CSV neutralisent les formules (`=`, `+`, `-`, `@`) ;
- **données** : un import (SHP, XLSX, historique, RPG) part en synchronisation ; « Sauvegarder puis tout restaurer » s’arrête si la sauvegarde de sécurité échoue ; les brouillons sont séparés par exploitation ; points de restauration « Avant un import » (5 gardés) ; « Définitif » de la corbeille et la suppression des sauvegardes demandent confirmation ;
- **carte** : un double clic sur Découper ou Fusionner ne crée plus de doublons, et lots, tâches et travaux à faire suivent les nouvelles parcelles ; un contour qui se croise est refusé ; annuler la fiche après un dessin demande confirmation ; mesure à pied et couche RPG corrigées ;
- **travaux** : un travail « À faire » a toujours sa date prévue ; un travail terminé ne peut pas être daté dans le futur ; la tournée clôt le travail prévu au lieu d’en créer un second ; « 3,5 » est bien lu 3,5 quel que soit le navigateur ; dose ou prix négatif refusés ; la durée suit l’heure de fin ;
- **troupeau** : un animal n’est plus compté deux fois, un veau né au pré est compté, dates de sortie incohérentes refusées, « Sortir du pré » propose Annuler et « Autre date… » ouvre la sortie sur ce lot avec une date au choix ;
- **calculs** : économie de la parcelle limitée à la campagne et aux travaux faits ; marges par culture en q/ha, simulateur, ISOXML L/ha, azote (interdictions), IFT, BCAE 7, PAC hors campagne en cours, prix unitaires des factures, milliers dans la saisie rapide ;
- **dates** : « aujourd’hui » est la date locale partout (plus de veille entre minuit et 2 h) ;
- **matériel** : QR « Plein » enregistre un plein de GNR, « En panne » se lève depuis la fiche, compteur à 2 décimales accepté ; les anciens pleins enregistrés en entretien par le QR sont lus comme des pleins d’engin (cuve, consommation ; coût compté une fois, en carburant ; aucune donnée réécrite) ; un plein dicté (« plein du tracteur 80 litres ») devient un vrai plein, litres obligatoires, avec Annuler ;
- **assistant et messages** : questions courantes reconnues, Annuler ramène au fil, conversation envoyée au service distant, SMS « Préparer » débloqué, consigne d’un travail confié conservée ;
- **accessibilité** : focus rendu après chaque fenêtre et enregistrement, raccourcis clavier inactifs quand une fenêtre est ouverte, recherches au clavier (Entrée, flèches) annoncées, contrastes corrigés, cibles de 44 px, titre d’onglet par écran ;
- **affichage** : en-tête et barre latérale, mode sombre, mode gants, mode compact, feuilles sur téléphone (pâturage, nouveau travail, trésorerie, restauration), calendrier, toasts limités et jamais sur les boutons ;
- **textes** : accords et pluriels, plus de termes techniques ni d’anglais, dates en français (« 1er janvier ») ;
- outils : `tools/offline-check.mjs` lit la bonne clé ; typecheck sans erreur ; nouveaux tests (`test-intelligence.mjs`, règles, identifiants, factures, imports).

## 10.28.1 · aide « Mes applis » et chantiers TP — 2026-11-03

Compléments du n° 161. Pas de changement de schéma (version 18), aucune migration, règles Firebase inchangées.

- le lanceur « Mes applis » a sa fiche d'aide (bouton « ? ») : ce que sont les applis, leur barre, la bascule et la pastille de retour ;
- l'appli Travaux publics commence par ses chantiers en cours, planifiés et en pause (chacun ouvre la liste) ;
- nouveau parcours Playwright `tests-visual/applis.spec.mjs` : lanceur, barre de l'appli, réouverture sur la dernière appli, bascule et pastille, retour arrière, adresse d'une appli cachée.

## 10.28.0 · « À surveiller » en tête de chaque appli (n° 161, étape 3) — 2026-11-03

Pas de changement de schéma (version 18), aucune migration, règles Firebase inchangées.

- la page de chaque appli commence par **À surveiller** : Matériel (entretiens dépassés ou proches), Gestion (stocks faibles ou épuisés), Réglementaire (Certiphyto, contrôle pulvérisateur, assurance, conseil stratégique), Réglages (sauvegarde ancienne, synchronisation en attente). Ce sont les alertes de la cloche, rangées par appli : chaque ligne ouvre la fiche concernée, cinq au plus puis « Voir les N alertes » ;
- **Facturation** : clients à relancer (avec le montant en retard), prestations à facturer, devis à suivre et factures récurrentes dues, mêmes chiffres que l'onglet « À faire » qu'ils ouvrent ;
- « Rien à signaler » quand tout est à jour ;
- `test-apps.mjs` est désormais lancé par `npm test` (il ne l'était pas en 10.27.0).

## 10.27.0 · plusieurs applis en une (n° 161) — 2026-11-03

Parcelles se présente comme plusieurs applis qui partagent les mêmes données. Pas de changement de schéma (version 18), aucune migration, règles Firebase inchangées.

- **lanceur** : toucher le logo (en haut à gauche, ou en haut de la barre latérale sur ordinateur) ouvre « Mes applis » : Champs, Troupeau, Facturation, Matériel, Gestion, Réglementaire, Travaux publics et Réglages. Une appli sans outil utile pour vos activités ou votre rôle n'apparaît pas (Troupeau suit le module élevage) ;
- **chaque appli** a sa couleur, sa barre du bas (onglets et « + » propres : Nouvelle facture, Nouvel engin, Nouveau pâturage…) et une page d'accueil avec ses outils (adresse `#app/<appli>`). **Champs garde la navigation de la 10.25** sans changement ; sur ordinateur, la barre latérale liste les applis puis les onglets de l'appli ouverte ;
- **bascule automatique** : un bouton qui relève d'une autre appli y bascule (« Facturer » ouvre Facturation, l'onglet Troupeau ouvre l'appli Troupeau, une parcelle ramène à Champs). La pastille « Retour à … » ramène à l'appli et à l'écran quittés. Les réglages ponctuels (Paramètres, Aide…) s'ouvrent sans changer d'appli ;
- **ouverture** sur la dernière appli utilisée, retenue par appareil (pas synchronisée) ;
- la recherche propose aussi les applis (« facturation », « matériel »…) ;
- nouveaux fichiers `apps.js` (logique pure, testée par `test-apps.mjs`) et `apps-ui.js`, ajoutés au cache hors ligne.

## 10.26.1 · corrections de la relecture du bouton « Ajouter » — 2026-11-03

Corrections de la 10.26.0. Pas de changement de schéma (version 18), aucune migration, `firestore.rules` inchangé depuis la 10.26.0.

**À faire à la mise à jour : republier `storage.rules`** (console Firebase › Storage › Règles, ou `firebase deploy --only storage`). Un instantané cloud ne peut plus être réécrit sous le même nom (constaté à l’émulateur : l’écrasement passait).

- un prévu clos en même temps que la saisie passe « Annulé » (rattaché au passage réel) : plus de traitement compté deux fois au registre, à l’IFT et à l’azote ; un retard sans produit ne bloque plus l’enregistrement ;
- répartition des quantités entre parcelles sans part négative (balles, récolte, durée, carburant) ; l’unité choisie à la main est gardée par les boutons + et − ; un brouillon repris ne garde plus la dose d’un prévu qui n’est plus clos ;
- pâturage : un animal sorti ou absent à la date n’est plus écrit dans le lot ; un lot vidé est toujours clos ; la sortie prévue est conservée au retrait d’un animal ; « Enregistrer le reste » est annulé si la saisie change ; une date de déplacement avant l’entrée est refusée ; le rappel « Lot encore ouvert ? » du 1er janvier exige 30 jours ; « Toujours là » est enregistré sur le passage et suit la synchronisation ;
- formulaire Travail : « Mettre au pré » clôt le pâturage prévu ; case « Facturable » pour rendre un travail de nouveau facturable ; un ancien traitement terminé sans produit reste modifiable (avertissement) ; décocher « phytosanitaire » sort bien le travail du registre ; clore un pâturage en retard propose la date du jour ;
- export pâturage : libellé de la catégorie ; double échappement de « Retirer du lot ? » ; bouton « Changer » de l’étape 3 à 48 px ;
- outillage : `npm run test:horloge` relance les tests avec l’horloge avancée de 400 et 800 jours (aussi en CI) ; test-static refuse une image ou une police non référencée à la racine ; `tools/release.mjs` ne propose plus de supprimer un nouveau module non encore suivi par git ; tests des règles à l’émulateur : 70 sur 70 ;
- quick-grazing.js n’est plus chargé au démarrage ; tests rendus indépendants de la date du jour (facturation, requêtes, notifications, pilotage).

## 10.26.0 · le bouton « Ajouter » : pâturage, observations et récoltes au bon endroit — 2026-11-01

Corrections du « + » de la 10.25.0, renommé « Ajouter ». Pas de changement de schéma (version 18), aucune migration : les anciennes fiches « Pâturage » enregistrées comme travaux restent dans Travaux.

**À faire à la mise à jour : republier `firestore.rules`** (console Firebase ou `firebase deploy --only firestore:rules`). Sans cela, l’opérateur terrain d’une exploitation partagée verra ses mises au pré refusées à la synchronisation.

Pâturage :
- « Ajouter » puis Pâturage enregistre un vrai passage d’animaux (et non plus un travail) : mettre un lot au pré, le rentrer ou le changer de pré, avec lot, animaux choisis dans le troupeau, effectif et catégorie ; les écrans Troupeau, carte et accueil le voient aussitôt ;
- contrôles de la mise au pré : pré déjà occupé, repos, délai de rentrée après traitement, parcelle qui n’est pas une prairie ; le troupeau est présenté par lot et un animal choisi quitte son ancien lot ; un effectif saisi sans choisir les animaux ne double plus le troupeau ;
- une date future crée un travail « À faire » ; le terminer ouvre « Mettre au pré » prérempli ;
- un pâturage ne coche plus des tâches sans rapport (clôture, abreuvoir) ;
- l’opérateur terrain peut créer et modifier un passage, sans le supprimer (même règle dans l’application et dans `firestore.rules`) ; pour lui, « Annuler » ne supprime pas ;
- les équivalences UGB ne changent pas : ovins, caprins, équins et bœufs restent comptés à 1 UGB avec l’avertissement existant, à valider.

Autres types :
- la tuile Observation enregistre une observation ; Récolte et Fauche demandent quantité et rendement (récolte rattachée à un lot) ; le Semis met à jour la culture de la parcelle ;
- plus de dose enregistrée par défaut : un traitement terminé exige un produit, une dose vide est signalée ; unité adaptée au type ; la dose prévue n’est plus écrasée à la clôture, ni la culture du travail prévu ;
- les champs métier de l’étape 3 sont facultatifs, avec un rappel après l’enregistrement s’ils restent vides ; contrôle des haies et délai avant récolte comme au formulaire complet ;
- note, heure, matériel et produits complets ; « Formulaire complet » garde tous les choix et le statut ; le brouillon reprend heure, éléments écartés, motif de dérogation et dose.

Le geste :
- sous « Quel travail ? », une rangée compacte Tâche · Vêlage · Pesée · Soin, selon vos activités et votre rôle ;
- un lecteur n’ouvre plus la saisie, un onglet en lecture seule le dit dès l’ouverture ; parcelle connue présélectionnée ; plus d’impasse sans parcelle ; liste stable pendant les coches ; retour et fermeture confirmés ;
- les écritures d’un même enregistrement sont groupées : pas de doublon en cas de nouvel essai.

Non traité dans cette version : parcelles hors exploitation, animaux de tiers, ajout automatique des veaux au lot après un vêlage, écran de rattrapage des anciennes fiches Pâturage.

Technique : nouveaux modules quick-grazing.js et quick-grazing-ui.js (dans CORE du service worker) ; tests test-quick-grazing.mjs et specs Playwright paturage-plus, plus-ecritures, plus-metier, saisie-plus.

## 10.25.0 · nouvelle navigation : Accueil, Carte, +, Parcelles, Troupeau — 2026-10-28

Refonte n° 160 « Parcelles, sans le fourre-tout » : l’application s’organise autour des quatre gestes du quotidien (saisir un travail, regarder la carte, ouvrir une parcelle, suivre le troupeau). Aucune fonction supprimée, pas de changement de schéma (version 18).

Navigation :
- barre du bas Accueil · Carte · **+** · Parcelles · Troupeau ; sans activité Élevage, le 5e onglet redevient Travaux ; sur ordinateur, la barre latérale garde Planning et Modules et commence par « Saisir un travail » ;
- l’onglet « Plus » devient le **menu profil** (pastille ronde en haut à droite) : les 59 outils rangés en Exploitation, Gestion, Réglementaire et Réglages, avec recherche, interrupteur « Mode sombre » et les mêmes règles de rôle et d’activité ; les anciens liens « Plus » y mènent.

Saisir un travail en 3 étapes (le « + ») :
- quel travail (types les plus utilisés en tête), sur quelles parcelles (celles prévues aujourd’hui en tête, plusieurs à la fois), les détails (date, produit, dose −/+ qui reprend la dernière dose, matériel) ;
- contrôles phyto identiques au formulaire (dose, nombre d’applications, délai avant récolte, motif de dérogation) ; un travail déjà prévu sur la parcelle est terminé au lieu d’être dupliqué, les tâches du jour du même genre sont cochées ; Annuler ; brouillon repris ; « Formulaire complet » garde la saisie ;
- avant d’enregistrer, « Sera aussi marqué fait » liste les travaux prévus et tâches proches (7 jours avant, 3 jours après la date) qui seront clôturés, chacun décochable ; un travail prévu avec un autre produit n’est jamais écrasé ;
- la parcelle sous vos pieds est présélectionnée quand le GPS est précis ; le bouton flottant « J’ai fait » et l’ancienne feuille disparaissent au profit du « + » (le raccourci d’icône « Saisir un travail » y mène aussi).

Écrans :
- Accueil : météo sur fond vert sombre avec créneau de traitement, bandeau « En retard », liste « Aujourd’hui » qui se coche d’un tap, carte « animaux au pré », activité récente avec pastilles de type ; résumé et raccourcis masqués sur téléphone ;
- Troupeau (nouvel onglet) : actions rapides, lots au pré (« Jour N »), animaux au bâtiment, vêlages et rappels des 14 prochains jours, « Déplacer le lot » vers une prairie ou au bâtiment en deux taps, avec Annuler ;
- Parcelles : barre de culture, surface en grand, filtres avec compteurs et par culture, outils (Importer, Assolement…) derrière « ··· » sur téléphone ; fiche parcelle avec barre « Voir sur la carte / + Nouveau travail » collée en bas ; « + Travail ici » sur la carte ;
- « Travaux » s’appelle « Planning », regroupé par jour (En retard, Aujourd’hui, Demain…) ;
- les feuilles du bas se ferment aussi en glissant leur poignée vers le bas.

Technique : nouveaux modules nav-model.js, profile-menu(-ui).js, quick-work(-ui).js, home-view.js, herd-home(-ui).js (les écrans en différé) ; jetons --hero, --warning-line, --map-hatch-*, --c-work-* ; test Playwright des cibles de 48 px.

## 10.24.0 · rangement interne du code et des styles — 2026-10-28

Rien ne change à l’écran ni dans les données (pas de changement de schéma, version 18). Si cette version pose problème, la 10.23.0 reste disponible (commit `e7ea9f1`, repère `avant-refonte-147-153`).

Technique (sans effet visible) :
- app.js allégé (n° 147, fin) : les 240 actions encore traitées dans le délégué de clics passent par le registre, rangées en six modules par domaine (today-actions.js, map-actions.js, field-actions.js, farm-actions.js, modules-actions.js, data-actions.js) ; app.js passe de 397 à 376 Ko ; un test vérifie que chaque bouton a un gestionnaire et qu’aucune action n’est enregistrée deux fois ;
- styles rangés (n° 153, fin) : les correctifs datés de design-v3.css (v3.2 à v3.8) sont regroupés sous l’écran qu’ils concernent, et 82 couleurs codées en dur passent par des jetons de tokens.css (plafond MAX_HEX 189 → 107) ; vérifié par comparaison des styles calculés de tous les éléments sur 167 états (téléphone, ordinateur, clair, sombre), sans écart.

## 10.23.0 · sauvegardes automatiques, trésorerie complète, assistant et reprise d’historique — 2026-10-27

Données : pas de changement de schéma (version 18). **Déployer `firestore.rules` et `storage.rules` avant de téléverser le site** (sinon l’écriture cloud se poursuit sans la version de schéma, en mode dégradé).

Sauvegarde et synchronisation (n° 4, n° 5) :
- sauvegarde complète écrite automatiquement chaque semaine dans le dossier choisi, si l’accès est encore accordé (sinon simple rappel) ; seules les N dernières sont gardées (8 par défaut), par exploitation ; Plus › Mes données › Sauvegardes automatiques ;
- instantané cloud mensuel facultatif, réservé au propriétaire, chiffré par phrase secrète ou non chiffré après avertissement ; liste, restauration et suppression ;
- chaque document cloud porte la version de schéma : un document écrit par une version plus récente n’est pas appliqué et le bandeau « Mettre à jour » s’affiche (une version forgée hors de portée est ignorée).

Rappels et trésorerie (n° 17, 86, 88, 94, 102) :
- rappels en arrière-plan et agenda .ics : entretiens, fin des délais avant récolte et de rentrée, lot à rentrer ;
- la trésorerie reprend fermages, charges de structure, annuités et MSA, achats d’appro, pleins de GNR et indemnités de sinistre attendues, sans double compte avec l’échéancier ni avec les travaux prévus ; scénario « décaler un encaissement » ; le point bas cite le prochain encaissement et apparaît sur la carte « Ma campagne » ;
- rappel « Travail habituel non fait », désactivable.

Assistant (n° 104, 111) :
- quatre nouvelles actions (observation, mouvement de stock, sortie de lot, planification), chacune avec une fiche « avant → après », contrôle du rôle, confirmation et Annuler ;
- aperçu « Ce que j’envoie » et réglage « Anonymiser les noms envoyés » ;
- « Voir sur la carte » sur les réponses de filtre, et questions du type « parcelles non fauchées / non semées ».

Import, partage et stocks (n° 124, 19, 73) :
- « Je viens d’un autre logiciel » (Mes Parcelles, Smag, Geofolia, tableur) : import de l’historique des travaux avec correspondance des colonnes, aperçu, dédoublonnage et annulation (le format Daplos n’est pas lu) ;
- une photo reçue d’une autre application peut être rangée en « Photo terrain », rattachée à sa parcelle par sa position ; bon de chantier TP en PDF ;
- lots, fournisseur et péremption repris des factures photographiées ; compteur d’emballages vides à rapporter ; lot consommé choisi sur les traitements et engrais.

Simulateur et équipe (n° 89, 114, 129) :
- « Et si… » recalcule la marge nette et le point bas de trésorerie, et compare un changement d’assolement ;
- la page Confidentialité cite les heures pointées et l’affectation des salariés ;
- date de fin d’accès facultative pour un membre, contrôlée par les règles ; un membre à accès limité ne peut pas donner un accès plus long que le sien.

Outillage (n° 143, 149, 150, 152, 156) :
- CI : tests des règles à l’émulateur, contrôle hors connexion, budget de performance (non bloquant) ;
- test d’injection (parcelle nommée `<img src=x onerror=…>`) et règle ESLint sur `innerHTML` ; plafond d’avertissements porté à 239 par cette nouvelle règle ;
- `DEPLOYMENT.md`, `CLOUD_SETUP.md`, `TEST_PLAN.md` et `TEST_RESULTS.md` supprimés, contenu repris dans `ARCHITECTURE.md`.

## 10.22.0 · troupeau bovin et accès conseiller — 2026-10-27

Données : schéma en version 18 (nouvelles collections `animals`, `animalEvents` et `parcelComments`, créées vides ; les anciennes sauvegardes restent lisibles). Règles Firestore et Storage à redéployer, avec le nouveau fichier `firestore.indexes.json`.

Troupeau (n° 79) :
- Plus › Production › Troupeau : fiche par animal (numéro national FR + 10 chiffres contrôlé, nom, sexe, race, naissance, mère, entrée et sortie, lot actuel), liste filtrable ;
- insémination ou saillie avec vêlage prévu à J+283 dans le calendrier, vêlage qui crée le veau prérempli, pesées ; les traitements du carnet sanitaire s’affichent sur la fiche ;
- au vêlage, tâche « Notifier la naissance à l’EDE/BDNI avant le JJ/MM » (7 jours, rappel à J+5) et case « notifié » ; l’application ne notifie pas la BDNI elle-même ;
- carte « Vêlages à venir » sur l’accueil, import CSV de l’inventaire avec aperçu et annulation, reprise des numéros déjà saisis dans les lots, choix des animaux du troupeau dans un lot de pâturage ;
- l’opérateur terrain peut enregistrer un vêlage et une pesée.

Conseiller / technicien (n° 129) :
- nouveau rôle « Conseiller / technicien » : il lit l’agronomie (parcelles, travaux, tâches, rotations, observations, photos, analyses) mais ni l’économie, ni la facturation, ni les contacts et messages ; la restriction est appliquée par les règles Firestore et Storage ;
- fil « Commentaires et préconisations » sur la fiche parcelle ; la gestion peut « Transformer en tâche » en un geste ; « 2 nouvelles préconisations » à l’ouverture ;
- la recherche ne propose plus « Facturation » au lecteur, à l’opérateur ni au conseiller.

Limites : le conseiller voit encore les heures pointées et les responsables des travaux et tâches ; un veau n’est pas ajouté à la liste du lot de sa mère ; un vêlage gémellaire s’enregistre en deux fois.

## 10.21.1 · corrections de superpositions et de bugs — 2026-10-27

Données : pas de changement de schéma (version 17).

Superpositions et éléments flottants :
- « Masquer l’assistant » masque bien la bulle IA et le micro (ils recouvraient « J’ai fait ») ; ils ne s’impriment plus ;
- carte : un clic sur une parcelle n’ouvre plus que la fiche du bas (le popup en double est supprimé) ; les popups se ferment avec la fiche, au changement d’onglet et quand un popup cadastre, RPG ou repère s’ouvre ;
- la pastille « Suivi GPS », le badge « GPS actif » et la barre du pouce du mode gants ne recouvrent plus la fiche de la carte, le mode terrain ni les surcouches ;
- le toast ne recouvre plus le formulaire ouvert ; la page derrière une modale ne défile plus ; mises en page corrigées (Marge nette, Sauvegardes automatiques à 360 px).

Assistant et micro :
- la commande « Parler », la lecture vocale, la dictée d’un mémo et la lecture d’un mémo s’arrêtent à la fermeture ;
- le micro flottant disparaît quand les commandes vocales sont désactivées ; « Préparer le brouillon » arrête d’abord l’enregistrement ;
- l’assistant ne propose plus une ancienne parcelle comme « Cette parcelle ».

Navigation et formulaires :
- le bouton retour ferme d’abord la modale ou la tournée du jour, sans quitter l’écran ;
- la recherche de la carte se ferme au tap sur la carte et au changement d’onglet ; l’onglet Carte ne rouvre plus la fiche d’une parcelle consultée ailleurs ;
- double appui sur « Enregistrer », « Terminer », « Facturer », les actions du Centre Facturation et de la messagerie : une seule création ou un seul envoi ;
- « Annuler » ne ressuscite plus un travail supprimé entre-temps ; les messages d’erreur s’effacent à la correction et défilent jusqu’à l’écran ; stock sans nom et pièce jointe sans fichier refusés avec un message ;
- un toast persistant sans action peut être fermé ; météo sans commune calculée au centre des parcelles ; refus du navigateur (micro, caméra, presse-papiers) expliqué correctement.

Facturation : les boutons « Paramètres » et « Ouvrir le catalogue » ouvrent le bon onglet ; Échap après un envoi revient à la fiche du document ; un acompte en montant TTC tombe juste au centime.

## 10.21.0 · service de facturation complet et envoi de messages — 2026-10-26

Données : pas de changement de schéma (version 17). Les nouveaux documents (devis, catalogue, récurrences, contacts, modèles et journal des messages) sont des enregistrements de l’exploitation, synchronisés comme les autres. Les factures et avoirs déjà émis restent valables et leur numérotation continue.

À faire par le propriétaire de l’exploitation cloud : `firestore.rules` change (droits de la facturation, des contacts et des messages, en plus du relevé de compteur de la 10.20.0). Tester avec `node tools/test-rules.mjs` (émulateur Firebase) puis publier avec `firebase deploy --only firestore:rules`.

Facturation (Plus › Gestion › Facturation) :
- documents : devis (validité, acceptation datée avec signataire, refus), factures d’acompte en % ou en montant, facture de solde qui déduit les acomptes, factures, avoirs totaux ou partiels, pro forma, duplication ; pour toute l’activité, pas seulement les travaux saisis dans l’appli ;
- éditeur : client recherché ou créé sur place (SIREN, TVA intracommunautaire, adresses de facturation et de livraison, conditions et remise par défaut), lignes libres, depuis le catalogue ou depuis les travaux, chantiers et carburant non facturés, sections, sous-totaux, commentaires, remise par ligne et globale, frais, TVA par ligne et totaux par taux, aperçu fidèle, enregistrement automatique ;
- conformité : mentions obligatoires contrôlées avant émission (avec un bouton pour corriger), régimes de TVA (franchise, autoliquidation, exonération, débits ou encaissements), mentions de la réforme 2026-2027, document figé une fois émis, numérotation paramétrable par série sans trou ni doublon ;
- paiements partiels (virement, chèque, espèces, carte, prélèvement), reste dû, trop-perçu reporté ou remboursé, échéancier ;
- suivi : tableau de bord (facturé et encaissé par mois, en-cours, retards par ancienneté, délai moyen de paiement, taux de devis acceptés, meilleurs clients, prévision d’encaissements reliée à la trésorerie), liste « À faire » (relances à envoyer, devis à suivre ou expirant, prestations réalisées non facturées, factures récurrentes à générer, doublons probables, clients à risque), carte sur l’accueil, onglet facturation dans la fiche client ;
- relances à plusieurs niveaux, envoyées en un geste par e-mail ou SMS, et historique de chaque document ;
- catalogue d’articles et de prestations avec prix par client et import CSV ; factures récurrentes générées en brouillon, jamais émises sans confirmation ;
- saisie rapide en français (« devis Dupont 3 h de pelle à 65 € et 12 t de cailloux à 18 € ») et prix suggéré d’après l’historique ;
- personnalisation : identité et mentions, IBAN avec QR code de virement SEPA, conditions, pénalités, escompte, taux de TVA personnalisés, textes des relances, modèle visuel (logo, couleur, police, colonnes, pied de page, conditions générales) avec aperçu ;
- exports : XML Factur-X (EN 16931) vérifié avant téléchargement, journal des ventes au format FEC et CSV des lignes pour le comptable.

Messages (Plus › Planifier › Messages & SMS, ou depuis un travail) :
- carnet de contacts (clients, équipe, chauffeurs, ETA, vétérinaire…) avec accord SMS et e-mail daté ;
- modèles personnalisables avec variables : planning du jour, consigne, changement de planning, rendez-vous, alerte météo, envoi de devis et de facture, relances, remerciement ;
- envoi par le téléphone (SMS, WhatsApp, e-mail, partage avec le PDF joint), gratuit et sans serveur ; en option, envoi automatique par une passerelle que vous configurez (exemple de Worker Cloudflare dans tools/, clés gardées côté serveur) ;
- « Envoyer le planning » : un SMS prérempli par personne avec ses travaux et tâches du jour (heure, parcelle, produit, matériel, consignes, lien de localisation) ; « Envoyer la consigne » sur un travail confié ; « Confier à… » depuis le menu d’un travail ; proposition chaque soir du planning du lendemain ;
- journal des messages préparés ou envoyés.

Rôles : la comptabilité gère la facturation ; l’opérateur terrain envoie ses plannings et consignes mais ne voit ni la facturation ni les messages des autres ; le lecteur n’envoie rien. Ce masquage est fait par l’application : côté serveur, tout membre de l’exploitation peut lire les données (limite documentée).

Vitesse : le moteur de facturation et ses feuilles de style se chargent à l’ouverture des écrans ; le démarrage reste au niveau de la 10.20.0.

Limites :
- les réglages de facturation (identité, numérotation, modèle) sont propres à chaque appareil : chaque membre qui émet doit les saisir ;
- deux appareils hors connexion qui émettent en même temps peuvent produire le même numéro (contrôle des doublons dans les réglages) ;
- le XML Factur-X est fourni à côté du PDF (pas de PDF/A-3), et le dépôt sur une plateforme agréée reste à faire hors de l’appli ;
- sans passerelle, l’appli prépare les SMS et e-mails mais c’est vous qui les envoyez : rien ne part appli fermée.

Corrections (relectures avant publication) :
- sécurité : texte d’une raison sociale qui pouvait sortir de la feuille de style d’un document imprimé, écriture cloud forgée qui pouvait contourner les droits sur les factures, formules neutralisées dans les CSV, opposition d’un contact respectée même en saisissant son numéro ;
- numéros de mobiles 06 81, 06 87 et 06 89 pris à tort pour des numéros du Pacifique ;
- double appui : paiement, acompte ou envoi enregistrés deux fois ;
- facture de solde : déduction d’acompte exacte au centime, avoir partiel avec la remise et les frais, solde bloqué si une autre facture finale existe ;
- comptabilité qui ne pouvait pas émettre, entrée Facturation visible pour l’opérateur et le lecteur ;
- partage avec pièces jointes qui perdait le texte, saisie rapide des m³.

## 10.20.0 · fiabilité, accessibilité et fondations techniques — 2026-10-20

Données : pas de changement de schéma (version 17). Le rangement sur l’appareil change (n° 137, étape 2) : l’état est désormais enregistré par collection. La conversion est automatique au premier lancement, précédée d’un instantané « Avant mise à jour du format ». Une version antérieure de Parcelles restée en cache sur un autre appareil ou onglet passe en lecture seule (« données d’une version plus récente ») au lieu d’écraser quoi que ce soit ; elle redevient utilisable après sa mise à jour.

À faire par le propriétaire de l’exploitation cloud : `firestore.rules` change (relevé de compteur par l’opérateur). Tester avec `node tools/test-rules.mjs` (émulateur Firebase) puis publier avec `firebase deploy --only firestore:rules`. Tant que les règles ne sont pas publiées, le serveur refuse l’envoi du relevé fait par un opérateur.

Nouveautés :
- relevé de compteur par l’opérateur terrain (n° 20) : dans la fin de journée chantier, l’opérateur peut saisir et annuler le compteur des engins, sans pouvoir modifier autre chose sur la fiche ;
- fenêtres natives (n° 154) : clavier, Échap, retour Android et lecteurs d’écran gérés par le navigateur ; contrastes corrigés sur les travaux faits et la rotation de la fiche parcelle ; les fenêtres restent fermées sous l’écran de verrouillage.

Vitesse et fiabilité :
- enregistrement par collection (n° 137, étape 2) : une modification ne réécrit plus tout l’état, seulement ce qui a changé, dans une seule transaction protégée entre onglets ;
- app.js allégé (n° 147) : les actions passent par un registre, les formulaires Travail, Compte et Diagnostic se chargent à la demande ; démarrage un peu plus rapide.

Technique (sans effet visible) :
- feuilles CSS rangées en couches et couleurs en jetons (n° 153), toutes les feuilles versionnées pour le cache ; vérifié par comparaison des styles de 347 000 éléments sur 1 260 états ;
- vérification du code et des types (n° 151), contrôle d’accessibilité automatique (n° 154) et 68 tests de captures de référence sur téléphone et ordinateur, en clair et en sombre (n° 146) ;
- fins de ligne normalisées en LF dans tout le dépôt (n° 155).

Corrections (relecture avant publication) :
- stockage : une version antérieure se verrouille en lecture seule au lieu d’écraser les données converties, instantanés aussi au changement d’espace de travail ;
- relevé de compteur : engins synchronisés avant l’encodage des données acceptés par les règles, et un compteur changé ailleurs depuis la dernière synchronisation crée un conflit au lieu d’être écrasé (sauf relevé plus élevé) ;
- fenêtres : maintenues fermées pendant le verrouillage PIN ou Face ID ;
- note vocale : « Plus de détails » ouvert dans le formulaire Travail chargé à la demande ;
- CSS : mode terrain sur 3 colonnes, mode compact et mode plein soleil identiques à la version précédente.

## 10.19.0 · dictée, fin de journée chantier, mode gants, plan imprimable et chiffres verts — 2026-10-18

Données : pas de changement de schéma (version 17). Les surnoms des parcelles et des engins (`aliases`) sont un champ facultatif.

Vitesse :
- la grammaire vocale, les calculs « Pourquoi ? » et le mode gants se chargent à la demande : le démarrage reste au niveau de la 10.18.0 malgré les nouveautés ;
- carte fluide avec des centaines de parcelles (n° 52) : dessin sur un canvas partagé, mise à jour des seules parcelles modifiées, étiquettes recalculées après le déplacement.

Nouveautés :
- dictée enrichie (n° 13) : nombres en lettres (« deux cents », « quatre mille cinq cent vingt »), surnoms des parcelles et des engins (Saisie vocale › Noms et surnoms), entretien et relevé de compteur, observation, sortie de stock, heures et volumes d’un chantier TP, dates relatives (« il y a trois jours », « la semaine dernière ») ; l’écran de vérification reste obligatoire ;
- fin de journée sur un chantier de travaux publics (n° 20) : une ligne par engin avec pavé numérique, compteur et différence avec la veille, quantités, carburant, photo du bon, récapitulatif puis une seule validation annulable, bon prêt à partager ;
- mode gants (n° 21) : Personnaliser › Mode gants (toujours ou automatique en mode terrain), cibles de 64 px, texte agrandi, barre d’actions sous le pouce, suppression par maintien de 600 ms ;
- états vides illustrés (n° 35) : petites illustrations et action utile sur l’accueil, les Travaux, les Parcelles, l’Activité, les Stocks et le Pâturage ;
- plan de l’exploitation en A4 paysage (n° 54) : exploitation, parcelle ou sélection, fond et couleurs au choix, cartouche, légende avec hectares, échelle, nord et tableau des parcelles, à imprimer ou partager en PDF ; échelle métrique sur la carte ;
- « Mon exploitation en chiffres verts » (n° 71) : diversité d’assolement, prairies et infrastructures agro-écologiques, IFT, solde azoté, intrants, GNR par hectare et CO2 estimé, jauges par thème HVE et fiche imprimable ; auto-diagnostic, pas une certification ;
- bouton (i) « Pourquoi ? » (n° 110) sur la prochaine action, les lignes du jour, les alertes, le bilan, la fenêtre météo, les totaux du Pilotage et les automatisations : faits retenus, données manquantes ou exclues, lien vers la règle.

Corrections (relecture avant publication) :
- dictée : noms de parcelles contenant un nombre en lettres, futur (« il faudra ») qui n’enregistre plus un entretien comme fait, durées (« pendant trois heures ») distinguées des heures du jour, engin retenu seulement sur un nom exact, types d’entretien alignés sur le formulaire ;
- fin de journée chantier : case Compteur masquée et annulation proposée selon les droits du rôle opérateur, virgule finale acceptée, fichiers contrôlés par le diagnostic de déploiement ;
- mode gants : jauge de maintien correcte sur les boutons, toasts au-dessus de la barre sur la carte, lecteurs d’écran qui gardent la fenêtre de confirmation ;
- carte : canvas moins gourmand en mémoire sur iPhone ;
- plan : parcelles archivées exclues, cartouche jamais coupé ;
- chiffres verts : absence de traitement signalée comme donnée manquante plutôt que comptée à 0, catalogue phyto pris en compte, nom de la ferme retiré du pied de page ;
- « Pourquoi ? » : clavier capté par la feuille ouverte, liens de modification masqués en lecture seule ;
- états vides : la recherche texte des Travaux est prise en compte.

## 10.18.0 · trésorerie, bilan du soir, import console, partage et carte — 2026-10-15

Données : pas de changement de schéma (version 17). L’échéancier de trésorerie est une préférence locale de l’appareil.

Vitesse :
- les Paramètres, le panneau Couches de la carte, les Automatisations et les centres techniques (application native, plateforme, sécurité, réparation de texte, intégrations) se chargent à la demande : app.js passe de 456 à 408 Kio.

Nouveautés :
- prévisionnel de trésorerie sur 12 mois (n° 86) : Plus › Gestion › Trésorerie, avec solde de départ, ventes, contrats, factures, travaux prévus et échéancier récurrent, courbe mensuelle et point bas ; estimation non contractuelle, masquée au rôle lecteur ;
- bilan de fin de journée sur l’accueil (n° 105) : après 17 h, travaux faits et restants avec « Fait » ou « Reporter à demain », sorties de stock proposées pour les travaux terminés (jamais sans confirmation) ;
- import des travaux de la console du tracteur (n° 124) : fichier TASKDATA.XML ISOXML seul ou dans un ZIP, rapprochement des parcelles par contour ou par nom, aperçu, dédoublonnage et annulation ;
- partager un travail, une observation ou le récapitulatif du jour (n° 19) : texte prêt à envoyer (parcelle, date, produit et dose, lien de position), photo jointe quand elle existe, copie dans le presse-papiers à défaut ;
- assistant distant (n° 104) : la réponse s’affiche au fil de l’eau, contexte enrichi (météo, lots au pré, récoltes, chantiers, stocks bas) et exemple de Worker Cloudflare dans tools/ pour garder la clé côté serveur ;
- « Vous êtes dans : … » (n° 111) : au champ, l’assistant et la carte reconnaissent la parcelle où vous vous trouvez et proposent les actions utiles ; invitation d’un membre par QR code et bouton Partager (n° 122) ;
- carte (n° 30) : étiquettes en pastille lisibles, fiche au survol sur ordinateur, parcelles du jour mises en avant, retards en pointillés rouges et lots au pâturage signalés ;
- documentation d’architecture (ARCHITECTURE.md, n° 156).

Corrections (relecture avant publication) :
- trésorerie : rôle lecteur respecté hors connexion, flux déjà passés exclus, factures échues en retard ;
- import console : statut des tâches, dédoublonnage entre exports, contours concaves ou invalides, fuseau horaire ;
- partage aligné sur le registre phyto (traitement prévu signalé « provisoire ») ;
- bilan du soir : sortie de stock déjà saisie non reproposée, rôle lecteur, accessibilité ;
- assistant : repli JSON complet, culture des récoltes, date locale, annonce unique de la réponse ;
- « Vous êtes dans » : parcelles superposées, changement de jour, feuille rafraîchie ;
- carte : couleurs du prochain travail et des tâches du jour, pas de style retard sur les points.

## 10.17.0 · vitesse, prochaine action, rendement mesuré, NDVI et ferme d’exemple — 2026-10-14

Données : pas de changement de schéma (version 17). La ferme d’exemple vit dans un espace séparé, jamais synchronisé ni sauvegardé.

Vitesse :
- démarrage plus rapide : environ 28 s au lieu de 38,2 s sur un téléphone lent en 3G (mesure iPhone 14, processeur ×4, Fast 3G), JavaScript initial ramené de 2 745 à environ 2 270 Kio ;
- les écrans de gestion, d’agronomie et de réglementation se chargent à la demande, restent disponibles hors connexion, et un clic pendant le chargement n’est plus perdu ;
- synchronisation plus légère (n° 137, étape 1) : les statuts d’envoi et les documents reçus sont enregistrés par lots au lieu d’une écriture par élément.

Nouveautés :
- carte « Prochaine action » sur l’accueil (n° 28) : compte à rebours, météo du créneau, contour de la parcelle et action suivante ; elle se retourne après « Marquer comme fait » ;
- rendement mesuré (n° 90) : proposé depuis les lots de récolte ou une carte de rendement, avec l’écart à la valeur saisie, et rentabilité intra-parcellaire en €/ha (surface non rentable, perte estimée) ;
- état des cultures par satellite (n° 43) : modes « Vigueur (NDVI) » et « Tendance 15 j » sur la carte, mise à jour de toutes les parcelles en une fois, frise des dates et rideau de comparaison ;
- « Explorer une ferme d’exemple » (n° 118) : une exploitation fictive de l’Ain à parcourir sans toucher à vos données, avec un bandeau « Revenir à ma ferme ».

Corrections (relecture avant publication) :
- un écran chargé à la demande qui a échoué se recharge vraiment à la nouvelle tentative, sinon « Recharger » est proposé ;
- une coupure pendant la mise à jour NDVI de toutes les parcelles n’est plus comptée comme actualisée : la relance reprend les parcelles restantes ;
- le rendement mesuré d’une carte garde les seuils de la culture (betterave, ensilage) ;
- la campagne d’une date ne dépend plus du fuseau horaire (lots de récolte du 1er août outre-mer) ;
- la carte « Prochaine action » est redessinée au passage de minuit.

## 10.16.0 · PAC, agronomie, gestion et confort — 2026-10-13

Données : pas de changement de schéma (version 17). Les nouveautés utilisent des enregistrements d’exploitation et des réglages déjà prévus.

Réglementation et PAC (aides indicatives : valeurs datées, sourcées et modifiables) :
- import telepac guidé : le ZIP des parcelles déclarées est reconnu d’office, le numéro PACAGE n’est jamais conservé, et un nouvel import montre ce qui a changé d’une année sur l’autre ;
- vérification du parcellaire : chevauchements, écarts de surface entre saisie, tracé, déclaration et RPG, contours non fermés ;
- couches réglementaires sur la carte (cours d’eau BCAE, hydrographie, Natura 2000, zones vulnérables, pentes) et bandeau indicatif sur la fiche parcelle ; bande le long des cours d’eau exclue des préconisations ;
- Certiphyto des opérateurs, contrôle du pulvérisateur, assurance et conseil stratégique : échéances rappelées sur l’accueil.

Élevage et agronomie :
- bilan fourrager et calendrier de récolte de l’herbe (ensilage, foin, enrubannage) ;
- variétés, lots de semence et essai variétal sur plusieurs années ;
- analyses de sol, grille d’échantillonnage et plan de chaulage, carte « pH du sol » ;
- haies, mares et bosquets, avec la période d’interdiction de taille.

Gestion :
- coût réel du matériel à l’heure et à l’hectare, comparé au barème d’entraide que vous saisissez ;
- marge nette : charges de structure, fermages et aides PAC ;
- export « Pour mon comptable » en CSV ou Excel, ventilé par compte et TVA (une aide, pas une comptabilité légale) ;
- comparaison des campagnes sur 3 à 5 ans, par culture et par parcelle.

Confort et données :
- recherche globale élargie (outils, actions, fautes de frappe tolérées, « travaux semaine dernière ») ;
- protection du stockage contre l’effacement par le navigateur, et nettoyage proposé quand l’espace manque ;
- squelettes de chargement au lieu de « Chargement… » ;
- page Confidentialité qui dit exactement ce qui part sur le réseau, et réglage pour couper l’actualisation météo automatique ;
- confirmation « enregistré » plus perceptible au champ : vibration, coche en mode terrain, bip en option.

Corrections (relecture avant publication) :
- carte : la vérification du parcellaire ne bloque plus le dessin et la mesure après une mise en évidence ; la flèche de vent s’affiche dès l’ouverture de la carte ;
- réimport telepac : une parcelle inchangée (même en L) est mise à jour au lieu d’être dupliquée, et une parcelle renumérotée n’écrase plus sa voisine ;
- recherche : une parcelle nommée « La Campagne » ou « Champ de Mars » se retrouve même quand le nom ressemble à une période ;
- photos libérées de l’appareil : rechargées depuis le cloud pour le dossier sinistre, la galerie, les cartes d’application et les mémos ;
- « Tout effacer de cet appareil » ferme aussi la session cloud ;
- haies : la dérogation se décoche et le contrôle porte sur la date réellement enregistrée ; IAE dessinées sous les parcelles ;
- bilan fourrager, semences, analyses de sol, couches réglementaires, Certiphyto et historique des campagnes : calculs et enregistrements corrigés ;
- accueil sur grand écran : la carte « Bien démarrer » reste en tête.

## 10.15.0 · terrain, gestion, agronomie et sécurité des données — 2026-10-12

Données : pas de changement de schéma (version 17). Les nouveaux dossiers (sinistres, carburant, baux) sont des enregistrements d’exploitation déjà prévus.

Terrain :
- trace GPS du chantier avec la couverture en direct et export GPX ;
- photos terrain géolocalisées, en rafale, étiquetées et visibles sur la carte ;
- riverains, ruchers et voisins à prévenir avant un traitement ;
- silhouette réelle des parcelles dans la liste et en-tête de fiche ; listes du jour plus lisibles avec balayage « Fait » / « Demain » ; actions rapides en tuiles sur ordinateur.

Agronomie et pilotage (aides indicatives, valeurs par défaut à vérifier) :
- l’application retient vos habitudes de saisie, propose l’étape suivante et préremplit les travaux ;
- sommes de températures et stades estimés ; dates de semis selon la température du sol ; alertes sanitaires simples à partir de la météo ;
- alertes de rotation et classement des parcelles par marge/ha ;
- photo d’étiquette ou de facture vers le stock ; fichiers reçus depuis les autres applications par le partage du téléphone.

Gestion :
- marges par culture en €/ha avec les aides PAC, prix d’équilibre et cascade ;
- lot de récolte relié au stock, aux ventes et aux traitements ;
- stocks par lots avec péremption, PPNU, inventaire valorisé au prix moyen et alerte de dérive de prix ;
- économie de l’atelier bovin : marge par UGB et coût de l’herbe ;
- foncier : propriétaires, baux et fermages indexés ;
- dossier sinistre (gibier, grêle, sécheresse) depuis une observation : surface touchée, photos d’origine, météo du jour, perte estimée, PDF et suivi jusqu’à l’indemnisation ;
- carburant GNR : cuve, consommation par engin avec alerte de dérive, et estimation du remboursement TICPE (taux daté et modifiable, ce n’est pas une déclaration).

Données et sécurité :
- écran « Activité » : journal local et cloud réunis, filtres par personne, parcelle, type et période, export CSV ou PDF « Registre des modifications » ;
- sauvegardes chiffrées renforcées (600 000 itérations ; les anciennes restent lisibles) avec un indice de phrase secrète ;
- « Verrouiller Parcelles » en option : code obligatoire, Face ID ou empreinte en plus ; c’est une protection d’accès à l’écran, pas un chiffrement ;
- corbeille groupée par type, avec recherche, auteur de la suppression et restauration liée proposée ; en cloud, purge réservée au propriétaire ;
- collaboration en temps réel visible ; gabarits HTML échappés et politique de sécurité du contenu (CSP) réelle.

Outillage : publication en une commande (tools/release.mjs), contrôle du fonctionnement hors connexion et budget de performance mesuré.

## 10.14.0 · carte, élevage, gestion et fiabilité des données — 2026-10-10

Données : le schéma passe en version 17 (nouvelle collection du carnet sanitaire). La migration est automatique, et une version plus ancienne de l’application restée en cache passe en lecture seule au lieu d’écraser les données.

Carte :
- modifier un contour sommet par sommet, avec la surface avant et après en direct, et refus d’un contour qui se croise ;
- accrochage (« Aimant ») aux limites des parcelles et du RPG, et « Suivre la limite » ;
- mesurer en marchant au GPS, puis créer une parcelle, remplacer un contour ou enregistrer une zone ;
- découper et fusionner des parcelles (la parcelle d’origine est archivée avec ses travaux) ;
- boussole d’approche jusqu’à la parcelle, pastille « Vous êtes dans … » et « Définir l’entrée ici ».

Élevage et gestion :
- chargement UGB/ha, jours de repos et bilan de pâturage (l’azote déposé au pâturage compte dans le plafond de 170 kg N) ;
- pâturage en un geste depuis le mode terrain (amener, sortir, compter un lot ; contrôle abreuvoir et clôture) ;
- carnet sanitaire : soins, ordonnances, délais d’attente viande et lait rappelés sur l’accueil, registre PDF ;
- un seul moteur de marge : un coût inconnu s’affiche « — » au lieu de 0 €, les parcelles sans produit connu sortent du total, les charges manuelles €/ha ne servent plus que de forfait quand aucun travail n’est chiffré, et chaque marge indique sa fiabilité ;
- carte « Ma campagne » sur l’accueil (montants masqués par défaut) et simulateur « Et si… ».

Interface :
- choisir ses activités pour n’afficher que les outils utiles ; carte « Bien démarrer » ;
- feuille « Nouveautés » après chaque mise à jour, sans perte d’une saisie en cours ;
- messages d’erreur compréhensibles avec l’action à faire ; bouton « ? » par écran et aide réécrite ;
- thème Auto, Clair, Sombre ou « Cabine de nuit » ; compteurs animés sur l’accueil.

Synchronisation et sauvegardes :
- conflits réglés champ par champ dans un écran lisible, et fusion automatique des champs modifiés d’un seul côté ;
- restauration avec aperçu des différences et restauration sélective ; dans un espace cloud, restauration complète réservée au propriétaire ;
- export « format ouvert » : CSV, GeoJSON et tableur lisibles sans l’application ;
- ouverture plus rapide (un tiers de JavaScript en moins au démarrage) et rendu limité à l’écran visible.

## 10.13.0 · réglementation, intelligence et carte — 2026-10-10

Réglementation (aides indicatives : les tables sont datées et sourcées, et les valeurs par défaut sont à vérifier) :
- registre phyto : fiche produit (dose max, nombre d’applications, DAR, DRE, ZNT), contrôle avant validation d’un traitement avec motif obligatoire pour passer outre, « Accès interdit jusqu’à … » sur la carte et l’accueil pendant le délai de rentrée, registre par campagne en PDF et CSV ;
- catalogue E-Phy hors connexion : import d’un fichier E-Phy (ou service à configurer), remplissage de la fiche produit par AMM ou nom, alerte sur les AMM retirées ;
- IFT par parcelle, culture et campagne, avec un mode couleur IFT sur la carte ;
- fenêtre de traitement : risque d’inversion de température, rappel des 19 km/h, flèche de vent sur la carte, météo de la fenêtre réelle copiée au registre ;
- azote : plan prévisionnel de fumure par parcelle, cahier d’enregistrement rempli automatiquement, alertes zone vulnérable (périodes d’interdiction, 170 kg N organique) ;
- assistant PAC : déclaration par îlot à recopier dans Telepac, contrôle BCAE 7 (mode couleur sur la carte), simulation de l’éco-régime ;
- couverts et intercultures (CIPAN) : saisie dans les rotations et alertes.

Intelligence et visuel :
- questions en langage naturel (« combien d’azote sur le blé cette campagne ? ») avec le détail du calcul et un export CSV ;
- Travaux › Semaine : « Organise ma semaine » propose un planning selon la météo, la proximité et le matériel, puis l’applique en un geste, avec « Annuler » ;
- graphiques : anneau d’assolement, tendances sur 7 jours de l’accueil, frise de pâturage et courbe NDVI dans la fiche parcelle ;
- transitions fluides entre les écrans (désactivées si l’appareil réduit les animations).

Carte, exports et raccourcis :
- étiquettes de parcelle selon le zoom, sans chevauchement ; légende interactive avec surfaces, qui isole une catégorie d’un appui ;
- export des parcelles en Shapefile, KML (Google Earth) et ISOXML ; import de parcelles depuis un KML ou un KMZ ;
- « Ajouter à mon agenda » et export .ics des 30 prochains jours avec alarmes ; rappels en arrière-plan sur Android ;
- raccourcis de l’icône (Terrain, J’ai fait, Photo, Dicter) et liens directs vers le mode terrain ; le mode plein soleil est mémorisé.

## 10.12.0 · terrain, formulaires et historique — 2026-10-08

- ma tournée du jour : « Démarrer ma journée » enchaîne travaux, tâches, lots à déplacer et entretiens dans l’ordre le plus court, étape par étape (Y aller, Commencer, Fini), avec un récapitulatif du soir ;
- QR codes sur les engins, portails et abreuvoirs : un scan ouvre heures compteur, plein, entretien ou panne avec photo ; planche A4 d’étiquettes en PDF ;
- créneaux météo : chaque travail en attente indique son prochain créneau favorable (vent, rafales, Delta T, pluie), à titre indicatif ; modèle d’automatisation « Créneaux météo du jour » ;
- Travaux : Liste, Calendrier, Tâches et Chantiers deviennent des onglets de l’écran au lieu de fenêtres ; la date des cases du calendrier n’est plus décalée d’un jour ;
- formulaires de travail et de tâche en pastilles (parcelle, type, date, statut, priorité), erreurs affichées sous le champ dans tous les formulaires (matériel, chantier, client, stock, récolte, pâturage, sauvegardes…) ; brouillons enregistrés automatiquement et proposés à la reprise ;
- historique de chaque fiche et « Annuler » sur toute modification ;
- synchronisation : pastille à 5 états, file d’envoi lisible et rappel après 48 h sans envoi ;
- ouverture instantanée, et invitation à installer l’application sur l’écran d’accueil au bon moment ;
- sécurité : factures et contrats de vente réservés à la comptabilité, plus à l’opérateur terrain (règles Firestore à republier).

## 10.11.1 · factures PDF, équipe, carte et accessibilité — 2026-10-08

- factures et avoirs : vrai fichier PDF à partager, imprimer ou enregistrer depuis l’iPhone (Safari et application installée), nouvelle mise en page, logo et couleur de l’entreprise ; un avoir total est exactement égal à la facture ; dossier de campagne, dossier de contrôle et rapports aussi en PDF (sans graphiques) ;
- équipe et autorisations : écran par grade (propriétaire, responsable, collaborateur, opérateur, comptabilité, lecteur), le responsable gère les grades inférieurs, transfert de propriété, invitations révocables, tableau « Qui peut faire quoi » ; appliqué par les règles Firestore (à republier) ;
- carte : un seul outil actif à la fois ; la barre de sélection multiple se ferme en touchant un autre outil ; « Abandonner le tracé ? » avant de perdre un dessin ; mesure effaçable ;
- accessibilité sur téléphone : boutons de 44 px au moins, champs à 16 px, VoiceOver, encoche, contraste renforcé ; option « Plein champ » (grands boutons, texte agrandi) dans Personnaliser ;
- itinéraire : Waze proposé en plus de Plans et Google Maps.

## 10.11.0 · sécurité et grandes améliorations — 2026-10-08

Sécurité et protection des données (à accompagner du déploiement des règles Firebase) :
- invitations : le rôle de l’invitation est imposé, l’invitation ne sert qu’une fois et ne peut jamais donner le rôle propriétaire ;
- cloud : forme des documents contrôlée, suppression définitive des données et des pièces jointes réservée au propriétaire ; les rôles responsable, opérateur terrain et comptabilité peuvent enfin envoyer leurs saisies ;
- un seul onglet écrit à la fois (« Parcelles est déjà ouvert dans une autre fenêtre · Utiliser ici »), les autres se mettent à jour ;
- des données venant d’une version plus récente restent consultables mais ne sont plus réécrites ; copie de sécurité avant chaque migration ;
- rappel « Sauvegarder maintenant » après 14 jours sans sauvegarde hors de l’appareil, partage du ZIP depuis le téléphone, dossier de sauvegarde sur ordinateur ;
- synchronisation fondée sur l’heure du serveur : un appareil à l’heure fausse ne fait plus perdre de modifications ; décalage d’horloge affiché dans le Diagnostic ;
- les fichiers de données réelles et les anciens fichiers inutilisés sont retirés du site publié.

Aujourd’hui :
- salutation selon l’heure, phrase qui résume la journée et carte « Ce matin » (créneau météo, lot au pré, observation urgente, stock bas, entretien), lisible à voix haute ;
- célébration sobre et vibration discrète quand on coche un travail, « Journée bouclée » quand tout est fait ;
- premier lancement « carte d’abord » : parcelles PAC retrouvées et ajoutées en quelques touches ;
- sur grand écran, Aujourd’hui et Travaux en colonnes.

Terrain et carte :
- saisie express « J’ai fait… » en deux gestes ;
- saisie vocale de bout en bout avec fiche de vérification, mémos vocaux gardés hors connexion ;
- suivi GPS continu dans le mode terrain, parcelle et chantier reconnus automatiquement ;
- fonds IGN (photo, plan), surcouche cadastre et création de parcelle depuis le cadastre ;
- carte de l’exploitation téléchargeable pour un usage hors connexion ;
- polices disponibles hors connexion.

Gestion :
- portance des sols et bilan hydrique « Peut-on rentrer dans la parcelle ? » (estimation) ;
- coût de revient €/t, prix d’équilibre et assistant « Compléter les coûts » ;
- commercialisation : contrats de vente et prix moyen réellement obtenu ;
- dossier de campagne imprimable pour la banque, le centre de gestion ou la coopérative ;
- facturation des prestations et des chantiers TP : numérotation continue, avoirs, relance des retards, export CSV ;
- « Prêt pour un contrôle ? » : état des obligations et dossier de contrôle imprimable (indicatif) ;
- consignes aux salariés, « Mes tâches du jour » et pointage des heures, feuille d’heures CSV.

## 10.10.9 · fiabilisation — 2026-10-07

- hors connexion : l’installation du service worker échouait sur un hébergement HTTP/1.1 (téléchargements bloqués, « Cache incomplet ») ; l’invite « Mettre à jour » reste affichée jusqu’au choix ;
- Aujourd’hui et Travaux : un travail ou une tâche en retard coché reste barré « Fait » pour la journée ; rouvrir rétablit l’échéance et le statut d’avant (« En cours ») ; sous-titre « 2 travaux et 1 tâche aujourd’hui » ; direction du vent dans la météo ;
- pâturage : « Déplacer le lot » crée un nouveau passage (historique conservé), modification possible d’un lot à effectif seul, « Sortir » confirmé ; animaux au pré sans les parcelles archivées ;
- carte : « Dessiner » crée une parcelle à partir du tracé, noms des parcelles affichés et masquables, tracé de mesure effaçable, erreurs RPG en français, distances au format français ;
- parcelles : fiche quittée après la corbeille, étoile favori visible, tri « Distance » sans position, campagne au format 2026/27 ;
- modules : retour après un entretien vers l’écran d’origine, dernier entretien correct le même jour, erreur « Stock insuffisant » dans le formulaire, une tâche ISOXML par parcelle ;
- accessibilité : contrastes ≥ 4,5:1 en clair et en sombre (boutons principaux, légende, panneau Couches, onglets), zoom de la carte dégagé du bouton IA sur ordinateur ;
- textes : accords singulier/pluriel dans tous les messages générés ;
- outillage : tests Node exécutables (`npm test`), audit Playwright (`npm run audit`), GitHub Action de tests ; voir `BUGS.md`.

## 10.10.8 · design v3.7 — 2026-10-06

- conformité à la maquette v3 (voir `AUDIT_MAQUETTE.md`) : Aujourd’hui (cases à gauche, résumé cliquable, météo détaillée, activité, bilan), carte (couleurs de culture, fiche, sélection multiple, outil Dessiner), parcelles (initiales, surface, campagne), fiche (barre Voir sur la carte / Nouveau travail, lot au pré), travaux (fait conservé le jour même, recocher pour rouvrir), matériel (nouvel entretien), Plus (carte Assistant IA, pied de version) ;
- nouvelle mission machine : export `TASKDATA.XML` ISO 11783 multi-parcelles ;
- mode sombre lisible sur les nouveaux composants ; build aligné dans `sw.js`, `index.html` et `utils.js`.

## 10.10.1 · design v3 — 2026-10-06

- refonte visuelle mobile selon `design_handoff_parcelles_mobile` : nouvelle feuille `design-v3.css`, chargée en dernier, sans changement de logique ;
- polices Instrument Sans / Instrument Serif, fond crème, cartes arrondies, pastilles sombres pour les filtres et onglets ;
- en-tête avec pastille de synchronisation (À jour / à synchroniser / Hors connexion) ; en-tête masqué sur la carte et la fiche parcelle ;
- Aujourd’hui : carte « prochaine action » sombre, chiffres du jour, carte météo verte ; fiche parcelle teintée de la couleur de culture ;
- carte : recherche et boutons flottants, bouton Outils vert, panneaux de mesure/dessin et sélection multiple sombres ; bouton IA sombre en bas à droite ;
- couleurs de culture du design (blé, colza, maïs, orge, prairies, tournesol, jachère) ; cache hors connexion mis à jour.

## 7.1.8 — 2026-10-03

- ouverture animée avec le symbole Parcelles et suivi des quatre étapes réelles du démarrage, sans attente artificielle ;
- apparitions progressives des écrans, fenêtres, notifications et indicateurs métier ; retours visuels sur les boutons et la navigation ;
- indicateur commun pour les imports, la météo, les sauvegardes, la synchronisation manuelle et l’assistant distant ; progression mesurée du chargement RPG lorsque le total est connu ;
- gestion des opérations simultanées, des erreurs et de l’annulation RPG ; délai maximal de 15 secondes pour la météo ;
- respect de la réduction des mouvements, y compris si la préférence change pendant une animation ; ressources incluses dans le cache hors connexion ;
- dix tests ciblés exécutables à la racine publiée : `node test-motion.mjs` ou `npm run test:motion`. Les anciens scripts de test ciblent l’arborescence source `tests/` et `js/`, absente de cette publication à plat.

## 4.0.0 — 2026-09-14

- architecture de publication canonique et diagnostic de déploiement ;
- service worker versionné et mise à jour contrôlée ;
- navigation quotidienne Aujourd'hui / Carte / Parcelles / Travaux / Plus ;
- import SHP renforcé, fallback interne, ZIP interne, mapping et rollback d'import ;
- sauvegardes automatiques quotidiennes/hebdomadaires/mensuelles et ZIP complet ;
- carte plein écran, satellite, mesures, GPS, dessin de parcelle, points et tournée ;
- tâches et calendrier mois/semaine/liste ;
- météo détaillée et météo par parcelle ;
- assolement, rotations, pilotage et économie ;
- matériel avec historique d'entretien ;
- pâturage, clients/prestation, observations et stocks ;
- photos/documents liés aux parcelles et travaux ;
- recherche globale, assistant local, voix et endpoint IA facultatif ;
- accessibilité, thème sombre, contraste renforcé et responsive ;
- rapports exploitation/parcelle/client/matériel.

## 4.1 — Qualité & Terrain

- Build `2026.09.14-v4.1.0`.
- Raccourcis intelligents sur l'écran Aujourd'hui à partir des travaux récents.
- Recherche globale améliorée : catégories, requêtes comme `parcelles maïs > 5`, tolérance à une petite faute.
- Résultats de recherche regroupés par Parcelles, Travaux, Tâches, Matériel, Clients, etc.
- Parcelles enrichies avec prochain/dernier travail et distance GPS quand disponible.
- Nouveau tri Parcelles par distance.
- Mode terrain : plus aucun déclenchement automatique du GPS à l'ouverture.
- Mode Plein soleil dans le mode terrain.
- Mode terrain utilisable depuis une parcelle sélectionnée même avant activation du GPS.
- Diagnostic transformé en écran Santé de l'application.
- Journal local des 100 dernières erreurs JavaScript.
- État déploiement, IndexedDB, service worker, sauvegardes, stockage et erreurs regroupés dans le diagnostic.
- Nouveau test automatisé `test-v41.mjs`.

## 4.2 — Pilotage

- Build `2026.09.14-v4.2.0`.
- Schéma de données v6.
- Économie désormais historisable par campagne avec `economicsByCampaign`.
- Nouveau moteur `pilotage.js` : produit brut, charges, marge totale et €/ha par culture/parcelle.
- Comparaison de campagnes sans réutiliser silencieusement les données économiques de la campagne courante.
- Stocks : catégorie, prix unitaire, valorisation et seuils.
- Nouveau journal de mouvements de stock : entrée, sortie et ajustement.
- Prix moyen pondéré sur les entrées de stock.
- Sortie de stock impossible si quantité insuffisante, avec rollback atomique.
- Planificateur de campagne en série depuis l'écran Assolement.
- Rapports imprimables/PDF Pilotage et Stocks.
- Coûts matériel enrichis : travaux + entretiens + assurance + amortissement.
- Correction de la lecture des champs `duration`/`fuel` dans les statistiques et rapports.
- Nouveaux tests automatisés `test-v42.mjs`.

## 5.0 — Multi-appareils & Intelligence

- Build `2026.09.14-v5.0.0`.
- Schéma de données v7.
- Nouveaux états locaux : `members`, `assistantMessages`, `devices`.
- Nouvelle entrée **Compte & équipe**.
- Authentification Firebase Email/Password facultative.
- Exploitations cloud indépendantes et sélection d'espace de travail.
- Rôles Propriétaire / Collaborateur / Lecture seule.
- Permissions locales cohérentes avec les rôles cloud.
- Invitations par code liées à une adresse email et à un rôle.
- Liste des membres et changement de rôle par le propriétaire.
- Appareils enregistrés, dernière présence et renommage de l'appareil courant.
- Synchronisation bidirectionnelle par entité.
- Amorçage automatique d'un espace cloud vide avec les données locales existantes.
- Conflit créé lors d'une première synchronisation si local/cloud diffèrent au lieu d'écraser silencieusement.
- Curseur de synchronisation indépendant par exploitation cloud.
- Synchronisation facultative des blobs photos/documents avec Firebase Storage.
- Journal d'activité cloud.
- Synchronisation automatique périodique lorsque l'application est ouverte et connectée.
- Assistant 5.0 avec historique local facultatif.
- Contexte conversationnel réduit envoyé au Worker IA facultatif.
- Liste blanche d'actions IA distantes.
- Confirmation obligatoire avant toute création de travail ou tâche via IA.
- Lecture vocale de la dernière réponse et option d'activation des commandes vocales.
- Diagnostic enrichi avec rôle, compte, appareil et espace cloud.
- Règles Firestore/Storage fournies dans `firebase/`.
- Nouveau test automatisé `test-v50.mjs`.
