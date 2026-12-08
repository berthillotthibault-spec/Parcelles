// Clés d'accès (10.53, phase 5) : connexion au compte cloud par Face ID / Touch ID / Windows Hello / empreinte.
// Le navigateur crée et utilise la clé (WebAuthn) ; le Worker PARCELLES_PASSKEY_ENDPOINT (tools/worker-passkeys.example.js)
// vérifie la signature et rend un jeton personnalisé Firebase. Rien n'est envoyé sans geste de l'utilisateur.
// Différent du verrou local d'app-lock.js, qui protège seulement l'ouverture de l'appli sur cet appareil.

export function b64url(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ''; for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64url(text) {
  const s = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
}

export const passkeyEndpoint = (win = globalThis) => String(win?.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');

export async function passkeySupported(nav = globalThis.navigator, PKC = globalThis.PublicKeyCredential) {
  try { return Boolean(nav?.credentials?.create && PKC?.isUserVerifyingPlatformAuthenticatorAvailable && await PKC.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}

// Nom affiché du moyen de vérification, selon l'appareil.
export function authenticatorLabel(ua = globalThis.navigator?.userAgent || '', touch = Number(globalThis.navigator?.maxTouchPoints || 0)) {
  if (/iPhone|iPod/.test(ua) || /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'Face ID';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  if (/Android/.test(ua)) return 'l’empreinte';
  return 'une clé d’accès';
}
export function defaultKeyName(ua = globalThis.navigator?.userAgent || '', touch = Number(globalThis.navigator?.maxTouchPoints || 0)) {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iPad';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Android/.test(ua)) return 'Android';
  return 'Appareil';
}

async function call(endpoint, path, body, fetchImpl = globalThis.fetch) {
  if (!endpoint) throw new Error('Connexion par clé d’accès non configurée.');
  let res;
  try { res = await fetchImpl(`${endpoint}${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body || {})}); }
  catch { throw new Error('Serveur des clés d’accès injoignable : vérifiez la connexion.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Serveur des clés d’accès : erreur ${res.status}.`);
  return data;
}

// Annulation par l'utilisateur ou délai : pas un vrai échec, l'interface reste silencieuse.
export const passkeyCancelled = error => ['NotAllowedError', 'AbortError'].includes(error?.name);
function deviceError(error) {
  if (passkeyCancelled(error)) { const e = new Error('Opération annulée.'); e.cancelled = true; return e; }
  if (error?.name === 'InvalidStateError') return new Error('Cet appareil a déjà une clé pour ce compte.');
  if (error?.name === 'SecurityError') return new Error('Clés d’accès indisponibles à cette adresse (site non sécurisé ou domaine différent).');
  return error instanceof Error ? error : new Error(String(error));
}

// Safari exige un geste de l'utilisateur pour WebAuthn : les options (défi valable 5 min) sont demandées à l'avance,
// à l'ouverture de l'écran, pour que le clic appelle navigator.credentials sans attendre le réseau.
const FRESH = 4 * 60 * 1000;
const fresh = options => options?.challenge && Date.now() - (options.fetchedAt || 0) < FRESH;
export const fetchRegisterOptions = ({endpoint = passkeyEndpoint(), idToken, fetchImpl} = {}) => call(endpoint, '/register/options', {idToken}, fetchImpl).then(o => ({...o, fetchedAt: Date.now()}));
export const fetchLoginOptions = ({endpoint = passkeyEndpoint(), fetchImpl} = {}) => call(endpoint, '/login/options', {}, fetchImpl).then(o => ({...o, fetchedAt: Date.now()}));

export async function registerPasskey({endpoint = passkeyEndpoint(), idToken, name = defaultKeyName(), nav = globalThis.navigator, fetchImpl, options: prepared} = {}) {
  const options = fresh(prepared) ? prepared : await fetchRegisterOptions({endpoint, idToken, fetchImpl});
  let credential;
  try {
    credential = await nav.credentials.create({publicKey: {
      challenge: fromB64url(options.challenge), rp: options.rp,
      user: {...options.user, id: fromB64url(options.user.id)},
      pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}],
      excludeCredentials: (options.excludeCredentials || []).map(c => ({type: 'public-key', id: fromB64url(c.id)})),
      authenticatorSelection: {residentKey: 'required', requireResidentKey: true, userVerification: 'required'},
      attestation: 'none', timeout: options.timeout || 60000
    }});
  } catch (error) { throw deviceError(error); }
  if (!credential?.response?.attestationObject) throw new Error('Aucune clé créée.');
  return call(endpoint, '/register/verify', {idToken, name, credential: {id: b64url(credential.rawId),
    clientDataJSON: b64url(credential.response.clientDataJSON), attestationObject: b64url(credential.response.attestationObject)}}, fetchImpl);
}

// Connexion sans identifiant : l'appareil propose les clés Parcelles qu'il connaît. Rend le jeton Firebase.
export async function passkeyToken({endpoint = passkeyEndpoint(), nav = globalThis.navigator, fetchImpl, options: prepared} = {}) {
  const options = fresh(prepared) ? prepared : await fetchLoginOptions({endpoint, fetchImpl});
  let assertion;
  try {
    assertion = await nav.credentials.get({publicKey: {challenge: fromB64url(options.challenge), rpId: options.rpId, userVerification: 'required', timeout: options.timeout || 60000}});
  } catch (error) { throw deviceError(error); }
  if (!assertion?.response?.signature) throw new Error('Aucune clé utilisée.');
  const r = assertion.response;
  const {token} = await call(endpoint, '/login/verify', {credential: {id: b64url(assertion.rawId), clientDataJSON: b64url(r.clientDataJSON),
    authenticatorData: b64url(r.authenticatorData), signature: b64url(r.signature), userHandle: r.userHandle ? b64url(r.userHandle) : ''}}, fetchImpl);
  if (!token) throw new Error('Jeton de connexion absent.');
  return token;
}

export const listPasskeys = ({endpoint = passkeyEndpoint(), idToken, fetchImpl} = {}) => call(endpoint, '/credentials/list', {idToken}, fetchImpl).then(d => d.items || []);
export const deletePasskey = ({endpoint = passkeyEndpoint(), idToken, id, fetchImpl} = {}) => call(endpoint, '/credentials/delete', {idToken, id}, fetchImpl);

// Mémo local : cet appareil a une clé pour ce compte (pour proposer Face ID à la connexion suivante sans requête).
const MEMO = 'parcelles:passkey-device';
export function rememberDeviceKey(uid, storage = globalThis.localStorage) { try { storage?.setItem(MEMO, String(uid || '')); } catch { /* stockage plein ou bloqué */ } }
export function forgetDeviceKey(storage = globalThis.localStorage) { try { storage?.removeItem(MEMO); } catch { /* idem */ } }
export function deviceKeyUid(storage = globalThis.localStorage) { try { return storage?.getItem(MEMO) || ''; } catch { return ''; } }
