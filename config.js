/* Parcelles 5.0 — configuration publique facultative.
 * Laissez null pour un fonctionnement 100 % local.
 * La configuration Firebase cliente n'est pas une clé privée ; la sécurité repose sur Auth + Rules.
 */
window.PARCELLES_FIREBASE_CONFIG = {
  "apiKey": "AIzaSyCjCbGU9jKouOe5K7sTRTWkUB_WzUq9xDg",
  "authDomain": "parcelles-c1b27.firebaseapp.com",
  "projectId": "parcelles-c1b27",
  "storageBucket": "parcelles-c1b27.firebasestorage.app",
  "messagingSenderId": "757181374820",
  "appId": "1:757181374820:web:9fe2ee21977cdcf4555a71"
};

// Public URL only. CDSE credentials belong in Worker secrets (SATELLITE_SETUP.md).
window.PARCELLES_SATELLITE_ENDPOINT = "https://parcelles-satellite.berthillotthibault.workers.dev";

// Catalogue phyto E-Phy (n° 59) : URL publique d’un service (Worker) qui renvoie l’export E-Phy
// en CSV ou JSON. Vide : import manuel d’un fichier. Aucune clé ici.
window.PARCELLES_EPHY_ENDPOINT = "";

// Relais « veille » (10.44, tools/worker-veille.example.js) : actualités officielles, prix européens et fichier DGFiP
// des personnes morales. Vide : appli Marchés en mode réduit (indices INSEE, calendrier, liens). Aucune clé ici.
window.PARCELLES_VEILLE_ENDPOINT = "https://parcelles-veille.berthillotthibault.workers.dev";

// Connexion (10.53) : serveur des clés d’accès (Face ID, Touch ID, empreinte), tools/worker-passkeys.example.js et
// PASSKEYS_SETUP.md. Vide : bouton Face ID masqué. Adresse publique seulement : aucune clé ici.
window.PARCELLES_PASSKEY_ENDPOINT = "https://parcelles-passkeys.berthillotthibault.workers.dev";

// 10.55 : notifications des demandes des clients d'une ETA, même appli fermée (Web Push par le Worker ci-dessus).
// Clé publique VAPID (base64url) ; la clé privée n'existe que dans le Worker (secret VAPID_PRIVATE_JWK). Vide : pas d'abonnement.
window.PARCELLES_PUSH_PUBLIC_KEY = "BHCTZ4XoTLp9rhNxoB1eH05eovdPoE4CphKXhBz7zbUAplLeNKqeUfsgj-PgoY85txBYP7bGWDRqtY51T874aVg";
// « Continuer avec Apple » : codé mais masqué tant qu’aucun compte Apple Developer n’est configuré dans Firebase.
window.PARCELLES_AUTH_APPLE = false;
// « Continuer avec Microsoft » (Outlook, Hotmail, Microsoft 365) : à passer à true une fois le fournisseur Microsoft activé dans
// Firebase avec une application Microsoft Entra (identifiant et secret client), cf. PASSKEYS_SETUP.md.
window.PARCELLES_AUTH_MICROSOFT = false;
