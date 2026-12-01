import test from 'node:test';
import assert from 'node:assert/strict';
import {cultureFamily,seasonOf,vigueurBand,vigueurSens,confiance,tendanceTexte,analyseParcelle,watchList,farmSynthese,medianOf} from './ndvi-advice.js';
import {ndviSummary} from './ndvi-map.js';

const NOW=Date.parse('2026-06-20T10:00:00');
const row=(date,ndvi,extra={})=>({date,ndvi,usable:true,stdDev:.05,cloudCoverage:5,validFraction:.95,ndmi:null,...extra});
const entry=series=>({savedAt:NOW,series,ignored:[]});
const parcel=(id,culture,nom=id)=>({id,nom,culture,geometry:{type:'Polygon'}});

test('familles de cultures reconnues, accents et casse ignorés', ()=>{
  assert.equal(cultureFamily('Prairie temporaire'),'prairie');
  assert.equal(cultureFamily('Blé tendre'),'cereale');
  assert.equal(cultureFamily('Maïs grain'),'mais');
  assert.equal(cultureFamily('Colza'),'colza');
  assert.equal(cultureFamily('Tournesol'),'autre');
  assert.equal(cultureFamily(undefined),'autre');
});

test('saisons du mois civil', ()=>{
  assert.equal(seasonOf('2026-01-15'),'hiver');
  assert.equal(seasonOf('2026-04-02'),'printemps');
  assert.equal(seasonOf('2026-07-10'),'ete');
  assert.equal(seasonOf('2026-10-30'),'automne');
});

test('classement : même valeur, classe différente selon la saison (relève l hiver)', ()=>{
  assert.equal(vigueurBand(0.35,{culture:'Prairie',date:'2026-06-10'}).id,'faible');
  assert.equal(vigueurBand(0.35,{culture:'Prairie',date:'2026-01-10'}).id,'moyenne');
  assert.equal(vigueurBand(0.85,{culture:'Blé',date:'2026-05-10'}).id,'forte');
  assert.equal(vigueurBand(0.1,{culture:'Blé',date:'2026-05-10'}).id,'sol');
  assert.equal(vigueurBand(NaN),null);
});

test('sens en langage d éleveur, selon la famille', ()=>{
  const low=vigueurBand(0.2,{culture:'Prairie',date:'2026-06-10'});
  assert.match(vigueurSens(low),/Peu d’herbe disponible/);
  const high=vigueurBand(0.7,{culture:'Prairie',date:'2026-06-10'});
  assert.match(vigueurSens(high),/Herbe disponible/);
  const maize=vigueurBand(0.05,{culture:'Maïs',date:'2026-04-20'});
  assert.match(vigueurSens(maize),/avant la levée du maïs/);
});

test('confiance : image ancienne ou nuageuse = pas de conclusion', ()=>{
  assert.equal(confiance(row('2026-06-18',.5),{now:NOW}).niveau,'bonne');
  assert.equal(confiance(row('2026-06-18',.5,{cloudCoverage:15}),{now:NOW}).niveau,'moyenne');
  const old=confiance(row('2026-05-01',.5),{now:NOW});
  assert.equal(old.niveau,'faible');assert.equal(old.conclusion,false);
  assert.equal(confiance(row('2026-06-18',.5,{cloudCoverage:35}),{now:NOW}).conclusion,false);
  assert.equal(confiance(null,{now:NOW}).niveau,'aucune');
});

test('tendance : hausse, baisse, stable, inconnue', ()=>{
  const s=[row('2026-06-01',.4),row('2026-06-16',.6)];
  const t=tendanceTexte(ndviSummary([entry(s)],{now:NOW}).trend);
  assert.equal(t.kind,'up');assert.match(t.texte,/en hausse/);
  assert.equal(tendanceTexte({kind:'unknown'}).kind,'unknown');
  assert.equal(medianOf([0.2,0.4,0.9]),0.4);
  assert.equal(medianOf([]),null);
});

test('analyse : baisse + hétérogénéité donnent des conseils et une visite', ()=>{
  const s=[row('2026-06-01',.7),row('2026-06-05',.72),row('2026-06-10',.71),row('2026-06-18',.4,{stdDev:.2})];
  const a=analyseParcelle({parcel:parcel('p1','Prairie'),summary:ndviSummary([entry(s)],{now:NOW}),now:NOW});
  assert.equal(a.ok,true);assert.ok(a.score>=3);
  assert.ok(a.conseils.some(c=>/baisse/i.test(c)));
  assert.equal(a.action.type,'visiter');
});

test('analyse : image trop ancienne = aucune conclusion, pas dans la liste', ()=>{
  const s=[row('2026-04-01',.2)];
  const summary=ndviSummary([entry(s)],{now:NOW});
  const a=analyseParcelle({parcel:parcel('p2','Prairie'),summary,now:NOW});
  assert.equal(a.confiance.conclusion,false);assert.equal(a.score,0);
  assert.deepEqual(watchList([{parcel:parcel('p2','Prairie'),summary}],{now:NOW}),[]);
});

test('liste « À regarder cette semaine » : 5 au plus, la plus urgente en premier', ()=>{
  const rows=[];
  for(let i=0;i<8;i++){
    const s=[row('2026-06-18',.25+i*.01,{cloudCoverage:4})];
    rows.push({parcel:parcel('c'+i,'Prairie',`Parcelle ${i}`),summary:ndviSummary([entry(s)],{now:NOW})});
  }
  rows.push({parcel:parcel('x','Blé','Blé urgent'),summary:ndviSummary([entry([row('2026-06-01',.8),row('2026-06-18',.8,{stdDev:.3})])],{now:NOW})});
  const list=watchList(rows,{now:NOW});
  assert.ok(list.length<=5);
  assert.equal(list[0].nom,'Blé urgent');
  assert.equal(list[1].action.type,'deplacer-lot');
});

test('synthèse de ferme : compteurs et phrase simple', ()=>{
  const rows=[
    {parcel:parcel('a','Prairie'),summary:ndviSummary([entry([row('2026-06-18',.65)])],{now:NOW})},
    {parcel:parcel('b','Maïs'),summary:ndviSummary([entry([row('2026-05-01',.3)])],{now:NOW})}
  ];
  const syn=farmSynthese(rows,{now:NOW});
  assert.equal(syn.total,2);assert.equal(syn.fiables,1);assert.equal(syn.sansImage,1);
  assert.match(syn.texte,/1 parcelle sur 2 avec une image fiable/);
  assert.match(syn.texte,/1 à actualiser/);
  assert.equal(farmSynthese([],{now:NOW}).texte,'Aucune parcelle encore analysée.');
});

test('synthèse : dates des images, niveaux de confiance, parcelles sans image', ()=>{
  const rows=[
    {parcel:parcel('a','Blé tendre'),summary:ndviSummary([entry([row('2026-06-18',.7)])],{now:NOW})},
    {parcel:parcel('b','Prairie'),summary:ndviSummary([entry([row('2026-06-10',.3,{cloudCoverage:50})])],{now:NOW})},
    {parcel:parcel('c','Maïs'),summary:null}
  ];
  const s=farmSynthese(rows,{now:NOW});
  assert.deepEqual(s.dates,{du:'2026-06-18',au:'2026-06-18'});
  assert.deepEqual(s.confiances,{bonne:1,moyenne:0,faible:1,aucune:1});
  assert.equal(s.fiables,1);assert.equal(s.sansImage,2);
  assert.deepEqual(farmSynthese([],{now:NOW}).dates,null);
});
