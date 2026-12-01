import test from 'node:test';
import assert from 'node:assert/strict';
import {vigueurColorInfo,vigueurWord,vigueurRank,vigueurFarmSeason,vigueurLegendLine,vigueurLegendNoteHtml,vigueurFooterHtml,vigueurDetailsHtml,isVigueurMissing,VIGUEUR_LEGEND,NOT_LOADED_LABEL,TOO_OLD_LABEL,TOO_CLOUDY_LABEL} from './map-legend.js';
import {NDVI_CLASSES} from './ndvi-map.js';

const NOW=Date.parse('2026-12-01T12:00:00Z');
const NOW_JUL=Date.parse('2026-07-12T12:00:00Z');
const NOW_WINTER=Date.parse('2026-01-25T12:00:00Z');
const image=(date,ndvi,extra={})=>({date,ndvi,cloudCoverage:5,validFraction:1,usable:true,...extra});
const summaryOf=(last,extra={})=>({last,age:2,ageLabel:'il y a 2 j',signals:[],trend:{kind:'unknown'},...extra});

test('niveaux en mots : même ordre que la légende graduée, du sol nu à très forte', () => {
  assert.deepEqual(VIGUEUR_LEGEND.map(r=>r.word),['Sol nu ou très faible','Faible','Moyenne','Bonne','Très forte']);
  assert.deepEqual(VIGUEUR_LEGEND.map(r=>r.label),NDVI_CLASSES.map(c=>c.label));
});

test('valeur à chaque seuil : le mot et la couleur suivent la classe (saison neutre, juillet)', () => {
  const cases=[[0.1,'Sol nu ou très faible'],[0.2,'Faible'],[0.45,'Moyenne'],[0.6,'Bonne'],[0.85,'Très forte']];
  for(const [ndvi,word] of cases){
    const info=vigueurColorInfo(summaryOf(image('2026-07-10',ndvi)),{now:NOW_JUL});
    assert.equal(info.word,word,`ndvi ${ndvi}`);
    assert.match(info.detail,new RegExp(`^${word} · NDVI `));
  }
});

test('détail : niveau en mots, valeur NDVI et date de l’image', () => {
  const info=vigueurColorInfo(summaryOf(image('2026-11-28',0.62)),{now:NOW});
  assert.equal(info.detail,'Bonne · NDVI 0,62 · image du 28/11/2026 · il y a 2 j');
  assert.equal(info.short,'NDVI 0,62 · il y a 2 j');
  assert.equal(info.hatch,undefined);
});

test('nuance de saison : en hiver, 0,35 devient « Moyenne » (seuil relevé de 0,10)', () => {
  assert.equal(vigueurColorInfo(summaryOf(image('2026-01-15',0.35)),{now:NOW_WINTER}).word,'Moyenne');
  assert.equal(vigueurColorInfo(summaryOf(image('2026-07-15',0.35)),{now:NOW_JUL}).word,'Faible');
});

test('image valide de plus de 21 jours : « Image trop ancienne », hachurée', () => {
  const old=vigueurColorInfo(summaryOf(image('2026-10-01',0.7)),{now:NOW});
  assert.equal(old.label,TOO_OLD_LABEL);assert.equal(old.hatch,true);
  assert.match(old.detail,/plus de 21 jours/);
  assert.equal(old.short,'Image trop ancienne');
});

test('image de moins de 21 jours à 25 % de nuages (valide pour le cache, seuil 30 %) : classée, pas hachurée', () => {
  const cloudy=vigueurColorInfo(summaryOf(image('2026-11-29',0.7,{cloudCoverage:25})),{now:NOW});
  assert.equal(cloudy.word,'Bonne');assert.equal(cloudy.hatch,undefined);
});

test('aucune image exploitable en cache : « Image trop nuageuse », hachurée', () => {
  const noImage=vigueurColorInfo(summaryOf(null),{now:NOW});
  assert.equal(noImage.label,TOO_CLOUDY_LABEL);assert.equal(noImage.hatch,true);
  assert.match(noImage.detail,/Aucune image exploitable/);
});

test('parcelle jamais chargée (pas de résumé) : « Pas encore chargée », hachurée, distincte des autres raisons', () => {
  const none=vigueurColorInfo(undefined,{now:NOW});
  assert.equal(none.label,NOT_LOADED_LABEL);assert.equal(none.hatch,true);
  assert.match(none.detail,/Pas de donnée satellite en cache/);
  assert.equal(vigueurColorInfo(null,{now:NOW}).label,NOT_LOADED_LABEL);
  assert.deepEqual([NOT_LOADED_LABEL,TOO_OLD_LABEL,TOO_CLOUDY_LABEL].map(isVigueurMissing),[true,true,true]);
  assert.equal(isVigueurMissing(VIGUEUR_LEGEND[0].label),false);
});

test('alerte : signal de tendance repris, sinon absente', () => {
  assert.equal(vigueurColorInfo(summaryOf(image('2026-07-10',0.5),{signals:[{id:'drop'}]}),{now:NOW_JUL}).alert,true);
  assert.equal(vigueurColorInfo(summaryOf(image('2026-07-10',0.5)),{now:NOW_JUL}).alert,false);
});

test('ordre de légende : sol nu d’abord, raisons d’absence ensuite, « pas encore chargée » en dernier', () => {
  const labels=[NOT_LOADED_LABEL,TOO_OLD_LABEL,VIGUEUR_LEGEND[4].label,VIGUEUR_LEGEND[0].label,TOO_CLOUDY_LABEL,VIGUEUR_LEGEND[2].label];
  assert.deepEqual([...labels].sort((a,b)=>vigueurRank(a)-vigueurRank(b)),[VIGUEUR_LEGEND[0].label,VIGUEUR_LEGEND[2].label,VIGUEUR_LEGEND[4].label,TOO_OLD_LABEL,TOO_CLOUDY_LABEL,NOT_LOADED_LABEL]);
  assert.equal(vigueurWord(VIGUEUR_LEGEND[3].label),'Bonne');
  assert.equal(vigueurWord('Maïs'),null);
});

test('ligne de légende en mots : une seule ligne, niveau · parcelles · surface', () => {
  assert.equal(vigueurLegendLine({label:VIGUEUR_LEGEND[3].label,count:2,ha:38.2}),'Bonne · 2 · 38,2 ha');
  assert.equal(vigueurLegendLine({label:VIGUEUR_LEGEND[2].label,count:2,ha:6.7}),'Moyenne · 2 · 6,7 ha');
  assert.equal(vigueurLegendLine({label:NOT_LOADED_LABEL,count:100,ha:253.5}),'Pas encore chargée · 100 · 253,5 ha');
});

test('saison commune de la ferme : seulement si toutes les images conclusives sont dans la même saison', () => {
  const a=summaryOf(image('2026-01-10',0.5)),b=summaryOf(image('2026-01-20',0.6)),c=summaryOf(image('2026-07-20',0.6));
  assert.equal(vigueurFarmSeason([a,b],{now:NOW_WINTER}),'hiver');
  assert.equal(vigueurFarmSeason([a,c],{now:NOW_WINTER}),null);
  assert.equal(vigueurFarmSeason([null,summaryOf(null)],{now:NOW_WINTER}),null);
});

test('note de légende : image la plus récente, nuance de saison, alertes, mise en garde NDVI', () => {
  const html=vigueurLegendNoteHtml({summaries:[summaryOf(image('2026-01-10',0.5)),summaryOf(image('2026-01-20',0.6))],alerts:1,offline:false,now:NOW_WINTER});
  assert.match(html,/Image la plus récente : 20\/01\/2026/);
  assert.match(html,/En hiver : un couvert un peu plus clair est normal, les niveaux sont relevés de 0,10/);
  assert.match(html,/1 à vérifier/);
  assert.match(html,/Le NDVI mesure la vigueur du vert, pas le rendement\./);
  assert.doesNotMatch(html,/hors connexion/);
});

test('note de légende : repliée par défaut, ouverte sur demande ; sans cache, message d’aide ; hors connexion signalé', () => {
  assert.match(vigueurLegendNoteHtml({summaries:[],now:NOW}),/id="ndvi-legend-note" hidden/);
  assert.doesNotMatch(vigueurLegendNoteHtml({summaries:[],now:NOW,open:true}),/ hidden/);
  assert.match(vigueurLegendNoteHtml({summaries:[],now:NOW}),/chargez les images/);
  assert.match(vigueurLegendNoteHtml({summaries:[summaryOf(image('2026-07-10',0.5))],now:NOW_JUL}),/Chiffres : parcelles · hectares/);
  assert.match(vigueurLegendNoteHtml({summaries:[summaryOf(image('2026-07-10',0.5))],offline:true,now:NOW}),/hors connexion/);
  assert.doesNotMatch(vigueurLegendNoteHtml({summaries:[summaryOf(image('2026-07-10',0.5))],now:NOW_JUL}),/relevés/);
});

test('bouton « Détails » : aria-expanded et aria-controls reliés à la note', () => {
  assert.match(vigueurDetailsHtml({}),/class="ndvi-legend-more" data-legend-more aria-expanded="false" aria-controls="ndvi-legend-note">Détails</);
  assert.match(vigueurDetailsHtml({open:true}),/aria-expanded="true"/);
});

test('pied : « Charger les images » seulement s’il reste des parcelles jamais chargées ; raison courte désactivée', () => {
  assert.equal(vigueurFooterHtml({notLoaded:0}).includes('ndvi-legend-foot-empty'),true);
  const loaded=vigueurFooterHtml({notLoaded:100});
  assert.match(loaded,/data-sat="ndvi-refresh">Charger les images</);
  assert.doesNotMatch(loaded,/disabled/);
  const blocked=vigueurFooterHtml({notLoaded:100,blocker:'Compte cloud requis'});
  assert.match(blocked,/ disabled>Charger les images/);
  assert.match(blocked,/Compte cloud requis/);
  assert.match(blocked,/id="ndvi-legend-status" role="status"/);
});
