// Phase 3 : centre d'aide (Réglages › Aide, « Toute l'aide » des « ? »). Chargé à la demande (lazy-modules.js).
// Recherche dans les guides et la FAQ, guides illustrés (capture réelle ou infographie), deux bulles fixes en bas :
// « Communauté » (forum de Marchés) et « Support » (message à l'équipe, Firestore supportMessages ; la réponse
// arrive par e-mail ou dans « Mes messages »). Tout texte passe par safe-html.js (échappement par défaut).
import {html, raw} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {icon} from './ui.js';
import {BUILD_ID} from './utils.js';
import {art} from './help-art.js';
import {HELP_CATEGORIES, GUIDES, searchHelp, guideById, SUPPORT_TOPICS, SUPPORT_REQUESTS, validateSupport, supportDoc, SUPPORT_STATUS} from './help-center.js';
import {cooldownLeft, relativeTime} from './forum.js';
import {demoReturnLabel} from './getting-started.js';

export function createHelpCenterUI({store, modal, toast, getSync, doc = globalThis.document} = {}) {
  let view = {name: 'home', guide: '', query: ''}, lastSentAt = 0;
  const sync = () => getSync?.() || null;
  const db = () => sync()?.db || null;
  const user = () => sync()?.user || null;
  const root = () => doc.querySelector('[data-hc-root]');
  const panel = () => doc.querySelector('[data-hc-panel]');
  const titleOf = () => (['support', 'mine', 'remote'].includes(view.name) ? 'Support' : 'Aide'); // le nom touché (10.64.0)
  const signedIn = () => Boolean(globalThis.firebase?.firestore && db() && user() && !sync()?.demoActive);

  function open(guideId = '') {
    const sheet = loadSheet('help-center.css');
    view = guideById(guideId) ? {name: 'guide', guide: guideId, query: ''} : {name: ['support', 'mine'].includes(guideId) ? guideId : 'home', guide: '', query: ''};
    sheet.finally(() => {
      modal(titleOf(), 'Guides, questions fréquentes, communauté et support.', String(html`<div class="hc" data-hc-root>
        <label class="hc-search">${raw(icon('search', {size: 18}))}<span class="sr-only">Rechercher dans l’aide</span>
          <input type="search" data-hc-search placeholder="Rechercher dans l’aide" autocomplete="off" enterkeyhint="search"></label>
        <div class="hc-panel" data-hc-panel aria-live="polite"></div>
        <div class="hc-bubbles" role="group" aria-label="Besoin d’un coup de main ?">
          <button type="button" class="hc-bubble" data-action="open-forum">${raw(icon('users', {size: 18}))}<span>Communauté</span></button>
          <button type="button" class="hc-bubble is-support" data-hc="support">${raw(icon('message', {size: 18}))}<span>Support</span></button>
        </div></div>`), '', 'page', {back: 'Retour'});
      bind();
      paint();
    });
  }

  function bind() {
    const r = root();
    if (!r) return;
    r.addEventListener('click', event => {
      const b = event.target.closest?.('[data-hc]');
      if (!b || !r.contains(b)) return;
      const what = b.dataset.hc;
      if (what === 'guide') view = {name: 'guide', guide: b.dataset.id, query: ''};
      else if (what === 'home') { view = {name: 'home', guide: '', query: ''}; const s = r.querySelector('[data-hc-search]'); if (s) s.value = ''; }
      else if (what === 'support') view = {name: 'support', guide: '', query: ''};
      else if (what === 'mine') view = {name: 'mine', guide: '', query: ''};
      else if (what === 'remote') view = {name: 'remote', guide: '', query: ''};
      else if (what === 'remote-grant' || what === 'remote-stop') { remoteAction(what, b); return; }
      else return;
      paint({focus: true});
    });
    r.querySelector('[data-hc-search]')?.addEventListener('input', event => {
      const q = event.target.value;
      view = q.trim() ? {name: 'results', guide: '', query: q} : {name: 'home', guide: '', query: ''};
      paint();
    });
    // 10.58.1 : le choix de la demande RGPD n'apparaît que pour le sujet « Mon compte ».
    r.addEventListener('change', event => {
      const form = event.target.closest?.('[data-hc-form="support"]');
      if (!form || event.target.name !== 'topic') return;
      const box = form.querySelector('[data-hc-request]');
      if (box) box.hidden = event.target.value !== 'compte';
    });
    r.addEventListener('submit', event => {
      if (event.target.matches?.('[data-hc-form="followup"]')) { event.preventDefault(); sendFollowUp(event.target); return; }
      if (!event.target.matches?.('[data-hc-form="support"]')) return;
      event.preventDefault();
      sendSupport(event.target);
    });
  }

  function paint({focus = false} = {}) {
    const el = panel();
    if (!el) return;
    const content = view.name === 'guide' ? guideHtml(guideById(view.guide))
      : view.name === 'results' ? resultsHtml(searchHelp(view.query))
        : view.name === 'support' ? supportHtml()
          : view.name === 'mine' ? html`<p class="hc-empty" role="status">Chargement de vos messages…</p>`
            : view.name === 'remote' ? html`<p class="hc-empty" role="status">Chargement…</p>`
            : homeHtml();
    el.innerHTML = String(content);
    const title = doc.getElementById?.('modal-title');
    if (title) title.textContent = titleOf();
    // Capture absente (hors connexion avant la première ouverture) : la figure disparaît, l'infographie reste.
    el.querySelectorAll('img[data-hc-capture]').forEach(img => img.addEventListener('error', () => img.closest('figure')?.remove(), {once: true}));
    if (view.name === 'mine') paintMine(el);
    if (view.name === 'remote') paintRemote(el);
    if (focus) { el.closest('.modal-body')?.scrollTo?.({top: 0}); el.querySelector('h3, h4, [data-hc-focus]')?.focus?.({preventScroll: true}); }
  }

  const guideCard = g => html`<li><button type="button" class="hc-card" data-hc="guide" data-id="${g.id}">
    <strong>${g.title}</strong><span>${g.summary}</span><b aria-hidden="true">›</b></button></li>`;

  function homeHtml() {
    return html`<section class="hc-hero"><div class="hc-hero-art">${raw(art('entraide'))}</div>
        <div><h3 tabindex="-1">Comment pouvons-nous aider ?</h3><p>Cherchez ci-dessus, parcourez les guides ou revoyez la présentation de Parcelles.</p>
        <button type="button" class="button secondary" data-action="open-discovery">Revoir la Découverte</button></div></section>
      ${HELP_CATEGORIES.map(c => html`<section class="hc-section" aria-labelledby="hc-cat-${c.id}"><h4 id="hc-cat-${c.id}">${c.label}</h4>
        <ul class="hc-cards">${GUIDES.filter(g => g.cat === c.id).map(guideCard)}</ul></section>`)}
      <section class="hc-section" aria-labelledby="hc-faq"><h4 id="hc-faq">Questions fréquentes</h4>${faqHtml(searchHelp('').faq)}</section>
      <section class="hc-section hc-more"><h4>Aller plus loin</h4><div class="hc-actions">
        ${store?.isDemo ? html`<button type="button" class="button secondary" data-action="exit-demo">${demoReturnLabel(store.state.preferences)}</button>` : html`<button type="button" class="button secondary" data-action="open-demo">Explorer une ferme d’exemple</button>`}
        <button type="button" class="button secondary" data-action="open-whats-new">Nouveautés</button>
        <button type="button" class="button secondary" data-action="open-suggestions">Proposer une idée</button>
        <button type="button" class="button secondary" data-action="open-diagnostic">Santé de l’application</button></div>
        <p class="hc-note">Le bouton « ? » en haut d’une fenêtre explique l’écran ouvert.</p></section>`;
  }

  const faqHtml = list => html`${list.map(item => html`<details class="hc-faq"><summary>${item.q}</summary><p>${item.a}</p></details>`)}`;

  function resultsHtml(found) {
    const total = found.guides.length + found.faq.length;
    if (!total) return html`<div class="hc-empty"><p tabindex="-1" data-hc-focus><strong>Rien trouvé pour « ${view.query.trim()} ».</strong></p>
      <p>Essayez un autre mot, ou demandez directement :</p><div class="hc-actions">
      <button type="button" class="button secondary" data-action="open-forum">Demander à la communauté</button>
      <button type="button" class="button primary" data-hc="support">Écrire au support</button></div></div>`;
    return html`<h3 class="hc-count" role="status">${total} résultat${total > 1 ? 's' : ''}</h3>
      ${found.guides.length ? html`<ul class="hc-cards">${found.guides.map(guideCard)}</ul>` : ''}
      ${found.faq.length ? html`<h4>Questions fréquentes</h4>${faqHtml(found.faq)}` : ''}`;
  }

  function guideHtml(g) {
    if (!g) return homeHtml();
    const others = GUIDES.filter(x => x.cat === g.cat && x.id !== g.id);
    return html`<button type="button" class="hc-back" data-hc="home">‹ Toute l’aide</button>
      <article class="hc-guide" aria-labelledby="hc-guide-title"><h3 id="hc-guide-title" tabindex="-1">${g.title}</h3><p class="hc-lead">${g.summary}</p>
        <div class="hc-media${g.capture && g.art ? ' has-both' : ''}">
          ${g.art ? html`<figure class="hc-figure is-art">${raw(art(g.art))}</figure>` : ''}
          ${g.capture ? html`<figure class="hc-figure is-capture"><img src="./${g.capture}" alt="Capture d’écran : ${g.title} (ferme d’exemple)" width="508" height="1100" loading="lazy" decoding="async" data-hc-capture>
            <figcaption>Ferme d’exemple</figcaption></figure>` : ''}
        </div>
        <ol class="hc-steps">${g.steps.map(step => html`<li>${step}</li>`)}</ol>
        ${g.action ? html`<button type="button" class="button primary hc-do" data-action="${g.action[1]}">${g.action[0]}</button>` : ''}
      </article>
      ${others.length ? html`<section class="hc-section"><h4>Dans le même thème</h4><ul class="hc-cards">${others.map(guideCard)}</ul></section>` : ''}
      <p class="hc-note">Pas la réponse attendue ? <button type="button" class="text-button" data-hc="support">Écrire au support</button></p>`;
  }

  // ——— Support ———
  function supportHtml() {
    const head = html`<button type="button" class="hc-back" data-hc="home">‹ Toute l’aide</button><h3 tabindex="-1">Écrire au support</h3>`;
    if (!signedIn()) return html`${head}<div class="hc-empty"><p>Le support répond aux comptes connectés : votre message est relié à votre compte pour vous répondre.</p>
      <div class="hc-actions"><button type="button" class="button primary" data-action="open-account">Me connecter</button>
      <button type="button" class="button secondary" data-action="open-forum">Demander à la communauté</button></div>
      <p class="hc-note">Un souci de fonctionnement ? « Santé de l’application » vérifie l’essentiel sur ce téléphone.</p>
      <button type="button" class="button secondary" data-action="open-diagnostic">Santé de l’application</button></div>`;
    const email = user()?.email || '';
    return html`${head}<form class="hc-form" data-hc-form="support" novalidate>
      <fieldset class="hc-topics"><legend>C’est à propos de…</legend>${SUPPORT_TOPICS.map((t, i) => html`<label class="hc-topic"><input type="radio" name="topic" value="${t.id}"${i === 0 ? raw(' checked') : ''}><span>${t.label}</span></label>`)}</fieldset>
      <fieldset class="hc-topics" data-hc-request hidden><legend>Votre demande porte sur…</legend>${SUPPORT_REQUESTS.map((r, i) => html`<label class="hc-topic"><input type="radio" name="request" value="${r.id}"${i === 0 ? raw(' checked') : ''}><span>${r.label}</span></label>`)}
        <p class="hc-note">Une demande de copie ou de suppression est traitée sous un mois au plus. Pour une copie immédiate : Plus › Mes données › Exporter.</p></fieldset>
      <label>Votre message<textarea name="body" rows="6" maxlength="4000" required placeholder="Ce que vous faisiez, ce qui s’est passé, ce que vous attendiez."></textarea></label>
      <label>Adresse pour vous répondre <small>(facultatif)</small><input type="email" name="contactEmail" maxlength="120" autocomplete="email" value="${email}"></label>
      <p class="hc-note">Envoyé avec : la version de l’application (${BUILD_ID}) et le type d’appareil. Pas vos données d’exploitation.</p>
      <p class="form-error" hidden></p>
      <div class="hc-actions"><button type="button" class="button secondary" data-hc="mine">Mes messages</button><button type="submit" class="button primary">Envoyer</button></div></form>
      <p class="hc-note">Le support doit voir vos données pour vous dépanner ? <button type="button" class="text-button" data-hc="remote">Aide à distance</button></p>`;
  }

  const deviceLabel = () => {
    const ua = String(globalThis.navigator?.userAgent || '');
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'autre';
    const standalone = globalThis.matchMedia?.('(display-mode: standalone)')?.matches ? 'installée' : 'navigateur';
    return `${os} · ${standalone} · ${globalThis.innerWidth || '?'}×${globalThis.innerHeight || '?'}`;
  };

  async function sendSupport(form) {
    const err = form.querySelector('.form-error'), show = m => { if (err) { err.textContent = m; err.hidden = !m; } };
    const button = form.querySelector('[type="submit"]');
    const check = validateSupport(Object.fromEntries(new FormData(form)));
    if (!check.ok) return show(check.errors.join(' '));
    const wait = cooldownLeft(lastSentAt);
    if (wait) return show(`Patientez encore ${wait} s avant un nouveau message.`);
    if (!signedIn()) return show('Connectez-vous pour écrire au support.');
    show('');
    if (button) button.disabled = true;
    try {
      const now = globalThis.firebase.firestore.FieldValue.serverTimestamp();
      // Même délai anti-spam que le forum (firestore.rules : forumThrottle dans le même lot).
      const batch = db().batch();
      batch.set(db().doc(`forumThrottle/${user().uid}`), {lastPostAt: now});
      const ref = db().collection('supportMessages').doc();
      batch.set(ref, supportDoc(check.value, {uid: user().uid, now, appVersion: BUILD_ID, device: deviceLabel()}));
      await batch.commit();
      lastSentAt = Date.now();
      toast('Message envoyé au support. Merci !', 'success');
      // 10.57.1 : réponse signalée au prochain lancement ; le gérant est prévenu par le Worker (relit le message).
      import('./account-presence.js').then(m => m.markSupportAwaiting(user().uid)).catch(() => {});
      const endpoint = String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
      if (endpoint) fetch(`${endpoint}/push/support`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({messageId: ref.id})}).catch(() => {});
      view = {name: 'mine', guide: '', query: ''};
      paint({focus: true});
    } catch (error) {
      const code = String(error?.code || '');
      show(code.includes('permission-denied') ? 'Envoi refusé : patientez 30 s après un message du forum, puis réessayez.'
        : code.includes('unavailable') || globalThis.navigator?.onLine === false ? 'Pas de réseau : votre message n’est pas parti. Réessayez une fois connecté.'
          : error?.message || 'Envoi impossible.');
      if (button) button.disabled = false;
    }
  }

  // 10.57.2 : relance dans la conversation ; le message repasse « Nouveau » (même délai anti-spam que le forum).
  async function sendFollowUp(form) {
    const err = form.querySelector('.form-error'), show = m => { if (err) { err.textContent = m; err.hidden = !m; } };
    const body = String(form.body.value || '').trim(), button = form.querySelector('[type="submit"]');
    if (!body) return show('Écrivez votre réponse.');
    if (body.length > 4000) return show('Réponse trop longue (4000 caractères au plus).');
    const wait = cooldownLeft(lastSentAt);
    if (wait) return show(`Patientez encore ${wait} s avant un nouveau message.`);
    if (!signedIn()) return show('Connectez-vous pour répondre.');
    show('');
    if (button) button.disabled = true;
    try {
      const now = globalThis.firebase.firestore.FieldValue.serverTimestamp(), uid = user().uid;
      const ref = db().collection('supportMessages').doc(form.dataset.id), entry = ref.collection('thread').doc();
      const batch = db().batch();
      batch.set(db().doc(`forumThrottle/${uid}`), {lastPostAt: now});
      batch.set(entry, {by: 'user', uid, body, createdAt: now});
      batch.update(ref, {status: 'nouveau', followUpAt: now});
      await batch.commit();
      lastSentAt = Date.now();
      import('./account-presence.js').then(m => m.markSupportAwaiting(uid)).catch(() => {});
      const endpoint = String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
      if (endpoint) fetch(`${endpoint}/push/support`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({messageId: ref.id, entryId: entry.id})}).catch(() => {});
      toast('Réponse envoyée au support.', 'success');
      paint({focus: true});
    } catch (error) {
      show(String(error?.code || '').includes('permission-denied') ? 'Envoi refusé : patientez 30 s après un autre message, puis réessayez.' : error?.message || 'Envoi impossible.');
      if (button) button.disabled = false;
    }
  }

  // 10.58.2 : aide à distance, avec votre accord, 24 h au plus (support-access-ui.js).
  async function paintRemote(el) {
    const head = html`<button type="button" class="hc-back" data-hc="support">‹ Écrire au support</button><h3 tabindex="-1">Aide à distance</h3>`;
    const m = await import('./support-access-ui.js');
    const {untilLabel} = await import('./support-access.js');
    const check = m.eligibility(sync()), g = m.currentGrant();
    const content = g ? html`${head}<div class="hc-empty"><p><strong>Le support a accès à vos données ${untilLabel(g.expiresAt)}.</strong></p>
        <p>Il peut consulter et corriger les fiches de cette exploitation${g.copy ? ' (copie envoyée)' : ''}, et lancer une synchronisation ou un rechargement de l’appli. Chaque action est notée dans son journal.</p>
        <div class="hc-actions"><button type="button" class="button primary" data-hc="remote-stop">Arrêter l’accès maintenant</button></div></div>`
      : !check.ok ? html`${head}<div class="hc-empty"><p>${check.reason}</p></div>`
        : html`${head}<div class="hc-empty"><p>Pour vous dépanner, l’équipe peut avoir besoin de voir vos données. Avec votre accord, et pendant <strong>24 heures au plus</strong>, elle pourra :</p>
          <ul><li>consulter les fiches de cette exploitation et corriger une erreur (chaque correction arrive par la synchronisation habituelle) ;</li>
            <li>lancer une synchronisation, renvoyer le diagnostic de l’appli, la recharger ou nettoyer son cache.</li></ul>
          <p>Vous pouvez arrêter l’accès à tout moment ici ; il s’arrête seul au bout de 24 heures. Le diagnostic envoyé contient la version, l’appareil, l’espace utilisé et les dernières erreurs, pas vos données.</p>
          ${check.cloud ? '' : html`<label class="hc-check"><input type="checkbox" name="copy" checked> Envoyer une copie de mes données (cette exploitation est seulement sur cet appareil : sans copie, l’équipe ne voit que le diagnostic)</label>`}
          <p class="form-error" hidden></p>
          <div class="hc-actions"><button type="button" class="button primary" data-hc="remote-grant">Laisser le support m’aider pendant 24 h</button></div></div>`;
    el.innerHTML = String(content);
    el.querySelector('h3')?.focus?.({preventScroll: true});
  }
  async function remoteAction(what, button) {
    const el = panel(), m = await import('./support-access-ui.js'), err = el?.querySelector('.form-error');
    button.disabled = true;
    try {
      if (what === 'remote-stop') await m.stop({sync: sync(), toast});
      else {
        const done = await m.grant({sync: sync(), state: () => store.state || store.snapshot(), store, toast, copy: Boolean(el?.querySelector('[name="copy"]')?.checked)});
        toast(done.copyFailed ? 'Accès ouvert pour 24 heures, mais la copie de vos données n’a pas pu partir : le support ne voit que le diagnostic.' : 'Accès ouvert au support pour 24 heures.', done.copyFailed ? 'info' : 'success');
      }
      paint({focus: true});
    } catch (error) {
      if (err) { err.textContent = String(error?.code || '').includes('permission-denied') ? 'Accès refusé : réessayez après la mise à jour de l’appli.' : error?.message || 'Opération impossible.'; err.hidden = false; }
      button.disabled = false;
    }
  }

  async function paintMine(el) {
    const head = html`<button type="button" class="hc-back" data-hc="support">‹ Écrire au support</button><h3 tabindex="-1">Mes messages</h3>`;
    if (!signedIn()) { el.innerHTML = String(html`${head}<p class="hc-empty">Connectez-vous pour retrouver vos messages.</p>`); return; }
    try {
      const snap = await db().collection('supportMessages').where('uid', '==', user().uid).limit(50).get();
      const list = snap.docs.map(d => ({id: d.id, ...d.data()}))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      const topic = id => SUPPORT_TOPICS.find(t => t.id === id)?.label || 'Message';
      // 10.57.2 : conversation (thread/), lue seulement pour les messages qui ont déjà un échange.
      const threads = new Map(await Promise.all(list.filter(m => m.repliedAt || m.followUpAt).map(async m => {
        const t = await db().collection('supportMessages').doc(m.id).collection('thread').get().catch(() => ({docs: []}));
        const entries = t.docs.map(d => d.data()).sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        if (m.reply && !entries.some(e => e.by === 'admin')) entries.unshift({by: 'admin', body: m.reply, createdAt: m.repliedAt});
        return [m.id, entries];
      })));
      if (view.name !== 'mine' || !el.isConnected) return;
      import('./account-presence.js').then(mod => mod.markSupportSeen(user().uid, {pending: list.some(x => x.status !== 'resolu')})).catch(() => {});
      el.innerHTML = String(html`${head}${list.length ? html`<ul class="hc-mine">${list.map(m => html`<li class="hc-msg">
        <p class="hc-msg-head"><strong>${topic(m.topic)}</strong><em class="hc-status" data-status="${m.status}">${SUPPORT_STATUS[m.status] || m.status}</em></p>
        <p class="hc-msg-body">${m.body}</p><p class="hc-note">${relativeTime(m.createdAt)}</p>
        ${(threads.get(m.id) || []).map(e => html`<div class="hc-reply${e.by === 'admin' ? '' : ' is-mine'}"><p class="hc-note"><strong>${e.by === 'admin' ? 'Réponse de l’équipe' : 'Vous'}</strong>${e.createdAt ? html` · ${relativeTime(e.createdAt)}` : ''}</p><p class="hc-msg-body">${e.body}</p></div>`)}
        ${m.reply ? html`<details class="hc-followup"><summary>Répondre</summary><form data-hc-form="followup" data-id="${m.id}" novalidate>
          <label><span class="sr-only">Votre réponse</span><textarea name="body" rows="3" maxlength="4000" required placeholder="Votre réponse à l’équipe"></textarea></label>
          <p class="form-error" hidden></p><button type="submit" class="primary">Envoyer</button></form></details>` : ''}</li>`)}</ul>`
        : html`<p class="hc-empty">Aucun message envoyé pour l’instant.</p>`}
        <p class="hc-note">La réponse s’affiche ici, ou arrive à l’adresse indiquée dans le message.</p>`);
    } catch (error) {
      if (el.isConnected) el.innerHTML = String(html`${head}<p class="hc-empty">Messages indisponibles pour le moment (${error?.message || 'erreur'}).</p>`);
    }
  }

  return {open, openSupport: () => open('support')};
}
