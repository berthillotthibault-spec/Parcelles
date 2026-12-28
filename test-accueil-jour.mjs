// Accueil du téléphone et confirmation (10.63.0) : plan du jour, météo sur une ligne, pastille, avancement du chantier.
// Ce qui se mesure à l'écran est dans tests-visual/accueil-jour.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {miniMapShapes, spreadMarks} from './wide-layout.js';
import {dayNumbers} from './home-model.js';
import {agendaListHtml} from './home-agenda-ui.js';
import {weatherLineHTML, weatherStripHTML} from './home-weather-strip.js';
import {needsDecision, unseenAlerts, SEEN_ALERTS_KEY} from './notifications.js';
import {savedModel, savedParcel, workProgress} from './saved-parcel.js';
import {cultureColor} from './crop-colors.js';
import {nextActionButtonsHtml} from './home-view.js';

// Carré de `cote` degrés dont (x, y) est le coin bas gauche.
const carre = (x, y, cote = .002) => ({type: 'Polygon', coordinates: [[[x, y], [x + cote, y], [x + cote, y + cote], [x, y + cote], [x, y]]]});
const ferme = [
  {id: 'nord', nom: 'Le Nord', culture: 'Blé tendre', surfaceHa: 4, geometry: carre(0, 46.05)},
  {id: 'sud', nom: 'Le Sud', culture: 'Colza', surfaceHa: 6, geometry: carre(0, 46)},
  {id: 'loin', nom: 'Loin', culture: 'Soja', surfaceHa: 2, geometry: carre(.2, 46)},
  {id: 'nue', nom: 'Sans contour', surfaceHa: 1}
];
const travail = (id, parcelId, champs = {}) => ({kind: 'work', item: {id, parcelId, type: 'Labour', status: 'À faire', date: '2026-12-27', ...champs}});

test('plan du jour : cadré sur les parcelles du jour, les voisines hors champ ne sont pas dessinées', () => {
  const tout = miniMapShapes(ferme, ['nord'], {width: 360, height: 130}), cadre = miniMapShapes(ferme, ['nord'], {width: 360, height: 130, frame: true});
  assert.equal(tout.shapes.length, 3);
  assert.deepEqual(cadre.shapes.map(s => s.id).sort(), ['nord'], 'le bloc à 15 km et celui de 5 km plus au sud sortent du cadre');
  const large = d => { const x = [...d.matchAll(/(-?[\d.]+) -?[\d.]+/g)].map(m => Number(m[1])); return Math.max(...x) - Math.min(...x); };
  assert.ok(large(cadre.shapes[0].d) > 2 * large(tout.shapes.find(s => s.id === 'nord').d), 'la parcelle du jour est plus grande');
  const {x, y} = cadre.shapes[0];
  assert.ok(x > 0 && x < 360 && y > 0 && y < 130, `centre dans le cadre (${x}, ${y})`);
});

test('plan du jour : une exploitation qui tient dans la largeur y est centrée', () => {
  const rangee = [0, 1, 2].map(i => ({id: `p${i}`, geometry: carre(i * .003, 46)}));
  const {shapes} = miniMapShapes(rangee, ['p0'], {width: 400, height: 60, frame: true});
  const xs = shapes.flatMap(s => [...s.d.matchAll(/(-?[\d.]+) -?[\d.]+/g)].map(m => Number(m[1])));
  assert.equal(shapes.length, 3);
  assert.ok(Math.abs(Math.min(...xs) - (400 - Math.max(...xs))) < 1.5, 'mêmes marges à gauche et à droite');
});

test('repères : deux parcelles voisines gardent des numéros séparés, dans le cadre', () => {
  const [a, b, c] = spreadMarks([{id: 'a', x: 5, y: 60}, {id: 'b', x: 6, y: 60}, {id: 'c', x: 200, y: 60}], {width: 360, height: 130});
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 23, 'écartés');
  assert.deepEqual([c.x, c.y], [200, 60], 'un repère seul ne bouge pas');
  for (const m of [a, b]) assert.ok(m.x >= 13 && m.x <= 347);
});

test('numéros : ordre de la liste, un par parcelle, aucun sans contour ni pour un travail fait', () => {
  const pending = [travail('w1', 'sud'), travail('w2', 'nord', {startTime: '08:30'}), travail('w3', 'nue', {startTime: '07:00'}), travail('w4', 'nord')];
  const dessinee = id => Boolean(ferme.find(p => p.id === id)?.geometry);
  assert.deepEqual([...dayNumbers(pending, dessinee)], [['nord', 1], ['sud', 2]]);
  assert.deepEqual([...dayNumbers([{...travail('w5', 'sud'), overdue: true}, ...pending], dessinee)], [['sud', 1], ['nord', 2]], 'le retard d’abord');
  const liste = String(agendaListHtml({pending, done: [travail('w9', 'loin', {status: 'Terminé'})]}, new Map(ferme.map(p => [p.id, p]))));
  assert.equal((liste.match(/agenda-dot is-num/g) || []).length, 3, 'deux travaux au nord, un au sud');
  assert.match(liste, /<small>Le Nord · 4\u00a0ha<\/small>/, 'l’heure n’est pas répétée dans la ligne');
  assert.match(liste, /aria-label="Labour, Le Nord · 4 ha · à 8\u00a0h\u00a030 : marquer comme fait"/, 'elle reste dite');
});

test('météo sur une ligne : température, pluie, vent, créneau ; le bloc entier est replié', () => {
  const model = {state: 'ready', temperature: -1, rain: 0, wind: 8.4, window: {start: new Date(2026, 11, 27, 10).getTime(), end: new Date(2026, 11, 27, 17).getTime()},
    sentence: 'Peu nuageux, -1 °C, vent 8,4 km/h.', ariaWindow: 'Créneau de traitement 10 h – 17 h', hours: [{icon: 'sun'}]};
  const ligne = weatherLineHTML(model);
  assert.match(ligne, /<b>-1° · sec<span class="ws-line-wind"> · 8 km\/h<\/span><\/b><span class="ws-line-slot is-open">Traiter 10 h – 17 h<\/span>/);
  assert.match(ligne, /aria-expanded="false" aria-controls="weather-detail"/);
  assert.match(ligne, /aria-label="Météo\. Peu nuageux, -1 °C, vent 8,4 km\/h\. Pluie sur 24 h : 0 mm\. Créneau de traitement 10 h – 17 h\. Prévisions"/);
  assert.match(weatherLineHTML({...model, rain: 6.4, window: null}), /6,4 mm.*<span class="ws-line-slot">Aucun créneau<\/span>/);
  assert.match(weatherLineHTML({...model, state: 'stale', message: 'Dernière météo connue il y a 8 h.'}), /<span class="ws-line-slot">À actualiser<\/span>/);
  assert.equal(weatherLineHTML({state: 'empty'}), '', 'sans prévision, le message et « Actualiser » restent visibles');
  assert.doesNotMatch(weatherStripHTML({weather: null}), /ws-detail/);
});

test('prochaine action : libellés courts à l’écran, entiers pour les lecteurs d’écran', () => {
  const html = String(nextActionButtonsHtml({id: 'w1', type: 'Labour', status: 'À faire', date: '2026-12-27'}, 'work', {id: 'nord'}));
  assert.match(html, /aria-label="Marquer comme fait"><span class="na-long">Marquer comme fait<\/span><span class="na-short">Fait<\/span>/);
  assert.match(html, /aria-label="Reporter à demain"><span class="na-long">Reporter à demain<\/span><span class="na-short">Demain<\/span>/);
});

test('pastille : ni les travaux du jour ni la météo, zéro une fois la liste ouverte, de nouveau si une alerte s’aggrave ou revient', () => {
  const memoire = new Map(), storage = {getItem: k => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, v)};
  const stock = {id: 'stock-1', level: 'warning'}, retard = {id: 'work-overdue-2', level: 'urgent'}, bulletin = {id: 'bsv:9', level: 'info'};
  const rows = [stock, retard, {id: 'work-today-3', level: 'info'}, {id: 'task-today-4', level: 'warning'}, {id: 'weather-2026-12-28-Vent', level: 'warning'}];
  const compte = (list, options = {}) => unseenAlerts(list, {storage, ...options});
  assert.deepEqual(rows.filter(needsDecision), [stock, retard]);
  assert.equal(compte(rows), 2);
  assert.equal(compte([...rows, bulletin], {open: true}), 0);
  assert.equal(compte(rows), 0, 'vues ; le bulletin, chargé plus tard, n’est pas oublié');
  assert.equal(compte([...rows, bulletin]), 0);
  assert.equal(compte([{...stock, level: 'urgent'}, retard]), 1, 'stock épuisé');
  assert.equal(compte([retard]), 0, 'stock refait');
  assert.equal(compte(rows), 1, 'le même stock repasse sous le seuil');
  assert.equal(compte(rows, {workspace: 'autre'}), 2, 'chaque exploitation a sa mémoire');
  memoire.set(`${SEEN_ALERTS_KEY}:local`, 'illisible');
  assert.equal(compte(rows), 2);
  assert.equal(unseenAlerts(rows), 2, 'sans stockage');
});

const semis = (id, parcelId, status, date, culture = 'Blé tendre') => ({id, parcelId, type: 'Semis blé', culture, status, date});
test('avancement : semis par culture et campagne, autres travaux par type à trois semaines près', () => {
  const data = {parcelles: ferme, interventions: [
    semis('s1', 'nord', 'Terminé', '2026-10-20'), semis('s2', 'sud', 'Terminé', '2026-11-02'), semis('s3', 'loin', 'À faire', '2026-11-10'),
    semis('s4', 'nue', 'À faire', '2026-10-25', 'Orge d’hiver'), semis('s5', 'nue', 'Terminé', '2025-10-25'), {...semis('s6', 'nue', 'Terminé', '2026-10-25'), deletedAt: 1},
    {id: 'l1', parcelId: 'nord', type: 'Labour', status: 'Terminé', date: '2026-09-30'}, {id: 'l2', parcelId: 'sud', type: 'labour', status: 'Terminé', date: '2026-10-02'},
    {id: 'l3', parcelId: 'loin', type: 'Labour', status: 'Annulé', date: '2026-10-02'}, {id: 'l4', parcelId: 'loin', type: 'Labour', status: 'Terminé', date: '2026-12-02'},
    {id: 'f1', parcelId: 'nord', type: 'Fauche', status: 'Terminé', date: '2026-06-01'}, {id: 'f2', parcelId: 'nord', type: 'Fauche', status: 'À faire', date: '2026-06-10'},
    {id: 'f3', parcelId: 'sud', type: 'Fauche', status: 'Terminé', date: '2026-06-02'}
  ]};
  const de = id => workProgress(data, data.interventions.find(w => w.id === id));
  assert.equal(de('s2').text, 'Blé tendre : 2 parcelles semées sur 3');
  assert.equal(de('l1').text, 'Labour : les 2 parcelles sont faites', 'ni l’annulé, ni celui de décembre');
  assert.equal(de('f3').text, 'Fauche : 1 parcelle faite sur 2', 'la première a encore un passage prévu');
  assert.equal(de('l4'), null, 'seul de son chantier');
  assert.equal(workProgress(data, data.interventions[7], 2), null, 'les deux viennent d’être enregistrées ensemble : rien de plus à dire');
});

test('confirmation : une silhouette par parcelle, pleine si le travail est fait, à la couleur de la culture semée', () => {
  const data = {parcelles: ferme, interventions: []}, fait = {id: 'w1', parcelId: 'sud', type: 'Labour', status: 'Terminé', date: '2026-12-27'};
  const un = savedModel(data, [fait], true);
  assert.deepEqual([un.shapes.length, un.shapes[0].color, un.shapes[0].done, un.text], [1, cultureColor('Colza'), true, 'Labour · Le Sud']);
  assert.equal(savedModel(data, [fait]).text, '6 ha', 'le message nomme déjà le travail : la ligne donne la surface');
  assert.equal(savedModel(data, [{...semis('s', 'sud', 'Terminé', '2026-12-27')}]).shapes[0].color, cultureColor('Blé'), 'la culture semée, pas l’ancienne');
  assert.equal(savedModel(data, [{...fait, status: 'À faire', date: '2027-01-10'}]).shapes[0].done, false, 'prévu : teinté, pas plein');
  assert.equal(savedModel(data, [{...fait, parcelId: 'nue'}]), null, 'sans contour : le message seul');
  assert.equal(savedParcel(data, []), null);
  assert.equal(savedParcel({parcelles: null, get interventions() { throw new Error('abîmé'); }}, [fait]), null);
  const abime = {parcelles: [{id: 'sud', get geometry() { throw new Error('contour abîmé'); }}]};
  assert.equal(savedParcel(abime, [fait]), null, 'une erreur de dessin ne fait jamais croire à un échec d’enregistrement');
  const cinq = {parcelles: [0, 1, 2, 3, 4].map(i => ({id: `p${i}`, surfaceHa: 1, geometry: carre(i, 46)}))};
  const lot = savedModel(cinq, cinq.parcelles.map(p => ({...fait, id: p.id, parcelId: p.id})));
  assert.deepEqual([lot.shapes.length, lot.more], [3, 2]);
});
