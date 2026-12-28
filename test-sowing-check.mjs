// Semis notés avec une autre culture que la leur (sowing-check.js) : retrouvés sans fausse alerte, corrigés sur demande.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wrongSowings, sowingFixes, sowingHome} from './sowing-check.js';
import {sowingWrites} from './quick-work.js';
import {buildDemoFarm} from './demo-farm.js';

const TODAY = '2026-12-28';
const work = (id, type, culture, date, extra = {}) => ({id, type, culture, date, parcelId: 'p1', status: 'Terminé', ...extra});
const farm = (works, rotations = []) => ({parcelles: [{id: 'p1', nom: 'Les Communaux', culture: 'Soja', surfaceHa: 5}, {id: 'p2', nom: 'La Combe', culture: 'Maïs', surfaceHa: 3}, {id: 'p3', nom: 'Le Pré', culture: 'Blé tendre', surfaceHa: 2}],
  interventions: works, rotations});
const found = (...args) => wrongSowings(farm(...args)).map(i => [i.work.id, i.noted, i.suggestion]);

test('« Semis blé » noté en soja : retrouvé, avec la culture de l’exploitation', () => {
  assert.deepEqual(found([work('w1', 'Semis blé', 'Soja', '2026-10-14')]), [['w1', 'Soja', 'Blé tendre']]);
  assert.deepEqual(found([work('w1', 'Semis maïs', 'Blé tendre', '2026-04-20')]), [['w1', 'Blé tendre', 'Maïs']]);
});

test('pas de fausse alerte : bonne culture, plus précise, couvert, prévu, supprimé, parcelle archivée, autre travail', () => {
  assert.deepEqual(found([
    work('a', 'Semis blé', 'Blé tendre', '2026-10-14'), work('b', 'Semis blé tendre', 'Blé', '2026-10-14'), work('c', 'Semis couvert', 'Soja', '2026-08-20'),
    work('d', 'Semis blé', 'Soja', '2027-01-05', {status: 'À faire'}), work('e', 'Semis blé', 'Soja', '2026-10-14', {deletedAt: 1}), work('f', 'Récolte blé', 'Soja', '2026-10-14'),
    work('g', 'Semis blé', '', '2026-10-14'), work('h', 'Semis', 'Blé tendre', '2026-10-14'), work('i', 'Semis', 'Maïs', '2026-04-20'), work('j', 'Semis', 'Blé noir', '2026-06-20'),
    work('k', 'Semis blé', 'Soja', '2026-10-14', {parcelId: 'inconnue'}), work('l', 'Semis blé', 'Soja', '2026-10-14', {cropChecked: 'Soja'})]), []);
});

test('cultures voisines et couverts : jamais signalés', () => {
  for (const [type, culture] of [['Semis prairie', 'Ray-grass'], ['Semis prairie', 'Luzerne'], ['Semis trèfle', 'Prairie permanente'], ['Semis blé tendre', 'Blé dur'], ['Semis escourgeon', 'Orge d’hiver'],
    ['Semis méteil', 'Triticale'], ['Semis blé', 'Méteil'], ['Semis moutarde', 'Blé'], ['Semis engrais vert', 'Blé'], ['Semis dérobée', 'Orge']]) assert.deepEqual(found([work('w1', type, culture, '2026-09-10')]), [], `${type} / ${culture}`);
  assert.equal(found([work('w1', 'Semis colza', 'Blé tendre', '2026-08-25')]).length, 1);
});

test('« Semis » sans nom : signalé seulement si la culture ne se sème pas à cette date ; la rotation propose', () => {
  assert.deepEqual(found([work('w1', 'Semis', 'Soja', '2026-10-14')]), [['w1', 'Soja', '']]);
  const items = wrongSowings(farm([work('w1', 'Semis', 'Soja', '2026-10-14')]));
  assert.deepEqual(items[0].crops, ['Blé tendre'], 'ni le soja, ni le maïs : pas en octobre');
  assert.deepEqual(found([work('w1', 'Semis', 'Soja', '2026-10-14')], [{id: 'r1', parcelId: 'p1', campaignId: '2026/27', culture: 'Orge'}]), [['w1', 'Soja', 'Orge']]);
});

test('correction : le travail, la rotation et la culture de la parcelle suivent, l’ancienne culture passe à la campagne d’avant', () => {
  const out = sowingFixes(farm([work('w1', 'Semis blé', 'Soja', '2026-10-14')]), new Map([['w1', 'Blé tendre']]), {today: TODAY, sowingWrites});
  assert.equal(out.fixed, 1);
  assert.equal(out.interventions[0].culture, 'Blé tendre');
  assert.deepEqual(out.rotations.map(r => [r.campaignId, r.culture]), [['2025/26', 'Soja'], ['2026/27', 'Blé tendre']]);
  assert.deepEqual(out.parcelles.map(p => [p.id, p.culture]), [['p1', 'Blé tendre']]);
});

test('un autre semis depuis dans la campagne : seul le travail est corrigé', () => {
  const data = farm([work('w1', 'Semis blé', 'Soja', '2026-10-14'), work('w2', 'Semis soja', 'Soja', '2027-05-02')]);
  const out = sowingFixes(data, new Map([['w1', 'Blé tendre']]), {today: '2027-06-01', sowingWrites});
  assert.deepEqual([out.interventions.length, out.rotations.length, out.parcelles.length], [1, 0, 0]);
});

test('« Garder » : rien ne change, le semis n’est plus signalé ; sans choix, rien n’est écrit', () => {
  const data = farm([work('w1', 'Semis blé', 'Soja', '2026-10-14')]);
  const kept = sowingFixes(data, new Map([['w1', 'Soja']]), {today: TODAY, sowingWrites});
  assert.deepEqual([kept.fixed, kept.interventions[0].culture, kept.interventions[0].cropChecked, kept.rotations.length], [0, 'Soja', 'Soja', 0]);
  assert.deepEqual(wrongSowings({...data, interventions: kept.interventions}), []);
  assert.equal(sowingFixes(data, new Map(), {today: TODAY, sowingWrites}).interventions.length, 0);
});

test('carte d’accueil : absente sans rien à vérifier, jamais sur la ferme d’exemple', () => {
  assert.equal(sowingHome(farm([])), null);
  assert.match(sowingHome(farm([work('w1', 'Semis blé', 'Soja', '2026-10-14')])).text, /Semis blé, Les Communaux, noté en « Soja »/);
  assert.match(sowingHome(farm([work('w1', 'Semis blé', 'Soja', '2026-10-14'), work('w2', 'Semis blé', 'Maïs', '2026-10-15', {parcelId: 'p2'})])).text, /^2 semis/);
  for (let i = 0; i < 366; i += 9) {
    const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    assert.equal(sowingHome(buildDemoFarm(day)), null, day);
  }
});
