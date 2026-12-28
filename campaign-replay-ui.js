// Écran « Rejouer la campagne » (10.67.0), chargé à l'ouverture : carte qui se colore d'août à juillet, curseur, export
// en image ou en vidéo, bilan d'une page. Lecture seule : rien n'est enregistré dans les données.
import {downloadBlob, escapeHtml as e, formatNumber} from './utils.js';
import {localDay} from './home-priorities.js';
import {campaignReview, cropRows, dayIso, figuresAt, lastEvents, monthStarts, openingCampaign, replayCampaigns, replayModel, replayPace, weeklyBars} from './campaign-replay.js';
import {PALETTES, POSTER, buildScene, drawMap, drawPoster, eventText, farmRatio, hectares} from './campaign-replay-draw.js';
import {figuresHtml} from './result-first.js';
import {loadSheet} from './lazy-styles.js';
import {baseLayerDefinition} from './basemaps.js';

const TITLE = 'Rejouer la campagne';
const PREF_KEY = 'parcelles:replay';
const VIDEO = Object.freeze({width: 720, height: 900, hold: 2, rate: 30, bits: 5e6});
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
const readPref = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch { return {}; } };
const writePref = value => { try { localStorage.setItem(PREF_KEY, JSON.stringify(value)); } catch {} };
const longDate = iso => new Intl.DateTimeFormat('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(`${iso}T12:00:00`)).replace(/^1 /, '1er ');

/** Format vidéo que ce navigateur sait écrire : MP4 d'abord, le seul que toutes les messageries lisent. */
export function videoFormat(Recorder = globalThis.MediaRecorder) {
  if (typeof Recorder?.isTypeSupported !== 'function') return null;
  const type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => Recorder.isTypeSupported(t));
  return type ? {type, extension: type.startsWith('video/mp4') ? 'mp4' : 'webm'} : null;
}

export function createCampaignReplayUI({state, modal, toast, doc = globalThis.document}) {
  let view = null;
  const root = () => doc.querySelector('.rp');
  const $ = selector => root()?.querySelector(selector) || null;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark = () => getComputedStyle(doc.documentElement).colorScheme.includes('dark');
  const fonts = () => { const style = getComputedStyle(doc.body); return {text: style.fontFamily || 'sans-serif', title: style.getPropertyValue('--font-serif').trim() || style.fontFamily}; };

  async function open(campaign = null) {
    await loadSheet('campaign-replay.css');
    const data = state(), today = localDay(), campaigns = replayCampaigns(data, today);
    const chosen = campaigns.includes(campaign) ? campaign : openingCampaign(data, today), model = replayModel(data, {campaign: chosen, today}), pref = readPref();
    stop();
    view = {model, pace: replayPace(model), day: model.last, names: pref.names !== false, photo: pref.photo === true, images: new Map(), scene: null, playing: false, frame: 0, recording: null, urls: []};
    modal(TITLE, `Campagne ${chosen}`, model.parcels.some(p => p.geometry) ? pageHtml(campaigns, chosen) : `<div class="empty-state">Dessinez ou importez d’abord une parcelle : le film se joue sur vos contours.</div>`, '', 'large');
    if (!root()) return;
    bind();
    // Le film part tout seul, sauf si les animations sont réduites ou s'il n'y a rien à montrer.
    if (model.events.length && !calm()) { view.day = 0; show(); play(); } else show();
  }

  function pageHtml(campaigns, chosen) {
    const {model, names, photo} = view, bars = weeklyBars(model), step = 100 / bars.length;
    const chips = campaigns.length < 2 ? '' : `<div class="chip-choices" role="group" aria-label="Campagne">${campaigns.map(c =>
      `<button type="button" class="choice-chip${c === chosen ? ' is-on' : ''}" data-rp="campaign" data-value="${e(c)}" aria-pressed="${c === chosen}">${e(c)}</button>`).join('')}</div>`;
    const track = `<svg class="rp-bars" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">${bars.map((v, i) =>
      v ? `<rect x="${(i * step + step * .12).toFixed(2)}" y="${(24 - 3 - v * 21).toFixed(2)}" width="${(step * .76).toFixed(2)}" height="${(3 + v * 21).toFixed(2)}"/>` : '').join('')}</svg>`;
    const months = monthStarts(model.campaign).map(m => `<span style="left:${(m.day / model.days * 100).toFixed(2)}%"${m.day > model.last ? ' class="is-future"' : ''}>${e(m.label.slice(0, 1).toUpperCase())}</span>`).join('');
    const crops = cropRows(model).map(r => `<li><i style="background:${e(r.color)}"></i>${e(r.label)} <small>${hectares(r.area)}</small></li>`).join('');
    return `<div class="rp" style="--rp-ratio:${Math.max(.6, Math.min(3, farmRatio(model))).toFixed(2)}">${chips}
<div class="rp-stage"><canvas class="rp-canvas" role="img" aria-label="Plan des parcelles"></canvas></div>
<div class="rp-now"><strong class="rp-date"></strong><span class="rp-event" role="status"></span></div>
<div class="rp-time"><button type="button" class="rp-play" data-rp="play" aria-label="Lire"></button>
<div class="rp-track">${track}<input type="range" min="0" max="${model.days}" step="1" aria-label="Date de la campagne"><div class="rp-months" aria-hidden="true">${months}</div></div></div>
<div class="rp-figures"></div>
<ul class="rp-legend" aria-label="Cultures de la campagne" style="--rp-straw:${palette().straw};--rp-bare:${palette().bare}">${crops}<li><i class="is-harvested"></i>Récolté</li><li><i class="is-bare"></i>Sol nu</li></ul>
<section class="more-links rp-keep"><h3>Garder ou envoyer</h3><div class="stack-list">
${row('image', 'Image', 'La carte, les chiffres et les cultures')}
${videoFormat() ? row('video', 'Vidéo', `${Math.round(view.pace.seconds + VIDEO.hold)} secondes, à envoyer à un associé ou à un propriétaire`) : ''}
${row('review', 'Bilan d’une page', 'Cultures, rendements, travaux par mois ; aucun montant')}
</div><div class="rp-ready" aria-live="polite"></div></section>
<div class="rp-options"><label class="check-row"><input type="checkbox" data-rp-option="names"${names ? ' checked' : ''}> Noms des parcelles</label>
<label class="check-row"><input type="checkbox" data-rp-option="photo"${photo ? ' checked' : ''}> Photo aérienne (connexion nécessaire)</label></div>
<p class="form-note">Seuls les travaux notés comme faits sont rejoués. Une culture dont le semis n’est pas noté s’affiche dès le 1er août.</p></div>`;
  }
  const row = (id, label, detail) => `<button type="button" class="menu-row" data-rp="${id}"><span><strong>${label}</strong><small>${detail}</small></span><b aria-hidden="true">›</b></button>`;

  function bind() {
    const box = root(), range = $('input[type="range"]'), stage = $('.rp-stage');
    box.addEventListener('click', event => { const control = event.target.closest('[data-rp]'); if (control && box.contains(control)) act(control.dataset.rp, control); });
    box.addEventListener('change', event => { const name = event.target.dataset.rpOption; if (name) option(name, event.target.checked); });
    // Lu avant la pause : elle redessine l'écran et remet le curseur sur le jour du film.
    range.addEventListener('input', () => { const day = Number(range.value); pause(); view.day = Math.min(view.model.last, day); show(); });
    range.addEventListener('change', () => say());
    const observer = new ResizeObserver(() => { if (!stage.isConnected) { observer.disconnect(); return; } layout(); show(); });
    observer.observe(stage);
    layout();
  }

  function layout() {
    const canvas = $('.rp-canvas');
    if (!canvas || !view) return;
    const {width, height} = canvas.parentElement.getBoundingClientRect(), density = Math.min(2, globalThis.devicePixelRatio || 1);
    if (!width || !height) return;
    canvas.width = Math.round(width * density); canvas.height = Math.round(height * density);
    view.density = density;
    view.scene = buildScene(view.model, {width, height, density, tileUrl: view.photo ? photoUrl() : ''});
    if (view.photo) loadPhoto(view.scene).then(ok => { if (!ok && view?.photo) toast('Photo aérienne indisponible : le plan reste sans fond.', 'warning'); show(); });
  }
  const photoUrl = () => baseLayerDefinition('ign-photo')?.url || '';
  /** Images du fond, gardées d'une taille à l'autre. Sans réseau ou refusées : le plan reste lisible sans elles. */
  async function loadPhoto(scene) {
    const images = view.images;
    const results = await Promise.all(scene.tiles.map(tile => images.has(tile.url) ? true : new Promise(resolve => {
      const picture = new Image(), done = ok => { clearTimeout(timer); if (ok) images.set(tile.url, picture); resolve(ok); }, timer = setTimeout(() => done(false), 8000);
      picture.crossOrigin = 'anonymous'; picture.onload = () => done(true); picture.onerror = () => done(false); picture.src = tile.url;
    })));
    return results.some(Boolean);
  }

  const palette = () => PALETTES[dark() ? 'sombre' : 'clair'];
  function show() {
    const canvas = $('.rp-canvas');
    if (!canvas || !view?.scene) return;
    const {model, day, playing} = view, whole = Math.floor(day), ctx = canvas.getContext('2d');
    ctx.setTransform(view.density, 0, 0, view.density, 0, 0);
    drawMap(ctx, view.scene, model, playing ? day : whole, {palette: palette(), names: view.names, images: view.photo ? view.images : null, moving: playing, font: fonts().text, highlight: whole < model.last});
    if (view.shown === whole && view.shownPlaying === playing) return;
    view.shown = whole; view.shownPlaying = playing;
    const date = longDate(dayIso(model.campaign, whole)), figures = figuresAt(model, whole), range = $('input[type="range"]'), button = $('.rp-play');
    $('.rp-date').textContent = date;
    range.value = String(whole);
    range.setAttribute('aria-valuetext', date);
    root().style.setProperty('--rp-at', `${whole / model.days * 100}%`);
    button.innerHTML = playing ? PAUSE : PLAY;
    button.setAttribute('aria-label', playing ? 'Pause' : 'Lire');
    $('.rp-figures').innerHTML = figuresHtml([
      {value: formatNumber(figures.works), label: figures.works > 1 ? 'travaux faits' : 'travail fait'},
      {value: hectares(figures.sown), label: 'semés'}, {value: hectares(figures.harvested), label: 'récoltés'}
    ]);
    say(playing);
  }
  // Pendant la lecture, le texte change sans être annoncé : la zone n'est « status » qu'à l'arrêt.
  function say(silent = false) {
    const line = $('.rp-event');
    if (!line) return;
    line.setAttribute('aria-live', silent ? 'off' : 'polite');
    line.textContent = eventText(lastEvents(view.model, Math.floor(view.day)));
  }

  function play() {
    if (!view || view.playing || view.recording) return;
    const {model, pace} = view;
    if (view.day >= model.last) view.day = 0;
    if (calm()) return stepMonth();
    view.playing = true;
    let start = null;
    const from = pace.progressOf(view.day);
    const tick = now => {
      if (!view?.playing) return;
      if (!$('.rp-canvas')) return stop();
      start ??= now;
      const p = from + (now - start) / 1000 / pace.seconds;
      view.day = pace.dayAt(p);
      if (p >= 1) { view.day = model.last; pause(); return; }
      show();
      view.frame = requestAnimationFrame(tick);
    };
    view.frame = requestAnimationFrame(tick);
    show();
  }
  /** Animations réduites : « Lire » avance d'un mois à la fois, sans glissement. */
  function stepMonth() {
    const next = monthStarts(view.model.campaign).map(m => m.day - 1).find(day => day > view.day) ?? view.model.last;
    view.day = Math.min(view.model.last, next);
    show();
  }
  function pause() { if (!view) return; view.playing = false; cancelAnimationFrame(view.frame); show(); }
  function stop() {
    if (!view) return;
    view.playing = false;
    cancelAnimationFrame(view.frame);
    view.recording?.cancel();
    view.urls.forEach(url => URL.revokeObjectURL(url));
    view = null;
  }

  function option(name, value) {
    view[name] = value;
    writePref({names: view.names, photo: view.photo});
    if (name === 'photo') layout();
    show();
  }
  function act(name, control) {
    if (name === 'play') return view.playing ? pause() : play();
    if (name === 'campaign') return open(control.dataset.value);
    if (view.recording && name !== 'cancel') return undefined;
    if (name === 'image') return image().catch(failed);
    if (name === 'video') return video().catch(failed);
    if (name === 'review') return review().catch(failed);
    if (name === 'cancel') return view.recording?.cancel();
    if (name === 'share') return share();
    if (name === 'save') return downloadBlob(view.file.name, view.file);
    return undefined;
  }
  const failed = error => { console.warn('[Parcelles] film de campagne', error); toast('L’export n’a pas abouti. Réessayez, ou prenez l’image.', 'error'); };

  /** Scène d'export au format de l'affiche, dans les couleurs claires : la même sur tous les appareils. */
  async function poster(scale) {
    const f = fonts(), model = view.model, scene = buildScene(model, {width: POSTER.map.width, height: POSTER.map.height, density: scale, pad: .035, tileUrl: view.photo ? photoUrl() : ''});
    const photo = view.photo && await loadPhoto(scene), canvas = doc.createElement('canvas');
    await Promise.all([doc.fonts?.load?.(`400 76px ${f.title}`), doc.fonts?.load?.(`600 30px ${f.text}`)]).catch(() => {});
    canvas.width = POSTER.width * scale; canvas.height = POSTER.height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    return {canvas, draw: (day, options = {}) => drawPoster(ctx, {model, scene, day, palette: PALETTES.clair, fonts: f, names: view?.names !== false, images: photo ? view?.images : null, credit: photo ? 'Photo aérienne © IGN' : '', ...options})};
  }
  // Écran quitté, autre campagne ouverte ou second appui pendant la préparation : l'export en cours n'a plus lieu d'être.
  const left = mine => view !== mine || Boolean(mine.recording) || !$('.rp-ready');
  const fileName = extension => `campagne-${view.model.campaign.replace('/', '-')}.${extension}`;

  async function image() {
    pause();
    const mine = view, sheet = await poster(1);
    if (left(mine)) return;
    sheet.draw(Math.floor(view.day));
    const blob = await new Promise(resolve => sheet.canvas.toBlob(resolve, 'image/png'));
    if (left(mine)) return;
    if (!blob) throw new Error('image vide');
    ready(new File([blob], fileName('png'), {type: 'image/png'}), 'Image prête');
  }

  /** La vidéo s'enregistre en temps réel, dans la page : on voit ce qu'on enverra, et on peut arrêter. */
  async function video() {
    pause();
    const mine = view, {model, pace} = mine, format = videoFormat(), sheet = await poster(VIDEO.width / POSTER.width);
    if (left(mine)) return;
    const box = $('.rp-ready');
    sheet.canvas.className = 'rp-film';
    box.innerHTML = '<p><strong>Enregistrement…</strong> <span class="rp-left"></span></p><button type="button" class="button secondary" data-rp="cancel">Arrêter</button>';
    box.prepend(sheet.canvas);
    box.scrollIntoView({block: 'nearest'});
    sheet.draw(0, {film: true, moving: true});
    const recorder = new MediaRecorder(sheet.canvas.captureStream(VIDEO.rate), {mimeType: format.type, videoBitsPerSecond: VIDEO.bits}), chunks = [];
    let cancelled = false, frame = 0;
    const ended = new Promise((resolve, reject) => { recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); }; recorder.onstop = resolve; recorder.onerror = event => reject(event.error || new Error('enregistrement')); });
    const finish = () => { cancelAnimationFrame(frame); doc.removeEventListener('visibilitychange', hidden); if (recorder.state !== 'inactive') recorder.stop(); };
    const cancel = () => { cancelled = true; finish(); };
    // Écran éteint ou autre appli : les images s'arrêtent, le fichier serait figé.
    const hidden = () => { if (doc.hidden) { cancel(); toast('Vidéo arrêtée : gardez l’écran ouvert pendant l’enregistrement.', 'warning'); } };
    doc.addEventListener('visibilitychange', hidden);
    mine.recording = {cancel};
    recorder.start(500);
    const total = pace.seconds + VIDEO.hold, start = performance.now(), countdown = $('.rp-left');
    const tick = now => {
      if (cancelled) return;
      if (!sheet.canvas.isConnected) return cancel();
      const seconds = Math.max(0, now - start) / 1000, p = seconds / pace.seconds;
      sheet.draw(p < 1 ? pace.dayAt(p) : model.last, {film: true, moving: p < 1});
      countdown.textContent = `${Math.max(1, Math.ceil(total - seconds))} s`;
      if (seconds >= total) return finish();
      frame = requestAnimationFrame(tick);
      return undefined;
    };
    frame = requestAnimationFrame(tick);
    try { await ended; } finally { mine.recording = null; }
    if (left(mine)) return;
    if (cancelled) { box.replaceChildren(); return; }
    const type = format.type.split(';')[0], blob = new Blob(chunks, {type});
    if (!blob.size) throw new Error('vidéo vide');
    ready(new File([blob], fileName(format.extension), {type}), 'Vidéo prête', format.extension === 'webm' ? 'Format WebM : certains téléphones ne le lisent pas. Sur un navigateur récent, la vidéo sort en MP4.' : '');
  }

  function ready(file, title, note = '') {
    const box = $('.rp-ready'), url = URL.createObjectURL(file), canShare = Boolean(navigator.canShare?.({files: [file]}));
    view.urls.push(url); view.file = file;
    const media = file.type.startsWith('image/') ? `<img src="${url}" alt="Aperçu : campagne ${e(view.model.campaign)}">` : `<video src="${url}" controls playsinline muted></video>`;
    box.innerHTML = `${media}<p><strong>${e(title)}</strong> <span>${formatNumber(Math.round(file.size / 104857.6) / 10)} Mo</span></p>${note ? `<p class="form-note">${e(note)}</p>` : ''}`
      + `<div class="rp-actions">${canShare ? '<button type="button" class="button primary" data-rp="share">Envoyer</button>' : ''}<button type="button" class="button ${canShare ? 'secondary' : 'primary'}" data-rp="save">Enregistrer</button></div>`;
    box.scrollIntoView({block: 'nearest', behavior: calm() ? 'auto' : 'smooth'});
  }
  async function share() {
    try { await navigator.share({files: [view.file], title: `Campagne ${view.model.campaign}`}); }
    catch (error) { if (error?.name !== 'AbortError') toast('Envoi impossible : enregistrez le fichier, puis joignez-le à votre message.', 'error'); }
  }

  async function review() {
    pause();
    const {model} = view;
    const [{campaignReviewHtml, campaignReviewPdf, reviewTitle}, {assetBase, openPrintable}] = await Promise.all([import('./campaign-review.js'), import('./dossier-ui.js')]);
    const bilan = campaignReview(state(), model), title = reviewTitle(bilan);
    openPrintable(campaignReviewHtml(model, bilan, {assetBase: assetBase()}), title, {pdf: {name: `${title}.pdf`, make: () => campaignReviewPdf(model, bilan)}});
  }

  return {open};
}
