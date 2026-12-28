// Refonte « Gestion » (styles A et B) : modèles purs, sans DOM ni stockage.
// Utilisés par treasury-ui.js (écran Trésorerie) et par le futur rendu de l'accueil Gestion.
// Les montants restent des nombres : le formatage et l'échappement sont faits par l'interface.

const n0=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
/** Montant en euros pour les libellés des modèles (même forme que l'écran Trésorerie). */
export const eurText=v=>v===null||v===undefined||!Number.isFinite(v)?'—':`${v<0?'−':''}${n0.format(Math.abs(v))} €`;

/** Outils de l'accueil Gestion en lignes principales (les onglets sont dans la barre du bas). */
export const GESTION_PRIMARY_TOOLS=Object.freeze([
  Object.freeze({id:'pilotage',action:'open-statistics',label:'Résultats',sub:'Économie, marges et indicateurs'}),
  Object.freeze({id:'marges',action:'open-crop-margins',label:'Marges par culture',sub:'€/ha, aides PAC, prix d’équilibre'}),
  Object.freeze({id:'stocks',action:'open-stock',label:'Stocks',sub:'Valeur, seuils et mouvements'})
]);

/** Libellés courts des outils repliés dans « 7 autres outils ». */
export const GESTION_OTHER_LABELS=Object.freeze({
  'open-net-margin':'Marge nette',
  'open-campaign-history':'Historique',
  'open-accounting-export':'Pour mon comptable',
  'open-land':'Foncier',
  'open-claims':'Sinistres',
  'open-documents':'Documents',
  'open-reports':'Rapports'
});

/** Actions déjà présentes ailleurs sur l'accueil (lignes principales, onglet Trésorerie). */
const SHOWN_ELSEWHERE=new Set([...GESTION_PRIMARY_TOOLS.map(t=>t.action),'open-treasury']);

/**
 * Héros « Point bas » de la trésorerie (style B : grand chiffre ; style A : même donnée en tête).
 * @param {object} f prévisionnel renvoyé par treasuryForecast (low, opening, totals).
 */
export function treasuryHeroModel(f){
  const low=f?.low||null;
  return{
    kicker:low?`Point bas · ${low.label}`:'Point bas',
    amount:low?Number(low.balance)||0:null,
    negative:!!low?.negative
  };
}

/**
 * Trois chiffres repères sous le héros : solde de départ, encaissements, décaissements (signe négatif).
 * @returns {{id:string,label:string,amount:number}[]}
 */
export function treasuryTileModel(f){
  return[
    {id:'opening',label:'Solde de départ',amount:f?.opening??0},
    {id:'income',label:'Encaissements prévus',amount:f?.totals?.income??0},
    {id:'expense',label:'Décaissements prévus',amount:-(f?.totals?.expense??0)}
  ];
}

/**
 * Accueil Gestion : alertes d'abord (point bas négatif, entrées de stock sans prix), puis les outils.
 * Les outils non principaux sont comptés et listés dans une seule ligne repliée.
 * @param {{lowPoint?:object|null, stockWithoutPrice?:number, tools?:string[], otherAppsCount?:number}} input
 */
export function gestionHomeModel({lowPoint=null,stockWithoutPrice=0,tools=[],otherAppsCount=0}={}){
  const alerts=[];
  if(lowPoint?.negative)alerts.push({id:'treasury-low',tone:'danger',title:`Point bas : ${eurText(lowPoint.balance)}`,sub:`Fin ${lowPoint.label}, trésorerie négative`,action:'open-treasury'});
  if(stockWithoutPrice>0)alerts.push({id:'stock-price',tone:'warning',title:`${stockWithoutPrice} entrée${stockWithoutPrice>1?'s':''} de stock sans prix`,sub:'Valeur du stock incomplète',action:'open-stock'});
  const others=tools.filter(a=>!SHOWN_ELSEWHERE.has(a));
  return{
    alerts,
    primary:GESTION_PRIMARY_TOOLS.map(t=>({...t})),
    others:{count:others.length,labels:others.map(a=>GESTION_OTHER_LABELS[a]||a),actions:others},
    otherApps:{count:otherAppsCount}
  };
}
