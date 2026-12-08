# Mettre à jour Parcelles 10.48.1

Build attendu : `2026.12.08-v10.48.1`. Format de données inchangé : aucune
migration, aucune réimportation.

Après mise en ligne, choisir le style dans **Réglages › Affichage › Style visuel** :
« Terroir épuré + » (par défaut), « Plein champ » ou le nouveau « Épuré » (blanc, noir et la
couleur de chaque appli, en clair ou en sombre). Le choix est mémorisé sur l’appareil et
n’affecte pas les données. Chaque appli a maintenant une couleur vive, la même pour son icône et ses boutons.

Fichiers à téléverser ensemble : tout le contenu du dossier
`Parcelles-a-uploader-2026.12.08-v10.48.1` (fichiers modifiés et nouveaux depuis la 10.47.2, 10.48.0 compris,
dont le nouveau `style-epure.css`, avec `sw.js`, `index.html` et `utils.js`, qui portent le même build).

## Nouveautés 10.44.0 : ce qui demande une action de votre part

État au 6 décembre 2026 : les trois étapes ci-dessous sont faites (relais déployé sur
`https://parcelles-veille.berthillotthibault.workers.dev`, règles et index publiés, modérateur créé).
Elles restent décrites pour un nouveau déploiement.

Sans ces trois étapes, tout fonctionne en mode réduit : carte « Aucune », fiches RPG et cadastre,
bâtiments, indices INSEE, échéances et liens de l’appli Marchés.

1. **Relais « veille »** (actualités officielles, prix européens des céréales et des engrais,
   propriétaires personnes morales). Avec Wrangler, depuis le dossier du dépôt :
   `wrangler deploy tools/worker-veille.example.js --name parcelles-veille --compatibility-date 2026-12-01`.
   Il n’a besoin d’aucune clé ; il n’accepte que l’origine `https://berthillotthibault-spec.github.io`
   (variable `ALLOWED_ORIGINS` pour en changer). Coller ensuite son adresse dans `config.js` :
   `window.PARCELLES_VEILLE_ENDPOINT = "https://parcelles-veille.<votre-compte>.workers.dev";`
   puis téléverser `config.js`.
2. **Forum : règles et index Firestore.** Publier `firestore.rules` et `firestore.indexes.json`
   (`firebase deploy --only firestore:rules,firestore:indexes`). La création des index prend
   quelques minutes ; pendant ce temps le forum affiche « index en cours de création ».
3. **Modérateur du forum.** Dans la console Firebase › Firestore, créer la collection
   `forumModerators` et un document dont l’identifiant est votre UID (Authentication › Users),
   avec un champ quelconque (par exemple `since` = date du jour). Le modérateur voit les messages
   masqués, les signalements, et peut masquer ou supprimer un message.

## Publier la nouvelle version

Le dépôt est le site publié (GitHub Pages) : tous les fichiers servis sont à la
racine, sans dossier `js/`, `css/` ni `icons/`.

1. Depuis l’application actuelle, exporter une **Sauvegarde complète** dans
   **Profil → Mes données**.
2. Téléverser sur la branche `main` du dépôt GitHub **tous les fichiers modifiés,
   ensemble** (une version partielle mélangerait l’ancien et le nouveau code).
   Pour la 10.44.1 : tout le contenu du dossier `Parcelles-a-uploader-2026.12.06-v10.44.1`.
   Les fichiers `test-*.mjs` sont des outils de développement, sans effet sur le site.
3. Attendre la fin du déploiement GitHub Pages (une à deux minutes).
4. Ouvrir Parcelles depuis son icône, avec Internet. Accepter **Mettre à jour**
   si proposé, puis fermer complètement l’application et la rouvrir.
5. Vérifier le build `2026.12.06-v10.44.1` dans **Profil › Mes données ›
   Diagnostic** et l’absence de ressources manquantes.

Ne pas supprimer les données du site ni réinstaller l’icône : les données de
l’exploitation sont stockées sur cet appareil. Si l’ancien build persiste,
utiliser **Mise à jour** dans le diagnostic ; au besoin, **Nettoyer cache**
recharge les fichiers applicatifs sans toucher aux données.

## Ce qu’il faut constater après la mise à jour

- **Ouverture** : une parcelle se dessine, puis « Parcelles » apparaît en
  lettres fines ; l’accueil monte dès que l’application est prête. Une ouverture
  rapide raccourcit l’animation : elle ne fait jamais attendre.
- **Thème sombre ou Cabine de nuit** : plus d’éclair blanc à l’ouverture
  (à partir de la deuxième ouverture après la mise à jour, le temps que
  l’application mémorise le thème).
- **Synchronisation lente** : l’accueil s’affiche avec les données du téléphone,
  puis se met à jour quand le cloud répond.
- **Fenêtres** : sur téléphone, elles montent du bas et se referment en glissant,
  par la croix, le fond ou Échap.
- **Travaux et Parcelles** : changer d’onglet ou de filtre ne fait plus
  clignoter l’écran.
- **Réduire les animations** (réglage du téléphone) : aucun mouvement, ouverture
  immédiate.

## Vérifier avant de publier (développement)

Node est installé dans `~/.local/node/bin` :

```sh
export PATH=~/.local/node/bin:$PATH
npm test            # 2117 tests, dont build identique dans sw.js, index.html et utils.js
npm run serve       # http://localhost:8080, sans cache
npm run audit       # captures de la maquette (serveur lancé)
npm run parcours    # parcours complet facturation et messages
```

Pour tester sans l’ancien cache, utiliser une fenêtre privée ou
**Diagnostic › Nettoyer cache**.

## Limites

La validation a été faite dans Chromium à 390 × 844 px (téléphone simulé), en
thème clair et Cabine de nuit. Elle n’a pas été refaite sur un iPhone physique
ni en réseau lent réel.

## Choisir son affichage (10.41.0)

### Choisir le style visuel

**Réglages › Affichage › Style visuel** :

- « Terroir épuré + » (par défaut) : fond crème, clair ou sombre selon le thème choisi.
- « Plein champ » : toujours sombre, textes et boutons plus grands, pour le travail en extérieur. En Plein champ, les choix « Auto » et « Clair » du thème sont grisés, car ce style reste sombre.

Le choix est mémorisé sur l’appareil. Il ne modifie ni vos parcelles, ni vos factures, ni vos données.

### Choisir le modèle de facture

**Facturation › Réglages › Modèle visuel des documents** : Épuré, Terroir ou Contraste. L’aperçu se met à jour à l’écran et le PDF exporté suit le modèle choisi. Les factures déjà émises gardent leur mise en page d’origine.

### Si l’affichage ne se met pas à jour

Si des écrans semblent encore anciens ou mélangés après la mise à jour :

1. Fermer complètement Parcelles, puis la rouvrir avec Internet.
2. Si ce n’est pas suffisant : **Profil › Mes données › Diagnostic**, puis **Nettoyer le cache**, puis relancer l’application.
3. En dernier recours, ouvrir Parcelles dans une fenêtre privée pour vérifier le rendu.

Ne pas supprimer les données du site ni réinstaller l’application : le nettoyage du cache ne touche pas à vos données.
