// Phase 9 (10.57) : interface du gérant (admin.html), logique pure. Clients = exploitations cloud, contacts = propriétaires
// et membres, chiffre d'affaires CALCULÉ sur les forfaits déclarés (pricing.js) : aucun paiement n'est branché, les montants
// sont théoriques (premier débit à la fin de l'essai, puis chaque mois ou chaque année ; un essai résilié ne rapporte rien).
import {PLANS, planById, planPrice, isSubscription, subscriptionStatus, addMonths} from './pricing.js';

export const STATE_LABELS = Object.freeze({none: 'Sans forfait', trial: 'Essai', canceled: 'Essai résilié', active: 'Abonné', ended: 'Résilié'});
export const SUPPORT_LABELS = Object.freeze({nouveau: 'Nouveau', 'en-cours': 'En cours', resolu: 'Résolu'});
export const REPLY_MAX = 4000;

const text = value => String(value ?? '').trim();
const ms = value => typeof value === 'number' ? value : typeof value?.toMillis === 'function' ? value.toMillis() : Number(value) || 0;

/** État d'un forfait vu par le gérant : comme subscriptionStatus, mais un essai résilié et terminé devient « ended ». */
export function adminState(sub, {now = Date.now()} = {}) {
  if (!isSubscription(sub)) return 'none';
  if (sub.canceledAt && now >= sub.trialEndsAt) return 'ended';
  return subscriptionStatus(sub, {now}).state;
}

/** Échéances théoriques d'un forfait jusqu'à `until` inclus : [{at, amount}]. Aucune pour un essai résilié. */
export function paymentSchedule(sub, {until = Date.now()} = {}) {
  if (!isSubscription(sub) || sub.canceledAt) return [];
  const price = planPrice(planById(sub.plan), sub.cycle);
  const step = sub.cycle === 'annual' ? 12 : 1;
  const out = [];
  for (let k = 0; k < 1200; k++) {
    const at = addMonths(sub.trialEndsAt, k * step);
    if (at > until) break;
    out.push({at, amount: price.billed});
  }
  return out;
}

const monthKey = time => { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const monthStart = (time, delta = 0) => { const d = new Date(time); return new Date(d.getFullYear(), d.getMonth() + delta, 1).getTime(); };

/**
 * Encaissements théoriques par mois : `back` mois passés (mois en cours compris) puis `ahead` mois de prévision.
 * La prévision compte les essais en cours non résiliés comme s'ils devenaient payants à leur fin.
 */
export function monthlyRevenue(subs, {now = Date.now(), back = 12, ahead = 6} = {}) {
  const first = monthStart(now, -(back - 1));
  const end = monthStart(now, ahead + 1) - 1;
  const months = [];
  for (let i = 0; i < back + ahead; i++) {
    const start = monthStart(first, i);
    months.push({key: monthKey(start), start, amount: 0, forecast: start > now,
      label: new Date(start).toLocaleDateString('fr-FR', {month: 'short', year: '2-digit'})});
  }
  const byKey = new Map(months.map(m => [m.key, m]));
  for (const sub of subs) {
    for (const p of paymentSchedule(sub, {until: end})) {
      const m = byKey.get(monthKey(p.at));
      if (m && p.at >= first) m.amount = round2(m.amount + p.amount);
    }
  }
  return months;
}

const round2 = value => Math.round(value * 100) / 100;

/** Membres encore actifs (date de fin d'accès absente ou à venir), groupés par exploitation. */
function membersByWorkspace(members, now) {
  const map = new Map();
  for (const m of members || []) {
    if (!m?.workspaceId) continue;
    if (m.memberExpiresAt && ms(m.memberExpiresAt) <= now) continue;
    if (!map.has(m.workspaceId)) map.set(m.workspaceId, []);
    map.get(m.workspaceId).push(m);
  }
  return map;
}

/** Fiches de compte (profiles/{uid}, 10.57.1) par uid, dates en ms. */
export function profilesByUid(profiles) {
  return new Map((profiles || []).filter(p => p?.uid).map(p => [p.uid, {...p, lastSeenAt: ms(p.lastSeenAt), createdAt: ms(p.createdAt)}]));
}

/** Usage le plus récent d'une exploitation parmi les fiches de ses membres : {parcels, hectares, at}. */
function usageFor(key, uids, profiles) {
  let best = null;
  for (const uid of uids) {
    const u = profiles.get(uid)?.usage?.[key];
    if (u && (!best || (Number(u.at) || 0) > (Number(best.at) || 0))) best = u;
  }
  return best ? {parcels: Number(best.parcels) || 0, hectares: Number(best.hectares) || 0} : null;
}

/**
 * Une ligne par exploitation cloud, plus une par exploitation locale dont le compte a déclaré un forfait (fiche de compte) :
 * propriétaire, membres, forfait, état, montants, dernière visite d'un membre, parcelles et surface. Triée par nom.
 */
export function buildClients(workspaces, members, {now = Date.now(), profiles = []} = {}) {
  const byWs = membersByWorkspace(members, now);
  const prof = profiles instanceof Map ? profiles : profilesByUid(profiles);
  const localRows = [...prof.values()].filter(p => isSubscription(p.localSubscription)).map(p => ({
    id: `local-${p.uid}`, local: true, name: `Exploitation locale de ${text(p.displayName) || text(p.email) || 'compte sans nom'}`,
    ownerUid: p.uid, createdAt: p.createdAt, updatedAt: p.lastSeenAt, subscription: p.localSubscription,
    members: [{uid: p.uid, email: text(p.email), displayName: text(p.displayName), role: 'owner'}]
  }));
  return [...(workspaces || []), ...localRows].map(ws => {
    const list = ws.local ? ws.members.map(m => ({...m, workspaceId: ws.id})) : byWs.get(ws.id) || [];
    const owner = list.find(m => m.uid === ws.ownerUid) || list.find(m => m.role === 'owner') || null;
    const sub = isSubscription(ws.subscription) ? ws.subscription : null;
    const state = adminState(sub, {now});
    const plan = sub ? planById(sub.plan) : null;
    const price = plan ? planPrice(plan, sub.cycle) : null;
    const status = sub ? subscriptionStatus(sub, {now, members: list.length}) : null;
    return {
      id: ws.id, name: text(ws.name) || 'Exploitation sans nom', createdAt: ms(ws.createdAt), updatedAt: ms(ws.updatedAt),
      ownerUid: ws.ownerUid || owner?.uid || '', ownerName: text(owner?.displayName), ownerEmail: text(owner?.email),
      memberCount: list.length, members: list.map(m => ({uid: m.uid, email: text(m.email), name: text(m.displayName), role: m.role || ''})),
      state, plan: plan?.id || '', planName: plan?.name || '', cycle: sub?.cycle || '',
      startedAt: sub?.startedAt || 0, trialEndsAt: sub?.trialEndsAt || 0, commitmentEndsAt: sub?.commitmentEndsAt || 0, canceledAt: sub?.canceledAt || 0,
      perMonth: price?.perMonth || 0, billed: price?.billed || 0,
      mrr: state === 'active' ? price.perMonth : 0,
      overLimit: Boolean(status?.overLimit), subscription: sub, local: Boolean(ws.local),
      lastSeenAt: Math.max(0, ...list.map(m => prof.get(m.uid)?.lastSeenAt || 0)),
      usage: usageFor(ws.local ? 'local' : ws.id, list.map(m => m.uid), prof)
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Chiffres du tableau de bord. */
export function summarize(rows, {now = Date.now(), soonDays = 30} = {}) {
  const count = state => rows.filter(r => r.state === state).length;
  const mrr = round2(rows.reduce((sum, r) => sum + r.mrr, 0));
  const pipeline = round2(rows.filter(r => r.state === 'trial').reduce((sum, r) => sum + r.perMonth, 0));
  const subs = rows.map(r => r.subscription).filter(Boolean);
  const collected = round2(subs.flatMap(s => paymentSchedule(s, {until: now})).reduce((sum, p) => sum + p.amount, 0));
  const thisMonth = monthStart(now);
  const collectedThisMonth = round2(subs.flatMap(s => paymentSchedule(s, {until: now})).filter(p => p.at >= thisMonth).reduce((sum, p) => sum + p.amount, 0));
  const byPlan = PLANS.map(plan => {
    const mine = rows.filter(r => r.plan === plan.id && ['trial', 'active', 'canceled'].includes(r.state));
    return {id: plan.id, name: plan.name, trial: mine.filter(r => r.state === 'trial').length,
      active: mine.filter(r => r.state === 'active').length, mrr: round2(mine.reduce((sum, r) => sum + r.mrr, 0))};
  });
  const trialsEndingSoon = rows.filter(r => r.state === 'trial' && r.trialEndsAt - now <= soonDays * 86400000)
    .sort((a, b) => a.trialEndsAt - b.trialEndsAt);
  const decided = count('active') + count('ended');
  const inactiveTrials = rows.filter(r => r.state === 'trial' && isInactive(r, {now, days: 7})).sort((a, b) => a.lastSeenAt - b.lastSeenAt);
  return {
    total: rows.length, none: count('none'), trial: count('trial'), canceled: count('canceled'), active: count('active'), ended: count('ended'),
    mrr, arr: round2(mrr * 12), pipeline, collected, collectedThisMonth, byPlan, trialsEndingSoon, inactiveTrials,
    local: rows.filter(r => r.local).length,
    conversion: decided ? Math.round(count('active') / decided * 100) : null,
    overLimit: rows.filter(r => r.overLimit).length
  };
}

/** Inactif : aucune visite connue depuis `days` jours (fiche de compte présente ; sans fiche, on ne sait pas). */
export function isInactive(row, {now = Date.now(), days = 14} = {}) {
  return row.lastSeenAt > 0 && now - row.lastSeenAt > days * 86400000;
}

/** Comptes connus : fiches de compte et membres ; ceux qui n'ont aucune exploitation cloud. */
export function accountStats(members, profiles = [], {now = Date.now(), days = 30} = {}) {
  const prof = profiles instanceof Map ? profiles : profilesByUid(profiles);
  const inCloud = new Set((members || []).map(m => m.uid));
  const all = new Set([...inCloud, ...prof.keys()]);
  const seen = [...prof.values()].filter(p => p.lastSeenAt && now - p.lastSeenAt <= days * 86400000).length;
  return {total: all.size, withoutCloud: [...prof.keys()].filter(uid => !inCloud.has(uid)).length, activeMonth: seen, withProfile: prof.size};
}

/** Recherche et filtre d'état ('all', 'inactive', 'local' ou un état). */
export function filterClients(rows, {query = '', state = 'all', tag = '', now = Date.now()} = {}) {
  const q = fold(query), t = fold(tag);
  return rows.filter(r => (state === 'all' || r.state === state || (state === 'inactive' && isInactive(r, {now})) || (state === 'local' && r.local))
    && (!t || (r.tags || []).some(x => fold(x) === t))
    && (!q || fold([r.name, r.ownerName, r.ownerEmail, r.planName, ...(r.tags || []), ...r.members.map(m => m.email + ' ' + m.name)].join(' ')).includes(q)));
}

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Contacts uniques par adresse : membres des exploitations (rôle par exploitation) et auteurs de messages au support
 * qui ont laissé une adresse. Les propriétaires d'abord, puis par nom.
 */
export function buildContacts(rows, messages = [], profiles = []) {
  const map = new Map();
  const add = (email, data) => {
    const key = fold(email);
    if (!key || !key.includes('@')) return null;
    if (!map.has(key)) map.set(key, {email: text(email).toLowerCase(), name: '', uids: new Set(), workspaces: [], owner: false, messages: 0, plans: new Set(), lastSeenAt: 0});
    const c = map.get(key);
    if (!c.name && data.name) c.name = data.name;
    if (data.uid) c.uids.add(data.uid);
    return c;
  };
  for (const r of rows) {
    for (const m of r.members) {
      const c = add(m.email, m);
      if (!c) continue;
      c.workspaces.push({id: r.id, name: r.name, role: m.role});
      if (m.role === 'owner') { c.owner = true; if (r.planName && r.state !== 'none' && r.state !== 'ended') c.plans.add(r.planName); }
    }
  }
  for (const p of profiles instanceof Map ? profiles.values() : profiles) {
    const c = add(p.email, {uid: p.uid, name: text(p.displayName)});
    if (c) c.lastSeenAt = Math.max(c.lastSeenAt || 0, ms(p.lastSeenAt));
  }
  const byUid = new Map();
  for (const c of map.values()) for (const uid of c.uids) byUid.set(uid, c);
  for (const msg of messages) {
    const c = (msg.contactEmail && add(msg.contactEmail, {uid: msg.uid})) || byUid.get(msg.uid);
    if (c) c.messages++;
  }
  return [...map.values()].map(c => ({...c, uids: [...c.uids], plans: [...c.plans]}))
    .sort((a, b) => Number(b.owner) - Number(a.owner) || (a.name || a.email).localeCompare(b.name || b.email, 'fr'));
}

export function filterContacts(contacts, {query = '', owners = false} = {}) {
  const q = fold(query);
  return contacts.filter(c => (!owners || c.owner) && (!q || fold([c.email, c.name, ...c.workspaces.map(w => w.name)].join(' ')).includes(q)));
}

/** Messages du support : dates en ms, auteur retrouvé par son uid, plus récents d'abord. */
export function buildMessages(messages, contacts = []) {
  const byUid = new Map();
  for (const c of contacts) for (const uid of c.uids) byUid.set(uid, c);
  return (messages || []).map(m => {
    const author = byUid.get(m.uid);
    return {...m, createdAt: ms(m.createdAt), repliedAt: ms(m.repliedAt), authorName: author?.name || '', authorEmail: author?.email || '',
      replyTo: text(m.contactEmail) || author?.email || ''};
  }).sort((a, b) => b.createdAt - a.createdAt);
}

export function supportCounts(messages) {
  const counts = {nouveau: 0, 'en-cours': 0, resolu: 0, all: messages.length};
  for (const m of messages) if (m.status in counts) counts[m.status]++;
  return counts;
}

/** Réponse du gérant : mêmes limites que firestore.rules (1 à 4000 caractères). */
export function validateReply(value) {
  const body = text(value);
  if (!body) return {ok: false, error: 'Écrivez la réponse.'};
  if (body.length > REPLY_MAX) return {ok: false, error: `Réponse trop longue (${body.length} caractères, ${REPLY_MAX} au plus).`};
  return {ok: true, value: body};
}

/** CSV pour Excel en français : séparateur « ; », BOM, guillemets doublés, formules neutralisées. */
export function toCsv(rows, columns) {
  const cell = value => {
    let s = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map(c => cell(c.label)).join(';'), ...rows.map(r => columns.map(c => cell(c.value(r))).join(';'))];
  return '﻿' + lines.join('\r\n');
}

// ——— 10.57.2 : actions du gérant sur un forfait (cloud seulement ; un forfait local reste sur l'appareil) ———
export const SUB_ACTIONS = Object.freeze({
  'extend-trial': 'Essai prolongé de 15 jours', 'offer-month': 'Un mois offert', 'change-plan': 'Forfait corrigé'
});
const stamp = (sub, uid, now) => ({...sub, declaredAt: now, declaredBy: uid});

/** Actions possibles selon l'état : prolonger un essai en cours, offrir un mois (essai ou abonné), corriger le forfait. */
export function availableActions(row, {now = Date.now()} = {}) {
  if (!row?.subscription || row.local) return [];
  const state = adminState(row.subscription, {now});
  return [state === 'trial' && 'extend-trial', ['trial', 'active'].includes(state) && 'offer-month', state !== 'ended' && 'change-plan'].filter(Boolean);
}

/**
 * Nouveau forfait après une action du gérant. L'essai prolongé et le mois offert décalent la fin de l'essai (donc le
 * premier débit et tous les suivants) et la fin de l'engagement d'autant ; corriger garde toutes les dates.
 */
export function applySubscriptionAction(sub, action, {uid, now = Date.now(), plan, cycle, days = 15} = {}) {
  if (!isSubscription(sub)) throw new Error('Aucun forfait à modifier.');
  if (!uid) throw new Error('Gérant inconnu.');
  let next;
  if (action === 'extend-trial') {
    if (adminState(sub, {now}) !== 'trial') throw new Error('L’essai n’est plus en cours.');
    next = {...sub, trialEndsAt: sub.trialEndsAt + days * 86400000, commitmentEndsAt: sub.commitmentEndsAt + days * 86400000};
  } else if (action === 'offer-month') {
    if (!['trial', 'active'].includes(adminState(sub, {now}))) throw new Error('Mois offert : seulement pendant l’essai ou l’abonnement.');
    next = {...sub, trialEndsAt: addMonths(sub.trialEndsAt, 1), commitmentEndsAt: addMonths(sub.commitmentEndsAt, 1)};
  } else if (action === 'change-plan') {
    if (!planById(plan)) throw new Error('Forfait inconnu.');
    next = {...sub, plan, cycle: cycle === 'annual' ? 'annual' : 'monthly'};
    if (next.plan === sub.plan && next.cycle === sub.cycle) throw new Error('Forfait inchangé.');
  } else throw new Error('Action inconnue.');
  next = stamp(next, uid, now);
  if (!isSubscription(next)) throw new Error('Forfait incohérent.');
  return next;
}

/** Ligne du journal du gérant (mêmes limites que firestore.rules adminLog). */
export function logEntry(action, target, label = '', detail = '') {
  return {action: text(action).slice(0, 40), target: text(target).slice(0, 200), label: text(label).slice(0, 200), detail: text(detail).slice(0, 1000)};
}

/** Résumé lisible d'un changement de forfait pour le journal. */
export function describeChange(before, after) {
  const plan = s => `${planById(s.plan)?.name || s.plan} ${s.cycle === 'annual' ? 'annuel' : 'mensuel'}`;
  const parts = [];
  if (before.plan !== after.plan || before.cycle !== after.cycle) parts.push(`${plan(before)} → ${plan(after)}`);
  if (before.trialEndsAt !== after.trialEndsAt) parts.push(`fin d’essai ${dateFr(before.trialEndsAt)} → ${dateFr(after.trialEndsAt)}`);
  if (before.commitmentEndsAt !== after.commitmentEndsAt) parts.push(`engagement jusqu’au ${dateFr(after.commitmentEndsAt)}`);
  return parts.join(' ; ');
}

// ——— 10.57.2 : conversation du support ———
/** Échanges d'un message, du plus ancien au plus récent ; l'ancienne réponse unique (10.57.0) compte comme le premier. */
export function threadFor(message, entries = []) {
  const list = entries.map(e => ({...e, createdAt: ms(e.createdAt)})).sort((a, b) => a.createdAt - b.createdAt);
  if (message?.reply && !list.some(e => e.by === 'admin')) list.unshift({by: 'admin', body: message.reply, createdAt: ms(message.repliedAt), legacy: true});
  return list;
}

/** Recherche dans les messages : texte, auteur, adresse, échanges et note interne ; accents et casse ignorés. */
export function searchMessages(messages, query, {threads = new Map(), notes = new Map()} = {}) {
  const q = fold(query);
  if (!q) return messages;
  return messages.filter(m => fold([m.body, m.authorName, m.authorEmail, m.contactEmail, m.topic, notes.get(m.id),
    ...(threads.get(m.id) || []).map(e => e.body)].join(' ')).includes(q));
}

// ——— 10.58.0 : support plus rapide (ancienneté, délais, regroupement, encadré client, réponses types, cache) ———
const HOUR = 3600000;
/** Dernière intervention de l'utilisateur (message ou relance) restée sans réponse du gérant : depuis quand il attend. */
export function waitingSince(m) {
  if (!m || m.status === 'resolu') return 0;
  const lastUser = Math.max(ms(m.createdAt), ms(m.followUpAt));
  return lastUser > ms(m.repliedAt) ? lastUser : 0;
}
export const isLate = (m, {now = Date.now(), hours = 48} = {}) => { const since = waitingSince(m); return Boolean(since) && now - since >= hours * HOUR; };
/** « 3 h », « 2 j » : temps d'attente lisible. */
export function waitLabel(duration) {
  const h = Math.max(0, Math.round(duration / HOUR));
  return h < 1 ? 'moins d’une heure' : h < 48 ? `${h} h` : `${Math.round(h / 24)} j`;
}
/** Tri du support : « recent » (plus récents d'abord) ou « waiting » (plus longue attente d'abord, puis les autres). */
export function sortMessages(messages, order = 'recent') {
  if (order !== 'waiting') return [...messages].sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
  return [...messages].sort((a, b) => (waitingSince(a) || Infinity) - (waitingSince(b) || Infinity) || ms(b.createdAt) - ms(a.createdAt));
}
/**
 * Délai de première réponse sur les messages des `days` derniers jours : firstRepliedAt (10.58.0), sinon repliedAt quand
 * l'utilisateur n'a jamais relancé (c'est alors la seule réponse). Moyenne et médiane en ms, nombre en attente, la plus vieille attente.
 */
export function responseStats(messages, {now = Date.now(), days = 30} = {}) {
  const delays = [];
  let waiting = 0, oldest = 0;
  for (const m of messages || []) {
    const since = waitingSince(m);
    if (since) { waiting++; oldest = Math.max(oldest, now - since); }
    const created = ms(m.createdAt);
    if (!created || created < now - days * 86400000) continue;
    const first = ms(m.firstRepliedAt) || (!ms(m.followUpAt) ? ms(m.repliedAt) : 0);
    if (first > created) delays.push(first - created);
  }
  delays.sort((a, b) => a - b);
  const mid = delays.length >> 1;
  return {answered: delays.length, waiting, oldest,
    average: delays.length ? Math.round(delays.reduce((s, d) => s + d, 0) / delays.length) : null,
    median: delays.length ? (delays.length % 2 ? delays[mid] : Math.round((delays[mid - 1] + delays[mid]) / 2)) : null};
}
/** Vue « Par personne » : messages regroupés par auteur (uid), le groupe qui attend le plus longtemps d'abord. */
export function groupByAuthor(messages) {
  const groups = new Map();
  for (const m of messages || []) {
    const key = m.uid || m.replyTo || m.id;
    if (!groups.has(key)) groups.set(key, {key, name: m.authorName || '', email: m.authorEmail || m.replyTo || '', messages: [], waiting: 0, latest: 0});
    const g = groups.get(key);
    g.messages.push(m);
    const since = waitingSince(m);
    if (since && (!g.waiting || since < g.waiting)) g.waiting = since;
    g.latest = Math.max(g.latest, ms(m.createdAt));
  }
  return [...groups.values()].map(g => ({...g, messages: sortMessages(g.messages)}))
    .sort((a, b) => (a.waiting || Infinity) - (b.waiting || Infinity) || b.latest - a.latest);
}
/** Encadré client d'un message : exploitations de l'auteur (forfait, état), fiche de compte (visite, version, surface). */
export function clientCardFor(message, rows = [], profiles = new Map()) {
  const uid = message?.uid;
  if (!uid) return null;
  const profile = profiles instanceof Map ? profiles.get(uid) : (profiles || []).find(p => p.uid === uid);
  const farms = rows.filter(r => r.members?.some(m => m.uid === uid)).map(r => ({
    id: r.id, name: r.name, local: Boolean(r.local), role: r.members.find(m => m.uid === uid)?.role || '', state: r.state, planName: r.planName || '',
    usage: r.usage || null, owner: r.ownerUid === uid}));
  const owned = farms.filter(f => f.owner);
  const main = owned.find(f => f.state === 'active') || owned.find(f => f.state === 'trial') || owned[0] || farms[0] || null;
  const usage = farms.reduce((sum, f) => f.usage ? {parcels: sum.parcels + (f.usage.parcels || 0), hectares: Math.round((sum.hectares + (f.usage.hectares || 0)) * 10) / 10} : sum, {parcels: 0, hectares: 0});
  return {uid, farms, main, usage: farms.some(f => f.usage) ? usage : null,
    lastSeenAt: ms(profile?.lastSeenAt), appVersion: text(profile?.appVersion) || text(message.appVersion), device: text(message.device)};
}

// Réponses types : {nom} devient le prénom (ou le nom) de l'auteur.
export const TEMPLATE_TITLE_MAX = 80;
export function validateTemplate({title, body} = {}) {
  const t = text(title), b = text(body);
  if (!t) return {ok: false, error: 'Donnez un titre à la réponse type.'};
  if (t.length > TEMPLATE_TITLE_MAX) return {ok: false, error: `Titre trop long (${TEMPLATE_TITLE_MAX} caractères au plus).`};
  if (!b) return {ok: false, error: 'Écrivez le texte de la réponse type.'};
  if (b.length > REPLY_MAX) return {ok: false, error: `Texte trop long (${REPLY_MAX} caractères au plus).`};
  return {ok: true, value: {title: t, body: b}};
}
export function fillTemplate(body, {name = ''} = {}) {
  const first = text(name).split(/\s+/)[0] || '';
  return String(body || '').replace(/\{nom\}/g, first).replace(/ +([,.!?])/g, '$1').replace(/Bonjour ,/g, 'Bonjour,');
}

/** Valeurs Firestore → JSON : dates (Timestamp) en ms, sous-objets parcourus. */
export function plain(value) {
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}
// Cache de session de l'espace gérant (sessionStorage) : rouvrir la page ou changer d'onglet ne relit pas tout Firestore.
export const CACHE_MAX_AGE = 30 * 60000;
export function serializeCache(data, loadedAt) {
  return JSON.stringify({v: 1, loadedAt, data: {...plain({...data, reported: undefined}), reported: [...(data.reported || new Map())].map(([k, v]) => [k, plain(v)])}});
}
export function restoreCache(json, {now = Date.now(), maxAge = CACHE_MAX_AGE} = {}) {
  try {
    const c = JSON.parse(json || 'null');
    if (!c || c.v !== 1 || !(now - c.loadedAt < maxAge) || !c.data) return null;
    return {loadedAt: c.loadedAt, data: {...c.data, reported: new Map(c.data.reported || [])}};
  } catch { return null; }
}
/** Fiches de compte relues depuis la dernière lecture : remplacent les anciennes, par uid. */
export function mergeById(list, fresh, key = 'uid') {
  const map = new Map((list || []).map(x => [x[key], x]));
  for (const x of fresh || []) map.set(x[key], x);
  return [...map.values()];
}

// ——— 10.58.1 : pilotage (versions, fidélité, résiliations, fonctions), demandes RGPD, étiquettes ———
const DAY_MS = 86400000;
/** « 2026.12.09-v10.57.1 » → « 10.57.1 » (les fiches anciennes ont parfois déjà la forme courte). */
export function versionLabel(value) {
  const v = text(value);
  const m = v.match(/-v([0-9][0-9.]*)$/);
  return m ? m[1] : v || '?';
}
const versionParts = v => versionLabel(v).split('.').map(n => Number(n) || 0);
export function compareVersions(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
/** Versions installées (fiches de compte), la plus récente d'abord ; comptes venus depuis `days` jours mais pas à jour. */
export function versionStats(profiles, {current = '', now = Date.now(), days = 30} = {}) {
  const list = [...(profiles instanceof Map ? profiles.values() : profiles || [])].filter(p => text(p.appVersion));
  const cur = versionLabel(current), map = new Map();
  for (const p of list) {
    const v = versionLabel(p.appVersion), recent = now - ms(p.lastSeenAt) <= days * DAY_MS;
    if (!map.has(v)) map.set(v, {version: v, count: 0, recent: 0});
    const g = map.get(v); g.count++; if (recent) g.recent++;
  }
  const versions = [...map.values()].sort((a, b) => compareVersions(b.version, a.version));
  const outdated = list.filter(p => versionLabel(p.appVersion) !== cur && now - ms(p.lastSeenAt) <= days * DAY_MS)
    .sort((a, b) => ms(b.lastSeenAt) - ms(a.lastSeenAt));
  return {current: cur, total: list.length, upToDate: map.get(cur)?.count || 0, versions, outdated};
}
/**
 * Fidélité par mois d'inscription : part des comptes revenus au moins 7, 30, 90 jours après leur inscription.
 * Indicateur approché (seule la dernière visite est connue) ; null quand aucun compte du mois n'a encore cet âge.
 */
export function retentionCohorts(profiles, {now = Date.now(), months = 6, marks = [7, 30, 90]} = {}) {
  const list = [...(profiles instanceof Map ? profiles.values() : profiles || [])].filter(p => ms(p.createdAt));
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = monthStart(now, -i), end = monthStart(now, 1 - i);
    const cohort = list.filter(p => ms(p.createdAt) >= start && ms(p.createdAt) < end);
    out.push({start, label: new Date(start).toLocaleDateString('fr-FR', {month: 'short', year: 'numeric'}), count: cohort.length,
      rates: marks.map(d => {
        const eligible = cohort.filter(p => now - ms(p.createdAt) >= d * DAY_MS);
        return eligible.length ? Math.round(eligible.filter(p => ms(p.lastSeenAt) - ms(p.createdAt) >= d * DAY_MS).length / eligible.length * 100) : null;
      })});
  }
  return {marks, cohorts: out};
}
/**
 * Résiliations par mois (12 derniers) : forfaits résiliés dans le mois, rapportés aux forfaits en cours (essai ou payant)
 * au début du mois. Dans les forfaits déclarés, seule la résiliation d'un essai existe (cancelTrial).
 */
export function churnByMonth(rows, {now = Date.now(), months = 12} = {}) {
  const subs = rows.map(r => r.subscription).filter(isSubscription);
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = monthStart(now, -i), end = monthStart(now, 1 - i);
    const running = subs.filter(s => s.startedAt < start && !(s.canceledAt && s.canceledAt < start)).length;
    const canceled = subs.filter(s => s.canceledAt >= start && s.canceledAt < end).length;
    out.push({start, label: new Date(start).toLocaleDateString('fr-FR', {month: 'short', year: '2-digit'}), running, canceled,
      rate: running ? Math.round(canceled / running * 1000) / 10 : null});
  }
  return out;
}
/** Part des comptes (avec une fiche récente) qui se servent de chaque fonction. */
export function featureUsage(profiles, labels = {}) {
  const list = [...(profiles instanceof Map ? profiles.values() : profiles || [])].filter(p => p.features && typeof p.features === 'object');
  return Object.entries(labels).map(([key, label]) => {
    const users = list.filter(p => Number(p.features[key]) > 0);
    return {key, label, accounts: users.length, share: list.length ? Math.round(users.length / list.length * 100) : 0,
      total: users.reduce((sum, p) => sum + Number(p.features[key]), 0)};
  }).sort((a, b) => b.accounts - a.accounts || a.label.localeCompare(b.label, 'fr')).map(x => ({...x, known: list.length}));
}
/** Abonnés payants sans visite depuis `days` jours (risque de départ). */
export const payingInactive = (rows, {now = Date.now(), days = 14} = {}) =>
  rows.filter(r => r.state === 'active' && isInactive(r, {now, days})).sort((a, b) => a.lastSeenAt - b.lastSeenAt);

export const RGPD_LABELS = Object.freeze({export: 'Copie des données', suppression: 'Suppression du compte'});
/** Demandes RGPD : échéance légale d'un mois après la demande ; celles en cours d'abord, la plus proche en tête. */
export function rgpdRequests(messages, {now = Date.now()} = {}) {
  return (messages || []).filter(m => RGPD_LABELS[m.request]).map(m => {
    const deadline = addMonths(ms(m.createdAt), 1);
    return {...m, deadline, daysLeft: Math.ceil((deadline - now) / DAY_MS), done: m.status === 'resolu'};
  }).sort((a, b) => Number(a.done) - Number(b.done) || a.deadline - b.deadline);
}

export const TAG_LIMITS = Object.freeze({count: 10, length: 24});
/** Étiquettes saisies « prospect, bêta » : nettoyées, sans doublon (casse et accents ignorés), 10 de 24 caractères au plus. */
export function normalizeTags(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,;\n]/);
  const seen = new Set(), out = [];
  for (const x of raw) {
    const t = text(x).replace(/\s+/g, ' ').slice(0, TAG_LIMITS.length);
    if (!t || seen.has(fold(t))) continue;
    seen.add(fold(t)); out.push(t);
    if (out.length === TAG_LIMITS.count) break;
  }
  return out;
}
/** Toutes les étiquettes utilisées, par fréquence. */
export function tagCounts(rows) {
  const map = new Map();
  for (const r of rows) for (const t of r.tags || []) { const k = fold(t); map.set(k, {tag: map.get(k)?.tag || t, count: (map.get(k)?.count || 0) + 1}); }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'fr'));
}

export const dateFr = time => time ? new Date(time).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric'}) : '';

/** Données fictives pour admin.html#demo (aucune donnée réelle). */
export function demoData({now = Date.now()} = {}) {
  const DAY = 86400000;
  const farms = [
    ['GAEC des Trois Chênes', 'Marie Lefort', 'team', 'monthly', -200, 0, 4],
    ['EARL du Bois Joli', 'Paul Garnier', 'solo', 'annual', -400, 0, 1],
    ['ETA Vallée Verte', 'Luc Morel', 'pro', 'monthly', -130, 0, 9],
    ['Ferme de la Source', 'Anne Rivière', 'solo', 'monthly', -75, 0, 1],
    ['SCEA Les Grands Prés', 'Jean Dubreuil', 'team', 'annual', -20, 0, 6],
    ['Domaine du Coteau', 'Claire Martin', 'solo', 'monthly', -60, -10, 1],
    ['CUMA de l’Étang', 'Henri Petit', 'pro', 'annual', -150, -100, 3],
    ['Ferme Bellevue', 'Sophie Caron', '', '', 0, 0, 2],
    ['EARL Sainte-Anne', 'Marc Roux', 'solo', 'monthly', -84, 0, 1]
  ];
  const workspaces = [], members = [];
  farms.forEach(([name, owner, plan, cycle, startDays, cancelDays, count], i) => {
    const id = `demo${i + 1}`, ownerUid = `u${i + 1}`;
    const startedAt = now + startDays * DAY;
    const subscription = plan ? {plan, cycle, startedAt, trialEndsAt: addMonths(startedAt, 3), commitmentEndsAt: addMonths(startedAt, 12),
      declaredAt: startedAt, declaredBy: ownerUid, ...(cancelDays ? {canceledAt: startedAt - cancelDays * DAY} : {})} : undefined;
    workspaces.push({id, name, ownerUid, createdAt: startedAt - 5 * DAY, updatedAt: now - i * DAY, ...(subscription ? {subscription} : {})});
    const slug = owner.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '.');
    members.push({workspaceId: id, uid: ownerUid, email: `${slug}@exemple.fr`, displayName: owner, role: 'owner'});
    for (let k = 1; k < count; k++) members.push({workspaceId: id, uid: `${ownerUid}m${k}`, email: `equipe${k}.${id}@exemple.fr`, displayName: '', role: k === 1 ? 'manager' : 'editor'});
  });
  const messages = [
    {id: 'm1', uid: 'u3', topic: 'abonnement', body: 'Bonjour, peut-on passer à l’annuel en cours d’essai sans perdre les dates ?', appVersion: '10.56.0', device: 'iPhone', createdAt: now - 3 * 3600000, status: 'nouveau'},
    {id: 'm2', uid: 'u1', topic: 'probleme', body: 'L’import du fichier PAC s’arrête à 80 % sur mon ordinateur.', contactEmail: 'marie.lefort@exemple.fr', appVersion: '10.56.0', device: 'Chrome · Mac', createdAt: now - 26 * 3600000, status: 'nouveau',
      reply: 'Pouvez-vous m’envoyer le fichier ? Je regarde ça aujourd’hui.', repliedAt: now - 20 * 3600000, followUpAt: now - 2 * 3600000},
    {id: 'm3', uid: 'u4', topic: 'idee', body: 'Ce serait bien d’avoir la météo des 15 jours sur l’accueil.', appVersion: '10.55.0', createdAt: now - 5 * DAY, status: 'resolu',
      reply: 'Merci, c’est noté pour une prochaine version.', repliedAt: now - 4 * DAY, firstRepliedAt: now - 4 * DAY},
    {id: 'm5', uid: 'u8', topic: 'compte', request: 'suppression', body: 'Je cesse mon activité, merci de supprimer mon compte et mes données.', appVersion: '10.57.2', createdAt: now - 12 * DAY, status: 'en-cours'},
    {id: 'm4', uid: 'u6', topic: 'question', body: 'Comment inviter mon salarié sans lui donner accès aux factures ?', appVersion: '10.55.0', device: 'Safari · iPad', createdAt: now - 3 * DAY, status: 'nouveau'}
  ];
  // Fiches de compte : dernière visite et surface des propriétaires, un forfait local, un compte sans exploitation cloud.
  const seen = [1, 3, 0, 20, 2, 9, 60, 4, 11];
  const profiles = workspaces.map((ws, i) => {
    const owner = members.find(m => m.workspaceId === ws.id && m.role === 'owner');
    return {uid: owner.uid, email: owner.email, displayName: owner.displayName, createdAt: ws.createdAt, lastSeenAt: now - seen[i] * DAY - 3600000,
      appVersion: ['2026.12.09-v10.58.1', '2026.12.09-v10.58.1', '2026.12.09-v10.57.2', '2026.12.08-v10.56.0', '2026.12.09-v10.58.1'][i % 5],
      usage: {[ws.id]: {parcels: 8 + i * 7, hectares: Math.round((40 + i * 37.5) * 10) / 10, at: now - seen[i] * DAY}},
      features: Object.fromEntries([['interventions', 40 + i * 9], ['tasks', i % 3 ? 6 : 0], ['grazingSessions', i % 2 ? 12 : 0], ['materiels', 3 + i],
        ['stockItems', i % 4 ? 0 : 8], ['clients', ws.name.startsWith('ETA') ? 25 : 0], ['photos', i * 4], ['documents', i % 3 ? 2 : 0]].filter(([, n]) => n))};
  });
  const localStart = now - 40 * DAY;
  profiles.push({uid: 'u10', email: 'louis.fabre@exemple.fr', displayName: 'Louis Fabre', createdAt: localStart, lastSeenAt: now - DAY, appVersion: '10.57.1',
    usage: {local: {parcels: 14, hectares: 62.3, at: now - DAY}},
    localSubscription: {plan: 'solo', cycle: 'monthly', startedAt: localStart, trialEndsAt: addMonths(localStart, 3), commitmentEndsAt: addMonths(localStart, 12), declaredAt: localStart}});
  profiles.push({uid: 'u11', email: 'nina.perrin@exemple.fr', displayName: 'Nina Perrin', createdAt: now - 2 * DAY, lastSeenAt: now - 2 * DAY, appVersion: '10.57.1',
    usage: {local: {parcels: 0, hectares: 0, at: now - 2 * DAY}}, localSubscription: null});
  const threads = [
    {id: 't1', messageId: 'm2', by: 'admin', uid: 'demo', body: 'Pouvez-vous m’envoyer le fichier ? Je regarde ça aujourd’hui.', createdAt: now - 20 * 3600000},
    {id: 't2', messageId: 'm2', by: 'user', uid: 'u1', body: 'C’est envoyé par e-mail, merci !', createdAt: now - 2 * 3600000}
  ];
  const notes = [{id: 'm2', note: 'Fichier PAC de 2 400 îlots : vérifier la mémoire de l’import.'}];
  const log = [{at: now - 3 * DAY, by: 'demo', action: 'offer-month', target: 'workspaces/demo1', label: 'GAEC des Trois Chênes', detail: 'fin d’essai 23 juil. 2026 → 23 août 2026 ; engagement jusqu’au 18 juin 2027'}];
  const suggestions = [
    {id: 's1', title: 'Météo à 15 jours sur l’accueil', body: 'Pour prévoir les chantiers.', votes: 12, status: 'etude', hidden: false, createdAt: now - 9 * DAY},
    {id: 's2', title: 'Export vers le logiciel du comptable', body: 'Un export FEC des factures.', votes: 7, hidden: false, createdAt: now - 4 * DAY}
  ];
  const reports = [{id: 'r1', path: 'forum/f1', reason: 'spam', reporterUid: 'u4', createdAt: now - 5 * 3600000}];
  const reported = [['forum/f1', {id: 'f1', title: 'Vends tracteur pas cher', body: 'Contactez-moi sur ce site externe…', authorName: 'Promo42', hidden: false}]];
  const templates = [
    {id: 'tp1', title: 'Merci pour l’idée', body: 'Bonjour {nom}, merci pour votre suggestion : elle est notée et sera étudiée pour une prochaine version.'},
    {id: 'tp2', title: 'Mettre à jour l’appli', body: 'Bonjour {nom}, ce souci est corrigé dans la dernière version. Ouvrez Plus › Mes données › Diagnostic puis « Mise à jour ».'}
  ];
  const tags = [{id: 'demo1', tags: ['bêta-testeur']}, {id: 'demo3', tags: ['prospect chaud', 'ETA']}, {id: 'demo5', tags: ['bêta-testeur']}];
  const announcements = [
    {id: 'a1', title: 'Maintenance dimanche matin', body: 'La synchronisation sera coupée dimanche de 7 h à 8 h. Vos saisies restent sur l’appareil et partiront ensuite.',
      audience: 'all', level: 'important', startsAt: now - DAY, endsAt: now + 4 * DAY, createdAt: now - DAY},
    {id: 'a2', title: 'Nouveau : demandes de vos clients', body: 'Les ETA reçoivent maintenant les demandes de leurs clients en direct.', audience: 'pro', level: 'info',
      startsAt: now - 20 * DAY, endsAt: now - 5 * DAY, createdAt: now - 20 * DAY}
  ];
  const grants = [{id: 'demo1', uid: 'u1', workspaceId: 'demo1', farmName: 'GAEC des Trois Chênes', grantedAt: now - 4 * 3600000, expiresAt: now + 20 * 3600000, copy: false,
    diagnostic: {build: '2026.12.09-v10.58.1', device: 'Chrome · Mac', screen: '1440×900', installed: true, online: true, storageMb: 182, quotaMb: 2048, persisted: true,
      serviceWorker: 'actif', pendingSync: 3, conflicts: 1, errors: [{at: now - 5 * 3600000, message: 'Import PAC : mémoire insuffisante (2 400 îlots)'}], at: now - 4 * 3600000}}];
  // Données fictives vues pendant l'aide à distance (admin.html#demo).
  const remoteData = {
    parcelles: [{id: 'p1', name: 'Les Grands Champs', surfaceHa: 12.4, culture: 'Blé tendre', updatedAt: now - 3 * DAY, version: 4},
      {id: 'p2', name: 'Le Pré du Moulin', surfaceHa: 6.1, culture: 'Prairie', updatedAt: now - 9 * DAY, version: 2},
      {id: 'p3', name: 'La Noue', surfaceHa: 3.2, culture: 'Maïs', updatedAt: now - DAY, deletedAt: now - DAY, version: 5}],
    interventions: [{id: 'i1', type: 'Semis', parcelId: 'p1', date: '2026-10-14', status: 'done', notes: 'Semis direct', updatedAt: now - 50 * DAY, version: 1},
      {id: 'i2', type: 'Fertilisation', parcelId: 'p2', date: '2026-12-02', status: 'planned', quantity: 120, updatedAt: now - 7 * DAY, version: 3}]
  };
  return {workspaces, members, messages, profiles, threads, notes, log, reports, suggestions, reported, templates, tags, announcements, grants, remoteData};
}
