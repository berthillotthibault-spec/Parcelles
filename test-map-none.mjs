// 10.44 : carte sans filtre (« Parcelles affichées : Aucune ») et sans coloration (« Colorer par : Aucune »).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {filterMapParcels} from './personalization.js';
import {mapLayersActiveCount} from './map-render.js';

const data={parcelles:[{id:'a',nom:'A'},{id:'b',nom:'B',favorite:true},{id:'c',nom:'C',deletedAt:'2026-01-01'}],interventions:[],tasks:[]};

test('filtre « Aucune » : aucune parcelle affichée, « Toutes » inchangé', () => {
  assert.deepEqual(filterMapParcels(data,'none'),[]);
  assert.deepEqual(filterMapParcels(data,'all').map(p=>p.id),['a','b']);
  assert.deepEqual(filterMapParcels(data,'favorites').map(p=>p.id),['b']);
});

// 10.45.1 : « Colorer par : Aucune » masque les parcelles ; le badge Couches le rappelle.
test('coloration « Aucune » : comptée comme couche active (parcelles masquées)', () => {
  assert.equal(mapLayersActiveCount({colorMode:'none'}),1);
  assert.equal(mapLayersActiveCount({colorMode:'none',cadastreOn:true}),2);
  assert.equal(mapLayersActiveCount({colorMode:'culture'}),0);
  assert.equal(mapLayersActiveCount({colorMode:'status'}),1);
});

test('« Aucune » est proposée partout où l’on choisit la coloration ou le filtre', () => {
  const read=f=>fs.readFileSync(new URL(`./${f}`,import.meta.url),'utf8');
  assert.match(read('map.js'),/\['none','culture','status'/,'setColorMode accepte none');
  assert.match(read('map.js'),/legend\.hidden=this\.colorMode==='none'/,'légende masquée sans coloration');
  assert.match(read('map.js'),/const parcels=this\.colorMode==='none'\?\[\]:/,'Colorer par : Aucune ne dessine aucune parcelle');
  assert.match(read('map-layers-ui.js'),/\['none','Aucune'\],\['culture','Culture'\]/,'puce Aucune en tête de Colorer par');
  assert.match(read('app.js'),/MAP_FILTER_LABELS=\{[^}]*none:'Aucune'/,'filtre Aucune dans Outils');
  assert.match(read('settings-ui.js'),/<option value="none"/,'réglage Carte');
  assert.match(read('map.css'),/\.map-legend\[hidden\]\{display:none!important\}/);
});
