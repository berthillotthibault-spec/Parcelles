// Phase 9 (10.57) : espace gérant, page admin.html hors de l'appli (pas dans le cache hors connexion, pas de lien depuis l'appli).
// Accès : compte Firebase connecté (même session que l'appli sur ce navigateur) ET document admins/{uid}, créé à la main
// dans la console Firebase (les règles refusent toute écriture). Les règles donnent au gérant la lecture des fiches
// d'exploitation et de leurs membres (nom, e-mail, rôle, forfait), jamais les données agricoles, et la gestion des
// messages du support (statut, réponse lue par l'auteur dans « Mes messages »).
// admin.html#demo : données fictives, sans Firebase, pour vérifier l'affichage.
import {html, raw} from './safe-html.js';
import {TRIAL_MONTHS} from './pricing.js';
import {SUPPORT_TOPICS} from './help-center.js';
import {STATE_LABELS, SUPPORT_LABELS, buildClients, summarize, monthlyRevenue, filterClients, buildContacts, filterContacts,
  buildMessages, supportCounts, validateReply, toCsv, dateFr, demoData, profilesByUid, accountStats, isInactive,
  availableActions, applySubscriptionAction, logEntry, describeChange, threadFor, searchMessages, SUB_ACTIONS,
  waitingSince, isLate, waitLabel, sortMessages, responseStats, groupByAuthor, clientCardFor, validateTemplate, fillTemplate,
  plain, serializeCache, restoreCache, mergeById,
  versionLabel, versionStats, retentionCohorts, churnByMonth, featureUsage, payingInactive, RGPD_LABELS, rgpdRequests, normalizeTags, tagCounts} from './admin-stats.js';
import {BUILD_ID} from './utils.js';
import {FEATURE_TYPES} from './account-presence.js';
import {AUDIENCES, LEVELS, ANNOUNCE_LIMITS, validateAnnouncement, announcementState} from './announcements.js';
import {COMMANDS, COPY_PATH, readSupportCopy, grantActive, untilLabel} from './support-access.js';
import {APP_VERSION} from './utils.js';
import {PLANS} from './pricing.js';
import {SUGGESTION_STATUSES} from './forum.js';

const FIREBASE_VERSION = '10.14.1';
const main = document.getElementById('main');
const tabsNav = document.getElementById('tabs');
const who = document.getElementById('who');
const DEMO = location.hash === '#demo';
const TABS = ['dashboard', 'activity', 'clients', 'contacts', 'support', 'announcements', 'moderation', 'journal'];
const view = {tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard', clientQuery: '', clientState: 'all', clientTag: '', contactQuery: '', contactOwners: false,
  supportFilter: 'nouveau', supportQuery: '', supportOrder: 'waiting', supportGroup: false};
const emptyData = () => ({workspaces: [], members: [], messages: [], profiles: [], threads: [], threadsLoaded: [], notes: [], log: [], reports: [], suggestions: [],
  reported: new Map(), templates: [], tags: [], announcements: [], grants: [], cursors: {messages: null, log: null}, profilesAt: 0});
let data = emptyData();
let threads = new Map(), noteText = new Map(), profileMap = new Map();
// 10.58.0 : pages de 100 (« Charger plus »), cache de session, nouveaux messages en temps réel.
const PAGE = 100;
const CACHE_KEY = 'parcelles.admin.cache';
let cacheLoadedAt = 0, liveUnsub = null;
let rows = [], contacts = [], messages = [], accounts = {total: 0, withoutCloud: 0, activeMonth: 0, withProfile: 0};
let fb = null, auth = null, db = null, me = null;

const isEmail = value => /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(String(value || ''));
const euroFormat = digits => new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits});
const euros0 = euroFormat(0), euros2 = euroFormat(2);
const DAY = 86400000;
const ms = v => typeof v === 'number' ? v : v?.toMillis?.() || 0;
/** Dernière visite en clair : aujourd'hui, hier, il y a 5 j, il y a 3 mois. */
const ago = time => {
  if (!time) return '—';
  const days = Math.floor((Date.now() - time) / DAY);
  return days <= 0 ? 'aujourd’hui' : days === 1 ? 'hier' : days < 60 ? `il y a ${days} j` : `il y a ${Math.round(days / 30)} mois`;
};
const surface = u => u ? `${String(u.hectares).replace('.', ',')} ha` : '—';
const money = value => { const n = Math.round(value * 100) / 100; return (Number.isInteger(n) ? euros0 : euros2).format(n); };
const topicLabel = id => SUPPORT_TOPICS.find(t => t.id === id)?.label || 'Message';
const roleLabel = role => ({owner: 'Propriétaire', manager: 'Responsable', editor: 'Collaborateur', operator: 'Opérateur', accountant: 'Comptabilité', advisor: 'Conseiller', viewer: 'Lecteur'})[role] || role || '';
const pill = state => html`<span class="pill ${state}">${STATE_LABELS[state] || state}</span>`;
const paint = content => { main.innerHTML = String(content); };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Chargement impossible : ${src}`));
    document.head.append(s);
  });
}

async function initFirebase() {
  const config = globalThis.PARCELLES_FIREBASE_CONFIG;
  if (!config?.apiKey) throw new Error('Firebase n’est pas configuré (config.js).');
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  await loadScript(`${base}/firebase-app-compat.js`);
  await loadScript(`${base}/firebase-auth-compat.js`);
  await loadScript(`${base}/firebase-firestore-compat.js`);
  fb = globalThis.firebase;
  if (!fb.apps.length) fb.initializeApp(config);
  auth = fb.auth(); db = fb.firestore();
}

// ——— Connexion ———
function paintGate({error = '', denied = false} = {}) {
  tabsNav.hidden = true;
  who.hidden = true;
  if (denied) {
    paint(html`<section class="gate card"><h1>Accès réservé</h1>
      <p>Le compte <strong>${me?.email || ''}</strong> n’a pas l’accès gérant.</p>
      <p class="muted">Pour l’ouvrir : console Firebase › Firestore › collection <code>admins</code> › document <code>${me?.uid || ''}</code> (un champ quelconque, par exemple <code>since</code>). Les règles empêchent de le créer depuis une page.</p>
      <p class="error">${error}</p>
      <button type="button" class="secondary" data-act="signout">Changer de compte</button></section>`);
    return;
  }
  paint(html`<section class="gate card"><h1>Espace gérant</h1>
    <p class="muted">Clients, contacts, chiffre d’affaires et messages du support. Réservé au gérant de Parcelles.</p>
    <button type="button" class="primary" data-act="google">Continuer avec Google</button>
    <p class="sep">ou</p>
    <form id="login" novalidate>
      <label>Adresse e-mail<input type="email" name="email" autocomplete="username" required></label>
      <label>Mot de passe<input type="password" name="password" autocomplete="current-password" required></label>
      <button type="submit" class="secondary">Se connecter</button>
    </form>
    <p class="error" id="gate-error">${error}</p>
    <p class="muted"><a href="#demo" data-act="demo">Voir la démonstration</a> (données fictives).</p></section>`);
  document.getElementById('login').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, email = form.email.value.trim(), password = form.password.value;
    const out = document.getElementById('gate-error');
    if (!email || !password) { out.textContent = 'Indiquez l’adresse et le mot de passe.'; return; }
    try { await auth.signInWithEmailAndPassword(email, password); } catch (e) { out.textContent = authMessage(e); }
  });
}

function authMessage(error) {
  const code = String(error?.code || '');
  if (/wrong-password|user-not-found|invalid-credential|invalid-login/.test(code)) return 'Adresse ou mot de passe incorrect.';
  if (code.includes('too-many-requests')) return 'Trop d’essais : patientez quelques minutes.';
  if (code.includes('popup-closed')) return '';
  if (code.includes('network')) return 'Pas de réseau.';
  return error?.message || 'Connexion impossible.';
}

async function signInGoogle() {
  const provider = new fb.auth.GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  try { await auth.signInWithPopup(provider); } catch (e) {
    if (e?.code === 'auth/popup-blocked') { await auth.signInWithRedirect(provider); return; }
    const out = document.getElementById('gate-error'); if (out) out.textContent = authMessage(e);
  }
}

// ——— Données ———
const docs = snap => snap.docs.map(d => ({id: d.id, ...plain(d.data())}));
const optional = (label, query) => query.get().catch(error => { console.warn(`[Parcelles] ${label}`, error); return {docs: []}; });
const stamp = time => fb.firestore.Timestamp.fromMillis(time);

/**
 * Lecture des données. 10.58.0 : servies depuis le cache de session (30 min) sauf « Actualiser » ; dans ce cas seules les
 * fiches de compte revues depuis sont relues. Messages et journal par pages de 100, conversations lues à l'ouverture.
 */
async function loadData({force = false} = {}) {
  if (DEMO) {
    data = {...emptyData(), ...demoData()};
    data.reported = new Map(data.reported);
    data.threadsLoaded = data.messages.map(m => m.id);
    cacheLoadedAt = Date.now();
    return;
  }
  const cached = force ? null : restoreCache(sessionStorage.getItem(CACHE_KEY));
  if (cached) {
    data = {...emptyData(), ...cached.data};
    cacheLoadedAt = cached.loadedAt;
    const since = data.profilesAt || cacheLoadedAt, now = Date.now();
    const fresh = await optional('fiches de compte récentes', db.collection('profiles').where('lastSeenAt', '>', stamp(since)));
    data.profiles = mergeById(data.profiles, fresh.docs.map(d => ({uid: d.id, ...plain(d.data())})));
    data.profilesAt = now;
    saveCache();
    return;
  }
  const loadedAt = Date.now();
  const [ws, mem, sup, prof] = await Promise.all([
    db.collection('workspaces').get(),
    db.collectionGroup('members').get(),
    db.collection('supportMessages').orderBy('createdAt', 'desc').limit(PAGE).get(),
    // Fiches de compte (10.57.1) : sans elles, la page marche encore (dernières visites et forfaits locaux inconnus).
    db.collection('profiles').get().catch(error => { console.warn('[Parcelles] fiches de compte', error); return null; })
  ]);
  // 10.57.2 : notes, journal et modération ; 10.58.0 : réponses types. Chacun facultatif (règles d'avant : section vide).
  const [nts, log, rep, sug, tpl, tags, ann, grants] = await Promise.all([
    optional('notes', db.collection('supportNotes')),
    optional('journal', db.collection('adminLog').orderBy('at', 'desc').limit(PAGE)),
    optional('signalements', db.collection('forumReports')),
    optional('suggestions', db.collection('forum').where('category', '==', 'suggestions')),
    optional('réponses types', db.collection('adminTemplates')),
    optional('étiquettes', db.collection('clientTags')),
    optional('annonces', db.collection('announcements').orderBy('startsAt', 'desc').limit(50)),
    optional('aide à distance', db.collection('supportAccess'))
  ]);
  const reports = docs(rep);
  const reported = new Map(await Promise.all([...new Set(reports.map(r => r.path))].map(async path => {
    try { const d = await db.doc(path).get(); return [path, d.exists ? {id: d.id, ...plain(d.data())} : null]; } catch { return [path, null]; }
  })));
  const page = docs(sup), logs = docs(log);
  data = {
    ...emptyData(),
    workspaces: docs(ws),
    members: mem.docs.filter(d => d.ref.parent.parent?.parent?.id === 'workspaces').map(d => ({workspaceId: d.ref.parent.parent.id, uid: d.id, ...plain(d.data())})),
    messages: page,
    profiles: prof ? prof.docs.map(d => ({uid: d.id, ...plain(d.data())})) : [],
    notes: docs(nts),
    log: logs.map(e => ({...e, at: e.at || 0})),
    reports, reported,
    suggestions: docs(sug),
    templates: docs(tpl).sort((a, b) => String(a.title).localeCompare(String(b.title), 'fr')),
    tags: docs(tags), announcements: docs(ann), grants: docs(grants),
    cursors: {messages: page.length === PAGE ? ms(page.at(-1).createdAt) : null, log: logs.length === PAGE ? logs.at(-1).at : null},
    profilesAt: loadedAt
  };
  cacheLoadedAt = loadedAt;
  saveCache();
}

function saveCache() {
  if (DEMO) return;
  try { sessionStorage.setItem(CACHE_KEY, serializeCache(data, cacheLoadedAt)); } catch { /* quota : la page marche sans cache */ }
}

/** « Charger plus » : page suivante des messages du support ou du journal. */
async function loadMore(kind) {
  const after = data.cursors[kind];
  if (DEMO || after == null) return;
  const query = kind === 'messages'
    ? db.collection('supportMessages').orderBy('createdAt', 'desc').startAfter(stamp(after)).limit(PAGE)
    : db.collection('adminLog').orderBy('at', 'desc').startAfter(stamp(after)).limit(PAGE);
  const list = docs(await query.get());
  if (kind === 'messages') {
    data.messages = mergeById(data.messages, list, 'id');
    data.cursors.messages = list.length === PAGE ? ms(list.at(-1).createdAt) : null;
  } else {
    data.log = mergeById(data.log, list.map(e => ({...e, at: e.at || 0})), 'id').sort((a, b) => b.at - a.at);
    data.cursors.log = list.length === PAGE ? list.at(-1).at : null;
  }
  saveCache(); compute(); render();
}

/** Conversation d'un message, lue quand on la déplie (10.58.0) au lieu de toutes au démarrage. */
const threadLoaded = m => !m.reply && !m.followUpAt || data.threadsLoaded.includes(m.id);
async function loadThread(id) {
  if (DEMO || data.threadsLoaded.includes(id)) return;
  const snap = await db.collection('supportMessages').doc(id).collection('thread').orderBy('createdAt', 'asc').get();
  data.threads = [...data.threads.filter(e => e.messageId !== id), ...snap.docs.map(d => ({id: d.id, messageId: id, ...plain(d.data())}))];
  data.threadsLoaded = [...data.threadsLoaded, id];
  saveCache(); compute();
}

/** Nouveaux messages et relances en temps réel (statut « nouveau »), arrêté quand la page est cachée. */
function watchNew() {
  if (DEMO || liveUnsub || !db || document.hidden) return;
  let first = true;
  liveUnsub = db.collection('supportMessages').where('status', '==', 'nouveau').onSnapshot(snap => {
    let fresh = 0;
    for (const change of snap.docChanges()) {
      if (change.type === 'removed') continue; // sorti de « nouveau » (traité) : notre copie a déjà le bon statut
      const m = {id: change.doc.id, ...plain(change.doc.data())};
      const i = data.messages.findIndex(x => x.id === m.id);
      if (i < 0) { data.messages.push(m); if (!first) fresh++; continue; }
      if (!first && ms(m.followUpAt) > ms(data.messages[i].followUpAt)) { fresh++; data.threadsLoaded = data.threadsLoaded.filter(x => x !== m.id); }
      data.messages[i] = {...data.messages[i], ...m};
    }
    first = false;
    compute(); saveCache();
    if (!fresh) return;
    const busy = main.querySelector('.reply-form:not([hidden]), dialog[open]') || main.contains(document.activeElement) && document.activeElement.matches('input, textarea, select');
    if (!busy && view.tab === 'support') render();
    notice(fresh > 1 ? `${fresh} nouveaux messages au support.` : 'Nouveau message au support.', busy || view.tab !== 'support' ? {label: 'Afficher', run: () => { view.tab = 'support'; view.supportFilter = 'nouveau'; render(); }} : null);
  }, error => { console.warn('[Parcelles] temps réel du support', error); liveUnsub = null; });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { liveUnsub?.(); liveUnsub = null; } else if (me) watchNew();
});

/** Avis discret en bas de l'écran (role=status), avec une action facultative. */
function notice(text, action = null) {
  let box = document.getElementById('notice');
  if (!box) { box = Object.assign(document.createElement('div'), {id: 'notice', className: 'notice'}); box.setAttribute('role', 'status'); document.body.append(box); }
  box.innerHTML = String(html`<span>${text}</span>${action ? html`<button type="button" class="link">${action.label}</button>` : ''}`);
  if (action) box.querySelector('button').onclick = () => { box.hidden = true; action.run(); };
  box.hidden = false;
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => { box.hidden = true; }, 8000);
}

function compute() {
  profileMap = profilesByUid(data.profiles);
  const tagMap = new Map(data.tags.map(t => [t.id, t.tags || []]));
  rows = buildClients(data.workspaces, data.members, {profiles: profileMap}).map(r => ({...r, tags: tagMap.get(r.id) || []}));
  contacts = buildContacts(rows, data.messages, profileMap);
  accounts = accountStats(data.members, profileMap);
  threads = new Map();
  for (const e of data.threads) { if (!threads.has(e.messageId)) threads.set(e.messageId, []); threads.get(e.messageId).push(e); }
  noteText = new Map(data.notes.map(n => [n.id, n.note]));
  const reportBadge = document.getElementById('report-count');
  if (reportBadge) { reportBadge.hidden = !data.reports.length; reportBadge.textContent = String(data.reports.length); }
  messages = buildMessages(data.messages, contacts);
  const counts = supportCounts(messages), badge = document.getElementById('support-count');
  badge.hidden = !counts.nouveau;
  badge.textContent = String(counts.nouveau);
  saveCache(); // chaque modification du gérant reste dans le cache de session
}

async function refresh({force = false} = {}) {
  paint(html`<p class="muted">Chargement des données…</p>`);
  try { await loadData({force}); } catch (error) {
    const denied = String(error?.code || '').includes('permission-denied');
    paint(html`<section class="card"><h1>Données indisponibles</h1><p class="error">${denied
      ? 'Lecture refusée : les règles Firestore de la 10.58 sont-elles déployées ?' : error?.message || 'Erreur inconnue.'}</p>
      <button type="button" class="secondary" data-act="refresh">Réessayer</button></section>`);
    return;
  }
  compute();
  render();
  watchNew();
}

// ——— Écrans ———
function render() {
  for (const b of tabsNav.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === view.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const banner = DEMO ? html`<p class="note demo">Démonstration : données fictives, rien n’est lu ni écrit dans Firebase. <a href="./admin.html">Quitter</a></p>` : '';
  const body = {dashboard: renderDashboard, activity: renderActivity, announcements: renderAnnouncements, clients: renderClients, contacts: renderContacts, support: renderSupport, moderation: renderModeration, journal: renderJournal}[view.tab]();
  paint(html`${banner}${body}`);
  if (view.tab === 'dashboard') bindChart();
  if (view.tab === 'support' && !DEMO) paintNotify();
}

function renderDashboard() {
  const s = summarize(rows), support = responseStats(messages);
  const months = monthlyRevenue(rows.map(r => r.subscription).filter(Boolean));
  const max = Math.max(1, ...months.map(m => m.amount));
  const tile = (label, value, hint = '') => html`<div class="tile"><span>${label}</span><strong>${value}</strong>${hint ? html`<small>${hint}</small>` : ''}</div>`;
  return html`<h1>Tableau de bord</h1>
    <p class="note">Montants calculés sur les forfaits déclarés, prix du jour (provisoires). Aucun paiement n’est branché : rien n’est réellement encaissé. Un abonné paie à la fin de ses ${TRIAL_MONTHS} mois d’essai, puis chaque mois ou chaque année.</p>
    <div class="tiles">
      ${tile('Revenu mensuel récurrent', money(s.mrr), `${s.active} abonné${s.active > 1 ? 's' : ''} payant${s.active > 1 ? 's' : ''}`)}
      ${tile('Sur un an', money(s.arr), 'revenu mensuel × 12')}
      ${tile('Encaissé ce mois-ci', money(s.collectedThisMonth), `${money(s.collected)} depuis le début`)}
      ${tile('Essais en cours', String(s.trial), s.pipeline ? `${money(s.pipeline)} par mois s’ils continuent` : 'aucun')}
      ${tile('Exploitations', String(s.total), `${s.local ? `${s.local} locale${s.local > 1 ? 's' : ''} · ` : ''}${s.none} sans forfait · ${s.canceled + s.ended} résiliation${s.canceled + s.ended > 1 ? 's' : ''}`)}
      ${tile('Comptes', String(accounts.total), `${accounts.activeMonth} venu${accounts.activeMonth > 1 ? 's' : ''} ce mois-ci · ${accounts.withoutCloud} sans exploitation cloud`)}
      ${tile('Support', support.waiting ? `${support.waiting} en attente` : 'À jour', `première réponse en ${support.average == null ? '—' : waitLabel(support.average)} en moyenne (30 j)`)}
    </div>
    <div class="grid2">
      <section class="card" aria-labelledby="chart-title">
        <div class="chart-head"><h2 id="chart-title">Encaissements par mois</h2>
          <div class="legend"><span><i></i>Calculé</span><span><i class="fc"></i>Prévision (essais compris)</span></div></div>
        <div class="chart" id="chart" style="--n:${months.length}" role="img" aria-label="Encaissements calculés des 12 derniers mois et prévision des 6 prochains ; détail dans le tableau ci-dessous.">
          ${months.map((m, i) => html`<div class="col" tabindex="0" data-i="${i}" aria-label="${m.label} : ${money(m.amount)}${m.forecast ? ' (prévision)' : ''}">
            <div class="b ${m.amount ? (m.forecast ? 'fc' : '') : 'zero'}" style="height:${m.amount ? Math.max(2, m.amount / max * 100) : 0}%"></div></div>`)}
        </div>
        <div class="axis" style="--n:${months.length}" aria-hidden="true">${months.map((m, i) => html`<span>${i % 3 ? '' : m.label}</span>`)}</div>
        <details class="table-view"><summary>Voir en tableau</summary>
          <div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>Mois</th><th class="num">Montant</th><th>Nature</th></tr></thead>
          <tbody>${months.map(m => html`<tr><td>${m.label}</td><td class="num">${money(m.amount)}</td><td>${m.forecast ? 'Prévision' : 'Calculé'}</td></tr>`)}</tbody></table></div>
        </details>
      </section>
      <section class="card"><h2>Par forfait</h2>
        <div class="table-wrap"><table><thead><tr><th>Forfait</th><th class="num">Essais</th><th class="num">Abonnés</th><th class="num">Mensuel</th></tr></thead>
        <tbody>${s.byPlan.map(p => html`<tr><td>${p.name}</td><td class="num">${p.trial}</td><td class="num">${p.active}</td><td class="num">${money(p.mrr)}</td></tr>`)}</tbody></table></div>
        <p class="muted" style="margin:10px 0 0">Transformation des essais : <strong>${s.conversion == null ? '—' : `${s.conversion} %`}</strong> des essais terminés sont devenus payants.</p>
        ${s.overLimit ? html`<p class="note demo" style="margin-top:10px">${s.overLimit} exploitation${s.overLimit > 1 ? 's dépassent' : ' dépasse'} le nombre d’utilisateurs de son forfait.</p>` : ''}
      </section>
    </div>
    <div class="grid2 even">
      ${trialTable('Essais qui se terminent dans les 30 jours', s.trialsEndingSoon)}
      ${trialTable('Essais sans visite depuis 7 jours', s.inactiveTrials, 'Fiche de compte requise : visites connues depuis la 10.57.1.')}
    </div>
    <div class="grid2 even">
      ${trialTable('Abonnés payants sans visite depuis 14 jours', payingInactive(rows), 'Risque de départ : un mot de votre part peut suffire.', 'Abonné depuis')}
      ${rgpdCard()}
    </div>`;
}

/** Demandes RGPD en cours, avec l'échéance légale (tableau de bord). */
function rgpdCard() {
  const open = rgpdRequests(messages).filter(m => !m.done);
  return html`<section class="card"><h2>Demandes RGPD en cours</h2>
    ${open.length ? html`<ul class="log-list">${open.map(m => html`<li><strong>${RGPD_LABELS[m.request]}</strong> · ${m.authorName || m.authorEmail || 'Compte'}
      <small class="${m.daysLeft <= 7 ? 'late-text' : ''}">À traiter avant le ${dateFr(m.deadline)} (${m.daysLeft >= 0 ? `dans ${m.daysLeft} j` : `en retard de ${-m.daysLeft} j`}) · <button type="button" class="link" data-goto-rgpd>Voir</button></small></li>`)}</ul>`
      : html`<p class="muted">Aucune. Les utilisateurs les envoient depuis Aide › Support › « Mon compte ».</p>`}
  </section>`;
}

function trialTable(title, list, hint = '', dateLabel = 'Fin de l’essai') {
  return html`<section class="card"><h2>${title}</h2>
    ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Exploitation</th><th>${dateLabel}</th><th>Dernière visite</th></tr></thead><tbody>
      ${list.map(r => html`<tr data-open="${r.id}" tabindex="0"><td>${r.name}<small>${r.ownerName || r.ownerEmail} · ${r.planName}</small></td><td>${dateFr(r.trialEndsAt)}</td><td>${ago(r.lastSeenAt)}</td></tr>`)}
    </tbody></table></div>` : html`<p class="muted">Aucun.${hint ? ` ${hint}` : ''}</p>`}
  </section>`;
}

function bindChart() {
  const chart = document.getElementById('chart');
  if (!chart) return;
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; chart.append(tip);
  const show = col => {
    tip.textContent = col.getAttribute('aria-label');
    tip.hidden = false;
    const c = chart.getBoundingClientRect(), r = col.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(r.left - c.left + r.width / 2, 70), c.width - 70)}px`;
    tip.style.top = `${Math.max(0, r.bottom - c.top - col.firstElementChild.getBoundingClientRect().height) - 6}px`;
  };
  chart.addEventListener('pointerover', e => { const col = e.target.closest('.col'); if (col) show(col); });
  chart.addEventListener('focusin', e => { const col = e.target.closest('.col'); if (col) show(col); });
  chart.addEventListener('pointerleave', () => { tip.hidden = true; });
  chart.addEventListener('focusout', () => { tip.hidden = true; });
}

// ——— 10.58.1 : activité (versions, fidélité, résiliations, fonctions utilisées) ———
const pct = v => v == null ? '—' : `${String(v).replace('.', ',')} %`;
function renderActivity() {
  const v = versionStats(profileMap, {current: BUILD_ID});
  const ret = retentionCohorts(profileMap);
  const churn = churnByMonth(rows);
  const feats = featureUsage(profileMap, FEATURE_TYPES);
  const known = feats[0]?.known || 0, maxShare = Math.max(1, ...feats.map(f => f.share));
  return html`<h1>Activité</h1>
    <p class="note">Tiré des fiches de compte (une par compte connecté, mise à jour au plus toutes les 6 h) : aucune donnée agricole, seulement des nombres.</p>
    <div class="grid2 even">
      <section class="card"><h2>Versions installées</h2>
        <p class="muted">Version publiée : <strong>${v.current}</strong> · ${v.upToDate} compte${v.upToDate > 1 ? 's' : ''} à jour sur ${v.total}.</p>
        ${v.versions.length ? html`<div class="table-wrap"><table><thead><tr><th>Version</th><th class="num">Comptes</th><th class="num">Venus en 30 j</th></tr></thead><tbody>
          ${v.versions.map(x => html`<tr${raw(x.version === v.current ? ' class="current"' : '')}><td>${x.version}${x.version === v.current ? html` <span class="pill active">publiée</span>` : ''}</td><td class="num">${x.count}</td><td class="num">${x.recent}</td></tr>`)}
        </tbody></table></div>` : html`<p class="muted">Aucune fiche de compte.</p>`}
      </section>
      <section class="card"><h2>Pas à jour, mais actifs (30 j)</h2>
        ${v.outdated.length ? html`<div class="table-wrap"><table><thead><tr><th>Compte</th><th>Version</th><th>Dernière visite</th></tr></thead><tbody>
          ${v.outdated.slice(0, 50).map(p => html`<tr><td>${p.displayName || p.email || p.uid}<small>${p.email || ''}</small></td><td>${versionLabel(p.appVersion)}</td><td>${ago(ms(p.lastSeenAt))}</td></tr>`)}
        </tbody></table></div><p class="muted">Leur appli se met à jour à la prochaine ouverture en ligne ; sinon, Plus › Mes données › Diagnostic › « Mise à jour ».</p>`
          : html`<p class="muted">Tous les comptes venus ce mois-ci ont la version publiée.</p>`}
      </section>
    </div>
    <section class="card"><h2>Fidélité par mois d’inscription</h2>
      <div class="table-wrap"><table><thead><tr><th>Inscrits en</th><th class="num">Comptes</th>${ret.marks.map(d => html`<th class="num">Revenus après ${d} j</th>`)}</tr></thead><tbody>
        ${ret.cohorts.map(c => html`<tr><td>${c.label}</td><td class="num">${c.count}</td>${c.rates.map(r => html`<td class="num">${c.count ? pct(r) : '—'}</td>`)}</tr>`)}
      </tbody></table></div>
      <p class="muted">Approché : seule la dernière visite est connue. « Revenus après 30 j » = dernière visite au moins 30 jours après l’inscription, parmi les comptes inscrits depuis plus de 30 jours.</p>
    </section>
    <div class="grid2 even">
      <section class="card"><h2>Résiliations par mois</h2>
        <div class="table-wrap"><table><thead><tr><th>Mois</th><th class="num">Forfaits en cours</th><th class="num">Résiliés</th><th class="num">Taux</th></tr></thead><tbody>
          ${churn.map(c => html`<tr><td>${c.label}</td><td class="num">${c.running}</td><td class="num">${c.canceled}</td><td class="num">${pct(c.rate)}</td></tr>`)}
        </tbody></table></div>
        <p class="muted">Forfaits déclarés : seule la résiliation pendant l’essai existe pour l’instant.</p>
      </section>
      <section class="card"><h2>Fonctions utilisées</h2>
        ${known ? html`<p class="muted">Part des ${known} comptes à fiche récente (10.58.1 et plus) qui ont au moins une fiche du type.</p>
          <ul class="bars">${feats.map(f => html`<li><span>${f.label}</span><span class="bar-track"><i style="width:${Math.round(f.share / maxShare * 100)}%"></i></span><strong>${f.share} %</strong></li>`)}</ul>`
          : html`<p class="muted">Pas encore de données : les fiches de compte les envoient à partir de la 10.58.1.</p>`}
      </section>
    </div>`;
}

// ——— 10.58.1 : annonces dans l'appli ———
const ANNOUNCE_STATES = {live: ['En ligne', 'active'], scheduled: ['Programmée', 'trial'], ended: ['Terminée', ''], stopped: ['Arrêtée', 'canceled']};
const audienceLabel = id => AUDIENCES.find(a => a.id === id)?.label || id;
const localInput = time => { const d = new Date(time - new Date(time).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
function renderAnnouncements() {
  const list = [...data.announcements].sort((a, b) => Number(b.startsAt) - Number(a.startsAt));
  return html`<h1>Annonces</h1>
    <p class="note">Une annonce s’affiche une seule fois dans l’appli (bandeau « Lire »), au lancement suivant, pour le public choisi, y compris sans compte. Elle est relue au plus toutes les 6 heures : comptez ce délai.</p>
    <section class="card"><h2>Nouvelle annonce</h2>
      <form class="announce-form">
        <label>Titre <input type="text" name="title" maxlength="${ANNOUNCE_LIMITS.title}" required></label>
        <label>Texte <textarea name="body" maxlength="${ANNOUNCE_LIMITS.body}" required></textarea></label>
        <div class="plan-form">
          <label>Public <select name="audience">${AUDIENCES.map(a => html`<option value="${a.id}">${a.label}</option>`)}</select></label>
          <label>Niveau <select name="level">${LEVELS.map(l => html`<option value="${l.id}">${l.label}</option>`)}</select></label>
          <label>Début <input type="datetime-local" name="start" value="${localInput(Date.now())}"></label>
          <label>Durée (jours) <input type="number" name="days" min="1" max="${ANNOUNCE_LIMITS.days}" value="7"></label>
        </div>
        <p class="error" data-announce-error></p>
        <div class="msg-actions"><button type="submit" class="primary">Publier l’annonce</button></div>
      </form>
    </section>
    ${list.length ? html`<div class="msgs">${list.map(a => {
      const st = announcementState(a), [label, cls] = ANNOUNCE_STATES[st];
      return html`<article class="msg" data-announcement="${a.id}"><div class="msg-main">
        <div class="msg-head"><strong>${a.title}</strong><span class="pill ${cls}">${label}</span>${a.level === 'important' ? html`<span class="pill late">Important</span>` : ''}</div>
        <p class="msg-body">${a.body}</p>
        <p class="msg-meta">${audienceLabel(a.audience)} · du ${when(Number(a.startsAt))} au ${when(Number(a.endsAt))}${a.stoppedAt ? ` · arrêtée le ${when(a.stoppedAt)}` : ''}</p>
        <div class="msg-actions">${st === 'live' || st === 'scheduled' ? html`<button type="button" class="secondary" data-act="stop-announcement">Arrêter</button>` : ''}
          <button type="button" class="link" data-act="delete-announcement">Supprimer</button></div>
      </div></article>`;
    })}</div>` : html`<p class="card empty">Aucune annonce pour l’instant.</p>`}`;
}

/** Annonce publiée, arrêtée ou supprimée : document et journal dans le même lot. */
async function announcementAction(kind, payload) {
  const ref = DEMO ? null : kind === 'create' ? db.collection('announcements').doc() : db.collection('announcements').doc(payload.id);
  const id = ref?.id || payload.id || `local${Date.now()}`;
  const current = data.announcements.find(a => a.id === id);
  const label = payload.title || current?.title || '';
  const entry = logEntry(`announce-${kind}`, `announcements/${id}`, label, kind === 'create' ? `${audienceLabel(payload.audience)} · ${dateFr(payload.startsAt)} → ${dateFr(payload.endsAt)}` : '');
  const stoppedAt = Date.now();
  if (!DEMO) {
    const batch = db.batch();
    if (kind === 'create') batch.set(ref, {...payload, createdAt: serverTime(), createdBy: myUid()});
    if (kind === 'stop') batch.update(ref, {stoppedAt});
    if (kind === 'delete') batch.delete(ref);
    batch.set(db.collection('adminLog').doc(), {...entry, at: serverTime(), by: myUid()});
    await batch.commit();
  }
  if (kind === 'create') data.announcements.unshift({id, ...payload, createdAt: Date.now(), createdBy: myUid()});
  if (kind === 'stop') Object.assign(current, {stoppedAt});
  if (kind === 'delete') data.announcements = data.announcements.filter(a => a.id !== id);
  data.log.unshift({...entry, at: Date.now(), by: myUid()});
  compute(); render();
}

const CLIENT_FILTERS = [['all', 'Toutes'], ['active', 'Abonnés'], ['trial', 'Essai'], ['canceled', 'Essai résilié'], ['ended', 'Résiliés'], ['none', 'Sans forfait'], ['inactive', 'Inactives 14 j'], ['local', 'Locales']];
const clientCount = id => filterClients(rows, {state: id}).length;

function renderClients() {
  const list = filterClients(rows, {query: view.clientQuery, state: view.clientState, tag: view.clientTag});
  return html`<h1>Clients <span class="muted">(${rows.length})</span></h1>
    <div class="tools"><input type="search" id="client-q" placeholder="Rechercher une exploitation, un nom, une adresse" value="${view.clientQuery}" aria-label="Rechercher">
      <button type="button" class="secondary" data-act="csv-clients">Exporter (CSV)</button></div>
    <div class="chips" role="group" aria-label="Filtrer par état">${CLIENT_FILTERS.map(([id, label]) => html`<button type="button" data-client-state="${id}" aria-pressed="${view.clientState === id}">${label} · ${clientCount(id)}</button>`)}</div>
    ${tagCounts(rows).length ? html`<div class="chips" role="group" aria-label="Filtrer par étiquette">${tagCounts(rows).map(t => html`<button type="button" class="tag" data-client-tag="${t.tag}" aria-pressed="${view.clientTag === t.tag}"># ${t.tag} · ${t.count}</button>`)}</div>` : ''}
    ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Exploitation</th><th>Propriétaire</th><th class="num">Utilisateurs</th><th class="num">Surface</th><th>Forfait</th><th>État</th><th>Fin d’essai</th><th class="num">Mensuel</th><th>Dernière visite</th></tr></thead><tbody>
      ${list.map(r => html`<tr data-open="${r.id}" tabindex="0"><td><strong>${r.name}</strong>${grantFor(r.id) ? html` <span class="pill active">Aide ouverte</span>` : ''}${r.local ? html`<small>sur l’appareil, sans cloud</small>` : ''}${r.tags.length ? html`<small>${r.tags.map(t => `#${t}`).join(' ')}</small>` : ''}</td><td>${r.ownerName || '—'}<small>${r.ownerEmail}</small></td>
        <td class="num">${r.memberCount}${r.overLimit ? html` <span class="pill canceled" title="Au-delà du forfait">!</span>` : ''}</td>
        <td class="num">${surface(r.usage)}${r.usage ? html`<small>${r.usage.parcels} parcelle${r.usage.parcels > 1 ? 's' : ''}</small>` : ''}</td>
        <td>${r.planName ? html`${r.planName}<small>${r.cycle === 'annual' ? 'annuel' : 'mensuel'}</small>` : '—'}</td><td>${pill(r.state)}</td>
        <td>${r.trialEndsAt ? dateFr(r.trialEndsAt) : '—'}</td><td class="num">${r.mrr ? money(r.mrr) : r.perMonth && r.state === 'trial' ? html`<span class="muted">${money(r.perMonth)}</span>` : '—'}</td><td${isInactive(r) ? raw(' class="late"') : ''}>${ago(r.lastSeenAt)}</td></tr>`)}
    </tbody></table></div>` : html`<p class="card empty">Aucune exploitation ne correspond.</p>`}
    <dialog id="client-dialog"></dialog>`;
}

function openClient(id) {
  const r = rows.find(x => x.id === id), dlg = document.getElementById('client-dialog') || document.body.appendChild(Object.assign(document.createElement('dialog'), {id: 'client-dialog'}));
  if (!r) return;
  const sameOwner = rows.filter(x => x.ownerUid && x.ownerUid === r.ownerUid && x.id !== r.id);
  dlg.innerHTML = String(html`<div class="dlg"><div class="dlg-head"><div><h2>${r.name}</h2>${pill(r.state)}</div>
      <button type="button" class="secondary" data-act="close-dialog" aria-label="Fermer">Fermer</button></div>
    <dl>
      <dt>Propriétaire</dt><dd>${r.ownerName || '—'}${r.ownerEmail ? html` · <a href="mailto:${r.ownerEmail}">${r.ownerEmail}</a>` : ''}${r.ownerUid ? html` · <button type="button" class="link" data-open-account="${r.ownerUid}">Fiche compte</button>` : ''}</dd>
      ${grantFor(r.id) ? html`<dt>Aide à distance</dt><dd><span class="pill active">Ouverte ${untilLabel(grantFor(r.id).expiresAt)}</span> <button type="button" class="link" data-open-account="${grantFor(r.id).uid}">Ouvrir</button></dd>` : ''}
      <dt>Forfait</dt><dd>${r.planName ? `${r.planName}, ${r.cycle === 'annual' ? 'annuel' : 'mensuel'} · ${money(r.perMonth)} par mois` : 'Aucun'}</dd>
      ${r.startedAt ? html`<dt>Début de l’essai</dt><dd>${dateFr(r.startedAt)}</dd><dt>Fin de l’essai</dt><dd>${dateFr(r.trialEndsAt)}</dd><dt>Engagement jusqu’au</dt><dd>${dateFr(r.commitmentEndsAt)}</dd>` : ''}
      ${r.canceledAt ? html`<dt>Résilié le</dt><dd>${dateFr(r.canceledAt)}</dd>` : ''}
      <dt>Créée le</dt><dd>${dateFr(r.createdAt)}</dd>
      <dt>Dernière visite</dt><dd>${r.lastSeenAt ? `${ago(r.lastSeenAt)} (${dateFr(r.lastSeenAt)})` : 'inconnue (appli d’avant la 10.57.1)'}</dd>
      <dt>Parcelles</dt><dd>${r.usage ? `${r.usage.parcels} · ${surface(r.usage)}` : '—'}</dd>
      ${r.local ? html`<dt>Stockage</dt><dd>Sur l’appareil, sans exploitation cloud</dd>` : ''}
      <dt>Identifiant</dt><dd><code>${r.id}</code></dd>
    </dl>
    <h2>Utilisateurs (${r.memberCount})</h2>
    <div class="table-wrap"><table><thead><tr><th>Nom</th><th>Adresse</th><th>Rôle</th></tr></thead><tbody>
      ${r.members.map(m => html`<tr><td>${m.name || '—'}</td><td>${m.email ? html`<a href="mailto:${m.email}">${m.email}</a>` : '—'}</td><td>${roleLabel(m.role)}</td></tr>`)}
    </tbody></table></div>
    ${sameOwner.length ? html`<p class="muted">Autres exploitations du même propriétaire : ${sameOwner.map(x => x.name).join(', ')}.</p>` : ''}
    <form class="tags-form" data-row="${r.id}"><label>Étiquettes <small class="muted">(séparées par des virgules, visibles de vous seul)</small>
      <input type="text" name="tags" value="${r.tags.join(', ')}" placeholder="prospect chaud, bêta-testeur" maxlength="300"></label>
      <button type="submit" class="secondary">Enregistrer</button><p class="error" id="tags-error"></p></form>
    ${clientActions(r)}
  </div>`);
  if (!dlg.open) dlg.showModal();
}

function clientActions(r) {
  if (r.local) return r.subscription ? html`<p class="muted">Forfait gardé sur l’appareil de l’utilisateur : lui seul peut le modifier.</p>` : '';
  const actions = availableActions(r);
  const history = data.log.filter(e => e.target === `workspaces/${r.id}`);
  return html`<section class="actions-box"><h2>Actions sur le forfait</h2>
    ${actions.length ? html`<div class="msg-actions">
      ${actions.includes('extend-trial') ? html`<button type="button" class="secondary" data-sub-action="extend-trial" data-row="${r.id}">Prolonger l’essai de 15 jours</button>` : ''}
      ${actions.includes('offer-month') ? html`<button type="button" class="secondary" data-sub-action="offer-month" data-row="${r.id}">Offrir un mois</button>` : ''}
    </div>
    ${actions.includes('change-plan') ? html`<form class="plan-form" data-row="${r.id}"><label>Corriger le forfait
        <select name="plan">${PLANS.map(p => html`<option value="${p.id}" ${raw(p.id === r.plan ? 'selected' : '')}>${p.name}</option>`)}</select></label>
      <label>Périodicité <select name="cycle"><option value="monthly" ${raw(r.cycle === 'monthly' ? 'selected' : '')}>mensuel</option><option value="annual" ${raw(r.cycle === 'annual' ? 'selected' : '')}>annuel</option></select></label>
      <button type="submit" class="secondary">Corriger</button></form>` : ''}
    <p class="muted">Le propriétaire voit le changement dans « Mon forfait » à sa prochaine synchronisation. Chaque action est inscrite au journal.</p>`
    : html`<p class="muted">${r.subscription ? 'Forfait résilié : aucune action.' : 'Aucun forfait : rien à modifier.'}</p>`}
    <p class="error" id="sub-error"></p>
    ${history.length ? html`<h2>Historique</h2><ul class="log-list">${history.map(e => html`<li><strong>${SUB_ACTIONS[e.action] || e.action}</strong> · ${when(e.at)}<small>${e.detail}</small></li>`)}</ul>` : ''}
  </section>`;
}

function renderContacts() {
  const list = filterContacts(contacts, {query: view.contactQuery, owners: view.contactOwners});
  return html`<h1>Contacts <span class="muted">(${contacts.length})</span></h1>
    <div class="tools"><input type="search" id="contact-q" placeholder="Rechercher un nom, une adresse, une exploitation" value="${view.contactQuery}" aria-label="Rechercher">
      <button type="button" class="secondary" data-act="copy-emails">Copier les adresses (${list.length})</button>
      <button type="button" class="secondary" data-act="csv-contacts">Exporter (CSV)</button></div>
    <div class="chips" role="group" aria-label="Filtrer"><button type="button" data-contact-owners="0" aria-pressed="${!view.contactOwners}">Tous</button><button type="button" data-contact-owners="1" aria-pressed="${view.contactOwners}">Propriétaires seulement</button></div>
    <p class="ok" id="contact-done"></p>
    ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Nom</th><th>Adresse</th><th>Exploitations</th><th>Forfait</th><th>Dernière visite</th><th class="num">Messages</th></tr></thead><tbody>
      ${list.map(c => html`<tr><td>${c.name || '—'}</td><td><a href="mailto:${c.email}">${c.email}</a></td>
        <td>${c.workspaces.length ? c.workspaces.map(w => html`<div>${w.name} <small style="display:inline">· ${roleLabel(w.role)}</small></div>`) : html`<span class="muted">${c.lastSeenAt ? 'Compte sans exploitation cloud' : 'Message au support'}</span>`}</td>
        <td>${c.plans.join(', ') || '—'}</td><td>${ago(c.lastSeenAt)}</td><td class="num">${c.messages || ''}</td></tr>`)}
    </tbody></table></div>` : html`<p class="card empty">Aucun contact ne correspond.</p>`}
    <p class="muted">Les adresses servent au suivi des comptes et du support, jamais à de la prospection sans accord (RGPD).</p>`;
}

const SUPPORT_FILTERS = [['nouveau', 'Nouveaux'], ['en-cours', 'En cours'], ['resolu', 'Résolus'], ['all', 'Tous'], ['rgpd', 'RGPD']];
const supportMatch = (m, id) => id === 'all' || (id === 'rgpd' ? Boolean(RGPD_LABELS[m.request]) : m.status === id);

const SUPPORT_ORDERS = [['waiting', 'Plus longue attente'], ['recent', 'Plus récents']];
const duration = value => value == null ? '—' : waitLabel(value);

function renderSupport() {
  const counts = supportCounts(messages);
  const found = searchMessages(messages, view.supportQuery, {threads, notes: noteText});
  const list = sortMessages(found.filter(m => supportMatch(m, view.supportFilter)), view.supportOrder);
  const stats = responseStats(messages);
  const more = data.cursors.messages != null;
  return html`<h1>Messages du support</h1>
    <div class="notify card"><div><strong>Notifications</strong><p class="muted" id="notify-state">${DEMO ? 'Indisponibles en démonstration.' : 'Vérification…'}</p></div>
      ${DEMO ? '' : html`<button type="button" class="secondary" data-act="notify" id="notify-btn" hidden>Me prévenir des nouveaux messages</button>`}</div>
    <p class="muted support-stats">Première réponse (30 derniers jours) : <strong>${duration(stats.average)}</strong> en moyenne, ${duration(stats.median)} en médiane
      · ${stats.waiting} en attente${stats.waiting ? html`, le plus ancien depuis <strong>${waitLabel(stats.oldest)}</strong>` : ''}${DEMO ? '' : html` · nouveaux messages affichés en direct`}.</p>
    <div class="tools"><input type="search" id="support-q" placeholder="Rechercher dans les messages, réponses, notes et conversations ouvertes" value="${view.supportQuery}" aria-label="Rechercher dans le support"></div>
    <div class="tools">
      <div class="chips" role="group" aria-label="Filtrer par statut">${SUPPORT_FILTERS.map(([id, label]) => html`<button type="button" data-support-filter="${id}" aria-pressed="${view.supportFilter === id}">${label} · ${view.supportQuery || id === 'rgpd' ? found.filter(m => supportMatch(m, id)).length : counts[id]}</button>`)}</div>
      <div class="chips" role="group" aria-label="Ordre">${SUPPORT_ORDERS.map(([id, label]) => html`<button type="button" data-support-order="${id}" aria-pressed="${view.supportOrder === id}">${label}</button>`)}
        <button type="button" data-act="support-group" aria-pressed="${view.supportGroup}">Par personne</button></div>
    </div>
    ${renderTemplates()}
    ${!list.length ? html`<p class="card empty">Aucun message ici.</p>`
      : view.supportGroup ? html`<div class="msgs">${groupByAuthor(list).map(g => html`<section class="group"><h2>${g.name || g.email || 'Compte sans nom'} <span class="muted">· ${g.messages.length} message${g.messages.length > 1 ? 's' : ''}${g.waiting ? ` · attend depuis ${waitLabel(Date.now() - g.waiting)}` : ''}</span></h2>
          <div class="msgs">${g.messages.map(renderMessage)}</div></section>`)}</div>`
      : html`<div class="msgs">${list.map(renderMessage)}</div>`}
    ${more ? html`<p class="more"><button type="button" class="secondary" data-act="more" data-kind="messages">Charger les ${PAGE} messages plus anciens</button>
      <span class="muted">Les compteurs portent sur les messages chargés ; tous les nouveaux le sont toujours.</span></p>` : ''}`;
}

const when = time => time ? new Date(time).toLocaleString('fr-FR', {dateStyle: 'medium', timeStyle: 'short'}) : '';

/** Demande RGPD : nature et échéance légale (un mois). */
function rgpdPill(m) {
  if (!RGPD_LABELS[m.request]) return '';
  const r = rgpdRequests([m])[0];
  return html`<span class="pill ${r.done ? '' : r.daysLeft <= 7 ? 'late' : 'trial'}">RGPD · ${RGPD_LABELS[m.request]}${r.done ? '' : ` · avant le ${dateFr(r.deadline)}`}</span>`;
}

/** Encadré client à côté du message : forfait, dernière visite, surface, version, appareil (10.58.0). */
function clientCard(m) {
  const c = clientCardFor(m, rows, profileMap);
  if (!c) return '';
  const f = c.main;
  return html`<aside class="client-card" aria-label="Client">
    ${f ? html`<p><strong>${f.name}</strong> ${pill(f.state)}</p><p class="muted">${f.planName || 'Sans forfait'}${c.farms.length > 1 ? ` · ${c.farms.length} exploitations` : ''}</p>` : html`<p class="muted">Aucune exploitation connue.</p>`}
    <dl><dt>Visite</dt><dd>${ago(c.lastSeenAt)}</dd><dt>Parcelles</dt><dd>${c.usage ? `${c.usage.parcels} · ${surface(c.usage)}` : '—'}</dd>
      <dt>Version</dt><dd>${versionLabel(c.appVersion)}</dd>${c.device ? html`<dt>Appareil</dt><dd>${c.device}</dd>` : ''}</dl>
    <p class="msg-actions">${f ? html`<button type="button" class="link" data-open-client="${f.id}">Exploitation</button>` : ''}<button type="button" class="link" data-open-account="${c.uid}">Compte</button></p>
    ${activeGrants().some(g => g.uid === c.uid) ? html`<span class="pill active">Aide à distance ouverte</span>` : ''}
  </aside>`;
}

function renderMessage(m) {
  const subject = encodeURIComponent(`Parcelles : votre message (${topicLabel(m.topic).toLowerCase()})`);
  const quote = encodeURIComponent(`\n\n—\nVotre message du ${dateFr(m.createdAt)} :\n${m.body}`);
  const loaded = threadLoaded(m);
  const thread = loaded ? threadFor(m, threads.get(m.id) || []) : [];
  const note = noteText.get(m.id) || '';
  const since = waitingSince(m);
  return html`<article class="msg" data-msg="${m.id}">
    <div class="msg-main">
    <div class="msg-head"><strong>${topicLabel(m.topic)}</strong><span class="pill ${m.status}">${SUPPORT_LABELS[m.status] || m.status}</span>
      ${since ? html`<span class="pill ${isLate(m) ? 'late' : 'wait'}">Attend depuis ${waitLabel(Date.now() - since)}</span>` : ''}
      ${rgpdPill(m)}
      <span class="muted">${when(m.createdAt || Date.now())}</span>${thread.length ? html`<span class="muted">· ${thread.length} échange${thread.length > 1 ? 's' : ''}</span>` : ''}</div>
    <p class="msg-body">${m.body}</p>
    <p class="msg-meta">${m.authorName || 'Compte'}${m.authorEmail ? ` · ${m.authorEmail}` : ''}${m.contactEmail && m.contactEmail !== m.authorEmail ? ` · répondre à ${m.contactEmail}` : ''} · version ${m.appVersion || '?'}${m.device ? ` · ${m.device}` : ''}</p>
    ${thread.length ? html`<ol class="thread">${thread.map(e => html`<li class="${e.by === 'admin' ? 'from-admin' : 'from-user'}"><p class="msg-meta">${e.by === 'admin' ? 'Vous' : m.authorName || 'L’utilisateur'} · ${when(e.createdAt)}</p><p class="msg-body">${e.body}</p></li>`)}</ol>` : ''}
    ${loaded ? '' : html`<p><button type="button" class="link" data-act="load-thread">Voir la conversation${m.followUpAt && ms(m.followUpAt) > ms(m.repliedAt) ? ' (relance de l’utilisateur)' : ''}</button></p>`}
    ${note ? html`<p class="note-internal"><strong>Note interne :</strong> ${note}</p>` : ''}
    <div class="msg-actions">
      <div class="seg" role="group" aria-label="Statut">${Object.entries(SUPPORT_LABELS).map(([id, label]) => html`<button type="button" data-status="${id}" aria-pressed="${m.status === id}">${label}</button>`)}</div>
      ${isEmail(m.replyTo) ? html`<a class="secondary" href="mailto:${m.replyTo}?subject=${raw(subject)}&body=${raw(quote)}">Écrire par e-mail</a>` : ''}
      <button type="button" class="secondary" data-act="toggle-form" data-form="reply">Répondre dans l’appli</button>
      <button type="button" class="secondary" data-act="toggle-form" data-form="note">${note ? 'Modifier la note' : 'Note interne'}</button>
    </div>
    <form class="reply-form" data-kind="reply" hidden>
      ${data.templates.length ? html`<label class="template-pick">Réponse type <select data-template aria-label="Insérer une réponse type"><option value="">Choisir…</option>${data.templates.map(t => html`<option value="${t.id}">${t.title}</option>`)}</select></label>` : ''}
      <label class="sr" for="reply-${m.id}">Réponse</label>
      <textarea id="reply-${m.id}" name="body" maxlength="4000" placeholder="La réponse s’ajoute à la conversation dans « Mes messages » de l’appli ; l’utilisateur peut vous répondre."></textarea>
      <label class="check-line"><input type="checkbox" name="resolve" checked> Marquer « Résolu »</label>
      <p class="error" data-reply-error></p>
      <div class="msg-actions"><button type="submit" class="primary">Envoyer la réponse</button></div>
    </form>
    <form class="reply-form" data-kind="note" hidden>
      <label class="sr" for="note-${m.id}">Note interne</label>
      <textarea id="note-${m.id}" name="body" maxlength="4000" placeholder="Visible seulement dans l’espace gérant.">${note}</textarea>
      <p class="error" data-reply-error></p>
      <div class="msg-actions"><button type="submit" class="secondary">Enregistrer la note</button></div>
    </form>
    </div>
    ${clientCard(m)}
  </article>`;
}

/** Réponses types (10.58.0) : liste, ajout, modification, suppression ; {nom} = prénom de l'auteur. */
function renderTemplates() {
  return html`<details class="card templates"${raw(view.templatesOpen ? ' open' : '')}><summary>Réponses types (${data.templates.length})</summary>
    <p class="muted">Insérées depuis le formulaire de réponse. Écrivez <code>{nom}</code> pour le prénom de l’utilisateur.</p>
    ${data.templates.length ? html`<ul class="template-list">${data.templates.map(t => html`<li data-template-id="${t.id}"><div><strong>${t.title}</strong><small>${t.body}</small></div>
      <span class="msg-actions"><button type="button" class="link" data-act="edit-template">Modifier</button><button type="button" class="link" data-act="delete-template">Supprimer</button></span></li>`)}</ul>` : ''}
    <form class="template-form" data-id="">
      <label>Titre <input type="text" name="title" maxlength="80" autocomplete="off"></label>
      <label>Texte <textarea name="body" maxlength="4000"></textarea></label>
      <p class="error" data-template-error></p>
      <div class="msg-actions"><button type="submit" class="secondary">Enregistrer la réponse type</button><button type="reset" class="link">Vider</button></div>
    </form>
  </details>`;
}

// ——— Modération (10.57.2) ———
const REPORT_REASON = {spam: 'Publicité ou spam', insulte: 'Propos insultants', hors: 'Hors sujet', autre: 'Autre'};
function renderModeration() {
  const sugg = [...data.suggestions].sort((a, b) => (b.votes || 0) - (a.votes || 0) || ms(b.createdAt) - ms(a.createdAt));
  return html`<h1>Modération</h1>
    <section class="card"><h2>Signalements (${data.reports.length})</h2>
      ${data.reports.length ? html`<div class="msgs">${data.reports.map(r => {
        const c = data.reported.get(r.path);
        const label = c ? (c.title || String(c.body || '').slice(0, 60)) : r.path;
        return html`<article class="msg" data-report="${r.id}" data-path="${r.path}" data-label="${label}">
          <div class="msg-head"><strong>${REPORT_REASON[r.reason] || r.reason}</strong><span class="muted">${when(ms(r.createdAt))}</span>
            ${c?.hidden ? html`<span class="pill canceled">Masqué</span>` : ''}</div>
          ${c ? html`${c.title ? html`<p><strong>${c.title}</strong></p>` : ''}<p class="msg-body">${c.body}</p><p class="msg-meta">${c.authorName || 'Auteur'} · ${r.path.includes('/replies/') ? 'réponse' : 'sujet'}</p>`
            : html`<p class="muted">Message déjà supprimé.</p>`}
          <div class="msg-actions">
            ${c ? html`<button type="button" class="secondary" data-mod="hide" data-hidden="${c.hidden ? '' : '1'}">${c.hidden ? 'Afficher' : 'Masquer'}</button>
              <button type="button" class="secondary" data-mod="delete">Supprimer le message</button>` : ''}
            <button type="button" class="secondary" data-mod="dismiss">Classer le signalement</button>
          </div></article>`;
      })}</div>` : html`<p class="muted">Aucun signalement en attente.</p>`}
    </section>
    <section class="card"><h2>Suggestions (${sugg.length})</h2>
      ${sugg.length ? html`<div class="table-wrap"><table><thead><tr><th>Suggestion</th><th class="num">Soutiens</th><th>Statut</th></tr></thead><tbody>
        ${sugg.map(t => html`<tr data-path="forum/${t.id}" data-label="${t.title}"><td><strong>${t.title}</strong>${t.hidden ? html` <span class="pill canceled">Masquée</span>` : ''}<small>${String(t.body || '').slice(0, 160)}</small></td>
          <td class="num">${t.votes || 0}</td>
          <td><select data-mod-status aria-label="Statut de « ${t.title} »"><option value="">Sans statut</option>${SUGGESTION_STATUSES.map(st => html`<option value="${st.id}" ${raw(t.status === st.id ? 'selected' : '')}>${st.label}</option>`)}</select></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">Aucune suggestion.</p>`}
    </section>`;
}

const LOG_LABELS = {...SUB_ACTIONS, 'account-delete': 'Compte supprimé', 'account-disable': 'Compte suspendu', 'account-enable': 'Compte réactivé',
  'account-signout': 'Déconnecté partout', 'account-reset': 'Lien de mot de passe envoyé', 'remote-open': 'Aide à distance : lecture', 'remote-edit': 'Aide à distance : correction',
  'remote-command': 'Aide à distance : commande', 'remote-end': 'Aide à distance : arrêtée', 'announce-create': 'Annonce publiée', 'announce-stop': 'Annonce arrêtée', 'announce-delete': 'Annonce supprimée', 'forum-hide': 'Forum : visibilité', 'forum-delete': 'Forum : message supprimé', 'forum-dismiss': 'Signalement classé', 'forum-status': 'Suggestion : statut'};
function renderJournal() {
  return html`<h1>Journal du gérant</h1>
    <p class="muted">Actions sur les forfaits et modération, les plus récentes d’abord. Le journal ne peut être ni modifié ni effacé.</p>
    ${data.log.length ? html`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Action</th><th>Sur</th><th>Détail</th></tr></thead><tbody>
      ${data.log.map(e => html`<tr><td>${when(e.at)}</td><td>${LOG_LABELS[e.action] || e.action}</td><td>${e.label || e.target}</td><td>${e.detail}</td></tr>`)}
    </tbody></table></div>` : html`<p class="card empty">Aucune action pour l’instant.</p>`}
    ${data.cursors.log != null ? html`<p class="more"><button type="button" class="secondary" data-act="more" data-kind="log">Charger les ${PAGE} actions plus anciennes</button></p>` : ''}`;
}

// ——— 10.58.2 : fiche compte, aide à distance (avec accord), contrôle du compte ———
const dialogEl = id => document.getElementById(id) || document.body.appendChild(Object.assign(document.createElement('dialog'), {id}));
const activeGrants = () => data.grants.filter(g => grantActive(g));
const grantFor = rowId => activeGrants().find(g => g.id === rowId) || null;
const accountState = new Map(); // uid → aperçu du Worker (état du compte, ce que la suppression effacerait)
const DIAG_LABELS = {build: 'Version', device: 'Appareil', screen: 'Écran', installed: 'Installée', online: 'En ligne', storageMb: 'Espace utilisé (Mo)',
  quotaMb: 'Espace permis (Mo)', persisted: 'Stockage protégé', serviceWorker: 'Service worker', pendingSync: 'Envois en attente', conflicts: 'Conflits', at: 'Relevé le'};
const yes = v => v === true ? 'oui' : v === false ? 'non' : v;

function diagnosticHtml(d = {}) {
  const rowsOut = Object.entries(DIAG_LABELS).filter(([k]) => d[k] !== undefined && d[k] !== null && d[k] !== '')
    .map(([k, label]) => html`<dt>${label}</dt><dd>${k === 'at' ? when(d.at) : k === 'build' ? versionLabel(d.build) : String(yes(d[k]))}</dd>`);
  return html`<dl class="diag">${rowsOut}</dl>${(d.errors || []).length ? html`<p class="muted">Dernières erreurs :</p><ul class="log-list">${d.errors.map(e => html`<li>${e.message}<small>${when(e.at)}</small></li>`)}</ul>` : ''}`;
}

function grantHtml(g) {
  const last = g.command ? `Dernière commande : ${COMMANDS[g.command.type] || g.command.type}, ${ms(g.commandDoneAt) >= ms(g.command.at) ? 'exécutée' : 'en attente de l’appli'}.` : '';
  return html`<article class="grant" data-grant="${g.id}">
    <p><strong>${g.farmName || 'Exploitation'}</strong> <span class="pill active">Aide ouverte ${untilLabel(g.expiresAt)}</span>${g.workspaceId ? '' : html` <span class="pill">${g.copy ? 'locale, copie envoyée' : 'locale, sans copie'}</span>`}</p>
    ${diagnosticHtml(g.diagnostic)}
    ${last ? html`<p class="muted">${last}</p>` : ''}
    <div class="msg-actions">
      ${g.workspaceId || g.copy ? html`<button type="button" class="primary" data-open-data="${g.id}">Ouvrir les données</button>` : ''}
      ${Object.entries(COMMANDS).map(([type, label]) => html`<button type="button" class="secondary" data-command="${type}">${label}</button>`)}
      <button type="button" class="link" data-act="end-grant">Arrêter l’accès</button>
    </div>
    <p class="error" data-grant-error></p>
  </article>`;
}

/** Fiche compte (uid) : identité, exploitations, aide à distance, contrôle du compte, historique. */
function openAccount(uid) {
  const dlg = dialogEl('account-dialog');
  const prof = profileMap.get(uid), contact = contacts.find(c => c.uids.includes(uid));
  const farms = rows.filter(r => r.members.some(m => m.uid === uid));
  const email = prof?.email || contact?.email || '', name = prof?.displayName || contact?.name || email || 'Compte sans nom';
  const grants = activeGrants().filter(g => g.uid === uid), state = accountState.get(uid);
  const history = data.log.filter(e => e.target === `users/${uid}` || grants.some(g => e.target.startsWith(`supportAccess/${g.id}`)));
  dlg.innerHTML = String(html`<div class="dlg" data-account="${uid}"><div class="dlg-head"><div><h2>${name}</h2>${state?.disabled ? html`<span class="pill canceled">Suspendu</span>` : ''}</div>
      <button type="button" class="secondary" data-act="close-dialog" aria-label="Fermer">Fermer</button></div>
    <dl><dt>Adresse</dt><dd>${email ? html`<a href="mailto:${email}">${email}</a>` : '—'}</dd>
      <dt>Inscrit le</dt><dd>${dateFr(ms(prof?.createdAt)) || '—'}</dd><dt>Dernière visite</dt><dd>${ago(ms(prof?.lastSeenAt))}</dd>
      <dt>Version</dt><dd>${prof?.appVersion ? versionLabel(prof.appVersion) : '—'}</dd><dt>Identifiant</dt><dd><code>${uid}</code></dd></dl>
    <h2>Exploitations</h2>
    ${farms.length ? html`<ul class="log-list">${farms.map(r => html`<li><button type="button" class="link" data-open-client="${r.id}">${r.name}</button> · ${roleLabel(r.members.find(m => m.uid === uid)?.role)} ${pill(r.state)}</li>`)}</ul>` : html`<p class="muted">Aucune.</p>`}
    <section class="actions-box"><h2>Aide à distance</h2>
      ${grants.length ? grants.map(grantHtml) : html`<p class="muted">Aucun accès ouvert. L’utilisateur peut l’ouvrir pour 24 h depuis Aide › Support › « Aide à distance » (propriétaire de l’exploitation).</p>`}
    </section>
    <section class="actions-box"><h2>Contrôle du compte</h2>
      <p class="muted" id="account-state">${DEMO ? 'Démonstration : aucune action n’est envoyée.' : state ? accountSummary(state) : 'Lecture de l’état du compte…'}</p>
      <div class="msg-actions">
        ${email ? html`<button type="button" class="secondary" data-account-act="reset">Envoyer un lien de mot de passe</button>` : ''}
        <button type="button" class="secondary" data-account-act="signout">Déconnecter partout</button>
        <button type="button" class="secondary" data-account-act="disable">${state?.disabled ? 'Réactiver le compte' : 'Suspendre le compte'}</button>
        <button type="button" class="danger" data-account-act="delete">Supprimer le compte…</button>
      </div>
      <form class="delete-form" hidden>
        <p class="error">Suppression définitive : exploitations possédées (et l’accès de leurs autres membres), appartenances, messages du support, sujets du forum, fichiers, clés d’accès et compte de connexion. Rien ne pourra être récupéré.</p>
        <label>Pour confirmer, saisissez l’adresse du compte${email ? '' : ' (ou son identifiant)'} <input type="text" name="confirm" autocomplete="off" spellcheck="false"></label>
        <label class="check-line"><input type="checkbox" name="told"> L’utilisateur l’a demandé ou en a été prévenu</label>
        <div class="msg-actions"><button type="submit" class="danger">Supprimer définitivement</button></div>
      </form>
      <p class="error" id="account-error"></p><p class="ok" id="account-ok"></p>
    </section>
    ${history.length ? html`<h2>Historique</h2><ul class="log-list">${history.map(e => html`<li><strong>${LOG_LABELS[e.action] || e.action}</strong> · ${when(e.at)}<small>${e.detail}</small></li>`)}</ul>` : ''}
  </div>`);
  if (!dlg.open) dlg.showModal();
  if (!DEMO && !state) workerCall('/admin/account/preview', {uid}).then(out => {
    accountState.set(uid, out);
    if (dlg.open && dlg.querySelector(`[data-account="${uid}"]`)) openAccount(uid);
  }).catch(e => { const el = document.getElementById('account-state'); if (el) el.textContent = `État du compte indisponible : ${e.message}`; });
}

function accountSummary(st) {
  if (!st.exists) return 'Compte de connexion déjà supprimé.';
  const owned = st.owned.map(w => `${w.name || w.id}${w.others ? ` (${w.others} autre${w.others > 1 ? 's' : ''} membre${w.others > 1 ? 's' : ''})` : ''}`).join(', ');
  return [`Compte ${st.disabled ? 'suspendu' : 'actif'}`, owned ? `propriétaire de : ${owned}` : 'aucune exploitation possédée',
    st.memberOf.length ? `membre de : ${st.memberOf.map(w => w.name || w.id).join(', ')}` : '', `${st.messages} message${st.messages > 1 ? 's' : ''} au support`,
    `${st.passkeys} clé${st.passkeys > 1 ? 's' : ''} d’accès`].filter(Boolean).join(' · ') + '.';
}

async function accountAction(uid, kind, button) {
  const out = document.getElementById('account-error'), ok = document.getElementById('account-ok');
  out.textContent = ''; ok.textContent = '';
  const st = accountState.get(uid), email = profileMap.get(uid)?.email || contacts.find(c => c.uids.includes(uid))?.email || '';
  const ask = {reset: `Envoyer à ${email} un lien pour choisir un nouveau mot de passe ?`,
    signout: 'Déconnecter ce compte sur tous ses appareils ? Ses sessions ouvertes s’arrêtent au plus tard dans l’heure ; il devra se reconnecter.',
    disable: st?.disabled ? 'Réactiver ce compte ?' : 'Suspendre ce compte ? Il ne pourra plus se connecter ni synchroniser jusqu’à sa réactivation. Ses données restent intactes.'}[kind];
  if (ask && !confirm(ask)) return;
  if (DEMO) { ok.textContent = 'Démonstration : rien n’a été envoyé.'; return; }
  if (button) button.disabled = true;
  try {
    if (kind === 'reset') {
      await auth.sendPasswordResetEmail(email);
      await db.collection('adminLog').add({...logEntry('account-reset', `users/${uid}`, email, ''), at: serverTime(), by: myUid()});
      ok.textContent = 'Lien envoyé.';
    }
    if (kind === 'signout') { await workerCall('/admin/account/signout', {uid}); ok.textContent = 'Sessions révoquées.'; }
    if (kind === 'disable') { const r = await workerCall('/admin/account/disable', {uid, disabled: !st?.disabled}); accountState.set(uid, {...st, disabled: r.disabled}); ok.textContent = r.disabled ? 'Compte suspendu.' : 'Compte réactivé.'; }
    data.log.unshift({...logEntry(`account-${kind === 'disable' ? (accountState.get(uid)?.disabled ? 'disable' : 'enable') : kind}`, `users/${uid}`, email, ''), at: Date.now(), by: myUid()});
    if (kind === 'disable') openAccount(uid);
  } catch (e) { out.textContent = e?.message || 'Action impossible.'; }
  finally { if (button) button.disabled = false; }
}

async function deleteAccount(uid, form) {
  const out = document.getElementById('account-error'), ok = document.getElementById('account-ok');
  if (!form.told.checked) { out.textContent = 'Cochez la case : l’utilisateur doit l’avoir demandé ou en être prévenu.'; return; }
  if (!confirm('Dernière confirmation : supprimer définitivement ce compte et ses données ?')) return;
  if (DEMO) { ok.textContent = 'Démonstration : rien n’a été supprimé.'; return; }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const r = await workerCall('/admin/account/delete', {uid, confirmEmail: form.confirm.value});
    ok.textContent = `Compte supprimé : ${r.workspaces} exploitation(s), ${r.documents} document(s), ${r.files} fichier(s).${r.notes?.length ? ` À faire : ${r.notes.join(' ; ')}.` : ''}`;
    accountState.delete(uid);
    setTimeout(() => { document.getElementById('account-dialog')?.close(); refresh({force: true}); }, 2500);
  } catch (e) { out.textContent = e?.message || 'Suppression impossible.'; button.disabled = false; }
}

/** Commande envoyée à l'appli de l'utilisateur pendant l'aide à distance (commande et journal dans le même lot). */
async function sendCommand(grantId, type) {
  const g = data.grants.find(x => x.id === grantId);
  if (!DEMO) {
    const batch = db.batch();
    batch.update(db.collection('supportAccess').doc(grantId), {command: {type, at: serverTime(), by: myUid()}});
    batch.set(db.collection('adminLog').doc(), {...logEntry('remote-command', `supportAccess/${grantId}`, g.farmName, COMMANDS[type]), at: serverTime(), by: myUid()});
    await batch.commit();
  }
  g.command = {type, at: Date.now(), by: myUid()};
  data.log.unshift({...logEntry('remote-command', `supportAccess/${grantId}`, g.farmName, COMMANDS[type]), at: Date.now(), by: myUid()});
  compute();
  watchGrant(grantId);
}
/** Pendant qu'une commande attend : l'accord est suivi en direct (réponse de l'appli, diagnostic rafraîchi, arrêt). */
const grantWatchers = new Map();
function watchGrant(grantId) {
  if (DEMO || grantWatchers.has(grantId)) return;
  grantWatchers.set(grantId, db.collection('supportAccess').doc(grantId).onSnapshot(snap => {
    const i = data.grants.findIndex(x => x.id === grantId);
    if (!snap.exists) { if (i >= 0) data.grants.splice(i, 1); grantWatchers.get(grantId)?.(); grantWatchers.delete(grantId); }
    else if (i >= 0) data.grants[i] = {id: grantId, ...plain(snap.data())}; else data.grants.push({id: grantId, ...plain(snap.data())});
    compute();
    const dlg = document.getElementById('account-dialog'), uid = dlg?.open && dlg.querySelector('[data-account]')?.dataset.account;
    if (uid && !dlg.querySelector('.delete-form:not([hidden])')) openAccount(uid);
  }, () => grantWatchers.delete(grantId)));
}
async function endGrant(grantId) {
  const g = data.grants.find(x => x.id === grantId);
  if (!DEMO) {
    const batch = db.batch();
    batch.delete(db.collection('supportAccess').doc(grantId));
    batch.set(db.collection('adminLog').doc(), {...logEntry('remote-end', `supportAccess/${grantId}`, g.farmName, ''), at: serverTime(), by: myUid()});
    await batch.commit();
    if (g.copy) { await ensureStorage(); await fb.storage().ref(COPY_PATH(g.uid)).delete().catch(() => {}); }
  }
  data.grants = data.grants.filter(x => x.id !== grantId);
  data.log.unshift({...logEntry('remote-end', `supportAccess/${grantId}`, g.farmName, ''), at: Date.now(), by: myUid()});
  compute();
}
async function ensureStorage() {
  if (!fb.storage) await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-storage-compat.js`);
}

// Visionneuse des données pendant l'aide à distance : par type, recherche, détail, correction des champs simples.
let remote = null;
const entityLabel = p => String(p?.name || p?.nom || p?.title || p?.label || p?.type || p?.id || '').slice(0, 80) || '(sans nom)';
const scalar = v => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const SUPPORT_ENTITIES=['parcelles','interventions','tasks','rotations','observations','points','weatherStations','products'];
const SUPPORT_EDIT_FIELDS=new Set(['nom','type','date','plannedDate','status','note','description','commune','surfaceHa','culture','ilot','priority','dueDate']);

async function openData(grantId) {
  const g = data.grants.find(x => x.id === grantId);
  const dlg = dialogEl('data-dialog');
  dlg.classList.add('wide');
  dlg.innerHTML = String(html`<div class="dlg"><p class="muted">Lecture des données de ${g.farmName || 'l’exploitation'}…</p></div>`);
  if (!dlg.open) dlg.showModal();
  try {
    const entities = {};
    if (DEMO) {
      for (const [type, list] of Object.entries(data.remoteData || {})) entities[type] = list.map(p => ({id: p.id, docId: `${type}__${p.id}`, payload: structuredClone(p)}));
    } else {
      await db.collection('adminLog').add({...logEntry('remote-open', `supportAccess/${grantId}`, g.farmName, g.workspaceId ? 'lecture des fiches' : 'lecture de la copie'), at: serverTime(), by: myUid()});
      if (g.workspaceId) {
        const {decodeCloudDocument} = await import('./sync.js');
        const snap = await db.collection('workspaces').doc(g.workspaceId).collection('data').where('entityType','in',SUPPORT_ENTITIES).get();
        for (const d of snap.docs) {
          const doc = decodeCloudDocument(d.data());
          if (!doc?.entityType || !doc.payload) continue;
          (entities[doc.entityType] ||= []).push({id: doc.entityId, docId: d.id, payload: doc.payload});
        }
      } else {
        const copy=await readSupportCopy({bucket:globalThis.PARCELLES_FIREBASE_CONFIG?.storageBucket,uid:g.uid,user:fb.auth().currentUser});
        for (const [type, list] of Object.entries(copy || {})) if (Array.isArray(list) && list.some(x => x?.id)) entities[type] = list.filter(x => x?.id).map(p => ({id: p.id, docId: '', payload: p}));
      }
    }
    const types = Object.keys(entities).sort((a, b) => entities[b].length - entities[a].length);
    remote = {grant: g, entities, readOnly: !g.workspaceId, type: types[0] || '', query: '', selected: null};
    paintData();
  } catch (e) {
    dlg.innerHTML = String(html`<div class="dlg"><p class="error">${e?.code === 'permission-denied' ? 'Lecture refusée : l’accès est peut-être terminé, ou les règles 10.58.2 ne sont pas déployées.' : e?.message || 'Lecture impossible.'}</p>
      <button type="button" class="secondary" data-act="close-dialog">Fermer</button></div>`);
  }
}

function paintData() {
  const dlg = document.getElementById('data-dialog'), r = remote;
  const types = Object.keys(r.entities).sort((a, b) => r.entities[b].length - r.entities[a].length);
  const q = r.query.trim().toLowerCase();
  const list = (r.entities[r.type] || []).filter(e => !q || JSON.stringify(e.payload).toLowerCase().includes(q))
    .sort((a, b) => Number(Boolean(a.payload.deletedAt)) - Number(Boolean(b.payload.deletedAt)) || ms(b.payload.updatedAt) - ms(a.payload.updatedAt));
  const sel = r.selected && (r.entities[r.type] || []).find(e => e.id === r.selected);
  dlg.innerHTML = String(html`<div class="dlg data-view"><div class="dlg-head"><div><h2>${r.grant.farmName || 'Exploitation'}</h2>
      <span class="pill active">Aide ouverte ${untilLabel(r.grant.expiresAt)}</span>${r.readOnly ? html` <span class="pill">Copie locale, consultation seule</span>` : ''}</div>
      <button type="button" class="secondary" data-act="close-dialog">Fermer</button></div>
    <p class="muted">Chaque lecture et chaque correction est inscrite au journal. ${r.readOnly ? '' : 'Une correction arrive chez l’utilisateur par sa synchronisation habituelle.'}</p>
    <div class="data-grid">
      <nav class="data-types" aria-label="Types de fiches">${types.map(t => html`<button type="button" data-data-type="${t}" aria-pressed="${t === r.type}">${t}<span>${r.entities[t].length}</span></button>`)}</nav>
      <div class="data-list"><input type="search" id="data-q" placeholder="Rechercher dans ${r.type}" value="${r.query}" aria-label="Rechercher">
        <ul>${list.slice(0, 300).map(e => html`<li><button type="button" data-entity="${e.id}" aria-pressed="${e.id === r.selected}"><strong>${entityLabel(e.payload)}</strong>
          <small>${e.payload.deletedAt ? 'supprimée · ' : ''}${ms(e.payload.updatedAt) ? `modifiée ${ago(ms(e.payload.updatedAt))}` : ''}</small></button></li>`)}</ul>
        ${list.length > 300 ? html`<p class="muted">300 premières sur ${list.length} : affinez la recherche.</p>` : ''}</div>
      <div class="data-detail">${sel ? entityForm(sel) : html`<p class="muted">Choisissez une fiche.</p>`}</div>
    </div></div>`);
  if (r.focusSearch) { const input = document.getElementById('data-q'); input.focus(); input.setSelectionRange(input.value.length, input.value.length); r.focusSearch = false; }
}

function entityForm(e) {
  const p = e.payload, ro = remote.readOnly;
  const fields = Object.entries(p).filter(([k]) => !['id'].includes(k)).sort(([a], [b]) => a.localeCompare(b));
  return html`<form class="entity-form" data-entity-id="${e.id}"><h3>${entityLabel(p)} <small class="muted">${remote.type} · ${e.id}${p.version ? ` · version ${p.version}` : ''}</small></h3>
    ${p.deletedAt ? html`<p class="note demo">Fiche supprimée le ${when(ms(p.deletedAt))}.${ro ? '' : ' « Restaurer » la remet en place.'}</p>` : ''}
    <div class="fields">${fields.map(([k, v]) => {
      const editable = !ro && !p.deletedAt && scalar(v) && SUPPORT_EDIT_FIELDS.has(k);
      if (!editable) return html`<div class="field"><span>${k}</span><code>${String(JSON.stringify(v) ?? '').slice(0, 400)}</code></div>`;
      if (typeof v === 'boolean') return html`<label class="field check-line"><input type="checkbox" name="${k}" data-kind="boolean" ${raw(v ? 'checked' : '')}> ${k}</label>`;
      return html`<label class="field"><span>${k}</span><input type="${typeof v === 'number' ? 'number' : 'text'}" step="any" name="${k}" data-kind="${typeof v === 'number' ? 'number' : v === null ? 'null' : 'string'}" value="${v ?? ''}"></label>`;
    })}</div>
    ${ro ? '' : html`<p class="error" id="entity-error"></p><div class="msg-actions"><button type="submit" class="primary">Enregistrer la correction</button>
      </div>`}
  </form>`;
}

async function saveEntity(form, {restore = false} = {}) {
  const e = (remote.entities[remote.type] || []).find(x => x.id === form.dataset.entityId), before = e.payload, next = {...before}, changed = [];
  for (const input of form.querySelectorAll('[name][data-kind]')) {
    const k = input.name, kind = input.dataset.kind;
    const v = kind === 'boolean' ? input.checked : kind === 'number' ? (input.value === '' ? null : Number(input.value)) : kind === 'null' && input.value === '' ? null : input.value;
    if (kind === 'number' && v !== null && !Number.isFinite(v)) throw new Error(`« ${k} » : nombre invalide.`);
    if (v !== before[k]) { next[k] = v; changed.push(k); }
  }
  if (restore || before.deletedAt) throw new Error('Une fiche supprimée ne se restaure pas via l’assistance.');
  if (!changed.length) throw new Error('Aucun changement.');
  next.updatedAt = Date.now(); next.version = Number(before.version || 0) + 1;
  const g = remote.grant, label = `${g.farmName} · ${remote.type} « ${entityLabel(next)} »`;
  if (!DEMO) {
    const {encodeCloudPayload} = await import('./sync.js');
    const clean = JSON.parse(JSON.stringify(next));
    const doc = {entityType: remote.type, entityId: e.id, payload: encodeCloudPayload(clean), payloadEncoding: 'nested-arrays-v1', version: clean.version, updatedAt: clean.updatedAt,
      deletedAt: clean.deletedAt || null, modifiedBy: myUid(), modifiedEmail: String(me?.email || '').toLowerCase(), deviceId: 'support', build: BUILD_ID, schemaVersion: APP_VERSION,
      action: 'support-edit', serverUpdatedAt: serverTime()};
    const audit=db.collection('adminLog').doc(), target=`workspaces/${g.workspaceId}/data/${e.docId}`;
    const batch = db.batch();
    batch.set(db.collection('workspaces').doc(g.workspaceId).collection('data').doc(e.docId), {...doc,supportAuditId:audit.id});
    batch.set(audit,{...logEntry('remote-edit',target,label,changed.join(', ')),at:serverTime(),by:myUid()});
    await batch.commit();
  }
  e.payload = next;
  data.log.unshift({...logEntry('remote-edit', `supportAccess/${g.id}`, label, changed.join(', ')), at: Date.now(), by: myUid()});
  paintData();
}

// ——— Notifications des nouveaux messages (admin-sw.js, Worker /push/admin/*) ———
const pushEndpoint = () => String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
const pushKey = () => String(globalThis.PARCELLES_PUSH_PUBLIC_KEY || '');
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis && pushEndpoint() && pushKey();
function keyBytes(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64url.length % 4) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
async function adminRegistration(create = false) {
  const existing = await navigator.serviceWorker.getRegistration('./admin.html');
  if (existing?.active && existing.active.scriptURL.endsWith('/admin-sw.js')) return existing;
  if (!create) return null;
  const reg = await navigator.serviceWorker.register('./admin-sw.js', {scope: './admin'});
  const worker = reg.installing || reg.waiting;
  if (worker && !reg.active) await new Promise(resolve => worker.addEventListener('statechange', () => { if (worker.state === 'activated') resolve(); }));
  return reg;
}
async function workerCall(path, body) {
  const res = await fetch(`${pushEndpoint()}${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({idToken: await me.getIdToken(), ...body})});
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Serveur du gérant : erreur ${res.status}.`);
  return out;
}
async function paintNotify(message = '') {
  const state = document.getElementById('notify-state'), button = document.getElementById('notify-btn');
  if (!state || !button) return;
  if (!pushSupported()) { state.textContent = 'Ce navigateur ne reçoit pas les notifications (sur iPhone : page ajoutée à l’écran d’accueil).'; return; }
  const sub = await (await adminRegistration())?.pushManager.getSubscription();
  state.textContent = message || (Notification.permission === 'denied' ? 'Notifications bloquées pour ce site dans les réglages du navigateur.'
    : sub ? 'Activées sur cet appareil : chaque nouveau message vous est signalé, même page fermée.' : 'Désactivées sur cet appareil.');
  button.textContent = sub ? 'Ne plus me prévenir' : 'Me prévenir des nouveaux messages';
  button.dataset.on = sub ? '1' : '';
  button.hidden = Notification.permission === 'denied' && !sub;
}
async function toggleNotify(button) {
  button.disabled = true;
  try {
    if (button.dataset.on) {
      const sub = await (await adminRegistration())?.pushManager.getSubscription();
      if (sub) { await workerCall('/push/admin/unsubscribe', {endpoint: sub.endpoint}).catch(() => {}); await sub.unsubscribe(); }
      await paintNotify('Désactivées sur cet appareil.');
    } else {
      if (await Notification.requestPermission() !== 'granted') { await paintNotify(); return; }
      const reg = await adminRegistration(true);
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(pushKey())});
      await workerCall('/push/admin/subscribe', {subscription: sub.toJSON()});
      await paintNotify();
    }
  } catch (error) { await paintNotify(error?.message || 'Activation impossible.'); }
  finally { button.disabled = false; }
}

// ——— Écritures du gérant ———
const serverTime = () => DEMO ? Date.now() : fb.firestore.FieldValue.serverTimestamp();
const myUid = () => me?.uid || 'demo';

async function setStatus(id, status) {
  if (!DEMO) await db.collection('supportMessages').doc(id).update({status});
  Object.assign(data.messages.find(x => x.id === id), {status});
  compute(); render();
}

/** Réponse : échange de la conversation et mise à jour du message dans un seul lot (règles : repliedAt = date serveur). */
async function sendReply(id, body, resolve) {
  const m = data.messages.find(x => x.id === id);
  const patch = {reply: body, repliedAt: serverTime(), repliedBy: myUid(), status: resolve ? 'resolu' : 'en-cours',
    ...(m.firstRepliedAt ? {} : {firstRepliedAt: serverTime()})}; // 10.58.0 : délai de première réponse
  const entry = {by: 'admin', uid: myUid(), body, createdAt: serverTime()};
  let entryId = `local${Date.now()}`;
  if (!DEMO) {
    const ref = db.collection('supportMessages').doc(id), entryRef = ref.collection('thread').doc();
    const batch = db.batch();
    batch.update(ref, patch); batch.set(entryRef, entry);
    await batch.commit();
    entryId = entryRef.id;
  }
  const now = Date.now();
  Object.assign(m, {...patch, repliedAt: now, firstRepliedAt: m.firstRepliedAt || now});
  data.threads.push({...entry, id: entryId, messageId: id, createdAt: now});
  compute(); render();
}

/** Étiquettes d'un client (clientTags/{rowId}) ; une liste vide supprime le document. */
async function saveTags(rowId, tags) {
  if (!DEMO) {
    const ref = db.collection('clientTags').doc(rowId);
    if (tags.length) await ref.set({tags, updatedAt: serverTime(), updatedBy: myUid()}); else await ref.delete();
  }
  data.tags = [...data.tags.filter(t => t.id !== rowId), ...(tags.length ? [{id: rowId, tags}] : [])];
  compute(); render(); openClient(rowId);
}

/** Réponse type : ajout (id vide) ou modification ; suppression. Réservé au gérant (règles adminTemplates). */
async function saveTemplate(id, value) {
  const doc = {...value, updatedAt: serverTime(), updatedBy: myUid()};
  let newId = id || `local${Date.now()}`;
  if (!DEMO) { const ref = id ? db.collection('adminTemplates').doc(id) : db.collection('adminTemplates').doc(); await ref.set(doc); newId = ref.id; }
  data.templates = [...data.templates.filter(t => t.id !== newId), {id: newId, ...value, updatedAt: Date.now()}]
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'fr'));
  view.templatesOpen = true;
  compute(); render();
}
async function deleteTemplate(id) {
  if (!DEMO) await db.collection('adminTemplates').doc(id).delete();
  data.templates = data.templates.filter(t => t.id !== id);
  view.templatesOpen = true;
  compute(); render();
}

async function saveNote(id, note) {
  if (!DEMO) {
    const ref = db.collection('supportNotes').doc(id);
    if (note) await ref.set({note, updatedAt: serverTime(), updatedBy: myUid()}); else await ref.delete();
  }
  data.notes = data.notes.filter(n => n.id !== id);
  if (note) data.notes.push({id, note});
  compute(); render();
}

/** Action sur un forfait : forfait et journal dans un seul lot. */
async function subscriptionAction(rowId, action, opts = {}) {
  const r = rows.find(x => x.id === rowId);
  const next = applySubscriptionAction(r.subscription, action, {uid: myUid(), ...opts});
  const entry = logEntry(action, `workspaces/${r.id}`, r.name, describeChange(r.subscription, next));
  if (!DEMO) {
    const batch = db.batch();
    batch.update(db.collection('workspaces').doc(r.id), {subscription: next, updatedAt: Date.now()});
    batch.set(db.collection('adminLog').doc(), {...entry, at: serverTime(), by: myUid()});
    await batch.commit();
  }
  Object.assign(data.workspaces.find(w => w.id === r.id), {subscription: next});
  data.log.unshift({...entry, at: Date.now(), by: myUid()});
  compute();
}

/** Modération : masquer ou afficher, supprimer un message du forum, classer un signalement, statut d'une suggestion. */
async function moderate(kind, payload) {
  const {path, reportId, hidden, status, label} = payload;
  if (!DEMO) {
    const batch = db.batch();
    if (kind === 'hide') batch.update(db.doc(path), {hidden});
    if (kind === 'delete') batch.delete(db.doc(path));
    if (kind === 'status') batch.update(db.doc(path), status ? {status} : {status: fb.firestore.FieldValue.delete()});
    if (reportId && kind !== 'status') batch.delete(db.collection('forumReports').doc(reportId));
    batch.set(db.collection('adminLog').doc(), {...logEntry(`forum-${kind}`, path, label, kind === 'hide' ? (hidden ? 'masqué' : 'affiché') : kind === 'status' ? (status || 'sans statut') : ''), at: serverTime(), by: myUid()});
    await batch.commit();
  }
  if (reportId && kind !== 'status') data.reports = data.reports.filter(x => x.id !== reportId);
  if (kind === 'hide') { const c = data.reported.get(path); if (c) c.hidden = hidden; }
  if (kind === 'delete') data.reported.set(path, null);
  if (kind === 'status') { const t = data.suggestions.find(x => `forum/${x.id}` === path); if (t) { if (status) t.status = status; else delete t.status; } }
  data.log.unshift({...logEntry(`forum-${kind}`, path, label), at: Date.now(), by: myUid()});
  render();
}

function download(name, content) {
  const url = URL.createObjectURL(new Blob([content], {type: 'text/csv;charset=utf-8'}));
  const a = Object.assign(document.createElement('a'), {href: url, download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const today = () => new Date().toISOString().slice(0, 10);

function exportClients() {
  const list = filterClients(rows, {query: view.clientQuery, state: view.clientState, tag: view.clientTag});
  download(`parcelles-clients-${today()}.csv`, toCsv(list, [
    {label: 'Exploitation', value: r => r.name}, {label: 'Propriétaire', value: r => r.ownerName}, {label: 'E-mail', value: r => r.ownerEmail},
    {label: 'Utilisateurs', value: r => r.memberCount}, {label: 'Forfait', value: r => r.planName}, {label: 'Périodicité', value: r => r.cycle === 'annual' ? 'annuel' : r.cycle ? 'mensuel' : ''},
    {label: 'État', value: r => STATE_LABELS[r.state]}, {label: 'Début essai', value: r => dateFr(r.startedAt)}, {label: 'Fin essai', value: r => dateFr(r.trialEndsAt)},
    {label: 'Fin engagement', value: r => dateFr(r.commitmentEndsAt)}, {label: 'Mensuel (€)', value: r => String(r.mrr).replace('.', ',')},
    {label: 'Parcelles', value: r => r.usage?.parcels ?? ''}, {label: 'Surface (ha)', value: r => r.usage ? String(r.usage.hectares).replace('.', ',') : ''},
    {label: 'Dernière visite', value: r => dateFr(r.lastSeenAt)}, {label: 'Locale', value: r => r.local ? 'oui' : ''},
    {label: 'Créée le', value: r => dateFr(r.createdAt)}, {label: 'Étiquettes', value: r => r.tags.join(', ')}, {label: 'Identifiant', value: r => r.id}
  ]));
}

function exportContacts() {
  const list = filterContacts(contacts, {query: view.contactQuery, owners: view.contactOwners});
  download(`parcelles-contacts-${today()}.csv`, toCsv(list, [
    {label: 'Nom', value: c => c.name}, {label: 'E-mail', value: c => c.email}, {label: 'Propriétaire', value: c => c.owner ? 'oui' : 'non'},
    {label: 'Exploitations', value: c => c.workspaces.map(w => `${w.name} (${roleLabel(w.role)})`).join(', ')}, {label: 'Forfait', value: c => c.plans.join(', ')},
    {label: 'Dernière visite', value: c => dateFr(c.lastSeenAt)}, {label: 'Messages au support', value: c => c.messages}
  ]));
}

async function copyEmails() {
  const list = filterContacts(contacts, {query: view.contactQuery, owners: view.contactOwners});
  const out = document.getElementById('contact-done');
  try { await navigator.clipboard.writeText(list.map(c => c.email).join(', ')); out.textContent = `${list.length} adresse${list.length > 1 ? 's copiées' : ' copiée'}.`; }
  catch { out.textContent = 'Copie impossible dans ce navigateur.'; }
}

// ——— Événements ———
document.addEventListener('click', async event => {
  const t = event.target;
  const tab = t.closest('[data-tab]');
  if (tab) { view.tab = tab.dataset.tab; history.replaceState(null, '', DEMO ? '#demo' : `#${view.tab}`); render(); main.querySelector('h1')?.focus?.(); return; }
  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'google') return signInGoogle();
  if (act === 'signout') { if (DEMO) { location.href = './admin.html'; return; } await auth.signOut(); return; }
  if (act === 'refresh') return refresh({force: true});
  if (act === 'keys') { document.dispatchEvent(new KeyboardEvent('keydown', {key: '?'})); return; }
  if (act === 'demo') { event.preventDefault(); location.hash = '#demo'; location.reload(); return; }
  if (act === 'close-dialog') { t.closest('dialog')?.close(); return; }
  if (act === 'csv-clients') return exportClients();
  if (act === 'csv-contacts') return exportContacts();
  if (act === 'copy-emails') return copyEmails();
  if (act === 'notify') return toggleNotify(t.closest('button'));
  if (act === 'more') { const b = t.closest('button'); b.disabled = true; try { await loadMore(b.dataset.kind); } catch (e) { b.disabled = false; alertIn(b.parentElement, e); } return; }
  if (act === 'stop-announcement' || act === 'delete-announcement') {
    const card = t.closest('[data-announcement]'), kind = act === 'stop-announcement' ? 'stop' : 'delete';
    if (!confirm(kind === 'stop' ? 'Arrêter cette annonce ? Elle ne s’affichera plus (les appareils la relisent dans les 6 heures).' : 'Supprimer cette annonce ?')) return;
    try { await announcementAction(kind, {id: card.dataset.announcement}); } catch (e) { alertIn(card.querySelector('.msg-main'), e); }
    return;
  }
  if (act === 'support-group') { view.supportGroup = !view.supportGroup; render(); return; }
  if (act === 'load-thread') {
    const msg = t.closest('.msg'), b = t.closest('button');
    b.disabled = true;
    try { await loadThread(msg.dataset.msg); render(); document.querySelector(`[data-msg="${msg.dataset.msg}"] .thread`)?.scrollIntoView({block: 'nearest'}); }
    catch (e) { b.disabled = false; alertIn(msg.querySelector('.msg-main'), e); }
    return;
  }
  if (act === 'edit-template') {
    const tp = data.templates.find(x => x.id === t.closest('[data-template-id]').dataset.templateId), form = main.querySelector('.template-form');
    const title = form.elements.namedItem('title'); form.dataset.id = tp.id; title.value = tp.title; form.body.value = tp.body; title.focus();
    return;
  }
  if (act === 'delete-template') {
    const id = t.closest('[data-template-id]').dataset.templateId;
    if (!confirm('Supprimer cette réponse type ?')) return;
    try { await deleteTemplate(id); } catch (e) { alertIn(main.querySelector('.templates'), e); }
    return;
  }
  if (act === 'toggle-form') {
    const msg = t.closest('.msg'), kind = t.closest('[data-form]').dataset.form;
    const m = data.messages.find(x => x.id === msg.dataset.msg);
    if (kind === 'reply' && m && !threadLoaded(m)) {
      // Le contexte d'abord : la conversation est lue avant d'ouvrir le formulaire de réponse.
      try { await loadThread(m.id); render(); } catch { /* la réponse reste possible */ }
      return main.querySelector(`[data-msg="${m.id}"] [data-form="reply"]`)?.click();
    }
    for (const f of msg.querySelectorAll('.reply-form')) f.hidden = f.dataset.kind !== kind || !f.hidden;
    msg.querySelector(`.reply-form[data-kind="${kind}"]:not([hidden]) textarea`)?.focus();
    return;
  }
  const subAct = t.closest('[data-sub-action]');
  if (subAct) return runSubAction(subAct.dataset.row, subAct.dataset.subAction, {}, subAct);
  const mod = t.closest('[data-mod]');
  if (mod) {
    const card = mod.closest('[data-report]'), kind = mod.dataset.mod;
    const payload = {path: card.dataset.path, reportId: card.dataset.report, label: card.dataset.label};
    if (kind === 'delete' && !confirm('Supprimer définitivement ce message du forum ?')) return;
    mod.disabled = true;
    try { await moderate(kind === 'dismiss' ? 'dismiss' : kind, {...payload, hidden: Boolean(mod.dataset.hidden)}); }
    catch (e) { mod.disabled = false; alertIn(card, e); }
    return;
  }
  const acc = t.closest('[data-open-account]');
  if (acc) return openAccount(acc.dataset.openAccount);
  const accAct = t.closest('[data-account-act]');
  if (accAct) {
    const uid = accAct.closest('[data-account]').dataset.account, kind = accAct.dataset.accountAct;
    if (kind === 'delete') { const f = accAct.closest('.dlg').querySelector('.delete-form'); f.hidden = !f.hidden; if (!f.hidden) f.confirm.focus(); return; }
    return accountAction(uid, kind, accAct);
  }
  const cmd = t.closest('[data-command]');
  if (cmd) {
    const box = cmd.closest('[data-grant]');
    if (!confirm(`Envoyer « ${COMMANDS[cmd.dataset.command]} » à l’appli de l’utilisateur ? Elle l’exécute à sa prochaine ouverture si elle est fermée.`)) return;
    cmd.disabled = true;
    try { await sendCommand(box.dataset.grant, cmd.dataset.command); box.querySelector('[data-grant-error]').textContent = ''; cmd.textContent = 'Envoyée ✓'; }
    catch (e) { cmd.disabled = false; box.querySelector('[data-grant-error]').textContent = e?.message || 'Envoi impossible.'; }
    return;
  }
  if (act === 'end-grant') {
    const box = t.closest('[data-grant]'), uid = t.closest('[data-account]')?.dataset.account;
    if (!confirm('Arrêter l’aide à distance ? Le gérant n’aura plus accès aux données de cette exploitation.')) return;
    try { await endGrant(box.dataset.grant); if (uid) openAccount(uid); } catch (e) { box.querySelector('[data-grant-error]').textContent = e?.message || 'Arrêt impossible.'; }
    return;
  }
  const od = t.closest('[data-open-data]');
  if (od) return openData(od.dataset.openData);
  const dt = t.closest('[data-data-type]');
  if (dt) { remote.type = dt.dataset.dataType; remote.selected = null; remote.query = ''; paintData(); return; }
  const ent = t.closest('[data-entity]');
  if (ent) { remote.selected = ent.dataset.entity; paintData(); return; }
  if (act === 'restore-entity') {
    const form = t.closest('form');
    try { await saveEntity(form, {restore: true}); } catch (e) { document.getElementById('entity-error').textContent = e?.message || 'Restauration impossible.'; }
    return;
  }
  const open = t.closest('tr[data-open], [data-open-client]');
  if (open) return openClient(open.dataset.open || open.dataset.openClient);
  if (t.closest('[data-goto-rgpd]')) { view.tab = 'support'; view.supportFilter = 'rgpd'; render(); return; }
  const tagChip = t.closest('[data-client-tag]');
  if (tagChip) { view.clientTag = view.clientTag === tagChip.dataset.clientTag ? '' : tagChip.dataset.clientTag; render(); return; }
  const order = t.closest('[data-support-order]');
  if (order) { view.supportOrder = order.dataset.supportOrder; render(); return; }
  const st = t.closest('[data-client-state]');
  if (st) { view.clientState = st.dataset.clientState; render(); return; }
  const own = t.closest('[data-contact-owners]');
  if (own) { view.contactOwners = own.dataset.contactOwners === '1'; render(); return; }
  const sf = t.closest('[data-support-filter]');
  if (sf) { view.supportFilter = sf.dataset.supportFilter; render(); return; }
  const status = t.closest('[data-status]');
  if (status) {
    const id = status.closest('[data-msg]').dataset.msg;
    try { await setStatus(id, status.dataset.status); } catch (e) { alertIn(status.closest('.msg'), e); }
  }
});

// 10.58.2 : raccourcis clavier (ignorés pendant la saisie) : / recherche, g puis lettre = onglet, j/k messages, r répondre, ? aide.
const GO_KEYS = {t: 'dashboard', a: 'activity', c: 'clients', o: 'contacts', s: 'support', n: 'announcements', m: 'moderation', j: 'journal'};
const SHORTCUTS = [['/', 'Rechercher dans l’onglet'], ['g puis t, a, c, o, s, n, m, j', 'Tableau de bord, Activité, Clients, Contacts, Support, Annonces, Modération, Journal'],
  ['j / k', 'Message suivant / précédent (Support)'], ['r', 'Répondre au message choisi'], ['Échap', 'Fermer la fenêtre'], ['?', 'Cette aide']];
let goPending = 0;
function goTab(tab) { view.tab = tab; history.replaceState(null, '', DEMO ? '#demo' : `#${tab}`); render(); main.querySelector('h1')?.focus?.(); }
function moveMessage(step) {
  const list = [...main.querySelectorAll('.msg[data-msg]')];
  if (!list.length) return;
  const i = list.findIndex(m => m.contains(document.activeElement));
  const next = list[Math.max(0, Math.min(list.length - 1, i < 0 ? 0 : i + step))];
  next.tabIndex = -1; next.focus(); next.scrollIntoView({block: 'nearest'});
}
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (tabsNav.hidden) return;
  const key = event.key;
  if (goPending && Date.now() - goPending < 1500 && GO_KEYS[key]) { event.preventDefault(); goPending = 0; goTab(GO_KEYS[key]); return; }
  goPending = 0;
  if (document.querySelector('dialog[open]') && key !== '?') return;
  if (key === 'g') { goPending = Date.now(); return; }
  if (key === '/') { const input = main.querySelector('input[type=search]'); if (input) { event.preventDefault(); input.focus(); } return; }
  if (view.tab === 'support' && (key === 'j' || key === 'k')) { event.preventDefault(); moveMessage(key === 'j' ? 1 : -1); return; }
  if (view.tab === 'support' && key === 'r') { const msg = document.activeElement?.closest?.('.msg[data-msg]'); if (msg) { event.preventDefault(); msg.querySelector('[data-form="reply"]')?.click(); } return; }
  if (key === '?') {
    event.preventDefault();
    const dlg = dialogEl('keys-dialog');
    dlg.innerHTML = String(html`<div class="dlg"><div class="dlg-head"><h2>Raccourcis clavier</h2><button type="button" class="secondary" data-act="close-dialog">Fermer</button></div>
      <dl>${SHORTCUTS.map(([k, label]) => html`<dt><kbd>${k}</kbd></dt><dd>${label}</dd>`)}</dl></div>`);
    if (!dlg.open) dlg.showModal();
  }
});

document.addEventListener('toggle', event => { if (event.target.matches?.('details.templates')) view.templatesOpen = event.target.open; }, true);

document.addEventListener('keydown', event => {
  const row = event.target.closest?.('tr[data-open]');
  if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openClient(row.dataset.open); }
});

document.addEventListener('input', event => {
  const id = event.target.id;
  if (id === 'data-q') { remote.query = event.target.value; remote.focusSearch = true; paintData(); return; }
  if (!['client-q', 'contact-q', 'support-q'].includes(id)) return;
  if (id === 'client-q') view.clientQuery = event.target.value; else if (id === 'contact-q') view.contactQuery = event.target.value; else view.supportQuery = event.target.value;
  const pos = event.target.selectionStart;
  render();
  const input = document.getElementById(id);
  input.focus(); input.setSelectionRange(pos, pos);
});

document.addEventListener('submit', async event => {
  const planForm = event.target.closest('.plan-form');
  if (planForm) {
    event.preventDefault();
    return runSubAction(planForm.dataset.row, 'change-plan', {plan: planForm.plan.value, cycle: planForm.cycle.value}, planForm.querySelector('button'));
  }
  const entForm = event.target.closest('.entity-form');
  if (entForm) {
    event.preventDefault();
    if (!confirm('Enregistrer cette correction dans les données de l’utilisateur ?')) return;
    try { await saveEntity(entForm); } catch (e) { document.getElementById('entity-error').textContent = e?.code === 'permission-denied' ? 'Écriture refusée : accès terminé ?' : e?.message || 'Enregistrement impossible.'; }
    return;
  }
  const delForm = event.target.closest('.delete-form');
  if (delForm) { event.preventDefault(); return deleteAccount(delForm.closest('[data-account]').dataset.account, delForm); }
  const tagsForm = event.target.closest('.tags-form');
  if (tagsForm) {
    event.preventDefault();
    const button = tagsForm.querySelector('button');
    button.disabled = true;
    try { await saveTags(tagsForm.dataset.row, normalizeTags(tagsForm.elements.namedItem('tags').value)); }
    catch (e) { document.getElementById('tags-error').textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore à jour ?' : e?.message || 'Enregistrement impossible.'; button.disabled = false; }
    return;
  }
  const annForm = event.target.closest('.announce-form');
  if (annForm) {
    event.preventDefault();
    const f = annForm.elements, from = new Date(f.namedItem('start').value).getTime() || Date.now();
    const check = validateAnnouncement({title: f.namedItem('title').value, body: f.namedItem('body').value, audience: f.namedItem('audience').value,
      level: f.namedItem('level').value, startsAt: from, endsAt: from + Math.round(Number(f.namedItem('days').value) || 0) * DAY});
    const out = annForm.querySelector('[data-announce-error]');
    if (!check.ok) { out.textContent = check.error; return; }
    if (!confirm(`Publier « ${check.value.title} » pour : ${audienceLabel(check.value.audience).toLowerCase()} ?`)) return;
    const button = annForm.querySelector('button[type=submit]');
    button.disabled = true;
    try { await announcementAction('create', check.value); }
    catch (e) { out.textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore à jour ?' : e?.message || 'Publication impossible.'; button.disabled = false; }
    return;
  }
  const tplForm = event.target.closest('.template-form');
  if (tplForm) {
    event.preventDefault();
    const check = validateTemplate({title: tplForm.elements.namedItem('title').value, body: tplForm.body.value}), out = tplForm.querySelector('[data-template-error]');
    if (!check.ok) { out.textContent = check.error; return; }
    const button = tplForm.querySelector('button[type=submit]');
    button.disabled = true;
    try { await saveTemplate(tplForm.dataset.id, check.value); }
    catch (e) { out.textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore à jour ?' : e?.message || 'Enregistrement impossible.'; button.disabled = false; }
    return;
  }
  const form = event.target.closest('.reply-form');
  if (!form) return;
  event.preventDefault();
  const id = form.closest('[data-msg]').dataset.msg, out = form.querySelector('[data-reply-error]'), kind = form.dataset.kind;
  const value = form.body.value.trim();
  const check = kind === 'note' ? {ok: value.length <= 4000, value, error: 'Note trop longue (4000 caractères au plus).'} : validateReply(value);
  if (!check.ok) { out.textContent = check.error; return; }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try { if (kind === 'note') await saveNote(id, check.value); else await sendReply(id, check.value, form.resolve.checked); }
  catch (e) { out.textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore à jour ?' : e?.message || 'Enregistrement impossible.'; button.disabled = false; }
});

const CONFIRM_ACTION = {'extend-trial': 'Prolonger l’essai de 15 jours ? Le premier débit et la fin de l’engagement reculent d’autant.',
  'offer-month': 'Offrir un mois ? La fin de l’essai (donc chaque débit) et la fin de l’engagement reculent d’un mois.',
  'change-plan': 'Corriger le forfait ? Les dates restent les mêmes.'};
async function runSubAction(rowId, action, opts, button) {
  if (!confirm(CONFIRM_ACTION[action])) return;
  const out = document.getElementById('sub-error');
  if (button) button.disabled = true;
  try { await subscriptionAction(rowId, action, opts); render(); openClient(rowId); }
  catch (e) { if (out) out.textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore à jour ?' : e?.message || 'Modification impossible.'; if (button) button.disabled = false; }
}

document.addEventListener('change', async event => {
  const pick = event.target.closest('[data-template]');
  if (pick) {
    const tp = data.templates.find(x => x.id === pick.value), form = pick.closest('form');
    const m = messages.find(x => x.id === pick.closest('[data-msg]').dataset.msg);
    if (tp) { const area = form.body, text = fillTemplate(tp.body, {name: m?.authorName}); area.value = area.value.trim() ? `${area.value.trim()}\n\n${text}` : text; area.focus(); }
    pick.value = '';
    return;
  }
  const sel = event.target.closest('[data-mod-status]');
  if (!sel) return;
  const row = sel.closest('[data-path]');
  sel.disabled = true;
  try { await moderate('status', {path: row.dataset.path, status: sel.value, label: row.dataset.label}); }
  catch (e) { alertIn(row.querySelector('td'), e); sel.disabled = false; }
});

function alertIn(el, error) {
  const p = Object.assign(document.createElement('p'), {className: 'error', textContent: error?.message || 'Enregistrement impossible.'});
  el.append(p);
}

function showSession(label) {
  tabsNav.hidden = false;
  who.hidden = false;
  who.innerHTML = String(html`<span>${label}</span><button type="button" class="link" data-act="refresh" title="Relire toutes les données dans Firebase">Actualiser</button><button type="button" class="link" data-act="keys" title="Raccourcis clavier (?)" aria-label="Raccourcis clavier">?</button><button type="button" class="link" data-act="signout">${DEMO ? 'Quitter' : 'Déconnexion'}</button>`);
}

async function start() {
  if (DEMO) { showSession('Démonstration'); await refresh(); return; }
  try { await initFirebase(); } catch (error) { paint(html`<section class="gate card"><h1>Espace gérant</h1><p class="error">${error.message}</p></section>`); return; }
  auth.onAuthStateChanged(async user => {
    me = user;
    if (!user) { paintGate(); return; }
    try {
      const admin = await db.collection('admins').doc(user.uid).get();
      if (!admin.exists) { paintGate({denied: true}); return; }
    } catch (error) {
      paintGate({denied: true, error: String(error?.code || '').includes('permission-denied') ? 'Lecture refusée : règles de la 10.57 non déployées ?' : error?.message});
      return;
    }
    showSession(user.email || user.displayName || 'Gérant');
    await refresh();
  });
}

start();
