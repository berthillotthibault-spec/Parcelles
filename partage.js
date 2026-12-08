// Page publique des lieux partagés (partage.html#<identifiant>) : lecture seule, sans compte ni appli.
// Lit publicShares/<id> par l'API REST de Firestore ; firestore.rules refuse la lecture après expiration.
import {fromFirestoreRest} from './selection.js';
import {ignWmtsUrl, IGN_ATTRIBUTION} from './basemaps.js';
import {html} from './safe-html.js';

const $ = id => document.getElementById(id);
const dateFr = ms => new Intl.DateTimeFormat('fr-FR', {day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));

function showState(title, text) {
  $('meta').textContent = '';
  $('main').innerHTML = String(html`<section class="state" role="status"><h2>${title}</h2><p>${text}</p></section>`);
}

async function load() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!/^[A-Za-z0-9]{24}$/.test(id)) return showState('Lien incomplet', 'Ce lien de partage est incomplet. Demandez à la personne qui vous l’a envoyé de le renvoyer.');
  const cfg = globalThis.PARCELLES_FIREBASE_CONFIG;
  if (!cfg?.projectId) return showState('Partage indisponible', 'Cette page n’est pas configurée.');
  let response;
  try {
    response = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/publicShares/${id}?key=${encodeURIComponent(cfg.apiKey)}`, {cache: 'no-store', referrerPolicy: 'no-referrer'});
  } catch { return showState('Pas de connexion', 'La page n’a pas pu être chargée. Vérifiez la connexion puis rechargez.'); }
  // 403 : expiré (règles) ; 404 : arrêté par son auteur ou jamais créé.
  if (response.status === 403 || response.status === 404) return showState('Ce partage n’est plus disponible', 'Il a expiré ou son auteur l’a arrêté. Demandez-lui un nouveau lien.');
  if (!response.ok) return showState('Partage indisponible', `Le service a répondu ${response.status}. Réessayez plus tard.`);
  const share = fromFirestoreRest(await response.json());
  if (share.expiresAt && share.expiresAt <= Date.now()) return showState('Ce partage n’est plus disponible', 'Il a expiré. Demandez un nouveau lien à son auteur.');
  if (!share.places.length) return showState('Aucun lieu', 'Ce partage ne contient aucun lieu.');
  render(share);
}

function render({title, places, expiresAt}) {
  document.title = `${title} · Parcelles`;
  $('title').textContent = title;
  $('meta').textContent = `${places.length} lieu${places.length > 1 ? 'x' : ''}${expiresAt ? ` · disponible jusqu’au ${dateFr(expiresAt)}` : ''}`;
  const many = places.length > 1;
  $('main').innerHTML = String(html`<section aria-label="Carte"><div id="map" role="img" aria-label="Carte des lieux partagés"></div>
    <div class="layers" role="group" aria-label="Fond de carte"><button type="button" data-layer="photo" aria-pressed="true">Photo</button><button type="button" data-layer="plan" aria-pressed="false">Plan</button></div></section>
    <section aria-label="Lieux"><ol>${places.map((p, i) => {
      const at = `${p.lat},${p.lng}`;
      return html`<li id="lieu-${i + 1}"><div>${many ? html`<span class="n" aria-hidden="true">${i + 1}</span>` : ''}<strong>${p.name}</strong></div>${p.detail ? html`<small>${p.detail}</small>` : ''}
        <div class="go"><a href="https://www.google.com/maps/dir/?api=1&destination=${at}" target="_blank" rel="noopener">Itinéraire</a><a class="alt" href="https://maps.apple.com/?daddr=${at}&q=${encodeURIComponent(p.name)}" target="_blank" rel="noopener">Plans (Apple)</a></div>
        <small>GPS : ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</small></li>`;
    })}</ol></section>`);
  drawMap(places);
}

function drawMap(places) {
  const L = globalThis.L; if (!L) { $('map').remove(); document.querySelector('.layers')?.remove(); return; }
  const map = L.map('map', {zoomControl: true, attributionControl: true});
  const layers = {
    photo: L.tileLayer(ignWmtsUrl({layer: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg'}), {maxNativeZoom: 19, maxZoom: 20, attribution: IGN_ATTRIBUTION}),
    plan: L.tileLayer(ignWmtsUrl({layer: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2'}), {maxNativeZoom: 19, maxZoom: 20, attribution: IGN_ATTRIBUTION})
  };
  layers.photo.addTo(map);
  document.querySelector('.layers').addEventListener('click', event => {
    const b = event.target.closest('[data-layer]'); if (!b) return;
    for (const [k, layer] of Object.entries(layers)) { const on = k === b.dataset.layer; if (on) layer.addTo(map); else layer.remove(); }
    for (const x of document.querySelectorAll('[data-layer]')) x.setAttribute('aria-pressed', String(x === b));
  });
  const many = places.length > 1, pts = places.map(p => [p.lat, p.lng]);
  places.forEach((p, i) => {
    const icon = L.divIcon({className: '', html: `<span class="pin">${many ? i + 1 : ''}</span>`, iconSize: [28, 28], iconAnchor: [14, 14]});
    L.marker([p.lat, p.lng], {icon, title: p.name, keyboard: true}).addTo(map).bindPopup(String(html`<strong>${p.name}</strong>${p.detail ? html`<br>${p.detail}` : ''}`));
  });
  if (pts.length === 1) map.setView(pts[0], 17); else map.fitBounds(L.latLngBounds(pts).pad(0.2), {maxZoom: 17});
}

load();
addEventListener('hashchange', load);
