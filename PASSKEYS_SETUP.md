# Connexion : Google, lien par e-mail, clés d’accès, Microsoft, Apple (10.53)

L’appli propose plusieurs façons de se connecter au compte cloud : e-mail et mot de passe (avec « Mot de passe oublié ? »), lien par e-mail (sans mot de passe), Google, Face ID / Touch ID / empreinte (clés d’accès), Microsoft et Apple (codés, masqués). Chaque moyen demande un réglage côté serveur, décrit ici.

## État au 2026-12-08

| Réglage | État |
|---|---|
| Google (fournisseur Firebase) | activé |
| Domaine `berthillotthibault-spec.github.io` dans les domaines autorisés | ajouté le 2026-12-08 (il manquait : Google et le lien par e-mail échouaient sur le site publié) |
| Lien par e-mail (« E-mail sans mot de passe ») | activé le 2026-12-08 |
| Règle de mot de passe | imposée le 2026-12-08 : 8 caractères minimum, une majuscule, un chiffre, un caractère spécial (`^ $ * . [ ] { } ( ) ? " ! @ # % & / \ , > < ' : ; \| _ ~`) ; anciens mots de passe toujours acceptés à la connexion |
| Worker des clés d’accès | déployé : `https://parcelles-passkeys.berthillotthibault.workers.dev` (KV `PASSKEYS`, dossier de déploiement `~/Parcelles-checks/passkeys-worker`, hors dépôt) ; secret posé ; `config.js` renseigné |
| Microsoft | à faire (application Microsoft Entra, voir plus bas) |
| Apple | à faire (compte Apple Developer) |

Le Worker Terrain importe le schéma commun `terrain-board-schema.js`. Ne pas déployer le fichier source seul en le renommant `worker.js`. Utiliser l’entrée `tools/worker-passkeys.example.js` avec le bundler de Wrangler, ou produire le module ESM autonome et le vérifier hors ligne :
`esbuild tools/worker-passkeys.example.js --bundle --platform=browser --target=es2022 --format=esm --outfile=worker.mjs`.
Déployer uniquement après validation dans un projet distinct ; reprendre les variables et bindings de ce projet, jamais les secrets de production pour un essai.

## 1. Google (console Firebase, 2 minutes)

1. Console Firebase › projet `parcelles-c1b27` › Authentication › Sign-in method › Ajouter un fournisseur › **Google** › Activer. Choisir l’adresse d’assistance affichée aux utilisateurs (pas une adresse personnelle si possible).
2. Authentication › Settings › **Domaines autorisés** : vérifier que `berthillotthibault-spec.github.io` figure dans la liste (sinon : « Cette adresse n’est pas autorisée pour la connexion »). Pour les essais en local, `localhost` y est par défaut.
3. Authentication › Settings › **Association de comptes utilisateur** : garder « Associer les comptes qui utilisent la même adresse e-mail » (réglage par défaut). Un utilisateur déjà inscrit par e-mail qui choisit Google retrouve alors le même compte.

L’appli ouvre Google dans une fenêtre surgissante (méthode recommandée par Firebase pour un site hors Firebase Hosting). Si le navigateur la bloque, elle bascule sur une redirection et termine la connexion au retour.

## 2. Face ID et empreinte : le Worker des clés d’accès

Une clé d’accès se crée depuis un compte déjà connecté (Compte et synchronisation › Connexion et sécurité, ou la proposition qui suit une connexion). Ensuite, « Se connecter avec Face ID » suffit, sans e-mail ni mot de passe. La clé privée ne quitte jamais l’appareil (ou le trousseau iCloud / Google). Le Worker garde seulement la clé publique, vérifie chaque signature et remet un jeton de connexion Firebase pour le même compte.

### a. Clé du compte de service Firebase

Console Firebase › Paramètres du projet › **Comptes de service** › « Générer une nouvelle clé privée ». Un fichier JSON est téléchargé : c’est un secret. Il sert uniquement au Worker et ne va jamais dans le dépôt ni dans `config.js`. Supprimez le fichier local une fois le secret enregistré.

### b. Déployer le Worker (Cloudflare, offre gratuite)

Dans un dossier hors du dépôt, avec `wrangler` connecté au compte Cloudflare des autres Workers :

```bash
# Depuis une copie isolée du dépôt, avec esbuild déjà installé :
esbuild /chemin/de/la/copie/tools/worker-passkeys.example.js --bundle --platform=browser --target=es2022 --format=esm --outfile=worker.js
wrangler kv namespace create PASSKEYS        # note l’id affiché
cat > wrangler.toml <<'EOF'
name = "parcelles-passkeys"
main = "worker.js"
compatibility_date = "2026-12-01"
kv_namespaces = [{ binding = "PASSKEYS", id = "<id affiché ci-dessus>" }]
[vars]
RP_ID = "berthillotthibault-spec.github.io"
ALLOWED_ORIGINS = "https://berthillotthibault-spec.github.io"
EOF
wrangler secret put FIREBASE_SERVICE_ACCOUNT < ~/Downloads/<fichier-du-compte-de-service>.json
wrangler deploy
curl https://parcelles-passkeys.<compte>.workers.dev/health   # {"ok":true,"configured":true}
```

### c. Brancher l’appli

Dans `config.js` : `window.PARCELLES_PASSKEY_ENDPOINT = "https://parcelles-passkeys.<compte>.workers.dev";` puis publier `config.js`. Le bouton Face ID apparaît sur les appareils compatibles.

Points à connaître :
- Les clés sont liées au domaine `berthillotthibault-spec.github.io`. Un changement de domaine (site vitrine, domaine personnalisé) les rendrait inutilisables : il faudrait en recréer.
- Supprimer une clé dans l’appli la retire du serveur. Elle reste listée dans les mots de passe de l’appareil, où on peut l’effacer aussi.
- Le verrou Face ID de l’appli (Réglages › Sécurité) est indépendant : il protège l’ouverture de l’appli sur l’appareil, sans rapport avec le compte cloud.

## 2 bis. Notifications des demandes des clients (10.55)

Le même Worker annonce aux ETA chaque nouvelle demande d’un client, même appli fermée (Web Push, sans bibliothèque).
Déjà fait le 2026-12-09 : clés VAPID créées, clé privée en secret `VAPID_PRIVATE_JWK` (jamais écrite sur disque),
clé publique dans `wrangler.toml` (`VAPID_PUBLIC`) et dans `config.js` (`PARCELLES_PUSH_PUBLIC_KEY`), Worker redéployé.
Pour refaire : générer une paire ECDSA P-256, `wrangler secret put VAPID_PRIVATE_JWK` (JWK de la clé privée, par stdin),
mettre la clé publique brute en base64url dans les deux fichiers, puis `wrangler deploy`. Changer de clés désabonne tous
les appareils : chacun réactive « Me prévenir appli fermée ». Sur iPhone, il faut l’appli installée sur l’écran d’accueil (iOS 16.4+).

## 2 ter. Contrôle des comptes depuis l’espace gérant (10.58.2)

Routes `/admin/account/preview`, `/admin/account/delete`, `/admin/account/disable`, `/admin/account/signout` (document
`admins/{uid}` vérifié à chaque appel, jamais sur un compte gérant ni sur soi-même ; chaque action est inscrite dans `adminLog`).
Elles réutilisent le secret `FIREBASE_SERVICE_ACCOUNT` avec trois portées (Firestore, comptes Firebase Auth, Storage).
Le compte de service `firebase-adminsdk-…` a ces droits par défaut ; sinon, dans Google Cloud › IAM, lui donner
« Firebase Authentication Admin » et « Storage Admin ». Variable facultative `STORAGE_BUCKET` (par défaut
`<projet>.firebasestorage.app`, ici `parcelles-c1b27.firebasestorage.app`). **Redéployer le Worker** (`wrangler deploy`).
À tester sur un compte d’essai avant tout usage réel : « Fiche compte » › Supprimer le compte… La suppression des réponses
du forum écrites ailleurs demande un index de groupe `replies.authorUid` ; sans lui, le journal indique de les retirer à la main.

## 3. Lien par e-mail

Activé dans Firebase (Authentication › Sign-in method › E-mail/Mot de passe › « Lien envoyé par e-mail »). L’appli envoie un lien qui ramène sur `…/Parcelles/?connexion=lien` ; la connexion se termine seule. Sur un iPhone où l’appli est installée sur l’écran d’accueil, le lien s’ouvre dans Safari, qui ne partage pas les données de l’appli : l’écran propose alors de copier le lien et de le coller dans l’appli. Ouvert sur un autre appareil, le lien demande de confirmer l’adresse.

## 4. Microsoft (Outlook, Hotmail, Microsoft 365)

Le bouton est prêt mais masqué. Il faut une application chez Microsoft (gratuit, avec un compte Microsoft) :
1. https://entra.microsoft.com › Applications › Inscriptions d’applications › Nouvelle inscription. Types de comptes : « comptes dans un annuaire organisationnel et comptes Microsoft personnels ». URI de redirection (Web) : `https://parcelles-c1b27.firebaseapp.com/__/auth/handler`.
2. Noter l’ID d’application (client), puis Certificats et secrets › Nouveau secret client : noter la valeur (affichée une seule fois).
3. Console Firebase › Authentication › Sign-in method › Ajouter un fournisseur › **Microsoft** › coller l’ID et le secret › Activer.
4. `config.js` : `window.PARCELLES_AUTH_MICROSOFT = true;`

Le secret client expire (24 mois au plus) : noter la date pour le renouveler dans Firebase.

## 5. Apple (plus tard)

Le bouton « Continuer avec Apple » est prêt mais masqué. Il faut un compte Apple Developer (payant). Ensuite :
1. Chez Apple : un Services ID, une clé « Sign in with Apple », le domaine `parcelles-c1b27.firebaseapp.com` et l’adresse de retour `https://parcelles-c1b27.firebaseapp.com/__/auth/handler`.
2. Console Firebase › Authentication › Sign-in method › **Apple** › Activer, avec le Services ID, l’identifiant d’équipe, l’identifiant et le contenu de la clé.
3. `config.js` : `window.PARCELLES_AUTH_APPLE = true;`

## 6. Vérification

- `node --test test-passkeys.mjs` : parcours complet avec un authentificateur simulé (ES256 et RS256) et les refus (origine, site, défi, signature, compteur, vérification de l’utilisateur, propriétaire de la clé).
- Sur iPhone, après le déploiement : Compte et synchronisation › se connecter par e-mail › « Activer Face ID » › se déconnecter › « Se connecter avec Face ID ».


### Publication de planche Terrain et passage de version

`POST /field/board` reçoit le jeton du membre, l’exploitation, l’accès et la planche.
La validation couvre chaque travail, lien de fiche, document et ligne de document.
Le Worker lit dans une même transaction Firestore le rôle du membre et l’accès effectivement actif.
L’écriture transactionnelle ne modifie que la planche et ses dates ; la signature de contenu sert à éviter
la répétition d’une écriture identique et n’est pas une preuve d’autorisation.

Préproduction : confirmer le contrat sur jeu fictif et les refus des trois périmètres, des dates et des rôles.
Vérifier d’abord le Worker isolé et l’application qui appelle cette route, puis les règles qui refusent
la publication directe. Pas de repli vers une écriture directe si le Worker est indisponible.
Pour la mise en service, prévoyez une courte interruption de publication entre l’activation des règles
et la mise à jour des anciennes PWA ; la lecture n’est pas coupée par cette seule migration.
Un incident ne doit pas conduire à rouvrir les écritures directes : conserver les règles et suspendre
la publication concernée, puis remettre en service le serveur et le client compatibles.
Les anciennes planches peuvent être relues et republiées pour bénéficier du nouveau contrôle.

### Fiches machine publiques par QR

`POST /sheets/publish` reçoit le jeton du membre, l’action (`create`, `update`
ou `rotate`), le jeton du QR et la page. Pour `rotate`, il reçoit aussi
`previousToken`. Le serveur contrôle tous les champs et vérifie le rôle
actif dans la même transaction que l’écriture. La rotation d’un QR actif
retire l’ancien et ouvre le nouveau dans la même transaction. Seul l’arrêt
du QR reste accessible directement via Firestore ; aucune réactivation après
un arrêt. Les QR existants gardent leur URL et leur durée de lecture publiée.
La lecture déjà enregistrée hors ligne reste disponible jusqu’à sa borne de
cache ; le prochain refus en ligne efface ce cache.

En préproduction isolée, tester le Worker avec l’appli et les règles qui
l’accompagnent. Vérifier création, mise à jour, nouveau QR et arrêt avec un
compte fictif et un navigateur sans compte. Déployer d’abord le Worker en
préproduction, vérifier son origine autorisée, charger le nouveau client puis
activer les règles restrictives avant la recette finale. L’ancien client ne
peut plus créer, modifier ou renouveler un QR avec ces règles ; il peut
encore lire/arrêter les liens. Ne pas accepter les anciennes écritures
directes en repli. Aucun QR de production n’est nécessaire pour la recette.
