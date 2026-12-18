// 10.62 : bulletins de santé du végétal (BSV) des DRAAF, logique pure (sans DOM, testable sous Node).
// Les bulletins passent par le relais « veille » (/bsv?id=<région>, tools/worker-veille.example.js), qui ne connaît que
// sa table BSV_FEEDS (mêmes identifiants et mêmes modèles, vérifiés par test-veille.mjs). Aucune donnée de l’exploitation
// ne part vers le relais : seule la région (un code public) est demandée.
// Trois modèles de publication : « bulletin » (un article par bulletin, date dc:date), « standing » (un article par
// culture qui s’enrichit de PDF : nouveau bulletin = nouveau PDF, la date de l’article ne bouge pas) et « html »
// (page officielle qui liste les PDF).
import {normalize} from './utils.js';
import {relayUrl} from './veille.js';
import {normalizeDept, regionOfDept, resolveDept} from './cuma-rates.js';

export const BSV_SOURCES = Object.freeze({
  '11': {name: 'Île-de-France', model: 'bulletin', page: 'https://driaaf.ile-de-france.agriculture.gouv.fr/'},
  '24': {name: 'Centre-Val de Loire', model: 'standing', page: 'https://draaf.centre-val-de-loire.agriculture.gouv.fr/'},
  '27': {name: 'Bourgogne-Franche-Comté', model: 'standing', page: 'https://draaf.bourgogne-franche-comte.agriculture.gouv.fr/'},
  '28': {name: 'Normandie', model: 'bulletin', page: 'https://draaf.normandie.agriculture.gouv.fr/'},
  '32': {name: 'Hauts-de-France', model: 'bulletin', page: 'https://draaf.hauts-de-france.agriculture.gouv.fr/'},
  '44': {name: 'Grand Est', model: 'standing', page: 'https://draaf.grand-est.agriculture.gouv.fr/'},
  '52': {name: 'Pays de la Loire', model: 'html', page: 'https://draaf.pays-de-la-loire.agriculture.gouv.fr/bulletins-de-sante-du-vegetal-a162.html'},
  '53': {name: 'Bretagne', model: 'bulletin', page: 'https://draaf.bretagne.agriculture.gouv.fr/'},
  '75': {name: 'Nouvelle-Aquitaine', model: 'html', page: 'https://draaf.nouvelle-aquitaine.agriculture.gouv.fr/'},
  '76': {name: 'Occitanie', model: 'standing', page: 'https://draaf.occitanie.agriculture.gouv.fr/'},
  '84': {name: 'Auvergne-Rhône-Alpes', model: 'bulletin', page: 'https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/'},
  '93': {name: 'Provence-Alpes-Côte d’Azur', model: 'bulletin', page: 'https://draaf.paca.agriculture.gouv.fr/'},
  '94': {name: 'Corse', model: 'bulletin', page: 'https://draaf.corse.agriculture.gouv.fr/'}
});

// Départements de la région 84 dont l’édition est « Auvergne » ; les autres ont l’édition « Rhône-Alpes ».
export const AUVERGNE_DEPTS = Object.freeze(['03', '15', '43', '63']);

export const BSV_CATEGORIES = Object.freeze([
  {id: 'grandes-cultures', label: 'Grandes cultures'},
  {id: 'vigne', label: 'Vigne'},
  {id: 'prairie', label: 'Prairies'},
  {id: 'fruits', label: 'Arboriculture et oléiculture'},
  {id: 'legumes', label: 'Maraîchage et pommes de terre'}
]);
const LABELS = Object.fromEntries(BSV_CATEGORIES.map(c => [c.id, c.label]));

// Ordre compte : « autre » écarte d’abord les bulletins hors de l’exploitation (jachère, horticulture, houblon…).
// Le texte est normalisé (sans accents, minuscules, ponctuation en espaces) : titre + nom du PDF.
const RULES = [
  ['autre', /jevi|horti|ambroisie|biodiversite|houblon/],
  ['grandes-cultures', new RegExp([
    'grandes? ?cultures?', 'gdes? ?cultures?', 'grandescultures', '\\bgc\\b', 'cereal', 'triticale', 'seigle', 'avoine', 'epeautre', '\\bbles?\\b',
    '\\borges?\\b', 'colza', 'oleagin', 'proteagin', '\\bmais\\b', 'betterav', '\\blins?\\b', 'tournesol', '\\bpois\\b', 'soja', 'luzerne',
    'sarrasin', 'feverole', 'lentille', 'sorgho'].join('|'))],
  ['vigne', /vigne|viti/],
  ['prairie', /prairie|herbage|fourrag|\bpatur/],
  ['fruits', /arbo|noix|chataignier|olivi|oleicult|cassis|myrtille|pommier|poirier|fruit/],
  ['legumes', /maraich|legum|pomme de terre|\bpdt\b|melon|tomate|salade/]
];

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const pad = n => String(n).padStart(2, '0');

/** Jour local au format AAAA-MM-JJ. */
export function localIsoDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const isoOrEmpty = (y, m, d) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : '';
};

/** Catégorie du bulletin à partir d’un texte (titre, nom de fichier, libellé de lien) ; null si aucune ne correspond. */
export function cropCategory(text = '') {
  const t = normalize(text);
  const hit = RULES.find(([, re]) => re.test(t));
  return hit ? hit[0] : null;
}

/** Date AAAA-MM-JJ trouvée dans un texte (« 2 décembre 2026 », « 15 12 2026 », « 20261209 », « 14-10-26 »), sinon ''. */
export function dateFromText(text = '') {
  const t = normalize(text);
  const fr = /(?<!\d)(\d{1,2}) (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre) (20\d{2})(?!\d)/.exec(t);
  if (fr) return isoOrEmpty(Number(fr[3]), MONTHS.indexOf(fr[2]) + 1, Number(fr[1]));
  const compact = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/.exec(t);
  if (compact) return isoOrEmpty(Number(compact[1]), Number(compact[2]), Number(compact[3]));
  const num = /(?<!\d)(\d{1,2}) (\d{1,2}) (20\d{2}|\d{2})(?!\d)/.exec(t);
  if (num) return isoOrEmpty(num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3]), Number(num[2]), Number(num[1]));
  return '';
}

/** Numéro du bulletin (« N°35 », « no40 », « n16 »), ou null. */
export function numberFromText(text = '') {
  const m = /\bn(?:o)?\s*(\d{1,3})(?!\d)/.exec(normalize(text));
  return m ? Number(m[1]) : null;
}

/** Édition régionale d’un titre : « rhone-alpes », « auvergne » ou '' (ni l’un ni l’autre). */
export function editionOf(title = '') {
  const t = normalize(title);
  if (/rhone alpes/.test(t)) return 'rhone-alpes';
  return /auvergne/.test(t) ? 'auvergne' : '';
}

/** Édition à suivre pour une région et un département ; null si la région n’a pas d’édition à choisir. */
export function editionFor(region, dept) {
  if (region !== '84') return null;
  const code = normalizeDept(dept);
  if (!code) return null;
  return AUVERGNE_DEPTS.includes(code) ? 'auvergne' : 'rhone-alpes';
}

// Entités nommées courantes des pages et flux des DRAAF (accents, guillemets, degré). &amp; est traité à part, en dernier.
const NAMED_ENTITIES = {nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»', ndash: '–', mdash: '—',
  hellip: '…', deg: '°', eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', ocirc: 'ô', ucirc: 'û', ugrave: 'ù',
  icirc: 'î', iuml: 'ï', ccedil: 'ç', oelig: 'œ', Eacute: 'É', Egrave: 'È', Agrave: 'À', Ccedil: 'Ç'};
const decodeText = value => String(value ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-zA-Z]+);/g, (m, name) => (Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m))
  .replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ').trim();

/** Lien officiel : https, domaine agriculture.gouv.fr, sans le suivi mtm_campaign (sinon ''). */
export function officialLink(value, base) {
  const text = decodeText(value);
  if (!text) return '';
  let url;
  try { url = new URL(text, base); } catch { return ''; }
  if (url.protocol !== 'https:' || !/(^|\.)agriculture\.gouv\.fr$/.test(url.hostname)) return '';
  url.hash = '';
  url.searchParams.delete('mtm_campaign');
  return url.href;
}

const isPdf = href => /\.pdf$/i.test(new URL(href).pathname);
const tag = (xml, name) => new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i').exec(xml)?.[1] ?? '';
const enclosures = xml => [...xml.matchAll(/<enclosure\b[^>]*\burl="([^"]+)"/gi)].map(m => decodeText(m[1]));
const fileName = href => {
  const last = new URL(href).pathname.split('/').pop() || '';
  try { return decodeURIComponent(last); } catch { return last; }
};

/** Date ISO (AAAA-MM-JJ) d’une date de flux ; '' si illisible. */
function dayOf(value) {
  const text = decodeText(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

/** Première date plausible : jamais dans le futur (les dates des DRAAF contiennent parfois des erreurs). */
const firstPlausible = (today, ...candidates) => candidates.find(d => d && d <= today) || '';

/**
 * Bulletins d’une réponse du relais. Renvoie {items, newlySeen}: newlySeen liste les PDF jamais vus, à dater
 * au premier passage (firstSeen) : c’est la date de repli quand ni le nom du fichier ni le texte n’en donnent une.
 */
export function parseBsvFeed(body, {sourceId, today = localIsoDay(), firstSeen = {}} = {}) {
  const source = BSV_SOURCES[sourceId];
  const found = new Map(), newlySeen = {};
  if (!source) return {items: [], newlySeen};
  const put = item => {
    if (!item.id || !item.category || item.category === 'autre' || found.has(item.id)) return;
    found.set(item.id, {...item, categoryLabel: LABELS[item.category], sourceId, sourceName: source.name});
  };
  const fallback = (id, ...dates) => {
    const date = firstPlausible(today, ...dates);
    if (date) return date;
    if (!firstSeen[id]) newlySeen[id] = today;
    return firstSeen[id] || today;
  };
  if (source.model === 'html') {
    for (const page of String(body || '').split('<!-- bsv-page -->')) {
      for (const m of page.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const pdf = officialLink(m[1], source.page);
        if (!pdf || !isPdf(pdf)) continue;
        const label = decodeText(m[2]), name = fileName(pdf);
        const category = cropCategory(`${label} ${name}`);
        if (!/bsv|bulletin|bilan|grandes?|gdes|cultures?/i.test(`${label} ${name}`)) continue;
        const date = fallback(pdf, dateFromText(label), dateFromText(name));
        put({id: pdf, title: label || name, link: pdf, pdf, category, number: numberFromText(`${label} ${name}`), date,
          edition: editionOf(label)});
      }
    }
    return {items: [...found.values()], newlySeen};
  }
  for (const m of String(body || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const xml = m[1], title = decodeText(tag(xml, 'title'));
    const link = officialLink(tag(xml, 'link'), source.page);
    const pdfs = enclosures(xml).map(href => officialLink(href, source.page)).filter(href => href && isPdf(href));
    const published = dayOf(tag(xml, 'dc:date') || tag(xml, 'pubDate'));
    if (source.model === 'bulletin') {
      const pdf = pdfs[0] || '';
      const id = link || pdf;
      if (!id) continue;
      const category = cropCategory(`${title} ${pdf ? fileName(pdf) : ''}`);
      const date = firstPlausible(today, published, dateFromText(title)) || fallback(id);
      put({id, title, link: link || pdf, pdf, category, number: numberFromText(title), date, edition: editionOf(title)});
    } else {
      for (const pdf of pdfs) {
        const name = fileName(pdf);
        const category = cropCategory(`${title} ${name}`);
        const date = fallback(pdf, dateFromText(name));
        put({id: pdf, title: `${title}${numberFromText(name) ? ` · n° ${numberFromText(name)}` : ''}`, link: pdf, pdf,
          category, number: numberFromText(name), date, edition: editionOf(title)});
      }
    }
  }
  return {items: [...found.values()], newlySeen};
}

const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.number || 0) - (a.number || 0);
const daysBetween = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400e3;

/** Bulletins pour les catégories et l’édition voulues : {latest (21 derniers jours), older}. */
export function bulletinsFor(items = [], {categories = [], edition = null} = {}) {
  const wanted = new Set(categories.length ? categories : BSV_CATEGORIES.map(c => c.id));
  const picked = items.filter(b => wanted.has(b.category) && (!edition || !b.edition || b.edition === edition)).sort(byDateDesc);
  const newest = picked[0]?.date || '';
  const latest = picked.filter(b => newest && b.date && daysBetween(b.date, newest) <= 21);
  return {latest, older: picked.filter(b => !latest.includes(b))};
}

/** Bulletin le plus récent pour la culture d’une parcelle (catégorie de la culture), ou null. */
export function parcelBulletin(parcel, items = [], {edition = null} = {}) {
  const category = cropCategory(parcel?.culture || '');
  if (!category) return null;
  return bulletinsFor(items, {categories: [category], edition}).latest[0] || null;
}

/** Catégories présentes dans les cultures de l’exploitation (coché par défaut) ; grandes cultures si rien. */
export function farmCategories(parcels = []) {
  const found = new Set(parcels.filter(p => !p.deletedAt && !p.archived).map(p => cropCategory(p.culture || '')).filter(Boolean));
  found.delete('autre');
  return found.size ? BSV_CATEGORIES.map(c => c.id).filter(id => found.has(id)) : ['grandes-cultures'];
}

/** Bulletins non encore notifiés, pour les catégories et l’édition voulues. */
export function unseenBulletins(items = [], {categories = [], edition = null, seen = []} = {}) {
  const known = new Set(seen), {latest, older} = bulletinsFor(items, {categories, edition});
  return [...latest, ...older].filter(b => !known.has(b.id));
}

/** Liste des identifiants déjà vus, limitée aux plus récents. */
export const addSeen = (seen = [], ids = [], limit = 400) => [...new Set([...seen, ...ids])].slice(-limit);

/** Lignes de cloche pour les bulletins en attente (ouvrir le bulletin = le lire dans l’écran BSV). */
export function bsvRowsFrom(pending = []) {
  return pending.map(b => ({
    id: `bsv:${b.id}`, level: 'info', title: `Bulletin : ${b.categoryLabel}`,
    message: `${b.title}${b.date ? ` · ${b.date}` : ''}`, entity: 'bsv', entityId: b.id, date: b.date || undefined,
    why: 'Bulletin régional de santé du végétal : il donne la pression dans la région.'
  }));
}

/** Région retenue : choix manuel d’abord, puis département connu de l’appli, sinon rien (il faut demander). */
export function regionFrom({choice = '', dept = ''} = {}) {
  if (choice && BSV_SOURCES[choice]) return {region: choice, origin: 'choix'};
  const region = regionOfDept(dept);
  return region && BSV_SOURCES[region] ? {region, origin: 'departement'} : {region: null, origin: null};
}

/** Département de l’exploitation (barème, département saisi, adresse), tel que l’appli le connaît. */
export function farmDept(state = {}) {
  const ex = state.exploitation || {};
  return resolveDept({explicit: state.preferences?.machineRates?.dept ?? null, departement: ex.departement ?? null, addresses: [ex.commune || '']}).dept || '';
}

/** Réponse de geo.api.gouv.fr (communes à une position) -> {region, dept, commune} ou null. */
export function parseCommune(json) {
  const c = Array.isArray(json) ? json[0] : null;
  if (!c) return null;
  return {region: String(c.codeRegion || ''), dept: String(c.codeDepartement || ''), commune: String(c.nom || '')};
}

export const cacheKey = sourceId => `parcelles.bsv.cache.${sourceId}`;

/** Lecture du dernier bulletin connu (stockage de l’appareil) : {at, items} ou null. */
export function readCache(sourceId, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(cacheKey(sourceId)) || 'null');
    return saved && Array.isArray(saved.items) ? saved : null;
  } catch { return null; }
}

export function writeCache(sourceId, value, storage = globalThis.localStorage) {
  try { storage?.setItem(cacheKey(sourceId), JSON.stringify({at: value.at, items: value.items})); } catch { /* stockage plein : pas de copie */ }
}

/**
 * Interroge le relais pour une région. Renvoie {status, items?, newlySeen?}, status : 'ok' | 'relay-missing' (relais pas
 * encore mis à jour, 404 ou pas de relais configuré) | 'unavailable' (source ou relais en panne) | 'offline' (réseau).
 */
export async function fetchBulletins(sourceId, {endpoint, fetchFn = (...a) => globalThis.fetch(...a), today = localIsoDay(), firstSeen = {}} = {}) {
  let url;
  try { url = relayUrl(endpoint, 'bsv', {id: sourceId}); } catch { return {status: 'relay-missing'}; }
  let res;
  try { res = await fetchFn(url); } catch { return {status: 'offline'}; }
  if (res.status === 404) return {status: 'relay-missing'};
  if (!res.ok) return {status: 'unavailable'};
  let body;
  try { body = await res.text(); } catch { return {status: 'offline'}; }
  return {status: 'ok', ...parseBsvFeed(body, {sourceId, today, firstSeen})};
}
