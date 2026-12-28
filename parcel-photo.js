// 10.68 : photo de la parcelle découpée à son contour. Calcul pur : quelles dalles IGN demander, où les poser.
import {ignWmtsUrl} from './basemaps.js';

const PHOTO_URL = ignWmtsUrl({layer: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg'});
export const PHOTO_ZOOM_MAX = 19;
export const PHOTO_TILES_MAX = 16;

const lonOf = (x, z) => x / 2 ** z * 360 - 180;
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
const tileX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const tileY = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z; };
const url = (z, x, y) => PHOTO_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x);

/** Bornes d'une dalle : ouest, sud, est, nord. */
export const tileBounds = (z, x, y) => [lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z)];

/** Rectangle d'une image géographique dans le dessin du contour (`silhouetteView`). */
export function imageRect(view, [west, south, east, north]) {
  const x0 = view.px(west), y0 = view.py(north);
  return {x0, y0, w: view.px(east) - x0, h: view.py(south) - y0};
}

/** Les dalles à poser sous le contour : la plus fine des grilles qui tient en `max` dalles. */
export function photoTiles(view, {max = PHOTO_TILES_MAX, zoomMax = PHOTO_ZOOM_MAX} = {}) {
  const [west, south, east, north] = view.bounds;
  for (let z = zoomMax; z > 0; z--) {
    const x0 = Math.floor(tileX(west, z)), x1 = Math.floor(tileX(east, z)), y0 = Math.floor(tileY(north, z)), y1 = Math.floor(tileY(south, z));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > max) continue;
    const out = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({z, x, y, url: url(z, x, y), ...imageRect(view, tileBounds(z, x, y))});
    return out;
  }
  return [];
}
