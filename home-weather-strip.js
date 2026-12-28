// Bloc « Ce matin » de l'accueil (style A) et carte météo compacte (style B).
// Modèle pur (sans DOM) : fenêtre de traitement du jour, repère « Maintenant », pluie sur 24 h.
// Réutilise weatherWindows (weather-decision.js) et todayWindow / weatherAge (home-story.js) sans les réécrire.
import {forecastTime} from './weather-decision.js';
import {todayWindow, weatherAge} from './home-story.js';

const HOUR = 3600000;
const valid = v => typeof v === 'number' && Number.isFinite(v);
const num = v => valid(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const nf1 = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 1});
const nf0 = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 0});
const pad = n => String(n).padStart(2, '0');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

/** « 09 h » ou « 09 h 30 » à partir d'un horodatage. */
export function hourLabel(ms) {
  const d = new Date(ms);
  return d.getMinutes() ? `${pad(d.getHours())} h ${pad(d.getMinutes())}` : `${pad(d.getHours())} h`;
}
/** « 9:41 » : heure courante de l'échelle. */
export function clockLabel(ms) {
  const d = new Date(ms);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
}
function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function nextDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}
/** Somme des précipitations de la fenêtre glissante « -1 h à +24 h » (même base que la carte météo existante). */
export function rainNext24h(weather, now = Date.now()) {
  const h = weather?.hourly || {}, times = Array.isArray(h.time) ? h.time : [];
  let sum = 0, known = false;
  times.forEach((t, i) => {
    const start = forecastTime(t, weather);
    if (start >= now - HOUR && start < now + 24 * HOUR && valid(h.precipitation?.[i])) {sum += h.precipitation[i]; known = true;}
  });
  return known ? Math.round(sum * 10) / 10 : null;
}
const sentenceCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';

// Prévisions affichées sur l'accueil : une tranche toutes les 3 h (6 tranches = 18 h, heure courante incluse) et 5 jours.
export const FORECAST_HOURS = 6, FORECAST_STEP_HOURS = 3, FORECAST_DAYS = 5;
const SKY_WORDS = [[0, 'Ciel dégagé'], [1, 'Peu nuageux'], [2, 'Partiellement nuageux'], [3, 'Couvert'], [45, 'Brouillard'], [51, 'Bruine'], [61, 'Pluie'], [71, 'Neige'], [80, 'Averses'], [95, 'Orage']];
/** Libellé de ciel à partir du code météo (WMO) ; vide si inconnu. */
export function skyWord(code) {
  const n = num(code);
  if (n === null) return '';
  let label = '';
  for (const [k, v] of SKY_WORDS) if (n >= k) label = v;
  return label;
}
/** Pictogramme d'un jour : pluie à partir de 51 (bruine, pluie, neige, averses, orage), soleil à 0-1, sinon nuages. */
export function dayIconKind(code) {
  const n = num(code);
  if (n === null) return 'cloud';
  if (n >= 51) return 'rain';
  return n <= 1 ? 'sun' : 'cloud';
}
/** Pictogramme d'une tranche horaire : pluie si ≥ 0,2 mm ou probabilité ≥ 60 %, nuages si couverture ≥ 60 %, sinon soleil. */
export function hourIconKind({rain = null, probability = null, cloud = null} = {}) {
  if ((rain !== null && rain >= 0.2) || (probability !== null && probability >= 60)) return 'rain';
  if (cloud === null) return 'cloud';
  return cloud >= 60 ? 'cloud' : 'sun';
}
/** Tranches toutes les 3 h à partir de l'heure courante (données horaires déjà chargées, sans requête). */
export function forecastHours(weather, now = Date.now()) {
  const h = weather?.hourly || {}, times = Array.isArray(h.time) ? h.time : [];
  const starts = times.map(t => forecastTime(t, weather));
  const first = new Date(now); first.setMinutes(0, 0, 0);
  const at = slot => {
    let best = -1, gap = HOUR / 2;
    starts.forEach((s, i) => { const d = Math.abs(s - slot); if (d <= gap) {gap = d; best = i;} });
    return best;
  };
  return Array.from({length: FORECAST_HOURS}, (_, k) => {
    const slot = first.getTime() + k * FORECAST_STEP_HOURS * HOUR, i = at(slot);
    const pick = arr => (i >= 0 ? num(arr?.[i]) : null);
    const temperature = pick(h.temperature_2m), rain = pick(h.precipitation);
    const probability = pick(h.precipitation_probability), cloud = pick(h.cloud_cover), wind = pick(h.wind_speed_10m);
    return {
      time: slot, label: hourLabel(slot), now: k === 0,
      temperature: temperature === null ? null : Math.round(temperature),
      rain, wind: wind === null ? null : Math.round(wind),
      icon: hourIconKind({rain, probability, cloud})
    };
  });
}
/** Jours suivants (au plus FORECAST_DAYS) : min/max, pluie cumulée, pictogramme et libellé de ciel. */
export function forecastDays(weather, now = Date.now(), count = FORECAST_DAYS) {
  const d = weather?.daily || {}, times = Array.isArray(d.time) ? d.time : [];
  const today = startOfDay(now);
  return times.slice(0, count).flatMap((t, i) => {
    const [y, m, day] = String(t).split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return [];
    const date = new Date(y, m - 1, day), code = d.weather_code?.[i];
    const max = num(d.temperature_2m_max?.[i]), min = num(d.temperature_2m_min?.[i]), rain = num(d.precipitation_sum?.[i]);
    return [{
      date: t, label: date.getTime() === today ? 'Auj.' : sentenceCase(date.toLocaleDateString('fr-FR', {weekday: 'short'})),
      icon: dayIconKind(code), sky: skyWord(code),
      max: max === null ? null : Math.round(max), min: min === null ? null : Math.round(min), rain
    }];
  });
}

/**
 * Modèle du bloc météo.
 * state : 'empty' (pas de prévision exploitable), 'stale' (prévision de plus de 6 h), 'ready'.
 * track : positions en % de la journée locale (0 h = 0, 24 h = 100) pour la piste 24 h.
 * @param {{weather?:any, now?:number, sky?:string, rule?:string}} [options]
 */
export function weatherStripModel({weather = null, now = Date.now(), sky = '', rule = 'Pulvérisation'} = {}) {
  const age = weatherAge(weather, now);
  if (!weather || age.state === 'missing' || age.state === 'old') {
    const message = age.state === 'old'
      ? `Dernière météo connue ${age.label} : trop ancienne pour décider.`
      : 'Prévisions météo pas encore chargées.';
    return {state: 'empty', message, action: 'refresh-weather', now};
  }
  const dayStart = startOfDay(now), dayEnd = nextDay(now), span = dayEnd - dayStart;
  const pos = ms => Math.min(100, Math.max(0, (ms - dayStart) / span * 100));
  const current = weather.current || {};
  const temperature = num(current.temperature_2m), wind = num(current.wind_speed_10m), humidity = num(current.relative_humidity_2m);
  const rain = rainNext24h(weather, now);
  const win = age.state === 'stale' ? null : todayWindow(weather, rule, now);
  const windowPart = win ? {
    start: win.start, end: win.end,
    left: pos(win.start), width: Math.max(0, pos(win.end) - pos(win.start))
  } : null;
  const parts = [sky, temperature === null ? '' : `${nf0.format(Math.round(temperature))} °C`, wind === null ? '' : `vent ${nf1.format(wind)} km/h`].filter(Boolean);
  const stateParts = [sky, humidity === null ? '' : `${nf0.format(Math.round(humidity))} %`].filter(Boolean);
  const detailParts = [wind === null ? '' : `Vent ${nf1.format(wind)} km/h`, rain === null ? '' : `${nf1.format(rain)} mm/24 h`].filter(Boolean);
  const windowText = windowPart ? `${hourLabel(windowPart.start)} – ${hourLabel(windowPart.end)}` : '';
  return {
    state: age.state === 'stale' ? 'stale' : 'ready',
    message: age.state === 'stale' ? `Dernière météo connue ${age.label} : à actualiser avant de décider.` : '',
    action: age.state === 'stale' ? 'refresh-weather' : '',
    now,
    temperature: temperature === null ? null : Math.round(temperature),
    humidity: humidity === null ? null : Math.round(humidity),
    wind,
    rain,
    surtitle: `Pluie ${rain === null ? '—' : nf1.format(rain)} mm/24 h · humidité ${humidity === null ? '—' : nf0.format(Math.round(humidity))} %`,
    sentence: sentenceCase(parts.join(', ')) + (parts.length ? '.' : ''),
    stateLine: stateParts.join(' · '),
    detailLine: detailParts.join(' · '),
    window: windowPart,
    windowLabel: windowPart ? `Traitement possible ${windowText}` : 'Pas de créneau favorable aujourd’hui',
    windowNote: windowPart ? 'vent faible, sec' : '',
    track: {
      left: windowPart?.left ?? 0,
      width: windowPart?.width ?? 0,
      now: pos(now),
      nowLabel: `Maintenant · ${clockLabel(now)}`
    },
    hours: age.state === 'stale' ? [] : forecastHours(weather, now),
    days: age.state === 'stale' ? [] : forecastDays(weather, now),
    ariaWindow: windowPart ? `Créneau de traitement ${windowText}` : 'Aucun créneau de traitement favorable aujourd’hui'
  };
}

const ICON_RAIN = '<path d="M7 17.5h10a4 4 0 0 0 .4-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 17.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 19.5l-.8 1.8M13 19.5l-.8 1.8M17 19.5l-.8 1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
const ICON_CLOUD = '<path d="M7 17.5h10a4 4 0 0 0 .4-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 17.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>';
const ICON_SUN = '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
const svg = (inner, cls) => `<svg class="${cls}" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false">${inner}</svg>`;
const FC_ICONS = {sun: ICON_SUN, cloud: ICON_CLOUD, rain: ICON_RAIN};
const fcIcon = kind => `<svg class="ws-fc-icon ws-fc-ico-${kind}" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">${FC_ICONS[kind] || ICON_CLOUD}</svg>`;
const tempLabel = v => v === null || v === undefined ? '—' : `${v}°`;
const rainLabel = v => v === null || v === undefined ? '—' : `${nf1.format(v)} mm`;

/** Bloc des prévisions : tranches de 3 h (heure, ciel, température, pluie) puis jours suivants (min/max, pluie). Vide sans donnée. */
function forecastHTML(model) {
  if (!model.hours?.length && !model.days?.length) return '';
  const hours = model.hours.map(h => `<li class="ws-fc-hour${h.now ? ' is-now' : ''}"${h.now ? ' aria-current="time"' : ''}><span class="ws-fc-time">${esc(h.label)}</span>${fcIcon(h.icon)}<span class="ws-fc-temp">${esc(tempLabel(h.temperature))}</span><span class="ws-fc-rain">${esc(rainLabel(h.rain))}</span></li>`).join('');
  const days = model.days.map(d => `<li class="ws-fc-day" title="${esc(d.sky)}"><span class="ws-fc-time">${esc(d.label)}</span>${fcIcon(d.icon)}<span class="ws-fc-temp"><b>${esc(tempLabel(d.max))}</b> ${esc(tempLabel(d.min))}</span><span class="ws-fc-rain">${esc(rainLabel(d.rain))}</span></li>`).join('');
  return `<div class="ws-fc"><span class="ws-fc-title">Prochaines heures</span>` +
    (hours ? `<ol class="ws-fc-hours" aria-label="Prévisions toutes les 3 heures">${hours}</ol>` : '') +
    (days ? `<span class="ws-fc-title">Jours suivants</span><ol class="ws-fc-days" aria-label="Prévisions des jours suivants">${days}</ol>` : '') +
    `</div>`;
}

function emptyHTML(model, style) {
  const cls = style === 'champ' ? 'ws-b' : 'ws-a';
  return `<section id="weather-strip" class="ws ${cls} ws-empty" data-style="${style}" aria-label="Météo">` +
    `<p class="ws-sentence">${esc(model.message)}</p>` +
    `<button type="button" class="btn-secondary ws-refresh" data-action="${esc(model.action || 'refresh-weather')}">Actualiser</button></section>`;
}

function trackHTML(model) {
  const {track} = model;
  return `<div class="ws-track" role="img" aria-label="${esc(model.ariaWindow)}">` +
    (model.window ? `<span class="ws-window" style="left:${track.left.toFixed(2)}%;width:${track.width.toFixed(2)}%"></span>` : '') +
    `<span class="ws-now" style="left:${track.now.toFixed(2)}%"></span><span class="ws-dot" style="left:${track.now.toFixed(2)}%"></span></div>`;
}

/** Style A « Terroir épuré + » : surtitre, phrase, créneau 24 h avec échelle. */
// Lien vers la météo détaillée : l'action « open-weather » était portée par la carte météo d'origine.
const OPEN_WEATHER = '<button type="button" class="text-button ws-open" data-action="open-weather">Prévisions et seuils</button>';

export function renderWeatherStripA(model) {
  if (model.state === 'empty') return emptyHTML(model, 'terroir');
  return `<section id="weather-strip" class="ws ws-a" data-style="terroir" aria-label="Ce matin : météo et créneau de traitement">` +
    `<div class="ws-a-head"><span class="ws-kicker">Ce matin</span><span class="ws-facts">${esc(model.surtitle)}</span></div>` +
    `<p class="ws-sentence">${esc(model.sentence)}</p>` +
    (model.message ? `<p class="ws-note">${esc(model.message)} <button type="button" class="text-button" data-action="refresh-weather">Actualiser</button></p>` : '') +
    forecastHTML(model) +
    `<div class="ws-slot"><div class="ws-slot-head"><span class="ws-slot-label">Créneau de traitement</span>` +
    `<b class="ws-slot-value">${esc(model.window ? `${hourLabel(model.window.start)} – ${hourLabel(model.window.end)} · ${model.windowNote}` : model.windowLabel)}</b></div>` +
    trackHTML(model) +
    `<div class="ws-scale"><span class="ws-scale-start">0 h</span><span class="ws-scale-now" style="left:${model.track.now.toFixed(2)}%">${esc(model.track.nowLabel)}</span><span class="ws-scale-end">24 h</span></div>` +
    `</div>${OPEN_WEATHER}</section>`;
}

// Une colonne : la météo tient sur une ligne ; un appui déplie le bloc entier, et l’appareil retient le choix.
export const WEATHER_FOLD_KEY = 'parcelles:home-weather';
/** « −1° · sec · 8 km/h » et le créneau de traitement ; le libellé du bouton dit tout en toutes lettres. */
export function weatherLineHTML(model, open = false) {
  if (model.state === 'empty') return '';
  const dry = model.rain === null ? '' : model.rain > 0 ? `${nf1.format(model.rain)} mm` : 'sec';
  const facts = [model.temperature === null ? '' : `${model.temperature}°`, dry].filter(Boolean).join(' · ') || 'Météo';
  const wind = model.wind === null ? '' : `<span class="ws-line-wind"> · ${esc(nf0.format(model.wind))} km/h</span>`;
  const stale = model.state === 'stale';
  const slot = stale ? 'À actualiser' : model.window ? `Traiter ${hourLabel(model.window.start).replace(/^0/, '')} – ${hourLabel(model.window.end).replace(/^0/, '')}` : 'Aucun créneau';
  const full = [model.sentence, model.rain === null ? '' : `Pluie sur 24 h : ${nf1.format(model.rain)} mm.`, `${stale ? model.message : `${model.ariaWindow}.`}`].filter(Boolean).join(' ');
  const glyph = model.hours?.[0]?.icon || (model.rain > 0.2 ? 'rain' : 'cloud');
  return `<button type="button" class="ws-line" data-action="weather-fold" aria-expanded="${open ? 'true' : 'false'}" aria-controls="weather-detail" aria-label="${esc(`Météo. ${full} Prévisions`)}">` +
    `${fcIcon(glyph)}<b>${esc(facts)}${wind}</b><span class="ws-line-slot${stale || !model.window ? '' : ' is-open'}">${esc(slot)}</span><span class="home-chevron" aria-hidden="true">›</span></button>`;
}

/** Style B « Plein champ » : carte compacte, température en grand, créneau 24 h en vert. */
export function renderWeatherStripB(model) {
  if (model.state === 'empty') return emptyHTML(model, 'champ');
  const icon = svg(model.rain && model.rain > 0.2 ? ICON_RAIN : ICON_CLOUD, 'ws-b-icon');
  return `<section id="weather-strip" class="ws ws-b" data-style="champ" aria-label="Météo et créneau de traitement">` +
    `<div class="ws-b-top"><span class="ws-b-glyph" aria-hidden="true">${icon}</span>` +
    `<span class="ws-b-temp">${model.temperature === null ? '—' : esc(model.temperature)}°</span>` +
    `<span class="ws-b-meta"><b>${esc(model.stateLine || '—')}</b><span>${esc(model.detailLine || '')}</span></span></div>` +
    (model.message ? `<p class="ws-note">${esc(model.message)} <button type="button" class="text-button" data-action="refresh-weather">Actualiser</button></p>` : '') +
    forecastHTML(model) +
    `<div class="ws-slot">${trackHTML(model)}` +
    `<div class="ws-slot-head"><b class="ws-slot-value">${esc(model.windowLabel)}</b><span class="ws-slot-note">${esc(model.windowNote)}</span></div></div>${OPEN_WEATHER}</section>`;
}

/**
 * Point d'entrée unique pour app.js : HTML du bloc météo selon le style.
 * `note` (HTML sûr) : date de la prévision, sous le bloc. `open` : bloc déplié sur une colonne (toujours visible au-delà).
 * @param {{weather?:any, now?:number, sky?:string, rule?:string, style?:'terroir'|'champ', note?:string, open?:boolean}} [options]
 */
export function weatherStripHTML(options = {}) {
  const model = weatherStripModel(options), strip = options.style === 'champ' ? renderWeatherStripB(model) : renderWeatherStripA(model);
  if (model.state === 'empty') return strip + (options.note || '');
  return `${weatherLineHTML(model, options.open)}<div id="weather-detail" class="ws-detail${options.open ? ' is-open' : ''}">${strip}${options.note || ''}</div>`;
}
