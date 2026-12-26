// Mises à jour du service worker (10.62.12) : une panne passagère n'annule pas l'installation, et une connexion longue
// vers un autre site ne retient pas l'ancienne version. Le vrai sw.js tourne ici avec un faux navigateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
const SCOPE = 'https://exemple.test/Parcelles/';
const CORE = [...source.match(/const CORE=\[([\s\S]*?)\];/)[1].matchAll(/'(\.\/[^']*)'/g)].map(m => m[1]);

function start(fetchFile) {
  const on = {}, stored = new Map();
  const self = {registration: {scope: SCOPE}, addEventListener: (type, fn) => { on[type] = fn; }, clients: {claim() {}}, skipWaiting() {}};
  const cache = {put: async (key, value) => { stored.set(String(key), value); }, match: async () => undefined};
  const caches = {open: async () => cache, match: async () => undefined, keys: async () => []};
  // Les pauses entre deux essais passent tout de suite ; les délais d'abandon (4 s et plus) n'arrivent jamais.
  const setTimeout = (fn, ms) => { if (ms < 4000) queueMicrotask(fn); return 0; };
  new Function('self', 'caches', 'fetch', 'location', 'setTimeout', 'clearTimeout', source)(self, caches, fetchFile, new URL(`${SCOPE}sw.js`), setTimeout, () => {});
  return {stored, install: () => { let done; on.install({waitUntil: p => { done = p; }}); return done; },
    intercepts: (url, init) => { let taken = false; on.fetch({request: {url, method: 'GET', mode: 'cors', headers: new Headers(), ...init}, respondWith: p => { taken = true; Promise.resolve(p).catch(() => {}); }, waitUntil() {}}); return taken; }};
}
const nameOf = request => new URL(request.url).pathname.replace('/Parcelles/', './');

test('installation : un fichier en panne une ou deux fois est redemandé, la mise à jour aboutit', async () => {
  for (const [failure, times] of [['réseau', 1], ['réseau', 2], ['503', 2]]) {
    let left = times, asked = 0;
    const sw = start(async request => {
      if (nameOf(request) === './crop-margins-ui.js') { asked++; if (left-- > 0) { if (failure === 'réseau') throw new TypeError('Failed to fetch'); return new Response('', {status: 503}); } }
      return new Response('ok');
    });
    await sw.install();
    assert.equal(asked, times + 1); assert.equal(sw.stored.size, new Set(CORE).size, 'tous les fichiers sont en cache');
  }
});

test('installation : un fichier vraiment absent l’annule toujours, sans essais sans fin ; une police, jamais', async () => {
  let asked = 0;
  const sw = start(async request => { if (nameOf(request) === './crop-margins-ui.js') { asked++; return new Response('', {status: 404}); } return new Response('ok'); });
  await assert.rejects(sw.install(), /Cache essentiel incomplet : \.\/crop-margins-ui\.js/);
  assert.equal(asked, 3);
  await start(async request => new Response('', {status: /\.woff2$/.test(nameOf(request)) ? 404 : 200})).install();
});

test('requêtes vers un autre site : laissées au navigateur, l’ancienne version ne reste pas retenue par une connexion longue', () => {
  const sw = start(async () => new Response('ok'));
  for (const url of ['https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel?TYPE=xmlhttp', 'https://api.open-meteo.com/v1/forecast', 'https://a.tile.openstreetmap.org/12/2103/1452.png']) assert.equal(sw.intercepts(url), false, url);
  // Ce que l'appli garde pour le hors connexion passe toujours par le service worker.
  for (const url of [`${SCOPE}app.js`, `${SCOPE}aide-carte.jpg`, 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js', 'https://data.geopf.fr/wmts?REQUEST=GetTile&LAYER=x']) assert.equal(sw.intercepts(url), true, url);
  assert.equal(sw.intercepts(SCOPE, {mode: 'navigate'}), true);
  assert.equal(sw.intercepts(`${SCOPE}site/accueil.html`, {mode: 'navigate'}), false);
});
