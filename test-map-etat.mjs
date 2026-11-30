// Mode « État » de la carte (plan-carte §2) : priorité, palette, badge des couches, portance par parcelle.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {etatCarte,ETAT_PALETTE,ETAT_ORDER,mapLayersActiveCount,portanceByParcel} from './map-render.js';

const none={today:false,late:false,grazing:false};
const AVOID={level:'avoid',label:'À éviter'};

test('etatCarte : retard prime sur tout', () => {
  const e=etatCarte({flags:{today:true,late:true,grazing:true},portance:AVOID,situation:{next:{date:'2026-11-01'}}});
  assert.equal(e.key,'late');assert.equal(e.label,'En retard');assert.equal(e.detail,'Travail en retard');
});

test('etatCarte : portance à éviter prime sur le pâturage et le travail prévu', () => {
  assert.equal(etatCarte({flags:{...none,grazing:true,today:true},portance:AVOID}).key,'avoid');
  assert.equal(etatCarte({flags:{...none,today:true},portance:{level:'good'}}).key,'planned');
});

test('etatCarte : sans portance (cache absent), la règle est sautée sans erreur', () => {
  assert.equal(etatCarte({flags:{...none,grazing:true},portance:null}).key,'grazing');
  assert.equal(etatCarte({}).key,'ok');
});

test('etatCarte : au pré avant travail prévu, travail prévu via la prochaine action, sinon à jour', () => {
  assert.equal(etatCarte({flags:{...none,grazing:true},situation:{next:{date:'2026-12-02'}}}).key,'grazing');
  const planned=etatCarte({flags:none,situation:{next:{date:'2026-12-02'}}});
  assert.equal(planned.key,'planned');assert.equal(planned.detail,'Travail prévu le 02/12');
  assert.equal(etatCarte({flags:none,situation:{next:null}}).key,'ok');
});

test('etatCarte : aplat et ordre cohérents avec la palette', () => {
  const e=etatCarte({flags:{...none,today:true}});
  assert.equal(e.color,ETAT_PALETTE.planned.fill);assert.equal(e.fill,e.color);assert.equal(e.order,ETAT_ORDER.indexOf('planned'));
  assert.deepEqual(ETAT_ORDER,['late','avoid','grazing','planned','ok']);
});

test('palette : chaque aplat est la valeur du jeton de tokens.css correspondant (premier bloc :root)', () => {
  const css=readFileSync(new URL('./tokens.css',import.meta.url),'utf8');
  const token={late:'--c-brick',avoid:'--c-amber',grazing:'--c-work-graze',planned:'--c-brand',ok:'--c-sage-dark'};
  for(const [key,name] of Object.entries(token)){
    const m=css.match(new RegExp(`${name}:(#[0-9a-fA-F]{6})`));
    assert.ok(m,`jeton ${name} introuvable`);
    assert.equal(ETAT_PALETTE[key].fill.toLowerCase(),m[1].toLowerCase(),`aplat ${key}`);
  }
});

const lum=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
test('palette : aplats distincts et contraste non textuel >= 3:1 sur le fond clair (WCAG 1.4.11)', () => {
  const fills=Object.values(ETAT_PALETTE).map(p=>p.fill);
  assert.equal(new Set(fills).size,fills.length);
  for(const fill of fills)assert.ok(ratio(fill,'#f7f5f0')>=3,`${fill} ${ratio(fill,'#f7f5f0').toFixed(2)}`);
});

test('mapLayersActiveCount : compte les réglages hors défaut', () => {
  assert.equal(mapLayersActiveCount({}),0);
  assert.equal(mapLayersActiveCount({colorMode:'status',baseLayer:'satellite',cadastreOn:true,rpgVisible:true}),4);
  assert.equal(mapLayersActiveCount({colorMode:'culture',baseLayer:'osm',rpgVisible:true}),1);
});

test('portanceByParcel : une entrée par parcelle évaluée, parcelles supprimées ignorées', () => {
  const parcels=[{id:'a'},{id:'b'},{id:'c',deletedAt:'2026-01-01'},{id:'d'}];
  const assess=p=>p.id==='d'?null:{parcelId:p.id,portance:{level:p.id==='a'?'avoid':'good'}};
  const map=portanceByParcel(parcels,{days:[{}]},assess);
  assert.deepEqual([...map.keys()],['a','b']);
  assert.equal(map.get('a').level,'avoid');
  assert.equal(portanceByParcel(parcels,null,assess).size,0);
});
