// 10.68 : photo aérienne de la parcelle, découpée à son contour, en tête de fiche.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {silhouetteView} from './parcel-silhouette.js';
import {imageRect, photoTiles, tileBounds} from './parcel-photo.js';

const long = {type: 'Polygon', coordinates: [[[5.10, 46.300], [5.12, 46.300], [5.12, 46.303], [5.10, 46.303], [5.10, 46.300]]]};
const petit = {type: 'Polygon', coordinates: [[[5.1000, 46.3000], [5.1012, 46.3000], [5.1012, 46.3008], [5.1000, 46.3008], [5.1000, 46.3000]]]};

test('contour : la boîte suit la forme de la parcelle, sans déborder', () => {
  const view = silhouetteView(long, 400, 4);
  assert.equal(view.width, 400);
  assert.ok(view.height < 120, `une parcelle allongée ne prend pas un carré (${view.height})`);
  for (const [x, y] of [...view.d.matchAll(/([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])])) assert.ok(x >= 0 && x <= view.width && y >= 0 && y <= view.height);
  assert.equal(silhouetteView({type: 'Point', coordinates: [5, 46]}), null);
});

test('dalles : elles couvrent toute la parcelle, à une finesse qui reste légère', () => {
  for (const [nom, geometry] of Object.entries({long, petit})) {
    const view = silhouetteView(geometry, 400, 4), tiles = photoTiles(view);
    assert.ok(tiles.length >= 1 && tiles.length <= 16, `${nom} : ${tiles.length} dalles`);
    assert.ok(tiles.every(t => t.z <= 19), nom);
    const [left, top, right, bottom] = [Math.min(...tiles.map(t => t.x0)), Math.min(...tiles.map(t => t.y0)), Math.max(...tiles.map(t => t.x0 + t.w)), Math.max(...tiles.map(t => t.y0 + t.h))];
    assert.ok(left <= 4 && top <= 4 && right >= view.width - 4 && bottom >= view.height - 4, nom);
    assert.ok(tiles.reduce((s, t) => Math.max(s, 256 / t.w), 0) >= 1, `${nom} : au moins un pixel de photo par pixel de contour`);
  }
});

test('dalles : adresse IGN complète, en JPEG', () => {
  const [t] = photoTiles(silhouetteView(petit, 400, 4)), url = new URL(t.url);
  assert.equal(url.hostname, 'data.geopf.fr');
  assert.equal(url.searchParams.get('LAYER'), 'ORTHOIMAGERY.ORTHOPHOTOS');
  assert.deepEqual(['TILEMATRIX', 'TILECOL', 'TILEROW'].map(k => Number(url.searchParams.get(k))), [t.z, t.x, t.y]);
});

test('une dalle retombe sur ses propres bornes géographiques', () => {
  const [w, s, e, n] = tileBounds(16, 33700, 23240);
  assert.ok(w < e && s < n && Math.abs((e - w) - 360 / 2 ** 16) < 1e-9);
});

test('image satellite : calée sur les bornes de la parcelle', () => {
  const view = silhouetteView(long, 400, 4), r = imageRect(view, [5.10, 46.300, 5.12, 46.303]);
  assert.ok(Math.abs(r.x0 - 4) < .2 && Math.abs(r.x0 + r.w - 396) < .2, JSON.stringify(r));
  assert.ok(Math.abs(r.y0 - 4) < .2 && Math.abs(r.y0 + r.h - (view.height - 4)) < .2, JSON.stringify(r));
});
