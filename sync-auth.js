// Connexion au compte cloud (10.53, phase 5), hors du démarrage : chargé avec l'écran de connexion (account-auth-ui.js)
// ou au retour d'une redirection Google/Apple (SyncService.init). Fonctions sur le SyncService (sync.js) :
// Google, Microsoft et Apple (masqués tant que PARCELLES_AUTH_MICROSOFT / PARCELLES_AUTH_APPLE ne sont pas vrais),
// lien de connexion par e-mail, jeton personnalisé des clés d'accès, mot de passe oublié, liaison d'un fournisseur.
// Toutes finissent par sync.afterSignIn ; erreurs en français.
import {sanitizeCloudError} from './security.js';

export const REDIRECT_KEY = 'parcelles:auth-redirect';
const local = {
  get: key => { try { return globalThis.localStorage?.getItem(key) || ''; } catch { return ''; } },
  set: (key, value) => { try { globalThis.localStorage?.setItem(key, value); } catch { /* stockage bloqué */ } }
};

// Messages Firebase Auth (codes « auth/… ») ; le reste passe par sanitizeCloudError (clés et jetons masqués).
const SAME = 'E-mail ou mot de passe incorrect.', CANCELLED = 'Connexion annulée.';
const AUTH_MESSAGES = {
  'auth/invalid-email': 'Adresse e-mail invalide.', 'auth/missing-email': 'Saisissez votre adresse e-mail.',
  'auth/missing-password': 'Saisissez votre mot de passe.', 'auth/invalid-credential': SAME, 'auth/invalid-login-credentials': SAME,
  'auth/wrong-password': SAME, 'auth/user-not-found': SAME,
  'auth/email-already-in-use': 'Un compte existe déjà avec cette adresse : connectez-vous (ou « Mot de passe oublié ? »).',
  'auth/weak-password': 'Mot de passe trop faible : au moins 8 caractères.',
  'auth/password-does-not-meet-requirements':
    'Mot de passe refusé : 8 caractères minimum, avec un chiffre, une majuscule et un caractère spécial.', 'auth/too-many-requests': 'Trop de tentatives : patientez quelques minutes.',
  'auth/user-disabled': 'Ce compte est désactivé.', 'auth/network-request-failed': 'Pas de réseau : réessayez une fois connecté.',
  'auth/popup-closed-by-user': CANCELLED, 'auth/cancelled-popup-request': CANCELLED, 'auth/user-cancelled': CANCELLED,
  'auth/account-exists-with-different-credential': 'Un compte existe déjà avec cette adresse : connectez-vous par e-mail, '
    + 'puis liez Google dans Compte › Connexion et sécurité.',
  'auth/credential-already-in-use': 'Ce compte Google est déjà lié à un autre compte Parcelles.',
  'auth/provider-already-linked': 'Ce moyen de connexion est déjà lié.',
  'auth/unauthorized-domain': 'Cette adresse n’est pas autorisée pour la connexion (domaine à ajouter dans Firebase).',
  'auth/operation-not-allowed': 'Ce moyen de connexion n’est pas activé pour Parcelles.',
  'auth/invalid-custom-token': 'Clé d’accès refusée : reconnectez-vous autrement.',
  'auth/custom-token-mismatch': 'Clé d’accès émise pour un autre projet.',
  'auth/requires-recent-login': 'Par sécurité, reconnectez-vous puis recommencez.',
  'auth/invalid-action-code': 'Lien expiré ou déjà utilisé : demandez-en un nouveau.', 'auth/expired-action-code': 'Lien expiré : demandez-en un nouveau.',
  'auth/argument-error': 'Ce lien de connexion est incomplet : copiez-le en entier.'
};
export const authErrorMessage = error => AUTH_MESSAGES[error?.code] || sanitizeCloudError(error);
const fail = error => { throw new Error(authErrorMessage(error)); };

export const PROVIDER_NAMES = {google: 'Google', microsoft: 'Microsoft', apple: 'Apple'};

export async function authReady(sync) {
  sync.requireNotDemo();
  if (!sync.auth) await sync.init();
  if (!sync.auth) throw new Error('Firebase non configuré.');
  return sync.auth;
}

export function oauthProvider(sync, kind) {
  const fb = sync.firebaseSdk();
  if (kind === 'google') { const p = new fb.auth.GoogleAuthProvider(); p.setCustomParameters({prompt: 'select_account'}); return p; }
  if (kind === 'microsoft') {
    // Comptes personnels (Outlook, Hotmail) et professionnels (Microsoft 365) : locataire « common ».
    const p = new fb.auth.OAuthProvider('microsoft.com'); p.setCustomParameters({prompt: 'select_account', tenant: 'common'}); return p;
  }
  const p = new fb.auth.OAuthProvider('apple.com'); p.addScope('email'); p.addScope('name'); p.setCustomParameters({locale: 'fr'});
  return p;
}

// Fenêtre surgissante d'abord (recommandée par Firebase hors Firebase Hosting : la redirection dépend d'un stockage
// tiers que Safari bloque) ; redirection seulement si la fenêtre est impossible. Le retour est traité par completeRedirect.
export async function signInWithProvider(sync, kind) {
  const auth = await authReady(sync), provider = oauthProvider(sync, kind);
  let result;
  try { result = await auth.signInWithPopup(provider); } catch (error) {
    if (!['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(error?.code)) fail(error);
    local.set(REDIRECT_KEY, '1');
    await auth.signInWithRedirect(provider);
    return sync.status;
  }
  return sync.afterSignIn(result.user, PROVIDER_NAMES[kind] || kind);
}

export async function completeRedirect(sync) {
  if (!local.get(REDIRECT_KEY) || !sync.auth) return;
  local.set(REDIRECT_KEY, '');
  try {
    await sync.auth.getRedirectResult(); // l'utilisateur revenu est repris ensuite par init (currentUser)
  } catch (error) { sync.redirectError = authErrorMessage(error); }
}

export async function signInWithToken(sync, token) {
  const auth = await authReady(sync);
  let result;
  try { result = await auth.signInWithCustomToken(String(token)); } catch (error) { fail(error); }
  return sync.afterSignIn(result.user, 'clé d’accès');
}

// Lien de connexion par e-mail (sans mot de passe ; crée le compte s'il n'existe pas). L'adresse est gardée sur
// l'appareil pour finir la connexion au retour du lien sans la redemander.
export const EMAIL_LINK_KEY = 'parcelles:email-link';
export const emailLinkUrl = (loc = globalThis.location) => `${loc.origin}${loc.pathname}?connexion=lien`;
export async function sendSignInLink(sync, email) {
  const auth = await authReady(sync), value = String(email || '').trim();
  if (!value) throw new Error('Saisissez d’abord votre adresse e-mail.');
  try { await auth.sendSignInLinkToEmail(value, {url: emailLinkUrl(), handleCodeInApp: true}); } catch (error) { fail(error); }
  local.set(EMAIL_LINK_KEY, value);
}
// Adresse d'un lien Firebase : mode=signIn et oobCode, directement ou dans le paramètre continueUrl/link.
export const isEmailLink = href => { const s = String(href || ''); return /[?&]mode=signIn\b/.test(s) && /[?&]oobCode=/.test(s); };
// Finit la connexion. Sans adresse connue sur l'appareil (lien ouvert ailleurs) : {needEmail: true}, l'écran la demande.
export async function completeEmailLink(sync, href, email = '') {
  const auth = await authReady(sync), link = String(href || '').trim();
  if (!isEmailLink(link) || !auth.isSignInWithEmailLink(link)) throw new Error('Ce n’est pas un lien de connexion Parcelles valide.');
  const address = String(email || local.get(EMAIL_LINK_KEY)).trim();
  if (!address) return {needEmail: true};
  let result;
  try { result = await auth.signInWithEmailLink(address, link); } catch (error) { fail(error); }
  local.set(EMAIL_LINK_KEY, '');
  await sync.afterSignIn(result.user, 'lien e-mail');
  return {ok: true};
}

// Réponse identique que l'adresse soit inscrite ou non : l'écran ne révèle pas qui a un compte.
export async function resetPassword(sync, email) {
  const auth = await authReady(sync), value = String(email || '').trim();
  if (!value) throw new Error('Saisissez d’abord votre adresse e-mail.');
  try { await auth.sendPasswordResetEmail(value); } catch (error) { if (error?.code !== 'auth/user-not-found') fail(error); }
}

// Conditions d'un nouveau mot de passe (création de compte), affichées en pastilles vertes ou grises sous le champ.
// Mêmes règles que la politique de mot de passe imposée par Firebase Auth (10.53, mode « Require ») ; caractères
// spéciaux : exactement la liste acceptée par Firebase (le tiret n'en fait pas partie).
export const SPECIAL_CHARACTERS = '^$*.[]{}()?"!@#%&/\\,><\':;|_~';
export const PASSWORD_RULES = [
  {id: 'length', label: '8 caractères minimum', test: v => v.length >= 8},
  {id: 'digit', label: 'Un chiffre', test: v => /\d/.test(v)},
  {id: 'upper', label: 'Une majuscule', test: v => /\p{Lu}/u.test(v)},
  {id: 'special', label: 'Un caractère spécial (! ? @ # . _ …)', test: v => [...v].some(c => SPECIAL_CHARACTERS.includes(c))}
];
export const passwordChecks = value => PASSWORD_RULES.map(r => ({id: r.id, label: r.label, ok: r.test(String(value || ''))}));
export const passwordValid = value => passwordChecks(value).every(c => c.ok);

export async function idToken(sync) {
  if (!sync.user) throw new Error('Connectez-vous d’abord.');
  return sync.user.getIdToken();
}
export const providers = sync => (sync.user?.providerData || []).map(p => p?.providerId).filter(Boolean);

export async function linkProvider(sync, kind) {
  if (!sync.user) throw new Error('Connectez-vous d’abord.');
  try { await sync.user.linkWithPopup(oauthProvider(sync, kind)); await sync.user.reload?.(); } catch (error) { fail(error); }
}
