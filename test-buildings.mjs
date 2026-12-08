// 10.44 : bâtiments du cadastre (IGN Parcellaire Express) et repère « Bâtiment ».
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {buildingsQueryUrl,parseBuildings,buildingToPoint,buildingPopupHtml,BUILDINGS_MIN_ZOOM} from './map-buildings.js';
import {cadastreProcedureHtml,CADASTRE_OWNER_PROCEDURE} from './basemaps.js';

const square={type:'MultiPolygon',coordinates:[[[[5.3578,45.96],[5.3579,45.96],[5.3579,45.9601],[5.3578,45.9601],[5.3578,45.96]]]]};

test('requête WFS par emprise (longitude, latitude, CRS:84) plafonnée', () => {
  const url=new URL(buildingsQueryUrl({west:5.355,south:45.95,east:5.365,north:45.96}));
  assert.equal(url.origin+url.pathname,'https://data.geopf.fr/wfs/ows');
  assert.equal(url.searchParams.get('TYPENAMES'),'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment');
  assert.equal(url.searchParams.get('BBOX'),'5.355,45.95,5.365,45.96,CRS:84');
  assert.equal(url.searchParams.get('COUNT'),'1000');
  assert.throws(()=>buildingsQueryUrl({west:5,south:46,east:4,north:47}),/invalide/);
  assert.throws(()=>buildingsQueryUrl({west:5,south:91,east:6,north:92}),/invalide/);
  assert.equal(BUILDINGS_MIN_ZOOM,16);
});

test('réponse : bâtiments valides seulement, total annoncé conservé', () => {
  const ok={type:'Feature',id:'batiment.1',properties:{gid:6151966,type:'Construction légère',code_insee:'47106'},geometry:square};
  const r=parseBuildings({features:[ok,{type:'Feature',properties:{gid:2},geometry:{type:'Point',coordinates:[0,0]}},{type:'Feature',properties:{},geometry:square}],numberMatched:1743});
  assert.deepEqual(r.buildings.map(b=>[b.id,b.type,b.inseeCode]),[['6151966','Construction légère','47106']]);
  assert.equal(r.total,1743);
  assert.deepEqual(parseBuildings(null),{buildings:[],total:0});
});

test('repère « Bâtiment » : centre, contour, emprise, source dédoublonnable', () => {
  const point=buildingToPoint({id:'6151966',type:'Construction légère',inseeCode:'01004',geometry:square},{areaM2:87.6,center:{lat:45.96005,lng:5.35785}});
  assert.equal(point.type,'Bâtiment');assert.equal(point.nom,'Bâtiment · construction légère');
  assert.equal(buildingToPoint({id:'2',type:'Bâtiment en dur',geometry:square},{center:{lat:46,lng:5}}).nom,'Bâtiment en dur');
  assert.equal(point.surfaceM2,88);assert.equal(point.sourceId,'cadastre-batiment:6151966');assert.equal(point.source,'cadastre');
  assert.deepEqual(point.geometry,square);assert.notEqual(point.geometry,square);
  assert.match(point.notes,/emprise 88 m² · commune 01004/);
  assert.throws(()=>buildingToPoint({id:'1',type:'x',geometry:square},{center:null}),/contour/);
});

test('propriétaire particulier : aucune donnée personnelle, démarche officielle', () => {
  const html=cadastreProcedureHtml();
  assert.match(html,/n’est pas public/);assert.match(html,/R\*107 A-2/);
  assert.ok(html.includes(CADASTRE_OWNER_PROCEDURE.url));assert.match(CADASTRE_OWNER_PROCEDURE.url,/^https:\/\/www\.impots\.gouv\.fr\//);
});

test('câblage : interrupteur Couches, type de repère, actions', () => {
  const read=f=>fs.readFileSync(new URL(`./${f}`,import.meta.url),'utf8');
  assert.match(read('map-layers-ui.js'),/sw\('buildings',Boolean\(prefs\.mapCadastreBuildings\)/);
  assert.match(read('map-points.js'),/POINT_TYPES = \[[^\]]*'Bâtiment'/);
  assert.match(read('app.js'),/setMapBuildings\(Boolean\(state\(\)\.preferences\.mapCadastreBuildings\)\)/);
  assert.match(read('lazy-modules.js'),/mapBuildings: \(\) => import\('\.\/map-buildings\.js'\)/);
  assert.match(read('map-actions.js'),/'buildings-save'/);assert.match(read('map-actions.js'),/'buildings-clear'/);
});

test('bulle : détails, total de la sélection, actions seulement s’il y a une sélection', () => {
  const b={id:'1',type:'Bâtiment en dur',inseeCode:'01004',geometry:square};
  const on=buildingPopupHtml(b,{selected:true,count:2,totalM2:1234,areaM2:879});
  assert.match(on,/Emprise au sol : 879 m²/);assert.match(on,/Sélection : 2 bâtiments · 1\u202f?234 m²/);assert.match(on,/Enregistrer les 2 bâtiments comme repères/);
  const off=buildingPopupHtml({...b,type:'<b>x</b>'},{selected:false,count:0,totalM2:0,areaM2:12});
  assert.doesNotMatch(off,/data-action="buildings-save"/);assert.match(off,/&lt;b&gt;x&lt;\/b&gt;/);
});
