// « Ma campagne en trente secondes » (10.64) : l'année rejouée travail par travail sur le plan de la ferme.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FILM_SECONDS, campaignFilm, filmCampaigns, frameAt, imageLines} from './campaign-film.js';
import {emptyState} from './state.js';

const CAMPAIGN = '2026/27';
const square = (x, y = 46) => ({type: 'Polygon', coordinates: [[[x, y], [x + .003, y], [x + .003, y + .003], [x, y + .003], [x, y]]]});
const parcel = (id, x, culture, surfaceHa, econ = null, extra = {}) => ({id, nom: `Parcelle ${id}`, culture, surfaceHa, geometry: square(x), ...(econ ? {economicsByCampaign: {[CAMPAIGN]: econ}} : {}), ...extra});
const work = (id, parcelId, type, date, extra = {}) => ({id, parcelId, type, date, status: 'Terminé', cost: 100, ...extra});
const farm = () => ({...emptyState(),
  parcelles: [parcel('a', 5, 'Blé', 10, {yield: 7, salePrice: 200}), parcel('b', 5.01, 'Colza', 5, {yield: 3, salePrice: 450}), parcel('c', 5.02, 'Prairie permanente', 4),
    parcel('client', 5.03, 'Blé', 50, null, {ownershipType: 'service'}), parcel('nu', 5.04, 'Blé', 8, null, {geometry: null})],
  interventions: [
    work('1', 'b', 'Semis colza', '2026-08-28'), work('2', 'a', 'Semis blé', '2026-10-13'), work('3', 'a', 'Désherbage', '2027-03-12'), work('4', 'b', 'Désherbage', '2027-03-12'),
    work('5', 'c', 'Fauche', '2027-05-20', {surfaceWorked: 3}), work('6', 'b', 'Récolte colza', '2027-07-08'), work('7', 'a', 'Récolte blé tendre', '2027-07-16'),
    work('8', 'a', 'Déchaumage', '2027-08-20'), work('9', 'a', 'Fertilisation', '2027-04-02', {status: 'À faire'}), work('10', 'a', 'Fertilisation', '2027-04-02', {status: 'Annulé'}),
    work('11', 'client', 'Semis blé', '2026-10-15'), work('12', 'a', 'Fertilisation', '2027-02-02', {deletedAt: '2027-02-03'})
  ]});

test('seuls les travaux réalisés de la campagne, sur les parcelles de la ferme, dans l’ordre ; un même passage ne fait qu’une image', () => {
  const film = campaignFilm(farm(), {campaign: CAMPAIGN});
  assert.deepEqual(film.scenes.map(s => [s.date, s.type, s.parcelIds.length]), [['2026-08-28', 'Semis colza', 1], ['2026-10-13', 'Semis blé', 1], ['2027-03-12', 'Désherbage', 2],
    ['2027-05-20', 'Fauche', 1], ['2027-07-08', 'Récolte colza', 1], ['2027-07-16', 'Récolte blé tendre', 1]]);
  assert.deepEqual(film.parcels.map(p => p.id).sort(), ['a', 'b', 'c'], 'ni parcelle d’un client, ni parcelle sans contour');
  assert.ok(film.parcels.every(p => p.d.startsWith('M') && /^#/.test(p.color)));
});

test('cadre serré sur la ferme : le plan remplit la scène, sans bande vide au-dessus ni au-dessous', () => {
  const film = campaignFilm(farm(), {campaign: CAMPAIGN, width: 360, height: 300}), [x, y, w, h] = film.box;
  const points = film.parcels.flatMap(p => [...p.d.matchAll(/([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])])), ys = points.map(q => q[1]), xs = points.map(q => q[0]);
  assert.ok(Math.abs(Math.min(...ys) - y - 12) < .2 && Math.abs(y + h - Math.max(...ys) - 12) < .2, 'marge de 12 en haut et en bas');
  assert.ok(Math.min(...xs) >= x && Math.max(...xs) <= x + w); assert.ok(h < 300);
});

test('trente secondes en tout, chaque travail à son tour, la fin laissée au bilan', () => {
  const {scenes} = campaignFilm(farm(), {campaign: CAMPAIGN});
  assert.equal(FILM_SECONDS, 30);
  assert.ok(scenes[0].at > 0 && scenes.at(-1).at <= 26);
  scenes.slice(1).forEach((s, i) => assert.ok(s.at > scenes[i].at, `${s.type} après ${scenes[i].type}`));
});

test('à chaque instant : travail en cours, compteurs qui montent, parcelles de plus en plus pleines', () => {
  const film = campaignFilm(farm(), {campaign: CAMPAIGN}), at = i => frameAt(film, film.scenes[i].at + .01);
  const before = frameAt(film, 0), middle = at(2), end = frameAt(film, FILM_SECONDS);
  assert.equal(before.scene, null); assert.deepEqual([before.works, before.hectares, before.tonnes], [0, 0, 0]); assert.equal(before.month, 'août 2026');
  assert.equal(middle.month, 'mars 2027'); assert.deepEqual(middle.active, ['a', 'b']); assert.equal(middle.works, 4); assert.equal(middle.hectares, 30); assert.equal(middle.tonnes, 0);
  assert.equal(middle.caption, 'Désherbage · 2 parcelles'); assert.equal(at(3).caption, 'Fauche · Parcelle c');
  assert.equal(at(4).tonnes, 15); assert.equal(end.tonnes, 85); assert.equal(end.works, 7); assert.equal(end.hectares, 48);
  assert.ok(before.fill.a < middle.fill.a && middle.fill.a < end.fill.a); assert.equal(end.fill.a, 1); assert.deepEqual(end.active, []); assert.equal(end.done, true);
});

test('bilan : surface, travaux, tonnes et marge fiable ; la marge disparaît pour qui ne voit pas l’économie', () => {
  const {totals} = campaignFilm(farm(), {campaign: CAMPAIGN, role: 'owner'});
  assert.deepEqual([totals.area, totals.works, totals.tonnes], [19, 7, 85]); assert.ok(totals.margin > 0);
  for (const role of ['advisor', 'viewer']) assert.equal(campaignFilm(farm(), {campaign: CAMPAIGN, role}).totals.margin, null, role);
  const unknown = farm(); for (const p of unknown.parcelles) delete p.economicsByCampaign;
  const bare = campaignFilm(unknown, {campaign: CAMPAIGN}).totals;
  assert.equal(bare.tonnes, 0); assert.equal(bare.margin, null, 'jamais une marge inventée');
});

test('une récolte se compte une fois par parcelle, un rendement dans une autre unité ne devient pas des tonnes', () => {
  const twice = farm(); twice.interventions.push(work('13', 'a', 'Récolte blé tendre', '2027-07-17'));
  assert.equal(campaignFilm(twice, {campaign: CAMPAIGN}).totals.tonnes, 85);
  const quintals = farm(); quintals.parcelles[0].economicsByCampaign[CAMPAIGN] = {yield: 70, yieldUnit: 'q/ha', salePrice: 20};
  assert.equal(campaignFilm(quintals, {campaign: CAMPAIGN}).totals.tonnes, 85, '70 q/ha = 7 t/ha');
  const bales = farm(); bales.parcelles[0].economicsByCampaign[CAMPAIGN] = {yield: 12, yieldUnit: 'bottes/ha'};
  assert.equal(campaignFilm(bales, {campaign: CAMPAIGN}).totals.tonnes, 15);
});

test('campagnes proposées : la plus récente d’abord, seulement celles qui ont de quoi faire un film', () => {
  const state = farm();
  assert.deepEqual(filmCampaigns(state), [CAMPAIGN]);
  assert.deepEqual(filmCampaigns(emptyState()), []);
  for (let i = 0; i < 6; i++) state.interventions.push(work(`x${i}`, 'a', 'Fertilisation', `2025-1${i % 3}-0${i + 1}`));
  assert.deepEqual(filmCampaigns(state), [CAMPAIGN, '2025/26']);
});

test('image à partager : aucun montant par défaut, la marge seulement si elle est demandée', () => {
  const film = campaignFilm(farm(), {campaign: CAMPAIGN});
  const plain = imageLines(film).map(l => l.join(' ')).join(' | '), full = imageLines(film, {margin: true}).map(l => l.join(' ')).join(' | ');
  assert.ok(!/€/.test(plain)); assert.match(plain, /19 ha/); assert.match(plain, /85 t/); assert.match(full, /€/);
  assert.ok(!/€/.test(imageLines(campaignFilm(farm(), {campaign: CAMPAIGN, role: 'viewer'}), {margin: true}).flat().join(' ')));
});
