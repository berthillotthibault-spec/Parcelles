// Refonte « Travaux publics » (A « Terroir épuré + » et B « Plein champ ») : modèle pur de l'accueil chantiers.
// Chiffres clés, tuile « Maintenant », chantiers ouverts, « À surveiller » (prévu avant aujourd'hui) et lignes repliées.
// Aucune écriture, aucun DOM : le rendu reste dans public-works-ui.js.
import {isPublicWorks,publicWorksTotals} from './public-works.js';

const CLOSED_STATES=['Terminé','Annulé'];
const ISO_DATE=/^\d{4}-\d{2}-\d{2}$/;
const number=value=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(value??0);

/** Date ISO (aaaa-mm-jj) en jj/mm/aaaa ; chaîne vide si absente ou invalide. */
export function tpHomeDateLabel(iso){
  return ISO_DATE.test(iso||'')?iso.split('-').reverse().join('/'):'';
}

/** Libellé court du jour (« mar. 24 nov. ») pour la tuile « Maintenant ». */
export function tpHomeDayLabel(iso){
  if(!ISO_DATE.test(iso||''))return '';
  const [y,m,d]=iso.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'short'}).format(new Date(y,m-1,d));
}

/** Un chantier est ouvert tant qu'il n'est ni terminé ni annulé, et qu'il n'a pas été supprimé. */
export function tpHomeIsOpen(chantier){
  return Boolean(chantier)&&!chantier.deletedAt&&!CLOSED_STATES.includes(chantier.status);
}

/** Ordre d'affichage : en cours d'abord, puis en pause, puis planifiés ; à état égal, date prévue la plus proche. */
function rank(chantier){
  return chantier.status==='En cours'?0:chantier.status==='En pause'?1:2;
}

function compareOpen(a,b){
  return rank(a)-rank(b)||String(a.plannedDate||'9999-12-31').localeCompare(String(b.plannedDate||'9999-12-31'))||String(a.type||'').localeCompare(String(b.type||''),'fr');
}

/** Ligne d'un chantier : état · engin · heures réalisées (ou date prévue si rien n'est encore réalisé). */
export function tpHomeSubtitle(chantier,equipmentName=''){
  const totals=publicWorksTotals(chantier);
  const hasWork=totals.hours>0||totals.volumeM3>0||totals.tonnage>0;
  return [chantier.status||'Planifié',equipmentName,totals.hours>0?`${number(totals.hours)} h`:(!hasWork?tpHomeDateLabel(chantier.plannedDate):'')].filter(Boolean).join(' · ');
}

/**
 * Modèle de l'accueil. `chantiers`, `equipment` et `documents` sont les collections de l'état (lecture seule).
 * `today` : date ISO du jour (aaaa-mm-jj), injectée pour les tests.
 */
export function tpHomeModel({chantiers=[],equipment=[],documents=[],today=''}={}){
  const active=(Array.isArray(chantiers)?chantiers:[]).filter(c=>c&&!c.deletedAt&&isPublicWorks(c));
  const engines=new Map((Array.isArray(equipment)?equipment:[]).filter(m=>m&&!m.deletedAt).map(m=>[m.id,m.nom||'Engin']));
  const totals={hours:0,volumeM3:0};
  for(const c of active){const t=publicWorksTotals(c);totals.hours+=t.hours;totals.volumeM3+=t.volumeM3;}
  const open=active.filter(tpHomeIsOpen).sort(compareOpen);
  const engineName=c=>engines.get(c.equipmentId)||'';
  const row=c=>({id:c.id,type:c.type||'Chantier TP',subtitle:tpHomeSubtitle(c,engineName(c))});
  // « Maintenant » : le chantier en cours, sinon le premier ouvert ; la tuile reste absente sans chantier ouvert.
  const current=open.find(c=>c.status==='En cours')||open[0]||null;
  // « À surveiller » : chantier ouvert dont la date prévue est passée (aucun suivi du jour attendu).
  const watch=ISO_DATE.test(today)?open.filter(c=>ISO_DATE.test(c.plannedDate||'')&&c.plannedDate<today).map(c=>({...row(c),subtitle:`Prévu le ${tpHomeDateLabel(c.plannedDate)} · ${publicWorksTotals(c).entries?'réalisation partielle':'aucune réalisation'}`})):[];
  const activeIds=new Set(active.map(c=>c.id));
  return {
    totals:{hours:totals.hours,volumeM3:totals.volumeM3,openCount:open.length},
    now:current?{id:current.id,type:current.type||'Chantier TP',dayLabel:tpHomeDayLabel(today),subtitle:tpHomeSubtitle(current,engineName(current))}:null,
    open:open.map(row),
    watch,
    rest:{
      equipment:engines.size,
      documents:(Array.isArray(documents)?documents:[]).filter(d=>d&&!d.deletedAt&&activeIds.has(d.chantierId)).length,
    },
  };
}
