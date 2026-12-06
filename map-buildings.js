// 10.44 : bâtiments du cadastre (IGN, Parcellaire Express, couche « batiment ») sur la carte.
// Module différé (lazy-modules.js, clé « mapBuildings ») : chargé seulement quand la couche est activée.
// Toucher un bâtiment le (dé)sélectionne ; la bulle donne son type, son emprise et le total de la sélection,
// et propose de l'enregistrer comme repère « Bâtiment » (contour et emprise conservés). Données publiques de
// l'IGN : types « Bâtiment en dur » et « Construction légère », aucune donnée personnelle.
import {CADASTRE_API_URL} from './basemaps.js';
import {escapeHtml, formatNumber, geometryAreaHa} from './utils.js';

export const BUILDINGS_MIN_ZOOM = 16;
export const BUILDINGS_MAX_FEATURES = 1000;
const text = value => (value === null || value === undefined ? '' : String(value).trim());

function validRing(ring) {
  return Array.isArray(ring) && ring.length >= 4 && ring.every(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
    && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
}
function validGeometry(geometry) {
  if (geometry?.type === 'Polygon') return Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0 && geometry.coordinates.every(validRing);
  if (geometry?.type === 'MultiPolygon') {
    return Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0
      && geometry.coordinates.every(poly => Array.isArray(poly) && poly.length > 0 && poly.every(validRing));
  }
  return false;
}

/** Requête WFS des bâtiments d'une emprise (longitude, latitude ; CRS:84), plafonnée. */
export function buildingsQueryUrl({west, south, east, north}, {count = BUILDINGS_MAX_FEATURES} = {}) {
  const box = [west, south, east, north].map(Number);
  if (!box.every(Number.isFinite) || box[0] >= box[2] || box[1] >= box[3] || box.some((v, i) => Math.abs(v) > (i % 2 ? 90 : 180))) {
    throw new Error('Emprise invalide pour les bâtiments.');
  }
  const round = v => Math.round(v * 1e6) / 1e6;
  const params = new URLSearchParams({SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment',
    OUTPUTFORMAT: 'application/json', SRSNAME: 'CRS:84', COUNT: String(count), BBOX: `${box.map(round).join(',')},CRS:84`});
  return `${CADASTRE_API_URL}?${params.toString()}`;
}
/** Bâtiments valides d'une réponse WFS : {id, type, inseeCode, geometry} ; total annoncé pour signaler une vue tronquée. */
export function parseBuildings(payload) {
  const features = Array.isArray(payload?.features) ? payload.features : [];
  const buildings = [];
  for (const feature of features) {
    if (feature?.type !== 'Feature' || !validGeometry(feature.geometry)) continue;
    const p = feature.properties || {}, id = text(p.gid) || text(feature.id);
    if (!id) continue;
    buildings.push({id, type: text(p.type) || 'Bâtiment', inseeCode: text(p.code_insee), geometry: feature.geometry});
  }
  const matched = Number(payload?.numberMatched);
  return {buildings, total: Number.isFinite(matched) && matched >= 0 ? matched : buildings.length};
}
/** Repère « Bâtiment » enregistrable à partir d'un bâtiment cadastral (centre, contour, emprise en m²). */
export function buildingToPoint(building, {areaM2, center}) {
  if (!building?.geometry || !center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) throw new Error('Bâtiment sans contour exploitable.');
  const m2 = Number.isFinite(areaM2) && areaM2 > 0 ? Math.round(areaM2) : null;
  return {type: 'Bâtiment', nom: /^b[aâ]ti/i.test(building.type) ? building.type : `Bâtiment · ${building.type.toLocaleLowerCase('fr')}`,
    latitude: Math.round(center.lat * 1e7) / 1e7, longitude: Math.round(center.lng * 1e7) / 1e7,
    geometry: structuredClone(building.geometry), ...(m2 ? {surfaceM2: m2} : {}),
    notes: `Bâtiment du cadastre (IGN, Parcellaire Express) · ${building.type}${m2 ? ` · emprise ${m2} m²` : ''}${building.inseeCode ? ` · commune ${building.inseeCode}` : ''}`,
    source: 'cadastre', sourceId: `cadastre-batiment:${building.id}`};
}
const m2Text = value => `${new Intl.NumberFormat('fr-FR').format(value)} m²`;
/** Bulle d'un bâtiment : détails, état de la sélection et actions. */
export function buildingPopupHtml(building, {selected, count, totalM2, areaM2}) {
  const rows = [['Type', building.type], ['Emprise au sol', m2Text(areaM2)], ['Commune (INSEE)', building.inseeCode]].filter(([, v]) => v);
  const save = count > 1 ? `Enregistrer les ${count} bâtiments comme repères` : 'Enregistrer comme repère';
  return `<div class="rpg-popup building-popup"><strong>Bâtiment cadastral${selected ? ' · sélectionné' : ''}</strong>`
    + `<dl class="rpg-details">${rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>`
    + `<small role="status">${count ? `Sélection : ${count} bâtiment${count > 1 ? 's' : ''} · ${m2Text(totalM2)}` : 'Aucun bâtiment sélectionné.'}`
    + `${selected ? '' : ' Touchez un bâtiment pour l’ajouter.'}</small>`
    + (count ? `<button type="button" data-action="buildings-save">${save}</button>`
      + '<button type="button" class="is-secondary" data-action="buildings-clear">Tout désélectionner</button>' : '')
    + '<small class="cadastre-note">Emprise calculée depuis le contour cadastral : indicative.</small></div>';
}

// ——— Couche Leaflet, attachée à l'instance ParcelMap (map.js) ———
// SVG dans un volet au-dessus du canevas des parcelles (410) : seuls les contours captent le toucher (map.css),
// ailleurs le clic atteint parcelles et consultation cadastrale.
const states = new WeakMap();
const style = selected => ({color: selected ? '#b3261e' : '#6b4426', weight: selected ? 3 : 1.4, opacity: .95,
  fillColor: selected ? '#e0574a' : '#a9784f', fillOpacity: selected ? .45 : .22});

function stateOf(parcelMap) {
  let s = states.get(parcelMap);
  if (!s) { s = {on: false, layer: null, controller: null, timer: null, onMove: null, byId: new Map(), selection: new Map(), onStatus: () => {}}; states.set(parcelMap, s); }
  return s;
}
const areaOf = building => Math.round(geometryAreaHa(building.geometry) * 10000);

/** Affiche ou retire la couche ; onStatus(message) reçoit l'état (zoom, chargement, vue tronquée, erreur). */
export function setBuildings(parcelMap, visible, {onStatus} = {}) {
  parcelMap.init?.();
  const map = parcelMap.map, L = globalThis.L, s = stateOf(parcelMap);
  if (onStatus) s.onStatus = onStatus;
  if (!map || !L) return;
  if (!visible) {
    s.on = false; s.controller?.abort(); s.controller = null; clearTimeout(s.timer);
    if (s.layer) { map.removeLayer(s.layer); s.layer = null; }
    if (s.onMove) { map.off('moveend', s.onMove); s.onMove = null; }
    s.selection.clear(); s.byId.clear(); say(s, '');
    return;
  }
  if (s.on) return;
  s.on = true;
  if (!map.getPane('buildingPane')) map.createPane('buildingPane').style.zIndex = '415';
  s.renderer ??= L.svg({pane: 'buildingPane', padding: .1});
  s.layer = L.layerGroup().addTo(map);
  s.onMove = () => { clearTimeout(s.timer); s.timer = setTimeout(() => load(parcelMap), 350); };
  map.on('moveend', s.onMove);
  load(parcelMap);
}

// Dernier message affiché : le message bref « aucun bâtiment » ne s'efface que s'il est toujours le dernier.
const say = (s, message) => { s.lastStatus = message; s.onStatus(message); };

async function load(parcelMap) {
  const s = stateOf(parcelMap), map = parcelMap.map;
  if (!s.on || !map || !s.layer) return;
  s.controller?.abort(); s.controller = null;
  if (map.getZoom() < BUILDINGS_MIN_ZOOM) { s.layer.clearLayers(); say(s, 'Zoomez davantage pour afficher les bâtiments du cadastre.'); return; }
  if (globalThis.navigator?.onLine === false) { say(s, 'Hors connexion : les bâtiments s’afficheront au retour du réseau.'); return; }
  const b = map.getBounds(), controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
  s.controller = controller; say(s, 'Chargement des bâtiments…');
  try {
    const url = buildingsQueryUrl({west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth()});
    const response = await fetch(url, {signal: controller.signal, headers: {Accept: 'application/json'}});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const {buildings, total} = parseBuildings(await response.json());
    if (s.controller !== controller || !s.layer) return;
    s.layer.clearLayers(); s.byId = new Map(buildings.map(x => [x.id, x]));
    // Les bâtiments déjà sélectionnés restent dessinés même hors de la vue.
    for (const [id, entry] of s.selection) if (!s.byId.has(id)) s.byId.set(id, entry.building);
    for (const building of s.byId.values()) addLayer(parcelMap, building);
    if (!buildings.length) {
      // Message bref : il disparaît seul, sauf si un autre état l'a déjà remplacé.
      const empty = 'Aucun bâtiment cadastré dans cette vue.';
      say(s, empty);
      setTimeout(() => { if (s.lastStatus === empty) say(s, ''); }, 4000);
      return;
    }
    say(s, total > buildings.length ? `${formatNumber(buildings.length)} bâtiments affichés sur ${formatNumber(total)} : zoomez pour les voir tous.` : '');
  } catch {
    if (s.controller === controller) say(s, 'Bâtiments du cadastre injoignables pour le moment (IGN).');
  } finally {
    clearTimeout(timer);
    if (s.controller === controller) s.controller = null;
  }
}

function addLayer(parcelMap, building) {
  const s = stateOf(parcelMap), L = globalThis.L;
  const layer = L.geoJSON(building.geometry, {pane: 'buildingPane', renderer: s.renderer, style: () => style(s.selection.has(building.id))});
  layer.on('click', event => { L.DomEvent.stopPropagation(event); if (parcelMap.mapToolActive?.()) return; toggle(parcelMap, building, event.latlng); });
  layer.addTo(s.layer); building.layer = layer;
}

function toggle(parcelMap, building, latlng) {
  const s = stateOf(parcelMap), L = globalThis.L;
  if (s.selection.has(building.id)) s.selection.delete(building.id);
  else s.selection.set(building.id, {building, areaM2: areaOf(building)});
  building.layer?.setStyle(style(s.selection.has(building.id)));
  const totalM2 = [...s.selection.values()].reduce((sum, x) => sum + (x.areaM2 || 0), 0);
  const html = buildingPopupHtml(building, {selected: s.selection.has(building.id), count: s.selection.size, totalM2, areaM2: areaOf(building)});
  L.popup({...parcelMap.mapPopupPadding?.(), maxWidth: 320}).setLatLng(latlng || building.layer?.getBounds().getCenter()).setContent(html).openOn(parcelMap.map);
}

/** Bâtiments sélectionnés, avec leur centre et leur emprise. */
export function selectedBuildings(parcelMap) {
  return [...stateOf(parcelMap).selection.values()].map(({building, areaM2}) => {
    const c = building.layer?.getBounds().getCenter();
    return {building, areaM2, center: c ? {lat: c.lat, lng: c.lng} : null};
  });
}
export function clearSelection(parcelMap) {
  const s = stateOf(parcelMap), ids = [...s.selection.keys()];
  s.selection.clear();
  for (const id of ids) s.byId.get(id)?.layer?.setStyle(style(false));
  parcelMap.map?.closePopup();
}

/** Enregistre la sélection en repères « Bâtiment » (sans doublon : sourceId). */
export async function saveSelection(parcelMap, {store, active, toast, openPointEditor}) {
  const items = selectedBuildings(parcelMap);
  if (!items.length) return;
  const known = new Set(active('points').map(p => p.sourceId).filter(Boolean));
  let created = 0, existing = 0, lastId = null;
  try {
    for (const item of items) {
      if (!item.center) continue;
      const draft = buildingToPoint(item.building, item);
      if (known.has(draft.sourceId)) { existing++; continue; }
      const saved = await store.upsert('points', draft, {label: `Repère ajouté : ${draft.nom}`});
      known.add(draft.sourceId); created++; lastId = saved?.id || lastId;
    }
  } catch (error) { toast(error.message, 'error'); return; }
  clearSelection(parcelMap);
  const parts = [created && `${created} repère${created > 1 ? 's' : ''} « Bâtiment » enregistré${created > 1 ? 's' : ''}`,
    existing && `${existing} déjà enregistré${existing > 1 ? 's' : ''}`].filter(Boolean);
  toast(`${parts.join(' · ')}.`, created ? 'success' : 'info', created === 1 && lastId ? {label: 'Modifier', run: () => openPointEditor(lastId)} : null);
}
