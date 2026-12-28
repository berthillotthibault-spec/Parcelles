// « Ma campagne en trente secondes » (10.64) : ouvert depuis la carte « Ma campagne » de l'accueil. Le plan de la ferme se
// remplit travail après travail, puis le bilan et une image à partager. Règles et calculs dans campaign-film.js.
import {ctx} from './app-context.js';
import {loadSheet} from './lazy-styles.js';
import {safeFileName, sharePdf} from './pdf-lite.js';
import {html, raw} from './safe-html.js';
import {FILM_SECONDS, campaignFilm, filmCampaigns, frameAt, imageLines} from './campaign-film.js';

const PLAY = raw('<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6L19 12z"/></svg>');
const PAUSE = raw('<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>');
const IMAGE = {width: 1080, height: 1350, top: 240, plan: 690};
const still = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
const number = value => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 0}).format(value);
const colorOf = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export async function openCampaignFilm({campaign = ''} = {}) {
  const state = ctx.state(), ids = filmCampaigns(state), chosen = ids.includes(campaign) ? campaign : ids[0];
  if (!chosen) { ctx.toast('Pas encore assez de travaux terminés pour rejouer une campagne.'); return; }
  await loadSheet('campaign-film.css');
  const role = ctx.cloudRole?.() || 'owner', film = campaignFilm(state, {campaign: chosen, role});
  ctx.modal(`Ma campagne ${chosen}`, 'L’année rejouée sur votre ferme.', String(body(film, ids)), String(html`<button type="button" class="button primary" data-cf-share>Partager l’image</button>`), 'cf-modal');
  start(film, state);
}

function body(film, ids) {
  const figure = (key, label) => html`<div><dt>${label}</dt><dd data-cf="${key}">0</dd></div>`;
  return html`<div class="cf">
    <div class="cf-stage"><svg viewBox="${film.box.join(' ')}" role="img" aria-label="Plan de la ferme, parcelles remplies au fil des travaux">
      ${film.parcels.map(p => html`<path d="${p.d}" data-id="${p.id}" style="--crop:${p.color}"></path>`)}</svg>
      <p class="cf-month" data-cf="month"></p><p class="cf-caption" data-cf="caption"></p></div>
    <div class="cf-bar"><button type="button" class="cf-play" data-cf-play aria-label="Lire"></button>
      <input type="range" min="0" max="${FILM_SECONDS}" step="0.1" value="0" aria-label="Moment de la campagne" data-cf-seek></div>
    <dl class="cf-figures">${figure('works', 'travaux')}${figure('hectares', 'ha travaillés')}${film.totals.tonnes > 0 ? figure('tonnes', 't récoltées') : ''}</dl>
    <div class="cf-end">${film.totals.margin === null ? '' : html`<label class="cf-margin"><input type="checkbox" data-cf-margin><span>Montrer la marge</span><output data-cf="margin">•••• €</output></label>`}
      <ul class="cf-crops">${film.crops.slice(0, 6).map(c => html`<li style="--crop:${c.color}">${c.culture} <b>${number(c.hectares)} ha</b></li>`)}</ul>
      ${ids.length > 1 ? html`<label class="cf-year">Autre campagne<select data-cf-year>${ids.map(id => html`<option${id === film.campaign ? raw(' selected') : ''}>${id}</option>`)}</select></label>` : ''}</div>
    <p class="sr-only" role="status" data-cf="live"></p></div>`;
}

function start(film, state) {
  const root = document.querySelector('#modal-root .cf'), $ = selector => root.querySelector(selector), set = (key, text) => { const el = $(`[data-cf="${key}"]`); if (el && el.textContent !== text) el.textContent = text; };
  const seek = $('[data-cf-seek]'), play = $('[data-cf-play]'), share = document.querySelector('#modal-root [data-cf-share]');
  const paths = new Map([...root.querySelectorAll('path')].map(path => [path.dataset.id, path]));
  let at = 0, playing = false, last = 0, shown = '', file = null, making = 0;

  function show(t) {
    at = Math.min(FILM_SECONDS, Math.max(0, t));
    const frame = frameAt(film, at), key = `${frame.scene?.at ?? 0}|${frame.active.length}|${frame.done}`;
    seek.value = String(at); seek.style.setProperty('--p', `${at / FILM_SECONDS * 100}%`);
    if (key === shown) return;
    shown = key;
    for (const [id, path] of paths) { path.style.fillOpacity = String(frame.fill[id]); path.classList.toggle('is-now', frame.active.includes(id)); }
    set('month', frame.done ? film.campaign : frame.month); set('caption', frame.done ? '' : frame.caption);
    for (const figure of ['works', 'hectares', 'tonnes']) set(figure, number(frame[figure]));
    seek.setAttribute('aria-valuetext', frame.scene ? `${frame.month}, ${frame.caption}` : frame.month);
    root.classList.toggle('is-done', frame.done);
    if (frame.done) set('live', imageLines(film).map(line => line.join(' ')).join(', '));
  }
  function toggle(on) {
    playing = on; last = 0;
    play.innerHTML = String(on ? PAUSE : PLAY); play.setAttribute('aria-label', on ? 'Mettre en pause' : at >= FILM_SECONDS ? 'Revoir' : 'Lire');
    if (on) requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!playing || !root.isConnected) return;
    show(at + (last ? Math.min(.1, (now - last) / 1000) : 0)); last = now; // onglet masqué puis revenu : on reprend, sans saut
    if (at >= FILM_SECONDS) toggle(false); else requestAnimationFrame(tick);
  }
  // L'image est prête avant le geste : sur iPhone, le partage doit partir du toucher lui-même.
  async function prepare() {
    const turn = ++making, blob = await drawImage(film, state, {margin: Boolean($('[data-cf-margin]')?.checked)}).catch(() => null);
    if (turn === making) file = blob && new File([blob], `${safeFileName(`Ma campagne ${film.campaign}`)}.png`, {type: 'image/png'});
  }
  play.onclick = () => { if (!playing && at >= FILM_SECONDS) show(0); toggle(!playing); };
  seek.oninput = () => { toggle(false); show(Number(seek.value)); play.setAttribute('aria-label', at >= FILM_SECONDS ? 'Revoir' : 'Lire'); };
  $('[data-cf-year]')?.addEventListener('change', event => { playing = false; openCampaignFilm({campaign: event.target.value}); });
  $('[data-cf-margin]')?.addEventListener('change', event => { set('margin', event.target.checked ? `${number(film.totals.margin)} €` : '•••• €'); prepare(); });
  share.onclick = async () => {
    if (!file) await prepare();
    if (!file) { ctx.toast('L’image n’a pas pu être préparée sur cet appareil.', 'error'); return; }
    const outcome = await sharePdf(file, {title: `Ma campagne ${film.campaign}`});
    if (outcome === 'downloaded') ctx.toast('Image enregistrée dans vos téléchargements.');
  };
  // Mouvement réduit : le bilan d'abord, la lecture reste possible.
  show(still() ? FILM_SECONDS : 0); toggle(!still()); prepare();
}

/** Image verticale 1080 × 1350 : le plan aux couleurs des cultures et les chiffres, sans montant sauf demande. */
async function drawImage(film, state, {margin = false} = {}) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), {width, height, top, plan} = IMAGE, side = 72;
  const family = getComputedStyle(document.body).fontFamily, text = colorOf('--c-night-text'), soft = colorOf('--c-pebble');
  const font = (size, weight) => { c.font = `${weight} ${size}px ${family}`; };
  canvas.width = width; canvas.height = height;
  c.fillStyle = colorOf('--c-forest'); c.fillRect(0, 0, width, height);
  c.fillStyle = text; font(76, 700); c.fillText(`Ma campagne ${film.campaign}`, side, 140);
  c.fillStyle = soft; font(36, 500); c.fillText(state.exploitation?.nom || 'Mon exploitation', side, 200, width - 2 * side);
  const big = campaignFilm(state, {campaign: film.campaign, role: 'viewer', width: width - 2 * side, height: plan});
  c.save(); c.translate(side - big.box[0] + (width - 2 * side - big.box[2]) / 2, top - big.box[1] + (plan - big.box[3]) / 2); c.lineWidth = 2; c.strokeStyle = colorOf('--c-forest'); c.lineJoin = 'round';
  for (const p of big.parcels) { const path = new Path2D(p.d); c.fillStyle = p.color; c.fill(path); c.stroke(path); }
  c.restore();
  // Légende sur deux lignes au plus, les cultures les plus étendues d'abord.
  let x = side, row = 0; font(30, 500);
  for (const crop of film.crops) {
    const wide = c.measureText(crop.culture).width + 34 + 36;
    if (x + wide > width - side) { if (row) break; row = 1; x = side; }
    c.fillStyle = crop.color; c.beginPath(); c.arc(x + 11, 984 + row * 48, 11, 0, 7); c.fill(); c.fillStyle = text; c.fillText(crop.culture, x + 34, 995 + row * 48); x += wide;
  }
  const lines = imageLines(film, {margin}), cell = (width - 2 * side) / (lines.length > 3 ? 2 : lines.length);
  lines.forEach(([value, label], i) => {
    const left = side + (i % (lines.length > 3 ? 2 : lines.length)) * cell, y = 1130 + (lines.length > 3 ? Math.floor(i / 2) * 100 - 20 : 0);
    c.fillStyle = text; font(lines.length > 3 ? 54 : 68, 700); c.fillText(value, left, y); c.fillStyle = soft; font(30, 500); c.fillText(label, left, y + (lines.length > 3 ? 38 : 46));
  });
  c.fillStyle = soft; font(28, 500); c.fillText('Fait avec Parcelles', side, height - 48);
  return new Promise((resolve, reject) => { canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('image'))), 'image/png'); });
}
