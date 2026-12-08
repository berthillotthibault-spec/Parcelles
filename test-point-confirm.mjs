// 10.51.2 (phase 4) : confirmation d'un repère sur la carte, avec une épingle visible, glissable, sans fenêtre qui assombrit.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');

test('épingle provisoire : glissable, déplacée par un nouveau toucher, retirée proprement', () => {
  const map = read('map.js');
  assert.match(map, /showPendingPoint\(\{latitude,longitude\},\{label='Point',color=null,onMove=null\}=\{\}\)/);
  assert.match(map, /L\.marker\(\[latitude,longitude\],\{icon,draggable:true/);
  assert.match(map, /marker\.on\('dragend',moved\)/);
  assert.match(map, /this\.pendingPointClick=event=>\{marker\.setLatLng\(event\.latlng\);moved\(\);\}/);
  assert.match(map, /clearPendingPoint\(\)\{[^}]*this\.pendingPoint\.remove\(\)/);
  assert.match(map, /mapToolActive\(\)\{return Boolean\(this\.pointPlacementHandler\|\|this\.pendingPoint\|\|/, 'fiches des parcelles suspendues pendant la confirmation');
  assert.match(map, /panInside\(this\.pendingPoint\.getLatLng\(\)/);
});

test('confirmation dans le panneau de la carte, plus de fenêtre « Confirmer le point »', () => {
  const app = read('app.js');
  assert.ok(!app.includes("modal(id?'Déplacer le point':'Confirmer le point'"), 'ancienne fenêtre retirée');
  assert.match(app, /function confirmPointOnMap\(\{id=null,draft=null,coords\}\)/);
  assert.match(app, /mapModes\.enter\('point',\{cleanup:close\}\)/, 'quitter la carte retire l’épingle');
  for (const pc of ['cancel', 'ok']) assert.match(app, new RegExp(`data-pc="${pc}"`));
  assert.ok(!app.includes('data-pc="again"'), 'pas de « Rechoisir » : un nouveau toucher suffit');
  assert.match(app, /undo\.textContent='Précédent'/, 'pose en série : « Précédent » retire le dernier point');
  assert.match(app, /const last=placed\.pop\(\);if\(!last\)return;/);
  assert.match(app, /saved=await store\.upsert\('points',\{\.\.\.draft,\.\.\.chosen,/, 'enregistré à la position ajustée');
  assert.match(app, /parcelMap\.flashPoint\(saved\.id\)/);
  const css = read('style-epure.css');
  assert.match(css, /#map-point-panel\.is-confirm>\[data-action="cancel-map-point"\]\{display:none\}/);
  assert.match(css, /\.pending-pin-dot\{[^}]*background:var\(--point-color,#824510\);border:3px solid #fff/, 'même dessin que le repère enregistré (couleur du type, phase 4)');
  assert.match(read('map.js'), /prefers-reduced-motion: reduce\)'\)\?\.matches\)marker\.getElement/, 'halo sans animation si mouvement réduit');
});
