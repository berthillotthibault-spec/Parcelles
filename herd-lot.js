// 10.61 — Pesée d'un lot entier : logique pure, chargée avec herd-lot-ui.js.
import {grazingDate} from './grazing.js';
import {animalLabel,normalizeAnimalEvent} from './herd.js';

const live=(state,type)=>(state?.[type]||[]).filter(x=>x&&!x.deletedAt);

/** Pesée d'un lot (10.61) : événements à écrire pour les poids saisis. Un poids invalide nomme l'animal concerné. */
export function lotWeighingEvents(state,rows,{date,today=grazingDate()}={}){
  const out=[];
  for(const row of rows||[]){
    if(!String(row.weightKg??'').trim())continue;
    try{out.push(normalizeAnimalEvent({animalId:row.animalId,kind:'weighing',date,weightKg:row.weightKg},{state,today}));}
    catch(error){const animal=live(state,'animals').find(a=>a.id===row.animalId);throw new Error(`${animal?animalLabel(animal):'Animal'} : ${error.message}`,{cause:error});}
  }
  if(!out.length)throw new Error('Saisissez au moins un poids.');
  return out;
}
/** Dernière pesée avant une date, et GMQ (g/j) si l'animal pesait weightKg ce jour-là. */
export function lastWeighing(state,animalId,{before=null}={}){
  return live(state,'animalEvents').filter(e=>e.animalId===animalId&&e.kind==='weighing'&&e.weightKg&&(!before||String(e.date)<before))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date))||(Number(b.createdAt)||0)-(Number(a.createdAt)||0))[0]||null;
}
export function gainSince(last,weightKg,date){
  const kg=Number(String(weightKg??'').replace(',','.')),days=last?(Date.parse(date)-Date.parse(last.date))/864e5:0;
  return last&&kg>0&&days>0?Math.round((kg-last.weightKg)/days*1000):null;
}
