// 10.62 : écran « Bulletins de santé du végétal » (BSV), ligne sur la fiche parcelle, « Me prévenir ».
// Chargé à la demande (lazy-modules.js : bsv ; action open-bsv). Logique dans bsv.js. Tout texte venu des bulletins est échappé.
// « Me prévenir » ne prévient que lorsque Parcelles s’ouvre : jamais quand l’application est fermée.
import {ctx} from './app-context.js';
import {escapeHtml as e} from './utils.js';
import {html, raw} from './safe-html.js';
import {haptic} from './motion.js';
import {farmPosition} from './agro-weather.js';
import * as bsv from './bsv.js';

const MAX_AGE = 3 * 3600e3;
const SEEN_KEY = 'parcelles.bsv.seen', PENDING_KEY = 'parcelles.bsv.pending', FIRST_KEY = 'parcelles.bsv.firstseen', BASE_KEY = 'parcelles.bsv.baseline';
const read = (key, fallback) => {
  try { return JSON.parse(globalThis.localStorage?.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
};
const write = (key, value) => { try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* stockage plein */ } };
const prefs = () => ctx.state().preferences || {};
const endpoint = () => String(globalThis.PARCELLES_VEILLE_ENDPOINT || '').trim();
const dateFr = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'}) : '');
const timeFr = at => (at ? new Date(at).toLocaleString('fr-FR', {day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'}) : '');

let current = null;
let view = {status: 'idle', items: []};

function placeNow() {
  const p = prefs();
  const dept = bsv.farmDept(ctx.state()) || p.bsvDept || '';
  const {region, origin} = bsv.regionFrom({choice: p.bsvRegion || '', dept});
  return {region, origin, dept, edition: region ? bsv.editionFor(region, dept) : null};
}

function categoriesNow() {
  const saved = prefs().bsvCrops;
  return Array.isArray(saved) && saved.length ? saved : bsv.farmCategories(ctx.state().parcelles || []);
}

// Notification des nouveaux bulletins, une seule fois par bulletin. Le premier passage après l’activation marque
// l’existant comme vu, sans prévenir.
function afterFetch(place, items) {
  const p = prefs();
  if (!p.bsvNotify) return;
  const seen = read(SEEN_KEY, []);
  const fresh = bsv.unseenBulletins(items, {categories: categoriesNow(), edition: place.edition, seen});
  const baseline = !read(BASE_KEY, false);
  write(BASE_KEY, true);
  if (!fresh.length) return;
  write(SEEN_KEY, bsv.addSeen(seen, fresh.map(b => b.id)));
  if (baseline) return;
  write(PENDING_KEY, [...fresh, ...read(PENDING_KEY, [])].slice(0, 30));
  if (globalThis.Notification?.permission === 'granted') {
    for (const b of fresh.slice(0, 3)) {
      const body = `${b.title}${b.date ? ` · ${dateFr(b.date)}` : ''}`;
      try { new globalThis.Notification(`Bulletin : ${b.categoryLabel}`, {body, tag: b.id}); } catch { /* sans notification */ }
    }
  }
}

/** Charge les bulletins de la région : cache récent (sauf force), sinon relais. Ne montre rien hors de l’écran BSV. */
export async function refreshBsv({silent = true, force = false} = {}) {
  const place = placeNow();
  if (!place.region) {
    view = {status: 'ask', items: []};
    paint();
    return view;
  }
  const cache = bsv.readCache(place.region);
  if (!force && cache && Date.now() - cache.at < MAX_AGE) {
    view = {status: 'ok', items: cache.items, at: cache.at, region: place.region};
  } else {
    if (!silent) { view = {...view, status: 'loading', region: place.region}; paint(); }
    const res = await bsv.fetchBulletins(place.region, {endpoint: endpoint(), firstSeen: read(FIRST_KEY, {})});
    if (res.status === 'ok') {
      const at = Date.now();
      bsv.writeCache(place.region, {at, items: res.items});
      const firstSeen = read(FIRST_KEY, {});
      write(FIRST_KEY, Object.fromEntries(Object.entries({...firstSeen, ...res.newlySeen}).slice(-2000)));
      view = {status: 'ok', items: res.items, at, region: place.region};
    } else {
      view = {status: res.status, items: cache?.items || [], at: cache?.at || 0, region: place.region};
    }
  }
  if (view.status === 'ok') afterFetch(place, view.items);
  paint();
  return view;
}

const regionOptions = selected => [['', 'Choisir la région']].concat(Object.entries(bsv.BSV_SOURCES).map(([code, s]) => [code, s.name]))
  .map(([code, name]) => `<option value="${e(code)}"${code === selected ? ' selected' : ''}>${e(name)}</option>`).join('');

function row(b) {
  return `<li><a class="bsv-item" href="${e(b.pdf || b.link)}" target="_blank" rel="noopener">
    <span class="bsv-item-cat">${e(b.categoryLabel)}</span><strong>${e(b.title)}</strong>
    <span class="bsv-item-date">${e(dateFr(b.date) || 'Date inconnue')} · ${e(b.sourceName)} · PDF officiel</span></a></li>`;
}

function statusText(place) {
  const s = view.status;
  if (s === 'loading') return 'Mise à jour en cours…';
  if (s === 'ok') return view.at ? `À jour au ${timeFr(view.at)}.` : 'À jour.';
  if (s === 'offline') return `Hors connexion. Voici la dernière liste reçue${view.at ? ` le ${timeFr(view.at)}` : ''}.`;
  if (s === 'unavailable') return `La source officielle ne répond pas pour le moment.${view.at ? ` Dernière liste reçue le ${timeFr(view.at)}.` : ''}`;
  if (s === 'relay-missing') return '';
  return '';
}

function paint() {
  if (!current?.isConnected) return;
  const place = placeNow(), p = prefs(), cats = categoriesNow(), name = bsv.BSV_SOURCES[place.region]?.name || '';
  const region = `<div class="bsv-block">
    <label class="bsv-field">Région des bulletins<select data-bsv-region>${regionOptions(place.region || '')}</select></label>
    ${place.region && place.origin === 'departement' ? `<p class="bsv-note">Région de votre département (${e(place.dept)}).</p>` : ''}
    ${place.region ? '' : `<p class="bsv-note">Je ne sais pas encore dans quelle région se trouve la ferme. Choisissez-la, ou laissez-moi la trouver.</p>
      <button type="button" class="bsv-button" data-bsv-act="locate">Trouver avec la position de la ferme</button>
      <p class="bsv-note">La position de la ferme est envoyée à geo.api.gouv.fr seulement quand vous cliquez ici.</p>`}
  </div>`;
  if (!place.region) { current.innerHTML = String(html`${raw(intro() + region)}`); return; }
  const crops = bsv.BSV_CATEGORIES.map(c => `<label class="bsv-check"><input type="checkbox" data-bsv-crop value="${e(c.id)}"`
    + `${cats.includes(c.id) ? ' checked' : ''}> ${e(c.label)}</label>`).join('');
  const notify = `<div class="bsv-block">
    <label class="bsv-check"><input type="checkbox" data-bsv-notify${p.bsvNotify ? ' checked' : ''}> Me prévenir</label>
    <p class="bsv-note">Parcelles vous prévient quand vous l’ouvrez et qu’un nouveau bulletin pour vos cultures est paru.
      Ce n’est pas le cas quand l’application est fermée.</p>
  </div>`;
  let status = `<p class="bsv-status">${e(statusText(place))}</p>`;
  if (view.status === 'relay-missing') {
    const page = bsv.BSV_SOURCES[place.region]?.page || '';
    status = `<div class="bsv-alert"><p>Les bulletins ne sont pas encore disponibles dans l’appli : le relais doit être mis à jour.
      En attendant, le bulletin officiel de votre région est accessible sur le site de la DRAAF.</p>
      <a class="bsv-button" href="${e(page)}" target="_blank" rel="noopener">Bulletins de ${e(name)} (site officiel)</a></div>`;
  } else if (view.status === 'offline' || view.status === 'unavailable') {
    status += `<button type="button" class="bsv-button" data-bsv-act="retry">Réessayer</button>`;
  }
  const {latest, older} = bsv.bulletinsFor(view.items || [], {categories: cats, edition: place.edition});
  const list = latest.length ? `<ul class="bsv-list">${latest.map(row).join('')}</ul>`
    : `<p class="bsv-empty">Aucun bulletin récent pour vos cultures.</p>`;
  const old = older.length ? `<details class="bsv-older"><summary>Bulletins plus anciens (${older.length})</summary>
    <ul class="bsv-list">${older.slice(0, 60).map(row).join('')}</ul></details>` : '';
  const markup = `${intro()}${region}
    <fieldset class="bsv-block"><legend>Cultures suivies</legend>${crops}</fieldset>
    ${notify}
    <div class="bsv-status-box" aria-live="polite">${status}</div>
    <h3 class="bsv-title">Derniers bulletins pour vos cultures</h3>${list}${old}`;
  current.innerHTML = String(html`${raw(markup)}`);
}

const intro = () => `<p class="bsv-note">Le bulletin donne la pression régionale. L’observation dans vos parcelles et la décision restent les vôtres.</p>`;

async function locate(button) {
  const position = farmPosition(ctx.state(), null);
  if (!position) { ctx.toast('Aucune position connue pour la ferme : choisissez la région dans la liste.', 'error'); return; }
  button.disabled = true;
  try {
    const url = `https://geo.api.gouv.fr/communes?lat=${position.latitude}&lon=${position.longitude}&fields=nom,code,codeDepartement,codeRegion`;
    const res = await globalThis.fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const found = bsv.parseCommune(await res.json());
    if (!found || !bsv.BSV_SOURCES[found.region]) {
      ctx.toast('Cette position n’est pas dans une région suivie : choisissez la région dans la liste.', 'error');
    } else {
      await ctx.store.setPreferences({bsvRegion: found.region, bsvDept: found.dept});
      await refreshBsv({silent: false, force: true});
    }
  } catch {
    ctx.toast('Impossible de trouver la région pour le moment. Choisissez-la dans la liste.', 'error');
  } finally {
    button.disabled = false;
  }
}

function onClick(event) {
  const button = event.target.closest?.('[data-bsv-act]');
  if (!button) return;
  if (button.dataset.bsvAct === 'retry') refreshBsv({silent: false, force: true});
  if (button.dataset.bsvAct === 'locate') locate(button);
}

async function onChange(event) {
  const t = event.target;
  if (t.matches?.('[data-bsv-region]')) {
    await ctx.store.setPreferences({bsvRegion: t.value, bsvDept: ''});
    await refreshBsv({silent: false, force: true});
  } else if (t.matches?.('[data-bsv-crop]')) {
    const cats = [...current.querySelectorAll('[data-bsv-crop]:checked')].map(i => i.value);
    if (!cats.length) { paint(); return; }
    await ctx.store.setPreferences({bsvCrops: cats});
    haptic('tick');
    paint();
  } else if (t.matches?.('[data-bsv-notify]')) {
    const on = t.checked;
    if (on) write(BASE_KEY, false);
    await ctx.store.setPreferences({bsvNotify: on});
    haptic('tick');
    if (on) await refreshBsv({silent: false, force: true});
    else paint();
  }
}

/** Écran des bulletins : région, cultures suivies, « Me prévenir », derniers bulletins et plus anciens. */
export function openBsv() {
  write(PENDING_KEY, []);
  const cache = bsv.readCache(placeNow().region || '');
  view = cache ? {status: 'ok', items: cache.items, at: cache.at, region: placeNow().region} : {status: 'idle', items: []};
  ctx.modal('Bulletins de santé du végétal', 'Pression régionale des maladies et ravageurs.', '<div class="bsv-screen" data-bsv-root></div>', '', 'wide');
  current = document.querySelector('[data-bsv-root]');
  if (!current) return;
  current.onclick = onClick;
  current.onchange = onChange;
  paint();
  refreshBsv({silent: false});
}

/** Ligne de la fiche parcelle : bulletin de la culture, stade estimé si l’appli le connaît. Chaîne vide si pas de région. */
export function parcelBsvHtml(parcel) {
  const place = placeNow();
  if (!place.region) return '';
  const cache = bsv.readCache(place.region);
  const b = bsv.parcelBulletin(parcel, cache?.items || [], {edition: place.edition});
  const estimate = ctx.phenologyUI?.estimate?.(parcel);
  const stage = estimate?.status === 'ok' ? estimate.stage?.name : '';
  const head = b ? `${e(b.categoryLabel)} : ${e(b.title)}${b.date && !/\d{4}/.test(b.title) ? ` · ${e(dateFr(b.date))}` : ''}`
    : cache ? 'Pas de bulletin récent pour cette culture.' : 'Bulletin non chargé : ouvrez Bulletins de santé du végétal.';
  return `<section class="bsv-parcel" aria-label="Bulletin régional">
    <p><strong>Bulletin régional</strong> ${head}</p>
    ${stage ? `<p class="bsv-note">Stade estimé : ${e(stage)}</p>` : ''}
    ${b ? `<a class="bsv-link" href="${e(b.pdf || b.link)}" target="_blank" rel="noopener">Ouvrir le PDF officiel</a>` : ''}
    <p class="bsv-note">Le bulletin donne la pression régionale. L’observation et la décision restent les vôtres.</p>
  </section>`;
}

/** Lignes de la cloche : bulletins reçus à l’ouverture et pas encore lus dans l’écran. */
export function bsvNotificationRows() {
  return bsv.bsvRowsFrom(read(PENDING_KEY, []));
}
