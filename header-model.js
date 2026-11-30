// En-tête du téléphone : modèle pur (sans DOM), testé par test-header-model.mjs.
// Le rendu (ids, textes, data-tone, data-count) est appliqué par app.js (voir fragments/entete/HOOKS.md).
import {campaignFor} from './utils.js';

const DEFAULT_FARM = 'Mon exploitation';
const NBSP = ' ';
// Séparateur : espace insécable avant le point, espace normal après. Une ligne ne peut se couper qu'après « · ».
const SEP = `${NBSP}· `;
const SYNC_LABELS = {ok: 'À jour', pending: 'Synchro en cours', offline: 'Hors ligne', local: `100${NBSP}% local`};

const pad = n => String(n).padStart(2, '0');
const localDay = now => {
  const d = new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now());
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// « 2026-11-24 » -> « mar. 24 nov. » (fuseau UTC pour éviter tout décalage d'un jour).
// Les espaces de la date sont insécables : une date ne peut plus être coupée au milieu (« mar. 24 / nov. »).
export function headerDateLabel(day) {
  const value = String(day || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const d = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'}).format(d).replace(/\u0020/g, NBSP);
}

// Météo du jour à partir du résumé de remote-ai.js (weatherSummary) : « 14 °C · Pluie prévue ».
// Renvoie '' si aucune donnée pour aujourd'hui (le sous-titre se réduit alors à date · campagne).
export function headerWeatherLabel(summary, today) {
  if (!summary || !Array.isArray(summary.days)) return '';
  const day = summary.days.find(d => d && d.date === today);
  if (!day) return '';
  const temp = Number(summary.current?.temperature);
  const rain = (Number.isFinite(day.rainMm) && day.rainMm >= 1) || (Number.isFinite(day.rainProbability) && day.rainProbability >= 60);
  const gust = Number.isFinite(day.gustKmh) ? day.gustKmh : day.windKmh;
  const sky = rain ? `Pluie${NBSP}prévue` : Number.isFinite(gust) && gust >= 70 ? `Vent${NBSP}fort` : `Pas${NBSP}de${NBSP}pluie`;
  return Number.isFinite(temp) ? `${Math.round(temp)}${NBSP}°C${SEP}${sky}` : sky;
}

// Modèle complet de l'en-tête. `today` est une date locale « AAAA-MM-JJ » (grazingDate(new Date())).
export function buildHeaderModel({farmName, weather = null, today, now, sync = 'ok', notifications = 0} = {}) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) ? today : localDay(now);
  const farm = String(farmName || '').trim() || DEFAULT_FARM;
  const meteo = headerWeatherLabel(weather, day);
  const dateLabel = headerDateLabel(day);
  const campaign = campaignFor(day);
  const tone = Object.prototype.hasOwnProperty.call(SYNC_LABELS, sync) ? sync : 'ok';
  const count = Math.max(0, Math.floor(Number(notifications) || 0));
  return {
    farmName: farm,
    // Style A « Terroir épuré + » : titre serif + sous-ligne « météo · date · campagne ».
    subtitleA: [meteo, dateLabel, campaign].filter(Boolean).join(SEP),
    // Style B « Plein champ » : « Mon exploitation · météo » puis « À jour · date · campagne ».
    titleMeteoB: meteo ? `${SEP}${meteo}` : '',
    subtitleB: [SYNC_LABELS[tone], dateLabel, campaign].filter(Boolean).join(SEP),
    syncTone: tone,
    syncLabel: SYNC_LABELS[tone],
    notifCount: count,
    notifLabel: count > 99 ? '99+' : String(count),
    campaign,
    dateLabel,
    meteo,
  };
}
