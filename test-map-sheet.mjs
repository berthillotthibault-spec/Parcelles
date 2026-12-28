// Fiche basse de la carte (map-sheet-ui.js) : actions conservées, état, échappement.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mapSheetHtml} from './map-sheet-ui.js';
import {etatCarte} from './map-render.js';

const parcel={id:'p1',nom:'Les <Noues>',culture:'Blé',surfaceHa:11.3};
const base={parcel,swatchColor:'#286a4a',subline:'Blé · 11,3 ha',closeIcon:'<svg></svg>',routeIcon:'<svg></svg>',esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])};

test('fiche : toutes les actions existantes sont présentes avec leurs data-action', () => {
  const html=mapSheetHtml(base);
  for(const action of ['new-work','open-parcel','route-parcel','close-map-parcel-sheet'])assert.match(html,new RegExp(`data-action="${action}"`));
  assert.match(html,/data-action="new-work" data-parcel-id="p1">Ajouter un travail</);
  assert.match(html,/data-action="open-parcel" data-id="p1">Ouvrir la fiche</);
});

test('fiche : le nom et le sous-titre sont échappés', () => {
  const html=mapSheetHtml({...base,subline:'<img onerror=x>'});
  assert.match(html,/<h2>Les &lt;Noues&gt;<\/h2>/);
  assert.doesNotMatch(html,/<img onerror/);
});

test('fiche : ligne d état quand l état est connu, absente sinon', () => {
  const etat=etatCarte({flags:{today:false,late:true,grazing:false}});
  const html=mapSheetHtml({...base,etat});
  assert.match(html,/<p class="map-sheet-state" data-etat="late">/);
  assert.match(html,/<strong>En retard<\/strong> · Travail en retard/);
  assert.doesNotMatch(mapSheetHtml(base),/map-sheet-state/);
});

test('fiche : les blocs existants (NDVI, pâturage, contexte, here-ui, favori) sont conservés tels quels', () => {
  const html=mapSheetHtml({...base,ndviLine:'<p class="map-sheet-ndvi">NDVI</p>',favoriteHtml:'<span class="badge success">Favori</span>',grazingHtml:'<section class="graz">G</section>',contextHtml:'Dernier travail · <strong>x</strong>',hereHtml:'<div class="here">H</div>'});
  for(const piece of ['map-sheet-ndvi','badge success','class="graz"','map-sheet-context','class="here"'])assert.ok(html.includes(piece),piece);
  assert.match(html,/<div class="map-sheet-context">Dernier travail/);
});

test('fiche : bouton Itinéraire sans texte visible, libellé accessible', () => {
  const html=mapSheetHtml(base);
  assert.match(html,/class="button secondary icon-only" data-action="route-parcel" data-id="p1" aria-label="Itinéraire"/);
});

test('fiche : rien à signaler, ou des animaux déjà décrits : pas de ligne d état', () => {
  assert.doesNotMatch(mapSheetHtml({...base,etat:etatCarte({})}),/map-sheet-state/);
  const etat=etatCarte({flags:{today:false,late:false,grazing:true}});
  assert.doesNotMatch(mapSheetHtml({...base,etat,grazingHtml:'<div>18 animaux au pré</div>'}),/map-sheet-state/);
  assert.match(mapSheetHtml({...base,etat}),/map-sheet-state/);
});

test('fiche : « Travail prévu » ne s ajoute pas à la ligne « Prochain » qui le dit déjà', () => {
  const etat=etatCarte({flags:{today:false,late:false,grazing:false},situation:{next:{date:'2027-01-19'}}});
  assert.equal(etat.key,'planned');
  assert.doesNotMatch(mapSheetHtml({...base,etat,contextHtml:'Prochain · <strong>Semis</strong>'}),/map-sheet-state/);
  assert.match(mapSheetHtml({...base,etat,contextHtml:'Dernier travail'}),/map-sheet-state/);
});
