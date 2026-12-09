// 10.58.2 : aide à distance côté appli (chargé à la demande depuis Aide › Support, et au lancement seulement si un accord
// est en cours sur cet appareil). Écrit supportAccess/{id}, écoute les commandes du gérant tant que l'accord court, l'arrête
// à la demande ou à l'échéance (document et éventuelle copie des données supprimés).
import {GRANT_FLAG, COPY_PATH, COMMANDS, grantId, grantDoc, grantActive, pendingCommand, diagnosticOf, untilLabel} from './support-access.js';
import {BUILD_ID} from './utils.js';

const read = () => { try { return JSON.parse(globalThis.localStorage?.getItem(GRANT_FLAG) || 'null'); } catch { return null; } };
const write = value => { try { if (value) globalThis.localStorage?.setItem(GRANT_FLAG, JSON.stringify(value)); else globalThis.localStorage?.removeItem(GRANT_FLAG); } catch { /* stockage interdit */ } };
let unsubscribe = null, running = false;

/** Ce que l'appareil peut demander : connecté, et propriétaire de l'exploitation cloud ouverte (ou exploitation locale). */
export function eligibility(sync) {
  const user = sync?.user;
  if (!user?.uid || !sync?.db || sync?.demoActive) return {ok: false, reason: 'Connectez-vous pour laisser le support vous aider.'};
  const cloud = Boolean(sync.status?.connected && sync.workspaceId);
  if (cloud && sync.member?.role !== 'owner') return {ok: false, reason: 'Seul le propriétaire de l’exploitation peut ouvrir l’accès au support.'};
  return {ok: true, cloud, id: grantId({workspaceId: cloud ? sync.workspaceId : null, uid: user.uid})};
}

export const currentGrant = () => { const g = read(); return grantActive(g) ? g : null; };

async function collectDiagnostic({sync, state}) {
  const runtime = await import('./runtime.js').catch(() => null);
  const diag = await import('./diagnostics.js').catch(() => null);
  const health = await runtime?.storageHealth?.().catch(() => null);
  const sw = await runtime?.serviceWorkerStatus?.().catch(() => null);
  return diagnosticOf({buildId: BUILD_ID, userAgent: globalThis.navigator?.userAgent, online: globalThis.navigator?.onLine !== false,
    estimate: health?.estimate, persisted: health?.persisted, serviceWorker: sw, queue: sync?.queueSummary?.(),
    conflicts: (state?.()?.syncConflicts || []).filter(c => !c.resolvedAt && !c.deletedAt).length, errors: diag?.getRecordedErrors?.() || [],
    width: globalThis.innerWidth, height: globalThis.innerHeight, standalone: globalThis.matchMedia?.('(display-mode: standalone)')?.matches});
}

/** Ouvre l'accès pour 24 h ; copy : envoie aussi une copie des données d'une exploitation locale (sinon invisibles). */
export async function grant({sync, state, store, toast, copy = false}) {
  const check = eligibility(sync);
  if (!check.ok) throw new Error(check.reason);
  const fb = globalThis.firebase, uid = sync.user.uid;
  const doc = grantDoc({uid, workspaceId: check.cloud ? sync.workspaceId : null, farmName: state()?.preferences?.farmName || sync.workspace?.name || '',
    diagnostic: await collectDiagnostic({sync, state}), copy});
  // Copie d'une exploitation locale : facultative. Si elle ne peut pas partir (stockage indisponible, trop volumineuse),
  // l'accès s'ouvre quand même avec le seul diagnostic, et l'utilisateur en est prévenu.
  let copyFailed = false;
  if (doc.copy) {
    try {
      const data = JSON.stringify(store?.snapshot?.() ?? state());
      if (data.length > 50 * 1024 * 1024) throw new Error('trop volumineuse');
      if (!sync.storage?.ref) throw new Error('stockage indisponible');
      await sync.storage.ref(COPY_PATH(uid)).putString(data, 'raw', {contentType: 'application/json'});
    } catch (error) {
      console.warn('[Parcelles] copie pour le support', error);
      doc.copy = false; copyFailed = true;
    }
  }
  await sync.db.collection('supportAccess').doc(check.id).set({...doc, grantedAt: fb.firestore.FieldValue.serverTimestamp()});
  write({id: check.id, uid, expiresAt: doc.expiresAt, copy: doc.copy});
  listen({sync, state, toast});
  return {id: check.id, expiresAt: doc.expiresAt, copyFailed};
}

/** Arrête l'accès : document et copie supprimés (l'échéance a le même effet au lancement suivant). */
export async function stop({sync, silent = false, toast} = {}) {
  const g = read();
  unsubscribe?.(); unsubscribe = null;
  write(null);
  if (!g || !sync?.db) return false;
  await sync.db.collection('supportAccess').doc(g.id).delete().catch(error => console.warn('[Parcelles] accès support', error));
  if (g.copy) await sync.storage?.ref(COPY_PATH(g.uid)).delete().catch(() => {});
  if (!silent) toast?.('Accès du support arrêté.', 'success');
  return true;
}

/** Commandes du gérant, exécutées une fois chacune et signalées à l'utilisateur. */
async function run(type, {sync, state, toast, ref}) {
  if (running) return;
  running = true;
  try {
    toast?.(`Le support : ${COMMANDS[type].toLowerCase()}.`, 'info');
    const fb = globalThis.firebase, done = extra => ref.update({commandDoneAt: fb.firestore.FieldValue.serverTimestamp(), ...extra});
    if (type === 'resync') { await sync.sync?.(); await done({diagnostic: await collectDiagnostic({sync, state})}); return; }
    if (type === 'diagnostic') { await done({diagnostic: await collectDiagnostic({sync, state})}); return; }
    await done({});
    if (type === 'clear-cache') await (await import('./runtime.js')).clearAppCaches().catch(() => []);
    setTimeout(() => globalThis.location?.reload(), 1500);
  } catch (error) { console.warn('[Parcelles] commande du support', error); }
  finally { running = false; }
}

function listen({sync, state, toast}) {
  const g = read();
  if (!g || !sync?.db || unsubscribe) return;
  const ref = sync.db.collection('supportAccess').doc(g.id);
  unsubscribe = ref.onSnapshot(snap => {
    if (!snap.exists) { unsubscribe?.(); unsubscribe = null; write(null); toast?.('L’accès du support est terminé.', 'info'); return; }
    const data = snap.data();
    if (!grantActive(data)) { stop({sync, silent: true}); return; }
    const type = pendingCommand(data);
    if (type && !snap.metadata?.hasPendingWrites) run(type, {sync, state, toast, ref});
  }, error => { console.warn('[Parcelles] accès support', error); unsubscribe = null; });
}

/** Au lancement (seulement si un accord a été ouvert ici) : échu → effacé ; en cours → rappel et écoute des commandes. */
export async function resume({sync, state, toast}) {
  const g = read();
  if (!g || !sync?.user || g.uid !== sync.user.uid) return false;
  if (!grantActive(g)) { await stop({sync, silent: true}); return false; }
  listen({sync, state, toast});
  toast?.(`Le support a accès à vos données ${untilLabel(g.expiresAt)}.`, 'info', {label: 'Arrêter', run: () => stop({sync, toast})}, {persist: true});
  return true;
}
