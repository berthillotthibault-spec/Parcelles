// 10.45 : appli « Marchés » — chargement des cours et des actualités, avec cache dans le stockage de l'appareil.
// Règle de fraîcheur : la première lecture de chaque jeu après le démarrage de l'application passe par le réseau
// (cours et actualités à jour à chaque lancement) ; ensuite, pendant la session, le cache sert tant qu'il a moins de
// TTL. Hors connexion ou source en panne : repli sur la dernière copie, affichée avec sa date. Au démarrage,
// app.js appelle refreshAtStartup() en tâche de fond, sans attendre l'ouverture de l'écran Marchés.
import {inseeUrl, parseInseeSdmx, parseEuCereals, parseEuFertilisers} from './markets.js';
import {FEEDS, parseRss, mergeNews, relayUrl} from './veille.js';

export const TTL = Object.freeze({insee: 24 * 3600e3, eu: 12 * 3600e3, news: 3600e3});
// v2 (10.45) : 91 séries INSEE au lieu de 20 ; actualités filtrées sur l'agriculture.
export const CACHE_KEYS = Object.freeze({insee: 'markets-insee-v2', cereal: 'markets-eu-cereal-v1', fertiliser: 'markets-eu-fert-v1', news: 'markets-news-v2'});

// Partagés par tous les appelants d'une même session (un chargement de la page) : jeux déjà rafraîchis, requêtes en cours.
const sessionRefreshed = new Set();
const inflight = new Map();

/** Lecture d'un jeu : réseau au premier appel de la session ou si le cache a plus de ttl ; repli sur le cache en cas d'échec. */
export function cached(storage, key, ttl, load, {now = Date.now, session = sessionRefreshed, pending = inflight} = {}) {
  if (pending.has(key)) return pending.get(key);
  const run = (async () => {
    const saved = await storage.get(key).catch(() => null);
    if (saved && session.has(key) && now() - saved.at < ttl) return {...saved, fresh: true};
    try {
      const value = await load();
      const entry = {at: now(), value};
      await storage.set(key, entry).catch(() => {});
      session.add(key);
      return {...entry, fresh: true};
    } catch (error) {
      if (saved) return {...saved, fresh: false, error};
      throw error;
    }
  })().finally(() => pending.delete(key));
  pending.set(key, run);
  return run;
}

export function createMarketData({storage, endpoint = () => String(globalThis.PARCELLES_VEILLE_ENDPOINT || '').trim(), fetchFn = (...a) => globalThis.fetch(...a), options} = {}) {
  const getText = async url => { const r = await fetchFn(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
  const getJson = async url => { const r = await fetchFn(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  const read = (key, ttl, load) => cached(storage, key, ttl, load, options);
  const api = {
    hasRelay: () => Boolean(endpoint()),
    insee: () => read(CACHE_KEYS.insee, TTL.insee, async () => Object.fromEntries(parseInseeSdmx(await getText(inseeUrl())))),
    cereals: () => read(CACHE_KEYS.cereal, TTL.eu, async () => Object.fromEntries(parseEuCereals(await getJson(relayUrl(endpoint(), 'eu/cereal', {since: String(new Date().getFullYear() - 10)}))))),
    fertilisers: () => read(CACHE_KEYS.fertiliser, TTL.eu, async () => Object.fromEntries(parseEuFertilisers(await getJson(relayUrl(endpoint(), 'eu/fertiliser'))))),
    news: () => read(CACHE_KEYS.news, TTL.news, async () => {
      const lists = await Promise.all(FEEDS.map(f => getText(relayUrl(endpoint(), 'feed', {id: f.id})).then(xml => parseRss(xml, f)).catch(() => null)));
      if (lists.every(l => l === null)) throw new Error('aucun flux joignable');
      return mergeNews(lists.filter(Boolean));
    }),
    /** Rafraîchit tous les jeux (INSEE toujours, Commission et actualités si le relais est configuré). */
    async refreshAll() {
      const jobs = {insee: api.insee};
      if (api.hasRelay()) Object.assign(jobs, {cereals: api.cereals, fertilisers: api.fertilisers, news: api.news});
      const names = Object.keys(jobs), results = await Promise.allSettled(names.map(n => jobs[n]()));
      return Object.fromEntries(names.map((n, i) => [n, results[i].status === 'fulfilled' && results[i].value.fresh && !results[i].value.error]));
    }
  };
  return api;
}

/** Appelé par app.js au lancement : rien hors connexion ni en mode « économie de données ». */
export function refreshAtStartup({storage, nav = globalThis.navigator, ...rest} = {}) {
  if (!storage || nav?.onLine === false || nav?.connection?.saveData) return Promise.resolve(null);
  return createMarketData({storage, ...rest}).refreshAll();
}
