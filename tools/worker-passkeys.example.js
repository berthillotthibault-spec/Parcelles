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
export async function verifyIdToken(env, idToken, {fetchImpl = fetch, now = Date.now()} = {}) {
  let jwt; try { jwt = decodeJwt(idToken); } catch (e) { throw e instanceof HttpError ? e : new HttpError(401, 'Session expirée : reconnectez-vous.'); }
  const {header, payload} = jwt, project = projectId(env), sec = now / 1000;
  if (header.alg !== 'RS256') throw new HttpError(401, 'Session invalide.');
  const jwk = (env.__testKeys || await googleKeys(fetchImpl, now)).find(k => k.kid === header.kid);
  if (!jwk) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  const key = await crypto.subtle.importKey('jwk', {...jwk, ext: true}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, jwt.signature, jwt.signed)) throw new HttpError(401, 'Session invalide.');
  if (payload.aud !== project || payload.iss !== `https://securetoken.google.com/${project}` || !payload.sub || payload.exp < sec || payload.iat > sec + 300) throw new HttpError(401, 'Session expirée : reconnectez-vous.');
  return {uid: payload.sub, email: payload.email || ''};
}
function pemToPkcs8(pem) { return b64urlDecode(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')); }
export async function customToken(env, uid, now = Date.now()) {
  const account = serviceAccount(env), iat = Math.floor(now / 1000);
  const head = b64urlEncode(enc.encode(JSON.stringify({alg: 'RS256', typ: 'JWT'})));
  const body = b64urlEncode(enc.encode(JSON.stringify({iss: account.client_email, sub: account.client_email, aud: TOKEN_AUDIENCE, iat, exp: iat + 3600, uid, claims: {passkey: true}})));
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

const ROUTES = {'/register/options': registerOptions, '/register/verify': registerVerify, '/login/options': loginOptions, '/login/verify': loginVerify,
  '/credentials/list': listCredentials, '/credentials/delete': deleteCredential};

function cors(origin) {
  return origin ? {'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin'} : {vary: 'Origin'};
}
const json = (body, status, origin) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(origin)}});

export default {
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
      const body = await request.json().catch(() => { throw new HttpError(400, 'Requête illisible.'); });
      return json(await route(env, body || {}), 200, origin);
    } catch (error) {
      return json({error: error instanceof HttpError ? error.message : 'Erreur du serveur des clés d’accès.'}, error instanceof HttpError ? error.status : 500, origin);
    }
  }
};
