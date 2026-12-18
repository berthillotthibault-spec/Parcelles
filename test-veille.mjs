// 10.44 : appli Marchés — actualités (veille.js), calendrier et liens (veille-calendar.js), relais (tools/worker-veille.example.js).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {FEEDS, TOPICS, parseRss, mergeNews, safeLink, relayUrl, isAgricultural} from './veille.js';
import {KEY_DATES, LINK_GROUPS, VERIFIED_ON, upcomingDates, daysUntil} from './veille-calendar.js';
import worker, {upstreamFor, fetchUpstream, FEEDS as WORKER_FEEDS, PM_PREFIX, BSV_FEEDS, BSV_TTL} from './tools/worker-veille.example.js';
import {BSV_SOURCES} from './bsv.js';
import {PM_ARCHIVE_PREFIX} from './cadastre-owners.js';

const OFFICIAL = /^https:\/\/(www\.|www1\.)?(agriculture\.gouv\.fr|telepac\.agriculture\.gouv\.fr|mesdemarches\.agriculture\.gouv\.fr|agreste\.agriculture\.gouv\.fr|impots\.gouv\.fr|msa\.fr|franceagrimer\.fr|visionet\.franceagrimer\.fr|aides-territoires\.beta\.gouv\.fr|entreprendre\.service-public\.(gouv\.)?fr|service-public\.gouv\.fr|ephy\.anses\.fr|chambres-agriculture\.fr|arvalis\.fr|idele\.fr)\//;

test('flux : sources officielles, mêmes identifiants et adresses que le relais', () => {
  assert.ok(FEEDS.every(f => OFFICIAL.test(f.url)));
  assert.deepEqual(Object.fromEntries(FEEDS.map(f => [f.id, f.url])), WORKER_FEEDS);
  assert.equal(PM_PREFIX, PM_ARCHIVE_PREFIX, 'relais et application autorisent la même archive DGFiP');
});

test('RSS : CDATA, entités, liens https seulement, thème, seuls les articles agricoles', () => {
  const xml = `<rss><channel><item><title><![CDATA[PAC : l’aide &amp; la télédéclaration]]></title><link>https://agriculture.gouv.fr/pac</link>
    <pubDate>Fri, 04 Dec 2026 18:40:37 +0100</pubDate><description>&lt;p&gt;Les exploitants&#160;agricoles…&lt;/p&gt;</description></item>
    <item><title>Piège</title><link>javascript:alert(1)</link></item>
    <item><title>Journée de la Stratégie PI</title><link>https://www.service-public.gouv.fr/a</link></item>
    <item><title>Suppression du régime simplifié de TVA</title><link>https://www.service-public.gouv.fr/b</link></item></channel></rss>`;
  const all = parseRss(xml, {id: 'agri', label: 'Ministère'});
  assert.deepEqual(all.map(i => i.title), ['PAC : l’aide & la télédéclaration'], 'lien javascript: et articles non agricoles écartés');
  assert.equal(all[0].summary, 'Les exploitants agricoles…');
  assert.equal(all[0].date, '2026-12-04T17:40:37.000Z');
  assert.equal(all[0].topic, 'pac');
  assert.equal(all[0].source, 'Ministère');
  assert.equal(safeLink('data:text/html,x'), '');
  assert.ok(TOPICS.every(t => t.re instanceof RegExp));
});

test('filtre agricole : sujets de l’exploitation gardés, sujets voisins écartés (titres réels des flux officiels)', () => {
  for (const title of ['Influenza aviaire : la situation en France', 'Sécheresse 2026 : 78 % des communes herbagères éligibles à l’indemnisation',
    'Actualités réglementaires phytosanitaires (semaine 49)', 'Augmentation du seuil des aides de minimis pour le secteur de l\'agriculture',
    'Prix du blé et de l’orge', 'Lauréats de l’appel à projets « Innovation variétale des filières légumineuses »']) assert.ok(isAgricultural(title), title);
  for (const title of ['Les formations et diplômes de l\'enseignement agricole', 'Calendrier des courses hippiques 2027', 'L’été 2026, une épreuve inédite pour les forêts françaises',
    'Augmentation du Smic : quel impact pour les entreprises ?', 'Prélèvement à la source des cotisations sociales par les plateformes', 'Le niveau de la Journée PI',
    '« Stop au gaspillage alimentaire ! » : le ministère de l\'Agriculture renouvelle sa campagne']) assert.ok(!isAgricultural(title), title);
  const topic = title => TOPICS.find(t => t.re.test(title))?.id;
  assert.equal(topic('Influenza aviaire : la situation en France'), 'elevage');
  assert.equal(topic('Herbicides : nouvelles autorisations'), 'cultures');
  assert.equal(topic('Nitrates : contrôle des zones vulnérables'), 'climat');
  assert.equal(topic('Taux de cotisations MSA 2027'), 'social');
});

test('fusion : sans doublon, plus récents d’abord, articles sans date à la fin dans l’ordre', () => {
  const a = [{link: 'https://x/1', date: '2026-12-01T00:00:00Z'}, {link: 'https://x/2', date: ''}];
  const b = [{link: 'https://x/1', date: '2026-12-01T00:00:00Z'}, {link: 'https://x/3', date: '2026-12-03T00:00:00Z'}, {link: 'https://x/4', date: ''}];
  assert.deepEqual(mergeNews([a, b]).map(i => i.link), ['https://x/3', 'https://x/1', 'https://x/2', 'https://x/4']);
  assert.equal(relayUrl('https://r.test/', 'feed', {id: 'agri'}), 'https://r.test/feed?id=agri');
  assert.throws(() => relayUrl('', 'feed'), /non configuré/);
});

test('calendrier : chaque date est sourcée sur un site officiel, statut explicite, ordre et décompte', () => {
  assert.match(VERIFIED_ON, /^\d{4}-\d{2}-\d{2}$/);
  for (const d of KEY_DATES) {
    assert.ok(OFFICIAL.test(d.source), `${d.title} : source officielle (${d.source})`);
    assert.ok(['confirmé', 'à confirmer'].includes(d.status));
    assert.ok(d.status === 'à confirmer' || /^\d{4}-\d{2}-\d{2}$/.test(d.date), `${d.title} : une date confirmée a une date`);
    assert.ok(d.title && d.detail && d.sourceLabel);
  }
  const next = upcomingDates('2027-01-02');
  assert.deepEqual(next.map(d => d.date), ['2027-02-05', '2027-05-04', '2027-05-04', '2027-05-05', '']);
  assert.equal(upcomingDates('2026-12-06')[0].date, '2026-12-15');
  assert.equal(daysUntil('2026-12-15', '2026-12-06'), 9);
  assert.equal(daysUntil('2027-05-04', '2026-12-31'), 124);
});

test('liens : tous officiels ou institutionnels, https, libellé et description', () => {
  const links = LINK_GROUPS.flatMap(g => g.links);
  assert.ok(links.length >= 12);
  for (const l of links) { assert.ok(OFFICIAL.test(l.url), l.url); assert.ok(l.label && l.detail); }
  assert.deepEqual(LINK_GROUPS.map(g => g.id), ['demarches', 'aides', 'conseils']);
});

test('relais : liste blanche stricte, plages bornées, années valides', () => {
  const plan = path => upstreamFor(new URL(`https://relais.test${path}`), {year: 2026});
  assert.equal(plan('/feed?id=agri').url, 'https://agriculture.gouv.fr/rss.xml');
  assert.equal(plan('/feed?id=evil').status, 404);
  assert.equal(plan('/feed?url=https://evil.example').status, 404);
  assert.match(plan('/eu/cereal?since=2016').url, /cereal\/prices\?memberStateCodes=FR&beginDate=01\/01\/2016$/);
  assert.equal(plan('/eu/cereal?since=1990').status, 400);
  assert.match(plan('/eu/fertiliser').url, /fertiliser\/prices\?memberStateCodes=FR$/);
  const zip = u => `/zip?url=${encodeURIComponent(u)}`;
  assert.deepEqual(plan(`${zip(`${PM_PREFIX}a`)}&start=0&end=99`), {url: `${PM_PREFIX}a`, range: 'bytes=0-99', ttl: 0, type: 'application/octet-stream'});
  assert.equal(plan(`${zip(`${PM_PREFIX}a`)}&suffix=65536`).range, 'bytes=-65536');
  assert.equal(plan(`${zip('https://evil.example/a.zip')}&suffix=10`).status, 403);
  assert.equal(plan(`${zip(`${PM_PREFIX}../../x`)}&suffix=10`).status, 403);
  assert.equal(plan(`${zip(`${PM_PREFIX}a`)}&start=0&end=${32 * 1024 * 1024}`).status, 400);
  assert.equal(plan(`${zip(`${PM_PREFIX}a`)}&start=9&end=1`).status, 400);
  assert.equal(plan('/autre').status, 404);
});

test('relais : origine autorisée seulement, GET seulement, réponse CORS', async () => {
  const env = {ALLOWED_ORIGINS: 'https://app.test'};
  const req = (path, init = {}) => new Request(`https://relais.test${path}`, {...init, headers: {origin: 'https://app.test', ...(init.headers || {})}});
  assert.equal((await worker.fetch(new Request('https://relais.test/health', {headers: {origin: 'https://evil.test'}}), env)).status, 403);
  const pre = await worker.fetch(req('/feed?id=agri', {method: 'OPTIONS'}), env);
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://app.test');
  assert.equal((await worker.fetch(req('/feed?id=agri', {method: 'POST'}), env)).status, 405);
  const health = await worker.fetch(req('/health'), env);
  assert.deepEqual(await health.json(), {ok: true});
  const bad = await worker.fetch(req('/feed?id=evil'), env);
  assert.equal(bad.status, 404); assert.equal(bad.headers.get('access-control-allow-origin'), 'https://app.test');
});

test('relais : nouvelle tentative sur erreur 5xx ou coupure, jamais sur 4xx', async () => {
  const real = globalThis.fetch, wait = async () => {};
  try {
    const answers = [new Error('coupure'), new Response('x', {status: 500}), new Response('ok', {status: 200})];
    let calls = 0;
    globalThis.fetch = async () => { const a = answers[calls++]; if (a instanceof Error) throw a; return a; };
    assert.equal((await fetchUpstream({url: 'https://x.test'}, {wait})).status, 200); assert.equal(calls, 3);
    calls = 0; globalThis.fetch = async () => { calls++; return new Response('', {status: 404}); };
    assert.equal((await fetchUpstream({url: 'https://x.test'}, {wait})).status, 404); assert.equal(calls, 1);
    calls = 0; globalThis.fetch = async () => { calls++; return new Response('', {status: 503}); };
    assert.equal((await fetchUpstream({url: 'https://x.test'}, {wait})).status, 503); assert.equal(calls, 3);
    globalThis.fetch = async () => { throw new Error('coupure'); };
    assert.equal(await fetchUpstream({url: 'https://x.test'}, {wait}), null);
  } finally { globalThis.fetch = real; }
});

test('BSV : le relais et l’application décrivent les mêmes régions et les mêmes modèles, adresses fixes', () => {
  assert.deepEqual(Object.keys(BSV_FEEDS).sort(), Object.keys(BSV_SOURCES).sort());
  for (const id of Object.keys(BSV_SOURCES)) assert.equal(BSV_FEEDS[id].model, BSV_SOURCES[id].model, id);
  for (const feed of Object.values(BSV_FEEDS)) {
    for (const url of feed.urls || [feed.url]) assert.match(url, /^https:\/\/(draaf|driaaf)\.[a-z-]+\.agriculture\.gouv\.fr\//);
  }
  assert.equal(BSV_FEEDS['84'].url, 'https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/spip.php?page=backend&id_rubrique=292');
  assert.equal(Object.keys(WORKER_FEEDS).length, 4, 'les bulletins ne rejoignent pas la liste des actualités');
});

test('BSV : /bsv?id= sur adresse fixe, 404 si inconnu (y compris noms d’objets), url= ignoré, cache de 6 h', () => {
  const plan = path => upstreamFor(new URL(`https://relais.test${path}`));
  assert.deepEqual(plan('/bsv?id=84').urls, [BSV_FEEDS['84'].url]);
  assert.equal(plan('/bsv?id=84').ttl, BSV_TTL);
  assert.equal(BSV_TTL, 6 * 3600);
  assert.deepEqual(plan('/bsv?id=84&url=https://evil.example/x.pdf').urls, [BSV_FEEDS['84'].url]);
  assert.equal(plan('/bsv?id=evil').status, 404);
  assert.equal(plan('/bsv?id=constructor').status, 404);
  assert.equal(plan('/bsv').status, 404);
  assert.equal(plan('/bsv?id=75').urls.length, 3);
});

test('BSV : pages html réunies avec le séparateur ; 502 quand aucune page ne répond ; origine contrôlée', async () => {
  const real = globalThis.fetch, env = {ALLOWED_ORIGINS: 'https://app.test'};
  const req = path => new Request(`https://relais.test${path}`, {headers: {origin: 'https://app.test'}});
  try {
    globalThis.fetch = async url => new Response(`<a href="${url}">x</a>`, {status: 200});
    const res = await worker.fetch(req('/bsv?id=75'), env);
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.equal(body.split('<!-- bsv-page -->').length, 3);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.test');
    globalThis.fetch = async () => new Response('', {status: 404});
    assert.equal((await worker.fetch(req('/bsv?id=75'), env)).status, 502);
    assert.equal((await worker.fetch(new Request('https://relais.test/bsv?id=84', {headers: {origin: 'https://evil.test'}}), env)).status, 403);
  } finally { globalThis.fetch = real; }
});
