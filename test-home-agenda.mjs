// Accueil : liste du jour en frise (A) et en lignes « Ensuite aujourd’hui » (B), home-agenda-ui.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {agendaListHtml, agendaDayLabel} from './home-agenda-ui.js';
import {todayListHtml} from './home-view.js';

const parcels = new Map([['p1', {id: 'p1', nom: 'La Côte', surfaceHa: 8.2}], ['p2', {id: 'p2', nom: 'Les Noues', surfaceHa: 11.3}]]);
const work = (id, extra = {}) => ({kind: 'work', item: {id, type: 'Travail', status: 'À faire', parcelId: 'p1', ...extra}});
const task = (id, extra = {}) => ({kind: 'task', item: {id, title: 'Tâche', status: 'À faire', ...extra}});
const lists = () => ({
  pending: [
    {...work('late', {type: 'Désherbage', plannedDate: '2026-11-21'}), overdue: true},
    work('recolte', {type: 'Récolte maïs', startTime: '08:30', status: 'En cours', surfaceWorked: 8.2}),
    work('semis', {type: 'Semis blé', startTime: '14:00', parcelId: 'p2', surfaceWorked: 11.3}),
    task('clot', {title: 'Réparer clôture', dueDate: '2026-11-29'}),
  ],
  done: [{kind: 'work', item: {id: 'fauche', type: 'Fauche', parcelId: 'p1', status: 'Terminé'}}],
});
const pairs = out => [...out.matchAll(/home-row-main" data-action="([a-z-]+)" data-id="(\w+)"/g)].map(m => `${m[1]}:${m[2]}`);

test('ordre : retard, heures, « Journée », faits ; mêmes actions que todayListHtml', () => {
  const out = String(agendaListHtml(lists(), parcels, {style: 'terroir', now: '09:41'}));
  assert.deepEqual(pairs(out), ['finish-work:late', 'finish-work:recolte', 'finish-work:semis', 'finish-task:clot', 'reopen-work:fauche']);
  const legacy = String(todayListHtml({pending: lists().pending.filter(e => !e.overdue), done: lists().done}, parcels));
  assert.deepEqual(pairs(out).filter(p => !p.endsWith(':late')), pairs(legacy));
});

test('style A : frise avec heure, rail, case et repère « Maintenant » avant l’élément en cours', () => {
  const out = String(agendaListHtml(lists(), parcels, {style: 'terroir', now: '09:41'}));
  assert.match(out, /agenda-time is-late">Retard</);
  assert.match(out, /agenda-time">08:30</);
  assert.match(out, /agenda-time">Journée</);
  assert.match(out, /agenda-time">Fait</);
  assert.match(out, /home-check/);
  assert.match(out, /agenda-rail/);
  assert.equal((out.match(/agenda-now"/g) || []).length, 1);
  assert.match(out, /agenda-time">9:41<\/span><span class="agenda-rail"><i class="agenda-dot"><\/i><\/span><span class="agenda-now-label">Maintenant/);
  // Le repère précède la récolte (en cours) et suit le retard.
  assert.ok(out.indexOf('agenda-now"') < out.indexOf('data-id="recolte"'));
  assert.ok(out.indexOf('data-id="late"') < out.indexOf('agenda-now"'));
  assert.match(out, /À faire aujourd’hui/);
  assert.match(out, /4 travaux · 1 en retard/);
  assert.doesNotMatch(out, /agenda-tile/);
});

test('style A : « Prévu le » pour un retard, date courte en français', () => {
  assert.equal(agendaDayLabel('2026-11-21'), '21 nov.');
  assert.equal(agendaDayLabel(''), '');
  const out = String(agendaListHtml(lists(), parcels, {style: 'terroir'}));
  assert.match(out, /La Côte · prévu\u00a0le\u00a021\u00a0nov\./, 'la date ne se coupe pas en fin de ligne');
  assert.match(out, /La Côte · 8,2 ha · à 8 h 30/);
});

test('sans repère (now vide) : pas de marqueur ; le marqueur passe en fin si tout est passé', () => {
  assert.doesNotMatch(String(agendaListHtml(lists(), parcels, {style: 'terroir'})), /agenda-now"/);
  const late = {pending: [work('a', {startTime: '08:30'}), work('b', {startTime: '10:00'})], done: []};
  const out = String(agendaListHtml(late, parcels, {style: 'terroir', now: '17:00'}));
  assert.ok(out.indexOf('agenda-now"') > out.indexOf('data-id="b"'));
});

test('style B : tuiles, heure Space Grotesk, date du retard, en-tête « N en retard », pas de repère', () => {
  const out = String(agendaListHtml(lists(), parcels, {style: 'champ', now: '09:41'}));
  assert.doesNotMatch(out, /agenda-now"/);
  assert.doesNotMatch(out, /home-check/);
  assert.equal((out.match(/class="agenda-tile"/g) || []).length, 5);
  assert.match(out, /agenda-hour">21 nov.</);
  assert.match(out, /agenda-hour">14:00</);
  assert.match(out, /Ensuite aujourd’hui/);
  assert.match(out, /<p class="agenda-sum is-late">1 en retard<\/p>/);
  assert.match(out, /home-row is-done agenda-step/);
  assert.match(out, /La Côte · en retard/);
  assert.deepEqual(pairs(out), ['finish-work:late', 'finish-work:recolte', 'finish-work:semis', 'finish-task:clot', 'reopen-work:fauche']);
});

test('échappement et éléments jamais dupliqués', () => {
  const out = String(agendaListHtml({
    pending: [task('t1', {title: '<img src=x>'}), work('w1', {startTime: '07:00'})],
    done: [{kind: 'work', item: {id: 'w1', type: 'Semis'}}],
  }, parcels, {style: 'terroir'}));
  assert.ok(!out.includes('<img src=x>') && out.includes('&lt;img'));
  assert.equal(pairs(out).filter(p => p.endsWith(':w1')).length, 1);
});

test('liste vide : chaîne vide (état vide posé par app.js)', () => {
  assert.equal(agendaListHtml({pending: [], done: []}, parcels, {style: 'terroir', now: '10:00'}), '');
  assert.equal(agendaListHtml(undefined, parcels, {style: 'champ'}), '');
});
