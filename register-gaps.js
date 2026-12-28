// Registre 2027 : ce qui manque, et comment le corriger d'un toucher. Les règles restent celles de phyto-register.js
// (legalRows) : ce module dit seulement où se corrige chaque manque, applique la saisie à tous les traitements concernés,
// et résume l'état du registre pour l'accueil. Logique pure, testée sous Node.
import {normalize} from './utils.js';
import {isTreatment} from './phyto.js';
import {LEGAL_FORMAT_DATE, legalRows, legalSummary} from './phyto-register.js';
import {DOSE_UNITS, knownProducts} from './register-catchup.js';

const text = value => String(value ?? '').trim();
const decimal = value => { const t = text(value).replace(/\s+/g, '').replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };
const positive = value => { const n = decimal(value); return n !== null && n > 0 ? n : null; };

// target : fiche de la ferme, des parcelles, des clients, ou saisie directe sur les traitements.
// by : une réponse par produit, par parcelle ou par traitement.
const FIXES = [
  {match: /^SIRET de l/, target: 'farm'},
  {match: /^SIRET du client/, target: 'clients'},
  {match: /^mode de conduite/, target: 'parcels', need: 'bio'},
  {match: /^localisation/, target: 'parcels', need: 'lieu'},
  {match: /^n° AMM/, target: 'works', field: 'amm', by: 'product', input: 'numeric', help: '7 chiffres',
    read: v => { const n = text(v).replace(/\s+/g, ''); return /^\d{7}$/.test(n) ? n : null; }},
  {match: /^nom du produit/, target: 'works', field: 'product', by: 'work', input: 'text', help: 'nom de l’étiquette', read: v => text(v) || null},
  {match: /^date d/, target: 'works', field: 'date', by: 'work', input: 'date', help: 'date valide', read: v => /^\d{4}-\d{2}-\d{2}$/.test(text(v)) ? text(v) : null},
  {match: /^dose$/, target: 'works', field: 'dose', by: 'work', input: 'decimal', help: 'dose en chiffres', read: v => { const n = decimal(v); return n !== null && n >= 0 ? n : null; }},
  {match: /^unité de dose/, target: 'works', field: 'doseUnit', by: 'product', input: 'choice', options: [...DOSE_UNITS], help: 'unité', read: v => text(v) || null},
  {match: /^volume de bouillie/, target: 'works', field: 'sprayVolume', by: 'work', input: 'decimal', help: 'litres par hectare', read: positive},
  {match: /^surface traitée/, target: 'works', field: 'surfaceWorked', by: 'work', input: 'decimal', help: 'hectares', read: positive},
  {match: /^culture/, target: 'works', field: 'culture', by: 'parcel', input: 'text', help: 'culture en place', read: v => text(v) || null}
];
export const fixFor = label => FIXES.find(fix => fix.match.test(label)) || null;

const frDate = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'sans date';
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** Une question par produit, parcelle ou traitement : `value` est ce que la ferme sait déjà. */
export function fixGroups(rows, label, state) {
  const fix = fixFor(label);
  if (fix?.target !== 'works') return [];
  const groups = new Map(), products = knownProducts(state);
  for (const row of rows.filter(r => !r.deleted && r.missing.includes(label))) {
    const product = text(row.cells.nomProduit), parcel = row.parcel?.nom || 'Parcelle inconnue';
    const shared = fix.by === 'product' ? normalize(product) : fix.by === 'parcel' ? row.parcel?.id : '';
    const key = shared ? `${fix.by}:${shared}` : `work:${row.id}`;
    const group = groups.get(key) || {key, ids: [], value: '',
      label: !shared ? `${product || 'Traitement'} · ${frDate(row.date)} · ${parcel}` : fix.by === 'product' ? product : parcel};
    group.ids.push(row.id);
    if (fix.by === 'product') group.value ||= text(products.find(p => normalize(p.name) === normalize(product))?.[fix.field]);
    groups.set(key, group);
  }
  return [...groups.values()].map(g => ({...g, detail: plural(g.ids.length, 'traitement')}));
}

/** Traitements complétés par la saisie. Un champ laissé vide n'est pas une erreur : on y reviendra. */
export function applyFix(rows, label, values, state) {
  const fix = fixFor(label), works = [];
  for (const group of fixGroups(rows, label, state)) {
    if (!text(values[group.key])) continue;
    const value = fix.read(values[group.key]);
    if (value === null) return {works: [], error: `${group.label} : ${label.replace(/ \(.*\)$/, '')} à vérifier (${fix.help}).`};
    for (const id of group.ids) works.push({...rows.find(r => r.id === id).work, [fix.field]: value});
  }
  return {works, error: ''};
}

/** Ce que la ferme doit savoir avant son prochain traitement : on essaie le registre sur un traitement par parcelle. */
export function farmGaps(state) {
  const parcels = (state?.parcelles || []).filter(p => p && !p.deletedAt && !p.archived);
  const trial = parcels.map(p => ({id: `essai-${p.id}`, isPhytosanitary: true, status: 'Terminé', date: LEGAL_FORMAT_DATE, parcelId: p.id,
    product: 'Essai', amm: '0000000', dose: 1, doseUnit: 'L/ha', surfaceWorked: 1, culture: 'Essai'}));
  return legalSummary(legalRows({...state, interventions: trial}, {})).missing
    .map(({label, count}) => fixFor(label)?.target === 'farm' ? {label, count: 1, unit: ''} : {label, count, unit: 'parcelle'})
    .sort((a, b) => a.count - b.count);
}

const DAY = 864e5;
const daysUntil = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
const shortLabel = label => label.replace(/ \(.*\)$/, '');
const missingText = missing => `Il manque : ${missing.slice(0, 2).map(m => shortLabel(m.label)).join(', ')}${missing.length > 2 ? '…' : ''}`;

/**
 * Carte de l'accueil, seulement quand il y a quelque chose à faire : préparer la ferme avant l'échéance, compléter des
 * traitements de l'année, exporter l'année finie en janvier. Rien pour une ferme qui ne traite pas.
 */
export function registerHome(state, {today}) {
  if (!(state?.interventions || []).some(w => w && !w.deletedAt && isTreatment(w))) return null;
  const year = Number(today.slice(0, 4)), first = Number(LEGAL_FORMAT_DATE.slice(0, 4));
  if (year < first) {
    const left = daysUntil(today, LEGAL_FORMAT_DATE), missing = farmGaps(state);
    if (left > 61 || !missing.length) return null;
    return {kind: 'prepare', year: first, title: `Registre ${first}`, missing, action: 'Préparer',
      text: `Format électronique obligatoire dans ${plural(left, 'jour')}`, detail: missingText(missing)};
  }
  const january = today.slice(5, 7) === '01', past = year - 1;
  if (january && past >= first && !state.preferences?.registerExports?.[past]) {
    const last = legalSummary(legalRows(state, {year: past}));
    if (last.total) {
      const left = daysUntil(today, `${year}-01-31`), days = left ? `encore ${plural(left, 'jour')}` : 'dernier jour';
      return {kind: last.toComplete ? 'complete' : 'export', year: past, title: `Registre ${past}`, ready: last.ready, total: last.total, missing: last.missing,
        action: last.toComplete ? 'Compléter' : 'Exporter', text: 'À garder au format électronique avant le 31 janvier',
        detail: `${last.toComplete ? missingText(last.missing) : plural(last.total, 'traitement prêt', 'traitements prêts')} · ${days}`};
    }
  }
  const now = legalSummary(legalRows(state, {year}));
  if (!now.toComplete) return null;
  return {kind: 'complete', year, title: `Registre ${year}`, ready: now.ready, total: now.total, missing: now.missing, action: 'Compléter',
    text: `${plural(now.ready, 'traitement prêt', 'traitements prêts')} sur ${now.total}`, detail: missingText(now.missing)};
}
