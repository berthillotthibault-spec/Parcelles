// Connexion au compte cloud (10.53, phase 5) : écran « Se connecter » (clé d'accès, Google, Apple masqué, e-mail,
// mot de passe oublié) et « Connexion et sécurité » (moyens liés, clés d'accès de ce compte). Chargé avec account-ui.js,
// qui garde le parcours (cloud désactivé → connexion → exploitation → équipe). Logique des clés : passkeys.js.
import {escapeHtml, localDateTime} from './utils.js';
import {icon} from './ui.js';
import {validateForm} from './form-chips-ui.js';
import {authenticatorLabel, defaultKeyName, deletePasskey, deviceKeyUid, fetchLoginOptions, fetchRegisterOptions, forgetDeviceKey,
  listPasskeys, passkeyCancelled, passkeyEndpoint, passkeySupported, passkeyToken, registerPasskey, rememberDeviceKey} from './passkeys.js';
import {authErrorMessage, completeEmailLink, idToken, isEmailLink, linkProvider, passwordChecks, passwordValid, providers, resetPassword,
  sendSignInLink, signInWithProvider, signInWithToken} from './sync-auth.js';

// Logos des fournisseurs (couleurs de marque imposées par leurs chartes, hors jetons du thème).
const GOOGLE_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">'
  + '<path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7'
  + 'C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>'
  + '<path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>'
  + '<path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>'
  + '<path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const APPLE_LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9'
  + '-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.3-.1 1.7-.8 3.3-.8'
  + ' 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.3 3-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.4-.9-2.4-4.1zM13.9 5c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1'
  + ' 1.2.1 2.3-.6 3.1-1.5z"/></svg>';
const MICROSOFT_LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F25022" d="M2 2h9.5v9.5H2z"/>'
  + '<path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/></svg>';
export const appleEnabled = () => globalThis.PARCELLES_AUTH_APPLE === true;
export const microsoftEnabled = () => globalThis.PARCELLES_AUTH_MICROSOFT === true;
const PROVIDER_LABELS = {password: 'E-mail et mot de passe', emailLink: 'Lien par e-mail', 'google.com': 'Google', 'microsoft.com': 'Microsoft',
  'apple.com': 'Apple'};
const LINKABLE = [['google', 'Google', () => true], ['microsoft', 'Microsoft', microsoftEnabled], ['apple', 'Apple', appleEnabled]];
// Adresse sans les paramètres du lien de connexion (rechargement, partage, historique).
const cleanUrl = () => { try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* adresse figée */ } };
const ruleList = value => passwordChecks(value).map(c => `<li class="${c.ok ? 'ok' : ''}" data-rule="${c.id}">`
  + `<span class="pw-dot" aria-hidden="true"></span><span>${c.label}</span>`
  + `<span class="sr-only">${c.ok ? ' : respectée' : ' : manquante'}</span></li>`).join('');
const provider = (id, logo, text) => `<button type="button" class="button auth-provider" id="${id}">${logo}<span>${text}</span></button>`;

export function createAccountAuthUI(ctx, {refresh, back}) {
  const {$, $$} = ctx;
  // Erreur de connexion : une annulation (fenêtre fermée, Face ID refusé) n'est pas signalée comme une faute.
  const authFailed = error => {
    if (error?.cancelled || passkeyCancelled(error) || /annulée/.test(error?.message || '')) return;
    ctx.toast(error?.code ? authErrorMessage(error) : error.message, 'error');
  };
  const signedIn = async (sync, run) => {
    try { await run(); } catch (error) { authFailed(error); return; }
    refresh();
    offerPasskey(sync);
  };

  // Après une connexion par e-mail ou Google : proposer Face ID pour la prochaine fois (une fois par compte et appareil).
  async function offerPasskey(sync) {
    if (!sync.user || !passkeyEndpoint() || deviceKeyUid() === sync.user.uid || !await passkeySupported()) return;
    const asked = `parcelles:passkey-offered:${sync.user.uid}`;
    if (ctx.readLocalText(asked)) return;
    try { localStorage.setItem(asked, '1'); } catch { /* stockage bloqué */ }
    let options = null;
    try { options = await fetchRegisterOptions({idToken: await idToken(sync)}); } catch { return; }
    ctx.toast(`Connecté. Activer ${authenticatorLabel()} pour la prochaine connexion ?`, 'success',
      {label: 'Activer', run: () => addPasskey(sync, options)}, {persist: true});
  }
  async function addPasskey(sync, options) {
    try {
      await registerPasskey({idToken: await idToken(sync), name: defaultKeyName(), options});
      rememberDeviceKey(sync.user.uid);
      ctx.toast(`${authenticatorLabel()} activé : utilisez-le à la prochaine connexion.`, 'success');
      return true;
    } catch (error) { authFailed(error); return false; }
  }

  function signIn(sync) {
    const body = ['<div class="auth-providers">',
      provider('auth-passkey', icon('lock', {size: 18}), `Se connecter avec ${authenticatorLabel()}`).replace('>', ' hidden>'),
      provider('auth-google', GOOGLE_LOGO, 'Continuer avec Google'),
      microsoftEnabled() ? provider('auth-microsoft', MICROSOFT_LOGO, 'Continuer avec Microsoft') : '',
      appleEnabled() ? provider('auth-apple', APPLE_LOGO, 'Continuer avec Apple') : '',
      '</div><div class="auth-divider" role="separator"><span>ou avec votre e-mail</span></div><form id="cloud-auth-form" class="form-grid">',
      '<label class="span-2">E-mail<input name="email" type="email" autocomplete="username email" required></label>',
      '<label class="span-2">Mot de passe<input name="password" type="password" autocomplete="current-password" minlength="8" required></label>',
      '<div class="span-2 pw-rules" id="pw-rules" hidden><p>Pour créer un compte, le mot de passe contient :</p>',
      `<ul aria-live="polite">${ruleList('')}</ul><p class="form-error" id="pw-error" hidden></p></div>`,
      '<p class="span-2 auth-forgot"><button type="button" class="text-button" id="auth-link">Recevoir un lien par e-mail</button>',
      '<button type="button" class="text-button" id="auth-forgot">Mot de passe oublié ?</button></p></form>',
      '<div class="auth-link-sent" id="auth-link-sent" hidden><p id="auth-link-note"></p>',
      '<div class="form-grid"><label class="span-2">Lien reçu',
      '<input id="auth-link-input" type="url" inputmode="url" autocomplete="off" placeholder="https://…"></label></div>',
      '<button type="button" class="button secondary" id="auth-link-go">Se connecter avec ce lien</button></div>',
      sync.redirectError ? `<div class="notice warning">${escapeHtml(sync.redirectError)}</div>` : '',
      '<p class="muted auth-legal">Un compte sert seulement à synchroniser vos appareils et à travailler en équipe. ',
      'En créant un compte, vous acceptez les <a href="./cgu.html" target="_blank" rel="noopener">conditions d’utilisation</a> et la ',
      '<a href="./confidentialite.html" target="_blank" rel="noopener">politique de confidentialité</a>.</p>'].join('');
    sync.redirectError = '';
    ctx.modal('Se connecter', 'Retrouvez vos données sur tous vos appareils.', body,
      '<button class="button secondary" id="cloud-signup">Créer un compte</button><button class="button primary" id="cloud-login">Se connecter</button>',
      'small');
    const form = $('#cloud-auth-form');
    const password = form.querySelector('[name=password]'), rules = $('#pw-rules'), pwError = $('#pw-error');
    const showRules = () => {
      rules.hidden = false;
      for (const c of passwordChecks(password.value)) {
        const li = rules.querySelector(`[data-rule="${c.id}"]`);
        li.classList.toggle('ok', c.ok); li.querySelector('.sr-only').textContent = c.ok ? ' : respectée' : ' : manquante';
      }
    };
    password.addEventListener('input', () => { showRules(); if (passwordValid(password.value)) pwError.hidden = true; });
    password.addEventListener('focus', () => { if (password.value) showRules(); });
    const auth = async mode => {
      if (mode === 'signup' && !passwordValid(password.value)) {
        // Texte posé à l'affichage : la saisie vide les .form-error du formulaire (validation commune).
        showRules(); pwError.textContent = 'Le mot de passe ne remplit pas toutes les conditions.'; pwError.hidden = false; password.focus(); return;
      }
      if (!validateForm(form)) return;
      const v = Object.fromEntries(new FormData(form));
      await signedIn(sync, () => (mode === 'signup' ? sync.signUp(v.email, v.password) : sync.signIn(v.email, v.password)));
      if (mode === 'signup' && sync.user && sync.verificationSent) ctx.toast('Compte créé : confirmez l’adresse avec le lien reçu par e-mail.', 'success');
    };
    form.onsubmit = event => { event.preventDefault(); auth('login'); };
    $('#cloud-login').onclick = () => auth('login');
    $('#cloud-signup').onclick = () => { password.autocomplete = 'new-password'; auth('signup'); };
    $('#auth-google').onclick = () => signedIn(sync, () => signInWithProvider(sync, 'google'));
    for (const kind of ['microsoft', 'apple']) {
      const button = $(`#auth-${kind}`);
      if (button) button.onclick = () => signedIn(sync, () => signInWithProvider(sync, kind));
    }
    // Lien par e-mail : sans mot de passe. Sur l'appli installée d'un iPhone, le lien s'ouvre dans Safari (stockage séparé) :
    // on peut alors le copier et le coller ici.
    $('#auth-link').onclick = async () => {
      const email = form.querySelector('[name=email]');
      if (!email.value.trim() || !email.checkValidity()) {
        email.focus(); ctx.toast('Saisissez votre adresse e-mail, puis « Recevoir un lien par e-mail ».', 'info'); return;
      }
      try { await sendSignInLink(sync, email.value); } catch (error) { authFailed(error); return; }
      $('#auth-link-note').textContent = `Lien envoyé à ${email.value.trim()}. Ouvrez-le sur cet appareil : la connexion se fait toute seule. `
        + 'Si l’appli est installée sur l’écran d’accueil, appuyez longuement sur le lien dans l’e-mail, copiez-le et collez-le ici.';
      $('#auth-link-sent').hidden = false;
      $('#auth-link-sent').scrollIntoView({block: 'nearest'});
    };
    $('#auth-link-go').onclick = () => {
      const href = $('#auth-link-input').value.trim();
      if (!isEmailLink(href)) { ctx.toast('Collez le lien complet reçu par e-mail (il commence par https://).', 'error'); return; }
      finishEmailLink(sync, href, form.querySelector('[name=email]').value);
    };
    $('#auth-forgot').onclick = async () => {
      const email = form.querySelector('[name=email]');
      if (!email.value.trim() || !email.checkValidity()) {
        email.focus(); ctx.toast('Saisissez votre adresse e-mail, puis « Mot de passe oublié ? ».', 'info'); return;
      }
      try {
        await resetPassword(sync, email.value);
        ctx.toast('Si un compte existe pour cette adresse, un lien pour choisir un nouveau mot de passe vient d’être envoyé.', 'success');
      } catch (error) { ctx.toast(error.message, 'error'); }
    };
    // Face ID : bouton montré seulement si le serveur est configuré et l'appareil compatible ; défi préparé d'avance
    // (Safari veut l'appel WebAuthn dans le geste, sans attente réseau).
    let options = null;
    const passkey = $('#auth-passkey');
    passkey.onclick = () => signedIn(sync, async () => {
      const token = await passkeyToken({options});
      options = null;
      await signInWithToken(sync, token);
    });
    if (passkeyEndpoint()) passkeySupported().then(async ok => {
      if (!ok || !passkey.isConnected) return;
      passkey.hidden = false;
      if (deviceKeyUid()) passkey.classList.add('primary');
      options = await fetchLoginOptions().catch(() => null);
    });
  }

  // Retour du lien par e-mail (adresse de l'appli ou lien collé). Adresse inconnue sur cet appareil : on la demande.
  async function finishEmailLink(sync, href, email = '') {
    let result;
    try { result = await completeEmailLink(sync, href, email); } catch (error) { authFailed(error); return; }
    if (!result?.needEmail) { refresh(); offerPasskey(sync); return; }
    ctx.modal('Confirmer votre adresse', 'Le lien a été ouvert sur un autre appareil que celui qui l’a demandé.',
      '<form id="auth-link-email" class="form-grid"><label class="span-2">Adresse qui a reçu le lien'
      + '<input name="email" type="email" autocomplete="username email" required></label></form>',
      '<button class="button secondary" data-action="close-modal">Annuler</button><button class="button primary" id="auth-link-confirm">Se connecter</button>',
      'small');
    $('#auth-link-confirm').onclick = () => {
      const field = $('#auth-link-email [name=email]');
      if (!field.checkValidity()) { field.reportValidity?.(); return; }
      finishEmailLink(sync, href, field.value);
    };
  }
  async function completeLinkFromUrl(sync) {
    const href = location.href;
    cleanUrl();
    if (!isEmailLink(href)) return;
    await finishEmailLink(sync, href);
  }

  function keyRow(k) {
    const used = k.lastUsedAt ? `utilisée le ${localDateTime(k.lastUsedAt)}` : 'jamais utilisée';
    return `<div class="list-row"><div><strong>${escapeHtml(k.name || 'Appareil')}</strong>`
      + `<small>Ajoutée le ${k.createdAt ? localDateTime(k.createdAt) : '—'} · ${used}</small></div>`
      + `<button class="icon-button" data-delete-passkey="${escapeHtml(k.id)}" aria-label="Supprimer la clé ${escapeHtml(k.name || '')}">`
      + `${icon('trash', {size: 18})}</button></div>`;
  }

  // Connexion et sécurité : moyens de connexion liés, clés d'accès (Face ID…) de ce compte.
  async function openSecurity(sync) {
    const label = authenticatorLabel(), endpoint = passkeyEndpoint(), supported = endpoint && await passkeySupported();
    const linked = providers(sync);
    let keys = [], keysError = '', options = null;
    if (endpoint) {
      try {
        const token = await idToken(sync);
        [keys, options] = await Promise.all([listPasskeys({idToken: token}), supported ? fetchRegisterOptions({idToken: token}).catch(() => null) : null]);
      } catch (error) { keysError = error.message; }
    }
    const providerRows = linked.map(id => `<div class="list-row"><div><strong>${escapeHtml(PROVIDER_LABELS[id] || id)}</strong>`
      + `<small>${escapeHtml(sync.user.email || '')}</small></div><span class="status-badge">Lié</span></div>`).join('')
      || '<div class="empty-state">Connexion par clé d’accès uniquement.</div>';
    const linkButtons = LINKABLE.filter(([kind, , on]) => on() && !linked.includes(`${kind}.com`))
      .map(([kind, name]) => `<button class="small-button" data-link-provider="${kind}">Lier ${name}</button>`).join('');
    const keyList = keysError ? `<div class="notice warning">${escapeHtml(keysError)}</div>`
      : `<div class="stack-list">${keys.length ? keys.map(keyRow).join('') : '<div class="empty-state">Aucune clé d’accès pour ce compte.</div>'}</div>`;
    const addButton = supported
      ? `<button class="button secondary" id="add-passkey">${icon('plus', {size: 18})} Activer ${escapeHtml(label)} sur cet appareil</button>`
      : '<p class="form-note">Cet appareil ou ce navigateur ne propose pas de clé d’accès.</p>';
    const passkeyPart = endpoint ? keyList + addButton
      : '<p class="form-note">La connexion par Face ID ou empreinte sera disponible quand le serveur des clés d’accès sera branché.</p>';
    const body = [`<h3>Moyens de connexion</h3><div class="stack-list">${providerRows}</div>`,
      linkButtons ? `<div class="button-row">${linkButtons}</div>` : '',
      `<h3>Clés d’accès</h3><p class="form-note">Une clé d’accès remplace le mot de passe : ${escapeHtml(label)} la déverrouille, `,
      'et elle ne quitte jamais l’appareil (ou votre trousseau). Le serveur ne garde que sa partie publique.</p>', passkeyPart].join('');
    ctx.modal('Connexion et sécurité', escapeHtml(sync.user.email || 'Compte Parcelles'), body,
      '<button class="button secondary" id="security-back">Retour</button><button class="button secondary" data-action="close-modal">Fermer</button>', 'small');
    $('#security-back').onclick = () => back();
    const add = $('#add-passkey');
    if (add) add.onclick = async () => { if (await addPasskey(sync, options)) openSecurity(sync); };
    $$('[data-link-provider]').forEach(b => b.onclick = async () => {
      try { await linkProvider(sync, b.dataset.linkProvider); ctx.toast('Moyen de connexion lié.', 'success'); openSecurity(sync); }
      catch (error) { authFailed(error); }
    });
    // Deux appuis : le premier arme le bouton (« Supprimer ? »), le second supprime.
    $$('[data-delete-passkey]').forEach(b => b.onclick = async () => {
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1'; b.classList.add('danger'); b.textContent = 'Supprimer ?';
        b.setAttribute('aria-label', 'Confirmer la suppression : l’appareil ne pourra plus se connecter avec cette clé');
        setTimeout(() => {
          if (b.isConnected && b.dataset.armed === '1') { b.dataset.armed = ''; b.classList.remove('danger'); b.innerHTML = icon('trash', {size: 18}); }
        }, 4000);
        return;
      }
      try {
        await deletePasskey({idToken: await idToken(sync), id: b.dataset.deletePasskey});
        if (deviceKeyUid() === sync.user.uid && keys.length <= 1) forgetDeviceKey();
        ctx.toast('Clé d’accès supprimée. Pensez à la retirer aussi des mots de passe de l’appareil.', 'success'); openSecurity(sync);
      } catch (error) { ctx.toast(error.message, 'error'); }
    });
  }

  return {signIn, openSecurity, completeLinkFromUrl};
}
