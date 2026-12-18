// 10.62 — Chantier en direct (récolte, ensilage) : règles pures, sans DOM, sans Firebase, sans import.
// Partagé par live-site-backend.js, live-site-view.js (aussi chargé dans terrain.html) et live-site-ui.js.
// Les positions ne sont jamais mises en file d’attente : seule la dernière position compte.

export const LIVE_KINDS = ['ensilage', 'moisson', 'autre'];
export const LIVE_KIND_LABELS = {ensilage: 'Ensilage', moisson: 'Moisson', autre: 'Autre chantier'};
export const LIVE_POSTS = ['machine', 'benne', 'silo', 'observateur'];
export const POST_LABELS = {machine: 'Machine', benne: 'Benne', silo: 'Silo', observateur: 'Observateur'};
export const MANAGER_ROLES = ['owner', 'manager', 'editor'];
export const SEE_SITE_ROLES = ['owner', 'manager', 'editor', 'operator', 'accountant', 'viewer', 'field'];
export const TAKE_POST_ROLES = ['owner', 'manager', 'editor', 'operator', 'accountant', 'field'];
export const EVENT_TYPES = ['benne', 'prise', 'aide', 'resolu', 'note'];
export const OUTBOX_KINDS = ['event', 'ticket', 'cancel'];

export const POSITION_SEND_MIN_MS = 60000;
export const POSITION_FORCE_MS = 180000;
export const POSITION_MOVE_M = 25;
export const POSITION_STALE_MS = 600000;
export const POSITION_POLL_MS = 60000;
export const POSITION_POLL_CALL_MS = 30000;
export const CALL_WINDOW_MS = 300000;
export const TRAILER_CALL_TTL_MS = 900000;
export const SITE_OPEN_LIMIT_MS = 172800000;
export const PURGE_DAYS = 30;
export const PURGE_MS = PURGE_DAYS * 86400000;
export const TICKET_MAX_KG = 100000;
export const PHOTO_MAX_BYTES = 250000;
export const PHOTO_SIDE_PX = 1280;
export const TRAVEL_SPEED_KMH = 25;

export const CONSENT_TEXT = 'Votre position sera visible par les personnes de ce chantier, pendant le chantier seulement. '
  + 'Vous pouvez arrêter le partage à tout moment.';
export const WAKE_TEXT = 'Gardez l’écran allumé. Si le téléphone se verrouille ou si l’appli passe en arrière-plan, le partage s’arrête.';

export const canManage = role => MANAGER_ROLES.includes(role);
export const canSeeSite = role => SEE_SITE_ROLES.includes(role);
export const canTakePost = role => TAKE_POST_ROLES.includes(role);

export const cleanText = (value, max = 120) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// Identifiant de document sûr, déterministe (rejouable hors ligne).
export const safeId = value => String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);

export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const text = String(value ?? '').trim().replace(/\s/g, '').replace(',', '.');
  return text === '' ? NaN : Number(text);
}

export const isLatLng = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export function distanceM(a, b) {
  const rad = x => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

// Temps de trajet estimé (route, vitesse moyenne) : « environ 6 min ».
export function travelEstimate(meters, speedKmh = TRAVEL_SPEED_KMH) {
  if (!Number.isFinite(meters)) return {minutes: null, label: ''};
  const minutes = Math.max(1, Math.round(meters / ((speedKmh * 1000) / 60)));
  return {minutes, label: `environ ${minutes} min`};
}

export function ageLabel(at, now = Date.now()) {
  const minutes = Math.floor((now - (Number(at) || 0)) / 60000);
  if (!at || minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.floor(minutes / 60)} h`;
}

// Un téléphone n’envoie une position que si la précédente a plus d’une minute, et si elle a bougé de plus de 25 m
// ou si la précédente date de plus de 3 min. Jamais de file d’attente : on ne rattrape pas les anciennes positions.
export function shouldSendPosition(last, next, now = Date.now()) {
  if (!next || !isLatLng(next.lat, next.lng)) return false;
  if (!last) return true;
  const elapsed = now - (Number(last.at) || 0);
  if (elapsed < POSITION_SEND_MIN_MS) return false;
  if (distanceM(last, next) > POSITION_MOVE_M) return true;
  return elapsed >= POSITION_FORCE_MS;
}

// Lignes à afficher pour les positions d’un chantier (positions = champ p de live/positions).
export function positionRows(positions = {}, {now = Date.now(), names = {}} = {}) {
  return Object.entries(positions || {})
    .filter(([, p]) => p && isLatLng(Number(p.lat), Number(p.lng)) && Number.isFinite(Number(p.at)))
    .map(([uid, p]) => {
      const age = now - Number(p.at);
      return {uid, name: cleanText(names[uid] || 'Personne', 60), lat: Number(p.lat), lng: Number(p.lng), at: Number(p.at), age,
        label: ageLabel(Number(p.at), now), stale: age > POSITION_STALE_MS};
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// Les appels de benne encore utiles : ni repris, ni expirés (15 min).
export function openTrailerCalls(events = [], now = Date.now()) {
  const taken = new Map();
  for (const e of events) if (e?.type === 'prise' && e.refId) taken.set(e.refId, e);
  return events
    .filter(e => e?.type === 'benne' && now - (Number(e.clientAt) || 0) <= TRAILER_CALL_TTL_MS && !taken.has(e.id))
    .map(e => ({...e}));
}

// Aide demandée et pas encore résolue : elle sonne sur les appareils ouverts.
export function openHelps(events = []) {
  const done = new Set(events.filter(e => e?.type === 'resolu' && e.refId).map(e => e.refId));
  return events.filter(e => e?.type === 'aide' && !done.has(e.id));
}

// Pesée : brut, tare, net calculé, humidité facultative, numéro de ticket et parcelle obligatoires.
export function weighTicket(input = {}) {
  const fail = error => ({ok: false, error});
  const parcelId = cleanText(input.parcelId, 80);
  if (!parcelId) return fail('Choisissez la parcelle de ce chargement.');
  const gross = parseNumber(input.grossKg), tare = parseNumber(input.tareKg);
  if (!Number.isFinite(gross) || gross <= 0 || gross > TICKET_MAX_KG) return fail('Indiquez le poids brut en kg.');
  if (!Number.isFinite(tare) || tare < 0) return fail('Indiquez la tare en kg (0 si elle n’est pas connue).');
  const net = Math.round(gross - tare);
  if (tare >= gross || net <= 0) return fail('Le poids net doit être positif : vérifiez le brut et la tare.');
  const rawHumidity = input.humidity === '' || input.humidity === null || input.humidity === undefined ? NaN : parseNumber(input.humidity);
  if (!Number.isNaN(rawHumidity) && !(rawHumidity >= 0 && rawHumidity <= 60)) return fail('Humidité entre 0 et 60 %.');
  const number = cleanText(input.number, 40);
  if (!number) return fail('Indiquez le numéro du ticket de pesée.');
  return {ok: true, value: {parcelId, parcelName: cleanText(input.parcelName, 120), grossKg: Math.round(gross), tareKg: Math.round(tare),
    netKg: net, humidity: Number.isNaN(rawHumidity) ? null : Math.round(rawHumidity * 10) / 10, number}};
}

// Totaux : pesées annulées exclues. Par parcelle, et par culture (une culture par chantier).
export function ticketTotals(tickets = [], {crop = ''} = {}) {
  const live = tickets.filter(t => t && !t.cancelled && Number(t.netKg) > 0);
  const parcels = new Map();
  for (const t of live) {
    const key = t.parcelId || '';
    const row = parcels.get(key) || {parcelId: key, parcelName: t.parcelName || '', netKg: 0, count: 0};
    row.netKg += Number(t.netKg); row.count += 1;
    parcels.set(key, row);
  }
  const netKg = live.reduce((sum, t) => sum + Number(t.netKg), 0);
  const byParcel = [...parcels.values()].sort((a, b) => b.netKg - a.netKg)
    .map(r => ({...r, tonnes: Math.round(r.netKg / 10) / 100}));
  const byCrop = live.length ? [{crop: cleanText(crop, 80), netKg, tonnes: Math.round(netKg / 10) / 100, count: live.length}] : [];
  return {count: live.length, netKg, tonnes: Math.round(netKg / 10) / 100, byParcel, byCrop, humidity: humidityAverage(live)};
}

// Humidité moyenne pondérée par le poids net (on ignore les pesées sans humidité).
export function humidityAverage(tickets = []) {
  const rows = tickets.filter(t => t && !t.cancelled && t.humidity !== null && t.humidity !== undefined && Number(t.netKg) > 0);
  const weight = rows.reduce((sum, t) => sum + Number(t.netKg), 0);
  if (!weight) return null;
  return Math.round((rows.reduce((sum, t) => sum + Number(t.humidity) * Number(t.netKg), 0) / weight) * 10) / 10;
}

// File d’envoi : une ligne par action (événement, pesée, annulation). Pas de position.
export function outboxRow({kind, id, uid, workspaceId, siteId, clientAt, data = {}, photoKey = ''} = {}) {
  if (!OUTBOX_KINDS.includes(kind)) throw new Error('Cette information ne se met pas en attente.');
  if (!id || !uid || !workspaceId || !siteId) throw new Error('Envoi incomplet.');
  return {id: String(id), kind, uid, workspaceId, siteId, clientAt: Number(clientAt) || 0, data, photoKey, tries: 0, done: {}};
}

// Retire les doublons, les lignes d’un autre compte ou d’une autre exploitation, et les appels de benne expirés.
export function outboxPrune(rows = [], {now = Date.now(), uid = '', workspaceId = ''} = {}) {
  const seen = new Set();
  return rows.filter(r => {
    if (!r || seen.has(r.id)) return false;
    seen.add(r.id);
    if (r.uid !== uid || r.workspaceId !== workspaceId) return false;
    return !outboxExpired(r, now);
  });
}

export function outboxExpired(row, now = Date.now()) {
  return row?.kind === 'event' && row.data?.type === 'benne' && now - (Number(row.clientAt) || 0) > TRAILER_CALL_TTL_MS;
}

// Clôture : calcule ce qui sera écrit, avec des identifiants fixes (une seconde clôture ne double rien).
export function closingPlan({site = {}, siteId = '', tickets = [], today = '', campaignId = ''} = {}) {
  const live = tickets.filter(t => t && !t.cancelled);
  const blocked = live.filter(t => !cleanText(t.parcelId, 80));
  if (blocked.length) {
    return {ok: false, blocked, error: `${blocked.length} pesée(s) sans parcelle : annulez-les et refaites-les avec la bonne parcelle.`};
  }
  const sid = safeId(siteId);
  const short = sid.replace(/[^A-Za-z0-9]/g, '').slice(-6) || 'site';
  const parcels = Array.isArray(site.parcels) ? site.parcels : [];
  const groups = new Map();
  for (const t of live) groups.set(t.parcelId, [...(groups.get(t.parcelId) || []), t]);
  const harvests = [], forages = [], works = [], parcelRows = [];
  let index = 0;
  for (const parcel of parcels) {
    const rows = groups.get(parcel.id) || [];
    const netKg = rows.reduce((sum, t) => sum + Number(t.netKg || 0), 0);
    const pid = safeId(parcel.id);
    parcelRows.push({parcelId: parcel.id, parcelName: parcel.name || '', ha: Number(parcel.ha) || 0, netKg, tickets: rows.length});
    if (site.kind === 'moisson' && netKg > 0) {
      index += 1;
      harvests.push({id: `live_${sid}_${pid}`, name: cleanText(`${site.title || 'Moisson'} · ${parcel.name || ''}`, 120), code: `LIVE-${short}-${index}`,
        date: today, crop: cleanText(site.crop, 80), quantity: Math.round(netKg) / 1000, unit: 't', humidity: humidityAverage(rows),
        impurities: null, silo: cleanText(site.silo?.label, 120), parcelId: parcel.id, sales: [], chantierId: siteId});
    }
    if (site.kind === 'ensilage' && netKg > 0) {
      forages.push({id: `live_${sid}_${pid}`, entry: 'harvest', type: /ma[iï]s/i.test(site.crop || '') ? 'ensilage-mais' : 'ensilage-herbe',
        mode: 'tonnes', tonnes: netKg / 1000, msPct: null, parcelId: parcel.id, date: today,
        note: cleanText(`Chantier en direct : ${site.title || ''}`, 200), chantierId: siteId});
    }
    works.push({id: `live_w_${sid}_${pid}`, parcelId: parcel.id, date: today, campaignId, type: LIVE_KIND_LABELS[site.kind] || 'Chantier',
      status: 'Terminé', startTime: '', endTime: '', duration: null, surfaceWorked: Number(parcel.ha) || null, operator: '', equipmentId: '',
      note: cleanText(`Chantier en direct : ${site.title || ''}`, 300), chantierId: siteId});
  }
  const totals = ticketTotals(live, {crop: site.crop});
  return {ok: true, harvests, forages, works, parcelRows, totals, summary: {
    title: cleanText(site.title, 120), crop: cleanText(site.crop, 80), kind: site.kind || 'autre', ticketCount: totals.count,
    netKg: totals.netKg, tonnes: totals.tonnes, humidity: totals.humidity, parcels: parcelRows.length, closedDay: today}};
}

// Rapport PDF : blocs pour flowPdf (pdf-lite.js). Pur, donc testable.
export function liveReportBlocks({site = {}, tickets = [], summary = {}, closedLabel = ''} = {}) {
  const live = tickets.filter(t => t && !t.cancelled);
  const totals = ticketTotals(live, {crop: site.crop});
  const blocks = [
    {type: 'h1', text: cleanText(site.title, 120) || 'Chantier en direct'},
    {type: 'p', text: `${LIVE_KIND_LABELS[site.kind] || 'Chantier'} · ${cleanText(site.crop, 80) || 'culture non précisée'}`
      + (closedLabel ? ` · clôturé le ${closedLabel}` : '')},
    {type: 'p', text: `Total : ${totals.tonnes.toLocaleString('fr-FR')} t net sur ${totals.count} pesée(s)`
      + (totals.humidity !== null ? `, humidité moyenne ${String(totals.humidity).replace('.', ',')} %` : '')},
    {type: 'h2', text: 'Par parcelle'},
    {type: 'table', head: ['Parcelle', 'Surface (ha)', 'Pesées', 'Net (t)'],
      rows: (summary.parcelRows || totals.byParcel.map(p => ({parcelName: p.parcelName, ha: '', tickets: p.count, netKg: p.netKg})))
        .map(p => [cleanText(p.parcelName, 120), String(p.ha || '').replace('.', ','), String(p.tickets ?? ''),
          (Number(p.netKg || 0) / 1000).toFixed(2).replace('.', ',')])},
    {type: 'h2', text: 'Pesées'},
    {type: 'table', head: ['N° ticket', 'Parcelle', 'Brut (kg)', 'Tare (kg)', 'Net (kg)', 'Humidité', 'Saisi par'],
      rows: live.map(t => [cleanText(t.number, 40), cleanText(t.parcelName, 120), String(t.grossKg ?? ''), String(t.tareKg ?? ''),
        String(t.netKg ?? ''), t.humidity === null || t.humidity === undefined ? '' : `${t.humidity} %`, cleanText(t.byName, 60)])},
    {type: 'note', text: 'Positions de l’équipe supprimées à la clôture. Les pesées restent dans le chantier.'},
  ];
  return blocks;
}

export const reopenAllowed = ({site = {}, role = '', now = Date.now()} = {}) => {
  if (!canManage(role)) return {ok: false, error: 'Seuls le propriétaire, le responsable et les collaborateurs peuvent rouvrir un chantier.'};
  if (site.status !== 'closed') return {ok: false, error: 'Ce chantier est déjà ouvert.'};
  if (site.purgeAt && Number(site.purgeAt) <= now) return {ok: false, error: 'Ce chantier a été supprimé : créez-en un nouveau.'};
  return {ok: true};
};

export const purgeAtMs = (closedAt, days = PURGE_DAYS) => Number(closedAt) + days * 86400000;
export const purgeDue = (site = {}, now = Date.now()) => site.status === 'closed' && Number(site.purgeAt) > 0 && Number(site.purgeAt) <= now;
export const staleOpen = (site = {}, now = Date.now()) => site.status === 'open' && now - (Number(site.createdAt) || 0) > SITE_OPEN_LIMIT_MS;

// Nettoyage local (à l’inactivité, responsable seulement) : on garde les envois des chantiers encore ouverts.
export function localCleanupRows(rows = [], sitesById = {}, now = Date.now()) {
  const keep = [], drop = [];
  for (const row of rows) {
    const site = sitesById[row?.siteId];
    if (site && site.status === 'open' && now - (Number(row.clientAt) || 0) < PURGE_MS) keep.push(row);
    else drop.push(row);
  }
  return {keep, drop};
}

// Normalise la fiche d’un chantier en direct avant écriture.
export function normalizeSiteInput(input = {}) {
  const fail = error => ({ok: false, error});
  const title = cleanText(input.title, 120);
  if (!title) return fail('Donnez un titre au chantier.');
  const kind = LIVE_KINDS.includes(input.kind) ? input.kind : 'autre';
  const parcels = (Array.isArray(input.parcels) ? input.parcels : []).slice(0, 60).map(p => ({
    id: cleanText(p?.id, 60), name: cleanText(p?.name, 120), lat: parseNumber(p?.lat), lng: parseNumber(p?.lng),
    ha: Math.max(0, Number(parseNumber(p?.ha)) || 0)}));
  if (!parcels.length) return fail('Choisissez au moins une parcelle.');
  if (parcels.some(p => !p.id || !isLatLng(p.lat, p.lng))) return fail('Une parcelle n’a pas de position : ajoutez-la depuis la carte.');
  let silo = null;
  if (input.silo && (cleanText(input.silo.label, 120) || input.silo.lat !== '' && input.silo.lat !== undefined)) {
    const lat = parseNumber(input.silo.lat), lng = parseNumber(input.silo.lng);
    if (!isLatLng(lat, lng)) return fail('Position du silo incomplète : indiquez latitude et longitude, ou effacez le silo.');
    silo = {label: cleanText(input.silo.label, 120), lat, lng};
  }
  return {ok: true, value: {v: 1, title, crop: cleanText(input.crop, 80), kind, parcels, silo}};
}

// Préremplissage depuis un chantier agricole : parcelles avec position (centroïde) fournies par l’appelant.
export function siteInputFromChantier(chantier = {}, parcelPoints = [], {crop = '', silo = null} = {}) {
  const kind = /ensil/i.test(chantier.type || '') ? 'ensilage' : /moisson|récolte|recolte/i.test(chantier.type || '') ? 'moisson' : 'autre';
  return {title: chantier.type || 'Chantier', crop, kind, parcels: parcelPoints, silo};
}

export const PRIVACY_NOTE = 'Les positions ne restent pas : elles sont supprimées à la clôture (au plus tard 30 jours après).';
