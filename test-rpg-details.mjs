// 10.44 : fiche RPG détaillée (champs publics du RPG anonymisé de l'IGN).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rpgDetails,RPG_GROUP_LABELS,RPG_CATEGORY_LABELS} from './rpg.js';

test('RPG.LATEST (2025) : culture, groupe, catégorie, labels, îlot', () => {
  const rows=Object.fromEntries(rpgDetails({num_parcel:'930',num_ilot:'2634096',surf_parc:4.06,cat_cult_p:'PP',code_cultu:'PPH',code_group:'18',culture_d1:null,culture_d2:null,precision:'001',gcp:true,pp:true,bio:false,iae:false},{year:2025}));
  assert.match(rows['Culture principale'],/\(PPH\)$/);
  assert.equal(rows['Groupe de cultures'],'Prairies permanentes (18)');
  assert.equal(rows['Catégorie'],'Prairies permanentes');
  assert.equal(rows['Surface déclarée'],'4,06 ha');
  assert.equal(rows['Déclaré'],'Prairie permanente');
  assert.equal(rows['Îlot'],'2634096');assert.equal(rows['Identifiant RPG'],'2634096-930');assert.equal(rows['Millésime'],'2025');
});

test('RPG 2024 : surface nulle omise, dérobées, bio et IAE', () => {
  const rows=Object.fromEntries(rpgDetails({id_parcel:'10276994',surf_parc:0,code_cultu:'BTH',code_group:'1',culture_d1:'MOU',culture_d2:'PHA',cat_cult_p:'TA',bio:true,iae:'1'}));
  assert.equal(rows['Surface déclarée'],undefined);
  assert.equal(rows['Groupe de cultures'],'Blé tendre (1)');
  assert.ok(rows['Cultures dérobées'].includes(' · '));
  assert.equal(rows['Déclaré'],'Agriculture biologique · Éligible IAE (infrastructure agroécologique)');
  assert.equal(rows['Identifiant RPG'],'10276994');
});

test('tables officielles : 24 groupes, aucun code retiré en 2015, 3 catégories', () => {
  assert.equal(Object.keys(RPG_GROUP_LABELS).length,24);
  for(const removed of ['10','12','13','27'])assert.equal(RPG_GROUP_LABELS[removed],undefined);
  assert.deepEqual(Object.keys(RPG_CATEGORY_LABELS),['CP','PP','TA']);
  assert.deepEqual(rpgDetails({code_group:'NR'}),[]);
});
