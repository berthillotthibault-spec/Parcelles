// 10.61 — Parcelles PAC/RPG au fil de la carte : la zone visible se charge quand on déplace la carte (à la place du
// rayon de 5 ou 10 km), et l'image IGN des cultures se pose sous les parcelles. Module différé (clé « rpgLive »).
import {ignWmtsUrl} from './basemaps.js';
import {onboardingRpgYears} from './rpg-onboarding.js';

export const RPG_LIVE_MIN_ZOOM = 14;
const PAD = 0.2, DEBOUNCE_MS = 350, MAX_BOXES = 40;

/** Rectangle {w, s, e, n} agrandi d'une marge, pour qu'un petit déplacement ne recharge rien. */
export function padBox(box, pad = PAD) {
  const dx = (box.e - box.w) * pad, dy = (box.n - box.s) * pad;
  return {w: box.w - dx, s: Math.max(-89, box.s - dy), e: box.e + dx, n: Math.min(89, box.n + dy)};
}
export const boxContains = (outer, inner) => outer.w <= inner.w && outer.s <= inner.s && outer.e >= inner.e && outer.n >= inner.n;
export const boxGeometry = ({w, s, e, n}) => ({type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]]});

/**
 * @param {{map: any, years?: () => number[], onState?: (state: {kind: string, text: string}) => void, delay?: number}} options
 * map : ParcelMap (loadRpgArea, setRpgVisible, rpgVisible, map Leaflet).
 */
export function createRpgLive({map: parcelMap, years = onboardingRpgYears, onState = () => {}, delay = DEBOUNCE_MS}) {
  let on = false, timer = 0, boxes = [], year = null, run = 0;
  const say = (kind, text = '') => onState({kind, text});
  const view = () => { const b = parcelMap.map.getBounds(); return {w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth()}; };

  async function load() {
    if (!on || !parcelMap.map) return;
    if (parcelMap.map.getZoom() < RPG_LIVE_MIN_ZOOM) { parcelMap.cancelRpgLoad(); run++; say('zoom', 'Rapprochez-vous pour voir les parcelles PAC'); return; }
    const box = view();
    if (boxes.some(b => boxContains(b, box))) { run++; parcelMap.cancelRpgLoad(); say('ready'); return; }
    if (globalThis.navigator?.onLine === false) { say('error', 'Hors connexion : parcelles PAC non chargées'); return; }
    const token = ++run, area = padBox(box), list = year ? [year] : years();
    say('loading', 'Chargement des parcelles PAC…');
    for (const [i, y] of list.entries()) {
      const last = i === list.length - 1;
      try {
        const out = await parcelMap.loadRpgArea({geometry: boxGeometry(area), year: y});
        if (token !== run || !on) return;
        // Millésime vide ici et pas encore retenu : le précédent est essayé.
        if (!out.received && !last) continue;
        if (out.received) year = y;
        // Carte allégée (trop de contours) : seules les parcelles de cette zone restent affichées.
        boxes = out.reset ? [area] : [...boxes, area].slice(-MAX_BOXES);
        say(out.received ? 'ready' : 'empty', out.received ? '' : 'Aucune parcelle PAC ici');
        return;
      } catch (error) {
        if (error?.name === 'AbortError' || token !== run || !on) return;
        if (last) say('error', 'Parcelles PAC non chargées : déplacez la carte pour réessayer');
      }
    }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(load, delay); };

  return {
    get on() { return on; },
    async start() {
      if (!parcelMap.map) throw new Error('Ouvrez la carte avant d’afficher les parcelles PAC.');
      if (!on) { on = true; boxes = []; parcelMap.setRpgVisible(true); parcelMap.map.on('moveend', schedule); }
      return load();
    },
    stop() {
      on = false; run++; clearTimeout(timer); boxes = []; year = null;
      parcelMap.map?.off('moveend', schedule);
      parcelMap.setRpgVisible(false); say('off');
    }
  };
}

/** Pastille d'état posée sur la carte (chargement, zoom insuffisant, erreur) ; vide = masquée. */
export function rpgStateBadge(doc = document) {
  return ({kind, text}) => {
    const stage = doc.querySelector('.map-stage');
    let el = doc.getElementById('rpg-live-state');
    if (!text || !stage) { if (el) el.hidden = true; return; }
    if (!el) { el = doc.createElement('p'); el.id = 'rpg-live-state'; el.setAttribute('role', 'status'); stage.append(el); }
    el.dataset.kind = kind; el.textContent = text; el.hidden = false;
  };
}

let image = null;
/** Image IGN des cultures déclarées à la PAC, sous les parcelles : utile surtout en vue éloignée. */
export function setCropImage(parcelMap, on, L = globalThis.L) {
  if (!parcelMap?.map || !L) return false;
  if (!on) { image?.remove(); image = null; return false; }
  if (!image) image = L.tileLayer(ignWmtsUrl({layer: 'LANDUSE.AGRICULTURE.LATEST'}), {pane: 'cadastrePane', opacity: 0.5, maxNativeZoom: 16, maxZoom: 20, attribution: 'RPG © IGN, ASP'});
  if (!parcelMap.map.hasLayer(image)) image.addTo(parcelMap.map);
  return true;
}
