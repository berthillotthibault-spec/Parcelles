// Refonte Travaux publics (A « Terroir épuré + » et B « Plein champ ») : accueil de l'appli et actions propres.
// homeHtml remplace le corps de #app-space (la barre d'onglets reste). La liste complète des chantiers
// (filtres, fiches, engins) reste dans public-works-ui.js, ouverte par l'action « open-public-works ».
import {tpHomeModel,tpHomeDayLabel} from './tp-refonte-home.js';
import {campaignFor} from './utils.js';

const isoToday=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const number=value=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(value??0);

/** Écran « Fin de journée », chargé à la demande (une seule instance par session). */
let dayScreen=null;
async function dayUI(ctx){
  dayScreen??=(await import('./public-works-day-ui.js')).createPublicWorksDayUI({store:ctx.store,state:ctx.state,modal:ctx.modal,closeModal:ctx.closeModal,toast:ctx.toast,onDone:()=>ctx.rerender()});
  return dayScreen;
}

/** Accueil : en-tête, chiffres clés, « Maintenant », chantiers ouverts, « À surveiller », « Tout le reste ». */
export function homeHtml(ctx){if(typeof ctx?.state!=='function')return null;
  const state=ctx.state(),esc=ctx.escapeHtml,today=isoToday(),guard=ctx.store.writeGuard;
  const writable=id=>!guard||guard({entity:'chantiers',action:'update',entityId:id});
  const m=tpHomeModel({chantiers:state.chantiers||[],equipment:state.materiels||[],documents:state.documents||[],today});
  const plural=(count,word)=>`${count} ${word}${count>1?'s':''}`;
  const head=`<header class="tp-head"><div><h1 class="page-title">Travaux publics</h1><p class="lead">Mon exploitation · ${esc(tpHomeDayLabel(today))} · ${esc(campaignFor(today))}</p></div><button class="button secondary tp-search" data-action="open-public-works" aria-label="Rechercher un chantier"><svg class="ui-icon" width="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button></header>`;
  const figures=`<div class="tp-metrics tp-keyfigures"><div><strong>${number(m.totals.hours)}</strong><span>heures réalisées</span></div><div><strong>${number(m.totals.volumeM3)}</strong><span>m³ réalisés</span></div><div><strong>${m.totals.openCount}</strong><span>${plural(m.totals.openCount,'chantier')} ouvert${m.totals.openCount>1?'s':''}</span></div></div>`;
  const now=m.now?(writable(m.now.id)
    ?`<article class="tp-now" aria-labelledby="tp-now-title"><p class="tp-now-kicker"><span aria-hidden="true"></span>Maintenant</p><h3 id="tp-now-title">Saisir la fin de journée</h3><p class="tp-now-sub">${esc([m.now.type,m.now.dayLabel].filter(Boolean).join(' · '))}</p><button class="button primary tp-now-action" data-action="tp-day" data-id="${esc(m.now.id)}">＋ Saisir la fin de journée</button></article>`
    :`<article class="tp-now" aria-labelledby="tp-now-title"><p class="tp-now-kicker"><span aria-hidden="true"></span>Maintenant</p><h3 id="tp-now-title">${esc(m.now.type)}</h3><p class="tp-now-sub">${esc(m.now.subtitle)}</p></article>`):'';
  const row=(item,watch)=>`<button class="menu-row tp-home-row${watch?' is-watch':''}" data-action="tp-project" data-id="${esc(item.id)}"><span aria-hidden="true">${watch?'!':'▥'}</span><span><strong>${esc(item.type)}</strong><small>${esc(item.subtitle)}</small></span><b aria-hidden="true">›</b></button>`;
  const open=m.open.length?`<h3 class="tp-group">Chantiers ouverts · ${m.open.length}</h3><div class="stack-list tp-home-list">${m.open.map(item=>row(item,false)).join('')}</div>`:'<div class="empty-state">Aucun chantier ouvert. Créez un chantier pour commencer le suivi.</div>';
  const watch=m.watch.length?`<h3 class="tp-group tp-group-watch">À surveiller · ${m.watch.length}</h3><div class="stack-list tp-home-list">${m.watch.map(item=>row(item,true)).join('')}</div>`:'';
  const rest=`<h3 class="tp-group">Tout le reste</h3><div class="tp-rest"><button class="menu-row tp-home-row" data-action="open-public-works"><span aria-hidden="true">⚙</span><span><strong>Engins · ${m.rest.equipment}</strong></span><b aria-hidden="true">›</b></button><button class="menu-row tp-home-row" data-action="open-public-works"><span aria-hidden="true">▤</span><span><strong>Documents · ${m.rest.documents}</strong><small>Rattachés aux chantiers, dans leur fiche</small></span><b aria-hidden="true">›</b></button></div>`;
  return `<div class="tp-home tp-refonte">${head}${figures}${now}${open}${watch}${rest}</div>`;
}

/** Actions propres à Travaux publics (appelées seulement si l'action n'est gérée ailleurs). */
export const actions = {
  'tp-project': (el, ctx) => ctx.tpOpenDetail(el.dataset.id),
  'tp-day': async (el, ctx) => {
    try { (await dayUI(ctx)).open(el.dataset.id); }
    catch (error) { ctx.toast(error?.message || 'Écran indisponible hors connexion.', 'error'); }
  },
};
