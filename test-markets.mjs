// 10.44 : appli Marchés, cours et repères (markets.js). Réponses fictives au format des sources officielles.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {INSEE_SERIES, SERIES_FAMILIES, inseeUrl, parseInseeSdmx, parseEuroPrice, parseEuCereals, parseEuFertilisers, monthlyMeans, seasonalProfile, seriesStats,
  timingAdvice, formatChange, positionText, CAUTION, MIN_REGULARITY} from './markets.js';

// Série mensuelle synthétique : base qui monte de 1 %/an, creux en juillet (−6 %), pic en décembre (+6 %).
function synthetic({from = 2015, to = 2026, lastMonth = 10, dip = 6, peak = 6, noisyYears = []} = {}) {
  const points = [];
  for (let y = from; y <= to; y++) for (let m = 1; m <= 12; m++) {
    if (y === to && m > lastMonth) break;
    let f = 1;
    if (m === 7) f -= dip / 100;
    if (m === 12) f += peak / 100;
    if (noisyYears.includes(y) && m === 7) f += 2 * dip / 100;
    points.push({period: `${y}-${String(m).padStart(2, '0')}`, value: 100 * (1 + (y - from) / 100) * f});
  }
  return points;
}

test('URL INSEE : identifiants vérifiés à 9 chiffres, une seule requête', () => {
  assert.equal(INSEE_SERIES.length, 91);
  assert.ok(INSEE_SERIES.every(s => /^\d{9}$/.test(s.id) && ['intrants', 'produits'].includes(s.group)));
  assert.equal(new Set(INSEE_SERIES.map(s => s.id)).size, 91);
  for (const s of INSEE_SERIES) assert.ok(SERIES_FAMILIES[s.group].some(([k]) => k === s.family), `${s.label} : rubrique connue`);
  for (const [group, families] of Object.entries(SERIES_FAMILIES)) for (const [k] of families) assert.ok(INSEE_SERIES.some(s => s.group === group && s.family === k), `${k} : non vide`);
  assert.ok(inseeUrl().length < 2000, 'une seule requête GET raisonnable');
  assert.equal(inseeUrl(['010777319', 'x', '010776600'], '2015-01'), 'https://api.insee.fr/series/BDM/data/SERIES_BDM/010777319+010776600?startPeriod=2015-01');
  assert.throws(() => inseeUrl(['abc']), /Aucune série/);
});

test('SDMX INSEE : séries, observations triées, valeurs absentes ignorées, titres décodés', () => {
  const xml = `<?xml version='1.0'?><message:StructureSpecificData><message:DataSet>
    <Series IDBANK="010777319" TITLE_FR="Indice IPAMPA - Engrais &amp; amendements" LAST_UPDATE="2026-11-27" FREQ="M">
      <Obs TIME_PERIOD="2026-10" OBS_VALUE="185.1" OBS_STATUS="A"/><Obs TIME_PERIOD="2026-09" OBS_VALUE="183.1"/><Obs TIME_PERIOD="2026-08" OBS_VALUE="NaN"/></Series>
    <Series IDBANK="010776600" TITLE_FR="Blé tendre"><Obs TIME_PERIOD="2026-10" OBS_VALUE="124.9"/></Series></message:DataSet></message:StructureSpecificData>`;
  const map = parseInseeSdmx(xml);
  assert.deepEqual([...map.keys()], ['010777319', '010776600']);
  assert.equal(map.get('010777319').title, 'Indice IPAMPA - Engrais & amendements');
  assert.deepEqual(map.get('010777319').points, [{period: '2026-09', value: 183.1}, {period: '2026-10', value: 185.1}]);
  assert.equal(parseInseeSdmx('').size, 0);
});

test('prix européens : format « €241,92 », marchés français, doublons de semaine, engrais par mois', () => {
  assert.equal(parseEuroPrice('€241,92'), 241.92);
  assert.equal(parseEuroPrice('€1.241,50'), 1241.5);
  assert.ok(Number.isNaN(parseEuroPrice('n/a')));
  const cer = parseEuCereals([
    {memberStateCode: 'FR', beginDate: '16/11/2026', price: '€239,22', productName: 'Milling wheat', marketName: 'Rouen'},
    {memberStateCode: 'FR', beginDate: '09/11/2026', price: '€240,00', productName: 'Milling wheat', marketName: 'Rouen'},
    {memberStateCode: 'FR', beginDate: '09/11/2026', price: '€240,00', productName: 'Milling wheat', marketName: 'Rouen'},
    {memberStateCode: 'DE', beginDate: '09/11/2026', price: '€250,00', productName: 'Milling wheat', marketName: 'Hamburg'},
    {memberStateCode: 'FR', beginDate: 'mauvaise', price: '€1', productName: 'Feed maize', marketName: 'Rhin'}]);
  assert.deepEqual([...cer.keys()], ['Milling wheat|Rouen']);
  assert.deepEqual(cer.get('Milling wheat|Rouen'), [{date: '2026-11-09', value: 240}, {date: '2026-11-16', value: 239.22}]);
  assert.deepEqual(monthlyMeans([{date: '2026-11-02', value: 200}, {date: '2026-11-09', value: 210}, {date: '2026-10-26', value: 190}]),
    [{period: '2026-10', value: 190}, {period: '2026-11', value: 205}]);
  const fert = parseEuFertilisers([{year: 2026, month: 'Sep', product: 'N (Nitrogen)', price: 469.0}, {year: 2026, month: 'Aug', product: 'N (Nitrogen)', price: 460},
    {year: 2026, month: 'Sep', product: 'Autre', price: 1}, {year: '2026', month: 'Sep', product: 'K (Potash)', price: 1}]);
  assert.deepEqual([...fert.keys()], ['N (Nitrogen)']);
  assert.deepEqual(fert.get('N (Nitrogen)').map(p => p.period), ['2026-08', '2026-09']);
});

test('saisonnalité : années complètes seulement, 10 au plus, 5 au moins, mois réguliers', () => {
  const s = seasonalProfile(synthetic());
  assert.equal(s.from, 2016); assert.equal(s.to, 2025); assert.equal(s.years, 10);
  assert.equal(s.low[0], 6); assert.equal(s.high[0], 11);
  assert.equal(s.below[6], 10);
  assert.equal(seasonalProfile(synthetic({from: 2022})), null, '4 années complètes : trop court');
});

test('repère d’achat ou de vente : mois réguliers seulement, toujours avec l’avertissement', () => {
  const stats = seriesStats(synthetic());
  const buy = timingAdvice(stats, {role: 'intrants'});
  assert.match(buy.text, /^Achat : historiquement, l’indice est au plus bas en juillet \(−\d+,\d % en moyenne, 10 années sur 10\)/);
  assert.match(buy.text, /\(2016–2025\)/);
  assert.equal(buy.caution, CAUTION);
  assert.match(CAUTION, /pas une prévision/);
  const sell = timingAdvice(stats, {role: 'produits', noun: 'le prix'});
  assert.match(sell.text, /^Vente : historiquement, le prix est au plus haut en décembre/);
  // Creux de juillet présent 4 années sur 10 seulement : sous le seuil de régularité, il n'est pas cité.
  const irregular = seriesStats(synthetic({noisyYears: [2016, 2017, 2018, 2019, 2020, 2021]}));
  assert.ok(irregular.season.below[6] / irregular.season.years < MIN_REGULARITY);
  assert.doesNotMatch(timingAdvice(irregular).text, /juillet/);
  const flat = seriesStats(synthetic({dip: 0, peak: 0}));
  assert.match(timingAdvice(flat).text, /^Pas de mois régulièrement moins cher/);
  assert.match(timingAdvice(seriesStats(synthetic({from: 2023}))).text, /trop court/);
  assert.match(timingAdvice(null).text, /trop court/);
});

test('indicateurs : variations sur 1 et 12 mois, position sur 5 ans, formats', () => {
  const stats = seriesStats([{period: '2025-10', value: 100}, {period: '2026-09', value: 120}, {period: '2026-10', value: 126}]);
  assert.equal(stats.last.period, '2026-10');
  assert.equal(Math.round(stats.change1m * 10) / 10, 5);
  assert.equal(Math.round(stats.change12m), 26);
  assert.equal(stats.position, 1);
  assert.equal(formatChange(5), '+5,0 %');
  assert.equal(formatChange(-2.25), '−2,3 %');
  assert.equal(formatChange(null), '—');
  assert.equal(positionText(1), 'dans le quart le plus haut de ses 5 dernières années');
  assert.equal(positionText(0.1), 'dans le quart le plus bas de ses 5 dernières années');
  assert.equal(positionText(0.5), 'dans la moyenne de ses 5 dernières années');
  assert.equal(seriesStats([]), null);
});

// 10.45 : markets-data.js — réseau à la première lecture de la session (lancement), puis cache ; repli hors connexion.
test('données : rafraîchies au premier appel de la session même si le cache est récent, puis cache', async () => {
  const {cached} = await import('./markets-data.js');
  const db = new Map([['k', {at: 1000, value: 'ancien'}]]);
  const storage = {get: async k => db.get(k), set: async (k, v) => { db.set(k, v); }};
  const session = new Set(), pending = new Map();
  let calls = 0, now = 2000;
  const load = async () => `neuf ${++calls}`;
  const opts = {now: () => now, session, pending};
  const first = await cached(storage, 'k', 3600e3, load, opts);
  assert.equal(first.value, 'neuf 1', 'cache récent mais pas encore rafraîchi depuis le lancement');
  assert.equal((await cached(storage, 'k', 3600e3, load, opts)).value, 'neuf 1', 'ensuite le cache sert');
  now += 3601e3;
  assert.equal((await cached(storage, 'k', 3600e3, load, opts)).value, 'neuf 2', 'cache périmé dans la session');
  const [a, b] = await Promise.all([cached(storage, 'x', 1, load, opts), cached(storage, 'x', 1, load, opts)]);
  assert.equal(a.value, b.value, 'une seule requête pour deux appels simultanés');
  const fail = await cached(storage, 'k', 0, async () => { throw new Error('hors ligne'); }, {now: () => now, session: new Set(), pending});
  assert.equal(fail.fresh, false);
  assert.equal(fail.value, 'neuf 2', 'repli sur la dernière copie');
  await assert.rejects(cached(storage, 'vide', 0, async () => { throw new Error('hors ligne'); }, {session: new Set(), pending}), /hors ligne/);
});

test('démarrage : INSEE toujours, relais seulement s’il est configuré, rien hors connexion', async () => {
  const {refreshAtStartup, CACHE_KEYS} = await import('./markets-data.js');
  const db = new Map(), storage = {get: async k => db.get(k), set: async (k, v) => { db.set(k, v); }};
  const urls = [];
  const fetchFn = async url => { urls.push(url); return {ok: true, text: async () => '<rss></rss>', json: async () => []}; };
  assert.equal(await refreshAtStartup({storage, fetchFn, nav: {onLine: false}}), null);
  assert.equal(await refreshAtStartup({storage, fetchFn, nav: {onLine: true, connection: {saveData: true}}}), null);
  assert.equal(urls.length, 0);
  const options = {session: new Set(), pending: new Map()};
  assert.deepEqual(await refreshAtStartup({storage, fetchFn, nav: {onLine: true}, endpoint: () => '', options}), {insee: true});
  assert.ok(db.has(CACHE_KEYS.insee));
  urls.length = 0;
  const res = await refreshAtStartup({storage, fetchFn, nav: {onLine: true}, endpoint: () => 'https://r.test', options: {session: new Set(), pending: new Map()}});
  assert.deepEqual(res, {insee: true, cereals: true, fertilisers: true, news: true});
  assert.ok(urls.some(u => u.startsWith('https://r.test/feed?id=')) && urls.some(u => u.startsWith('https://r.test/eu/cereal')));
});

test('une source muette est expliquée en français, jamais avec le message du navigateur', async () => {
  const {sourceMessage} = await import('./markets.js');
  assert.equal(sourceMessage(new TypeError('Failed to fetch'), 'Les cours'), 'Pas de réseau. Les cours s’afficheront dès la prochaine connexion.');
  assert.equal(sourceMessage(new Error('HTTP 503'), 'Les cours'), 'La source officielle ne répond pas pour le moment.');
});
