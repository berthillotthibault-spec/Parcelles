// 10.68 : remplit la silhouette de la fiche avec la photo aérienne, puis avec les images satellite déjà connues.
// Le contour coloré reste dessous : sans réseau, la fiche garde la même forme à la même place.
import {silhouetteView} from './parcel-silhouette.js';
import {imageRect, photoTiles} from './parcel-photo.js';
import {geometryBounds, rasterView} from './satellite.js';
import {timelineDates} from './ndvi-map.js';

const NS = 'http://www.w3.org/2000/svg';
const DATES_MAX = 12;
const dateLabel = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
const element = (name, attributes = {}) => { const el = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v); return el; };
const loaded = src => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(src); i.onerror = () => reject(new Error('image')); i.src = src; });

/** Images satellite d'une parcelle ({bounds, dates:[{date, cached}], load(date)}) : mêmes dates et même cache que la frise. */
export async function satelliteFrames(source, parcel) {
  if (!source) return null;
  const {service, ready} = source; await service.init();
  const all = () => timelineDates(service.entriesFor(parcel)), dates = all().filter(d => d.cached || ready());
  if (!dates.length) return null;
  const bounds = geometryBounds(parcel.geometry);
  return {bounds, dates: dates.map(({date, cached}) => ({date, cached})), load: async day => {
    const frame = all().find(d => d.date === day)?.frame, entry = frame?.entry || service.entriesFor(parcel).find(e => e.series.some(r => r.usable && r.date === day));
    if (!entry) throw new Error('Aucune image exploitable.');
    return (await rasterView(entry.images?.[frame?.key] || await service.image(parcel, entry, 'indices', AbortSignal.timeout(45000), day), 'ndvi', bounds)).url;
  }};
}

/** `satellite()` : service et état de connexion (satellite-ui.js) ; `frames` : à remplacer dans les essais. */
export function createParcelPhotoUI({satellite = () => null, frames = parcel => satelliteFrames(satellite(), parcel)} = {}) {
  let count = 0;
  async function mount(hero, parcel) {
    const box = hero?.querySelector('.hero-shape'), svg = box?.querySelector('svg'), view = parcel && silhouetteView(parcel.geometry);
    const key = view && `${parcel.id}|${view.d.length}|${view.bounds.join()}`;
    if (!svg || !view || box.dataset.photo === key) return;
    box.dataset.photo = key;
    const current = () => box.isConnected && box.dataset.photo === key && box.contains(svg);
    const id = `photo-${++count}`, clip = element('clipPath', {id}), layers = element('g', {'clip-path': `url(#${id})`});
    clip.append(element('path', {d: view.d})); svg.prepend(clip); svg.append(layers, element('path', {d: view.d, class: 'hero-outline'}));
    const layer = (rects, name) => {
      const g = element('g', {class: `hero-layer is-${name}`});
      for (const {src, x0, y0, w, h} of rects) { const i = element('image', {x: x0, y: y0, width: w, height: h, preserveAspectRatio: 'none'}); i.setAttribute('href', src); g.append(i); }
      layers.append(g); return g;
    };
    const caption = document.createElement('p'); caption.className = 'hero-caption';
    const show = text => { caption.textContent = text; if (!caption.isConnected) box.append(caption); };
    // Une dalle manquante laisserait un trou dans la photo : toutes, ou aucune. Elles se chevauchent d’un pixel : sinon la couleur de culture se voit aux joints.
    const aerial = navigator.connection?.saveData ? Promise.resolve(false) : Promise.all(photoTiles(view).map(async t => ({...t, w: t.w + 1.2, h: t.h + 1.2, src: await loaded(t.url)})))
      .then(rects => { if (!current() || !rects.length) return false; layer(rects, 'aerial'); box.classList.add('is-photo'); show('Photo aérienne · IGN'); return true; }, () => false);
    const seasons = await frames(parcel).catch(() => null);
    const photo = await aerial;
    if (!current() || !seasons?.dates.length) return;
    dates(seasons, photo);

    function dates({dates: all, bounds, load}, hasPhoto) {
      const list = all.slice(-DATES_MAX), last = list.length - (hasPhoto ? 0 : 1), rect = imageRect(view, bounds), slider = document.createElement('input');
      if (last < 1) return;
      const drawn = new Map(); let asked = -1;
      Object.assign(slider, {type: 'range', min: '0', max: String(last), step: '1', value: String(last), className: 'hero-dates'});
      slider.setAttribute('aria-label', 'Date de l’image');
      const label = i => (i >= list.length ? 'Photo aérienne · IGN' : `Vigueur · ${dateLabel(list[i].date)}`);
      // Une image déjà sur l'appareil suit le doigt ; les autres se demandent seulement quand il se lève.
      async function go(i, released) {
        slider.setAttribute('aria-valuetext', label(i)); show(label(i)); asked = i;
        const visible = g => { for (const [, other] of drawn) other.classList.toggle('is-on', other === g); };
        if (i >= list.length) return visible(null);
        if (!drawn.has(i) && !list[i].cached && !released) return;
        try {
          if (!drawn.has(i)) { const src = await load(list[i].date); if (!drawn.has(i)) drawn.set(i, layer([{src, ...rect}], 'date')); list[i].cached = true; }
          if (asked === i) { box.classList.add('is-photo'); requestAnimationFrame(() => visible(drawn.get(i))); }
        } catch { if (asked === i) show(`${label(i)} · image indisponible`); }
      }
      slider.addEventListener('input', () => go(Number(slider.value), false));
      slider.addEventListener('change', () => go(Number(slider.value), true));
      // Le doigt sur la photo mène la réglette : toute la largeur de la parcelle parcourt les dates.
      let from = null;
      svg.addEventListener('pointerdown', e => { if (e.isPrimary) { from = {x: e.clientX, value: Number(slider.value)}; svg.setPointerCapture?.(e.pointerId); } });
      svg.addEventListener('pointermove', e => {
        if (!from) return;
        const value = String(Math.min(last, Math.max(0, Math.round(from.value + (e.clientX - from.x) / svg.clientWidth * last * 1.4))));
        if (value !== slider.value) { slider.value = value; go(Number(value), false); }
      });
      for (const end of ['pointerup', 'pointercancel']) svg.addEventListener(end, () => { if (from && Number(slider.value) !== from.value) go(Number(slider.value), true); from = null; });
      box.classList.add('has-dates'); svg.after(slider);
      if (!hasPhoto) go(last, false);
    }
  }
  return {mount};
}
