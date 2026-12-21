// 10.53 (phase 5) : connexion par clé d'accès. Un authentificateur simulé (clé ECDSA P-256 ou RSA, WebAuthn
// « none ») joue tout le parcours passkeys.js -> tools/worker-passkeys.example.js -> jeton personnalisé Firebase,
// puis les refus (origine, site, défi, signature, compteur, vérification de l'utilisateur, propriétaire).
// Plus les messages d'erreur et le repli par redirection de sync.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {b64urlEncode, b64urlDecode, checkChallenge, makeChallenge, derToRaw, verifyIdToken, loginVerify} from './tools/worker-passkeys.example.js';
import {authenticatorLabel, defaultKeyName, deletePasskey, fetchLoginOptions, listPasskeys, passkeyToken, registerPasskey} from './passkeys.js';
import {SyncService} from './sync.js';
import {authErrorMessage, passwordChecks, passwordValid, resetPassword, signInWithProvider, signInWithToken} from './sync-auth.js';

const ORIGIN = 'https://berthillotthibault-spec.github.io', RP_ID = 'berthillotthibault-spec.github.io', PROJECT = 'parcelles-test';
const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = crypto.subtle;
const sha256 = async d => new Uint8Array(await subtle.digest('SHA-256', d));
const concat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };

// --- CBOR minimal (encodage) pour fabriquer attestationObject et la clé COSE ---
function cbor(value) {
  const head = (major, n) => n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : n < 65536 ? [major << 5 | 25, n >> 8, n & 255] : [major << 5 | 26, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (typeof value === 'number') return Uint8Array.from(value >= 0 ? head(0, value) : head(1, -1 - value));
  if (typeof value === 'string') { const b = enc.encode(value); return concat(Uint8Array.from(head(3, b.length)), b); }
  if (value instanceof Uint8Array) return concat(Uint8Array.from(head(2, value.length)), value);
  if (value instanceof Map) return concat(Uint8Array.from(head(5, value.size)), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)]));
  throw new Error('type');
}
function rawToDer(raw) {
  const int = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; let v = b.slice(i); if (v[0] & 0x80) v = concat(new Uint8Array([0]), v); return concat(new Uint8Array([2, v.length]), v); };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}
const pem = (der, label) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

// --- Environnement : KV en mémoire, compte de service, « Google » qui signe les jetons d'identification ---
async function makeEnv() {
  const rsa = {name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'};
  const service = await subtle.generateKey(rsa, true, ['sign', 'verify']);
  const google = await subtle.generateKey(rsa, true, ['sign', 'verify']);
  const store = new Map();
  const env = {
    RP_ID, ALLOWED_ORIGINS: ORIGIN,
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({project_id: PROJECT, client_email: 'sa@parcelles-test.iam.gserviceaccount.com', private_key: pem(new Uint8Array(await subtle.exportKey('pkcs8', service.privateKey)), 'PRIVATE KEY')}),
    PASSKEYS: {get: async k => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }, delete: async k => { store.delete(k); }},
    __testKeys: [{...await subtle.exportKey('jwk', google.publicKey), kid: 'k1', alg: 'RS256'}]
  };
  const idToken = async (uid, {email = `${uid}@exemple.fr`, aud = PROJECT, exp = Date.now() / 1000 + 3600, key = google.privateKey} = {}) => {
    const h = b64urlEncode(enc.encode(JSON.stringify({alg: 'RS256', kid: 'k1'})));
    const p = b64urlEncode(enc.encode(JSON.stringify({aud, iss: `https://securetoken.google.com/${aud}`, sub: uid, email, iat: Math.floor(Date.now() / 1000), exp})));
    return `${h}.${p}.${b64urlEncode(new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${h}.${p}`))))}`;
  };
  return {env, store, idToken, service, google};
}

// --- Authentificateur simulé (navigator.credentials) ---
async function makeAuthenticator({alg = -7, rp = RP_ID, origin = ORIGIN, uv = true, counter = 0} = {}) {
  const keys = alg === -7 ? await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify'])
    : await subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', keys.publicKey);
  const cose = alg === -7 ? new Map([[1, 2], [3, -7], [-1, 1], [-2, b64urlDecode(jwk.x)], [-3, b64urlDecode(jwk.y)]])
    : new Map([[1, 3], [3, -257], [-1, b64urlDecode(jwk.n)], [-2, b64urlDecode(jwk.e)]]);
  const credId = crypto.getRandomValues(new Uint8Array(20));
  const state = {userHandle: null, counter, origin, uv, rp, created: 0};
  const authData = async (attested) => {
    const flags = 1 | (state.uv ? 4 : 0) | (attested ? 0x40 : 0);
    const count = new Uint8Array(4); new DataView(count.buffer).setUint32(0, state.counter);
    const base = concat(await sha256(enc.encode(state.rp)), new Uint8Array([flags]), count);
    return attested ? concat(base, new Uint8Array(16), new Uint8Array([0, credId.length]), credId, cbor(cose)) : base;
  };
  const clientData = (type, challenge) => enc.encode(JSON.stringify({type, challenge: b64urlEncode(challenge), origin: state.origin, crossOrigin: false}));
  const nav = {credentials: {
    async create({publicKey}) {
      assert.equal(publicKey.authenticatorSelection.userVerification, 'required');
      assert.equal(publicKey.authenticatorSelection.residentKey, 'required');
      if ((publicKey.excludeCredentials || []).some(c => b64urlEncode(c.id) === b64urlEncode(credId))) { const e = new Error('déjà'); e.name = 'InvalidStateError'; throw e; }
      state.userHandle = publicKey.user.id; state.created++;
      const attestationObject = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', await authData(true)]]));
      return {rawId: credId.buffer, response: {clientDataJSON: clientData('webauthn.create', publicKey.challenge).buffer, attestationObject: attestationObject.buffer}};
    },
    async get({publicKey}) {
      assert.equal(publicKey.rpId, RP_ID);
      if (state.counter) state.counter++;
      const ad = await authData(false), cd = clientData('webauthn.get', publicKey.challenge);
      const signed = concat(ad, await sha256(cd));
      const sig = alg === -7 ? rawToDer(new Uint8Array(await subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keys.privateKey, signed)))
        : new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, signed));
      state.lastSignature = sig;
      return {rawId: credId.buffer, response: {clientDataJSON: cd.buffer, authenticatorData: ad.buffer, signature: sig.buffer, userHandle: state.userHandle}};
    }
  }};
  return {nav, state, credId: b64urlEncode(credId)};
}

const ENDPOINT = 'https://parcelles-passkeys.exemple.workers.dev';
const fetchVia = (env, origin = ORIGIN) => (url, init) => worker.fetch(new Request(url, {...init, headers: {...init.headers, origin}}), env);

async function verifyCustomToken(token, service) {
  const [h, p, s] = token.split('.');
  const pub = await subtle.exportKey('jwk', service.publicKey);
  const key = await subtle.importKey('jwk', pub, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  assert.ok(await subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(s), enc.encode(`${h}.${p}`)), 'signature du jeton personnalisé');
  return JSON.parse(dec.decode(b64urlDecode(p)));
}

for (const alg of [-7, -257]) {
  test(`clé d’accès ${alg === -7 ? 'ES256' : 'RS256'} : ajout puis connexion -> jeton personnalisé Firebase du même uid`, async () => {
    const {env, store, idToken, service} = await makeEnv();
    const device = await makeAuthenticator({alg});
    const fetchImpl = fetchVia(env);
    const added = await registerPasskey({endpoint: ENDPOINT, idToken: await idToken('uid-anne'), name: 'iPhone <b>', nav: device.nav, fetchImpl});
    assert.deepEqual(added, {ok: true, id: device.credId});
    const record = JSON.parse(store.get(`cred:${device.credId}`));
    assert.equal(record.uid, 'uid-anne'); assert.equal(record.alg, alg); assert.equal(record.name, 'iPhone b');
    assert.equal(dec.decode(device.state.userHandle), 'uid-anne', 'user.id = uid (connexion sans identifiant)');

    const token = await passkeyToken({endpoint: ENDPOINT, nav: device.nav, fetchImpl});
    const claims = await verifyCustomToken(token, service);
    assert.equal(claims.uid, 'uid-anne');
    assert.equal(claims.aud, 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit');
    assert.equal(claims.iss, 'sa@parcelles-test.iam.gserviceaccount.com'); assert.equal(claims.sub, claims.iss);
    assert.ok(claims.exp - claims.iat <= 3600);
    assert.ok(JSON.parse(store.get(`cred:${device.credId}`)).lastUsedAt > 0);

    const items = await listPasskeys({endpoint: ENDPOINT, idToken: await idToken('uid-anne'), fetchImpl});
    assert.equal(items.length, 1); assert.equal(items[0].id, device.credId);
    // Même appareil une seconde fois : refusé par l'authentificateur (excludeCredentials).
    await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('uid-anne'), nav: device.nav, fetchImpl}), /déjà une clé/);
  });
}

test('clé d’accès : défi préparé à l’avance (geste Safari) réutilisé sans nouvel appel réseau', async () => {
  const {env, idToken} = await makeEnv();
  const device = await makeAuthenticator();
  const fetchImpl = fetchVia(env);
  await registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: device.nav, fetchImpl});
  const options = await fetchLoginOptions({endpoint: ENDPOINT, fetchImpl});
  const calls = [];
  const token = await passkeyToken({endpoint: ENDPOINT, nav: device.nav, options, fetchImpl: (u, i) => { calls.push(u); return fetchImpl(u, i); }});
  assert.ok(token);
  assert.deepEqual(calls.map(u => new URL(u).pathname), ['/login/verify']);
});

test('clé d’accès : refus (origine, autre site, vérification absente, signature, compteur, clé inconnue)', async () => {
  const {env, store, idToken} = await makeEnv();
  const fetchImpl = fetchVia(env);
  // Origine non autorisée : rejet dès le Worker (CORS) comme dans le clientDataJSON.
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: (await makeAuthenticator()).nav, fetchImpl: fetchVia(env, 'https://pirate.exemple')}), /Origine non autorisée/);
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: (await makeAuthenticator({origin: 'https://pirate.exemple'})).nav, fetchImpl}), /Origine non autorisée/);
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: (await makeAuthenticator({rp: 'pirate.exemple'})).nav, fetchImpl}), /autre site/);
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: (await makeAuthenticator({uv: false})).nav, fetchImpl}), /Vérification de l’utilisateur/);
  // Jeton d'identification : autre projet, expiré, mal signé.
  const device = await makeAuthenticator({counter: 5});
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1', {aud: 'autre'}), nav: device.nav, fetchImpl}), /Session expirée/);
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1', {exp: Date.now() / 1000 - 10}), nav: device.nav, fetchImpl}), /Session expirée/);
  await assert.rejects(registerPasskey({endpoint: ENDPOINT, idToken: 'abc.def.ghi', nav: device.nav, fetchImpl}), /Session|Encodage|illisible/);
  assert.equal([...store.keys()].length, 0, 'rien enregistré après les refus');

  await registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: device.nav, fetchImpl});
  assert.ok(await passkeyToken({endpoint: ENDPOINT, nav: device.nav, fetchImpl}));
  // Signature altérée.
  const options = await fetchLoginOptions({endpoint: ENDPOINT, fetchImpl});
  const a = await device.nav.credentials.get({publicKey: {challenge: b64urlDecode(options.challenge), rpId: RP_ID}});
  const sig = new Uint8Array(a.response.signature).slice(); sig[sig.length - 3] ^= 1;
  const body = {id: device.credId, clientDataJSON: b64urlEncode(a.response.clientDataJSON), authenticatorData: b64urlEncode(a.response.authenticatorData), signature: b64urlEncode(sig), userHandle: b64urlEncode(a.response.userHandle)};
  await assert.rejects(loginVerify(env, {credential: body}), /Signature refusée|illisible/);
  // Compteur qui recule (clé clonée) : rejeu de la même assertion après une connexion réussie.
  const good = {...body, signature: b64urlEncode(a.response.signature)};
  assert.ok((await loginVerify(env, {credential: good})).token);
  await assert.rejects(loginVerify(env, {credential: good}), /compteur/);
  // userHandle d'un autre compte.
  await assert.rejects(loginVerify(env, {credential: {...good, userHandle: b64urlEncode(enc.encode('u2'))}}), /non reconnue/);
  // Clé inconnue.
  await assert.rejects(loginVerify(env, {credential: {...good, id: 'inconnue'}}), /Clé inconnue/);
});

test('clé d’accès : défi signé, lié à la nature et à l’uid, valable 5 minutes', async () => {
  const {env} = await makeEnv();
  const now = Date.now();
  const c = await makeChallenge(env, 'register', 'u1', now);
  assert.equal(await checkChallenge(env, c, 'register', 'u1', now + 60000), true);
  assert.equal(await checkChallenge(env, c, 'register', 'u2', now), false, 'défi d’un autre compte');
  assert.equal(await checkChallenge(env, c, 'login', '', now), false, 'défi d’ajout utilisé pour se connecter');
  assert.equal(await checkChallenge(env, c, 'register', 'u1', now + 5 * 60000 + 1), false, 'expiré');
  const forged = b64urlDecode(c); forged[3] ^= 1;
  assert.equal(await checkChallenge(env, b64urlEncode(forged), 'register', 'u1', now), false, 'défi modifié');
});

test('clé d’accès : suppression réservée au propriétaire, liste mise à jour', async () => {
  const {env, store, idToken} = await makeEnv();
  const fetchImpl = fetchVia(env);
  const device = await makeAuthenticator();
  await registerPasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), nav: device.nav, fetchImpl});
  await assert.rejects(deletePasskey({endpoint: ENDPOINT, idToken: await idToken('u2'), id: device.credId, fetchImpl}), /n’appartient pas/);
  assert.ok(store.has(`cred:${device.credId}`));
  await deletePasskey({endpoint: ENDPOINT, idToken: await idToken('u1'), id: device.credId, fetchImpl});
  assert.equal(store.has(`cred:${device.credId}`), false);
  assert.deepEqual(await listPasskeys({endpoint: ENDPOINT, idToken: await idToken('u1'), fetchImpl}), []);
  await assert.rejects(passkeyToken({endpoint: ENDPOINT, nav: device.nav, fetchImpl}), /Clé inconnue/);
});

test('Worker : santé, CORS, serveur non configuré, annulation silencieuse côté appli', async () => {
  const {env} = await makeEnv();
  const health = await worker.fetch(new Request(`${ENDPOINT}/health`), env);
  assert.deepEqual(await health.json(), {ok: true, configured: true});
  const pre = await worker.fetch(new Request(`${ENDPOINT}/login/options`, {method: 'OPTIONS', headers: {origin: ORIGIN}}), env);
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  const bare = await worker.fetch(new Request(`${ENDPOINT}/login/options`, {method: 'POST', headers: {origin: ORIGIN}, body: '{}'}), {ALLOWED_ORIGINS: ORIGIN, PASSKEYS: env.PASSKEYS});
  assert.equal(bare.status, 503);
  const cancelled = {credentials: {get: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; }}};
  await assert.rejects(passkeyToken({endpoint: ENDPOINT, nav: cancelled, fetchImpl: fetchVia(env)}), e => e.cancelled === true);
  await assert.rejects(passkeyToken({endpoint: '', nav: cancelled}), /non configurée/);
});

test('signature ECDSA DER -> r|s, y compris entiers courts', () => {
  const r = new Uint8Array(32).fill(1); r[0] = 0x80; const s = new Uint8Array(32); s[31] = 7;
  assert.deepEqual(derToRaw(rawToDer(concat(r, s))), concat(r, s));
});

test('jeton d’identification Firebase : vérifié avec la clé Google, sinon refusé', async () => {
  const {env, idToken, service} = await makeEnv();
  assert.deepEqual(await verifyIdToken(env, await idToken('u9')), {uid: 'u9', email: 'u9@exemple.fr', field: false});
  await assert.rejects(verifyIdToken(env, await idToken('u9', {key: service.privateKey})), /Session invalide/);
});

test('libellés : Face ID, Touch ID, Windows Hello, empreinte, nom de clé', () => {
  assert.equal(authenticatorLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'Face ID');
  assert.equal(authenticatorLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'Face ID', 'iPad en mode bureau');
  assert.equal(authenticatorLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'Touch ID');
  assert.equal(authenticatorLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows Hello');
  assert.equal(authenticatorLabel('Mozilla/5.0 (Linux; Android 14)'), 'l’empreinte');
  assert.equal(defaultKeyName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iPhone');
});

test('sync : messages de connexion en français, repli par redirection si la fenêtre est bloquée', async () => {
  assert.equal(authErrorMessage({code: 'auth/invalid-credential', message: 'Firebase: Error (auth/invalid-credential).'}), 'E-mail ou mot de passe incorrect.');
  assert.match(authErrorMessage({code: 'auth/account-exists-with-different-credential'}), /liez Google/);
  assert.match(authErrorMessage({message: 'boom AIzaSyCjCbGU9jKouOe5K7sTRTWkUB_WzUq9xDg'}), /\[clé masquée\]/);

  const memory = new Map();
  globalThis.localStorage = {getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k)};
  class Provider { constructor(id) { this.id = id || 'google.com'; this.params = {}; this.scopes = []; } setCustomParameters(p) { this.params = p; } addScope(s) { this.scopes.push(s); } }
  const sync = new SyncService({isDemo: false, state: {preferences: {}}});
  sync.firebase = {auth: {GoogleAuthProvider: Provider, OAuthProvider: Provider}};
  const calls = [];
  sync.auth = {
    signInWithPopup: async p => { calls.push(['popup', p.id]); const e = new Error('blocked'); e.code = 'auth/popup-blocked'; throw e; },
    signInWithRedirect: async p => { calls.push(['redirect', p.id, p.params.prompt]); },
    sendPasswordResetEmail: async email => { calls.push(['reset', email]); if (email === 'x@y.fr') { const e = new Error('no'); e.code = 'auth/user-not-found'; throw e; } },
    signInWithCustomToken: async t => ({user: {uid: 'from-token', t}})
  };
  sync.afterSignIn = async (user, method) => { calls.push(['after', user.uid, method]); return {}; };
  await signInWithProvider(sync, 'google');
  assert.deepEqual(calls.slice(0, 2), [['popup', 'google.com'], ['redirect', 'google.com', 'select_account']]);
  assert.equal(memory.get('parcelles:auth-redirect'), '1', 'retour de redirection attendu au prochain lancement');
  await signInWithProvider(sync, 'apple');
  assert.equal(calls.at(-1)[1], 'apple.com');
  await resetPassword(sync, 'anne@exemple.fr');
  await resetPassword(sync, 'x@y.fr'); // compte inconnu : même réponse (ne révèle pas les adresses inscrites)
  await assert.rejects(resetPassword(sync, '  '), /adresse e-mail/);
  await signInWithToken(sync, 'jwt');
  assert.deepEqual(calls.at(-1), ['after', 'from-token', 'clé d’accès']);
  sync.auth.signInWithPopup = async () => { const e = new Error('closed'); e.code = 'auth/popup-closed-by-user'; throw e; };
  await assert.rejects(signInWithProvider(sync, 'google'), /Connexion annulée/);
});

test('mot de passe d’un nouveau compte : 8 caractères, un chiffre, une majuscule, un caractère spécial', () => {
  const ok = value => Object.fromEntries(passwordChecks(value).map(c => [c.id, c.ok]));
  assert.deepEqual(ok(''), {length: false, digit: false, upper: false, special: false});
  assert.deepEqual(ok('abcdefgh'), {length: true, digit: false, upper: false, special: false});
  assert.deepEqual(ok('Abc1!'), {length: false, digit: true, upper: true, special: true});
  assert.deepEqual(ok('Éleveur 2026'), {length: true, digit: true, upper: true, special: false}, 'É compte comme majuscule ; l’espace n’est pas spécial');
  assert.equal(passwordValid('Pâturage_2026'), true);
  assert.equal(passwordValid('pâturage_2026'), false);
  assert.equal(passwordValid('Pâturage-2026'), false, 'le tiret n’est pas un caractère spécial pour Firebase');
  for (const c of '^$*.[]{}()?"!@#%&/\\,><\':;|_~') assert.equal(passwordValid(`Abcdefg1${c}`), true, c);
  assert.deepEqual(passwordChecks('x').map(c => c.label), ['8 caractères minimum', 'Un chiffre', 'Une majuscule', 'Un caractère spécial (! ? @ # . _ …)']);
});

test('lien de connexion par e-mail : envoi, retour sur le même appareil, adresse demandée ailleurs, lien invalide', async () => {
  const memory = new Map();
  globalThis.localStorage = {getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k)};
  globalThis.location = {origin: 'https://berthillotthibault-spec.github.io', pathname: '/Parcelles/'};
  const {sendSignInLink, completeEmailLink, isEmailLink, emailLinkUrl, EMAIL_LINK_KEY} = await import('./sync-auth.js');
  const calls = [];
  const sync = new SyncService({isDemo: false, state: {preferences: {}}});
  sync.auth = {
    sendSignInLinkToEmail: async (email, settings) => { calls.push(['send', email, settings]); },
    isSignInWithEmailLink: href => /oobCode=/.test(href),
    signInWithEmailLink: async (email, href) => { calls.push(['link', email, href]); if (/oobCode=vieux/.test(href)) { const e = new Error('x'); e.code = 'auth/invalid-action-code'; throw e; } return {user: {uid: 'u-link'}}; }
  };
  sync.afterSignIn = async (user, method) => { calls.push(['after', user.uid, method]); };
  assert.equal(emailLinkUrl(), 'https://berthillotthibault-spec.github.io/Parcelles/?connexion=lien');
  await sendSignInLink(sync, ' anne@exemple.fr ');
  assert.deepEqual(calls[0], ['send', 'anne@exemple.fr', {url: 'https://berthillotthibault-spec.github.io/Parcelles/?connexion=lien', handleCodeInApp: true}]);
  assert.equal(memory.get(EMAIL_LINK_KEY), 'anne@exemple.fr');
  const href = 'https://berthillotthibault-spec.github.io/Parcelles/?connexion=lien&apiKey=k&oobCode=abc&mode=signIn&lang=fr';
  assert.equal(isEmailLink(href), true);
  assert.equal(isEmailLink('https://exemple.fr/?oobCode=abc&mode=resetPassword'), false, 'lien de réinitialisation : pas une connexion');
  assert.deepEqual(await completeEmailLink(sync, href), {ok: true});
  assert.deepEqual(calls.slice(-2), [['link', 'anne@exemple.fr', href], ['after', 'u-link', 'lien e-mail']]);
  assert.equal(memory.get(EMAIL_LINK_KEY), '', 'adresse oubliée après usage');
  // Autre appareil : adresse inconnue -> demandée, puis connexion avec l'adresse saisie.
  assert.deepEqual(await completeEmailLink(sync, href), {needEmail: true});
  assert.deepEqual(await completeEmailLink(sync, href, 'anne@exemple.fr'), {ok: true});
  await assert.rejects(completeEmailLink(sync, href.replace('abc', 'vieux'), 'anne@exemple.fr'), /expiré ou déjà utilisé/);
  await assert.rejects(completeEmailLink(sync, 'https://exemple.fr/', 'a@b.fr'), /pas un lien de connexion/);
  await assert.rejects(sendSignInLink(sync, ''), /adresse e-mail/);
});

test('route de publication : corps plafonné même sans longueur annoncée',async()=>{
  const send=body=>worker.fetch(new Request('https://worker.example/field/board',{method:'POST',
    headers:{origin:ORIGIN,'content-type':'application/json'},body,duplex:'half'}),{PASSKEYS:{}});
  const big=await send(new ReadableStream({start(c){c.enqueue(new Uint8Array(800*1024));c.close();}}));
  assert.equal(big.status,413);
  assert.equal((await send('json illisible')).status,400);
  assert.equal((await send('{}')).status,400);
});
