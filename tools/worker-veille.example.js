// Relais « veille » de Parcelles (10.44) : actualités officielles, prix européens et fichier DGFiP des personnes morales.
//
// Ce fichier n'est PAS servi par l'application (dossier tools/, hors CORE de sw.js) : c'est un exemple à déployer
// soi-même sur Cloudflare Workers (offre gratuite suffisante), par exemple :
//   wrangler deploy tools/worker-veille.example.js --name parcelles-veille --compatibility-date 2026-12-01
//   wrangler secret put ALLOWED_ORIGINS   (ou variable : « https://berthillotthibault-spec.github.io »)
// puis coller l'adresse du Worker dans config.js : window.PARCELLES_VEILLE_ENDPOINT = "https://parcelles-veille.<compte>.workers.dev";
//
// Pourquoi un relais : ces sources officielles n'autorisent pas la lecture directe depuis un navigateur (pas d'en-tête
// CORS). Le relais ne fait que transmettre : aucune clé, aucun stockage, aucune donnée de l'exploitation (les requêtes
// ne contiennent que des adresses publiques). Liste blanche stricte : rien d'autre ne peut être relayé.
//
// Contrat avec l'application (GET seulement) :
//   /feed?id=<agri|agri-presse|agri-publications|entreprendre>  -> flux RSS (XML) tel que publié (cache 1 h)
//   /eu/cereal?since=<AAAA>                                       -> prix céréaliers France, Commission européenne (JSON, cache 12 h)
//   /eu/fertiliser                                                -> prix moyens des engrais dans l'UE (JSON, cache 12 h)
//   /bsv?id=<code région INSEE, ou code + suffixe>                -> bulletins de santé du végétal (fiche fixe, cache 6 h, 404 si inconnu)
//   /zip?url=<archive DGFiP>&start=<n>&end=<n> | &suffix=<n>      -> plage d'octets de l'archive (16 Mo au plus)
//   /health                                                       -> {ok: true}

export const FEEDS = {
  'agri': 'https://agriculture.gouv.fr/rss.xml',
  'agri-presse': 'https://agriculture.gouv.fr/rss_presse.xml',
  'agri-publications': 'https://agriculture.gouv.fr/rss_publications.xml',
  'entreprendre': 'https://www.service-public.gouv.fr/abonnements/rss/actu-actu-pro.rss'
};
// 10.62 : bulletins de santé du végétal (BSV). Ids fixes (code région INSEE, ou code région + suffixe) : jamais d’adresse
// reçue du navigateur. Même table que BSV_SOURCES dans bsv.js (identifiants et modèles, vérifiés par test-veille.mjs).
// Modèles : bulletin (un article par bulletin), standing (un article par culture enrichi de PDF), html (page officielle).
export const BSV_TTL = 6 * 3600;
const draaf = slug => `https://draaf.${slug}.agriculture.gouv.fr`;
const rubrique = (host, id) => `${host}/spip.php?page=backend&id_rubrique=${id}`;
export const BSV_FEEDS = {
  '11': {model: 'bulletin', url: rubrique('https://driaaf.ile-de-france.agriculture.gouv.fr', 195)},
  '24': {model: 'standing', url: rubrique(draaf('centre-val-de-loire'), 36)},
  '27': {model: 'standing', url: rubrique(draaf('bourgogne-franche-comte'), 32)},
  '28': {model: 'bulletin', url: rubrique(draaf('normandie'), 114)},
  '32': {model: 'bulletin', url: rubrique(draaf('hauts-de-france'), 37)},
  '44': {model: 'standing', url: rubrique(draaf('grand-est'), 1752)},
  '52': {model: 'html', url: `${draaf('pays-de-la-loire')}/bulletins-de-sante-du-vegetal-a162.html`},
  '53': {model: 'bulletin', url: rubrique(draaf('bretagne'), 34)},
  '75': {model: 'html', urls: [
    `${draaf('nouvelle-aquitaine')}/grandes-cultures-aquitaine-a3965.html`,
    `${draaf('nouvelle-aquitaine')}/grandes-cultures-limousin-a3970.html`,
    `${draaf('nouvelle-aquitaine')}/grandes-cultures-poitou-charentes-a3956.html`]},
  '76': {model: 'standing', url: rubrique(draaf('occitanie'), 103)},
  '84': {model: 'bulletin', url: rubrique(draaf('auvergne-rhone-alpes'), 292)},
  '93': {model: 'bulletin', url: rubrique(draaf('paca'), 267)},
  '94': {model: 'bulletin', url: rubrique(draaf('corse'), 53)}
};
export const EU_API = 'https://api.tech.ec.europa.eu/agrifood/api/';
export const PM_PREFIX = 'https://data.economie.gouv.fr/api/v2/catalog/datasets/fichiers-des-locaux-et-des-parcelles-des-personnes-morales/attachments/';
const MAX_RANGE = 16 * 1024 * 1024;
const DEFAULT_ORIGINS = 'https://berthillotthibault-spec.github.io';

function allowedOrigin(request, env) {
  const origin = request.headers.get('origin') || '';
  const list = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(x => x.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}
function cors(origin) {
  return {'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400', vary: 'Origin'};
}
function error(message, status, origin) {
  return new Response(JSON.stringify({error: message}), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(origin)}});
}

/** Requête amont autorisée pour une adresse du relais, ou {error, status}. Fonction pure (testée par test-worker-veille.mjs). */
export function upstreamFor(url, {year = new Date().getUTCFullYear()} = {}) {
  const path = url.pathname.replace(/\/+$/, ''), p = url.searchParams;
  if (path.endsWith('/feed')) {
    const target = FEEDS[p.get('id')];
    return target ? {url: target, ttl: 3600, type: 'application/rss+xml; charset=utf-8'} : {error: 'Flux inconnu.', status: 404};
  }
  if (path.endsWith('/eu/cereal')) {
    const since = Number(p.get('since') || year - 6);
    if (!Number.isInteger(since) || since < 2010 || since > year) return {error: 'Année de départ invalide.', status: 400};
    return {url: `${EU_API}cereal/prices?memberStateCodes=FR&beginDate=01/01/${since}`, ttl: 43200, type: 'application/json; charset=utf-8'};
  }
  if (path.endsWith('/eu/fertiliser')) return {url: `${EU_API}fertiliser/prices?memberStateCodes=FR`, ttl: 43200, type: 'application/json; charset=utf-8'};
  if (path.endsWith('/zip')) {
    const target = p.get('url') || '';
    if (!target.startsWith(PM_PREFIX) || /[\s#]/.test(target) || target.includes('..')) return {error: 'Archive non autorisée.', status: 403};
    let range;
    if (p.has('suffix')) {
      const n = Number(p.get('suffix'));
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_RANGE) return {error: 'Plage invalide.', status: 400};
      range = `bytes=-${n}`;
    } else {
      const start = Number(p.get('start')), end = Number(p.get('end'));
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end - start + 1 > MAX_RANGE) return {error: 'Plage invalide.', status: 400};
      range = `bytes=${start}-${end}`;
    }
    return {url: target, range, ttl: 0, type: 'application/octet-stream'};
  }
  if (path.endsWith('/bsv')) {
    const id = p.get('id') || '';
    if (!Object.hasOwn(BSV_FEEDS, id)) return {error: 'Bulletin inconnu.', status: 404};
    const source = BSV_FEEDS[id];
    return {bsv: true, id, urls: source.urls || [source.url], ttl: BSV_TTL,
      type: source.model === 'html' ? 'text/html; charset=utf-8' : 'application/rss+xml; charset=utf-8'};
  }
  if (path.endsWith('/health')) return {health: true};
  return {error: 'Adresse inconnue.', status: 404};
}

// Les sources officielles répondent parfois 5xx ou coupent la connexion une fois (API agri-food de la Commission
// au premier appel) : deux nouvelles tentatives espacées, puis la dernière réponse (ou null si aucune).
export async function fetchUpstream(plan, {tries = 3, wait = ms => new Promise(r => setTimeout(r, ms))} = {}) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    if (i) await wait(400 * i);
    try {
      last = await fetch(plan.url, {headers: {'user-agent': 'Parcelles-veille/1.0', ...(plan.range ? {range: plan.range} : {})}, redirect: 'follow'});
      if (last.status < 500) return last;
    } catch { last = null; }
  }
  return last;
}

// Bulletins : plusieurs pages (html) sont réunies avec un séparateur que bsv.js relit ; une seule page = la réponse telle quelle.
async function bsvResponse(plan, origin, ctx) {
  const cache = globalThis.caches?.default, key = new Request(`https://bsv.relais.invalid/${plan.id}`);
  const headers = {'content-type': plan.type, 'cache-control': `public, max-age=${plan.ttl}`, ...cors(origin)};
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return new Response(hit.body, {status: 200, headers});
  }
  const answers = await Promise.all(plan.urls.map(url => fetchUpstream({url})));
  const parts = answers.filter(r => r?.ok);
  if (!parts.length) return error('Source officielle injoignable.', 502, origin);
  const body = (await Promise.all(parts.map(r => r.text()))).join('\n<!-- bsv-page -->\n');
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(body, {headers: {'content-type': plan.type, 'cache-control': `public, max-age=${plan.ttl}`}})));
  return new Response(body, {status: 200, headers});
}

export default {
  async fetch(request, env, ctx) {
    const origin = allowedOrigin(request, env);
    if (!origin) return new Response('Origine non autorisée.', {status: 403});
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors(origin)});
    if (request.method !== 'GET') return error('Méthode non autorisée.', 405, origin);
    const plan = upstreamFor(new URL(request.url));
    if (plan.error) return error(plan.error, plan.status, origin);
    if (plan.health) return new Response(JSON.stringify({ok: true}), {headers: {'content-type': 'application/json', ...cors(origin)}});
    if (plan.bsv) return bsvResponse(plan, origin, ctx);
    const cache = globalThis.caches?.default, key = new Request(plan.url, {method: 'GET'});
    if (plan.ttl && cache) {
      const hit = await cache.match(key);
      if (hit) return new Response(hit.body, {status: 200, headers: {'content-type': plan.type, 'cache-control': `public, max-age=${plan.ttl}`, ...cors(origin)}});
    }
    const upstream = await fetchUpstream(plan);
    if (!upstream) return error('Source officielle injoignable.', 502, origin);
    if (!upstream.ok) return error(`Source officielle : réponse ${upstream.status}.`, 502, origin);
    if (plan.range && upstream.status !== 206) return error('La source ne renvoie pas la plage demandée.', 502, origin);
    const headers = {'content-type': plan.type, 'cache-control': plan.ttl ? `public, max-age=${plan.ttl}` : 'no-store', ...cors(origin)};
    if (plan.ttl && cache) {
      const copy = upstream.clone();
      ctx?.waitUntil?.(cache.put(key, new Response(copy.body, {headers: {'content-type': plan.type, 'cache-control': `public, max-age=${plan.ttl}`}})));
    }
    return new Response(upstream.body, {status: 200, headers});
  }
};
