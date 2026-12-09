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

/** Une ligne par exploitation cloud : propriétaire, membres, forfait, état et montants. Triée par nom. */
export function buildClients(workspaces, members, {now = Date.now()} = {}) {
  const byWs = membersByWorkspace(members, now);
  return (workspaces || []).map(ws => {
    const list = byWs.get(ws.id) || [];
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
      overLimit: Boolean(status?.overLimit), subscription: sub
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
  return {
    total: rows.length, none: count('none'), trial: count('trial'), canceled: count('canceled'), active: count('active'), ended: count('ended'),
    mrr, arr: round2(mrr * 12), pipeline, collected, collectedThisMonth, byPlan, trialsEndingSoon,
    conversion: decided ? Math.round(count('active') / decided * 100) : null,
    overLimit: rows.filter(r => r.overLimit).length
  };
}

/** Recherche et filtre d'état ('all' ou un état). */
export function filterClients(rows, {query = '', state = 'all'} = {}) {
  const q = fold(query);
  return rows.filter(r => (state === 'all' || r.state === state)
    && (!q || fold([r.name, r.ownerName, r.ownerEmail, r.planName, ...r.members.map(m => m.email + ' ' + m.name)].join(' ')).includes(q)));
}

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Contacts uniques par adresse : membres des exploitations (rôle par exploitation) et auteurs de messages au support
 * qui ont laissé une adresse. Les propriétaires d'abord, puis par nom.
 */
export function buildContacts(rows, messages = []) {
  const map = new Map();
  const add = (email, data) => {
    const key = fold(email);
    if (!key || !key.includes('@')) return null;
    if (!map.has(key)) map.set(key, {email: text(email).toLowerCase(), name: '', uids: new Set(), workspaces: [], owner: false, messages: 0, plans: new Set()});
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
    {id: 'm2', uid: 'u1', topic: 'probleme', body: 'L’import du fichier PAC s’arrête à 80 % sur mon ordinateur.', contactEmail: 'marie.lefort@exemple.fr', appVersion: '10.56.0', device: 'Chrome · Mac', createdAt: now - 26 * 3600000, status: 'en-cours'},
    {id: 'm3', uid: 'u4', topic: 'idee', body: 'Ce serait bien d’avoir la météo des 15 jours sur l’accueil.', appVersion: '10.55.0', createdAt: now - 5 * DAY, status: 'resolu',
      reply: 'Merci, c’est noté pour une prochaine version.', repliedAt: now - 4 * DAY}
  ];
  return {workspaces, members, messages};
}
