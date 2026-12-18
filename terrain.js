// Page terrain.html (10.62) : routeur. #acces/<id> = accès sans compte du jour ; #fiche/<token> = fiche machine lue seule.
// Ne charge que ce qu’il faut : le SDK Firebase et terrain-acces.js seulement pour #acces, rien pour #fiche.
import {ACCESS_ID_RE} from './field-access.js';

const main = () => document.getElementById('tp-main');
const FICHE_RE = /^[A-Za-z0-9]{24}$/;

function theme() {
  const dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  if (!dark) return;
  const apply = () => document.documentElement.classList.toggle('theme-dark', dark.matches);
  apply();
  dark.addEventListener?.('change', apply);
}

function network() {
  const el = document.getElementById('tp-net');
  const show = () => { if (el) el.textContent = navigator.onLine ? '' : 'Hors connexion : vos saisies sont gardées sur ce téléphone.'; };
  addEventListener('online', show);
  addEventListener('offline', show);
  show();
}

function route() {
  const match = /^#(\w+)\/(.*)$/.exec(location.hash);
  const [, name = '', arg = ''] = match || [];
  if (name === 'acces' && ACCESS_ID_RE.test(arg)) {
    import('./terrain-acces.js').then(m => m.mountAccess(main(), {accessId: arg}))
      .catch(() => { main().innerHTML = '<section class="tp-card"><p class="tp-note" role="status">Cette page n’a pas pu se charger. Vérifiez votre connexion.</p></section>'; });
  } else if (name === 'fiche' && FICHE_RE.test(arg)) {
    import('./terrain-fiche.js').then(m => m.mountFiche(main(), {token: arg}))
      .catch(() => { main().innerHTML = '<section class="tp-card"><p class="tp-note" role="status">Cette page n’a pas pu se charger.</p></section>'; });
  } else {
    main().innerHTML = '<section class="tp-card"><h1>Ouvrez le lien reçu</h1><p>Le lien vient de votre responsable, par SMS ou par QR code. '
      + 'Si le lien ne marche pas, demandez-en un nouveau.</p></section>';
  }
}

theme();
network();
addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./terrain-sw.js', {scope: './terrain'}).catch(error => console.warn('[Parcelles] terrain hors connexion indisponible', error));
}
