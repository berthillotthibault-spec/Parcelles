// 10.61 — Prévenir l'équipe : notification à la personne à qui un travail est confié, et à celle qui l'a confié quand
// il est terminé, même appli fermée (Web Push, Worker PARCELLES_PASSKEY_ENDPOINT, routes /push/team*). Module différé.
// Seules les personnes qui ont un compte sur l'exploitation (assigneeId) peuvent être prévenues ; les autres
// restent jointes par SMS (Messages).
import {html} from './safe-html.js';

const DONE = new Set(['Terminé', 'Terminée']);
const CLOSED = new Set([...DONE, 'Annulé', 'Annulée']);
const COLLECTIONS = {interventions: 'work', tasks: 'task'};
const QUEUE_KEY = 'parcelles.teamPush.queue';
const MAX_AGE = 12 * 3600 * 1000;

const trace = item => ({to: item.assigneeId || '', by: item.assignedById || '', closed: CLOSED.has(item.status)});
const frDay = iso => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** Ce que savait l'appareil avant la modification : sert à ne prévenir que d'un changement réel. */
export function snapshotTeam(data = {}) {
  const map = new Map();
  for (const entity of Object.keys(COLLECTIONS)) for (const item of data[entity] || []) if (item?.assigneeId) map.set(`${entity}:${item.id}`, trace(item));
  return map;
}

/** Notifications dues à une modification faite ici : travail confié à quelqu'un d'autre, ou travail confié terminé. */
export function teamPushEvents(entity, item, before, {uid = '', parcelName = () => '', who = ''} = {}) {
  if (!item || item.deletedAt || !COLLECTIONS[entity] || !item.assigneeId || !uid) return [];
  const title = (entity === 'tasks' ? item.title : item.type) || 'Travail';
  const day = frDay(entity === 'tasks' ? item.dueDate : item.plannedDate || item.date);
  const where = parcelName(item.parcelId);
  const body = (...parts) => parts.filter(Boolean).join(' · ').slice(0, 180);
  const now = trace(item);
  if (!now.closed && now.to !== uid && now.to !== before?.to) {
    return [{kind: 'assigned', to: now.to, itemId: `${entity}:${item.id}`, title: `${who || 'L’équipe'} vous confie un travail`, body: body(title, where, day ? `pour le ${day}` : '', item.startTime || '', item.instructions)}];
  }
  // Terminé par quelqu'un d'autre que la personne qui l'a confié ; sans auteur connu, le propriétaire est prévenu (Worker).
  if (DONE.has(item.status) && before && !before.closed && now.by !== uid) {
    return [{kind: 'done', to: now.by, itemId: `${entity}:${item.id}`, title: `Travail terminé${who ? ` par ${who}` : ''}`, body: body(title, where, item.bales ? `${item.bales} bottes` : '')}];
  }
  return [];
}

/**
 * Suivi des écritures locales et envoi. Hors connexion, la notification attend le retour du réseau (12 h au plus).
 */
export function createTeamPush({store, getSync = () => null, state, storage = globalThis.localStorage, fetchImpl = (...a) => fetch(...a), endpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, ''), now = () => Date.now(), online = () => navigator.onLine !== false}) {
  let known = snapshotTeam(state()), workspace = store.workspaceId, sending = false;
  const read = () => { try { return JSON.parse(storage.getItem(QUEUE_KEY) || '[]'); } catch { return []; } };
  const write = list => { try { if (list.length) storage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-40))); else storage.removeItem(QUEUE_KEY); } catch { /* stockage refusé : envoi direct seulement */ } };
  const session = () => { const s = getSync(); return s?.user && s.workspaceId ? s : null; };

  async function call(path, body) {
    const s = session();
    if (!s || !endpoint()) throw new Error('Connectez-vous à une exploitation partagée pour prévenir l’équipe.');
    const res = await fetchImpl(endpoint() + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({idToken: await s.user.getIdToken(), workspaceId: s.workspaceId, ...body})});
    if (!res.ok) { const error = new Error((await res.json().catch(() => ({}))).error || `Service indisponible (${res.status}).`); error.status = res.status; throw error; }
    return res.json();
  }

  async function flush() {
    if (sending || !session() || !online()) return;
    sending = true;
    try {
      for (let list = read(); list.length; list = read()) {
        const [first] = list, s = session();
        if (!s) break;
        // Autre compte ou autre exploitation entre-temps, ou trop ancien : la notification n'a plus de sens.
        if (first.uid === s.user.uid && first.workspaceId === s.workspaceId && now() - first.at < MAX_AGE) {
          try { await call('/push/team', {kind: first.kind, to: first.to, itemId: first.itemId, title: first.title, body: first.body}); }
          catch (error) { if (!error.status || error.status >= 500) break; }
        }
        write(read().slice(1));
      }
    } finally { sending = false; }
  }

  function onEvent(event = {}) {
    // Changement d'exploitation ou restauration : nouvel état de référence, rien à annoncer.
    if (store.workspaceId !== workspace || !COLLECTIONS[event.entity] || !event.entityId) {
      if (store.workspaceId !== workspace || !event.entity) { workspace = store.workspaceId; known = snapshotTeam(state()); }
      return;
    }
    const key = `${event.entity}:${event.entityId}`, before = known.get(key) || null;
    const item = (state()[event.entity] || []).find(x => x.id === event.entityId);
    if (item?.assigneeId && !item.deletedAt) known.set(key, trace(item)); else known.delete(key);
    const s = session();
    if (event.action === 'remote' || !s) return;
    const events = teamPushEvents(event.entity, item, before, {uid: s.user.uid, who: String(state().preferences?.teamIdentity || s.user.displayName || '').trim(),
      parcelName: id => (state().parcelles || []).find(p => p.id === id)?.nom || ''});
    if (!events.length) return;
    write([...read(), ...events.map(e => ({...e, at: now(), uid: s.user.uid, workspaceId: s.workspaceId}))]);
    flush();
  }

  // ——— Abonnement de cet appareil ———
  const subKey = () => `parcelles:push-equipe:${getSync()?.workspaceId || ''}`;
  const publicKey = () => String(globalThis.PARCELLES_PUSH_PUBLIC_KEY || '');
  const supported = () => Boolean(endpoint() && publicKey() && 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis);
  const enabled = () => { try { return Boolean(storage.getItem(subKey())) && Notification.permission === 'granted'; } catch { return false; } };
  const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => globalThis.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
  const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));

  return {
    onEvent, flush,
    async enable() {
      if (!session()) throw new Error('Connectez-vous à une exploitation partagée pour être prévenu.');
      // Demandée tout de suite, dans le geste de l'utilisateur (Safari l'exige).
      if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications refusées : autorisez-les pour Parcelles dans les réglages du téléphone.');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(publicKey())});
      await call('/push/team/subscribe', {subscription: sub.toJSON()});
      storage.setItem(subKey(), sub.endpoint);
    },
    async disable() {
      const current = storage.getItem(subKey()) || '';
      if (current) await call('/push/team/unsubscribe', {endpoint: current});
      storage.removeItem(subKey());
    },
    /** Bloc « Me prévenir » de Consignes & heures ; vide sans compte partagé. */
    sectionHtml() {
      if (!session() || !endpoint()) return '';
      if (!supported()) return isIos() && !standalone() ? String(html`<p class="form-note team-push">Pour être prévenu des travaux confiés, même appli fermée : Safari › Partager › « Sur l’écran d’accueil », puis ouvrez Parcelles depuis l’icône.</p>`) : '';
      return String(enabled()
        ? html`<div class="team-push"><p class="form-note">Cet appareil est prévenu quand on vous confie un travail et quand un travail que vous avez confié est terminé.</p><button type="button" class="small-button" data-team="push-off">Ne plus prévenir cet appareil</button></div>`
        : html`<div class="team-push"><p class="form-note">Soyez prévenu, même appli fermée, quand on vous confie un travail ou qu’un travail que vous avez confié est terminé.</p><button type="button" class="small-button" data-team="push-on">Me prévenir sur cet appareil</button></div>`);
    }
  };
}
