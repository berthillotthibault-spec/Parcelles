// Page publique d'un client d'ETA (demande.html#<jeton>) : demander un travail et suivre ses demandes, sans compte
// ni appli. Lit le lien clientLinks/<jeton> et écrit la demande par l'API REST de Firestore (firestore.rules :
// lien actif, un envoi toutes les 20 s). Les identifiants des demandes envoyées depuis cet appareil sont gardés
// ici (localStorage) : ils servent de clé de lecture pour suivre l'avancement et annuler.
import {LINKS, REQUESTS, STATUSES, CANCELLABLE, WORK_KINDS, buildRequest, requestCommit, cancelCommit, newRequestId,
  fromRestDoc, restBase, validToken, validRequestId, parseHash} from './client-requests.js';
import {html} from './safe-html.js';

const $ = id => document.getElementById(id);
const cfg = globalThis.PARCELLES_FIREBASE_CONFIG || {};
const API = 'https://firestore.googleapis.com/v1/';
const dateFr = d => new Intl.DateTimeFormat('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}).format(new Date(d + 'T12:00:00'));
const agoFr = ms => new Intl.DateTimeFormat('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let token = '', link = null, timer = 0, position = null, prefill = null;

const keyOf = t => `parcelles:demandes:${t}`;
const mine = () => { try { return JSON.parse(localStorage.getItem(keyOf(token)) || '[]').filter(x => validRequestId(x?.id)); } catch { return []; } };
const remember = entry => { try { localStorage.setItem(keyOf(token), JSON.stringify([entry, ...mine()].slice(0, 30))); } catch { /* navigation privée */ } };
const savedContact = () => { try { return localStorage.getItem('parcelles:demande-contact') || ''; } catch { return ''; } };

function showState(title, text) {
  $('meta').textContent = '';
  $('main').innerHTML = String(html`<section class="state" role="status"><h2>${title}</h2><p>${text}</p></section>`);
}
async function api(path, options = {}) {
  return fetch(`${API}${path}${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(cfg.apiKey)}`,
    {cache: 'no-store', referrerPolicy: 'no-referrer', ...options, headers: {'Content-Type': 'application/json', ...(options.headers || {})}});
}

async function load() {
  clearInterval(timer);
  prefill = parseHash(location.hash); token = prefill.token;
  if (!validToken(token)) return showState('Lien incomplet', 'Ce lien de demande est incomplet. Demandez à votre entreprise de vous le renvoyer.');
  if (!cfg.projectId) return showState('Page indisponible', 'Cette page n’est pas configurée.');
  let response;
  try { response = await api(`${restBase(cfg.projectId)}/${LINKS}/${token}`); }
  catch { return showState('Pas de connexion', 'La page n’a pas pu être chargée. Vérifiez la connexion puis rechargez.'); }
  if (response.status === 404) return showState('Lien inconnu', 'Ce lien n’existe pas ou a été supprimé. Demandez-en un nouveau à votre entreprise.');
  if (!response.ok) return showState('Page indisponible', `Le service a répondu ${response.status}. Réessayez plus tard.`);
  link = fromRestDoc(await response.json());
  document.title = `Demander un travail · ${link.etaName}`;
  $('title').textContent = `Demander un travail à ${link.etaName}`;
  $('meta').textContent = `Pour ${link.clientName}`;
  render();
  refreshMine();
  timer = setInterval(() => { if (document.visibilityState !== 'hidden') refreshMine(); }, 30000);
}

function render() {
  const parcels = link.parcels || [];
  const form = link.active === false
    ? html`<section class="state" role="status"><h2>Lien arrêté</h2><p>${link.etaName} n’accepte plus de demandes par ce lien. Vos demandes passées restent visibles ci-dessous.</p></section>`
    : html`<section class="card" aria-labelledby="ask-title"><h2 id="ask-title">Nouvelle demande</h2>
    <form id="ask" novalidate>
      <fieldset><legend>Quel travail ?</legend><div class="chips">${WORK_KINDS.map(w => html`<label><input type="radio" name="work" value="${w}"><span>${w}</span></label>`)}</div>
        <label class="field" id="other-work" hidden><span>Précisez le travail</span><input type="text" name="otherWork" maxlength="80" autocomplete="off"></label></fieldset>
      ${parcels.length ? html`<fieldset><legend>Où ?</legend>
        ${parcels.length > 8 ? html`<input type="search" id="parcel-filter" placeholder="Chercher une parcelle" aria-label="Chercher une parcelle">` : ''}
        <div class="parcels" id="parcels">${parcels.map(p => html`<label data-name="${String(p.name).toLowerCase()}"><input type="checkbox" name="parcelIds" value="${p.id}"><span>${p.name}<small>${[p.culture, p.areaHa ? `${String(p.areaHa).replace('.', ',')} ha` : ''].filter(Boolean).join(' · ')}</small></span></label>`)}</div>
        <p class="hint">Cochez une ou plusieurs parcelles, ou décrivez le lieu ci-dessous.</p></fieldset>` : ''}
      <label class="field"><span>${parcels.length ? 'Autre lieu ou précision' : 'Où ?'}</span><textarea name="place" maxlength="200" rows="2" placeholder="Nom du champ, lieu-dit, accès…"></textarea></label>
      <div><button type="button" class="secondary" id="locate">Ajouter ma position</button> <span class="hint" id="locate-state" aria-live="polite"></span></div>
      <label class="field"><span>Date souhaitée</span><input type="date" name="wishedDate" min="${todayIso()}"><span class="hint">Laissez vide : dès que possible.</span></label>
      <label class="check"><input type="checkbox" name="urgent"> C’est urgent</label>
      <label class="field"><span>Message (facultatif)</span><textarea name="note" maxlength="1000" rows="3" placeholder="Quantité, produit, consignes, portail…"></textarea></label>
      <label class="field"><span>Votre téléphone (pour vous rappeler)</span><input type="tel" name="contact" maxlength="120" autocomplete="tel" value="${savedContact()}"></label>
      <p class="errors" id="errors" role="alert"></p>
      <p class="done" id="done" role="status"></p>
      <button type="submit" class="primary" id="send">Envoyer la demande</button>
    </form></section>`;
  $('main').innerHTML = String(html`${form}<section class="card" aria-labelledby="mine-title"><h2 id="mine-title">Mes demandes</h2><div id="mine"><p class="hint">Aucune demande envoyée depuis cet appareil.</p></div></section>`);
  const f = $('ask'); if (!f) return;
  f.addEventListener('change', event => {
    if (event.target.name === 'work') { const other = event.target.value === 'Autre'; $('other-work').hidden = !other; if (other) f.elements.otherWork.focus(); }
  });
  $('parcel-filter')?.addEventListener('input', event => {
    const q = event.target.value.trim().toLowerCase();
    for (const row of $('parcels').children) row.hidden = Boolean(q) && !row.dataset.name.includes(q);
  });
  $('locate').addEventListener('click', locate);
  f.addEventListener('submit', submit);
  applyPrefill(f);
}

// Ouverte depuis une parcelle dans Parcelles (« Demander à un prestataire ») : parcelle cochée si l'ETA la connaît
// sous ce nom, sinon nom et surface dans « Autre lieu », et position du centre de la parcelle.
function applyPrefill(f) {
  if (!prefill?.place && prefill?.lat === null) return;
  const name = prefill.place.trim().toLowerCase();
  const box = name ? f.querySelector(`#parcels label[data-name="${CSS.escape(name)}"] input`) : null;
  if (box) box.checked = true;
  else if (prefill.place) f.elements.place.value = `${prefill.place}${prefill.areaHa ? ` (${String(prefill.areaHa).replace('.', ',')} ha)` : ''}`;
  if (prefill.lat !== null) { position = {lat: prefill.lat, lng: prefill.lng}; $('locate-state').textContent = 'Position de la parcelle ajoutée.'; }
}

function locate() {
  const out = $('locate-state');
  if (!navigator.geolocation) { out.textContent = 'Position indisponible sur cet appareil.'; return; }
  out.textContent = 'Recherche de la position…';
  navigator.geolocation.getCurrentPosition(p => {
    position = {lat: p.coords.latitude, lng: p.coords.longitude};
    out.textContent = `Position ajoutée (précision ${Math.round(p.coords.accuracy)} m).`;
  }, () => { out.textContent = 'Position refusée ou introuvable.'; }, {enableHighAccuracy: true, timeout: 15000, maximumAge: 60000});
}

async function submit(event) {
  event.preventDefault();
  const f = event.currentTarget, button = $('send');
  $('errors').textContent = ''; $('done').textContent = '';
  const chosen = f.elements.work?.value || '';
  const values = {
    work: chosen === 'Autre' ? (f.elements.otherWork.value.trim() || '') : chosen,
    parcelIds: [...f.querySelectorAll('input[name="parcelIds"]:checked')].map(x => x.value),
    place: f.elements.place.value, wishedDate: f.elements.wishedDate.value, urgent: f.elements.urgent.checked,
    note: f.elements.note.value, contact: f.elements.contact.value, lat: position?.lat, lng: position?.lng
  };
  const {ok, errors, doc} = buildRequest(values, link, {token, today: todayIso()});
  if (!ok) { $('errors').textContent = errors.join(' '); return; }
  const id = newRequestId();
  button.disabled = true; button.textContent = 'Envoi…';
  try {
    const response = await api(`${restBase(cfg.projectId)}:commit`, {method: 'POST', body: JSON.stringify(requestCommit(cfg.projectId, {token, workspaceId: link.workspaceId, id, doc}))});
    if (!response.ok) {
      $('errors').textContent = response.status === 403
        ? 'Demande refusée : attendez 20 secondes entre deux envois, ou le lien a été arrêté. Rechargez la page.'
        : `La demande n’est pas partie (erreur ${response.status}). Réessayez.`;
      return;
    }
    remember({ws: link.workspaceId, id});
    notifyEta(id);
    try { localStorage.setItem('parcelles:demande-contact', doc.contact); } catch { /* navigation privée */ }
    f.reset(); position = null; $('locate-state').textContent = ''; $('other-work').hidden = true;
    f.elements.contact.value = doc.contact;
    $('done').textContent = `Demande envoyée à ${link.etaName}. Vous verrez ci-dessous quand elle sera vue puis planifiée.`;
    refreshMine();
  } catch {
    $('errors').textContent = 'Pas de connexion : la demande n’est pas partie. Vos réponses sont gardées, réessayez quand le réseau revient.';
  } finally { button.disabled = false; button.textContent = 'Envoyer la demande'; }
}

// Notification à l'ETA même appli fermée (Worker, Web Push) : sans effet si le Worker n'est pas configuré.
function notifyEta(requestId) {
  const endpoint = String(globalThis.PARCELLES_PASSKEY_ENDPOINT || '').replace(/\/+$/, '');
  if (!endpoint) return;
  fetch(`${endpoint}/push/notify`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({workspaceId: link.workspaceId, requestId}), keepalive: true}).catch(() => {});
}

async function refreshMine() {
  const box = $('mine'); if (!box) return;
  const entries = mine(); if (!entries.length) return;
  const rows = [];
  for (const {ws, id} of entries) {
    try {
      const response = await api(`${restBase(cfg.projectId)}/workspaces/${encodeURIComponent(ws)}/${REQUESTS}/${id}`);
      if (response.ok) rows.push({...fromRestDoc(await response.json()), ws});
    } catch { /* hors connexion : la liste garde l'affichage précédent */ return; }
  }
  rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  box.innerHTML = String(rows.length ? html`<ol>${rows.map(r => {
    const status = r.status === 'planifiee' && r.plannedDate ? `Planifiée le ${dateFr(r.plannedDate)}` : STATUSES[r.status] || r.status;
    const where = [(r.parcelNames || []).join(', '), r.place].filter(Boolean).join(' · ');
    return html`<li><strong>${r.work}${r.urgent ? ' · urgent' : ''}</strong>
      <small>${where || 'Lieu non précisé'} · ${r.wishedDate ? `souhaité le ${dateFr(r.wishedDate)}` : 'dès que possible'}</small>
      <div><span class="status is-${r.status}">${status}</span> <small>envoyée le ${r.createdAt ? agoFr(r.createdAt) : '…'}</small></div>
      ${r.etaNote ? html`<small>Message de ${link.etaName} : ${r.etaNote}</small>` : ''}
      ${CANCELLABLE.includes(r.status) ? html`<div><button type="button" class="secondary" data-cancel="${r.id}" data-ws="${r.ws}">Annuler la demande</button></div>` : ''}</li>`;
  })}</ol>` : html`<p class="hint">Aucune demande retrouvée.</p>`);
}

document.addEventListener('click', async event => {
  const b = event.target.closest('[data-cancel]'); if (!b) return;
  if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Confirmer l’annulation'; return; }
  b.disabled = true;
  try {
    const response = await api(`${restBase(cfg.projectId)}:commit`, {method: 'POST', body: JSON.stringify(cancelCommit(cfg.projectId, {workspaceId: b.dataset.ws, id: b.dataset.cancel}))});
    if (!response.ok) { b.disabled = false; b.textContent = 'Annulation impossible (déjà planifiée ?)'; return; }
  } catch { b.disabled = false; b.textContent = 'Pas de connexion, réessayez'; return; }
  refreshMine();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && link) refreshMine(); });
load();
addEventListener('hashchange', load);
