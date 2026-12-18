// Page terrain.html (10.62) : routeur. #acces/<id> = accès sans compte du jour ; #fiche/<token> = fiche machine lue seule.
// Ne charge que ce qu’il faut : le SDK Firebase et terrain-acces.js seulement pour #acces, rien pour #fiche.
import {ACCESS_ID_RE} from './field-access.js';

const main = () => document.getElementById('tp-main');
const FICHE_RE = /^[A-Za-z0-9]{24}$/;

// Même préférence que l’appli (clé localStorage 'parcelles:theme', écrite par app.js) : clair, sombre, cabine de nuit ou système.
function theme() {
  const query = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const read = () => { try { return localStorage.getItem('parcelles:theme') || 'system'; } catch { return 'system'; } };
  const apply = () => {
    const preference = read();
    const root = document.documentElement;
    const dark = preference === 'dark' || preference === 'night' || (preference === 'system' && Boolean(query?.matches));
    root.classList.toggle('theme-dark', dark);
    root.classList.toggle('theme-night', preference === 'night');
    root.style.colorScheme = dark ? 'dark' : 'light';
  };
  apply();
  query?.addEventListener?.('change', apply);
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
