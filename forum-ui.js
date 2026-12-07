// 10.44 : appli « Marchés », onglet Forum (chargé avec markets-ui.js). Firestore par le SDK compat déjà chargé par
// sync.js ; règles : firestore.rules (forum, forumReports, forumModerators). Réservé aux comptes connectés.
// Chaque message passe par forum.js (longueurs, rubrique, coordonnées détectées) avant envoi ; l'affichage échappe
// tout texte (safe-html.js) et garde les retours à la ligne par CSS (pre-wrap).
import {html, raw} from './safe-html.js';
import {FORUM_CATEGORIES, CHARTER, CHARTER_VERSION, cooldownLeft, validateName, validatePost, topicDoc, replyDoc, reportDoc, categoryLabel, relativeTime} from './forum.js';

const PAGE = 30;
const PROFILE_KEY = uid => `forum-profile:${uid}`;

export function createForumUI({store, toast, getSync, confirmAction = message => globalThis.confirm(message)}) {
  let view = {name: 'list', category: '', topicId: ''}, moderator = null, profile = null, root = null, lastPostAt = 0;
  const sync = () => getSync?.() || null;
  const fs = () => globalThis.firebase?.firestore;
  const db = () => sync()?.db || null;
  const user = () => sync()?.user || null;
  const now = () => fs().FieldValue.serverTimestamp();
  const paint = content => { if (root?.isConnected) root.innerHTML = String(content); };
  const busy = text => paint(html`<p class="mk-empty" role="status">${text}</p>`);
  const fail = error => paint(html`<div class="mk-empty"><p>${forumError(error)}</p><button type="button" class="button secondary" data-fo="reload">Réessayer</button></div>`);

  async function isModerator() {
    if (moderator !== null) return moderator;
    try { moderator = (await db().doc(`forumModerators/${user().uid}`).get()).exists; } catch { moderator = false; }
    return moderator;
  }
  async function loadProfile() {
    if (profile?.uid === user().uid) return profile;
    const saved = await store.storage.get(PROFILE_KEY(user().uid));
    profile = saved?.charter === CHARTER_VERSION ? {...saved, uid: user().uid} : null;
    return profile;
  }

  /** Point d'entrée : rendu dans l'élément du panneau Forum. */
  async function render(element) {
    root = element;
    if (!fs() || !db() || !user() || sync()?.demoActive) {
      paint(html`<div class="mk-empty"><p><strong>Le forum réunit les agriculteurs qui utilisent Parcelles.</strong></p>
        <p>Il est réservé aux comptes connectés : créez un compte ou connectez-vous dans Compte et synchronisation.</p>
        <button type="button" class="button primary" data-action="open-account">Compte et synchronisation</button></div>`);
      return;
    }
    if (!(await loadProfile())) { renderCharter(); return; }
    if (view.name === 'topic') await renderTopic(view.topicId);
    else if (view.name === 'new') renderNew();
    else if (view.name === 'reports') await renderReports();
    else await renderList();
  }

  // 10.45.2 : aussi pour changer de pseudo (pré-rempli) ; les messages déjà publiés gardent l'ancien.
  function renderCharter(current = '') {
    paint(html`${current ? html`<button type="button" class="fo-link" data-fo="back">‹ Tous les sujets</button>` : ''}<form class="mk-card fo-charter" data-fo-form="charter" novalidate><h3>${current ? 'Changer de pseudo' : 'Charte du forum'}</h3>
      <ol>${CHARTER.map(line => html`<li>${line}</li>`)}</ol>
      <label>Pseudo affiché<input name="name" maxlength="40" autocomplete="nickname" required placeholder="Ex. : Éleveur de l’Ain" value="${current}"></label>
      <p class="mk-note">Votre pseudo est visible par tous les membres ; votre adresse e-mail ne l’est jamais.${current ? ' Le nouveau pseudo s’applique à vos prochains messages.' : ''}</p>
      <label class="fo-check"><input type="checkbox" name="accept" required> J’accepte la charte</label>
      <p class="form-error" hidden></p><button type="submit" class="button primary">Entrer dans le forum</button></form>`);
  }

  async function renderList() {
    busy('Chargement des sujets…');
    try {
      const mod = await isModerator();
      let query = db().collection('forum');
      if (!mod) query = query.where('hidden', '==', false);
      if (view.category) query = query.where('category', '==', view.category);
      const snap = await query.orderBy('lastReplyAt', 'desc').limit(PAGE).get();
      const topics = snap.docs.map(d => ({id: d.id, ...d.data()}));
      paint(html`<div class="fo-head"><div class="mk-chips" role="group" aria-label="Rubriques">
          ${[{id: '', label: 'Toutes'}, ...FORUM_CATEGORIES].map(c => html`<button type="button" class="mk-chip${view.category === c.id ? ' is-on' : ''}" data-fo="category" data-value="${c.id}" aria-pressed="${view.category === c.id}">${c.label}</button>`)}
        </div><div class="fo-actions"><button type="button" class="button primary" data-fo="new">Nouveau sujet</button><button type="button" class="button secondary" data-fo="rename">Changer de pseudo</button>
        ${mod ? html`<button type="button" class="button secondary" data-fo="reports">Signalements</button>` : ''}</div></div>
        <p class="mk-note">Vous êtes « ${profile.name} ». ${mod ? 'Modérateur : les messages masqués sont visibles pour vous.' : ''}</p>
        ${topics.length ? html`<ul class="fo-list">${topics.map(t => html`<li><button type="button" class="fo-topic${t.hidden ? ' is-hidden' : ''}" data-fo="open" data-id="${t.id}">
          <strong>${t.title}</strong><span>${categoryLabel(t.category)} · ${t.authorName} · ${relativeTime(t.lastReplyAt)} · ${t.replyCount || 0} réponse${t.replyCount > 1 ? 's' : ''}${t.hidden ? ' · masqué' : ''}</span></button></li>`)}</ul>`
          : html`<p class="mk-empty">Aucun sujet${view.category ? ' dans cette rubrique' : ''} pour l’instant. Lancez la discussion !</p>`}`);
    } catch (error) { fail(error); }
  }

  function renderNew() {
    paint(html`<form class="mk-card fo-form" data-fo-form="topic" novalidate><h3>Nouveau sujet</h3>
      <label>Rubrique<select name="category" required><option value="">Choisir…</option>${FORUM_CATEGORIES.map(c => html`<option value="${c.id}"${view.category === c.id ? raw(' selected') : ''}>${c.label}</option>`)}</select></label>
      <label>Titre<input name="title" maxlength="120" required></label>
      <label>Message<textarea name="body" rows="7" maxlength="4000" required></textarea></label>
      <p class="form-error" hidden></p>
      <div class="fo-actions"><button type="button" class="button secondary" data-fo="back">Annuler</button><button type="submit" class="button primary">Publier</button></div></form>`);
  }

  async function renderTopic(id) {
    busy('Chargement du sujet…');
    try {
      const mod = await isModerator(), ref = db().collection('forum').doc(id), snap = await ref.get();
      if (!snap.exists) { toast('Ce sujet n’existe plus.', 'info'); view = {...view, name: 'list'}; await renderList(); return; }
      const topic = {id, ...snap.data()};
      let replies = ref.collection('replies');
      if (!mod) replies = replies.where('hidden', '==', false);
      const list = (await replies.orderBy('createdAt', 'asc').limit(200).get()).docs.map(d => ({id: d.id, ...d.data()}));
      const mine = item => item.authorUid === user().uid;
      const tools = (item, path) => html`<div class="fo-tools">
        <button type="button" class="fo-link" data-fo="report" data-path="${path}">Signaler</button>
        ${mod ? html`<button type="button" class="fo-link" data-fo="hide" data-path="${path}" data-value="${item.hidden ? '0' : '1'}">${item.hidden ? 'Réafficher' : 'Masquer'}</button>` : ''}
        ${(mod || (mine(item) && (path.includes('/replies/') || !topic.replyCount))) ? html`<button type="button" class="fo-link is-danger" data-fo="delete" data-path="${path}">Supprimer</button>` : ''}</div>`;
      paint(html`<button type="button" class="fo-link" data-fo="back">‹ Tous les sujets</button>
        <article class="mk-card fo-post${topic.hidden ? ' is-hidden' : ''}"><h3>${topic.title}</h3>
          <p class="mk-note">${categoryLabel(topic.category)} · ${topic.authorName} · ${relativeTime(topic.createdAt)}${topic.hidden ? ' · masqué' : ''}</p>
          <p class="fo-body">${topic.body}</p>${tools(topic, `forum/${id}`)}</article>
        <h4 class="fo-count">${list.length} réponse${list.length > 1 ? 's' : ''}</h4>
        ${list.map(r => html`<article class="mk-card fo-post fo-reply${r.hidden ? ' is-hidden' : ''}"><p class="mk-note">${r.authorName} · ${relativeTime(r.createdAt)}${r.hidden ? ' · masqué' : ''}</p>
          <p class="fo-body">${r.body}</p>${tools(r, `forum/${id}/replies/${r.id}`)}</article>`)}
        ${topic.hidden ? html`<p class="mk-note">Sujet masqué : les réponses sont fermées.</p>` : html`<form class="mk-card fo-form" data-fo-form="reply" data-id="${id}" novalidate>
          <label>Votre réponse<textarea name="body" rows="4" maxlength="4000" required></textarea></label><p class="form-error" hidden></p>
          <button type="submit" class="button primary">Répondre</button></form>`}`);
    } catch (error) { fail(error); }
  }

  async function renderReports() {
    busy('Chargement des signalements…');
    try {
      const snap = await db().collection('forumReports').orderBy('createdAt', 'desc').limit(100).get();
      const reports = snap.docs.map(d => ({id: d.id, ...d.data()}));
      paint(html`<button type="button" class="fo-link" data-fo="back">‹ Tous les sujets</button><h3>Signalements (${reports.length})</h3>
        ${reports.length ? html`<ul class="fo-list">${reports.map(r => html`<li class="mk-card"><p class="fo-body">${r.reason}</p>
          <p class="mk-note">${r.path} · ${relativeTime(r.createdAt)}</p><div class="fo-tools">
          <button type="button" class="fo-link" data-fo="open" data-id="${r.path.split('/')[1]}">Ouvrir</button>
          <button type="button" class="fo-link" data-fo="close-report" data-id="${r.id}">Classer</button></div></li>`)}</ul>` : html`<p class="mk-empty">Aucun signalement.</p>`}`);
    } catch (error) { fail(error); }
  }

  // ——— Écritures ———
  async function submit(form) {
    const err = form.querySelector('.form-error'), show = message => { if (err) { err.textContent = message; err.hidden = !message; } };
    const data = Object.fromEntries(new FormData(form)), kind = form.dataset.foForm, button = form.querySelector('[type="submit"]');
    show('');
    try {
      if (kind === 'charter') {
        const name = validateName(data.name);
        if (!name.ok) return show(name.error);
        if (!data.accept) return show('Acceptez la charte pour participer.');
        profile = {uid: user().uid, name: name.value, charter: CHARTER_VERSION, acceptedAt: new Date().toISOString()};
        await store.storage.set(PROFILE_KEY(user().uid), profile);
        view = {name: 'list', category: '', topicId: ''};
        return render(root);
      }
      const check = validatePost(data, {reply: kind === 'reply'});
      if (!check.ok) return show(check.errors.join(' '));
      if (check.warnings.length && !confirmAction(`${check.warnings.join(' ')} Publier quand même ?`)) return;
      const wait = cooldownLeft(lastPostAt);
      if (wait) return show(`Patientez encore ${wait} s avant de publier un nouveau message.`);
      if (button) button.disabled = true;
      const author = {uid: user().uid, name: profile.name, now: now()};
      // Anti-spam : le délai entre deux messages avance dans le même lot (firestore.rules, forumThrottle).
      const batch = db().batch();
      batch.set(db().doc(`forumThrottle/${user().uid}`), {lastPostAt: now()});
      if (kind === 'topic') {
        const ref = db().collection('forum').doc();
        batch.set(ref, topicDoc({...check, category: data.category}, author));
        await batch.commit();
        lastPostAt = Date.now();
        toast('Sujet publié.', 'success');
        view = {name: 'topic', category: view.category, topicId: ref.id};
      } else {
        const topicRef = db().collection('forum').doc(form.dataset.id);
        batch.set(topicRef.collection('replies').doc(), replyDoc(check, author));
        batch.update(topicRef, {replyCount: fs().FieldValue.increment(1), lastReplyAt: now()});
        await batch.commit();
        lastPostAt = Date.now();
        toast('Réponse publiée.', 'success');
      }
      await render(root);
    } catch (error) { show(forumError(error)); if (button) button.disabled = false; }
  }

  async function act(control) {
    const what = control.dataset.fo;
    if (what === 'category') { view = {name: 'list', category: control.dataset.value || '', topicId: ''}; return renderList(); }
    if (what === 'new') { view = {...view, name: 'new'}; return renderNew(); }
    if (what === 'back' || what === 'reload') { view = what === 'reload' ? view : {...view, name: 'list', topicId: ''}; return render(root); }
    if (what === 'open') { view = {...view, name: 'topic', topicId: control.dataset.id}; return renderTopic(control.dataset.id); }
    if (what === 'reports') { view = {...view, name: 'reports'}; return renderReports(); }
    if (what === 'rename') return renderCharter(profile?.name || '');
    try {
      if (what === 'report') {
        const reason = globalThis.prompt?.('Pourquoi signalez-vous ce message ? (500 caractères au plus)');
        if (!reason) return;
        await db().collection('forumReports').add(reportDoc({path: control.dataset.path, reason}, {uid: user().uid, now: now()}));
        toast('Signalement envoyé aux modérateurs. Merci.', 'success');
      } else if (what === 'hide') {
        await db().doc(control.dataset.path).update({hidden: control.dataset.value === '1'});
        toast(control.dataset.value === '1' ? 'Message masqué.' : 'Message réaffiché.', 'success');
        await render(root);
      } else if (what === 'delete') {
        if (!confirmAction('Supprimer définitivement ce message ?')) return;
        await db().doc(control.dataset.path).delete();
        toast('Message supprimé.', 'success');
        if (!control.dataset.path.includes('/replies/')) view = {...view, name: 'list', topicId: ''};
        await render(root);
      } else if (what === 'close-report') {
        await db().collection('forumReports').doc(control.dataset.id).delete();
        await renderReports();
      }
    } catch (error) { toast(forumError(error), 'error'); }
  }

  return {render, submit, act, reset: () => { view = {name: 'list', category: '', topicId: ''}; moderator = null; }};
}

/** Message lisible d'une erreur Firestore. */
export function forumError(error) {
  const code = String(error?.code || '');
  if (code.includes('permission-denied')) return 'Action refusée par le forum (droits, message non conforme ou message trop rapproché du précédent : patientez 30 s).';
  if (code.includes('unavailable') || globalThis.navigator?.onLine === false) return 'Forum injoignable : vérifiez votre connexion.';
  if (code.includes('failed-precondition')) return 'Le forum se met en place (index en cours de création). Réessayez dans quelques minutes.';
  return error?.message || 'Erreur inconnue.';
}
