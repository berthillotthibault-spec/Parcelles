// Service worker de la page terrain.html (10.62), portée ./terrain : la page et ses fichiers propres marchent hors connexion.
// Il ne répond qu’aux fichiers de la liste SHELL, en GET, de même origine. Firestore, le Worker et gstatic ne sont jamais
// mis en cache ici. La dernière fiche lue est gardée par la page elle-même (localStorage), pas par ce service worker.
// Version : à augmenter à chaque changement d’un fichier de SHELL (sinon les téléphones gardent l’ancienne copie).
// Dans un service worker, globalThis est la portée du worker (self).
const sw = globalThis;
const VERSION = 'terrain-v7-2026.12.21';
const CACHE = `parcelles-${VERSION}`;
const SHELL = ['terrain.html', 'terrain.css', 'terrain.js', 'terrain-acces.js', 'terrain-fiche.js', 'field-access.js', 'terrain-board-schema.js', 'team-work.js',
  'safe-html.js', 'tokens.css', 'config.js', 'basemaps.js', 'live-site.js', 'live-site-view.js', 'live-site-backend.js', 'live-site.css',
  'leaflet.min.js', 'leaflet.min.css'];
const SHELL_PATHS = new Set(SHELL.map(file => new URL(`./${file}`, sw.location.href).pathname));

sw.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(file => `./${file}`))).then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', event => {
  // Seuls les anciens caches de cette page partent ; le cache de l’appli (autre préfixe) n’est pas touché.
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('parcelles-terrain-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => sw.clients.claim()));
});

sw.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== sw.location.origin) return;
  if (!SHELL_PATHS.has(url.pathname)) return;
  // Pages et fichiers propres : cache d’abord (versionné), réseau seulement si absent.
  event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname).then(hit => hit || fetch(request).then(response => {
    if (response.ok) cache.put(url.pathname, response.clone());
    return response;
  }))));
});
