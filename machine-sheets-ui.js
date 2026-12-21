// 10.62 — Fiches et consignes par engin : liste par sujet, lecture « J’ai lu », modèles « à adapter »,
// page sans compte pour le QR (publicSheets). Module différé : ouvert depuis le QR d’un engin
// (« Fiches et consignes ») ou, sans engin, pour les consignes générales de l’exploitation.
import {ctx} from './app-context.js';
import {html} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {saveFarmRecord} from './farm-records.js';
import {knownPeople} from './team-work.js';
import {appBaseUrl} from './qr-labels.js';
import {SHEET_KIND, SHEET_PAGE_KIND, SHEET_PAGE_ID, SHEET_TOPICS, SHEET_TEMPLATES, sheetsFor, validateSheet, nextSheetVersion,
  bodyBlocks, sensitiveHits, publicSheetDoc, activePageToken, validPageToken, newPageToken, templateById, isTemplateBody,
  topicLabel} from './machine-sheets.js';
import {publishQrPage} from './machine-sheet-publisher.js';
import {ackStatus, hasRead, saveAck} from './read-acks.js';

const session = {key: '', people: []};
const pending = new Map(); // exploitation + membre + engin : mises à jour en attente du réseau
let onlineHooked = false;
const qrActions = new Set(['create','refresh','stop','newlink','recover']);
const qrBusy = new Set();
const qrUnconfirmed = new Map();
const OFFLINE_WAIT = 'Hors connexion : la page se met à jour au retour du réseau.';
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const me = () => String(ctx.state().preferences?.teamIdentity || '').trim();
const meUid = () => String(ctx.sync?.user?.uid || '');
const machine = key => (key ? ctx.store.get('materiels', key) : null);
const linkHolder = key => (key ? machine(key) : ctx.store.get('integrationImports', SHEET_PAGE_ID));
const linkToken = holder => { const link = holder?.pageLink ?? holder; return validPageToken(link?.token) ? link.token : ''; };
const pageUrl = token => `${appBaseUrl(location.href)}terrain.html#fiche/${token}`;
const writable = () => !ctx.store.writeGuard || ctx.store.writeGuard({entity: 'integrationImports', action: 'create', farmKind: SHEET_KIND});
const dayOf = ms => (ms ? new Date(ms).toLocaleDateString('fr-FR') : '');
const sheetFrom = id => (id ? ctx.store.get('integrationImports', id) : null);
const isMe = reader => (meUid() && reader.uid && reader.uid === meUid()) || (me() && fold(reader.name) === fold(me()));
const machineTitle = () => (session.key ? machine(session.key)?.nom || 'Engin' : 'Consignes générales de l’exploitation');
const publishedText = sheets => sheets.map(s => `${s.title}\n${s.body}`).join('\n');
const PRIVATE_NOTE = 'Ne mettez ni numéro de téléphone, ni code de porte, ni mot de passe.';

function cloud() {
  const s = ctx.sync;
  if (!s || s.demoActive) return {ok: false, why: 'La ferme de démonstration ne publie pas de page.'};
  if (!s.db || !s.user) {
    return {ok: false, why: 'Une page pour le QR demande un compte cloud (Réglages › Synchronisation). Les fiches restent lisibles dans l’application.'};
  }
  if (!navigator.onLine) return {ok: false, offline: true, why: OFFLINE_WAIT};
  return {ok: true, s};
}

// Page publique : seules les fiches cochées « Inclure dans la page du QR » y figurent.
function pageDoc(key) {
  const state = ctx.state();
  return publicSheetDoc({
    workspaceId: ctx.sync.workspaceId, equipmentId: key, machineName: key ? machine(key)?.nom || 'Engin' : 'Consignes générales',
    farmName: state.exploitation?.nom || '', sheets: sheetsFor(state, key)
  });
}

function sessionKey() {
  const s = ctx.sync;
  return JSON.stringify([s?.workspaceId || '', s?.user?.uid || '']);
}

async function setLink(key, link, scope) {
  if (scope !== sessionKey()) throw new Error('Le QR a été modifié dans l’exploitation précédente. Revenez-y pour le vérifier.');
  if (key) {
    const m = machine(key);
    if (!m) throw new Error('Matériel introuvable.');
    return ctx.store.upsert('materiels', {...m, pageLink: link}, {label: `Fiche publiée : ${m.nom || 'engin'}`});
  }
  return saveFarmRecord(ctx.store, SHEET_PAGE_KIND, {name: 'Consignes générales (page)', token: link.token, active: link.active}, {id: SHEET_PAGE_ID});
}

// Une révocation est définitive pour ce jeton : une republication crée un nouveau QR.
async function publishPage(key) {
  const c = cloud();
  if (!c.ok) throw new Error(c.why);
  const known = activePageToken(linkHolder(key));
  if (!known) return newLink(key);
  await publishQrPage(c.s.user, {action:'update', token:known, page:pageDoc(key)});
  return known;
}

async function stopPage(key) {
  const c = cloud();
  if (!c.ok) throw new Error(c.why);
  const token = linkToken(linkHolder(key));
  if (!token) return;
  const scope = sessionKey();
  await c.s.db.collection('publicSheets').doc(token).update({active: false, updatedAt: c.s.serverTimestamp()});
  await setLink(key, {token, active: false}, scope);
}

// Nouveau lien : l’ancien jeton est désactivé, son QR ne montre plus rien.
async function newLink(key) {
  const c = cloud();
  if (!c.ok) throw new Error(c.why);
  const scope = sessionKey(), id = JSON.stringify([scope,key]);
  if (qrUnconfirmed.has(id)) throw new Error('Vérifiez d’abord le QR dont la publication est en attente.');
  const previousToken = activePageToken(linkHolder(key)), token = newPageToken();
  const candidate = {token, previousToken, uid:c.s.user.uid, workspaceId:c.s.workspaceId};
  let written = false;
  try {
    await publishQrPage(c.s.user, {action:previousToken ? 'rotate' : 'create', token,
      ...(previousToken ? {previousToken} : {}), page:pageDoc(key)});
    written = true;
    await setLink(key, {token, active: true}, scope);
  } catch (error) {
    if (!written && !error.uncertain) throw error;
    qrUnconfirmed.set(id,candidate);
    ctx.toast('Publication non confirmée. Vérifiez le nouveau QR avant de réessayer.', 'info');
    if (scope === sessionKey()) publishView();
    return '';
  }
  return token;
}

async function recoverQr(key) {
  const scope = sessionKey(), id = JSON.stringify([scope,key]), candidate = qrUnconfirmed.get(id);
  if (!candidate) return false;
  const {fetchSheet} = await import('./terrain-fiche.js');
  const {state,doc} = await fetchSheet(candidate.token);
  if (state !== 'ok' || doc.workspaceId !== candidate.workspaceId || doc.equipmentId !== key || doc.createdBy !== candidate.uid)
    throw new Error('Le nouveau QR n’est pas confirmé. Aucun autre lien n’a été créé.');
  if (activePageToken(linkHolder(key)) !== candidate.previousToken)
    throw new Error('Le QR courant a changé sur cet appareil. Vérifiez les liens avant de les modifier.');
  await setLink(key, {token:candidate.token, active:true}, scope);
  qrUnconfirmed.delete(id);
  return true;
}

// Après une modification d’une fiche publiée : mise à jour de la page, ou attente du retour du réseau.
async function syncPage(key) {
  const token = activePageToken(linkHolder(key));
  if (!token) return 'none';
  const scope = sessionKey(), id = JSON.stringify([scope,key]);
  try {
    await publishPage(key);
    pending.delete(id);
    return 'done';
  } catch (error) {
    if (scope === sessionKey() && (cloud().offline || !navigator.onLine)) {
      pending.set(id, {scope,key,token});
      return 'pending';
    }
    throw error;
  }
}

function hookOnline() {
  if (onlineHooked || typeof window === 'undefined') return;
  onlineHooked = true;
  window.addEventListener('online', async () => {
    for (const [id, {scope,key,token}] of [...pending]) {
      if (scope !== sessionKey()) continue;
      if (activePageToken(linkHolder(key)) !== token) { pending.delete(id); continue; }
      try {
        await publishPage(key);
        pending.delete(id);
        if (scope === sessionKey()) ctx.toast('Page du QR mise à jour après le retour du réseau.', 'success');
      } catch { /* reste en attente jusqu’au prochain retour du réseau */ }
    }
  });
}

async function loadPeople() {
  const members = (await ctx.sync?.listMembers?.().catch(() => [])) || [];
  session.people = knownPeople(ctx.state(), {members, identity: me()}).slice(0, 40).map(p => ({name: p.name, uid: p.id || ''}));
  return session.people;
}

// Rendu : chaque écran remplace le contenu de la fenêtre ; les clics passent par un seul écouteur.
// Le pied (boutons d’action de l’éditeur) est hors du corps défilant : il reste visible, sans rien recouvrir.
const CLOSE_FOOTER = '<button class="button secondary" data-action="close-modal">Fermer</button>';
function paint(title, description, body, footer = CLOSE_FOOTER) {
  ctx.modal(title, description, `<div class="ms-screen" id="ms-screen">${String(body)}</div>`, footer, 'small');
  const screen = document.getElementById('ms-screen');
  screen?.addEventListener('click', onClick);
  screen?.addEventListener('input', onInput);
  document.querySelector('#modal-root .modal-footer')?.addEventListener('click', onClick);
  return screen;
}
const fail = (screen, message) => {
  const box = screen?.querySelector('.form-error');
  if (!box) return ctx.toast(message, 'error');
  box.textContent = message;
  box.classList.remove('hidden');
  return undefined;
};
const notice = (ok, text) => html`<p class="form-note ms-state${ok ? '' : ' is-wait'}" role="status" aria-live="polite">${text}</p>`;

function listView() {
  const write = writable(), sheets = sheetsFor(ctx.state(), session.key);
  const groups = SHEET_TOPICS.map(t => ({...t, items: sheets.filter(s => s.topic === t.key)})).filter(g => g.items.length);
  const row = s => html`<li class="ms-row"><button type="button" class="ms-row-main" data-ms="view" data-id="${s.id}">
      <strong>${s.title}</strong><small>Version ${s.version}${s.published ? ' · dans la page du QR' : ' · interne'}
        ${isTemplateBody(s.body) ? ' · à adapter' : ''}</small></button>
    ${write ? html`<span class="ms-row-actions"><button type="button" class="button secondary" data-ms="edit" data-id="${s.id}">Modifier</button>
      <button type="button" class="button secondary" data-ms="dup" data-id="${s.id}">Dupliquer</button>
      <button type="button" class="button secondary" data-ms="del" data-id="${s.id}">Supprimer</button></span>` : ''}</li>`;
  const waiting = pending.has(JSON.stringify([sessionKey(),session.key])) ? notice(false, 'La page du QR attend le retour du réseau.') : '';
  const toolbar = write
    ? html`<button type="button" class="button primary" data-ms="new">Nouvelle fiche</button>
      <button type="button" class="button secondary" data-ms="templates">Modèles à adapter</button>`
    : html`<p class="form-note">Votre rôle permet de lire ces fiches. Le propriétaire, le gérant et les éditeurs les modifient.</p>`;
  const body = html`<div class="ms-toolbar">${toolbar}<button type="button" class="button secondary" data-ms="publish">Page pour le QR</button></div>${waiting}
    ${groups.length ? groups.map(g => html`<section class="ms-group"><h3>${g.label}</h3><ul class="ms-list">${g.items.map(row)}</ul></section>`)
      : html`<p class="form-note">Aucune fiche pour l’instant. Commencez par un modèle « à adapter », ou écrivez votre première fiche.</p>`}
    <p class="form-note">Les fiches sont visibles des membres de l’exploitation. Une page QR n’affiche que les fiches que vous y incluez.</p>`;
  return paint('Fiches et consignes', `${machineTitle()} · consignes écrites pour les personnes qui utilisent la machine`, body);
}

function sheetView(id) {
  const sheet = sheetFrom(id);
  if (!sheet) return listView();
  const readers = Array.isArray(sheet.readers) ? sheet.readers : [];
  const status = ackStatus(ctx.state(), {refId: sheet.id, version: sheet.version, people: readers.map(r => ({name: r.name, uid: r.uid || ''}))});
  const label = {lu: 'Lu', ancienne: 'À relire : lu une version précédente', attente: 'Pas encore lu'};
  const mine = readers.some(isMe), iRead = mine && hasRead(ctx.state(), sheet.id, sheet.version, {uid: meUid(), name: me()});
  const readersHtml = readers.length
    ? html`<ul class="ms-readers">${status.rows.map(r => html`<li class="ms-reader is-${r.status}"><strong>${r.name}</strong>
        <small>${label[r.status]}${r.status === 'lu' ? ` · ${dayOf(r.at)}` : ''}</small></li>`)}</ul>`
    : html`<p class="form-note">Personne n’est désigné : la fiche reste à disposition de tous les membres.</p>`;
  const ack = mine && !iRead && me()
    ? html`<button type="button" class="button primary" data-ms="ack" data-id="${sheet.id}">J’ai lu (version ${sheet.version})</button>` : '';
  const edit = writable() ? html`<button type="button" class="button secondary" data-ms="edit" data-id="${sheet.id}">Modifier</button>` : '';
  const shown = sheet.published ? ' · dans la page du QR' : '';
  const body = html`<article class="ms-sheet"><p class="ms-meta">${topicLabel(sheet.topic)} · version ${sheet.version}${shown}</p>
    <h3>${sheet.title}</h3>
    ${isTemplateBody(sheet.body) ? notice(false, 'Modèle à adapter : relisez le texte et remplacez-le par les consignes de votre machine.') : ''}
    ${bodyBlocks(sheet.body).map(b => (b.type === 'li' ? html`<p class="ms-li">${b.text}</p>` : html`<p class="ms-p">${b.text}</p>`))}</article>
    <section class="ms-readers-block"><h3>Qui l’a lu</h3>${readersHtml}
      <p class="form-note">Cette liste sert de rappel, pas de verrou : elle n’empêche personne d’utiliser la machine.</p>
      ${status.outdated ? notice(false, `${status.outdated} lecture(s) portent sur une version plus ancienne.`) : ''}
      ${mine && !me() ? notice(false, 'Renseignez votre nom (Réglages › Équipe) pour signer « J’ai lu ».') : ''}</section>
    <div class="ms-actions">${ack}${edit}<button type="button" class="button secondary" data-ms="list">Retour aux fiches</button></div>
    <p class="form-error hidden" role="alert"></p>`;
  return paint(sheet.title, `${machineTitle()} · ${topicLabel(sheet.topic)}`, body);
}

async function editView(id = '', {template = ''} = {}) {
  const existing = sheetFrom(id), tpl = template ? templateById(template) : null;
  const people = await loadPeople();
  const seed = existing || {topic: tpl?.topic || 'securite', title: tpl?.title || '', body: tpl?.body || '', readers: [], published: false};
  const picked = new Set((seed.readers || []).map(r => fold(r.name)));
  const topics = SHEET_TOPICS.map(t => html`<option value="${t.key}"${t.key === seed.topic ? ' selected' : ''}>${t.label}</option>`);
  const names = people.length
    ? people.map(p => html`<label class="ms-pick"><input type="checkbox" name="reader" value="${p.name}"
        ${picked.has(fold(p.name)) ? ' checked' : ''}> ${p.name}</label>`)
    : html`<p class="form-note">Aucun nom connu pour l’instant : les membres apparaissent ici après leur arrivée.</p>`;
  const body = html`<form class="form-grid ms-form" id="ms-form" novalidate>
    <label>Sujet<select name="topic">${topics}</select></label>
    <label class="span-2">Titre<input name="title" maxlength="120" value="${seed.title}" autocomplete="off"></label>
    <label class="span-2">Consignes<textarea name="body" rows="10" maxlength="5000">${seed.body}</textarea></label>
    <p class="form-note span-2">Une ligne par consigne. Commencez une ligne par « - » pour une liste.</p>
    <p class="form-note ms-state is-wait span-2 hidden" id="ms-sensitive" role="status" aria-live="polite"></p>
    <fieldset class="span-2 ms-readers-pick"><legend>Qui doit la lire ?</legend>${names}
      <p class="form-note">Une liste de rappel : elle sert à savoir qui a lu, elle ne bloque rien.</p></fieldset>
    <label class="span-2 ms-pick"><input type="checkbox" name="published"${seed.published ? ' checked' : ''}> Inclure dans la page du QR
      (lisible sans compte)</label>
    <p class="form-error span-2 hidden" role="alert"></p></form>`;
  const footer = html`<button type="button" class="button secondary" data-ms="${id ? 'view' : 'list'}" data-id="${id}">Annuler</button>
      <button type="button" class="button primary" data-ms="save" data-id="${id}">Enregistrer</button>`;
  return paint(id ? 'Modifier la fiche' : tpl ? `Modèle : ${tpl.title}` : 'Nouvelle fiche', machineTitle(), body, String(footer));
}

function templatesView() {
  const rows = SHEET_TEMPLATES.map(t => html`<li class="ms-row"><button type="button" class="ms-row-main" data-ms="tpl" data-id="${t.id}">
    <strong>${t.title}</strong><small>${topicLabel(t.topic)} · à adapter</small></button></li>`);
  const body = html`<p class="form-note">Chaque modèle est générique et marqué « à adapter ». Relisez-le, remplacez-le par les consignes
    de votre machine, puis enregistrez.</p>
    <ul class="ms-list">${rows}</ul>
    <div class="ms-actions"><button type="button" class="button secondary" data-ms="list">Retour aux fiches</button></div>`;
  return paint('Modèles à adapter', 'Aucune valeur technique n’est inventée : pressions, couples et intervalles viennent du constructeur.', body);
}

function publishView() {
  const key = session.key, c = cloud(), holder = linkHolder(key), token = linkToken(holder), active = activePageToken(holder);
  const all = sheetsFor(ctx.state(), key), published = all.filter(s => s.published);
  const hits = sensitiveHits(publishedText(published)), write = writable();
  const alert = `Attention : une fiche incluse contient ${hits.join(', ')}. Retirez-les : quiconque a le QR peut lire cette page.`;
  const warn = hits.length ? notice(false, alert) : '';
  const head = html`<p class="form-note">Quiconque a le lien ou scanne le QR peut lire les fiches incluses, sans compte. ${PRIVATE_NOTE}</p>
    <p class="form-note">Fiches incluses : ${published.length} sur ${all.length}${published.length ? '' : ' (cochez « Inclure dans la page du QR » dans une fiche)'}.</p>${warn}`;
  const stopNote = key ? 'Arrêter la page rend le QR muet. « Nouveau lien » rend l’ancien QR muet : il faudra réimprimer l’étiquette.'
    : 'Cette fiche générale n’a pas d’étiquette : partagez le lien ou ajoutez-le au carnet de terrain.';
  let controls;
  if (qrUnconfirmed.has(JSON.stringify([sessionKey(),key]))) {
    controls = html`<p class="form-note">Le serveur n’a pas confirmé le nouveau QR. Vérifiez-le : Parcelles n’en crée pas un deuxième.</p>
      <button type="button" class="button secondary" data-ms="recover">Vérifier le nouveau QR</button>`;
  } else if (active) {
    const admin = write ? html`<button type="button" class="button secondary" data-ms="refresh">Mettre la page à jour</button>
      <button type="button" class="button secondary" data-ms="newlink">Nouveau lien</button>
      <button type="button" class="button secondary" data-ms="stop">Arrêter la page</button>` : '';
    controls = html`<div class="form-grid"><label>Lien de la page<input readonly value="${pageUrl(active)}" id="ms-url"></label></div>
      <div class="ms-actions"><button type="button" class="button secondary" data-ms="copy">Copier le lien</button>${admin}</div>
      <p class="form-note">${stopNote}</p>`;
  } else if (token) {
    controls = html`<p class="form-note">L’ancien QR est arrêté définitivement. Une nouvelle publication crée un QR à partager.</p>
      ${write ? html`<div class="ms-actions"><button type="button" class="button primary" data-ms="create">Remettre la page en ligne</button></div>` : ''}`;
  } else if (write) {
    const confirm = hits.length
      ? html`<label class="ms-pick"><input type="checkbox" name="confirmPrivate"> Je confirme que rien de privé n’est dans ces fiches</label>` : '';
    controls = html`${confirm}<div class="ms-actions"><button type="button" class="button primary" data-ms="create">Créer la page</button></div>`;
  } else {
    controls = html`<p class="form-note">Seuls le propriétaire, le gérant et les éditeurs créent la page.</p>`;
  }
  const offline = c.ok ? '' : notice(false, c.why);
  const queue = pending.has(JSON.stringify([sessionKey(),key])) ? notice(false, 'En attente du réseau : la page se mettra à jour au retour de la connexion.') : '';
  const body = html`${head}${controls}${offline}${queue}<p class="form-error hidden" role="alert"></p>
    <div class="ms-actions"><button type="button" class="button secondary" data-ms="list">Retour aux fiches</button></div>`;
  return paint('Page pour le QR', `${machineTitle()} · lecture sans compte`, body);
}

function confirmDelete(id) {
  const sheet = sheetFrom(id);
  if (!sheet) return listView();
  const body = html`<p>Supprimer la fiche « ${sheet.title} » ? Elle disparaît pour tous les membres${sheet.published ? ', et de la page du QR' : ''}.</p>
    <div class="ms-actions"><button type="button" class="button danger" data-ms="del-yes" data-id="${id}">Supprimer</button>
    <button type="button" class="button secondary" data-ms="list">Annuler</button></div>`;
  return paint('Supprimer la fiche', machineTitle(), body);
}

// Enregistre la fiche saisie (création ou modification) ; la version monte seulement si le contenu change.
async function saveFromForm(screen, id) {
  const form = screen.querySelector('#ms-form'), f = form.elements, existing = sheetFrom(id);
  const readers = [...form.querySelectorAll('[name=reader]:checked')]
    .map(box => ({name: box.value, uid: session.people.find(p => p.name === box.value)?.uid || ''}));
  const v = validateSheet({equipmentId: session.key, topic: f.topic.value, title: f.title.value, body: f.body.value});
  if (v.error) return fail(screen, v.error);
  const published = f.published.checked;
  if (published && isTemplateBody(v.value.body)) {
    return fail(screen, 'Modèle non adapté : remplacez le texte « À adapter » avant de l’inclure dans la page du QR.');
  }
  if (published) {
    const hits = sensitiveHits(`${v.value.title}\n${v.value.body}`);
    if (hits.length) return fail(screen, `Retirez ${hits.join(', ')} avant d’inclure cette fiche dans la page du QR.`);
  }
  const payload = {...v.value, version: nextSheetVersion(existing, v.value), published, readers};
  const saved = await saveFarmRecord(ctx.store, SHEET_KIND, payload, existing);
  if (published || existing?.published) {
    const outcome = await syncPage(session.key);
    if (outcome === 'pending') ctx.toast('Fiche enregistrée. La page du QR se mettra à jour au retour du réseau.', 'info');
  }
  ctx.toast('Fiche enregistrée.', 'success');
  return sheetView(saved?.id || id);
}

function onInput(event) {
  const box = event.target, warn = document.getElementById('ms-sensitive');
  if (!warn || !box.form || box.form.id !== 'ms-form' || !['title', 'body'].includes(box.name)) return;
  const hits = sensitiveHits(`${box.form.elements.title.value}\n${box.form.elements.body.value}`);
  warn.textContent = hits.length ? `Ce texte ressemble à ${hits.join(', ')}. Ne le publiez pas sur la page du QR.` : '';
  warn.classList.toggle('hidden', !hits.length);
}

async function onClick(event) {
  const t = event.target.closest('[data-ms]');
  if (!t) return;
  const act = t.dataset.ms, id = t.dataset.id || '', screen = document.getElementById('ms-screen');
  const run = async fn => {
    const lockKey = qrActions.has(act) ? JSON.stringify([sessionKey(),session.key]) : '';
    if (lockKey && qrBusy.has(lockKey)) return;
    if (lockKey) qrBusy.add(lockKey);
    try { return await fn(); }
    catch (error) { return fail(screen, error?.message || 'Action impossible.') ?? undefined; }
    finally { if (lockKey) qrBusy.delete(lockKey); }
  };
  const guard = () => { if (!writable()) throw new Error('Votre rôle ne permet pas cette modification.'); };
  switch (act) {
    case 'list': return listView();
    case 'view': return sheetView(id);
    case 'new': return run(() => { guard(); return editView(''); });
    case 'edit': return run(() => { guard(); return editView(id); });
    case 'templates': return run(() => { guard(); return templatesView(); });
    case 'tpl': return run(() => { guard(); return editView('', {template: id}); });
    case 'save': return run(() => { guard(); return saveFromForm(screen, id); });
    case 'ack': return run(async () => {
      const sheet = sheetFrom(id);
      if (!sheet) return undefined;
      if (!me()) throw new Error('Renseignez votre nom (Réglages › Équipe) pour signer « J’ai lu ».');
      await saveAck(ctx.store, {refId: sheet.id, refVersion: sheet.version, authorUid: meUid(), authorName: me(), source: 'app'});
      ctx.toast('Lecture enregistrée.', 'success');
      return sheetView(id);
    });
    case 'dup': return run(async () => {
      guard();
      const s = sheetFrom(id);
      if (!s) return undefined;
      const title = `Copie de ${s.title}`.slice(0, 120);
      await saveFarmRecord(ctx.store, SHEET_KIND, {equipmentId: s.equipmentId || '', topic: s.topic, title, body: s.body, name: title,
        published: false, version: 1, readers: Array.isArray(s.readers) ? s.readers : []});
      ctx.toast('Fiche dupliquée.', 'success');
      return listView();
    });
    case 'del': return run(() => { guard(); return confirmDelete(id); });
    case 'del-yes': return run(async () => {
      guard();
      const s = sheetFrom(id);
      if (!s) return listView();
      await ctx.store.remove('integrationImports', id);
      if (s.published) await syncPage(session.key);
      ctx.toast('Fiche supprimée.', 'success');
      return listView();
    });
    case 'publish': return run(() => { hookOnline(); return publishView(); });
    case 'create': return run(async () => {
      guard();
      const c = cloud();
      if (c.offline) throw new Error('Reconnectez-vous pour créer le QR.');
      if (!c.ok) throw new Error(c.why);
      const confirm = screen.querySelector('[name=confirmPrivate]');
      const hits = sensitiveHits(publishedText(sheetsFor(ctx.state(), session.key).filter(s => s.published)));
      if (hits.length && !confirm?.checked) throw new Error('Cochez la confirmation : une fiche incluse contient peut-être un téléphone ou un code.');
      if (!(await publishPage(session.key))) return undefined;
      ctx.toast('Page créée : le QR ouvre cette fiche sans compte.', 'success');
      return publishView();
    });
    case 'refresh': return run(async () => { guard(); await publishPage(session.key); ctx.toast('Page mise à jour.', 'success'); return publishView(); });
    case 'stop': return run(async () => {
      guard();
      await stopPage(session.key);
      ctx.toast('Page arrêtée : le QR ne montre plus rien.', 'success');
      return publishView();
    });
    case 'newlink': return run(async () => {
      guard();
      if (!(await newLink(session.key))) return undefined;
      ctx.toast('Nouveau lien créé. Réimprimez l’étiquette.', 'success');
      return publishView();
    });
    case 'recover': return run(async () => {
      guard();
      if (await recoverQr(session.key)) ctx.toast('Nouveau QR vérifié et enregistré.', 'success');
      return publishView();
    });
    case 'copy': return run(async () => {
      await navigator.clipboard.writeText(pageUrl(linkToken(linkHolder(session.key))));
      ctx.toast('Lien copié.', 'success');
      return undefined;
    });
    default: return undefined;
  }
}

// Point d’entrée (module différé) : id = engin ; vide = consignes générales de l’exploitation.
export async function openMachineSheets(equipmentId = '') {
  await loadSheet('machine-sheets.css');
  hookOnline();
  const key = String(equipmentId || '');
  if (key && !machine(key)) return ctx.toast('Ce matériel n’existe pas (ou plus).', 'error');
  session.key = key;
  session.people = [];
  return listView();
}
