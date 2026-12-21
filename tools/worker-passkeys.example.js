import {SHEET_PAGE_MAX_BYTES, SHEET_PAGE_TOKEN, validSheetPage} from '../machine-sheet-page.js';
import {boardErrors, boardSignature, BOARD_MAX_BYTES} from '../terrain-board-schema.js';
// Clés d'accès de Parcelles (10.53, phase 5) : connexion par Face ID / Touch ID / Windows Hello / empreinte.
//
// Ce fichier n'est PAS servi par l'application (dossier tools/, hors CORE de sw.js) : c'est un Worker Cloudflare à
// déployer soi-même (offre gratuite suffisante). Mise en place pas à pas : PASSKEYS_SETUP.md.
//   wrangler kv namespace create PASSKEYS
//   wrangler deploy tools/worker-passkeys.example.js --name parcelles-passkeys --compatibility-date 2026-12-01
//     (avec la liaison KV « PASSKEYS » déclarée dans wrangler.toml, cf. PASSKEYS_SETUP.md)
//   wrangler secret put FIREBASE_SERVICE_ACCOUNT   (contenu JSON de la clé du compte de service Firebase)
// puis coller l'adresse du Worker dans config.js : window.PARCELLES_PASSKEY_ENDPOINT = "https://parcelles-passkeys.<compte>.workers.dev";
//
// Principe : la clé privée reste dans l'appareil (enclave sécurisée, trousseau iCloud…). Le Worker garde seulement la
// clé publique, vérifie la signature WebAuthn de chaque connexion puis remet un jeton personnalisé Firebase pour le
// même compte (même uid) : l'appli se connecte avec signInWithCustomToken. Une clé ne s'ajoute qu'à un compte déjà
// connecté (jeton d'identification Firebase vérifié ici). Aucune donnée de l'exploitation ne passe par le Worker.
//
// Contrat (POST, JSON) :
//   /register/options   {idToken}                       -> options de création (défi signé 5 min, lié à l'uid)
//   /register/verify    {idToken, credential, name}     -> {ok, id}            (clé enregistrée)
//   /login/options      {}                              -> {challenge, rpId}  (défi signé 5 min)
//   /login/verify       {credential}                    -> {token}            (jeton personnalisé Firebase, 1 h)
//   /credentials/list   {idToken}                       -> {items:[{id, name, createdAt, lastUsedAt}]}
//   /credentials/delete {idToken, id}                   -> {ok}
//   GET /health                                         -> {ok: true, configured}
//
// 10.55 (phase 7) : notifications des demandes des clients d'une ETA, même quand l'appli est fermée (Web Push,
// RFC 8291 aes128gcm + VAPID RFC 8292, sans bibliothèque). Seuls le propriétaire, un responsable ou un collaborateur
// de l'exploitation (lu dans Firestore avec le compte de service) s'abonnent. /push/notify est appelé sans compte
// par la page demande.html juste après l'envoi : le Worker relit la demande dans Firestore (nouvelle, de moins de
// 10 min, pas déjà annoncée) et ne transmet que le nom du client, le travail et le lieu.
//   /push/subscribe     {idToken, workspaceId, subscription}  -> {ok}
//   /push/unsubscribe   {idToken, workspaceId, endpoint}      -> {ok}
//   /push/notify        {workspaceId, requestId}              -> {ok, sent}
// 10.61 : travaux confiés et terminés, d'un membre de l'exploitation à un autre (liste push:team:<exploitation>) :
//   /push/team/subscribe, /push/team/unsubscribe             comme ci-dessus, ouverts à tous les rôles
//   /push/team          {idToken, workspaceId, kind: 'assigned' | 'done', to, itemId, title, body} -> {ok, sent}
// Variables : VAPID_PUBLIC (clé publique brute en base64url, la même que PARCELLES_PUSH_PUBLIC_KEY de config.js),
// VAPID_SUBJECT (défaut : adresse du site). Secret : VAPID_PRIVATE_JWK (clé privée ECDSA P-256 au format JWK).
//
// 10.62 : accès terrain sans compte (terrain.html) et chantier en direct. Code à 6 chiffres haché (HMAC), compteur à
// vie de 50 essais par code, session Firebase d'uid field_<accessId>_<20> (jeton avec la revendication field) :
//   /field/create       {idToken, workspaceId, label, expiresAt, scopes, siteId} -> {ok, accessId, code, expiresAt}
//   /field/code         {idToken, workspaceId, accessId}                         -> {ok, code} (nouveau code, compteur remis à zéro)
//   /field/join         {accessId, code}                                         -> {token, workspaceId, accessId, label, expiresAt}
//   /field/revoke       {idToken, workspaceId, accessId}                         -> {ok, sessions}
//   /push/site          {idToken, workspaceId, siteId, eventId}                  -> {ok, sent} (aide, benne)
// Les sessions terrain sont refusées par toutes les autres routes (verifyIdToken, sauf allowField).
// Purge quotidienne : scheduled() (déclencheur cron, PASSKEYS_SETUP.md), 45 sous-requêtes au plus par exécution.
// Variables : RP_ID (défaut berthillotthibault-spec.github.io), ALLOWED_ORIGINS (défaut https://berthillotthibault-spec.github.io),
// FIREBASE_PROJECT_ID (défaut : project_id du compte de service). Liaison KV : PASSKEYS. Secret : FIREBASE_SERVICE_ACCOUNT.

const DEFAULT_RP_ID = 'berthillotthibault-spec.github.io';
const DEFAULT_ORIGINS = 'https://berthillotthibault-spec.github.io';
const CHALLENGE_TTL = 5 * 60 * 1000;
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const TOKEN_AUDIENCE = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
const MAX_KEYS_PER_USER = 10;
const enc = new TextEncoder(), dec = new TextDecoder();

// --- base64url ---
export function b64urlEncode(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(text) {
  const s = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*$/.test(s)) throw new HttpError(400, 'Encodage invalide.');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const sha256 = async data => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const equalBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

// --- CBOR minimal (attestationObject et clé COSE : entiers, chaînes, tableaux, tables) ---
export function cborDecode(bytes) {
  let pos = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = info => {
    if (info < 24) return info;
    if (info === 24) return bytes[pos++];
    if (info === 25) { const v = view.getUint16(pos); pos += 2; return v; }
    if (info === 26) { const v = view.getUint32(pos); pos += 4; return v; }
    if (info === 27) { const v = Number(view.getBigUint64(pos)); pos += 8; return v; }
    throw new HttpError(400, 'CBOR non pris en charge.');
  };
  const item = () => {
    if (pos >= bytes.length) throw new HttpError(400, 'CBOR tronqué.');
    const head = bytes[pos++], major = head >> 5, info = head & 31;
    if (major === 7) { if (info === 20) return false; if (info === 21) return true; if (info === 22) return null; throw new HttpError(400, 'CBOR non pris en charge.'); }
    const n = length(info);
    if (major === 0) return n;
    if (major === 1) return -1 - n;
    if (major === 2) { if (pos + n > bytes.length) throw new HttpError(400, 'CBOR tronqué.'); const v = bytes.slice(pos, pos + n); pos += n; return v; }
    if (major === 3) { if (pos + n > bytes.length) throw new HttpError(400, 'CBOR tronqué.'); const v = dec.decode(bytes.subarray(pos, pos + n)); pos += n; return v; }
    if (major === 4) return Array.from({length: n}, item);
    if (major === 5) { const m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
    if (major === 6) return item(); // étiquette ignorée
    throw new HttpError(400, 'CBOR non pris en charge.');
  };
  const value = item();
  return {value, end: pos};
}

// authenticatorData : rpIdHash(32) | flags(1) | signCount(4) | [aaguid(16) | idLen(2) | id | clé COSE]
export function parseAuthData(data) {
  if (data.length < 37) throw new HttpError(400, 'Données d’authentificateur trop courtes.');
  const flags = data[32], signCount = new DataView(data.buffer, data.byteOffset + 33, 4).getUint32(0);
  const out = {rpIdHash: data.slice(0, 32), flags, up: Boolean(flags & 1), uv: Boolean(flags & 4), signCount};
  if (flags & 0x40) {
    const idLen = (data[53] << 8) | data[54];
    out.credentialId = data.slice(55, 55 + idLen);
    const cose = data.subarray(55 + idLen);
    out.cose = cborDecode(cose).value;
  }
  return out;
}

// Clé COSE -> JWK importable par WebCrypto (ES256 / RS256 seulement, ce que demande l'appli).
export function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw new HttpError(400, 'Clé publique illisible.');
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) return {alg: -7, jwk: {kty: 'EC', crv: 'P-256', x: b64urlEncode(cose.get(-2)), y: b64urlEncode(cose.get(-3)), ext: true}};
  if (kty === 3 && alg === -257) return {alg: -257, jwk: {kty: 'RSA', n: b64urlEncode(cose.get(-1)), e: b64urlEncode(cose.get(-2)), alg: 'RS256', ext: true}};
  throw new HttpError(400, 'Type de clé non pris en charge.');
}

// Signature ECDSA WebAuthn (DER) -> r|s brut de 64 octets attendu par WebCrypto.
export function derToRaw(der) {
  if (der[0] !== 0x30) throw new HttpError(400, 'Signature illisible.');
  let p = 2; if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const part = () => {
    if (der[p] !== 0x02) throw new HttpError(400, 'Signature illisible.');
    const len = der[p + 1]; let v = der.slice(p + 2, p + 2 + len); p += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new HttpError(400, 'Signature illisible.');
    return concat(new Uint8Array(32 - v.length), v);
  };
  return concat(part(), part());
}

export async function verifySignature({alg, jwk}, authData, clientDataJSON, signature) {
  const signed = concat(authData, await sha256(clientDataJSON));
  if (alg === -7) {
    const key = await crypto.subtle.importKey('jwk', jwk, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
    return crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, derToRaw(signature), signed);
  }
  if (alg === -257) {
    const key = await crypto.subtle.importKey('jwk', jwk, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
  }
  return false;
}

// --- Défis sans état : nonce | échéance | HMAC(nature, uid). Pas d'écriture KV par tentative. ---
async function hmacKey(env) {
  const account = serviceAccount(env);
  const seed = await sha256(enc.encode(`parcelles-passkeys:${account.private_key}`));
  return crypto.subtle.importKey('raw', seed, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}
export async function makeChallenge(env, kind, uid = '', now = Date.now()) {
  const body = new Uint8Array(24); crypto.getRandomValues(body.subarray(0, 16));
  new DataView(body.buffer).setFloat64(16, now + CHALLENGE_TTL);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), concat(body, enc.encode(`|${kind}|${uid}`))));
  return b64urlEncode(concat(body, mac));
}
export async function checkChallenge(env, challenge, kind, uid = '', now = Date.now()) {
  const raw = b64urlDecode(challenge);
  if (raw.length !== 56) return false;
  const body = raw.subarray(0, 24), mac = raw.subarray(24);
  if (new DataView(body.buffer, body.byteOffset, 24).getFloat64(16) < now) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(env), mac, concat(body, enc.encode(`|${kind}|${uid}`)));
}

// --- Firebase : compte de service, jeton d'identification, jeton personnalisé ---
export function serviceAccount(env) {
  try { const a = typeof env.FIREBASE_SERVICE_ACCOUNT === 'string' ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) : env.FIREBASE_SERVICE_ACCOUNT; if (a?.client_email && a?.private_key) return a; } catch { /* plus bas */ }
  throw new HttpError(503, 'Clés d’accès non configurées sur le serveur.');
}
const projectId = env => env.FIREBASE_PROJECT_ID || serviceAccount(env).project_id;
function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  return {header: JSON.parse(dec.decode(b64urlDecode(parts[0]))), payload: JSON.parse(dec.decode(b64urlDecode(parts[1]))), signed: enc.encode(`${parts[0]}.${parts[1]}`), signature: b64urlDecode(parts[2])};
}
let jwksCache = {at: 0, keys: []};
async function googleKeys(fetchImpl = fetch, now = Date.now()) {
  if (now - jwksCache.at < 3600000 && jwksCache.keys.length) return jwksCache.keys;
  const res = await fetchImpl(GOOGLE_JWKS);
  if (!res.ok) throw new HttpError(502, 'Vérification Google indisponible.');
  jwksCache = {at: now, keys: (await res.json()).keys || []};
  return jwksCache.keys;
}
export async function verifyIdToken(env, idToken, {fetchImpl = fetch, now = Date.now(), allowField = false} = {}) {
  let jwt; try { jwt = decodeJwt(idToken); } catch (e) { throw e instanceof HttpError ? e : new HttpError(401, 'Session expirée : reconnectez-vous.'); }
  const {header, payload} = jwt, project = projectId(env), sec = now / 1000;
  if (header.alg !== 'RS256') throw new HttpError(401, 'Session invalide.');
  const jwk = (env.__testKeys || await googleKeys(fetchImpl, now)).find(k => k.kid === header.kid);
  if (!jwk) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  const key = await crypto.subtle.importKey('jwk', {...jwk, ext: true}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, jwt.signature, jwt.signed)) throw new HttpError(401, 'Session invalide.');
  if (payload.aud !== project || payload.iss !== `https://securetoken.google.com/${project}` || !payload.sub || payload.exp < sec || payload.iat > sec + 300) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  // 10.62 : une session terrain (uid field_…) n'accède à aucune route de compte, de clé, de push ni d'administration.
  if (!allowField && isFieldUid(payload.sub)) throw new HttpError(403, 'Cette action n’est pas ouverte aux accès terrain.');
  return {uid: payload.sub, email: payload.email || '', field: isFieldUid(payload.sub)};
}
function pemToPkcs8(pem) { return b64urlDecode(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')); }
export async function customToken(env, uid, now = Date.now(), claims = {passkey: true}) {
  const account = serviceAccount(env), iat = Math.floor(now / 1000);
  const head = b64urlEncode(enc.encode(JSON.stringify({alg: 'RS256', typ: 'JWT'})));
  const body = b64urlEncode(enc.encode(JSON.stringify({iss: account.client_email, sub: account.client_email, aud: TOKEN_AUDIENCE, iat, exp: iat + 3600, uid, claims})));
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(account.private_key), {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64urlEncode(sig)}`;
}

// --- Vérifications WebAuthn communes ---
const rpId = env => env.RP_ID || DEFAULT_RP_ID;
const origins = env => String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(x => x.trim()).filter(Boolean);
async function checkClientData(env, clientDataJSON, type, kind, uid) {
  let data; try { data = JSON.parse(dec.decode(clientDataJSON)); } catch { throw new HttpError(400, 'Réponse de l’appareil illisible.'); }
  if (data.type !== type) throw new HttpError(400, 'Réponse de l’appareil inattendue.');
  if (!origins(env).includes(data.origin)) throw new HttpError(403, 'Origine non autorisée.');
  if (!await checkChallenge(env, data.challenge, kind, uid)) throw new HttpError(400, 'Délai dépassé : recommencez.');
}
async function checkAuthData(env, auth) {
  if (!equalBytes(auth.rpIdHash, await sha256(enc.encode(rpId(env))))) throw new HttpError(400, 'Clé créée pour un autre site.');
  if (!auth.up || !auth.uv) throw new HttpError(400, 'Vérification de l’utilisateur requise (Face ID, empreinte ou code de l’appareil).');
}

// --- Stockage KV : cred:<id> -> {uid, alg, jwk, signCount, name, createdAt, lastUsedAt} ; user:<uid> -> [id…] ---
const kvGet = async (env, key) => { const v = await env.PASSKEYS.get(key); return v ? JSON.parse(v) : null; };
const kvPut = (env, key, value) => env.PASSKEYS.put(key, JSON.stringify(value));
const cleanName = name => String(name || 'Appareil').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || 'Appareil';

export async function registerOptions(env, {idToken}) {
  const user = await verifyIdToken(env, idToken);
  const ids = await kvGet(env, `user:${user.uid}`) || [];
  return {challenge: await makeChallenge(env, 'register', user.uid), rp: {id: rpId(env), name: 'Parcelles'},
    user: {id: b64urlEncode(enc.encode(user.uid)), name: user.email || 'Compte Parcelles', displayName: user.email || 'Compte Parcelles'},
    excludeCredentials: ids.map(id => ({type: 'public-key', id})), timeout: 60000};
}
export async function registerVerify(env, {idToken, credential, name}) {
  const user = await verifyIdToken(env, idToken);
  const clientDataJSON = b64urlDecode(credential?.clientDataJSON);
  await checkClientData(env, clientDataJSON, 'webauthn.create', 'register', user.uid);
  const att = cborDecode(b64urlDecode(credential?.attestationObject)).value;
  const authData = att instanceof Map ? att.get('authData') : null;
  if (!(authData instanceof Uint8Array)) throw new HttpError(400, 'Attestation illisible.');
  const auth = parseAuthData(authData);
  await checkAuthData(env, auth);
  if (!auth.credentialId || !auth.cose) throw new HttpError(400, 'Clé absente de la réponse.');
  const id = b64urlEncode(auth.credentialId);
  if (credential.id && credential.id !== id) throw new HttpError(400, 'Identifiant de clé incohérent.');
  const key = coseToJwk(auth.cose);
  const ids = await kvGet(env, `user:${user.uid}`) || [];
  if (ids.length >= MAX_KEYS_PER_USER && !ids.includes(id)) throw new HttpError(409, `Limite de ${MAX_KEYS_PER_USER} clés atteinte : supprimez-en une.`);
  const existing = await kvGet(env, `cred:${id}`);
  if (existing && existing.uid !== user.uid) throw new HttpError(409, 'Cette clé appartient déjà à un autre compte.');
  const now = Date.now();
  await kvPut(env, `cred:${id}`, {uid: user.uid, ...key, signCount: auth.signCount, name: cleanName(name), createdAt: existing?.createdAt || now, lastUsedAt: 0});
  if (!ids.includes(id)) await kvPut(env, `user:${user.uid}`, [...ids, id]);
  return {ok: true, id};
}
export async function loginOptions(env) {
  return {challenge: await makeChallenge(env, 'login'), rpId: rpId(env), timeout: 60000};
}
export async function loginVerify(env, {credential}) {
  const id = String(credential?.id || '');
  const record = id && await kvGet(env, `cred:${id}`);
  if (!record) throw new HttpError(404, 'Clé inconnue : elle a peut-être été supprimée. Connectez-vous autrement puis ajoutez-la de nouveau.');
  const clientDataJSON = b64urlDecode(credential.clientDataJSON), authData = b64urlDecode(credential.authenticatorData);
  await checkClientData(env, clientDataJSON, 'webauthn.get', 'login', '');
  const auth = parseAuthData(authData);
  await checkAuthData(env, auth);
  if (credential.userHandle && dec.decode(b64urlDecode(credential.userHandle)) !== record.uid) throw new HttpError(401, 'Clé non reconnue.');
  if (!await verifySignature(record, authData, clientDataJSON, b64urlDecode(credential.signature))) throw new HttpError(401, 'Signature refusée.');
  // Compteur : 0 pour les clés synchronisées (iCloud, Google) ; s'il existe, il doit augmenter (clé clonée sinon).
  if ((auth.signCount || record.signCount) && auth.signCount <= record.signCount) throw new HttpError(401, 'Clé refusée (compteur incohérent).');
  await kvPut(env, `cred:${id}`, {...record, signCount: auth.signCount, lastUsedAt: Date.now()});
  return {token: await customToken(env, record.uid)};
}
export async function listCredentials(env, {idToken}) {
  const user = await verifyIdToken(env, idToken);
  const ids = await kvGet(env, `user:${user.uid}`) || [];
  const items = (await Promise.all(ids.map(async id => { const r = await kvGet(env, `cred:${id}`); return r && {id, name: r.name, createdAt: r.createdAt, lastUsedAt: r.lastUsedAt}; }))).filter(Boolean);
  return {items};
}
export async function deleteCredential(env, {idToken, id}) {
  const user = await verifyIdToken(env, idToken);
  const record = await kvGet(env, `cred:${id}`);
  if (record && record.uid !== user.uid) throw new HttpError(403, 'Cette clé n’appartient pas à ce compte.');
  if (record) await env.PASSKEYS.delete(`cred:${id}`);
  const ids = await kvGet(env, `user:${user.uid}`) || [];
  await kvPut(env, `user:${user.uid}`, ids.filter(x => x !== id));
  return {ok: true};
}


// --- Web Push (10.55) : demandes des clients d'une ETA ---
const PUSH_ROLES = ['owner', 'manager', 'editor'];
const MAX_PUSH_SUBS = 30;
const NOTIFY_WINDOW = 10 * 60 * 1000;
const accessCache = new Map();
const DATASTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';
// 10.58.2 : contrôle des comptes (suppression, suspension) : Firestore, comptes Firebase Auth et fichiers Storage.
const ADMIN_SCOPES = `${DATASTORE_SCOPE} https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/devstorage.full_control`;
// Jeton OAuth du compte de service (Firestore en administrateur ; autres portées pour le contrôle des comptes), gardé 50 min.
export async function googleAccessToken(env, {fetchImpl = fetch, now = Date.now(), scope = DATASTORE_SCOPE} = {}) {
  if (env.__accessToken) return env.__accessToken;
  const cached = accessCache.get(scope);
  if (cached && now - cached.at < 50 * 60000) return cached.token;
  const account = serviceAccount(env), iat = Math.floor(now / 1000);
  const head = b64urlEncode(enc.encode(JSON.stringify({alg: 'RS256', typ: 'JWT'})));
  const body = b64urlEncode(enc.encode(JSON.stringify({iss: account.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600})));
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(account.private_key), {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`)));
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${head}.${body}.${b64urlEncode(sig)}`});
  if (!res.ok) throw new HttpError(502, 'Accès Firestore indisponible.');
  const token = (await res.json()).access_token;
  accessCache.set(scope, {at: now, token});
  return token;
}
const restValue = v => !v || typeof v !== 'object' ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue)
  : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? Date.parse(v.timestampValue)
    : 'arrayValue' in v ? (v.arrayValue.values || []).map(restValue)
      : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, restValue(x)])) : null;
export async function firestoreDoc(env, path, {fetchImpl = fetch} = {}) {
  const res = await fetchImpl(`https://firestore.googleapis.com/v1/projects/${projectId(env)}/databases/(default)/documents/${path}`,
    {headers: {authorization: `Bearer ${await googleAccessToken(env, {fetchImpl})}`}});
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(502, 'Lecture Firestore impossible.');
  return Object.fromEntries(Object.entries((await res.json()).fields || {}).map(([k, v]) => [k, restValue(v)]));
}
const validWorkspace = id => /^[A-Za-z0-9_-]{1,128}$/.test(String(id || ''));
async function pushMember(env, {idToken, workspaceId}, opts) {
  if (!validWorkspace(workspaceId)) throw new HttpError(400, 'Exploitation inconnue.');
  const user = await verifyIdToken(env, idToken, opts);
  const member = await firestoreDoc(env, `workspaces/${workspaceId}/members/${user.uid}`, opts);
  if (!member || !PUSH_ROLES.includes(member.role) || (member.memberExpiresAt && member.memberExpiresAt < Date.now())) throw new HttpError(403, 'Votre rôle ne reçoit pas les demandes des clients.');
  return user;
}
function cleanSubscription(sub) {
  const endpoint = String(sub?.endpoint || ''), p256dh = String(sub?.keys?.p256dh || ''), auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\/[^\s]{8,800}$/.test(endpoint) || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) throw new HttpError(400, 'Abonnement invalide.');
  return {endpoint, keys: {p256dh, auth}};
}
export async function pushSubscribe(env, body, opts = {}) {
  const user = await pushMember(env, body, opts), sub = cleanSubscription(body.subscription), key = `push:ws:${body.workspaceId}`;
  const list = (await kvGet(env, key) || []).filter(x => x.endpoint !== sub.endpoint);
  await kvPut(env, key, [{...sub, uid: user.uid, at: Date.now()}, ...list].slice(0, MAX_PUSH_SUBS));
  return {ok: true};
}
export async function pushUnsubscribe(env, body, opts = {}) {
  const user = await verifyIdToken(env, body.idToken, opts), key = `push:ws:${body.workspaceId}`;
  if (!validWorkspace(body.workspaceId)) throw new HttpError(400, 'Exploitation inconnue.');
  const list = await kvGet(env, key) || [];
  await kvPut(env, key, list.filter(x => !(x.endpoint === body.endpoint && x.uid === user.uid)));
  return {ok: true};
}
// --- 10.61 : notifications de l'équipe ---
const TEAM_SENDERS = ['owner', 'manager', 'editor', 'operator'];
async function activeMember(env, workspaceId, uid, opts) {
  const member = await firestoreDoc(env, `workspaces/${workspaceId}/members/${uid}`, opts);
  return member && !(member.memberExpiresAt && member.memberExpiresAt < Date.now()) ? member : null;
}
async function teamMember(env, {idToken, workspaceId}, opts) {
  if (!validWorkspace(workspaceId)) throw new HttpError(400, 'Exploitation inconnue.');
  const user = await verifyIdToken(env, idToken, opts), member = await activeMember(env, workspaceId, user.uid, opts);
  if (!member) throw new HttpError(403, 'Vous ne faites plus partie de cette exploitation.');
  return {user, member};
}
export async function teamSubscribe(env, body, opts = {}) {
  const {user} = await teamMember(env, body, opts), sub = cleanSubscription(body.subscription), key = `push:team:${body.workspaceId}`;
  const list = (await kvGet(env, key) || []).filter(x => x.endpoint !== sub.endpoint);
  await kvPut(env, key, [{...sub, uid: user.uid, at: Date.now()}, ...list].slice(0, MAX_PUSH_SUBS * 2));
  return {ok: true};
}
export async function teamUnsubscribe(env, body, opts = {}) {
  const user = await verifyIdToken(env, body.idToken, opts), key = `push:team:${body.workspaceId}`;
  if (!validWorkspace(body.workspaceId)) throw new HttpError(400, 'Exploitation inconnue.');
  await kvPut(env, key, (await kvGet(env, key) || []).filter(x => !(x.endpoint === body.endpoint && x.uid === user.uid)));
  return {ok: true};
}
// L'expéditeur et le destinataire sont relus dans les membres de l'exploitation ; le même événement n'est annoncé
// qu'une fois par dix minutes. Sans destinataire (travail confié par un compte inconnu), le propriétaire est prévenu.
export async function teamNotify(env, body, opts = {}) {
  const {user, member} = await teamMember(env, body, opts), {workspaceId, kind, itemId} = body;
  if (!TEAM_SENDERS.includes(member.role)) throw new HttpError(403, 'Votre rôle ne confie pas de travaux.');
  if (!['assigned', 'done'].includes(kind) || !/^(interventions|tasks):[^\s<>"'`]{1,200}$/.test(String(itemId || ''))) throw new HttpError(400, 'Notification inconnue.');
  if (body.to && !/^[A-Za-z0-9_-]{1,128}$/.test(String(body.to))) throw new HttpError(400, 'Destinataire inconnu.');
  if (!body.to && kind === 'assigned') throw new HttpError(400, 'Destinataire inconnu.');
  const to = body.to || (await firestoreDoc(env, `workspaces/${workspaceId}`, opts))?.ownerUid || '';
  if (!to || to === user.uid) return {ok: true, sent: 0};
  if (!await activeMember(env, workspaceId, to, opts)) throw new HttpError(404, 'Cette personne ne fait plus partie de l’exploitation.');
  const sentKey = `push:sent:team:${workspaceId}:${kind}:${to}:${itemId}`.slice(0, 480);
  if (await env.PASSKEYS.get(sentKey)) return {ok: true, sent: 0};
  await env.PASSKEYS.put(sentKey, '1', {expirationTtl: 600});
  return broadcast(env, `push:team:${workspaceId}`, {title: shortText(body.title, 100) || 'Parcelles', body: shortText(body.body, 180), tag: `equipe-${itemId}`.slice(0, 120),
    url: './index.html#work'}, {...opts, only: to});
}
// Chiffrement aes128gcm (RFC 8291) pour une souscription {keys: {p256dh, auth}}.
export async function encryptPush(sub, payload, {salt = crypto.getRandomValues(new Uint8Array(16)), serverKeys = null} = {}) {
  const uaPublic = b64urlDecode(sub.keys.p256dh), authSecret = b64urlDecode(sub.keys.auth);
  const server = serverKeys || await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', server.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: uaKey}, server.privateKey, 256));
  const hkdf = async (saltBytes, ikm, info, bytes) => new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info},
    await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, key, concat(enc.encode(payload), new Uint8Array([2]))));
  const header = new Uint8Array(21); header.set(salt); new DataView(header.buffer).setUint32(16, 4096); header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}
export async function vapidHeader(env, endpoint, now = Date.now()) {
  const jwk = typeof env.VAPID_PRIVATE_JWK === 'string' ? JSON.parse(env.VAPID_PRIVATE_JWK) : env.VAPID_PRIVATE_JWK;
  if (!jwk?.d || !env.VAPID_PUBLIC) throw new HttpError(503, 'Notifications non configurées sur le serveur.');
  const head = b64urlEncode(enc.encode(JSON.stringify({typ: 'JWT', alg: 'ES256'})));
  const body = b64urlEncode(enc.encode(JSON.stringify({aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'https://berthillotthibault-spec.github.io/Parcelles/'})));
  const key = await crypto.subtle.importKey('jwk', {...jwk, ext: true}, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, enc.encode(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64urlEncode(sig)}, k=${env.VAPID_PUBLIC}`;
}
export async function sendPush(env, sub, message, {fetchImpl = fetch} = {}) {
  const res = await fetchImpl(sub.endpoint, {method: 'POST', body: await encryptPush(sub, JSON.stringify(message)),
    headers: {authorization: await vapidHeader(env, sub.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high', topic: String(message.tag || 'demande').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)}});
  return res.status;
}
const shortText = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
export async function pushNotify(env, {workspaceId, requestId}, opts = {}) {
  if (!validWorkspace(workspaceId) || !/^[A-Za-z0-9]{20,24}$/.test(String(requestId || ''))) throw new HttpError(400, 'Demande inconnue.');
  const sentKey = `push:sent:${requestId}`;
  if (await env.PASSKEYS.get(sentKey)) return {ok: true, sent: 0};
  const r = await firestoreDoc(env, `workspaces/${workspaceId}/clientRequests/${requestId}`, opts);
  const now = opts.now || Date.now();
  if (!r || r.status !== 'nouvelle' || !(r.createdAt > now - NOTIFY_WINDOW)) throw new HttpError(404, 'Demande inconnue.');
  await env.PASSKEYS.put(sentKey, '1', {expirationTtl: 86400});
  const where = [...(r.parcelNames || []), r.place].filter(Boolean).join(', ');
  return broadcast(env, `push:ws:${workspaceId}`, {title: `${r.urgent ? 'Urgent · ' : ''}Demande de ${shortText(r.clientName, 80)}`, body: shortText([r.work, where].filter(Boolean).join(' · '), 160),
    tag: `demande-${requestId}`, url: './index.html#demandes'}, opts);
}
// Envoi à tous les abonnés d'une liste ; abonnements périmés (404, 410) retirés.
async function broadcast(env, key, message, opts = {}) {
  const list = await kvGet(env, key) || [];
  let sent = 0; const gone = new Set();
  await Promise.all(list.filter(sub => !opts.only || sub.uid === opts.only).map(async sub => {
    try { const status = await sendPush(env, sub, message, opts); if (status === 404 || status === 410) gone.add(sub.endpoint); else if (status < 300) sent++; }
    catch { /* service de notification injoignable : les autres abonnés passent */ }
  }));
  if (gone.size) await kvPut(env, key, list.filter(x => !gone.has(x.endpoint)));
  return {ok: true, sent};
}

// 10.57.1 : le gérant (document admins/{uid}) est prévenu de chaque nouveau message au support (admin.html, admin-sw.js).
const ADMIN_KEY = 'push:admin';
const SUPPORT_TOPICS = {question: 'Question', probleme: 'Un problème', idee: 'Une idée', compte: 'Mon compte', abonnement: 'Mon abonnement', autre: 'Autre'};
async function adminUser(env, idToken, opts) {
  const user = await verifyIdToken(env, idToken, opts);
  if (!await firestoreDoc(env, `admins/${user.uid}`, opts)) throw new HttpError(403, 'Accès réservé au gérant.');
  return user;
}
export async function adminSubscribe(env, body, opts = {}) {
  const user = await adminUser(env, body.idToken, opts), sub = cleanSubscription(body.subscription);
  const list = (await kvGet(env, ADMIN_KEY) || []).filter(x => x.endpoint !== sub.endpoint);
  await kvPut(env, ADMIN_KEY, [{...sub, uid: user.uid, at: Date.now()}, ...list].slice(0, MAX_PUSH_SUBS));
  return {ok: true};
}
export async function adminUnsubscribe(env, body, opts = {}) {
  const user = await verifyIdToken(env, body.idToken, opts);
  const list = await kvGet(env, ADMIN_KEY) || [];
  await kvPut(env, ADMIN_KEY, list.filter(x => !(x.endpoint === body.endpoint && x.uid === user.uid)));
  return {ok: true};
}
// Appelé par l'appli après l'envoi d'un message : relu dans Firestore (nouveau, de moins de 10 minutes), annoncé une fois.
// 10.57.2 : avec entryId, relance de l'auteur dans la conversation (thread/{entryId}, écrite par lui, récente).
export async function supportNotify(env, {messageId, entryId}, opts = {}) {
  const id = /^[A-Za-z0-9]{20,24}$/;
  if (!id.test(String(messageId || '')) || (entryId !== undefined && !id.test(String(entryId)))) throw new HttpError(400, 'Message inconnu.');
  const sentKey = `push:sent:support:${entryId || messageId}`;
  if (await env.PASSKEYS.get(sentKey)) return {ok: true, sent: 0};
  const m = await firestoreDoc(env, `supportMessages/${messageId}`, opts);
  const now = opts.now || Date.now();
  if (!m || m.status !== 'nouveau') throw new HttpError(404, 'Message inconnu.');
  let body = m.body, title = `Support · ${SUPPORT_TOPICS[m.topic] || 'Message'}`;
  if (entryId) {
    const e = await firestoreDoc(env, `supportMessages/${messageId}/thread/${entryId}`, opts);
    if (!e || e.by !== 'user' || e.uid !== m.uid || !(e.createdAt > now - NOTIFY_WINDOW)) throw new HttpError(404, 'Message inconnu.');
    body = e.body; title = `Support · relance (${(SUPPORT_TOPICS[m.topic] || 'message').toLowerCase()})`;
  } else if (!(m.createdAt > now - NOTIFY_WINDOW)) throw new HttpError(404, 'Message inconnu.');
  await env.PASSKEYS.put(sentKey, '1', {expirationTtl: 86400});
  return broadcast(env, ADMIN_KEY, {title, body: shortText(body, 160), tag: `support-${messageId}`, url: './admin.html#support'}, opts);
}

// ——— 10.58.2 : contrôle des comptes par le gérant (admins/{uid} vérifié à chaque appel) ———
// Aperçu, suppression complète (RGPD), suspension et déconnexion partout. Le compte de service doit pouvoir gérer
// Firebase Auth et Storage (rôle « Firebase Admin SDK Administrator Service Agent », par défaut sur firebase-adminsdk).
const FS = env => `https://firestore.googleapis.com/v1/projects/${projectId(env)}/databases/(default)/documents`;
const IDT = env => `https://identitytoolkit.googleapis.com/v1/projects/${projectId(env)}`;
const bucket = env => env.STORAGE_BUCKET || `${projectId(env)}.firebasestorage.app`;
const restOut = v => v === null ? {nullValue: null} : typeof v === 'string' ? {stringValue: v} : typeof v === 'boolean' ? {booleanValue: v}
  : Number.isInteger(v) ? {integerValue: String(v)} : {doubleValue: v};
const docFields = d => Object.fromEntries(Object.entries(d?.fields || {}).map(([k, v]) => [k, restValue(v)]));
const relPath = name => String(name).split('/documents/')[1];
async function gfetch(env, url, init = {}, opts = {}) {
  const token = await googleAccessToken(env, {fetchImpl: opts.fetchImpl, scope: ADMIN_SCOPES});
  return (opts.fetchImpl || fetch)(url, {...init, headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {})}});
}
async function gjson(env, url, init, opts, what) {
  const res = await gfetch(env, url, init, opts);
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(502, `${what} impossible (${res.status}).`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}
/** Requête Firestore simple : un champ égal à une valeur, dans une collection (ou toutes celles de ce nom). */
async function runQuery(env, {collection, allDescendants = false, field, value}, opts) {
  const body = {structuredQuery: {from: [{collectionId: collection, allDescendants}], where: {fieldFilter: {field: {fieldPath: field}, op: 'EQUAL', value: restOut(value)}}, limit: 1000}};
  const out = await gjson(env, `${FS(env)}:runQuery`, {method: 'POST', body: JSON.stringify(body)}, opts, 'Recherche Firestore');
  return (out || []).filter(r => r.document).map(r => ({path: relPath(r.document.name), ...docFields(r.document)}));
}
/** Chemins des documents d'une collection, toutes pages. */
async function listDocs(env, path, opts) {
  const out = [];
  let token = '';
  do {
    const page = await gjson(env, `${FS(env)}/${path}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`, {}, opts, 'Lecture Firestore');
    for (const d of page?.documents || []) out.push(relPath(d.name));
    token = page?.nextPageToken || '';
  } while (token);
  return out;
}
async function deletePaths(env, paths, opts) {
  for (let i = 0; i < paths.length; i += 400) {
    const writes = paths.slice(i, i + 400).map(p => ({delete: `projects/${projectId(env)}/databases/(default)/documents/${p}`}));
    await gjson(env, `${FS(env)}:commit`, {method: 'POST', body: JSON.stringify({writes})}, opts, 'Suppression Firestore');
  }
  return paths.length;
}
async function deletePrefix(env, prefix, opts) {
  const base = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket(env))}/o`;
  let n = 0, token = '';
  do {
    const page = await gjson(env, `${base}?prefix=${encodeURIComponent(prefix)}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`, {}, opts, 'Lecture Storage');
    for (const o of page?.items || []) {
      const res = await gfetch(env, `${base}/${encodeURIComponent(o.name)}`, {method: 'DELETE'}, opts);
      if (res.ok || res.status === 404) n++;
    }
    token = page?.nextPageToken || '';
  } while (token);
  return n;
}
async function authUser(env, uid, opts) {
  const out = await gjson(env, `${IDT(env)}/accounts:lookup`, {method: 'POST', body: JSON.stringify({localId: [uid]})}, opts, 'Lecture du compte');
  return out?.users?.[0] || null;
}
async function logAdmin(env, by, action, target, label, detail, opts) {
  const id = [...crypto.getRandomValues(new Uint8Array(20))].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
  const fields = {by, action, target, label: String(label || '').slice(0, 200), detail: String(detail || '').slice(0, 1000)};
  await gjson(env, `${FS(env)}:commit`, {method: 'POST', body: JSON.stringify({writes: [{
    update: {name: `projects/${projectId(env)}/databases/(default)/documents/adminLog/${id}`, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, restOut(v)]))},
    updateTransforms: [{fieldPath: 'at', setToServerValue: 'REQUEST_TIME'}]}]})}, opts, 'Journal');
}
const validUid = uid => /^[A-Za-z0-9_-]{1,128}$/.test(String(uid || ''));
async function controlTarget(env, body, opts) {
  const admin = await adminUser(env, body.idToken, opts);
  if (!validUid(body.uid)) throw new HttpError(400, 'Compte inconnu.');
  if (body.uid === admin.uid) throw new HttpError(400, 'Vous ne pouvez pas agir ici sur votre propre compte.');
  if (await firestoreDoc(env, `admins/${body.uid}`, opts)) throw new HttpError(403, 'Compte gérant : retirez-le d’abord de admins dans la console Firebase.');
  return {admin, user: await authUser(env, body.uid, opts)};
}
const tail = path => String(path).split('/').pop();
/** Ce qui appartient au compte : exploitations possédées (et leurs autres membres), appartenances, messages, clés d'accès. */
async function accountFootprint(env, uid, opts) {
  const owned = [];
  for (const w of await runQuery(env, {collection: 'workspaces', field: 'ownerUid', value: uid}, opts)) {
    const members = await listDocs(env, `workspaces/${tail(w.path)}/members`, opts);
    owned.push({id: tail(w.path), name: w.name || '', others: members.filter(p => tail(p) !== uid).length});
  }
  const links = (await listDocs(env, `users/${uid}/workspaces`, opts)).map(tail);
  const memberOf = [];
  for (const id of links.filter(link => !owned.some(w => w.id === link))) {
    const m = await firestoreDoc(env, `workspaces/${id}/members/${uid}`, opts);
    if (m) memberOf.push({id, name: (await firestoreDoc(env, `workspaces/${id}`, opts))?.name || '', role: m.role || ''});
  }
  const messages = (await runQuery(env, {collection: 'supportMessages', field: 'uid', value: uid}, opts)).map(m => tail(m.path));
  return {owned, memberOf, links, messages, passkeys: (await kvGet(env, `user:${uid}`) || []).length};
}
export async function accountPreview(env, body, opts = {}) {
  const {user} = await controlTarget(env, body, opts);
  const f = await accountFootprint(env, body.uid, opts);
  return {ok: true, exists: Boolean(user), email: user?.email || '', disabled: Boolean(user?.disabled), owned: f.owned, memberOf: f.memberOf, messages: f.messages.length, passkeys: f.passkeys};
}
const WORKSPACE_SUBS = ['data', 'members', 'settings', 'numbers', 'devices', 'audit', 'clientRequests', 'fieldAccess', 'fieldReports'];
// 10.62 : chantiers en direct, avec leurs sous-collections (listDocs n'est pas récursif).
const SITE_SUBS = ['events', 'tickets', 'ticketPhotos', 'live'];
/** Suppression complète, reprise possible si elle s'interrompt : documents, fichiers, clés d'accès, puis compte de connexion. */
export async function accountDelete(env, body, opts = {}) {
  const {admin, user} = await controlTarget(env, body, opts);
  const uid = body.uid, expected = String(user?.email || uid).toLowerCase();
  if (String(body.confirmEmail || '').trim().toLowerCase() !== expected) throw new HttpError(400, 'Confirmation incorrecte : saisissez l’adresse exacte du compte.');
  const f = await accountFootprint(env, uid, opts), paths = [], notes = [];
  let files = 0;
  const fieldUids = [];
  for (const w of f.owned) {
    for (const sub of WORKSPACE_SUBS) paths.push(...await listDocs(env, `workspaces/${w.id}/${sub}`, opts));
    for (const site of await listDocs(env, `workspaces/${w.id}/liveSites`, opts)) {
      paths.push(site);
      for (const sub of SITE_SUBS) paths.push(...await listDocs(env, `${site}/${sub}`, opts));
    }
    for (const c of ['invites', 'clientLinks', 'publicSheets', 'fieldSecrets']) paths.push(...(await runQuery(env, {collection: c, field: 'workspaceId', value: w.id}, opts)).map(d => d.path));
    fieldUids.push(...(await runQuery(env, {collection: 'fieldSecrets', field: 'workspaceId', value: w.id}, opts)).flatMap(d => d.uids || []));
    paths.push(`supportAccess/${w.id}`, `clientTags/${w.id}`, `workspaces/${w.id}`);
    files += await deletePrefix(env, `workspaces/${w.id}/`, opts);
    await env.PASSKEYS.delete(`push:ws:${w.id}`);
    await env.PASSKEYS.delete(`push:team:${w.id}`);
  }
  for (const w of f.memberOf) paths.push(`workspaces/${w.id}/members/${uid}`);
  paths.push(...f.links.map(id => `users/${uid}/workspaces/${id}`), `users/${uid}`, `profiles/${uid}`, `supportAccess/local-${uid}`, `clientTags/local-${uid}`,
    `forumThrottle/${uid}`, `forumModerators/${uid}`);
  for (const id of f.messages) paths.push(...await listDocs(env, `supportMessages/${id}/thread`, opts), `supportNotes/${id}`, `supportMessages/${id}`);
  for (const t of await runQuery(env, {collection: 'forum', field: 'authorUid', value: uid}, opts)) {
    for (const sub of ['replies', 'votes']) paths.push(...await listDocs(env, `${t.path}/${sub}`, opts));
    paths.push(t.path);
  }
  // Réponses du forum ailleurs : requête sur toutes les collections « replies » (index de groupe parfois absent : signalé).
  try { paths.push(...(await runQuery(env, {collection: 'replies', allDescendants: true, field: 'authorUid', value: uid}, opts)).map(d => d.path)); }
  catch { notes.push('réponses du forum à supprimer à la main (index manquant)'); }
  files += await deletePrefix(env, `supportCopies/${uid}/`, opts);
  const documents = await deletePaths(env, [...new Set(paths)], opts);
  for (const fieldUid of fieldUids) await deleteAuthUser(env, fieldUid, opts).catch(() => notes.push('session terrain à supprimer à la main'));
  for (const id of await kvGet(env, `user:${uid}`) || []) await env.PASSKEYS.delete(`cred:${id}`);
  await env.PASSKEYS.delete(`user:${uid}`);
  if (user) await gjson(env, `${IDT(env)}/accounts:delete`, {method: 'POST', body: JSON.stringify({localId: uid})}, opts, 'Suppression du compte');
  await logAdmin(env, admin.uid, 'account-delete', `users/${uid}`, expected,
    [`${f.owned.length} exploitation(s)`, `${documents} document(s)`, `${files} fichier(s)`, ...notes].join(', '), opts);
  return {ok: true, documents, files, workspaces: f.owned.length, authDeleted: Boolean(user), notes};
}
export async function accountDisable(env, body, opts = {}) {
  const {admin, user} = await controlTarget(env, body, opts);
  if (!user) throw new HttpError(404, 'Compte de connexion introuvable.');
  const disabled = Boolean(body.disabled);
  await gjson(env, `${IDT(env)}/accounts:update`, {method: 'POST', body: JSON.stringify({localId: body.uid, disableUser: disabled})}, opts, 'Modification du compte');
  await logAdmin(env, admin.uid, disabled ? 'account-disable' : 'account-enable', `users/${body.uid}`, user.email || body.uid, '', opts);
  return {ok: true, disabled};
}
/** Déconnexion partout : les sessions ouvertes ne peuvent plus se renouveler (au plus 1 h pour celles en cours). */
export async function accountSignOut(env, body, opts = {}) {
  const {admin, user} = await controlTarget(env, body, opts);
  if (!user) throw new HttpError(404, 'Compte de connexion introuvable.');
  await gjson(env, `${IDT(env)}/accounts:update`, {method: 'POST', body: JSON.stringify({localId: body.uid, validSince: String(Math.floor((opts.now || Date.now()) / 1000))})}, opts, 'Modification du compte');
  await logAdmin(env, admin.uid, 'account-signout', `users/${body.uid}`, user.email || body.uid, '', opts);
  return {ok: true};
}

// --- 10.62 : accès terrain sans compte (terrain.html) et chantier en direct ---
// Le code à 6 chiffres n'est jamais stocké : fieldSecrets/{accessId} garde mac = HMAC-SHA256(clé dérivée du compte de
// service, « accessId|code »). attempts compte les comparaisons à vie (50 au plus, sans remise à zéro par succès) et
// s'incrémente AVANT la comparaison, dans la même écriture atomique : deux essais simultanés ne sont jamais plus de 50.
// Aucun compteur dans KV (quota d'écritures partagé avec la connexion par clé d'accès).
const FIELD_MAX_ATTEMPTS = 50, FIELD_MAX_SESSIONS = 20, FIELD_MAX_DAYS = 366, FIELD_PURGE_AFTER_MS = 7 * 86400000;
const SITE_STALE_MS = 48 * 3600000, SITE_PURGE_DAYS = 30, FIELD_BUDGET = 45, FIELD_IP_WINDOW = 10 * 60000, FIELD_IP_MAX = 30;
const FIELD_DENIED = 'Code ou lien incorrect.', FIELD_LOCKED = 'Trop d’essais : demandez un nouveau code.';
const FIELD_ENDED = 'Cet accès n’est plus ouvert : demandez un nouveau lien.';
const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const fieldHits = new Map();

export function isFieldUid(uid) { return String(uid || '').startsWith('field_'); }
/** Identifiant d'accès d'une session terrain (uid field_<accessId>_<20>), '' sinon. */
export function fieldAccessIdOf(uid) { const m = /^field_([A-Za-z0-9]{24})_[A-Za-z0-9]{20}$/.exec(String(uid || '')); return m ? m[1] : ''; }
/** Caractères base62 tirés sans biais : un octet à 248 ou plus (multiple de 62 à 4 près) est refusé. */
export function randomBase62(n) {
  let out = '';
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && out.length < n) out += B62[b % 62];
  return out;
}
/** Six chiffres sans biais : un entier de 32 bits au-delà de 4 294 000 000 (multiple de 10^6) est refusé. */
export function randomDigits6() {
  for (;;) { const x = crypto.getRandomValues(new Uint32Array(1))[0]; if (x < 4294000000) return String(x % 1000000).padStart(6, '0'); }
}
async function fieldKey(env) {
  const seed = await sha256(enc.encode(`parcelles-field:${serviceAccount(env).private_key}`));
  return crypto.subtle.importKey('raw', seed, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
}
export async function fieldMac(env, accessId, code) {
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await fieldKey(env), enc.encode(`${accessId}|${code}`)));
  return [...sig].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Comparaison à durée constante (les chaînes de longueurs différentes sont refusées sans sortie anticipée). */
export function sameText(a, b) {
  const x = String(a ?? ''), y = String(b ?? '');
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
/** Premier filtre, par isolat et par adresse : 30 essais par 10 minutes. Le compteur de fond est dans Firestore. */
export function fieldIpAllowed(ip, now = Date.now()) {
  const key = String(ip || 'inconnu');
  const hit = fieldHits.get(key);
  if (!hit || now - hit.at > FIELD_IP_WINDOW) { if (fieldHits.size > 5000) fieldHits.clear(); fieldHits.set(key, {at: now, n: 1}); return true; }
  hit.n++;
  return hit.n <= FIELD_IP_MAX;
}
/** Valeur Firestore (REST) : chaînes, nombres, booléens, listes, tables, dates (Date -> timestamp). */
export function fsValue(v) {
  if (v === null || v === undefined) return {nullValue: null};
  if (typeof v === 'string') return {stringValue: v};
  if (typeof v === 'boolean') return {booleanValue: v};
  if (Number.isInteger(v)) return {integerValue: String(v)};
  if (typeof v === 'number') return {doubleValue: v};
  if (Array.isArray(v)) return {arrayValue: {values: v.map(fsValue)}};
  if (v instanceof Date) return {timestampValue: v.toISOString()};
  return {mapValue: {fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsValue(x)]))}};
}
const fsFields = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fsValue(v)]));
const docName = (env, path) => `projects/${projectId(env)}/databases/(default)/documents/${path}`;
const fieldDocPath = (workspaceId, accessId) => `workspaces/${workspaceId}/fieldAccess/${accessId}`;
const validAccessId = id => /^[A-Za-z0-9]{24}$/.test(String(id || ''));
async function commitWrites(env, writes, opts, what) { return gjson(env, `${FS(env)}:commit`, {method: 'POST', body: JSON.stringify({writes})}, opts, what); }
/** Requête Firestore : filtres ET (champ, opérateur, valeur), toutes collections de ce nom si allDescendants. */
async function queryDocs(env, {collection, allDescendants = false, filters, limit = 10}, opts) {
  const conds = filters.map(([field, op, value]) => ({fieldFilter: {field: {fieldPath: field}, op, value: fsValue(value)}}));
  const where = conds.length === 1 ? conds[0] : {compositeFilter: {op: 'AND', filters: conds}};
  const out = await gjson(env, `${FS(env)}:runQuery`, {method: 'POST', body: JSON.stringify({structuredQuery: {from: [{collectionId: collection, allDescendants}], where, limit}})}, opts, 'Recherche Firestore');
  return (out || []).filter(r => r.document).map(r => ({...docFields(r.document), path: relPath(r.document.name), revision: r.document.updateTime}));
}
const BOARD_ROLES = ['owner','manager','editor'];
const memberId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const notExpired = (end,now) => Number.isSafeInteger(end) && end > now;
function validBoardInput(body) {
  return Boolean(body && typeof body.workspaceId === 'string' && validWorkspace(body.workspaceId)
    && typeof body.accessId === 'string' && validAccessId(body.accessId));
}

async function publicationApi(env,call,data,opts,{conflict,unavailable}) {
  const fetchImpl=opts.fetchImpl || fetch;
  const token=await googleAccessToken(env,{fetchImpl,scope:DATASTORE_SCOPE});
  const response=await fetchImpl(`${FS(env)}:${call}`,{method:'POST',
    headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(data)});
  if (!response.ok) {
    const err=await response.json().catch(()=>({}));
    if (err?.error?.status === 'ABORTED' || err?.error?.status === 'FAILED_PRECONDITION' || response.status===409)
      throw new HttpError(409,conflict);
    throw new HttpError(502,unavailable);
  }
  return response.json();
}

const boardApi = (env,call,data,opts) => publicationApi(env,call,data,opts,{
  conflict:'L’accès a changé. Rechargez la planche puis réessayez.', unavailable:'Publication terrain indisponible.'
});
const sheetApi = (env,call,data,opts) => publicationApi(env,call,data,opts,{
  conflict:'Le lien a changé. Vérifiez le QR avant de réessayer.', unavailable:'Publication du QR indisponible.'
});
const requestStamp = fieldPath => ({fieldPath,setToServerValue:'REQUEST_TIME'});
const sheetToken = token => typeof token === 'string' && SHEET_PAGE_TOKEN.test(token);

export async function publishSheetPage(env, body, opts = {}) {
  const {action, idToken, token, previousToken, page} = body || {};
  const allowed = action === 'rotate' ? ['action','idToken','token','previousToken','page'] : ['action','idToken','token','page'];
  if (!body || Object.keys(body).some(key=>!allowed.includes(key)) || !['create','update','rotate'].includes(action)
    || !sheetToken(token) || (action === 'rotate' && (!sheetToken(previousToken) || previousToken === token))
    || !validSheetPage(page)) throw new HttpError(400,'Fiches QR mal formées ou trop volumineuses.');
  const user=await verifyIdToken(env,idToken,opts);
  if (!memberId(user.uid)) throw new HttpError(403,'Session de publication non reconnue.');
  const workspaceName=docName(env,`workspaces/${page.workspaceId}`);
  const memberName=`${workspaceName}/members/${user.uid}`;
  const name=docName(env,`publicSheets/${token}`);
  const old=action==='rotate' ? docName(env,`publicSheets/${previousToken}`) : null;
  const documents=[workspaceName,memberName,name,...(old?[old]:[])];
  const {transaction}=await sheetApi(env,'beginTransaction',{options:{readWrite:{}}},opts);
  if (typeof transaction!=='string' || !transaction) throw new HttpError(502,'Publication du QR indisponible.');
  let committed=false;
  try {
    const rows=await sheetApi(env,'batchGet',{documents,transaction},opts);
    if (!Array.isArray(rows)) throw new HttpError(502,'Publication du QR indisponible.');
    const snapshots=new Map(rows.filter(r=>r?.found?.name).map(r=>[r.found.name,r.found]));
    const member=docFields(snapshots.get(memberName)), now=opts.now ?? Date.now();
    if (!snapshots.has(workspaceName) || !BOARD_ROLES.includes(member.role)
      || (member.memberExpiresAt != null && !notExpired(member.memberExpiresAt,now)))
      throw new HttpError(403,'Vous ne pouvez pas publier de QR dans cette exploitation.');
    const current=snapshots.get(name);
    const belongs = snapshot => {
      const row=docFields(snapshot);
      return row.active === true && row.workspaceId === page.workspaceId && row.equipmentId === page.equipmentId;
    };
    if (action === 'update' ? !belongs(current) : (current || (old && !belongs(snapshots.get(old)))))
      throw new HttpError(409,'Le lien est indisponible ou a changé. Vérifiez le QR avant de réessayer.');
    const fields=fsFields({...page,active:true,createdBy:user.uid});
    const writing = {update:{name,fields},currentDocument:{exists:action==='update'},updateTransforms:[requestStamp('updatedAt')]};
    if (action==='update') {
      // La nouvelle page remplace tous les champs publics, sauf l’identité de création.
      const {createdAt,createdBy}=current.fields;
      if (typeof createdAt?.timestampValue!=='string' || typeof createdBy?.stringValue!=='string')
        throw new HttpError(409,'Ancienne fiche incomplète. Créez un nouveau lien pour la remettre en ligne.');
      Object.assign(fields,{createdAt,createdBy});
    } else writing.updateTransforms.push(requestStamp('createdAt'));
    const writes=[writing];
    if (old) writes.push({update:{name:old,fields:fsFields({active:false})},updateMask:{fieldPaths:['active']},
      currentDocument:{exists:true},updateTransforms:[requestStamp('updatedAt')]});
    await sheetApi(env,'commit',{transaction,writes},opts);
    committed=true;
    return {ok:true,token};
  } finally {
    if (!committed) await sheetApi(env,'rollback',{transaction},opts).catch(()=>{});
  }
}

/** Une transaction lit le membre et l’accès ensemble. Une révocation ou rétrogradation
 * concurrente ne doit pas pouvoir laisser passer une écriture fondée sur d’anciens droits. */
export async function publishFieldBoard(env, body, opts = {}) {
  if (!validBoardInput(body)) throw new HttpError(400,'Accès terrain inconnu.');
  const user=await verifyIdToken(env,body.idToken,opts);
  if (!memberId(user.uid)) throw new HttpError(403,'Session de publication non reconnue.');
  if (boardErrors(body.board).length) throw new HttpError(400,'Planche mal formée ou trop volumineuse.');
  const workspace=body.workspaceId;
  const memberName=docName(env,`workspaces/${workspace}/members/${user.uid}`);
  const accessName=docName(env,fieldDocPath(workspace,body.accessId));
  const begin=await boardApi(env,'beginTransaction',{options:{readWrite:{}}},opts);
  const transaction=begin?.transaction;
  if (typeof transaction!=='string' || !transaction) throw new HttpError(502,'Publication terrain indisponible.');
  let committed=false;
  try {
    const rows=await boardApi(env,'batchGet',{documents:[memberName,accessName],transaction},opts);
    if (!Array.isArray(rows)) throw new HttpError(502,'Publication terrain indisponible.');
    const docs=new Map(rows.filter(r=>r?.found?.name).map(r=>[r.found.name,docFields(r.found)]));
    const member=docs.get(memberName), access=docs.get(accessName), now=opts.now ?? Date.now();
    if (!member || !BOARD_ROLES.includes(member.role)
      || (member.memberExpiresAt != null && !notExpired(member.memberExpiresAt,now)))
      throw new HttpError(403,'Vous ne pouvez pas publier de planche dans cette exploitation.');
    if (!access || access.active!==true || !notExpired(access.expiresAt,now)
      || !Array.isArray(access.scopes) || !access.scopes.includes('board'))
      throw new HttpError(403,'Cet accès ne permet pas de publier des travaux.');
    if (access.boardServerAt && boardSignature(access.board)===boardSignature(body.board)) return {ok:true,changed:false};
    const board={...body.board,publishedAt:now};
    await boardApi(env,'commit',{transaction,writes:[{
      update:{name:accessName,fields:fsFields({board})}, updateMask:{fieldPaths:['board']},
      updateTransforms:['boardServerAt','updatedAt'].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'})),
      currentDocument:{exists:true}
    }]},opts);
    committed=true;
    return {ok:true,changed:true};
  } finally {
    if (!committed) await boardApi(env,'rollback',{transaction},opts).catch(()=>{});
  }
}

async function publicationJson(request, max, tooLarge) {
  max += 16 * 1024;
  if (Number(request.headers.get('content-length')) > max) throw new HttpError(413,tooLarge);
  const reader=request.body?.getReader();
  if (!reader) throw new HttpError(400,'Requête illisible.');
  const chunks=[]; let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>max) { await reader.cancel(); throw new HttpError(413,tooLarge); }
      chunks.push(value);
    }
    const bytes=new Uint8Array(size);
    let offset=0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.byteLength; }
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400,'Requête illisible.');
  } finally { reader.releaseLock(); }
}

async function deleteAuthUser(env, uid, opts) {
  await gjson(env, `${IDT(env)}/accounts:delete`, {method: 'POST', body: JSON.stringify({localId: uid})}, opts, 'Suppression de la session terrain');
}
/** Compte de la session : +1 à chaque comparaison, renvoyé par la même écriture (atomique). */
async function incrementAttempts(env, accessId, opts) {
  const out = await commitWrites(env, [{transform: {document: docName(env, `fieldSecrets/${accessId}`), fieldTransforms: [{fieldPath: 'attempts', increment: {integerValue: '1'}}]},
    currentDocument: {exists: true}}], opts, 'Vérification du code');
  return Number(out?.writeResults?.[0]?.transformResults?.[0]?.integerValue ?? Infinity);
}

/** Crée l'accès (responsable ou propriétaire) : fieldSecrets + fieldAccess dans un même lot, code affiché une seule fois. */
export async function fieldCreate(env, body, opts = {}) {
  const {user, member} = await teamMember(env, body, opts);
  if (!['owner', 'manager'].includes(member.role)) throw new HttpError(403, 'Seuls le propriétaire et le responsable donnent un accès terrain.');
  const now = opts.now || Date.now(), ws = body.workspaceId;
  const label = shortText(body.label, 60);
  if (!label) throw new HttpError(400, 'Donnez un nom à cet accès.');
  const scopes = [...new Set(Array.isArray(body.scopes) ? body.scopes : [])].filter(s => ['board', 'site'].includes(s));
  if (!scopes.length) throw new HttpError(400, 'Choisissez au moins un périmètre.');
  const siteId = String(body.siteId || '');
  if (!/^[A-Za-z0-9_-]{0,80}$/.test(siteId) || (scopes.includes('site') && !siteId)) throw new HttpError(400, 'Chantier inconnu.');
  let expiresAt = Math.min(Number(body.expiresAt) || 0, now + FIELD_MAX_DAYS * 86400000);
  if (member.memberExpiresAt) expiresAt = Math.min(expiresAt, member.memberExpiresAt);
  if (!(expiresAt > now)) throw new HttpError(400, 'Date de fin invalide.');
  const accessId = randomBase62(24), code = randomDigits6();
  await commitWrites(env, [
    {update: {name: docName(env, `fieldSecrets/${accessId}`), fields: fsFields({workspaceId: ws, mac: await fieldMac(env, accessId, code), attempts: 0, sessions: 0, uids: [], expiresAt})},
      currentDocument: {exists: false}},
    {update: {name: docName(env, fieldDocPath(ws, accessId)), fields: fsFields({v: 1, label, scopes, siteId, active: true, expiresAt, board: {}, createdBy: user.uid})},
      currentDocument: {exists: false}, updateTransforms: [{fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'}, {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}]}
  ], opts, 'Création de l’accès');
  return {ok: true, accessId, code, expiresAt};
}

/** Nouveau code pour un accès encore ouvert : mac remplacé, compteur remis à zéro (les sessions déjà ouvertes restent). */
export async function fieldNewCode(env, body, opts = {}) {
  const {member} = await teamMember(env, body, opts);
  if (!['owner', 'manager'].includes(member.role)) throw new HttpError(403, 'Seuls le propriétaire et le responsable donnent un code.');
  if (!validAccessId(body.accessId)) throw new HttpError(404, 'Accès inconnu.');
  const secret = await firestoreDoc(env, `fieldSecrets/${body.accessId}`, opts);
  if (!secret || secret.workspaceId !== body.workspaceId) throw new HttpError(404, 'Accès inconnu.');
  const access = await firestoreDoc(env, fieldDocPath(body.workspaceId, body.accessId), opts);
  if (!access) throw new HttpError(404, 'Accès inconnu.');
  if (!access.active || !(access.expiresAt > (opts.now || Date.now()))) throw new HttpError(410, 'Cet accès n’est plus ouvert : créez-en un autre.');
  const code = randomDigits6();
  await commitWrites(env, [{update: {name: docName(env, `fieldSecrets/${body.accessId}`), fields: fsFields({mac: await fieldMac(env, body.accessId, code), attempts: 0})},
    updateMask: {fieldPaths: ['mac', 'attempts']}, currentDocument: {exists: true}}], opts, 'Nouveau code');
  return {ok: true, code};
}

/** Ouverture d'une session terrain avec le code. Ordre : filtre par adresse, lecture du secret, compteur (atomique),
 * comparaison, puis état de l'accès (410) et plafond de sessions. Lien inconnu et mauvais code : même réponse. */
export async function fieldJoin(env, body, opts = {}) {
  const accessId = String(body.accessId || ''), code = String(body.code || '').replace(/\s/g, '');
  if (!validAccessId(accessId) || !/^\d{6}$/.test(code)) throw new HttpError(403, FIELD_DENIED);
  const now = opts.now || Date.now();
  if (!fieldIpAllowed(opts.ip, now)) throw new HttpError(429, FIELD_LOCKED);
  const secret = await firestoreDoc(env, `fieldSecrets/${accessId}`, opts);
  if (!secret || !secret.workspaceId) throw new HttpError(403, FIELD_DENIED);
  if ((secret.attempts || 0) >= FIELD_MAX_ATTEMPTS) throw new HttpError(429, FIELD_LOCKED);
  if (await incrementAttempts(env, accessId, opts) > FIELD_MAX_ATTEMPTS) throw new HttpError(429, FIELD_LOCKED);
  if (!sameText(await fieldMac(env, accessId, code), secret.mac)) throw new HttpError(403, FIELD_DENIED);
  const access = await firestoreDoc(env, fieldDocPath(secret.workspaceId, accessId), opts);
  if (!access || !access.active || !(access.expiresAt > now)) throw new HttpError(410, FIELD_ENDED);
  if ((secret.sessions || 0) >= FIELD_MAX_SESSIONS) throw new HttpError(429, 'Trop d’appareils ouverts : demandez un nouveau code.');
  const uid = `field_${accessId}_${randomBase62(20)}`;
  const created = await commitWrites(env, [{transform: {document: docName(env, `fieldSecrets/${accessId}`), fieldTransforms: [
    {fieldPath: 'sessions', increment: {integerValue: '1'}},
    {fieldPath: 'uids', appendMissingElements: {values: [{stringValue: uid}]}}]}, currentDocument: {exists: true}}], opts, 'Ouverture de la session');
  const reserved = Number(created?.writeResults?.[0]?.transformResults?.[0]?.integerValue);
  if (!Number.isSafeInteger(reserved) || reserved < 1 || reserved > FIELD_MAX_SESSIONS)
    throw new HttpError(429, 'Trop d’appareils ouverts : demandez un nouveau code.');
  return {token: await customToken(env, uid, now, {field: true}), workspaceId: secret.workspaceId, accessId, label: access.label, expiresAt: access.expiresAt};
}

/** Arrêt immédiat : active à faux (les règles relisent l'accès), comptes de session supprimés. */
export async function fieldRevoke(env, body, opts = {}) {
  const {member} = await teamMember(env, body, opts);
  if (!['owner', 'manager'].includes(member.role)) throw new HttpError(403, 'Seuls le propriétaire et le responsable arrêtent un accès.');
  if (!validAccessId(body.accessId)) throw new HttpError(404, 'Accès inconnu.');
  const secret = await firestoreDoc(env, `fieldSecrets/${body.accessId}`, opts);
  if (!secret || secret.workspaceId !== body.workspaceId) throw new HttpError(404, 'Accès inconnu.');
  await commitWrites(env, [{update: {name: docName(env, fieldDocPath(body.workspaceId, body.accessId)), fields: fsFields({active: false})},
    updateMask: {fieldPaths: ['active']}, updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}], currentDocument: {exists: true}}], opts, 'Arrêt de l’accès');
  const uids = secret.uids || [];
  for (const uid of uids) await deleteAuthUser(env, uid, opts).catch(() => { /* purge quotidienne : nouvelle tentative */ });
  return {ok: true, sessions: uids.length};
}

/** Chantier : signalement d'une aide ou d'une benne prête, aux personnes concernées (jamais à l'auteur). */
export async function pushSite(env, body, opts = {}) {
  const ws = body.workspaceId, siteId = String(body.siteId || ''), eventId = String(body.eventId || '');
  if (!validWorkspace(ws) || !/^[A-Za-z0-9_-]{1,80}$/.test(siteId) || !/^[A-Za-z0-9_-]{6,60}$/.test(eventId)) throw new HttpError(400, 'Événement inconnu.');
  const user = await verifyIdToken(env, body.idToken, {...opts, allowField: true});
  const now = opts.now || Date.now();
  if (isFieldUid(user.uid)) {
    const accessId = fieldAccessIdOf(user.uid), access = accessId && await firestoreDoc(env, fieldDocPath(ws, accessId), opts);
    if (!access || !access.active || !(access.expiresAt > now) || !(access.scopes || []).includes('site') || access.siteId !== siteId) throw new HttpError(403, 'Cet accès ne donne pas ce chantier.');
  } else {
    const member = await activeMember(env, ws, user.uid, opts);
    if (!member || ['viewer', 'advisor'].includes(member.role)) throw new HttpError(403, 'Votre rôle ne voit pas ce chantier.');
  }
  const site = await firestoreDoc(env, `workspaces/${ws}/liveSites/${siteId}`, opts);
  if (!site || site.status !== 'open') throw new HttpError(404, 'Chantier inconnu ou clos.');
  const event = await firestoreDoc(env, `workspaces/${ws}/liveSites/${siteId}/events/${eventId}`, opts);
  if (!event || !['aide', 'benne'].includes(event.type) || !(event.createdAt > now - NOTIFY_WINDOW)) return {ok: true, sent: 0};
  const sentKey = `push:sent:site:${eventId}`;
  if (await env.PASSKEYS.get(sentKey)) return {ok: true, sent: 0};
  const posts = site.posts || {};
  const wanted = event.type === 'aide' ? [site.createdBy, ...Object.keys(posts)] : Object.keys(posts).filter(uid => posts[uid]?.post === 'benne');
  const recipients = new Set();
  for (const uid of [...new Set(wanted.filter(Boolean))].filter(uid => uid !== event.by && !isFieldUid(uid)).slice(0, 20)) {
    const member = await activeMember(env, ws, uid, opts);
    if (member && member.role !== 'advisor' && member.role !== 'viewer') recipients.add(uid);
  }
  await env.PASSKEYS.put(sentKey, '1', {expirationTtl: 600});
  const message = {title: event.type === 'aide' ? 'Chantier · aide demandée' : 'Chantier · benne prête',
    body: shortText([event.byName, event.note].filter(Boolean).join(' : '), 160), tag: `chantier-${eventId}`.slice(0, 120), url: `./#chantier-direct/${siteId}`};
  const list = await kvGet(env, `push:team:${ws}`) || [];
  let sent = 0; const gone = new Set();
  await Promise.all(list.filter(sub => recipients.has(sub.uid)).map(async sub => {
    try { const status = await sendPush(env, sub, message, opts); if (status === 404 || status === 410) gone.add(sub.endpoint); else if (status < 300) sent++; }
    catch { /* service de notification injoignable : les autres abonnés passent */ }
  }));
  if (gone.size) await kvPut(env, `push:team:${ws}`, list.filter(x => !gone.has(x.endpoint)));
  return {ok: true, sent};
}

const siteDocument = /^workspaces\/[A-Za-z0-9_-]{1,128}\/liveSites\/[A-Za-z0-9_-]{1,80}$/;
const siteRevision = site => typeof site?.revision === 'string' && Number.isFinite(Date.parse(site.revision));
// Pas de sous-collection partiellement effacée : un même commit vérifie la version observée du chantier.
// Les gros chantiers sont laissés intacts pour examen ; une clôture/réouverture concurrente annule le lot entier.
export function closedSitePurgeWrites(env, site, children, now) {
  if (!siteDocument.test(site?.path || '') || !siteRevision(site) || site.status !== 'closed'
    || !Number.isFinite(site.purgeAt) || !Number.isFinite(now) || site.purgeAt >= now
    || !Array.isArray(children) || children.length > 399) return null;
  const paths = new Set(children);
  if (paths.size !== children.length || [...paths].some(path => {
    if (typeof path !== 'string' || !path.startsWith(site.path + '/')) return true;
    const [collection,id,extra] = path.slice(site.path.length+1).split('/');
    return extra !== undefined || !SITE_SUBS.includes(collection) || !id || id === '.' || id === '..';
  })) return null;
  return [{delete:docName(env,site.path),currentDocument:{updateTime:site.revision}},
    ...[...paths].map(path=>({delete:docName(env,path)}))];
}

/** Purge quotidienne (scheduled) : arrête les chantiers ouverts depuis plus de 48 h, supprime ceux dont la date est passée
 * (sous-collections puis chantier), puis les accès terrain expirés depuis 7 jours (comptes de session compris).
 * Au plus FIELD_BUDGET sous-requêtes : le reste passe à l'exécution suivante. */
export async function fieldPurge(env, {now = Date.now(), fetchImpl = fetch} = {}) {
  const budget = {used: 0};
  const opts = {now, fetchImpl: (url, init) => {
    if (budget.used >= FIELD_BUDGET) throw new HttpError(503, 'Budget de lecture atteint, reprise à la prochaine exécution.');
    budget.used++;
    return fetchImpl(url, init);
  }};
  const stats = {stopped: 0, sitesPurged: 0, sitesDeferred: 0, accessPurged: 0};
  for (const site of await queryDocs(env, {collection: 'liveSites', allDescendants: true, filters: [['status', 'EQUAL', 'open'], ['updatedAt', 'LESS_THAN', new Date(now - SITE_STALE_MS)]], limit: 10}, opts)) {
    if (budget.used >= FIELD_BUDGET - 4) break;
    if (!siteDocument.test(site.path || '') || site.status !== 'open' || !siteRevision(site)) continue;
    try {
      await commitWrites(env, [
        {update: {name: docName(env, site.path), fields: fsFields({status: 'closed', purgeAt: new Date(now + SITE_PURGE_DAYS * 86400000)})}, updateMask: {fieldPaths: ['status', 'purgeAt']},
          updateTransforms: [{fieldPath: 'closedAt', setToServerValue: 'REQUEST_TIME'}, {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}], currentDocument: {updateTime:site.revision}},
        {delete: docName(env, `${site.path}/live/positions`)}], opts, 'Fermeture du chantier');
      stats.stopped++;
    } catch { stats.sitesDeferred++; }
  }
  for (const site of await queryDocs(env, {collection: 'liveSites', allDescendants: true, filters: [['purgeAt', 'LESS_THAN', new Date(now)]], limit: 5}, opts)) {
    if (budget.used >= FIELD_BUDGET - 12) break;
    if (!siteDocument.test(site.path || '') || site.status !== 'closed' || !siteRevision(site)) continue;
    try {
      const paths = [];
      for (const sub of SITE_SUBS) {
        paths.push(...await listDocs(env, `${site.path}/${sub}`, opts));
        if (paths.length > 399) break;
      }
      const writes=closedSitePurgeWrites(env,site,paths,now);
      if (!writes) { stats.sitesDeferred++; continue; }
      await commitWrites(env,writes,opts,'Suppression atomique du chantier');
      stats.sitesPurged++;
    } catch { stats.sitesDeferred++; }
  }
  for (const secret of await queryDocs(env, {collection: 'fieldSecrets', filters: [['expiresAt', 'LESS_THAN', now - FIELD_PURGE_AFTER_MS]], limit: 10}, opts)) {
    if (budget.used >= FIELD_BUDGET - 4) break;
    for (const uid of secret.uids || []) await deleteAuthUser(env, uid, opts).catch(() => { /* compte déjà absent */ });
    await deletePaths(env, [secret.path, fieldDocPath(secret.workspaceId, secret.path.split('/')[1])], opts);
    stats.accessPurged++;
  }
  return {...stats, requests: budget.used};
}

const ROUTES = {'/register/options': registerOptions, '/register/verify': registerVerify, '/login/options': loginOptions, '/login/verify': loginVerify,
  '/credentials/list': listCredentials, '/credentials/delete': deleteCredential,
  '/push/subscribe': pushSubscribe, '/push/unsubscribe': pushUnsubscribe, '/push/notify': pushNotify,
  '/push/team': teamNotify, '/push/team/subscribe': teamSubscribe, '/push/team/unsubscribe': teamUnsubscribe,
  '/push/admin/subscribe': adminSubscribe, '/push/admin/unsubscribe': adminUnsubscribe, '/push/support': supportNotify,
  '/admin/account/preview': accountPreview, '/admin/account/delete': accountDelete, '/admin/account/disable': accountDisable, '/admin/account/signout': accountSignOut,
  '/sheets/publish': publishSheetPage, '/field/create': fieldCreate, '/field/board': publishFieldBoard, '/field/code': fieldNewCode, '/field/join': fieldJoin, '/field/revoke': fieldRevoke, '/push/site': pushSite};

function cors(origin) {
  return origin ? {'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin'} : {vary: 'Origin'};
}
const json = (body, status, origin) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(origin)}});

export default {
  // 10.62 : purge quotidienne (chantiers, accès terrain expirés), déclenchée par [triggers] crons (PASSKEYS_SETUP.md).
  scheduled(controller, env, ctx) {
    ctx.waitUntil(fieldPurge(env).catch(error => console.error('Purge terrain :', error?.message || error)));
  },
  async fetch(request, env) {
    const url = new URL(request.url), originHeader = request.headers.get('origin') || '';
    const origin = origins(env).includes(originHeader) ? originHeader : null;
    if (request.method === 'OPTIONS') return new Response(null, {status: origin ? 204 : 403, headers: cors(origin)});
    if (url.pathname === '/health') { let configured = Boolean(env.PASSKEYS); try { serviceAccount(env); } catch { configured = false; } return json({ok: true, configured}, 200, origin); }
    if (!origin) return json({error: 'Origine non autorisée.'}, 403, null);
    const route = ROUTES[url.pathname];
    if (!route || request.method !== 'POST') return json({error: 'Adresse inconnue.'}, 404, origin);
    if (!env.PASSKEYS) return json({error: 'Clés d’accès non configurées sur le serveur.'}, 503, origin);
    try {
      const body = route === publishFieldBoard ? await publicationJson(request,BOARD_MAX_BYTES,'Planche trop volumineuse.')
        : route === publishSheetPage ? await publicationJson(request,SHEET_PAGE_MAX_BYTES,'Fiches QR trop volumineuses.')
        : await request.json().catch(() => { throw new HttpError(400, 'Requête illisible.'); });
      return json(await route(env, body || {}, {ip: request.headers.get('cf-connecting-ip') || ''}), 200, origin);
    } catch (error) {
      return json({error: error instanceof HttpError ? error.message : 'Erreur du serveur des clés d’accès.'}, error instanceof HttpError ? error.status : 500, origin);
    }
  }
};
