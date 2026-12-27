// Refonte, étape 3 (saisie rapide) : parcelle proposée, passage direct au dernier écran, fold « Produit, dose, notes ».
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quickStartPlan, afterTypeStep, foldMustOpen, isSuggested, workFitsCrop, savedWhere} from './quick-start.js';

test('parcelle proposée : contexte, puis GPS, prévu du jour, dernière utilisée', () => {
  const live = ['p1', 'p2', 'p3'];
  assert.deepEqual(quickStartPlan({fixedIds: ['p2'], gpsId: 'p1', plannedIds: ['p3'], recentId: 'p1', liveIds: live}), {parcelIds: ['p2'], source: 'context'});
  assert.deepEqual(quickStartPlan({gpsId: 'p1', plannedIds: ['p3'], recentId: 'p2', liveIds: live}), {parcelIds: ['p1'], source: 'gps'});
  assert.deepEqual(quickStartPlan({plannedIds: ['p3', 'p2'], recentId: 'p2', liveIds: live}), {parcelIds: ['p3'], source: 'planned'});
  assert.deepEqual(quickStartPlan({recentId: 'p2', liveIds: live}), {parcelIds: ['p2'], source: 'recent'});
});

test('parcelle proposée : une parcelle archivée ou supprimée n’est jamais proposée', () => {
  assert.deepEqual(quickStartPlan({gpsId: 'gone', plannedIds: ['gone', 'p2'], recentId: 'gone', liveIds: ['p2']}), {parcelIds: ['p2'], source: 'planned'});
  assert.deepEqual(quickStartPlan({recentId: 'gone', liveIds: ['p2']}), {parcelIds: [], source: 'none'});
  assert.deepEqual(quickStartPlan({}), {parcelIds: [], source: 'none'});
});

test('travail et culture : on ne propose pas de labourer une prairie permanente ni de faucher un blé', () => {
  for (const type of ['Labour', 'Déchaumage', 'Binage', 'Travail du sol', 'Semis', 'Récolte', 'Moisson'])
    assert.equal(workFitsCrop(type, 'Prairie permanente'), false, `${type} sur prairie permanente`);
  for (const type of ['Labour', 'Déchaumage', 'Semis', 'Moisson']) assert.equal(workFitsCrop(type, 'Vigne'), false, `${type} sur vigne`);
  for (const type of ['Fauche', 'Fanage', 'Foin']) assert.equal(workFitsCrop(type, 'Blé tendre'), false, `${type} sur blé`);
  // Ce qui se fait vraiment reste proposé.
  for (const [type, crop] of [['Fauche', 'Prairie permanente'], ['Hersage', 'Prairie permanente'], ['Roulage', 'Prairie permanente'], ['Sursemis', 'Prairie permanente'], ['Fertilisation', 'Prairie permanente'],
    ['Traitement', 'Prairie permanente'], ['Ensilage herbe', 'Prairie permanente'], ['Labour', 'Prairie temporaire'], ['Labour', 'Blé tendre'], ['Fauche', 'Luzerne'], ['Fauche', 'Ray-grass'],
    ['Pressage', 'Blé tendre'], ['Broyage', 'Maïs grain'], ['Récolte', 'Blé tendre'], ['Labour', ''], ['Labour', undefined], ['', 'Prairie permanente']])
    assert.equal(workFitsCrop(type, crop), true, `${type} sur ${crop}`);
});

test('message après enregistrement : le nom de la parcelle, ou leur nombre', () => {
  const parcels = [{id: 'p1', nom: 'Le Grand Pré'}, {id: 'p2', nom: 'La Côte'}];
  assert.equal(savedWhere(parcels, ['p2']), 'La Côte');
  assert.equal(savedWhere(parcels, ['p1', 'p2']), '2 parcelles');
  assert.equal(savedWhere(parcels, ['inconnue']), '1 parcelle');
});

test('après le choix du type : dernier écran dès qu’il y a une parcelle, liste sinon', () => {
  // L'étape 2 n'est jamais sautée : une parcelle proposée y est déjà cochée.
  assert.equal(afterTypeStep({parcelIds: ['p1']}), 2);
  assert.equal(afterTypeStep({parcelIds: []}), 2);
  assert.equal(afterTypeStep({}), 2);
});

test('« Produit, dose, notes » s’ouvre de force pour un traitement sans produit seulement', () => {
  assert.equal(foldMustOpen({needsProduct: true, product: ''}), true);
  assert.equal(foldMustOpen({needsProduct: true, product: '   '}), true);
  assert.equal(foldMustOpen({needsProduct: true, product: 'Glyphosate'}), false);
  assert.equal(foldMustOpen({needsProduct: false, product: ''}), false);
});

test('mention « suggérée » : seulement si la parcelle proposée est encore la seule choisie', () => {
  assert.equal(isSuggested({suggestedId: 'p1', parcelIds: ['p1']}), true);
  assert.equal(isSuggested({suggestedId: 'p1', parcelIds: ['p1', 'p2']}), false);
  assert.equal(isSuggested({suggestedId: 'p1', parcelIds: ['p2']}), false);
  assert.equal(isSuggested({suggestedId: '', parcelIds: []}), false);
});

test('quick-work-ui : la feuille est « Nouveau travail », passe au dernier écran et garde les actions de saisie', () => {
  const src = readFileSync(new URL('./quick-work-ui.js', import.meta.url), 'utf8');
  assert.match(src, /modal\('Nouveau travail'/);
  assert.match(src, /const afterType = \(\) => \{ suggestParcel\(\); go\(afterTypeStep\(s\)\); \};/);
  assert.match(src, /<details class="qw-fold" id="qw-fold"/);
  assert.match(src, /data-action="voice-journal"[^`]*aria-label="Dicter"/);
  assert.match(src, /data-action="open-assistant"[^`]*aria-label="Assistant"/);
  assert.match(src, /\(s\.fixed \|\| s\.parcelIds\.length\) return;/);
  // Dernière utilisée : seulement les travaux clos (un prévu futur n'est pas « utilisé »).
  assert.match(src, /filter\(w => w\.parcelId && !isPending\(w\) && fits\(w\.parcelId\)\)/);
});
