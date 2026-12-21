// Page terrain.html, #fiche/<token> (10.62) : fiche machine lue sans compte, par l’API REST (aucun SDK, aucun code).
// Seule la fiche publiée (active) est servie par les règles ; la dernière version lue reste sur ce téléphone.
import {decodeRestDoc} from './field-access.js';
import {html} from './safe-html.js';

const KEY = token => `parcelles.terrain.sheet:${token}`;
const TOPIC = {reglages: 'Réglages', securite: 'Sécurité', entretien: 'Entretien', protocole: 'Protocole'};
const config = () => globalThis.PARCELLES_FIREBASE_CONFIG || {};
const endpoint = token => `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config().projectId || '')}`
  + `/databases/(default)/documents/publicSheets/${encodeURIComponent(token)}?key=${encodeURIComponent(config().apiKey || '')}`;

// Lecture REST : un refus ou une absence donnent le même message.
export async function fetchSheet(token, {fetchImpl = globalThis.fetch, timeoutMs = 8000} = {}) {
  // Délai borné : hors réseau qui ne répond pas, on bascule sur la dernière version gardée sur ce téléphone.
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response;
  try {
    response = await fetchImpl(endpoint(token), {cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller?.signal});
  } finally { clearTimeout(timer); }
  if ([401,403,404].includes(response.status)) return {state: 'gone'};
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const doc = decodeRestDoc(await response.json());
  if (doc.active !== true) return {state: 'gone'};
  return {state: 'ok', doc};
}

const paragraphs = text => html`${String(text ?? '').split(/\n+/).filter(Boolean).map(line => html`<p>${line}</p>`)}`;

const DAY_MS = 86400000;
export function cachedSheet(cached, now = Date.now()) {
  const {doc,at} = cached || {};
  if (!doc || doc.active !== true || !Number.isFinite(at) || !Number.isFinite(doc.updatedAt)) return null;
  if (at > now || now >= at + 7 * DAY_MS || now >= doc.updatedAt + 365 * DAY_MS) return null;
  return doc;
}

export function publicSheetParts(doc) {
  return Array.isArray(doc?.sheets) ? doc.sheets.slice(0,30)
    .filter(s=>s && typeof s.title==='string' && typeof s.body==='string')
    .map(s=>({id:typeof s.id==='string' ? s.id.slice(0,80) : '', title:s.title.slice(0,120), body:s.body.slice(0,5000),
      topic:typeof s.topic==='string' && Object.hasOwn(TOPIC,s.topic) ? s.topic : '',
      version:Number.isSafeInteger(s.version) && s.version>0 ? s.version : 0})) : [];
}

export async function mountFiche(root, {token}) {
  root.innerHTML = html`<section class="tp-card"><p class="tp-note" role="status">Chargement de la fiche…</p></section>`;
  let result = null, stale = null;
  try {
    result = await fetchSheet(token);
    if (result.state === 'ok') {
      try { localStorage.setItem(KEY(token), JSON.stringify({doc: result.doc, at: Date.now()})); } catch { /* lecture en ligne intacte */ }
    }
  } catch {
    try { stale = JSON.parse(localStorage.getItem(KEY(token)) || 'null'); } catch { stale = null; }
  }
  if (result?.state === 'gone') {
    try { localStorage.removeItem(KEY(token)); } catch {};
    root.innerHTML = html`<section class="tp-card"><h1>Fiche introuvable</h1><p>Cette fiche n’est plus publiée. Demandez la version à jour à votre responsable.</p></section>`;
    return;
  }
  // Le lecteur hors réseau n’affiche qu’une fiche récemment consultée, sans proroger sa publication.
  const doc = result?.doc || cachedSheet(stale);
  if (!doc) {
    root.innerHTML = html`<section class="tp-card"><h1>Fiche indisponible</h1><p>Connexion nécessaire pour ouvrir cette fiche. Réessayez quand le réseau revient.</p></section>`;
    return;
  }
  const sheets = publicSheetParts(doc);
  const app = doc.equipmentId ? `./#equipment/${encodeURIComponent(doc.equipmentId)}/log` : './';
  const offline = result ? '' : html`<p class="tp-banner" role="status">Hors connexion : dernière version lue le ${new Date(stale.at).toLocaleString('fr-FR')}.</p>`;
  const parts = sheets.map(s => html`<section class="tp-sheet-part"><h2>${TOPIC[s.topic] || 'Fiche'} · ${s.title}</h2>
    <div class="tp-body">${paragraphs(s.body)}</div><p class="tp-note">Version ${String(s.version ?? '')}</p></section>`);
  root.innerHTML = html`<article class="tp-card tp-sheet-page">${offline}
    <p class="tp-note">${doc.farmName || ''}</p>
    <h1>${doc.machineName || 'Fiche'}</h1>
    ${parts.length ? parts : html`<p class="tp-note">Cette fiche est vide.</p>`}
    <p class="tp-note">Pour signer « J’ai lu », ouvrez votre lien d’accès reçu de votre responsable.</p>
    <p><a class="tp-btn secondary" href="${app}">Ouvrir dans Parcelles</a></p></article>`;
}
