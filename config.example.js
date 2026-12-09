/*
 * Parcelles 5.0 — configuration Firebase publique facultative.
 * Copiez les valeurs de votre projet Firebase dans config.js.
 * Ne placez JAMAIS une clé Gemini/OpenAI privée ici.
 * La clé apiKey Firebase côté navigateur identifie le projet ; la protection réelle vient de Firebase Auth + Firestore/Storage Rules.
 */
window.PARCELLES_FIREBASE_CONFIG = {
  apiKey: 'VOTRE_API_KEY_FIREBASE',
  authDomain: 'votre-projet.firebaseapp.com',
  projectId: 'votre-projet',
  storageBucket: 'votre-projet.appspot.com',
  appId: 'VOTRE_APP_ID'
};

// Catalogue phyto E-Phy (n° 59) : URL publique d’un service (Worker) qui renvoie l’export E-Phy
// en CSV ou JSON. Vide : import manuel d’un fichier. Aucune clé ici.
window.PARCELLES_EPHY_ENDPOINT = "";

// Connexion (10.53) : serveur des clés d’accès (Face ID, Touch ID, empreinte), tools/worker-passkeys.example.js et
// PASSKEYS_SETUP.md. Vide : bouton Face ID masqué, connexion par e-mail et Google seulement. Aucune clé ici.
window.PARCELLES_PASSKEY_ENDPOINT = "";

// 10.55 : notifications des demandes des clients d'une ETA, même appli fermée (Web Push par le Worker ci-dessus).
// Clé publique VAPID (base64url) ; la clé privée n'existe que dans le Worker (secret VAPID_PRIVATE_JWK). Vide : pas d'abonnement.
window.PARCELLES_PUSH_PUBLIC_KEY = "";
// « Continuer avec Apple » : codé mais masqué tant qu’aucun compte Apple Developer n’est configuré dans Firebase.
window.PARCELLES_AUTH_APPLE = false;
// « Continuer avec Microsoft » (Outlook, Hotmail, Microsoft 365) : à passer à true une fois le fournisseur Microsoft activé dans
// Firebase avec une application Microsoft Entra (identifiant et secret client), cf. PASSKEYS_SETUP.md.
window.PARCELLES_AUTH_MICROSOFT = false;
