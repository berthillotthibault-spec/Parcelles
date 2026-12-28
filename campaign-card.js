// n° 88 — carte « Ma campagne » de l’accueil : logique pure.
// Marge estimée (marginModel), écart avec N−1, part de la récolte vendue, montant à facturer,
// une seule action contextuelle. Aucun chiffre si la fiabilité est inférieure à 50 %.
import {campaignFor} from './utils.js';
import {CANCELLED,marginModel,workCampaignOf} from './pilotage.js';
import {commercialisation} from './sales.js';
import {clientsToBill,billableItems,lineTotal,overdueInvoices,invoiceBalance,isoDay} from './invoices-core.js';
import {normalizeRole,canSeeTreasury} from './permissions.js';

export const MIN_RELIABILITY=50;
export const previousCampaignId=id=>{const m=String(id||'').match(/^(\d{4})/);if(!m)return'';const y=Number(m[1])-1;return `${y}/${String(y+1).slice(-2)}`;};

// 10.64 : campagne à rejouer (campaign-film.js), celle en cours dès cinq travaux terminés, sinon la précédente (en août, la nouvelle est vide).
export function filmCampaign(state,ids){
  const live=x=>x&&!x.deletedAt,drawn=new Set((state.parcelles||[]).filter(p=>live(p)&&!p.archived&&p.geometry&&(p.ownershipType||'own')==='own').map(p=>p.id));
  const done=(state.interventions||[]).filter(w=>live(w)&&drawn.has(w.parcelId)&&w.date&&/^(terminé|fait|réalisé)/i.test(w.status||'Terminé')&&!CANCELLED.includes(w.status));
  return ids.find(id=>done.filter(w=>workCampaignOf(w)===id).length>=5)||null;
}

export function campaignCardModel(state,{campaign=campaignFor(),role='owner'}={}){
  if(normalizeRole(role)==='viewer')return{hidden:true,reason:'viewer'};
  if(normalizeRole(role)==='advisor')return{hidden:true,reason:'role'}; // n° 129 : pas d’économie pour le conseiller
  const m=marginModel(state,{campaign}),t=m.total,prevId=previousCampaignId(campaign),prev=marginModel(state,{campaign:prevId}).total;
  const reliable=t.reliability>=MIN_RELIABILITY&&t.margin!==null;
  const delta=reliable&&prev.margin!==null&&prev.reliability>=MIN_RELIABILITY?t.margin-prev.margin:null;
  let sold=null;
  try{const c=commercialisation(state,{campaign});sold=c.totals.volume>0?Math.min(1,c.totals.engaged/c.totals.volume):null;}catch{sold=null;}
  let toBill=0,toBillCount=0;
  try{for(const {client} of clientsToBill(state))for(const item of billableItems(state,client.id)){toBill+=lineTotal(item.line)||0;toBillCount+=1;}}catch{toBill=0;}
  const action=t.unknownRealized?{kind:'costs',text:`${t.unknownRealized} ${t.unknownRealized>1?'travaux réalisés':'travail réalisé'} sans coût : compléter`}
    :t.withoutProduct?{kind:'product',text:`${t.withoutProduct} parcelle${t.withoutProduct>1?'s':''} sans rendement ni prix : renseigner`}
    :toBill>0?{kind:'invoice',text:`${toBillCount} prestation${toBillCount>1?'s':''} à facturer`}
    :sold!==null&&sold<0.5?{kind:'sales',text:'Moins de la moitié de la récolte vendue : voir la commercialisation'}
    :null;
  return{hidden:false,campaign,film:filmCampaign(state,[campaign,prevId]),previous:prevId,reliable,reliability:t.reliability,margin:reliable?t.margin:null,delta,sold,toBill:Math.round(toBill*100)/100,toBillCount,action,detail:m.reliability.detail};
}

// Facturation (vague 13) : carte compacte « 3 factures en retard · 2 450 € — relancer » de l’accueil.
// Masquée au lecteur et à l’opérateur terrain, désactivable (préférence billingHomeCard), absente sans retard.
export function billingHomeModel(state,{role='owner',today=isoDay(),enabled=true}={}){
  const r=normalizeRole(role);if(!enabled||r==='viewer'||r==='operator'||r==='advisor')return{hidden:true,reason:enabled?'role':'off'};
  const late=(()=>{try{return overdueInvoices(state,today);}catch{return[];}})();
  const amount=Math.round(late.reduce((s,i)=>s+(invoiceBalance(state,i).due||0),0)*100)/100;
  if(!late.length||!(amount>0))return{hidden:true,reason:'empty'};
  const clients=new Set(late.map(i=>i.clientId||i.clientName)).size;
  return{hidden:false,count:late.length,amount,clients,text:`${late.length} facture${late.length>1?'s':''} en retard`,detail:clients>1?`${clients} clients`:late[0].clientName||''};
}

// n° 88 : prochain point bas de trésorerie (treasuryForecast(state).low, calculé à la demande par
// treasury.js) ; masqué aux rôles qui ne voient pas la trésorerie, comme le reste de l'économie.
export function campaignTreasuryModel(low,{role='owner'}={}){
  if(!canSeeTreasury(role)||!low||!Number.isFinite(low.balance))return null;
  return{balance:low.balance,label:low.label,negative:low.balance<0,next:low.nextIncome?{label:low.nextIncome.label,amount:low.nextIncome.amount}:null};
}
