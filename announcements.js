// 10.58.1 : annonces du gérant (Firestore announcements/{id}, lecture publique, écriture gérant seul).
// L'appli les lit au lancement par l'API REST (comme partage.js : sans compte ni SDK), au plus toutes les 6 heures,
// et montre chaque annonce une seule fois. Logique pure partagée avec admin.html (validation, public visé).
import {subscriptionStatus, isSubscription} from './pricing.js';

export const AUDIENCES = Object.freeze([
  {id: 'all', label: 'Tout le monde'}, {id: 'trial', label: 'Comptes en essai'}, {id: 'paying', label: 'Abonnés payants'},
  {id: 'none', label: 'Sans forfait'}, {id: 'solo', label: 'Forfait Solo'}, {id: 'team', label: 'Forfait Équipe'}, {id: 'pro', label: 'Forfait ETA'}
]);
export const LEVELS = Object.freeze([{id: 'info', label: 'Information'}, {id: 'important', label: 'Important'}]);
export const ANNOUNCE_LIMITS = Object.freeze({title: 80, body: 600, days: 90});
const DAY = 86400000;
const CACHE_KEY = 'parcelles.announcements';
const SEEN_KEY = 'parcelles.announcements.seen';
const EVERY = 6 * 3600000;

/** Contrôle d'une annonce ; mêmes limites que firestore.rules. */
export function validateAnnouncement({title, body, audience = 'all', level = 'info', startsAt, endsAt} = {}) {
  const t = String(title ?? '').trim(), b = String(body ?? '').replace(/\r\n?/g, '\n').trim();
  const start = Number(startsAt), end = Number(endsAt);
  if (!t) return {ok: false, error: 'Donnez un titre à l’annonce.'};
  if (t.length > ANNOUNCE_LIMITS.title) return {ok: false, error: `Titre trop long (${ANNOUNCE_LIMITS.title} caractères au plus).`};
  if (!b) return {ok: false, error: 'Écrivez le texte de l’annonce.'};
  if (b.length > ANNOUNCE_LIMITS.body) return {ok: false, error: `Texte trop long (${ANNOUNCE_LIMITS.body} caractères au plus).`};
  if (!AUDIENCES.some(a => a.id === audience)) return {ok: false, error: 'Public inconnu.'};
  if (!LEVELS.some(l => l.id === level)) return {ok: false, error: 'Niveau inconnu.'};
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return {ok: false, error: 'La fin doit venir après le début.'};
  if (end - start > ANNOUNCE_LIMITS.days * DAY) return {ok: false, error: `Une annonce dure ${ANNOUNCE_LIMITS.days} jours au plus.`};
  return {ok: true, value: {title: t, body: b, audience, level, startsAt: start, endsAt: end}};
}

/** Publics d'un appareil selon le forfait de l'exploitation ouverte (preferences.subscription, aussi recopié du cloud). */
export function audiencesFor(sub, {now = Date.now()} = {}) {
  const status = isSubscription(sub) ? subscriptionStatus(sub, {now}) : {state: 'none'};
  const out = new Set(['all']);
  if (status.state === 'none') out.add('none');
  else {
    if (status.state === 'trial' || status.state === 'canceled') out.add('trial');
    if (status.state === 'active') out.add('paying');
    out.add(sub.plan);
  }
  return out;
}

/** Annonces à montrer : en cours, pour ce public, pas encore vues ; les importantes puis les plus récentes. */
export function activeAnnouncements(list, {now = Date.now(), sub = null, seen = []} = {}) {
  const mine = audiencesFor(sub, {now}), done = new Set(seen);
  return (list || []).filter(a => a?.id && !done.has(a.id) && !a.stoppedAt && Number(a.startsAt) <= now && now < Number(a.endsAt) && mine.has(a.audience || 'all'))
    .sort((a, b) => Number(b.level === 'important') - Number(a.level === 'important') || Number(b.startsAt) - Number(a.startsAt));
}

/** État d'une annonce vu par le gérant. */
export function announcementState(a, {now = Date.now()} = {}) {
  if (a.stoppedAt) return 'stopped';
  if (now < Number(a.startsAt)) return 'scheduled';
  return now < Number(a.endsAt) ? 'live' : 'ended';
}

/** Champs d'un document servi par l'API REST de Firestore. */
export function restFields(doc) {
  const val = v => {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    return null;
  };
  return Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, val(v)]));
}

const read = key => { try { return JSON.parse(globalThis.localStorage?.getItem(key) || 'null'); } catch { return null; } };
const write = (key, value) => { try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* stockage plein */ } };

/** Liste des annonces : cache de 6 h, sinon une requête REST anonyme (20 au plus, les plus récentes). */
export async function fetchAnnouncements({now = Date.now(), fetchImpl = globalThis.fetch, cfg = globalThis.PARCELLES_FIREBASE_CONFIG} = {}) {
  const cached = read(CACHE_KEY);
  if (cached && now - Number(cached.at) < EVERY && Array.isArray(cached.list)) return cached.list;
  if (!cfg?.projectId || !cfg?.apiKey || typeof fetchImpl !== 'function') return [];
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/announcements?pageSize=20&orderBy=startsAt%20desc&key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchImpl(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
  if (!res.ok) throw new Error(`Annonces : ${res.status}`);
  const list = ((await res.json()).documents || []).map(d => ({...restFields(d), id: String(d.name || '').split('/').pop()}));
  write(CACHE_KEY, {at: now, list});
  return list;
}

/** Au lancement (différé) : chaque annonce en cours pour ce public, une seule fois. */
export async function showAnnouncements({state, toast, modal, now = Date.now()} = {}) {
  if (globalThis.navigator?.onLine === false) return 0;
  const seen = read(SEEN_KEY) || [];
  const list = activeAnnouncements(await fetchAnnouncements({now}), {now, sub: state()?.preferences?.subscription, seen});
  const first = list[0];
  if (!first) return 0;
  write(SEEN_KEY, [...seen, first.id].slice(-100));
  const {html} = await import('./safe-html.js');
  toast(first.title, first.level === 'important' ? 'warning' : 'info', {label: 'Lire', run: () => modal(first.title, '', String(html`<p class="announce-body">${first.body}</p>`), '', 'small')}, {persist: true});
  return 1;
}

/** Appel différé de app.js (10.58.1) : jamais en démonstration, erreurs seulement signalées en console. */
export function boot({store, ...rest} = {}) {
  if (store?.isDemo) return Promise.resolve(0);
  return showAnnouncements(rest).catch(error => { console.warn('[Parcelles] annonces', error); return 0; });
}
