// 10.62 — « J’ai lu » : accusés de lecture des fiches (et du DUER plus tard). Une lecture = un enregistrement
// farmKind « readAck », identifiant déterministe par document, version et personne : relire ne duplique rien.
// Ce n’est pas un verrou : la liste sert de rappel, elle n’empêche personne d’utiliser la machine.
import {saveFarmRecord} from './farm-records.js';

export const READ_ACK_KIND = 'readAck';
const part = value => String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const versionOf = value => Math.max(1, Math.floor(Number(value) || 1));

export const ackId = (refId, version, uid) => `ack-${part(refId)}-v${versionOf(version)}-${part(uid || 'local')}`;
// Sans compte (uid vide ou « local »), la personne est reconnue par son nom : deux lecteurs du même appareil ne s’écrasent pas.
const readerKey = (uid, name) => (uid && uid !== 'local' ? uid : `local-${fold(name).replace(/\s+/g, '-')}`);

// Lectures d’un document, la plus récente version d’abord.
export function acksFor(state, refId) {
  return (state?.integrationImports || [])
    .filter(r => !r.deletedAt && r.farmKind === READ_ACK_KIND && r.refId === refId)
    .sort((a, b) => versionOf(b.refVersion) - versionOf(a.refVersion) || (Number(b.at) || 0) - (Number(a.at) || 0));
}

const sameReader = (ack, person) => (person.uid ? ack.authorUid === person.uid : fold(ack.authorName) === fold(person.name));

// people = [{name, uid}] ; status : 'lu' (version courante), 'ancienne' (lu une version plus ancienne), 'attente'.
export function ackStatus(state, {refId, version, people = []} = {}) {
  const current = versionOf(version), acks = acksFor(state, refId);
  const rows = (Array.isArray(people) ? people : []).map(person => {
    const mine = acks.filter(ack => sameReader(ack, person));
    const now = mine.find(ack => versionOf(ack.refVersion) === current), last = mine[0];
    const status = now ? 'lu' : last ? 'ancienne' : 'attente';
    return {name: person.name, uid: person.uid || '', status, at: (now || last)?.at ?? null, refVersion: last ? versionOf(last.refVersion) : null};
  });
  return {
    current, rows, total: rows.length,
    read: rows.filter(row => row.status === 'lu').length,
    outdated: rows.filter(row => row.status === 'ancienne').length
  };
}

// La personne a-t-elle déjà lu cette version ? (reader = {uid, name})
export const hasRead = (state, refId, version, reader) => ackStatus(state, {refId, version, people: [reader]}).rows[0]?.status === 'lu';

// Enregistre « J’ai lu » : source 'app' (membre connecté) ou 'field' (importé du carnet de terrain par la direction).
export async function saveAck(store, {refId, refVersion, authorUid = '', authorName, source = 'app', at = Date.now()} = {}) {
  if (!refId || !String(authorName ?? '').trim()) throw new Error('Lecture non enregistrée : nom manquant.');
  if (!['app', 'field'].includes(source)) throw new Error('Source de lecture inconnue.');
  const version = versionOf(refVersion), uidValue = String(authorUid || '');
  return saveFarmRecord(store, READ_ACK_KIND, {
    name: `Lu : ${String(authorName).trim().slice(0, 60)}`, refId: String(refId).slice(0, 200), refVersion: version,
    authorUid: uidValue, authorName: String(authorName).trim().slice(0, 60), at: Number(at) || Date.now(), source
  }, {id: ackId(refId, version, readerKey(uidValue, authorName))});
}
