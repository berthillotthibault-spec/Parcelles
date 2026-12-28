// Rejouer la campagne (10.67.0) : logique pure, sans carte ni écran.
// Une campagne va du 1er août au 31 juillet. Chaque parcelle passe par des états datés (sol nu, culture en place,
// couvert, récoltée), tirés des seuls travaux enregistrés comme faits : rien n'est supposé entre deux dates.
import {campaignFor, geometryAreaHa, toNumber} from './utils.js';
import {cultureColor, isCoverName} from './crop-colors.js';
import {sownCropOf, typeFamily} from './quick-entry.js';
import {isMeadowParcel} from './grazing.js';
import {YIELD_UNITS, economicsFor, harvestMeasure} from './measured-yield.js';

const DAY = 864e5;
const alive = (state, key) => (state?.[key] || []).filter(row => row && !row.deletedAt);
const isDone = work => ['Terminé', 'Terminée'].includes(work.status || 'Terminé');
const dayOf = value => String(value || '').slice(0, 10);
const utc = iso => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
export const MONTHS = Object.freeze(['août', 'sept.', 'oct.', 'nov.', 'déc.', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.']);

/** Premier et dernier jour d'une campagne « 2026/27 ». */
export function campaignBounds(campaign) {
  const year = Number(String(campaign).slice(0, 4));
  return {start: `${year}-08-01`, end: `${year + 1}-07-31`, days: Math.round((Date.UTC(year + 1, 6, 31) - Date.UTC(year, 7, 1)) / DAY)};
}
export const dayIndex = (campaign, iso) => Math.round((utc(iso) - utc(campaignBounds(campaign).start)) / DAY);
export const dayIso = (campaign, index) => new Date(utc(campaignBounds(campaign).start) + Math.round(index) * DAY).toISOString().slice(0, 10);
/** Début de chaque mois en jours depuis le 1er août, pour l'échelle du temps. */
export function monthStarts(campaign) {
  const year = Number(String(campaign).slice(0, 4));
  return MONTHS.map((label, i) => ({label, day: Math.round((Date.UTC(year, 7 + i, 1) - Date.UTC(year, 7, 1)) / DAY)}));
}
const previous = campaign => { const year = Number(String(campaign).slice(0, 4)); return `${year - 1}/${String(year).slice(-2)}`; };

/** Une prairie se fauche et se pâture : la récolte ne la vide pas. */
const STAYS = /prairie|luzerne|trefle|herbe|ray ?grass|vigne|verger/;
const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const staysGreen = crop => STAYS.test(plain(crop));
/** Travaux qui remettent le sol à nu : la culture ou le couvert d'avant n'est plus là. */
const CLEARS = /dechaum|labour|broyage (des |du )?(cannes|couvert|chaumes)|destruction/;

/** Culture nommée par le travail de récolte (« Récolte maïs grain »), sinon '' (« Moisson »). */
const HARVEST_WORD = /^(récolte|moisson|battage|ensilage|arrachage)\s+(de la |de l['’]|du |des |de |d['’])?/i;
const reapedCrop = (type, known) => HARVEST_WORD.test(type) ? sownCropOf(type.replace(HARVEST_WORD, 'Semis '), known) : '';
const NEW_YEAR = 153;

function phasesOf({crop, before, works, meadow}) {
  if (meadow || staysGreen(crop)) return [{from: 0, state: 'crop', crop}];
  const sowings = works.filter(w => w.family === 'seed' && !w.cover), harvests = works.filter(w => w.family === 'harvest');
  const sown = sowings[0]?.day ?? null, reaped = harvests[0]?.day ?? null;
  const phases = [];
  // Récolte avant tout semis : la culture qu'elle nomme, sinon celle d'avant si l'on est encore à l'automne.
  const early = reaped !== null && (sown === null || reaped < sown);
  const carried = early ? harvests[0].crop || (reaped < NEW_YEAR && !staysGreen(before) ? before : '') || crop : '';
  if (carried) phases.push({from: 0, state: 'crop', crop: carried});
  else if (sown === null && crop) phases.push({from: 0, state: 'crop', crop});
  else phases.push({from: 0, state: 'bare', crop: ''});
  for (const w of works) {
    const now = phases[phases.length - 1];
    if (w.family === 'seed') phases.push({from: w.day, state: w.cover ? 'cover' : 'crop', crop: w.cover ? 'Couvert' : w.crop || crop});
    else if (w.family === 'harvest' && now.state === 'crop') phases.push({from: w.day, state: 'harvested', crop: now.crop});
    else if (now.state !== 'crop' && now.state !== 'bare' && CLEARS.test(plain(w.type))) phases.push({from: w.day, state: 'bare', crop: ''});
  }
  return phases;
}

/**
 * Tout ce qu'il faut pour rejouer une campagne.
 * @param {any} state @param {{campaign?: string, today?: string}} [options]
 */
export function replayModel(state, {campaign = campaignFor(), today = dayOf(new Date().toISOString())} = {}) {
  const bounds = campaignBounds(campaign), last = Math.max(0, Math.min(bounds.days, dayIndex(campaign, today)));
  const all = alive(state, 'parcelles').filter(p => !p.archived), mine = all.filter(p => p.ownershipType !== 'service');
  const list = mine.length ? mine : all, known = [...new Set(list.map(p => p.culture).filter(Boolean))];
  const rotation = (id, camp) => alive(state, 'rotations').find(r => r.parcelId === id && r.campaignId === camp)?.culture || '';
  const byParcel = new Map(list.map(p => [p.id, []])), current = campaignFor(today);
  for (const w of alive(state, 'interventions')) {
    const iso = dayOf(w.date);
    if (!byParcel.has(w.parcelId) || !isDone(w) || iso < bounds.start || iso > bounds.end) continue;
    const day = dayIndex(campaign, iso);
    if (day > last) continue;
    const family = typeFamily(w.type), cover = family === 'seed' && isCoverName(w.type);
    byParcel.get(w.parcelId).push({id: w.id, day, iso, type: String(w.type || 'Travail'), family, cover, crop: family === 'seed' && !cover ? w.culture || sownCropOf(w.type, known) : family === 'harvest' ? reapedCrop(String(w.type), known) : ''});
  }
  const sessions = alive(state, 'grazingSessions'), parcels = [], events = [];
  for (const p of list) {
    const works = byParcel.get(p.id).sort((a, b) => a.day - b.day || a.type.localeCompare(b.type, 'fr'));
    const crop = String(rotation(p.id, campaign) || works.find(w => w.family === 'seed' && w.crop)?.crop || (campaign === current ? p.culture : '') || '');
    const area = toNumber(p.surfaceHa) || (p.geometry ? geometryAreaHa(p.geometry) || 0 : 0);
    const meadow = crop ? staysGreen(crop) : isMeadowParcel(p, sessions);
    const phases = phasesOf({crop, before: String(rotation(p.id, previous(campaign)) || ''), works, meadow});
    parcels.push({id: p.id, name: String(p.nom || 'Parcelle'), area, crop, color: cultureColor(crop || 'Sans culture'), geometry: p.geometry || null, phases: phases.map(x => ({...x, color: x.state === 'bare' ? '' : cultureColor(x.crop || 'Sans culture')})), works});
    for (const w of works) events.push({...w, parcelId: p.id, parcel: String(p.nom || 'Parcelle'), area});
  }
  events.sort((a, b) => a.day - b.day || a.parcel.localeCompare(b.parcel, 'fr'));
  return {campaign, start: bounds.start, days: bounds.days, last, running: last < bounds.days, parcels, events, farm: String(state?.exploitation?.nom || 'Mon exploitation')};
}

/** Campagnes qui ont au moins un travail fait, de la plus récente à la plus ancienne (cinq au plus). */
export function replayCampaigns(state, today = dayOf(new Date().toISOString())) {
  const found = new Set([campaignFor(today)]);
  for (const w of alive(state, 'interventions')) if (isDone(w) && w.date && dayOf(w.date) <= today) found.add(campaignFor(dayOf(w.date)));
  return [...found].sort().reverse().slice(0, 5);
}

/** Campagne ouverte d'abord : la plus récente qui a de quoi faire un film. Début août, c'est encore celle qui finit. */
export function openingCampaign(state, today) {
  const list = replayCampaigns(state, today);
  return list.find(campaign => replayModel(state, {campaign, today}).events.length >= 5) || list[0];
}

/** État d'une parcelle un jour donné : celui de la dernière étape commencée. */
export function phaseAt(parcel, day) {
  let found = parcel.phases[0];
  for (const phase of parcel.phases) if (phase.from <= day) found = phase;
  return found;
}

/** Chiffres du 1er août au jour demandé. Une parcelle semée ou récoltée deux fois compte une fois. */
export function figuresAt(model, day) {
  const sown = new Map(), reaped = new Map();
  let works = 0, passes = 0;
  for (const e of model.events) {
    if (e.day > day) break;
    works++; passes += e.area;
    if (e.family === 'seed' && !e.cover) sown.set(e.parcelId, e.area);
    if (e.family === 'harvest') reaped.set(e.parcelId, e.area);
  }
  const sum = map => [...map.values()].reduce((s, v) => s + v, 0);
  return {works, passes, sown: sum(sown), harvested: sum(reaped)};
}

/** Dernier jour travaillé à la date demandée, avec ses travaux. */
export function lastEvents(model, day) {
  const done = model.events.filter(e => e.day <= day);
  return done.length ? done.filter(e => e.day === done[done.length - 1].day) : [];
}

/** Hectares travaillés par semaine, pour les barres de l'échelle du temps. */
export function weeklyBars(model) {
  const bars = Array.from({length: Math.ceil((model.days + 1) / 7)}, () => 0);
  for (const e of model.events) bars[Math.floor(e.day / 7)] += e.area || 1;
  const max = Math.max(...bars, 1);
  return bars.map(value => value / max);
}

/**
 * Rythme du film : une semaine sans travail passe trois fois plus vite qu'une semaine chargée, l'hiver ne dure pas.
 * @returns {{seconds: number, dayAt: (p: number) => number, progressOf: (day: number) => number}}
 */
export function replayPace(model) {
  const busy = new Set(model.events.map(e => e.day)), sums = [0];
  for (let d = 0; d < model.last; d++) sums.push(sums[d] + (busy.has(d) || busy.has(d + 1) ? 1 : .34));
  const total = sums[sums.length - 1] || 1;
  return {
    seconds: Math.max(5, Math.min(16, total / 14)),
    dayAt(p) {
      const goal = Math.max(0, Math.min(1, p)) * total;
      let lo = 0, hi = sums.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] < goal) lo = mid + 1; else hi = mid; }
      if (!lo) return 0;
      return lo - 1 + (goal - sums[lo - 1]) / (sums[lo] - sums[lo - 1] || 1);
    },
    progressOf(day) { const d = Math.max(0, Math.min(model.last, day)), i = Math.floor(d); return (sums[i] + ((sums[i + 1] ?? sums[i]) - sums[i]) * (d - i)) / total; }
  };
}

/** Cultures de la campagne, de la plus grande surface à la plus petite. */
export function cropRows(model) {
  const rows = new Map();
  for (const p of model.parcels) {
    const label = p.crop || 'Culture non renseignée', key = plain(label);
    const row = rows.get(key) || {label, color: p.color, area: 0, parcels: 0};
    row.area += p.area; row.parcels++;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.area - a.area || a.label.localeCompare(b.label, 'fr'));
}

/** Bilan d'une page : cultures avec rendements mesurés, travaux par mois, dates repères. */
export function campaignReview(state, model) {
  const parcels = new Map(alive(state, 'parcelles').map(p => [p.id, p])), figures = figuresAt(model, model.last);
  let tons = 0;
  const crops = cropRows(model).map(row => {
    let quantity = 0, area = 0;
    for (const p of model.parcels.filter(x => plain(x.crop || 'Culture non renseignée') === plain(row.label))) {
      const parcel = parcels.get(p.id), measure = harvestMeasure(state, parcel, model.campaign);
      if (measure?.quantityT > 0 && measure.areaHa > 0) { quantity += measure.quantityT; area += measure.areaHa; continue; }
      // Sans lot de récolte : le rendement saisi, une fois la culture de la campagne récoltée ou la campagne finie.
      const typed = economicsFor(parcel, model.campaign), value = toNumber(typed.yield) / (YIELD_UNITS[typed.yieldUnit] || 1);
      const own = p.phases.some(x => x.state === 'harvested' && plain(x.crop) === plain(p.crop));
      if (value > 0 && (own || !model.running)) { quantity += value * p.area; area += p.area; }
    }
    tons += quantity;
    return {...row, tons: quantity, yield: area > 0 && quantity > 0 ? quantity / area : null, measured: area};
  });
  const starts = monthStarts(model.campaign), months = starts.map((m, i) => {
    const end = starts[i + 1]?.day ?? model.days + 1, rows = model.events.filter(e => e.day >= m.day && e.day < end);
    return {label: m.label, works: rows.length, area: rows.reduce((s, e) => s + e.area, 0), future: m.day > model.last};
  });
  const span = test => { const rows = model.events.filter(test); return rows.length ? {from: rows[0].iso, to: rows[rows.length - 1].iso, parcels: new Set(rows.map(r => r.parcelId)).size} : null; };
  const marks = [
    {label: 'Semis', span: span(e => e.family === 'seed' && !e.cover)},
    {label: 'Couverts semés', span: span(e => e.cover)},
    {label: 'Récoltes', span: span(e => e.family === 'harvest')},
    {label: 'Fauches et herbe', span: span(e => e.family === 'mow' && !/broy/.test(plain(e.type)))}
  ].filter(m => m.span);
  return {farm: model.farm, campaign: model.campaign, from: model.start, to: dayIso(model.campaign, model.last), running: model.running, area: model.parcels.reduce((s, p) => s + p.area, 0), parcels: model.parcels.length, figures, tons, crops, months, marks};
}
