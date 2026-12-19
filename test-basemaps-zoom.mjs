// Zoom fort des fonds de carte : au-delà du niveau natif des tuiles,
// Leaflet doit agrandir la dernière tuile native au lieu de demander
// un niveau inexistant (fond qui disparaît). Données fictives, pas de réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { BASE_LAYERS, baseLayerDefinition } from './basemaps.js';

const LEAFLET_SRC = readFileSync(new URL('./leaflet.min.js', import.meta.url), 'utf8');

// Charge la vraie bibliothèque Leaflet fournie avec l'appli dans un bac à sable minimal.
function loadLeaflet({ mobile = false } = {}) {
  const style = new Proxy({}, { get: () => '', has: () => true });
  const el = () => ({ style, setAttribute() {}, appendChild() {}, getContext: () => null, classList: { add() {}, remove() {} } });
  const document = {
    documentElement: { style },
    createElement: el,
    createElementNS: () => ({ ...el(), createSVGRect: () => ({}) }),
    addEventListener() {},
    removeEventListener() {},
  };
  const navigator = {
    userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile' : 'Mozilla/5.0 (Macintosh)',
    platform: mobile ? 'iPhone' : 'MacIntel',
    maxTouchPoints: mobile ? 5 : 0,
  };
  const window = { document, navigator, devicePixelRatio: mobile ? 3 : 1, addEventListener() {}, removeEventListener() {} };
  window.window = window;
  if (mobile) window.ontouchstart = null;
  const ctx = vm.createContext({ window, document, navigator, console, setTimeout, clearTimeout });
  vm.runInContext(LEAFLET_SRC, ctx);
  assert.ok(ctx.window.L || ctx.L, 'Leaflet chargé');
  return ctx.window.L || ctx.L;
}

// Mêmes options que celles transmises par la carte à la couche de fond.
function makeLayer(L, def) {
  return L.tileLayer('https://example.invalid/{z}/{x}/{y}.png', {
    maxZoom: def.maxZoom,
    maxNativeZoom: def.maxNativeZoom,
    minZoom: def.minZoom,
    detectRetina: def.detectRetina,
  });
}

const ROUND_TRIP = [15, 16, 17, 18, 19, 20, 19, 18, 17, 18, 19, 20, 20, 19, 15];

test('chaque fond déclare un niveau natif inférieur ou égal au plafond d’affichage', () => {
  for (const def of BASE_LAYERS) {
    assert.equal(typeof def.maxNativeZoom, 'number', `${def.id} : niveau natif déclaré`);
    assert.ok(def.maxNativeZoom <= def.maxZoom, `${def.id} : natif <= plafond`);
  }
});

for (const mobile of [false, true]) {
  const label = mobile ? 'mobile' : 'bureau';

  test(`${label} : aller-retour du seuil sans requête au-delà du natif`, () => {
    const L = loadLeaflet({ mobile });
    for (const def of BASE_LAYERS) {
      const layer = makeLayer(L, def);
      for (const z of ROUND_TRIP) {
        const requested = layer._clampZoom(z);
        assert.ok(requested <= def.maxNativeZoom, `${def.id} z${z} : pas de tuile hors natif`);
        assert.equal(requested, Math.min(z, def.maxNativeZoom), `${def.id} z${z} : dernière tuile native gardée`);
      }
    }
  });

  test(`${label} : changement de fond au zoom fort garde une tuile native`, () => {
    const L = loadLeaflet({ mobile });
    const order = ['satellite', 'ign-photo', 'satellite', 'osm', 'ign-plan', 'satellite'];
    for (const id of order) {
      const def = baseLayerDefinition(id);
      assert.equal(def.id, id);
      const layer = makeLayer(L, def);
      assert.equal(layer._clampZoom(def.maxZoom), def.maxNativeZoom, `${id} au plafond`);
    }
  });
}

test('le fond satellite reste visible au plafond (régression)', () => {
  const L = loadLeaflet();
  const def = baseLayerDefinition('satellite');
  const layer = makeLayer(L, def);
  assert.ok(layer._clampZoom(def.maxZoom) < def.maxZoom, 'niveau au plafond ramené au natif');
});
