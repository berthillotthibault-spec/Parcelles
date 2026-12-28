// Rejouer la campagne (10.67.0) : états des parcelles, chiffres, rythme du film, bilan d'une page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDemoFarm} from './demo-farm.js';
import {campaignBounds, campaignReview, cropRows, dayIndex, dayIso, figuresAt, lastEvents, monthStarts, openingCampaign, phaseAt, replayCampaigns, replayModel, replayPace, weeklyBars} from './campaign-replay.js';
import {dateText, eventText, farmRatio, mix} from './campaign-replay-draw.js';
import {campaignReviewHtml, campaignReviewPdf, reviewFigures, reviewRows} from './campaign-review.js';
import {videoFormat} from './campaign-replay-ui.js';

const square = (x, y) => ({type: 'Polygon', coordinates: [[[x, y], [x + .01, y], [x + .01, y + .01], [x, y + .01], [x, y]]]});
const parcel = (id, culture, extra = {}) => ({id, nom: `Parcelle ${id}`, surfaceHa: 10, culture, geometry: square(5 + Number(id) * .02, 46), ...extra});
const work = (parcelId, type, date, extra = {}) => ({id: `${parcelId}-${type}-${date}`, parcelId, type, date, status: 'Terminé', ...extra});
const rotation = (parcelId, campaignId, culture) => ({id: `r${parcelId}${campaignId}`, parcelId, campaignId, culture});
const farm = (parcelles, interventions, rotations = [], extra = {}) => ({exploitation: {nom: 'Ferme test'}, parcelles, interventions, rotations, grazingSessions: [], integrationImports: [], ...extra});
const states = (model, id = '1') => model.parcels.find(p => p.id === id).phases.map(p => `${dayIso(model.campaign, p.from)} ${p.state} ${p.crop}`.trim());

test('campagne : du 1er août au 31 juillet, année bissextile comprise', () => {
  assert.deepEqual(campaignBounds('2026/27'), {start: '2026-08-01', end: '2027-07-31', days: 364});
  assert.equal(campaignBounds('2027/28').days, 365);
  assert.equal(dayIndex('2026/27', '2026-08-01'), 0);
  assert.equal(dayIso('2026/27', dayIndex('2026/27', '2027-03-15')), '2027-03-15');
  assert.deepEqual(monthStarts('2026/27').slice(0, 2), [{label: 'août', day: 0}, {label: 'sept.', day: 31}]);
});

test('blé : sol nu, semé, récolté, puis sol nu au déchaumage', () => {
  const state = farm([parcel('1', 'Blé tendre')], [work('1', 'Déchaumage', '2026-08-20'), work('1', 'Semis blé', '2026-10-12', {culture: 'Blé tendre'}), work('1', 'Désherbage', '2027-03-02'), work('1', 'Moisson', '2027-07-14'), work('1', 'Déchaumage', '2027-07-25')]);
  const model = replayModel(state, {campaign: '2026/27', today: '2027-09-01'});
  assert.deepEqual(states(model), ['2026-08-01 bare', '2026-10-12 crop Blé tendre', '2027-07-14 harvested Blé tendre', '2027-07-25 bare']);
  assert.equal(phaseAt(model.parcels[0], dayIndex('2026/27', '2027-01-01')).state, 'crop');
  assert.equal(model.running, false);
});

test('récolte d’automne : la culture nommée, sinon celle de la campagne d’avant, jamais la suivante', () => {
  const rotations = [rotation('1', '2025/26', 'Maïs grain'), rotation('1', '2026/27', 'Blé tendre')];
  const run = type => states(replayModel(farm([parcel('1', 'Blé tendre')], [work('1', type, '2026-10-10'), work('1', 'Semis blé', '2026-10-28')], rotations), {campaign: '2026/27', today: '2026-12-01'}));
  assert.deepEqual(run('Récolte'), ['2026-08-01 crop Maïs grain', '2026-10-10 harvested Maïs grain', '2026-10-28 crop Blé tendre']);
  assert.match(run('Récolte soja')[0], /crop Soja$/);
});

test('couvert, puis destruction ; prairie toujours en place, même fauchée', () => {
  const state = farm([parcel('1', 'Maïs grain'), parcel('2', 'Prairie permanente')], [work('1', 'Semis couvert moutarde', '2026-08-25'), work('1', 'Broyage du couvert', '2026-12-01'), work('1', 'Semis maïs', '2027-04-20'),
    work('2', 'Fauche', '2027-05-20'), work('2', 'Récolte foin', '2027-06-20')]);
  const model = replayModel(state, {campaign: '2026/27', today: '2027-07-01'});
  assert.deepEqual(states(model).map(s => s.split(' ')[1]), ['bare', 'cover', 'bare', 'crop']);
  assert.deepEqual(states(model, '2'), ['2026-08-01 crop Prairie permanente']);
  assert.equal(figuresAt(model, model.last).sown, 10, 'un couvert n’est pas une surface semée');
});

test('seuls les travaux faits, dans la campagne, jusqu’à aujourd’hui', () => {
  const state = farm([parcel('1', 'Blé tendre'), parcel('2', 'Colza', {archived: true}), parcel('3', 'Colza', {ownershipType: 'service'})], [work('1', 'Semis blé', '2026-10-12'), work('1', 'Désherbage', '2026-11-01', {status: 'À faire'}),
    work('1', 'Fertilisation', '2026-07-30'), work('1', 'Fertilisation', '2027-02-20'), work('1', 'Fertilisation', '2026-10-20', {deletedAt: 1}), work('3', 'Semis colza', '2026-08-25')]);
  const model = replayModel(state, {campaign: '2026/27', today: '2026-12-28'});
  assert.deepEqual(model.events.map(e => e.type), ['Semis blé']);
  assert.deepEqual(model.parcels.map(p => p.id), ['1'], 'ni archivée, ni parcelle de prestation');
  assert.equal(model.last, 149);
  assert.equal(model.running, true);
});

test('culture dont le semis n’est pas noté : affichée dès le 1er août ; rien de connu : sol nu', () => {
  const model = replayModel(farm([parcel('1', 'Vesce'), parcel('2', '')], []), {campaign: '2026/27', today: '2026-12-28'});
  assert.deepEqual(states(model), ['2026-08-01 crop Vesce']);
  assert.deepEqual(states(model, '2'), ['2026-08-01 bare']);
});

test('chiffres : une parcelle resemée compte une fois, le dernier jour travaillé est décrit', () => {
  const state = farm([parcel('1', 'Colza'), parcel('2', 'Colza')], [work('1', 'Semis colza', '2026-08-25'), work('1', 'Semis colza', '2026-09-10'), work('2', 'Semis colza', '2026-09-10')]);
  const model = replayModel(state, {campaign: '2026/27', today: '2026-12-28'});
  assert.deepEqual(figuresAt(model, model.last), {works: 3, passes: 30, sown: 20, harvested: 0});
  assert.equal(figuresAt(model, dayIndex('2026/27', '2026-09-01')).works, 1);
  assert.equal(eventText(lastEvents(model, model.last)), 'Semis colza · Parcelle 1, Parcelle 2');
  assert.equal(eventText(lastEvents(model, 0)), 'Aucun travail enregistré avant cette date');
  assert.match(eventText(lastEvents(model, dayIndex('2026/27', '2026-08-26'))), /^Semis colza · Parcelle 1 · 10 ha$/);
});

test('rythme : du premier au dernier jour, sans retour, l’hiver plus vite', () => {
  const state = farm([parcel('1', 'Blé tendre')], Array.from({length: 40}, (_, i) => work('1', 'Travail', dayIso('2026/27', i))));
  const model = replayModel(state, {campaign: '2026/27', today: '2026-12-28'}), pace = replayPace(model);
  assert.equal(pace.dayAt(0), 0);
  assert.equal(Math.round(pace.dayAt(1)), model.last);
  let last = -1;
  for (let p = 0; p <= 1.0001; p += .01) { const day = pace.dayAt(p); assert.ok(day >= last); last = day; }
  assert.ok(pace.progressOf(40) > .45, 'quarante jours chargés prennent près de la moitié du film');
  assert.ok(Math.abs(pace.dayAt(pace.progressOf(100)) - 100) < .01);
  assert.ok(pace.seconds >= 5 && pace.seconds <= 16);
  const empty = replayModel(farm([parcel('1', 'Blé')], []), {campaign: '2026/27', today: '2026-08-01'});
  assert.equal(replayPace(empty).dayAt(1), 0);
  assert.equal(weeklyBars(model).length, 53);
});

test('campagnes proposées : celle en cours, puis celles qui ont des travaux', () => {
  assert.deepEqual(replayCampaigns(farm([], [work('1', 'Semis', '2024-10-01'), work('1', 'Semis', '2028-10-01')]), '2026-12-28'), ['2026/27', '2024/25']);
  // Le 3 août, la campagne neuve n'a rien à montrer : le film s'ouvre sur celle qui vient de finir.
  const state = farm([parcel('1', 'Blé')], [1, 2, 3, 4, 5].map(m => work('1', 'Fertilisation', `2026-0${m}-10`)));
  assert.equal(openingCampaign(state, '2026-08-03'), '2025/26');
  assert.equal(openingCampaign(farm([], []), '2026-08-03'), '2026/27');
});

test('bilan : rendement mesuré par les lots, dates repères, aucun montant', () => {
  const state = farm([parcel('1', 'Blé tendre', {client: 'Banque <b>'}), parcel('2', 'Colza')], [work('1', 'Semis blé', '2026-10-12', {cost: 98765}), work('1', 'Moisson', '2027-07-14', {cost: 43210}), work('2', 'Semis colza', '2026-08-28')], [], {
    exploitation: {nom: 'GAEC <script>'}, integrationImports: [{id: 'h', farmKind: 'harvest', parcelId: '1', campaignId: '2026/27', date: '2027-07-14', quantity: 72, unit: 't'}]});
  const model = replayModel(state, {campaign: '2026/27', today: '2027-09-01'}), review = campaignReview(state, model);
  const wheat = review.crops.find(c => c.label === 'Blé tendre');
  assert.equal(Math.round(wheat.yield * 10) / 10, 7.2);
  assert.equal(review.crops.find(c => c.label === 'Colza').yield, null);
  assert.equal(review.months.reduce((s, m) => s + m.works, 0), 3);
  assert.deepEqual(review.marks.map(m => m.label), ['Semis', 'Récoltes']);
  const html = campaignReviewHtml(model, review);
  assert.match(html, /GAEC &lt;script&gt;/);
  assert.match(html, /7,2 t\/ha/);
  assert.doesNotMatch(html, /98\s?765|43\s?210|€/);
  assert.equal(reviewFigures(review)[3][1], 'récoltés · 72 t');
  const pdf = campaignReviewPdf(model, review);
  assert.equal(String.fromCharCode(...pdf.slice(0, 5)), '%PDF-');
  assert.equal((Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length, 1, 'une seule page');
});

test('bilan : au-delà de onze cultures, les plus petites se regroupent sans perdre un hectare', () => {
  const names = ['Blé', 'Orge', 'Maïs', 'Colza', 'Soja', 'Tournesol', 'Avoine', 'Seigle', 'Triticale', 'Sorgho', 'Luzerne', 'Lin', 'Pois', 'Betterave'];
  const state = farm(names.map((n, i) => parcel(String(i + 1), n, {surfaceHa: 30 - i})), []), review = campaignReview(state, replayModel(state, {campaign: '2026/27', today: '2026-12-28'}));
  const rows = reviewRows(review);
  assert.equal(rows.length, 11);
  assert.equal(rows[10].label, '4 autres cultures');
  assert.equal(rows.reduce((s, r) => s + r.area, 0), review.area);
});

test('ferme d’exemple : film et bilan pleins, quel que soit le jour', () => {
  for (const day of ['2026-08-03', '2026-10-15', '2027-01-20', '2027-04-28', '2027-07-30']) {
    const state = buildDemoFarm(Date.parse(`${day}T12:00:00`)), campaigns = replayCampaigns(state, day);
    assert.ok(campaigns.length >= 2, day);
    const model = replayModel(state, {campaign: openingCampaign(state, day), today: day});
    assert.ok(model.parcels.every(p => p.geometry && p.phases.length && p.phases[0].from === 0), day);
    assert.ok(model.events.length > 0 && cropRows(model).length > 5, day);
    assert.ok(campaignReviewHtml(model, campaignReview(state, model)).length > 5000, day);
  }
});

test('dessin : dates, couleurs, proportions de la ferme', () => {
  assert.equal(dateText('2026-08-01'), '1er août 2026');
  assert.equal(mix('#000000', '#ffffff', .5), '#808080');
  assert.ok(farmRatio(replayModel(farm([parcel('1', 'Blé'), parcel('4', 'Blé')], []), {campaign: '2026/27', today: '2026-12-28'})) > 4);
  assert.equal(farmRatio(replayModel(farm([], []), {campaign: '2026/27', today: '2026-12-28'})), 1.5);
});

test('vidéo : MP4 d’abord, WebM sinon, rien sans enregistreur', () => {
  const only = prefix => ({isTypeSupported: type => type.startsWith(prefix)});
  assert.equal(videoFormat(only('video/')).extension, 'mp4');
  assert.equal(videoFormat(only('video/webm')).extension, 'webm');
  assert.equal(videoFormat(only('audio/')), null);
  assert.equal(videoFormat(undefined), null);
});
