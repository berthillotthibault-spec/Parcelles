// 10.44 : appli « Marchés », onglet Forum (chargé avec markets-ui.js). Firestore par le SDK compat déjà chargé par
// sync.js ; règles : firestore.rules (forum, forumReports, forumModerators). Réservé aux comptes connectés.
// Chaque message passe par forum.js (longueurs, rubrique, coordonnées détectées) avant envoi ; l'affichage échappe
// tout texte (safe-html.js) et garde les retours à la ligne par CSS (pre-wrap).
import {html, raw} from './safe-html.js';
import {FORUM_CATEGORIES, SUGGESTION_CATEGORY, SUGGESTION_STATUSES, CHARTER, CHARTER_VERSION, cooldownLeft, validateName, validatePost, topicDoc, replyDoc, reportDoc, categoryLabel, statusLabel, voteCount, sortSuggestions, relativeTime} from './forum.js';

const PAGE = 30;
const PROFILE_KEY = uid => `forum-profile:${uid}`;

// scope 'suggestions' (phase 3) : onglet Suggestions de Marchés, limité à la rubrique du même nom, avec soutiens et statut.
export function createForumUI({store, toast, getSync, confirmAction = message => globalThis.confirm(message), scope = 'forum'}) {
  const ideas = scope === 'suggestions';
  const allLabel = ideas ? '‹ Toutes les idées' : '‹ Tous les sujets';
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
      paint(html`<div class="mk-empty"><p><strong>${ideas ? 'Proposez vos idées pour améliorer Parcelles et soutenez celles des autres.' : 'Le forum réunit les agriculteurs qui utilisent Parcelles.'}</strong></p>
        <p>${ideas ? 'Les suggestions sont' : 'Il est'} réservé${ideas ? 'es' : ''} aux comptes connectés : créez un compte ou connectez-vous dans Compte et synchronisation.</p>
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
    paint(html`${current ? html`<button type="button" class="fo-link" data-fo="back">${allLabel}</button>` : ''}<form class="mk-card fo-charter" data-fo-form="charter" novalidate><h3>${current ? 'Changer de pseudo' : 'Charte du forum'}</h3>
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
      if (ideas || view.category) query = query.where('category', '==', ideas ? SUGGESTION_CATEGORY : view.category);
      const snap = await query.orderBy('lastReplyAt', 'desc').limit(ideas ? PAGE * 2 : PAGE).get();
      const topics = snap.docs.map(d => ({id: d.id, ...d.data()})).filter(t => ideas || t.category !== SUGGESTION_CATEGORY);
      if (ideas) return paintIdeas(sortSuggestions(topics), mod);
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

  // Liste des suggestions : soutiens à gauche, statut en pastille, idées closes en fin de liste.
  function paintIdeas(topics, mod) {
    paint(html`<div class="fo-head"><p class="fo-intro">Une idée pour améliorer Parcelles ? Proposez-la, soutenez celles des autres : les plus soutenues sont étudiées en premier.</p>
      <div class="fo-actions"><button type="button" class="button primary" data-fo="new">Proposer une idée</button><button type="button" class="button secondary" data-fo="rename">Changer de pseudo</button>
      ${mod ? html`<button type="button" class="button secondary" data-fo="reports">Signalements</button>` : ''}</div></div>
      <p class="mk-note">Vous êtes « ${profile.name} ».</p>
      ${topics.length ? html`<ul class="fo-list">${topics.map(t => html`<li><button type="button" class="fo-topic fo-idea${t.hidden ? ' is-hidden' : ''}" data-fo="open" data-id="${t.id}">
        <span class="fo-votes" aria-label="${voteCount(t)} soutien${voteCount(t) > 1 ? 's' : ''}"><b>${voteCount(t)}</b><small>soutien${voteCount(t) > 1 ? 's' : ''}</small></span>
        <span class="fo-idea-text"><strong>${t.title}</strong><span>${t.status ? html`<em class="fo-status" data-status="${t.status}">${statusLabel(t.status)}</em> · ` : ''}${t.authorName} · ${relativeTime(t.lastReplyAt)} · ${t.replyCount || 0} réponse${t.replyCount > 1 ? 's' : ''}${t.hidden ? ' · masqué' : ''}</span></span></button></li>`)}</ul>`
        : html`<p class="mk-empty">Aucune idée pour l’instant. Proposez la première !</p>`}`);
  }

  function renderNew() {
    if (ideas) {
      paint(html`<form class="mk-card fo-form" data-fo-form="topic" novalidate><h3>Proposer une idée</h3>
        <input type="hidden" name="category" value="${SUGGESTION_CATEGORY}">
        <label>Votre idée en une phrase<input name="title" maxlength="120" required placeholder="Ex. : rappeler les traitements la veille au soir"></label>
        <label>Expliquez le besoin<textarea name="body" rows="6" maxlength="4000" required placeholder="Ce que vous voulez faire, quand, et ce qui vous en empêche aujourd’hui."></textarea></label>
        <p class="mk-note">Une idée par message : elle sera plus facile à soutenir.</p><p class="form-error" hidden></p>
        <div class="fo-actions"><button type="button" class="button secondary" data-fo="back">Annuler</button><button type="submit" class="button primary">Proposer</button></div></form>`);
      return;
    }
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
      const voted = ideas ? (await ref.collection('votes').doc(user().uid).get().catch(() => null))?.exists === true : false;
      const ideaBar = !ideas ? '' : html`<div class="fo-idea-bar">
        <button type="button" class="button ${voted ? 'primary' : 'secondary'} fo-vote" data-fo="vote" data-id="${id}" data-value="${voted ? '0' : '1'}" aria-pressed="${voted}"${topic.hidden ? raw(' disabled') : ''}>${voted ? 'Je soutiens' : 'Soutenir'} · ${voteCount(topic)}</button>
        ${topic.status ? html`<em class="fo-status" data-status="${topic.status}">${statusLabel(topic.status)}</em>` : ''}
        ${mod ? html`<label class="fo-status-set">Statut<select data-fo-status data-id="${id}"><option value="">Aucun</option>${SUGGESTION_STATUSES.map(st => html`<option value="${st.id}"${topic.status === st.id ? raw(' selected') : ''}>${st.label}</option>`)}</select></label>` : ''}</div>`;
      const tools = (item, path) => html`<div class="fo-tools">
        <button type="button" class="fo-link" data-fo="report" data-path="${path}">Signaler</button>
        ${mod ? html`<button type="button" class="fo-link" data-fo="hide" data-path="${path}" data-value="${item.hidden ? '0' : '1'}">${item.hidden ? 'Réafficher' : 'Masquer'}</button>` : ''}
        ${(mod || (mine(item) && (path.includes('/replies/') || !topic.replyCount))) ? html`<button type="button" class="fo-link is-danger" data-fo="delete" data-path="${path}">Supprimer</button>` : ''}</div>`;
      paint(html`<button type="button" class="fo-link" data-fo="back">${allLabel}</button>
        <article class="mk-card fo-post${topic.hidden ? ' is-hidden' : ''}"><h3>${topic.title}</h3>
          <p class="mk-note">${categoryLabel(topic.category)} · ${topic.authorName} · ${relativeTime(topic.createdAt)}${topic.hidden ? ' · masqué' : ''}</p>
          <p class="fo-body">${topic.body}</p>${ideaBar}${tools(topic, `forum/${id}`)}</article>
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
      paint(html`<button type="button" class="fo-link" data-fo="back">${allLabel}</button><h3>Signalements (${reports.length})</h3>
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
        const batch=db().batch();
        batch.set(db().doc(`forumThrottle/${user().uid}`),{lastPostAt:now()});
        batch.set(db().collection('forumReports').doc(),reportDoc({path:control.dataset.path,reason},{uid:user().uid,now:now()}));
        await batch.commit();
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
      } else if (what === 'vote') {
        // Soutien et compteur dans le même lot (firestore.rules : le compteur suit l'existence du soutien).
        const topicRef = db().collection('forum').doc(control.dataset.id), on = control.dataset.value === '1';
        control.disabled = true;
        const batch = db().batch();
        if (on) batch.set(topicRef.collection('votes').doc(user().uid), {createdAt: now()});
        else batch.delete(topicRef.collection('votes').doc(user().uid));
        batch.update(topicRef, {votes: fs().FieldValue.increment(on ? 1 : -1)});
        await batch.commit();
        await renderTopic(control.dataset.id);
      } else if (what === 'close-report') {
        await db().collection('forumReports').doc(control.dataset.id).delete();
        await renderReports();
      }
    } catch (error) { toast(forumError(error), 'error'); }
  }

  // Statut d'une suggestion (modérateurs) : liste déroulante, enregistrée au changement.
  async function setStatus(select) {
    try {
      await db().collection('forum').doc(select.dataset.id).update({status: select.value || fs().FieldValue.delete()});
      toast(select.value ? `Statut : ${statusLabel(select.value)}.` : 'Statut retiré.', 'success');
      await renderTopic(select.dataset.id);
    } catch (error) { toast(forumError(error), 'error'); }
  }

  return {render, submit, act, setStatus, reset: () => { view = {name: 'list', category: '', topicId: ''}; moderator = null; }};
}

/** Message lisible d'une erreur Firestore. */
export function forumError(error) {
  const code = String(error?.code || '');
  if (code.includes('permission-denied')) return 'Action refusée par le forum (droits, message non conforme ou message trop rapproché du précédent : patientez 30 s).';
  if (code.includes('unavailable') || globalThis.navigator?.onLine === false) return 'Forum injoignable : vérifiez votre connexion.';
  if (code.includes('failed-precondition')) return 'Le forum se met en place (index en cours de création). Réessayez dans quelques minutes.';
  return error?.message || 'Erreur inconnue.';
}
