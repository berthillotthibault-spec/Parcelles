// 10.62 : bulletins de santé du végétal (bsv.js). Extraits réels, réduits (quelques articles et PDF) : ARA, BFC, Grand Est, PACA, Pays de la Loire.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BSV_SOURCES, BSV_CATEGORIES, AUVERGNE_DEPTS, cropCategory, dateFromText, numberFromText, editionOf, editionFor, officialLink, parseBsvFeed,
  bulletinsFor, parcelBulletin, farmCategories, unseenBulletins, addSeen, bsvRowsFrom, regionFrom, parseCommune, fetchBulletins, readCache, 
writeCache, localIsoDay} from './bsv.js';

const TODAY = '2026-12-18';

const ARA = `
<rss><channel><item><title>BSV Grandes Cultures Auvergne N&#176;40 du 9 d&#233;cembre 2026</title>
<link>https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/bsv-grandes-cultures-auvergne-no40-du-9-decembre-2026-a6827.html?mtm_campaign=rss</link>
<dc:date>2026-12-09T12:57:46Z</dc:date>
<enclosure url="https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/IMG/pdf/20261209_bsv_grandes_cultures_auvergne_n_40.pdf" length="1430365" 
type="application/pdf" />
</item><item><title>BSV Grandes Cultures Rh&#244;ne-Alpes N&#176;35 du 2 d&#233;cembre 2026</title>
<link>https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/bsv-grandes-cultures-rhone-alpes-no35-du-2-decembre-2026-a6825.html?mtm_campaign=rss
</link><dc:date>2026-12-04T06:43:11Z</dc:date>
<enclosure url="https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/IMG/pdf/20261202_bsv_grandes_cultures_ra_35.pdf" length="5673761" 
type="application/pdf" />
</item></channel></rss>
`;

const BFC = `
<rss><channel><item><title>Bulletins de Sant&#233; du V&#233;g&#233;tal - Grandes cultures Bourgogne-Franche-Comt&#233; - saison 2026-2027</title>

<dc:date>2026-08-05T09:44:34Z</dc:date>
<enclosure url="https://draaf.bourgogne-franche-comte.agriculture.gouv.fr/IMG/pdf/bsv_gc_n_11_du_20_10_2026.pdf" length="3263075" 
type="application/pdf" /> 
<enclosure url="https://draaf.bourgogne-franche-comte.agriculture.gouv.fr/IMG/pdf/bsv_gc_n16_du_02_12_2026.pdf" length="787920" 
type="application/pdf" /> 
<enclosure url="https://draaf.bourgogne-franche-comte.agriculture.gouv.fr/IMG/pdf/bsv_gc_n01_du_04_08_26.pdf" length="1969688" type="application/pdf" 
/>
</item></channel></rss>
`;

const GE = `
<rss><channel><item><title>Territoire champardennais</title>
<link>https://draaf.grand-est.agriculture.gouv.fr/territoire-champardennais-a4841.html?mtm_campaign=rss</link><dc:date>2025-12-19T10:22:54Z</dc:date>
<enclosure url="https://draaf.grand-est.agriculture.gouv.fr/IMG/pdf/char_gdes_cultures_no35_du_14-10-26.pdf" length="1090959" type="application/pdf" 
/> 
<enclosure url="https://draaf.grand-est.agriculture.gouv.fr/IMG/pdf/char_gdes_cultures_no4_du_04-03-26.pdf" length="1002967" type="application/pdf" 
/> 
<enclosure url="https://draaf.grand-est.agriculture.gouv.fr/IMG/pdf/char_gdes_cultures_no30_du_09-09-26.pdf" length="1340436" type="application/pdf" 
/>
</item></channel></rss>
`;

const PACA = `
<rss><channel><item><title>Bulletin N&#176;24 - 18 d&#233;cembre 2026</title>
<link>https://draaf.paca.agriculture.gouv.fr/bulletin-no24-18-decembre-2026-a4997.html?mtm_campaign=rss</link><dc:date>2026-12-18T15:12:46Z</dc:date>
<enclosure url="https://draaf.paca.agriculture.gouv.fr/IMG/pdf/bsv_maraichage_no24_du_18_decembre_2026.pdf" length="2204915" type="application/pdf" />
</item></channel></rss>
`;

const PDL = `
<div class="rss_texte">

<a href="IMG/pdf/note_arrete_abeilles_pour_bsv_2022.pdf" class="spip_in" type="application/pdf">"Les abeilles, des alli&eacute;es pour nos cultures"
</a>

<a href="IMG/pdf/note_nat._abeilles_et_autres_insectes_pollinisateurs_reglementation_version_consolidee_26_04_2023_def-1.pdf" class="spip_in" 
type="application/pdf">"insectes pollinisateurs" du 26.04.2023
</a>
<a href="IMG/pdf/bsv_grandescultures_20261208.pdf" class="spip_in" type="application/pdf">du 08 d&eacute;cembre 2026</a>
</div>
`;

const SRC = Object.keys(BSV_SOURCES);
const FARM = [{culture: 'Blé tendre'}, {culture: 'Maïs grain'}, {culture: 'Prairie permanente', deletedAt: 1}];

test('sources : 13 régions, modèle connu, page officielle en https', () => {
  assert.deepEqual(SRC.sort(), ['11', '24', '27', '28', '32', '44', '52', '53', '75', '76', '84', '93', '94']);
  for (const id of SRC) {
    const s = BSV_SOURCES[id];
    assert.ok(['bulletin', 'standing', 'html'].includes(s.model), id);
    assert.match(s.page, /^https:\/\/(draaf|driaaf)\.[a-z-]+\.agriculture\.gouv\.fr\//, id);
  }
  assert.deepEqual(AUVERGNE_DEPTS, ['03', '15', '43', '63']);
  assert.equal(BSV_CATEGORIES.length, 5);
});

test('catégories : cultures de l’exploitation, hors-sujet écartés', () => {
  assert.equal(cropCategory('BSV Grandes Cultures Rhône-Alpes N°35 du 2 décembre 2026'), 'grandes-cultures');
  assert.equal(cropCategory('Bulletin N°24 - 18 décembre 2026 bsv_maraichage_no24'), 'legumes');
  assert.equal(cropCategory('Vigne Haut-Poitou'), 'vigne');
  assert.equal(cropCategory('BSV CORSE OLEICULTURE n°13'), 'fruits');
  assert.equal(cropCategory('Bulletins de santé du végétal - Prairies Bourgogne'), 'prairie');
  assert.equal(cropCategory('Buletin d’alerte botrytis N° 7 bsvhorti_20261216'), 'autre');
  assert.equal(cropCategory('Les abeilles, des alliées pour nos cultures'), null);
  assert.equal(cropCategory('Blé tendre'), 'grandes-cultures');
});

test('dates : français, compactes, numériques ; pas de date pour un texte sans date', () => {
  assert.equal(dateFromText('2 décembre 2026'), '2026-12-02');
  assert.equal(dateFromText('15 12 2026'), '2026-12-15');
  assert.equal(dateFromText('20261209_bsv_grandes_cultures_auvergne_n_40.pdf'), '2026-12-09');
  assert.equal(dateFromText('char_gdes_cultures_no35_du_14-10-26.pdf'), '2026-10-14');
  assert.equal(dateFromText('bsv_gc_n_3_du_25_08_2026.pdf'), '2026-08-25');
  assert.equal(dateFromText('31 février 2026'), '');
  assert.equal(dateFromText('Territoire lorrain'), '');
  assert.equal(numberFromText('BSV Grandes Cultures Auvergne N°40 du 9 décembre 2026'), 40);
  assert.equal(numberFromText('bsv_gc_n16_du_02_12_2026.pdf'), 16);
  assert.equal(numberFromText('bsv_gc_n_3_du_25_08_2026.pdf'), 3);
  assert.equal(numberFromText('bsv_gc_na_aqui_41_bilan'), null, 'pas de numéro sans « n »');
  assert.equal(localIsoDay(new Date(2026, 11, 3, 10)), '2026-12-03');
});

test('édition : Ain et Rhône-Alpes = Rhône-Alpes ; 03, 15, 43, 63 = Auvergne ; autres régions sans édition', () => {
  assert.equal(editionOf('BSV Grandes Cultures Auvergne N°40'), 'auvergne');
  assert.equal(editionOf('BSV Grandes Cultures Rhone Alpes N°35'), 'rhone-alpes');
  assert.equal(editionOf('BSV grandes cultures n°9'), '');
  assert.equal(editionFor('84', '01'), 'rhone-alpes');
  assert.equal(editionFor('84', '63'), 'auvergne');
  assert.equal(editionFor('84', ''), null);
  assert.equal(editionFor('27', '21'), null);
});

test('liens : https du domaine agriculture.gouv.fr seulement, suivi mtm_campaign retiré', () => {
  const base = 'https://draaf.bretagne.agriculture.gouv.fr/';
  assert.equal(officialLink('https://draaf.bretagne.agriculture.gouv.fr/a.pdf?mtm_campaign=rss', base), 'https://draaf.bretagne.agriculture.gouv.fr/a.pdf');
  assert.equal(officialLink('IMG/pdf/b.pdf', base), 'https://draaf.bretagne.agriculture.gouv.fr/IMG/pdf/b.pdf');
  assert.equal(officialLink('http://draaf.bretagne.agriculture.gouv.fr/a.pdf', base), '');
  assert.equal(officialLink('https://evil.example/a.pdf', base), '');
  assert.equal(officialLink('javascript:alert(1)', base), '');
  assert.equal(officialLink('https://agriculture.gouv.fr.evil.example/a.pdf', base), '');
});

test('Auvergne-Rhône-Alpes (modèle bulletin) : un bulletin par article, date dc:date, édition lue dans le titre', () => {
  const {items} = parseBsvFeed(ARA, {sourceId: '84', today: TODAY});
  assert.equal(items.length, 2);
  const [auv, ra] = items;
  assert.equal(auv.date, '2026-12-09');
  assert.equal(auv.edition, 'auvergne');
  assert.equal(auv.number, 40);
  assert.equal(auv.category, 'grandes-cultures');
  assert.equal(auv.id, 'https://draaf.auvergne-rhone-alpes.agriculture.gouv.fr/bsv-grandes-cultures-auvergne-no40-du-9-decembre-2026-a6827.html');
  assert.match(auv.pdf, /^https:\/\/draaf\.auvergne-rhone-alpes\.agriculture\.gouv\.fr\/IMG\/pdf\/20261209_bsv_grandes_cultures_auvergne_n_40\.pdf$/);
  assert.equal(ra.edition, 'rhone-alpes');
  assert.equal(ra.date, '2026-12-04');
  assert.equal(ra.sourceName, 'Auvergne-Rhône-Alpes');
  assert.deepEqual(bulletinsFor(items, {categories: ['grandes-cultures'], edition: 'rhone-alpes'}).latest.map(b => b.number), [35]);
});

test('Bourgogne-Franche-Comté (modèle standing) : un bulletin par PDF, date du nom de fichier', () => {
  const {items, newlySeen} = parseBsvFeed(BFC, {sourceId: '27', today: TODAY});
  assert.equal(items.length, 3);
  const byNumber = Object.fromEntries(items.map(b => [b.number, b.date]));
  assert.deepEqual(byNumber, {11: '2026-10-20', 16: '2026-12-02', 1: '2026-08-04'});
  assert.deepEqual(newlySeen, {}, 'toutes les dates viennent du nom de fichier');
  assert.ok(items.every(b => b.category === 'grandes-cultures' && b.pdf === b.id && /\.pdf$/.test(b.pdf)));
});

test('Grand Est (standing) : le titre d’article et le numéro du PDF, date en dd-mm-aa', () => {
  const {items} = parseBsvFeed(GE, {sourceId: '44', today: TODAY});
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'Territoire champardennais · n° 35');
  assert.equal(items[0].date, '2026-10-14');
  assert.equal(items[0].category, 'grandes-cultures');
});

test('PACA (bulletin) : la culture vient du nom du PDF (maraîchage), pas du titre seul', () => {
  const {items} = parseBsvFeed(PACA, {sourceId: '93', today: TODAY});
  assert.equal(items.length, 1);
  assert.equal(items[0].category, 'legumes');
  assert.equal(items[0].number, 24);
  assert.equal(items[0].date, '2026-12-18');
  const early = parseBsvFeed(PACA, {sourceId: '93', today: '2026-12-17'});
  assert.equal(early.items[0].date, '2026-12-17', 'date future refusée : première observation');
  assert.equal(Object.keys(early.newlySeen).length, 1);
});

test('Pays de la Loire (html) : PDF de la page, bruit écarté, lien relatif résolu', () => {
  const {items} = parseBsvFeed(PDL, {sourceId: '52', today: TODAY});
  assert.ok(items.length >= 1 && items.every(b => b.category === 'grandes-cultures'));
  const grandes = items.find(b => /bsv_grandescultures_20261208/.test(b.pdf));
  assert.ok(grandes, 'PDF des grandes cultures gardé');
  assert.equal(grandes.date, '2026-12-08');
  assert.match(grandes.pdf, /^https:\/\/draaf\.pays-de-la-loire\.agriculture\.gouv\.fr\/IMG\/pdf\//);
  assert.ok(!items.some(b => /abeilles/.test(b.pdf)), 'note sur les abeilles écartée');
});

test('dates : jamais dans le futur ; repli sur la première observation', () => {
  const xml = (date, pdf) => `<rss><channel><item><title>BSV grandes cultures n°9 du 3 décembre 2026</title>
    <link>https://draaf.bretagne.agriculture.gouv.fr/a.html</link><dc:date>${date}</dc:date>
    <enclosure url="https://draaf.bretagne.agriculture.gouv.fr/IMG/pdf/${pdf}.pdf"/></item></channel></rss>`;
  const future = parseBsvFeed(xml('2030-01-01T00:00:00Z', 'x'), {sourceId: '53', today: TODAY});
  assert.equal(future.items[0].date, '2026-12-03', 'dc:date futur refusé, date du titre prise');
  const standing = d => `<rss><channel><item><title>Territoire test</title>
    <enclosure url="https://draaf.grand-est.agriculture.gouv.fr/IMG/pdf/gdes_cultures_n9_du_01-01-31.pdf"/></item></channel></rss>`;
  const url = 'https://draaf.grand-est.agriculture.gouv.fr/IMG/pdf/gdes_cultures_n9_du_01-01-31.pdf';
  const seen = parseBsvFeed(standing(), {sourceId: '44', today: TODAY, firstSeen: {[url]: '2026-11-20'}});
  assert.equal(seen.items[0].date, '2026-11-20', 'nom au futur refusé, première observation gardée');
  assert.deepEqual(seen.newlySeen, {});
  const fresh = parseBsvFeed(standing(), {sourceId: '44', today: TODAY});
  assert.equal(fresh.items[0].date, TODAY, 'première observation = aujourd’hui');
  assert.deepEqual(fresh.newlySeen, {[url]: TODAY});
});

test('sécurité : fichier hors domaine officiel, lien http ou javascript ignorés, article sans lien ni PDF ignoré', () => {
  const xml = `<rss><channel><item><title>BSV grandes cultures n°2 du 1 décembre 2026</title><link>javascript:alert(1)</link>
    <enclosure url="http://draaf.bretagne.agriculture.gouv.fr/IMG/pdf/a.pdf"/>
    <enclosure url="https://evil.example/IMG/pdf/a.pdf"/></item>
    <item><title>BSV grandes cultures n°3 du 2 décembre 2026</title></item></channel></rss>`;
  assert.deepEqual(parseBsvFeed(xml, {sourceId: '53', today: TODAY}).items, []);
});

test('filtres : catégories, édition, 21 derniers jours avant les plus anciens', () => {
  const items = [
    {id: 'a', category: 'grandes-cultures', date: '2026-12-10', edition: ''},
    {id: 'b', category: 'grandes-cultures', date: '2026-11-01', edition: 'auvergne'},
    {id: 'c', category: 'vigne', date: '2026-12-11', edition: ''},
    {id: 'd', category: 'grandes-cultures', date: '2026-12-09', edition: 'rhone-alpes'}
  ];
  const r = bulletinsFor(items, {categories: ['grandes-cultures'], edition: 'rhone-alpes'});
  assert.deepEqual(r.latest.map(b => b.id), ['a', 'd']);
  assert.deepEqual(r.older.map(b => b.id), [], 'édition Auvergne écartée');
  assert.deepEqual(bulletinsFor(items, {categories: ['grandes-cultures']}).older.map(b => b.id), ['b']);
  assert.equal(parcelBulletin({culture: 'Vigne'}, items).id, 'c');
  assert.equal(parcelBulletin({culture: 'Tournesol'}, items).id, 'a');
  assert.equal(parcelBulletin({culture: 'Inconnue'}, items), null);
});

test('cultures suivies : pré-cochées depuis l’exploitation, grandes cultures par défaut', () => {
  assert.deepEqual(farmCategories(FARM), ['grandes-cultures']);
  assert.deepEqual(farmCategories([{culture: 'Vigne'}, {culture: 'Blé'}, {culture: 'Pomme de terre'}]), ['grandes-cultures', 'vigne', 'legumes']);
  assert.deepEqual(farmCategories([]), ['grandes-cultures']);
});

test('notification : une fois par bulletin, cloche depuis les lignes en attente', () => {
  const items = [{id: 'x', category: 'grandes-cultures', date: '2026-12-10', categoryLabel: 'Grandes cultures', title: 'BSV n°1', edition: ''}];
  assert.equal(unseenBulletins(items, {categories: ['grandes-cultures'], seen: []}).length, 1);
  assert.equal(unseenBulletins(items, {categories: ['grandes-cultures'], seen: ['x']}).length, 0);
  assert.deepEqual(addSeen(['a'], ['a', 'b']), ['a', 'b']);
  assert.equal(addSeen(['a', 'b', 'c'], ['d'], 2).length, 2);
  const rows = bsvRowsFrom([items[0]]);
  assert.equal(rows[0].id, 'bsv:x');
  assert.equal(rows[0].entity, 'bsv');
  assert.equal(rows[0].entityId, 'x');
  assert.equal(rows[0].level, 'info');
  assert.match(rows[0].why, /pression/);
});

test('région : choix manuel d’abord, puis département connu, sinon rien', () => {
  assert.deepEqual(regionFrom({choice: '27', dept: '01'}), {region: '27', origin: 'choix'});
  assert.deepEqual(regionFrom({choice: '', dept: '01'}), {region: '84', origin: 'departement'});
  assert.deepEqual(regionFrom({choice: 'nope', dept: ''}), {region: null, origin: null});
  assert.deepEqual(parseCommune([{nom: 'Bourg-en-Bresse', codeRegion: '84', codeDepartement: '01'}]), {region: '84', dept: '01', commune: 'Bourg-en-Bresse'});
  assert.equal(parseCommune([]), null);
});

test('relais : adresse fixe par région, réponses 404 / 5xx / réseau distinguées, pas de données de la ferme', async () => {
  const seen = [];
  const endpoint = 'https://relais.test';
  const fake = answer => async url => { seen.push(url); return answer(url); };
  const ok = await fetchBulletins('84', {endpoint, today: TODAY, fetchFn: fake(() => new Response(ARA, {status: 200}))});
  assert.equal(ok.status, 'ok');
  assert.equal(ok.items.length, 2);
  assert.equal(seen[0], 'https://relais.test/bsv?id=84');
  assert.equal((await fetchBulletins('84', {endpoint, fetchFn: fake(() => new Response('', {status: 404}))})).status, 'relay-missing');
  assert.equal((await fetchBulletins('84', {endpoint, fetchFn: fake(() => new Response('', {status: 502}))})).status, 'unavailable');
  assert.equal((await fetchBulletins('84', {endpoint, fetchFn: async () => { throw new Error('réseau'); }})).status, 'offline');
  assert.equal((await fetchBulletins('84', {endpoint: '', fetchFn: fake(() => new Response('', {status: 200}))})).status, 'relay-missing');
});

test('cache : dernière liste reçue relue depuis le stockage de l’appareil', () => {
  const store = new Map();
  const storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  assert.equal(readCache('84', storage), null);
  writeCache('84', {at: 5, items: [{id: 'x'}]}, storage);
  assert.deepEqual(readCache('84', storage), {at: 5, items: [{id: 'x'}]});
  store.set('parcelles.bsv.cache.27', '{pas du json');
  assert.equal(readCache('27', storage), null);
});
