// 10.44 : appli « Marchés » — cours et indices officiels, logique pure (sans DOM, testable sous Node).
// Sources, toutes publiques et officielles :
// - INSEE, banque de données macroéconomiques (API sans clé, CORS ouvert) : IPAMPA (prix d'achat des moyens de
//   production agricole) et IPPAP (prix des produits agricoles à la production), indices mensuels base 2020 = 100 ;
// - Commission européenne, portail agri-food (par le relais « veille ») : prix hebdomadaires des céréales sur les
//   marchés français (€/t) et prix mensuels moyens des engrais dans l'UE (€/t).
// Les « repères » (saisonnalité, position sur 5 ans) sont des statistiques descriptives du passé, jamais une prévision.

export const INSEE_API = 'https://api.insee.fr/series/BDM/data/SERIES_BDM/';
export const INSEE_START = '2015-01';
// Identifiants IDBANK vérifiés le 2026-12-06 (jeu IPAGRI-BASE-2020, séries mensuelles brutes non arrêtées).
export const INSEE_SERIES = Object.freeze([
  {id: '010777319', label: 'Engrais et amendements', group: 'intrants'},
  {id: '010777322', label: 'Ammonitrates', group: 'intrants'},
  {id: '010777323', label: 'Solutions azotées', group: 'intrants'},
  {id: '010777327', label: 'Engrais phosphatés', group: 'intrants'},
  {id: '010777330', label: 'Engrais potassiques', group: 'intrants'},
  {id: '010777316', label: 'Gazole non routier', group: 'intrants'},
  {id: '010777417', label: 'Aliments des animaux', group: 'intrants'},
  {id: '010777278', label: 'Semences et plants', group: 'intrants'},
  {id: '010777367', label: 'Produits de protection des cultures', group: 'intrants'},
  {id: '010776600', label: 'Blé tendre', group: 'produits'},
  {id: '010776597', label: 'Orge', group: 'produits'},
  {id: '010776605', label: 'Maïs', group: 'produits'},
  {id: '010776607', label: 'Colza', group: 'produits'},
  {id: '010776608', label: 'Tournesol', group: 'produits'},
  {id: '010776662', label: 'Pois protéagineux', group: 'produits'},
  {id: '010776693', label: 'Lait de vache', group: 'produits'},
  {id: '010776667', label: 'Gros bovins', group: 'produits'},
  {id: '010776675', label: 'Veaux', group: 'produits'},
  {id: '010776678', label: 'Porcins', group: 'produits'},
  {id: '010776679', label: 'Ovins', group: 'produits'}
]);
// Séries céréalières suivies (Commission européenne, prix France, €/t) : produit et marché tels que publiés.
export const CEREAL_SERIES = Object.freeze([
  {product: 'Milling wheat', market: 'Rouen', label: 'Blé meunier · Rouen (rendu port)'},
  {product: 'Milling wheat', market: 'La Pallice', label: 'Blé meunier · La Pallice (rendu port)'},
  {product: 'Feed barley', market: 'Rouen', label: 'Orge fourragère · Rouen (rendu port)'},
  {product: 'Feed maize', market: 'Bordeaux', label: 'Maïs · Bordeaux (rendu port)'},
  {product: 'Feed maize', market: 'Rhin', label: 'Maïs · Rhin (FOB)'},
  {product: 'Durum wheat', market: 'La Pallice', label: 'Blé dur · La Pallice (rendu port)'}
]);
export const FERTILISER_LABELS = Object.freeze({'N (Nitrogen)': 'Engrais azotés (N)', 'P (Phosphorus)': 'Engrais phosphatés (P)', 'K (Potash)': 'Engrais potassiques (K)'});
export const MONTHS = Object.freeze(['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']);
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function inseeUrl(ids = INSEE_SERIES.map(s => s.id), start = INSEE_START) {
  const list = ids.filter(id => /^\d{9}$/.test(id));
  if (!list.length) throw new Error('Aucune série INSEE demandée.');
  return `${INSEE_API}${list.join('+')}?startPeriod=${encodeURIComponent(start)}`;
}

const attr = (text, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(text)?.[1] ?? '';
const unescapeXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Réponse SDMX de l'INSEE -> Map IDBANK -> {title, updated, points: [{period: 'AAAA-MM', value}]} (ordre chronologique). */
export function parseInseeSdmx(xml) {
  const out = new Map();
  for (const m of String(xml || '').matchAll(/<Series\b([^>]*)>([\s\S]*?)<\/Series>/g)) {
    const id = attr(m[1], 'IDBANK');
    if (!id) continue;
    const points = [];
    for (const o of m[2].matchAll(/<Obs\b([^>]*)\/?>/g)) {
      const period = attr(o[1], 'TIME_PERIOD'), value = Number(attr(o[1], 'OBS_VALUE'));
      if (/^\d{4}-\d{2}$/.test(period) && Number.isFinite(value)) points.push({period, value});
    }
    points.sort((a, b) => a.period.localeCompare(b.period));
    out.set(id, {title: unescapeXml(attr(m[1], 'TITLE_FR')), updated: attr(m[1], 'LAST_UPDATE'), points});
  }
  return out;
}

/** Prix « €241,92 » ou « 241.92 » -> 241.92 ; NaN sinon. */
export function parseEuroPrice(value) {
  if (typeof value === 'number') return value;
  const n = Number(String(value ?? '').replace(/[€\s  ]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}
const frDate = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

/** Prix céréaliers de la Commission -> Map « produit|marché » -> points hebdomadaires [{date, value}]. */
export function parseEuCereals(rows) {
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.memberStateCode && row.memberStateCode !== 'FR') continue;
    const date = frDate(row?.beginDate), value = parseEuroPrice(row?.price);
    if (!date || !Number.isFinite(value) || value <= 0) continue;
    const key = `${row.productName}|${row.marketName}`;
    if (!out.has(key)) out.set(key, []);
    out.get(key).push({date, value});
  }
  for (const list of out.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = list.length - 1; i > 0; i--) if (list[i].date === list[i - 1].date) list.splice(i, 1);
  }
  return out;
}
/** Prix des engrais (moyenne UE) -> Map produit -> points mensuels [{period, value}]. */
export function parseEuFertilisers(rows) {
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const month = EN_MONTHS.indexOf(row?.month), value = parseEuroPrice(row?.price);
    if (month < 0 || !Number.isInteger(row?.year) || !Number.isFinite(value) || !FERTILISER_LABELS[row?.product]) continue;
    if (!out.has(row.product)) out.set(row.product, []);
    out.get(row.product).push({period: `${row.year}-${String(month + 1).padStart(2, '0')}`, value});
  }
  for (const list of out.values()) list.sort((a, b) => a.period.localeCompare(b.period));
  return out;
}
/** Points hebdomadaires -> moyennes mensuelles {period, value}. */
export function monthlyMeans(points) {
  const months = new Map();
  for (const {date, value} of points || []) {
    const key = String(date).slice(0, 7);
    const m = months.get(key) || {sum: 0, n: 0};
    m.sum += value; m.n++; months.set(key, m);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([period, {sum, n}]) => ({period, value: sum / n}));
}

const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (a / b - 1) * 100 : null);
const shiftMonth = (period, delta) => {
  const [y, m] = period.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/**
 * Profil saisonnier : pour chaque année civile complète (12 mois), écart de chaque mois à la moyenne de l'année ;
 * moyenne de ces écarts sur les années retenues (10 au plus, 5 au moins), et nombre d'années où le mois est sous
 * sa moyenne annuelle. null si l'historique est trop court.
 */
export function seasonalProfile(monthly, {maxYears = 10, minYears = 5} = {}) {
  const byYear = new Map();
  for (const {period, value} of monthly || []) {
    const [y, m] = period.split('-').map(Number);
    if (!byYear.has(y)) byYear.set(y, new Array(12).fill(null));
    byYear.get(y)[m - 1] = value;
  }
  const years = [...byYear].filter(([, values]) => values.every(v => Number.isFinite(v) && v > 0)).map(([y]) => y).sort((a, b) => a - b).slice(-maxYears);
  if (years.length < minYears) return null;
  const sums = new Array(12).fill(0), below = new Array(12).fill(0);
  for (const y of years) {
    const values = byYear.get(y), mean = values.reduce((s, v) => s + v, 0) / 12;
    values.forEach((v, i) => { sums[i] += (v / mean - 1) * 100; if (v < mean) below[i]++; });
  }
  const deviation = sums.map(s => s / years.length);
  const order = deviation.map((d, i) => i).sort((a, b) => deviation[a] - deviation[b]);
  return {from: years[0], to: years.at(-1), years: years.length, deviation, below, low: order.slice(0, 2), high: order.slice(-2).reverse(),
    amplitude: Math.max(...deviation) - Math.min(...deviation)};
}

/** Indicateurs d'une série mensuelle : dernier point, variations, position dans la fourchette des 5 dernières années. */
export function seriesStats(monthly) {
  const points = (monthly || []).filter(p => Number.isFinite(p.value));
  if (!points.length) return null;
  const last = points.at(-1), byPeriod = new Map(points.map(p => [p.period, p.value]));
  const window = points.filter(p => p.period > shiftMonth(last.period, -60));
  const min = Math.min(...window.map(p => p.value)), max = Math.max(...window.map(p => p.value));
  const position = max > min ? (last.value - min) / (max - min) : null;
  return {last, change1m: pct(last.value, byPeriod.get(shiftMonth(last.period, -1))), change12m: pct(last.value, byPeriod.get(shiftMonth(last.period, -12))),
    min5y: min, max5y: max, position, season: seasonalProfile(points)};
}

const signed = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('fr-FR', {maximumFractionDigits: 1, minimumFractionDigits: 1})} %`;
export const formatChange = n => (n === null || n === undefined || !Number.isFinite(n) ? '—' : signed(n));
export function positionText(position) {
  if (position === null || !Number.isFinite(position)) return '';
  if (position <= .25) return 'dans le quart le plus bas de ses 5 dernières années';
  if (position >= .75) return 'dans le quart le plus haut de ses 5 dernières années';
  return 'dans la moyenne de ses 5 dernières années';
}
export const CAUTION = 'Repère statistique tiré des séries officielles passées, pas une prévision : un prix peut s’écarter fortement de ses moyennes.';

// Un mois n'est cité que s'il a été du bon côté de la moyenne annuelle au moins 60 % des années retenues.
export const MIN_REGULARITY = .6;
/**
 * Repère « quand acheter / quand vendre » : intrant -> mois historiquement les plus bas ; produit -> les plus hauts.
 * Toujours accompagné de la période, de la régularité (années sur N) et de l'avertissement. noun : « l’indice » (INSEE)
 * ou « le prix » (€/t).
 */
export function timingAdvice(stats, {role = 'intrants', noun = 'l’indice'} = {}) {
  const s = stats?.season;
  if (!s) return {text: 'Historique trop court pour dégager une saisonnalité fiable (5 années complètes au moins).', caution: CAUTION, months: []};
  const buy = role === 'intrants';
  const regular = i => (buy ? s.below[i] : s.years - s.below[i]);
  const ranked = s.deviation.map((d, i) => i).sort((a, b) => (buy ? s.deviation[a] - s.deviation[b] : s.deviation[b] - s.deviation[a]));
  const months = ranked.filter(i => (buy ? s.deviation[i] < 0 : s.deviation[i] > 0) && regular(i) / s.years >= MIN_REGULARITY).slice(0, 2);
  const now = positionText(stats.position), tail = now ? ` Aujourd’hui, ${noun} est ${now}.` : '';
  if (s.amplitude < 2 || !months.length) {
    return {text: `Pas de mois ${buy ? 'régulièrement moins cher' : 'régulièrement mieux payé'} (${s.from}–${s.to}) : le moment de l’année a peu compté jusqu’ici.${tail}`,
      caution: CAUTION, months: []};
  }
  const parts = months.map(i => `${MONTHS[i]} (${signed(s.deviation[i])} en moyenne, ${regular(i)} année${regular(i) > 1 ? 's' : ''} sur ${s.years})`);
  const lead = buy ? `Achat : historiquement, ${noun} est au plus bas en ` : `Vente : historiquement, ${noun} est au plus haut en `;
  return {text: `${lead}${parts.join(' et ')}, par rapport à la moyenne de l’année (${s.from}–${s.to}).${tail}`, caution: CAUTION, months};
}
