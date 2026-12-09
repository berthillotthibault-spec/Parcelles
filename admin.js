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
  buildMessages, supportCounts, validateReply, toCsv, dateFr, demoData} from './admin-stats.js';

const FIREBASE_VERSION = '10.14.1';
const main = document.getElementById('main');
const tabsNav = document.getElementById('tabs');
const who = document.getElementById('who');
const DEMO = location.hash === '#demo';
const view = {tab: 'dashboard', clientQuery: '', clientState: 'all', contactQuery: '', contactOwners: false, supportFilter: 'nouveau'};
let data = {workspaces: [], members: [], messages: []};
let rows = [], contacts = [], messages = [];
let fb = null, auth = null, db = null, me = null;

const isEmail = value => /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(String(value || ''));
const euroFormat = digits => new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits});
const euros0 = euroFormat(0), euros2 = euroFormat(2);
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
async function loadData() {
  if (DEMO) { data = demoData(); return; }
  const [ws, mem, sup] = await Promise.all([
    db.collection('workspaces').get(),
    db.collectionGroup('members').get(),
    db.collection('supportMessages').orderBy('createdAt', 'desc').limit(500).get()
  ]);
  data = {
    workspaces: ws.docs.map(d => ({id: d.id, ...d.data()})),
    members: mem.docs.filter(d => d.ref.parent.parent?.parent?.id === 'workspaces').map(d => ({workspaceId: d.ref.parent.parent.id, uid: d.id, ...d.data()})),
    messages: sup.docs.map(d => ({id: d.id, ...d.data()}))
  };
}

function compute() {
  rows = buildClients(data.workspaces, data.members);
  contacts = buildContacts(rows, data.messages);
  messages = buildMessages(data.messages, contacts);
  const counts = supportCounts(messages), badge = document.getElementById('support-count');
  badge.hidden = !counts.nouveau;
  badge.textContent = String(counts.nouveau);
}

async function refresh() {
  paint(html`<p class="muted">Chargement des données…</p>`);
  try { await loadData(); } catch (error) {
    const denied = String(error?.code || '').includes('permission-denied');
    paint(html`<section class="card"><h1>Données indisponibles</h1><p class="error">${denied
      ? 'Lecture refusée : les règles Firestore de la 10.57 sont-elles déployées ?' : error?.message || 'Erreur inconnue.'}</p>
      <button type="button" class="secondary" data-act="refresh">Réessayer</button></section>`);
    return;
  }
  compute();
  render();
}

// ——— Écrans ———
function render() {
  for (const b of tabsNav.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === view.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const banner = DEMO ? html`<p class="note demo">Démonstration : données fictives, rien n’est lu ni écrit dans Firebase. <a href="./admin.html">Quitter</a></p>` : '';
  const body = {dashboard: renderDashboard, clients: renderClients, contacts: renderContacts, support: renderSupport}[view.tab]();
  paint(html`${banner}${body}`);
  if (view.tab === 'dashboard') bindChart();
}

function renderDashboard() {
  const s = summarize(rows);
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
      ${tile('Exploitations', String(s.total), `${s.none} sans forfait · ${s.canceled + s.ended} résiliation${s.canceled + s.ended > 1 ? 's' : ''}`)}
      ${tile('Transformation', s.conversion == null ? '—' : `${s.conversion} %`, 'essais terminés devenus payants')}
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
        ${s.overLimit ? html`<p class="note demo" style="margin-top:10px">${s.overLimit} exploitation${s.overLimit > 1 ? 's dépassent' : ' dépasse'} le nombre d’utilisateurs de son forfait.</p>` : ''}
      </section>
    </div>
    <section class="card"><h2>Essais qui se terminent dans les 30 jours</h2>
      ${s.trialsEndingSoon.length ? html`<div class="table-wrap"><table><thead><tr><th>Exploitation</th><th>Propriétaire</th><th>Forfait</th><th>Fin de l’essai</th></tr></thead><tbody>
        ${s.trialsEndingSoon.map(r => html`<tr data-open="${r.id}"><td>${r.name}</td><td>${r.ownerName || r.ownerEmail}<small>${r.ownerName ? r.ownerEmail : ''}</small></td><td>${r.planName} · ${r.cycle === 'annual' ? 'annuel' : 'mensuel'}</td><td>${dateFr(r.trialEndsAt)}</td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">Aucun.</p>`}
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

const CLIENT_FILTERS = [['all', 'Toutes'], ['active', 'Abonnés'], ['trial', 'Essai'], ['canceled', 'Essai résilié'], ['ended', 'Résiliés'], ['none', 'Sans forfait']];

function renderClients() {
  const list = filterClients(rows, {query: view.clientQuery, state: view.clientState});
  return html`<h1>Clients <span class="muted">(${rows.length})</span></h1>
    <div class="tools"><input type="search" id="client-q" placeholder="Rechercher une exploitation, un nom, une adresse" value="${view.clientQuery}" aria-label="Rechercher">
      <button type="button" class="secondary" data-act="csv-clients">Exporter (CSV)</button></div>
    <div class="chips" role="group" aria-label="Filtrer par état">${CLIENT_FILTERS.map(([id, label]) => html`<button type="button" data-client-state="${id}" aria-pressed="${view.clientState === id}">${label} · ${id === 'all' ? rows.length : rows.filter(r => r.state === id).length}</button>`)}</div>
    ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Exploitation</th><th>Propriétaire</th><th class="num">Utilisateurs</th><th>Forfait</th><th>État</th><th>Fin d’essai</th><th class="num">Mensuel</th><th>Créée le</th></tr></thead><tbody>
      ${list.map(r => html`<tr data-open="${r.id}" tabindex="0"><td><strong>${r.name}</strong></td><td>${r.ownerName || '—'}<small>${r.ownerEmail}</small></td>
        <td class="num">${r.memberCount}${r.overLimit ? html` <span class="pill canceled" title="Au-delà du forfait">!</span>` : ''}</td>
        <td>${r.planName ? html`${r.planName}<small>${r.cycle === 'annual' ? 'annuel' : 'mensuel'}</small>` : '—'}</td><td>${pill(r.state)}</td>
        <td>${r.trialEndsAt ? dateFr(r.trialEndsAt) : '—'}</td><td class="num">${r.mrr ? money(r.mrr) : r.perMonth && r.state === 'trial' ? html`<span class="muted">${money(r.perMonth)}</span>` : '—'}</td><td>${dateFr(r.createdAt)}</td></tr>`)}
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
      <dt>Propriétaire</dt><dd>${r.ownerName || '—'}${r.ownerEmail ? html` · <a href="mailto:${r.ownerEmail}">${r.ownerEmail}</a>` : ''}</dd>
      <dt>Forfait</dt><dd>${r.planName ? `${r.planName}, ${r.cycle === 'annual' ? 'annuel' : 'mensuel'} · ${money(r.perMonth)} par mois` : 'Aucun'}</dd>
      ${r.startedAt ? html`<dt>Début de l’essai</dt><dd>${dateFr(r.startedAt)}</dd><dt>Fin de l’essai</dt><dd>${dateFr(r.trialEndsAt)}</dd><dt>Engagement jusqu’au</dt><dd>${dateFr(r.commitmentEndsAt)}</dd>` : ''}
      ${r.canceledAt ? html`<dt>Résilié le</dt><dd>${dateFr(r.canceledAt)}</dd>` : ''}
      <dt>Créée le</dt><dd>${dateFr(r.createdAt)}</dd>
      <dt>Dernière activité</dt><dd>${dateFr(r.updatedAt) || '—'}</dd>
      <dt>Identifiant</dt><dd><code>${r.id}</code></dd>
    </dl>
    <h2>Utilisateurs (${r.memberCount})</h2>
    <div class="table-wrap"><table><thead><tr><th>Nom</th><th>Adresse</th><th>Rôle</th></tr></thead><tbody>
      ${r.members.map(m => html`<tr><td>${m.name || '—'}</td><td>${m.email ? html`<a href="mailto:${m.email}">${m.email}</a>` : '—'}</td><td>${roleLabel(m.role)}</td></tr>`)}
    </tbody></table></div>
    ${sameOwner.length ? html`<p class="muted">Autres exploitations du même propriétaire : ${sameOwner.map(x => x.name).join(', ')}.</p>` : ''}
  </div>`);
  if (!dlg.open) dlg.showModal();
}

function renderContacts() {
  const list = filterContacts(contacts, {query: view.contactQuery, owners: view.contactOwners});
  return html`<h1>Contacts <span class="muted">(${contacts.length})</span></h1>
    <div class="tools"><input type="search" id="contact-q" placeholder="Rechercher un nom, une adresse, une exploitation" value="${view.contactQuery}" aria-label="Rechercher">
      <button type="button" class="secondary" data-act="copy-emails">Copier les adresses (${list.length})</button>
      <button type="button" class="secondary" data-act="csv-contacts">Exporter (CSV)</button></div>
    <div class="chips" role="group" aria-label="Filtrer"><button type="button" data-contact-owners="0" aria-pressed="${!view.contactOwners}">Tous</button><button type="button" data-contact-owners="1" aria-pressed="${view.contactOwners}">Propriétaires seulement</button></div>
    <p class="ok" id="contact-done"></p>
    ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Nom</th><th>Adresse</th><th>Exploitations</th><th>Forfait</th><th class="num">Messages</th></tr></thead><tbody>
      ${list.map(c => html`<tr><td>${c.name || '—'}</td><td><a href="mailto:${c.email}">${c.email}</a></td>
        <td>${c.workspaces.length ? c.workspaces.map(w => html`<div>${w.name} <small style="display:inline">· ${roleLabel(w.role)}</small></div>`) : html`<span class="muted">Message au support</span>`}</td>
        <td>${c.plans.join(', ') || '—'}</td><td class="num">${c.messages || ''}</td></tr>`)}
    </tbody></table></div>` : html`<p class="card empty">Aucun contact ne correspond.</p>`}
    <p class="muted">Les adresses servent au suivi des comptes et du support, jamais à de la prospection sans accord (RGPD).</p>`;
}

const SUPPORT_FILTERS = [['nouveau', 'Nouveaux'], ['en-cours', 'En cours'], ['resolu', 'Résolus'], ['all', 'Tous']];

function renderSupport() {
  const counts = supportCounts(messages);
  const list = messages.filter(m => view.supportFilter === 'all' || m.status === view.supportFilter);
  return html`<h1>Messages du support</h1>
    <div class="chips" role="group" aria-label="Filtrer par statut">${SUPPORT_FILTERS.map(([id, label]) => html`<button type="button" data-support-filter="${id}" aria-pressed="${view.supportFilter === id}">${label} · ${counts[id]}</button>`)}</div>
    ${list.length ? html`<div class="msgs">${list.map(renderMessage)}</div>` : html`<p class="card empty">Aucun message ici.</p>`}`;
}

function renderMessage(m) {
  const subject = encodeURIComponent(`Parcelles : votre message (${topicLabel(m.topic).toLowerCase()})`);
  const quote = encodeURIComponent(`\n\n—\nVotre message du ${dateFr(m.createdAt)} :\n${m.body}`);
  return html`<article class="msg" data-msg="${m.id}">
    <div class="msg-head"><strong>${topicLabel(m.topic)}</strong><span class="pill ${m.status}">${SUPPORT_LABELS[m.status] || m.status}</span>
      <span class="muted">${new Date(m.createdAt || Date.now()).toLocaleString('fr-FR', {dateStyle: 'medium', timeStyle: 'short'})}</span></div>
    <p class="msg-body">${m.body}</p>
    <p class="msg-meta">${m.authorName || 'Compte'}${m.authorEmail ? ` · ${m.authorEmail}` : ''}${m.contactEmail && m.contactEmail !== m.authorEmail ? ` · répondre à ${m.contactEmail}` : ''} · version ${m.appVersion || '?'}${m.device ? ` · ${m.device}` : ''}</p>
    ${m.reply ? html`<p class="reply"><strong>Votre réponse${m.repliedAt ? ` (${dateFr(m.repliedAt)})` : ''} :</strong> ${m.reply}</p>` : ''}
    <div class="msg-actions">
      <div class="seg" role="group" aria-label="Statut">${Object.entries(SUPPORT_LABELS).map(([id, label]) => html`<button type="button" data-status="${id}" aria-pressed="${m.status === id}">${label}</button>`)}</div>
      ${isEmail(m.replyTo) ? html`<a class="secondary" href="mailto:${m.replyTo}?subject=${raw(subject)}&body=${raw(quote)}">Écrire par e-mail</a>` : ''}
      <button type="button" class="secondary" data-act="toggle-reply">${m.reply ? 'Modifier la réponse' : 'Répondre dans l’appli'}</button>
    </div>
    <form class="reply-form" hidden>
      <label class="sr" for="reply-${m.id}">Réponse</label>
      <textarea id="reply-${m.id}" name="reply" maxlength="4000" placeholder="La réponse s’affiche dans « Mes messages » de l’appli, et le message passe « Résolu ».">${m.reply || ''}</textarea>
      <p class="error" data-reply-error></p>
      <div class="msg-actions"><button type="submit" class="primary">Enregistrer la réponse</button></div>
    </form>
  </article>`;
}

// ——— Écritures (support seulement) ———
async function updateMessage(id, patch) {
  const m = data.messages.find(x => x.id === id);
  if (!m) return;
  if (!DEMO) {
    const write = {...patch};
    if ('reply' in patch) { write.repliedAt = fb.firestore.FieldValue.serverTimestamp(); write.repliedBy = me.uid; }
    await db.collection('supportMessages').doc(id).update(write);
  }
  Object.assign(m, patch, 'reply' in patch ? {repliedAt: Date.now(), repliedBy: me?.uid || 'demo'} : {});
  compute();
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
  const list = filterClients(rows, {query: view.clientQuery, state: view.clientState});
  download(`parcelles-clients-${today()}.csv`, toCsv(list, [
    {label: 'Exploitation', value: r => r.name}, {label: 'Propriétaire', value: r => r.ownerName}, {label: 'E-mail', value: r => r.ownerEmail},
    {label: 'Utilisateurs', value: r => r.memberCount}, {label: 'Forfait', value: r => r.planName}, {label: 'Périodicité', value: r => r.cycle === 'annual' ? 'annuel' : r.cycle ? 'mensuel' : ''},
    {label: 'État', value: r => STATE_LABELS[r.state]}, {label: 'Début essai', value: r => dateFr(r.startedAt)}, {label: 'Fin essai', value: r => dateFr(r.trialEndsAt)},
    {label: 'Fin engagement', value: r => dateFr(r.commitmentEndsAt)}, {label: 'Mensuel (€)', value: r => String(r.mrr).replace('.', ',')},
    {label: 'Créée le', value: r => dateFr(r.createdAt)}, {label: 'Identifiant', value: r => r.id}
  ]));
}

function exportContacts() {
  const list = filterContacts(contacts, {query: view.contactQuery, owners: view.contactOwners});
  download(`parcelles-contacts-${today()}.csv`, toCsv(list, [
    {label: 'Nom', value: c => c.name}, {label: 'E-mail', value: c => c.email}, {label: 'Propriétaire', value: c => c.owner ? 'oui' : 'non'},
    {label: 'Exploitations', value: c => c.workspaces.map(w => `${w.name} (${roleLabel(w.role)})`).join(', ')}, {label: 'Forfait', value: c => c.plans.join(', ')},
    {label: 'Messages au support', value: c => c.messages}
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
  if (tab) { view.tab = tab.dataset.tab; render(); main.querySelector('h1')?.focus?.(); return; }
  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'google') return signInGoogle();
  if (act === 'signout') { if (DEMO) { location.href = './admin.html'; return; } await auth.signOut(); return; }
  if (act === 'refresh') return refresh();
  if (act === 'demo') { event.preventDefault(); location.hash = '#demo'; location.reload(); return; }
  if (act === 'close-dialog') { t.closest('dialog')?.close(); return; }
  if (act === 'csv-clients') return exportClients();
  if (act === 'csv-contacts') return exportContacts();
  if (act === 'copy-emails') return copyEmails();
  if (act === 'toggle-reply') { const form = t.closest('.msg').querySelector('.reply-form'); form.hidden = !form.hidden; if (!form.hidden) form.querySelector('textarea').focus(); return; }
  const open = t.closest('tr[data-open]');
  if (open) return openClient(open.dataset.open);
  const st = t.closest('[data-client-state]');
  if (st) { view.clientState = st.dataset.clientState; render(); return; }
  const own = t.closest('[data-contact-owners]');
  if (own) { view.contactOwners = own.dataset.contactOwners === '1'; render(); return; }
  const sf = t.closest('[data-support-filter]');
  if (sf) { view.supportFilter = sf.dataset.supportFilter; render(); return; }
  const status = t.closest('[data-status]');
  if (status) {
    const id = status.closest('[data-msg]').dataset.msg;
    try { await updateMessage(id, {status: status.dataset.status}); } catch (e) { alertIn(status.closest('.msg'), e); }
  }
});

document.addEventListener('keydown', event => {
  const row = event.target.closest?.('tr[data-open]');
  if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openClient(row.dataset.open); }
});

document.addEventListener('input', event => {
  const id = event.target.id;
  if (id !== 'client-q' && id !== 'contact-q') return;
  if (id === 'client-q') view.clientQuery = event.target.value; else view.contactQuery = event.target.value;
  const pos = event.target.selectionStart;
  render();
  const input = document.getElementById(id);
  input.focus(); input.setSelectionRange(pos, pos);
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('.reply-form');
  if (!form) return;
  event.preventDefault();
  const check = validateReply(form.reply.value), out = form.querySelector('[data-reply-error]');
  if (!check.ok) { out.textContent = check.error; return; }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try { await updateMessage(form.closest('[data-msg]').dataset.msg, {reply: check.value, status: 'resolu'}); }
  catch (e) { out.textContent = e?.code === 'permission-denied' ? 'Écriture refusée : règles Firestore de la 10.57 non déployées ?' : e?.message || 'Enregistrement impossible.'; button.disabled = false; }
});

function alertIn(el, error) {
  const p = Object.assign(document.createElement('p'), {className: 'error', textContent: error?.message || 'Enregistrement impossible.'});
  el.append(p);
}

function showSession(label) {
  tabsNav.hidden = false;
  who.hidden = false;
  who.innerHTML = String(html`<span>${label}</span><button type="button" class="link" data-act="signout">${DEMO ? 'Quitter' : 'Déconnexion'}</button>`);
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
