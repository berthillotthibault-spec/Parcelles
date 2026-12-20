import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseShpDbf} from './shapefile-fallback.js';

const here=path.dirname(fileURLToPath(import.meta.url));
// Jeu ANONYMISÉ généré par tools/make-fixture.mjs : noms, communes et identifiants fictifs,
// géométries déplacées, même structure qu'un export réel (Lambert-93, DBF Windows-1252 accentué).
const find=ext=>path.join(here,'fixtures','parcelles-fictives'+ext);
const asArrayBuffer=file=>{const b=fs.readFileSync(file);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const dbf=asArrayBuffer(find('.dbf'));
assert.equal(new Uint8Array(dbf)[29],0x03,'pilote de langue DBF Windows-1252');
const result=parseShpDbf({shp:asArrayBuffer(find('.shp')),dbf,prj:fs.readFileSync(find('.prj'),'utf8')});

assert.equal(result.diagnostic.shapeType,5);
assert.equal(result.diagnostic.projection,'lambert93');
assert.equal(result.diagnostic.shapeCount,22);
assert.equal(result.diagnostic.recordCount,22);
assert.equal(result.geojson.features.length,22);
assert.ok(result.diagnostic.fields.includes('GUID_PARC'));
assert.ok(result.diagnostic.fields.includes('NOM_PARCEL'));
assert.equal(result.diagnostic.fields.length,135,'schéma DBF complet de l\'export');
const first=result.geojson.features[0];
assert.equal(first.properties.NOM_PARCEL,'LES GRANDS PRÉS');
assert.equal(first.properties.LIB_COMMUN,'Saint-Fictif-en-Bresse');
assert.equal(first.properties.RAIS_SOCIA,'EARL DU PRÉ FICTIF');
assert.equal(first.properties.CP_CULTU,"Orge 2 rangs d'hiver");
assert.ok(Math.abs(Number(first.properties.SURFACE)-5.7589929)<1e-7);
const coord=first.geometry.type==='Polygon'?first.geometry.coordinates[0][0]:first.geometry.coordinates[0][0][0];
assert.ok(Math.abs(coord[0]-2.759655)<0.00002);
assert.ok(Math.abs(coord[1]-46.980327)<0.00002);
const names=result.geojson.features.map(f=>f.properties.NOM_PARCEL);
for(const name of ["PRÉ DE L'ÉTANG","COMBE À L'ÂNE",'SOUS LA CÔTE','LA BRUYÈRE','LES PÂTIS','CHAMP NOËL'])assert.ok(names.includes(name),`accent conservé : ${name}`);
assert.deepEqual([...new Set(result.geojson.features.map(f=>f.properties.LIB_COMMUN))].sort(),['Bourg-Imaginaire','Les Prés-Dorés','Saint-Fictif-en-Bresse',"Val-d'Ève"]);
assert.ok(result.geojson.features.some(f=>f.properties.CP_CULTU==='Prairie perm. pât fauchée'));
assert.ok(result.geojson.features.every(f=>f.properties.SIRET==='99999999900019'&&f.properties.PACAGE==='099999999'),'identifiants d\'exploitation fictifs');
const total=result.geojson.features.reduce((s,f)=>s+(Number(f.properties.SURFACE)||0),0);
assert.ok(Math.abs(total-50.4957106)<1e-6);
console.log('✓ SHP fictif : 22 parcelles, DBF Windows-1252 accentué et Lambert-93 validés.');

const {test}=await import('node:test');
const {inspectFiles}=await import('./import-export.js');
const {createZip}=await import('./zip-lite.js');
const sample={shp:asArrayBuffer(find('.shp')),dbf,prj:fs.readFileSync(find('.prj'),'utf8')};
const modifyDbf=(removed=[],count=null)=>{
  const copy=sample.dbf.slice(0),v=new DataView(copy);
  for(const i of removed)v.setUint8(v.getUint16(8,true)+i*v.getUint16(10,true),0x2a);
  if(count!==null)v.setUint32(4,count,true);
  return copy;
};
const featureShape=f=>[f.properties.GUID_PARC,f.properties.NOM_PARCEL,f.geometry];

for(const [label,removed] of [['début',[0]],['milieu',[8]],['fin',[21]],['multiples',[1,6,20]],['toutes',[...Array(22).keys()]]]){
  test(`DBF : suppressions ${label}, ne décale ni nom, ni identifiant, ni contour`,()=>{
    const expected=result.geojson.features.filter((_,i)=>!removed.includes(i)).map(featureShape);
    const got=parseShpDbf({...sample,dbf:modifyDbf(removed)});
    assert.deepEqual(got.geojson.features.map(featureShape),expected);
  });
}
const fileEntries=attributes=>[
  {name:'fixture.shp',data:sample.shp},{name:'fixture.dbf',data:attributes},{name:'fixture.prj',data:sample.prj},
];
const inputFiles=async(entries,zipped)=>zipped
  ?[new File([await createZip(entries)],'fixture.zip')]
  :entries.map(e=>new File([e.data],e.name));
for(const [label,zipped] of [['fichiers séparés',false],['ZIP',true]]){
  test(`Import ${label} : préserve les associations malgré une ligne supprimée même si le lecteur tiers est disponible`,async()=>{
    const prev=globalThis.shp; let vendorRuns=0;
    globalThis.shp=async()=>{vendorRuns++; return result.geojson;};
    try {
      const inventory=await inspectFiles(await inputFiles(fileEntries(modifyDbf([0])),zipped),{parcelles:[]});
      assert.equal(vendorRuns,0);
      assert.equal(inventory.invalid.length,0);
      assert.equal(inventory.summary.parcels,21);
      assert.deepEqual(inventory.rows[0].geometry,result.geojson.features[1].geometry);
      assert.equal(inventory.rows[0].sourceId,result.geojson.features[1].properties.GUID_PARC);
      assert.equal(inventory.rows[0].nom,result.geojson.features[1].properties.NOM_PARCEL);
      const clean=await inspectFiles(await inputFiles(fileEntries(modifyDbf()),zipped),{parcelles:[]});
      assert.equal(vendorRuns,1,'le lecteur tiers reste disponible pour un lot normal');
      assert.equal(clean.sources[0].engine,'shpjs');
      assert.equal(clean.summary.parcels,22);
    } finally {globalThis.shp=prev;}
  });
  test(`Import ${label} : un lot avec un nombre de fiches différent ne produit aucun aperçu`,async()=>{
    const mismatched=await inspectFiles(await inputFiles(fileEntries(modifyDbf([],21)),zipped),{parcelles:[]});
    assert.equal(mismatched.summary.parcels,0);
    assert.equal(mismatched.rows.length,0);
    assert.match(mismatched.invalid[0]?.message??'',/22 contours.*21 fiches/);
  });
}

test('Le shpjs embarqué importe un lot normal et donne les mêmes associations que le lecteur interne',async()=>{
  const {runInThisContext}=await import('node:vm');
  const old=globalThis.shp,oldSelf=globalThis.self;
  globalThis.self=globalThis;
  try {
    runInThisContext(fs.readFileSync(path.join(here,'shp.min.js'),'utf8'),{filename:'shp.min.js'});
    assert.equal(typeof globalThis.shp,'function');
    for(const zipped of [false,true]){
      const normal=await inspectFiles(await inputFiles(fileEntries(modifyDbf()),zipped),{parcelles:[]});
      assert.equal(normal.sources[0].engine,'shpjs');
      assert.equal(normal.summary.parcels,22);
      const deleted=await inspectFiles(await inputFiles(fileEntries(modifyDbf([0,8])),zipped),{parcelles:[]});
      assert.equal(deleted.sources[0].engine,'interne');
      assert.equal(deleted.summary.parcels,20);
      for(const row of deleted.rows){
        const ref=normal.rows.find(r=>r.sourceId===row.sourceId);
        assert.equal(ref?.nom,row.nom);
        const first=g=>g.type==='Polygon'?g.coordinates[0][0]:g.coordinates[0][0][0];
        const [x,y]=first(row.geometry), [vx,vy]=first(ref.geometry);
        assert.ok(Math.hypot(x-vx,y-vy)<1e-5);
      }
    }
  } finally {globalThis.shp=old;globalThis.self=oldSelf;}
});

test('Le lot est rejeté si une des fiches annoncées manque',()=>{
  const short=modifyDbf().slice(0,dbf.byteLength-5);
  assert.throws(()=>parseShpDbf({...sample,dbf:short}),/Fichier DBF incomplet/);
});
