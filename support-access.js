// 10.58.2 : aide à distance, AVEC l'accord de l'utilisateur (logique pure, partagée avec admin.html).
// Le propriétaire d'une exploitation cloud (ou le titulaire d'une exploitation locale) crée supportAccess/{id} pour 24 h au
// plus : le gérant peut alors lire et corriger les fiches de cette exploitation (firestore.rules supportGranted) et lui
// envoyer quelques commandes (synchroniser, recharger, nettoyer le cache, renvoyer le diagnostic). L'utilisateur voit que
// l'accès est ouvert et peut l'arrêter à tout moment ; il s'arrête seul à l'échéance.

export const GRANT_HOURS = 24;
export const GRANT_MS = GRANT_HOURS * 3600000;
export const COMMANDS = Object.freeze({
  resync: 'Synchroniser maintenant', diagnostic: 'Renvoyer le diagnostic', reload: 'Recharger l’appli', 'clear-cache': 'Nettoyer le cache et recharger'
});
export const GRANT_FLAG = 'parcelles.supportAccess';
export const COPY_PATH = uid => `supportCopies/${uid}/copie.json`;

// Téléchargement authentifié à chaque lecture : pas de création de lien réutilisable.
export async function readSupportCopy({bucket,uid,user,fetchImpl=globalThis.fetch}={}){
  if(!/^[a-z0-9._-]{3,222}$/.test(String(bucket||''))||typeof uid!=='string'||!uid||uid.includes('/')||!user?.getIdToken)throw new Error('Copie d’assistance indisponible.');
  const url=new URL(`https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(COPY_PATH(uid))}`);
  url.searchParams.set('alt','media');
  const token=await user.getIdToken();
  if(!token)throw new Error('Session d’assistance indisponible.');
  const r=await fetchImpl(url.href,{headers:{Authorization:`Firebase ${token}`},cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!r.ok)throw new Error('Lecture de la copie refusée ou accord expiré.');
  return r.json();
}

const ms = v => typeof v === 'number' ? v : typeof v?.toMillis === 'function' ? v.toMillis() : Number(v) || 0;
const short = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Identifiant de l'accord : l'exploitation cloud, ou « local-{uid} » (même clé que les lignes locales du gérant). */
export const grantId = ({workspaceId, uid}) => workspaceId ? String(workspaceId) : `local-${uid}`;

/** Document de l'accord (sans grantedAt, posé à l'heure du serveur par l'appelant) ; mêmes limites que firestore.rules. */
export function grantDoc({uid, workspaceId = null, farmName = '', diagnostic = {}, copy = false, now = Date.now()}) {
  return {uid, workspaceId: workspaceId || null, farmName: short(farmName, 120), expiresAt: now + GRANT_MS, diagnostic, copy: Boolean(copy && !workspaceId)};
}
export const grantActive = (g, now = Date.now()) => Boolean(g) && ms(g.expiresAt) > now;

/** Commande en attente : posée par le gérant après la dernière exécutée. */
export function pendingCommand(g) {
  const c = g?.command;
  return c && COMMANDS[c.type] && ms(c.at) > ms(g.commandDoneAt) ? c.type : null;
}

/** Diagnostic compact envoyé au gérant (aucune donnée agricole) : ≤ 20 champs, textes bornés. */
export function diagnosticOf({buildId = '', userAgent = '', online = true, estimate = null, persisted = false, serviceWorker = null, queue = null,
  conflicts = 0, errors = [], width = 0, height = 0, standalone = false} = {}) {
  const mb = n => Number.isFinite(Number(n)) ? Math.round(Number(n) / 1048576) : null;
  return {
    build: short(buildId, 60), device: short(userAgent, 200), screen: `${Number(width) || 0}×${Number(height) || 0}`, installed: Boolean(standalone),
    online: Boolean(online), storageMb: mb(estimate?.usage), quotaMb: mb(estimate?.quota), persisted: Boolean(persisted),
    serviceWorker: short(serviceWorker ? (serviceWorker.registered ? (serviceWorker.controller ? 'actif' : 'enregistré, pas encore actif') : serviceWorker.supported === false ? 'non pris en charge' : 'absent') : 'inconnu', 60),
    pendingSync: Number(queue?.pending ?? queue?.total ?? 0) || 0, conflicts: Number(conflicts) || 0,
    errors: (errors || []).slice(0, 5).map(e => ({at: Number(e.createdAt) || 0, message: short(e.message, 200)})),
    at: Date.now()
  };
}

/** « jusqu'à 14:30 » ou « jusqu'à demain 14:30 ». */
export function untilLabel(expiresAt, now = Date.now()) {
  const end = new Date(ms(expiresAt)), today = new Date(now);
  const time = end.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
  return end.toDateString() === today.toDateString() ? `jusqu’à ${time}` : `jusqu’à demain ${time}`;
}
