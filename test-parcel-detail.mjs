// n° 58 — Fiche parcelle : logique pure (onglets, replis, prochain travail, état clé, sous-titre).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tabsModel, tabsHtml, keyStateHtml, nextBlockHtml, foldHtml, composeDetail, heroTextParts,
  foldKey, foldIsOpen, setFoldState, foldDefaultOpen, FOLD_GROUPS_A, FOLD_LINES_B, DETAIL_VISIBLE_TABS
} from './parcel-detail-ui.js';
import {portanceKeyState} from './soil-water.js';

const TABS = [['summary', 'Résumé'], ['activity', 'Activité'], ['documents', 'Documents'], ['economy', 'Économie'],
  ['land', 'Foncier'], ['satellite', 'Satellite'], ['yield', 'Rendement'], ['history', 'Historique']];

test('onglets : 4 visibles puis « Plus » ; les 8 onglets restent présents', () => {
  assert.equal(DETAIL_VISIBLE_TABS, 4);
  const m = tabsModel(TABS, 'summary');
  assert.equal(m.shown.length, 4);
  assert.equal(m.hidden.length, 4);
  assert.equal(m.activeHidden, false);
  const html = tabsHtml({id: 'p1', tabs: TABS, activeKey: 'summary'});
  assert.equal((html.match(/data-action="parcel-tab"/g) || []).length, 8);
  assert.equal((html.match(/data-detail-more/g) || []).length, 1);
  assert.equal((html.match(/data-overflow/g) || []).length, 4);
});

test('onglet actif dans « Plus » : le bouton Plus porte is-active et l’onglet caché aussi', () => {
  const m = tabsModel(TABS, 'history');
  assert.equal(m.activeHidden, true);
  const html = tabsHtml({id: 'p1', tabs: TABS, activeKey: 'history'});
  assert.match(html, /<button type="button" class="is-active" data-detail-more/);
  assert.match(html, /class="is-active" data-action="parcel-tab" data-id="p1" data-tab="history" data-overflow>Historique</);
  // Le Plus vient avant les onglets cachés : querySelector('.is-active') retombe sur un bouton visible.
  assert.ok(html.indexOf('data-detail-more') < html.indexOf('data-overflow'));
});

test('lecteur : liste filtrée sans Économie ni Foncier, pas de « Plus » si 4 onglets suffisent', () => {
  const reader = TABS.filter(([k]) => !['economy', 'land'].includes(k));
  assert.equal(tabsModel(reader).hidden.length, 2);
  const four = TABS.slice(0, 4);
  assert.equal(tabsHtml({id: 'p', tabs: four, activeKey: 'summary'}).includes('data-detail-more'), false);
});

test('état clé : pilule ambre seulement pour portance à éviter', () => {
  assert.equal(keyStateHtml(null), '');
  const html = keyStateHtml({tone: 'warning', label: 'Portance à éviter', detail: 'Pluie 7 j 62,3 mm'});
  assert.match(html, /data-tone="warning"/);
  assert.match(html, /<strong>Portance à éviter<\/strong><span>Pluie 7 j 62,3 mm<\/span>/);
  assert.equal(portanceKeyState({portance: {level: 'good', reasons: []}, balance: {}}), null);
  assert.equal(portanceKeyState({portance: {level: 'limit', reasons: []}, balance: {}}), null);
  const avoid = portanceKeyState({portance: {level: 'avoid', reasons: ['x']}, balance: {rain7: 62.3, percent: 100}});
  assert.deepEqual(avoid, {tone: 'warning', label: 'Portance à éviter', detail: 'Pluie 7 j 62,3 mm · RU ~100 %'});
});

test('prochain travail : Commencer seulement pour un travail en attente, Reporter présent ; tâche sans Commencer', () => {
  const pending = {id: 'w1', type: 'Récolte maïs', status: 'Prévu', plannedDate: '2000-01-01'};
  const work = nextBlockHtml({next: {kind: 'work', item: pending, date: '2000-01-01'}, id: 'p1', dateLabel: 'aujourd’hui 08:30'});
  assert.match(work, /data-action="start-planned-work" data-id="w1">Commencer/);
  assert.match(work, /data-action="postpone-work" data-id="w1">Reporter/);
  const task = nextBlockHtml({next: {kind: 'task', item: {id: 't1', title: 'Relevé'}}, id: 'p1'});
  assert.equal(task.includes('start-planned-work'), false);
  assert.match(task, /data-action="edit-task" data-id="t1">Ouvrir/);
  const inProgress = nextBlockHtml({next: {kind: 'work', item: {id: 'w2', type: 'Semis', status: 'En cours'}}, id: 'p1'});
  assert.equal(inProgress.includes('start-planned-work'), false);
  assert.match(inProgress, /data-action="edit-work" data-id="w2">Ouvrir/);
  assert.equal(nextBlockHtml({next: null, id: 'p1'}), '');
});

test('prochain travail : en B, la pilule portance est dans la carte d’action ; en retard signalé', () => {
  const key = keyStateHtml({tone: 'warning', label: 'Portance à éviter', detail: 'RU ~100 %'});
  const html = nextBlockHtml({next: {kind: 'work', item: {id: 'w1', type: 'Maïs', status: 'Prévu'}, overdue: true}, id: 'p', dateLabel: '12 nov.', style: 'champ', keyHtml: key});
  assert.match(html, /PROCHAIN TRAVAIL · En retard · 12 nov\./);
  assert.ok(html.indexOf('detail-key') > html.indexOf('detail-next-kicker'));
  assert.ok(html.indexOf('detail-key') < html.indexOf('<h2>'));
  const a = nextBlockHtml({next: {kind: 'work', item: {id: 'w1', type: 'Maïs', status: 'Prévu'}}, id: 'p', dateLabel: 'x', keyHtml: key});
  assert.equal(a.includes('detail-key'), false, 'en A la pilule reste hors de la carte');
});

test('replis : clé par parcelle et groupe, persistance, ouverture par défaut seulement avec signal', () => {
  assert.equal(foldKey('p1', 'sol'), 'p1|sol');
  assert.equal(foldIsOpen('p1|sol', false), false);
  assert.equal(foldIsOpen('p1|sol', true), true);
  setFoldState('p1|sol', true);
  assert.equal(foldIsOpen('p1|sol', false), true, 'l’état choisi par l’utilisateur prime');
  setFoldState('p1|sol', false);
  assert.equal(foldIsOpen('p1|sol', true), false);
  assert.equal(foldDefaultOpen('sol', {sol: true}), true);
  assert.equal(foldDefaultOpen('animaux', {sol: true}), false);
  const html = foldHtml({id: 'p9', group: 'reg', title: 'Réglementaire', body: '<p>Natura</p>', count: 2, signals: {reg: true}});
  assert.match(html, /<details class="parcel-fold" data-group="reg" data-fold-key="p9\|reg" open>/);
  assert.match(html, /<summary><span class="parcel-fold-title">Réglementaire<\/span><b>2<\/b><\/summary>/);
  assert.match(html, /<div class="parcel-fold-body"><p>Natura<\/p><\/div>/);
});

test('replis : 4 groupes en A, 8 lignes en B, dans l’ordre des maquettes', () => {
  assert.deepEqual(Object.keys(FOLD_GROUPS_A), ['sol', 'reg', 'memoire', 'animaux']);
  assert.deepEqual(FOLD_LINES_B.map(([g]) => g), ['animaux', 'reg', 'analyse', 'sommes', 'portance', 'historique', 'memoire', 'commentaires']);
});

test('composition A : 4 groupes, carte d’état hors du corps, données reprises sans perte', () => {
  const parts = {
    key: {tone: 'warning', label: 'Portance à éviter', detail: 'RU ~100 %'},
    situation: '<section class="parcel-situation">SIT</section>',
    next: {kind: 'work', item: {id: 'w1', type: 'Maïs', status: 'Prévu'}},
    soilWater: '<section data-soil-card>SOIL</section>', phenology: '<div data-pheno-card>PH</div>', sowing: '<div data-sowing-card>SOW</div>',
    regulatory: '<section>REG</section>', metrics: '<div class="detail-grid">M</div>', comments: '<div id="parcel-comments">C</div>',
    grazing: '<p>GR</p>', grazingCount: 1, signals: {sol: true}
  };
  const {key, body} = composeDetail({style: 'terroir', id: 'p-comp', parts, dateLabel: 'aujourd’hui'});
  assert.match(key, /detail-key/);
  assert.equal((body.match(/class="parcel-fold"/g) || []).length, 4);
  assert.equal((body.match(/id="parcel-comments"/g) || []).length, 1);
  for (const token of ['SIT', 'SOIL', 'PH', 'SOW', 'REG', 'M', 'C', 'GR', 'start-planned-work']) assert.ok(body.includes(token), token);
  assert.match(body, /data-group="sol" data-fold-key="p-comp\|sol" open/);
  assert.match(body, /Sur la parcelle/);
});

test('composition B : 8 replis, bande en tête, pilule dans la carte, pas de clé hors carte', () => {
  const parts = {key: {tone: 'warning', label: 'Portance à éviter', detail: 'x'}, band: '<div>BAND</div>', lineOnly: true,
    next: {kind: 'task', item: {id: 't1', title: 'Relevé'}}, regulatory: '<p>REG</p>', comments: '<p>COM</p>', frieze: '<ol>F</ol>'};
  const {key, body} = composeDetail({style: 'champ', id: 'p2', parts});
  assert.equal(key, '');
  assert.equal((body.match(/class="parcel-fold"/g) || []).length, 8);
  assert.ok(body.indexOf('BAND') < body.indexOf('detail-next'));
  assert.match(body, /detail-key/);
  assert.match(body, /DÉTAILS REPLIÉS/);
  assert.match(body, /8 BLOCS/);
  assert.match(body, /data-action="parcel-tab" data-id="p2" data-tab="history"/);
});

test('en-tête : eyebrow commune · campagne, sous-titre culture · surface', () => {
  const h = heroTextParts({parcel: {commune: 'Montrevel', culture: 'Maïs grain'}, campaign: '2026/27', surfaceLabel: '8,2 ha'});
  assert.deepEqual(h, {eyebrow: 'Montrevel · 2026/27', subtitle: 'Maïs grain · 8,2 ha'});
  const b = heroTextParts({parcel: {commune: 'Montrevel'}, campaign: '2026/27', surfaceLabel: '8,2 ha', style: 'champ'});
  assert.equal(b.eyebrow, 'MONTREVEL · 2026/27');
  assert.equal(b.subtitle, 'Culture non renseignée · 8,2 ha');
});

test('échappement : entrées HTML neutralisées dans les libellés et attributs', () => {
  const html = foldHtml({id: '"><x', group: 'sol', title: '<b>T</b>'});
  assert.equal(html.includes('<b>T</b>'), false);
  assert.match(html, /&lt;b&gt;T&lt;\/b&gt;/);
});
