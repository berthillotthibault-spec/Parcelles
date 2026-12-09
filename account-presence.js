// 10.57.1 : fiche de compte profiles/{uid} (chargé à la demande, après la connexion) et réponses du support.
// La fiche sert au gérant (admin.html) : dernière visite, version, forfait de l'exploitation LOCALE (celui d'une
// exploitation cloud est déjà sur workspaces/{id}), et par exploitation le nombre de parcelles et la surface.
// Aucune autre donnée agricole. Écrite au plus toutes les 6 heures, ou dès que ces chiffres changent.
import {BUILD_ID} from './utils.js';
import {isSubscription} from './pricing.js';

const PRESENCE_KEY = 'parcelles.presence';
const SUPPORT_KEY = 'parcelles.support';
const EVERY = 6 * 3600000;
const SUB_KEYS = ['plan', 'cycle', 'startedAt', 'trialEndsAt', 'commitmentEndsAt', 'declaredAt', 'declaredBy', 'canceledAt'];

const read = key => { try { return JSON.parse(globalThis.localStorage?.getItem(key) || 'null'); } catch { return null; } };
const write = (key, value) => { try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* stockage plein ou interdit */ } };

/** Nombre de parcelles actives et surface totale (ha, 1 décimale). */
export function usageOf(data) {
  const parcels = (data?.parcelles || []).filter(p => p && !p.deletedAt);
  const hectares = Math.round(parcels.reduce((sum, p) => sum + (Number(p.surfaceHa) || 0), 0) * 10) / 10;
  return {parcels: parcels.length, hectares};
}

/**
 * 10.58.1 : fonctions utilisées = nombre de fiches actives par grand type (jamais leur contenu). Le gérant voit quelle part
 * des comptes se sert de chaque fonction. Clés stables (≤ 30, règles validProfile).
 */
export const FEATURE_TYPES = Object.freeze({
  interventions: 'Travaux', tasks: 'Tâches', rotations: 'Rotations', grazingSessions: 'Pâturage', materiels: 'Matériel',
  maintenanceRecords: 'Entretien', stockItems: 'Stocks', clients: 'Clients (ETA)', chantiers: 'Chantiers', documents: 'Documents',
  photos: 'Photos', observations: 'Observations', animals: 'Animaux', gpsTracks: 'Traces GPS', weatherStations: 'Stations météo',
  automationRules: 'Automatisations', parcelComments: 'Commentaires de parcelle'
});
export function featuresOf(data) {
  const out = {};
  for (const key of Object.keys(FEATURE_TYPES)) {
    const n = (Array.isArray(data?.[key]) ? data[key] : []).filter(x => x && !x.deletedAt).length;
    if (n) out[key] = Math.min(n, 1000000);
  }
  return out;
}

/** Exploitation en cours : son identifiant cloud, ou « local ». */
export const farmKey = sync => (sync?.status?.connected && sync.workspaceId ? String(sync.workspaceId) : 'local');

/** Champs de la fiche (sans la date serveur), mêmes contrôles que firestore.rules (validProfile). */
export function profileFields({user, data, key, now = Date.now()}) {
  const out = {appVersion: String(BUILD_ID).slice(0, 40), usage: {[key]: {...usageOf(data), at: now}}, features: featuresOf(data)};
  const email = String(user?.email || '').trim().toLocaleLowerCase('fr');
  if (email) out.email = email;
  const name = String(user?.displayName || '').trim().slice(0, 120);
  if (name) out.displayName = name;
  const created = Date.parse(user?.metadata?.creationTime || '');
  if (Number.isFinite(created)) out.createdAt = created;
  if (key === 'local') {
    const sub = data?.preferences?.subscription;
    out.localSubscription = isSubscription(sub) ? Object.fromEntries(SUB_KEYS.filter(k => sub[k] !== undefined).map(k => [k, sub[k]])) : null;
  }
  return out;
}

/** Faut-il écrire ? Au plus toutes les 6 h, sauf si le compte, l'exploitation ou ses chiffres ont changé. */
export function presenceDue(last, {uid, key, signature, now = Date.now()}) {
  return !last || last.uid !== uid || last.key !== key || last.signature !== signature || now - (Number(last.at) || 0) >= EVERY;
}

export async function reportPresence({sync, store, state, now = Date.now()}) {
  const user = sync?.user, db = sync?.db, fb = globalThis.firebase;
  if (!user?.uid || !db || !fb?.firestore || store?.isDemo || sync?.demoActive || store?.tabReadOnly) return false;
  const key = farmKey(sync);
  const fields = profileFields({user, data: state(), key, now});
  const signature = JSON.stringify([fields.usage[key].parcels, fields.usage[key].hectares, fields.localSubscription ?? '', fields.appVersion, Object.keys(fields.features).sort()]);
  if (!presenceDue(read(PRESENCE_KEY), {uid: user.uid, key, signature, now})) return false;
  await db.collection('profiles').doc(user.uid).set({...fields, lastSeenAt: fb.firestore.FieldValue.serverTimestamp()}, {merge: true});
  write(PRESENCE_KEY, {uid: user.uid, key, signature, at: now});
  return true;
}

// ——— Réponses du support ———
/** Après l'envoi d'un message : on surveillera la réponse. */
export function markSupportAwaiting(uid) {
  const s = read(SUPPORT_KEY);
  write(SUPPORT_KEY, {uid, awaiting: true, seenAt: s?.uid === uid ? Number(s.seenAt) || 0 : Date.now()});
}

/** « Mes messages » affiché : les réponses présentes sont vues. */
export function markSupportSeen(uid, {now = Date.now(), pending = true} = {}) {
  write(SUPPORT_KEY, {uid, awaiting: Boolean(pending), seenAt: now});
}

const millis = v => typeof v === 'number' ? v : typeof v?.toMillis === 'function' ? v.toMillis() : 0;

/** Réponses arrivées depuis la dernière visite de « Mes messages », et reste-t-il des messages sans réponse ? */
export function newReplies(messages, seenAt) {
  const replied = messages.filter(m => m.reply && millis(m.repliedAt) > (Number(seenAt) || 0));
  const pending = messages.some(m => m.status !== 'resolu');
  return {count: replied.length, pending};
}

/** Au lancement : « Le support vous a répondu » si une réponse attend. Rien à lire tant qu'aucun message n'attend. */
export async function checkSupportReplies({sync, toast, openMine}) {
  const user = sync?.user, db = sync?.db;
  const s = read(SUPPORT_KEY);
  if (!user?.uid || !db || !s?.awaiting || s.uid !== user.uid) return 0;
  const snap = await db.collection('supportMessages').where('uid', '==', user.uid).limit(50).get();
  const {count, pending} = newReplies(snap.docs.map(d => d.data()), s.seenAt);
  if (!count && !pending) write(SUPPORT_KEY, {...s, awaiting: false});
  if (count) toast(count > 1 ? `Le support a répondu à ${count} de vos messages.` : 'Le support vous a répondu.', 'info', {label: 'Voir', run: openMine}, {persist: true});
  return count;
}

export async function runPresence({sync, store, state, toast, openHelp}) {
  if (navigator.onLine === false) return;
  const openMine = () => openHelp('mine');
  await reportPresence({sync, store, state}).catch(error => console.warn('[Parcelles] fiche de compte', error));
  await checkSupportReplies({sync, toast, openMine}).catch(error => console.warn('[Parcelles] réponses du support', error));
  // 10.58.2 : aide à distance ouverte sur cet appareil → rappel, écoute des commandes, ou effacement à l'échéance.
  if (read('parcelles.supportAccess')) await import('./support-access-ui.js').then(m => m.resume({sync, state, toast})).catch(error => console.warn('[Parcelles] accès support', error));
}
