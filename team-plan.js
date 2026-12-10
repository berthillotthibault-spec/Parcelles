// 10.60 — Planning de l’équipe : logique pure (grille du jour, créneaux, nouvelle entrée), testable sous node:test.
// Chargé seulement avec team-plan-ui.js (à l’ouverture du planning), hors du budget de démarrage.
import {knownPeople, normalizeName, isAssigned, itemTitle, isoDay} from './team-work.js';

const CLOSED = new Set(['Terminé', 'Terminée', 'Annulé', 'Annulée']);
const cleanName = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const live = list => (Array.isArray(list) ? list : []).filter(item => item && !item.deletedAt);
const kindDate = (item, kind) => String(kind === 'task' ? item.dueDate || '' : item.plannedDate || item.date || '').slice(0, 10);
// Un travail ou une tâche du jour se place à l’heure de startTime (ligne « Sans heure » sinon) et occupe
// les heures jusqu’à endTime (une heure par défaut). La colonne « À répartir » reçoit ce qui n’est confié à personne.
export const PLAN_HOURS = Object.freeze([6, 20]);
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export function hourOf(time) {
  const m = TIME.exec(String(time ?? '').trim());
  return m ? Number(m[1]) : null;
}
const minutesOf = time => {const m = TIME.exec(String(time ?? '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null;};

// Personnes du planning : celles ajoutées à la main (preferences.teamPeople), les membres, les personnes déjà
// désignées et les contacts de l’équipe ; pas les simples opérateurs saisis dans l’historique.
export function planningPeople(data = {}, {members = [], identity = '', extra = []} = {}) {
  const out = new Map();
  for (const name of Array.isArray(extra) ? extra : []) {
    const label = cleanName(name), key = normalizeName(label);
    if (key && !out.has(key)) out.set(key, {name: label, id: ''});
  }
  for (const p of knownPeople(data, {members, identity})) {
    const key = normalizeName(p.name);
    if (p.score >= 1.5 && !out.has(key)) out.set(key, {name: p.name, id: p.id});
  }
  return [...out.values()];
}

export function dayPlanning(data = {}, day = isoDay(), {people = [], person = '', hours = PLAN_HOURS} = {}) {
  const [from, to] = hours;
  const hourList = Array.from({length: Math.max(0, to - from)}, (_, i) => from + i);
  const columns = new Map();
  const column = (key, name, id = '', unassigned = false) => {
    if (!columns.has(key)) columns.set(key, {key, name, id, unassigned, none: [], slots: Object.fromEntries(hourList.map(h => [h, []])), busy: new Set(), count: 0});
    return columns.get(key);
  };
  for (const p of people) column(normalizeName(p.name), cleanName(p.name), p.id || '');
  const loose = [];
  for (const [kind, list] of [['work', data.interventions], ['task', data.tasks]]) {
    for (const item of live(list)) {
      if (kindDate(item, kind) !== day) continue;
      const closed = CLOSED.has(item.status);
      if (!isAssigned(item)) {if (!closed) loose.push({kind, item}); continue;}
      const key = normalizeName(item.assigneeName) || `uid:${item.assigneeId}`;
      const known = [...columns.values()].find(c => c.key === key || (item.assigneeId && c.id === item.assigneeId));
      place(known || column(key, cleanName(item.assigneeName) || 'Sans nom', item.assigneeId || ''), {kind, item, closed});
    }
  }
  function place(col, entry) {
    const start = hourOf(entry.item.startTime);
    col.count++;
    if (start === null || start < from || start >= to) {col.none.push({...entry, start: null, end: null}); return;}
    const endMin = minutesOf(entry.item.endTime), startMin = minutesOf(entry.item.startTime);
    const end = endMin !== null && endMin > startMin ? Math.min(to, Math.ceil(endMin / 60)) : start + 1;
    col.slots[start].push({...entry, start, end});
    for (let h = start + 1; h < end; h++) col.busy.add(h);
  }
  const sortEntries = list => list.sort((a, b) => String(a.item.startTime || '99').localeCompare(String(b.item.startTime || '99')) || String(itemTitle(a.item, a.kind)).localeCompare(itemTitle(b.item, b.kind), 'fr'));
  let cols = [...columns.values()];
  if (loose.length) {const col = column('', 'À répartir', '', true); for (const entry of loose) place(col, {...entry, closed: false}); cols = [col, ...cols];}
  for (const col of cols) {sortEntries(col.none); for (const h of hourList) sortEntries(col.slots[h]);}
  const wanted = normalizeName(person);
  if (wanted) cols = cols.filter(c => c.key === wanted);
  return {day, hours: hourList, columns: cols, people: [...columns.values()].filter(c => !c.unassigned).map(c => ({key: c.key, name: c.name, count: c.count}))};
}

// Créneau horaire : heures « HH:MM », fin après le début. Renvoie {startTime, endTime} ou lève une erreur.
export function planSlot(startTime = '', endTime = '') {
  const a = String(startTime || '').trim(), b = String(endTime || '').trim();
  if (a && minutesOf(a) === null) throw new Error('Heure de début invalide.');
  if (b && minutesOf(b) === null) throw new Error('Heure de fin invalide.');
  if (b && !a) throw new Error('Indiquez l’heure de début.');
  if (a && b && minutesOf(b) <= minutesOf(a)) throw new Error('L’heure de fin doit suivre l’heure de début.');
  return {startTime: a, endTime: b};
}

// Nouvelle entrée du planning : un travail prévu s’il porte sur une parcelle, sinon une tâche (intitulé libre).
export function newPlanEntry({type = '', parcelId = '', day = isoDay(), startTime = '', endTime = '', note = ''} = {}) {
  const title = String(type ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!title) throw new Error('Champ obligatoire : quel travail.');
  const slot = planSlot(startTime, endTime);
  if (parcelId) return {kind: 'work', item: {type: title, parcelId, status: 'À faire', date: day, plannedDate: day, ...slot, note: String(note || '').slice(0, 2000)}};
  return {kind: 'task', item: {title, parcelId: '', dueDate: day, status: 'À faire', priority: 'Normale', ...slot, note: String(note || '').slice(0, 2000)}};
}
