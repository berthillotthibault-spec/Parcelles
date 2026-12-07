// n° 87 et n° 69 — Écran « Coût réel du matériel » et encart de la fiche matériel.
// Écritures : barème (préférences), coût horaire saisi de l'engin et tarif d'un client, toujours
// après une confirmation explicite. Le barème officiel (cuma-rates.json) remplit seulement les
// catégories sans montant saisi ; les montants de l'utilisateur ne sont jamais écrasés.
import {escapeHtml as e,campaignFor} from './utils.js';
import {validateForm} from './form-chips-ui.js';
import {active} from './farm-memory.js';
import {machineCosts,machineCost,machineRates,validateRates,underuseText,gapTone,hourlyCostPatch,RATE_CATEGORIES,RATES_NOTE,categoryLabel} from './machine-costs.js';
import {CUMA_RATES_URL,officialRatesFor,reconcileRates,resolveDept,revertRates,regionOfDept,REGION_NAMES,validRatesDoc} from './cuma-rates.js';

const n0=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}),n1=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const eur=v=>v===null||v===undefined||!Number.isFinite(v)?'—':`${n0.format(v)} €`;
const shift=(c,n)=>{const y=Number(String(c).slice(0,4))+n;return`${y}/${String(y+1).slice(-2)}`;};
const pct=v=>v===null||v===undefined?'':`${v>0?'+':v<0?'−':''}${n0.format(Math.abs(v))} %`;
const ORIGIN_LABEL={saisi:'saisi dans le barème',exploitation:'département de l’exploitation',adresse:'code postal de l’adresse'};

/** Exemple de millésime du barème : l'année précédant la date injectée. */
export const ratesYearPlaceholder=(now=()=>new Date())=>`ex. ${now().getFullYear()-1}`;

/**
 * officialDoc : () => contenu de cuma-rates.json tenu par auto-update.js (ou null).
 * Sans lui, l'écran lit le fichier servi une fois par session (cache du service worker).
 */
export function createMachineCostsUI({store,modal,toast,refreshEquipment=()=>{},now=()=>new Date(),officialDoc=null}){
  const data=()=>store.snapshot?store.snapshot():store.state;
  const $=s=>document.querySelector(s);
  let current=campaignFor();
  let fetchedDoc=null,lastOfficial=null;

  /** Document des barèmes officiels, ou null si indisponible (hors ligne, fichier absent). */
  async function loadOfficialDoc(){
    const fromRegistry=typeof officialDoc==='function'?officialDoc():null;
    if(validRatesDoc(fromRegistry))return fromRegistry;
    if(!fetchedDoc)fetchedDoc=fetch(CUMA_RATES_URL,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>validRatesDoc(d)?d:null).catch(()=>null).then(d=>{if(!d)fetchedDoc=null;return d;});
    return fetchedDoc;
  }

  /** Département retenu et barème officiel correspondant, à partir des données déjà saisies. */
  function officialContext(doc,rates){
    const ex=data().exploitation||{};
    const found=resolveDept({explicit:rates.dept,departement:ex.departement,addresses:[ex.invoicing?.address,ex.commune]});
    return{found,official:officialRatesFor(doc,found.dept)};
  }

  /** Applique le barème officiel aux catégories non saisies. Renvoie le résultat ; écrit seulement si besoin. */
  async function syncOfficial(doc){
    const rates=machineRates(data());
    const context=officialContext(doc,rates);
    lastOfficial=context.official;
    if(!context.official||store.tabReadOnly)return{...context,changed:false,updated:false};
    const {official}=context,res=reconcileRates(rates.values,official);
    const sameSource=rates.official?.sourceId===official.source.id&&rates.official?.millesime===official.source.millesime;
    if(!res.changed&&sameSource)return{...context,changed:false,updated:false};
    const prefs=data().preferences?.machineRates||{};
    await store.setPreferences({machineRates:{...prefs,values:res.values,official:{sourceId:official.source.id,millesime:official.source.millesime}}});
    if(res.updated)toast(`Barème officiel mis à jour : ${official.source.organisme}, millésime ${official.source.millesime}.`);
    return{...context,changed:true,updated:res.updated};
  }

  function costLines(r){
    return`<div class="preview-summary"><div class="preview-stat"><strong>${r.perHour===null?'—':`${eur(r.perHour)}/h`}</strong><small>coût réel par heure</small></div><div class="preview-stat"><strong>${r.perHa===null?'—':`${eur(r.perHa)}/ha`}</strong><small>coût réel par hectare</small></div><div class="preview-stat"><strong>${n1.format(r.hours)} h</strong><small>${n1.format(r.hectares)} ha travaillés</small></div><div class="preview-stat"><strong>${r.completeness===null?'—':`${r.completeness} %`}</strong><small>travaux avec heures</small></div></div>
<p class="form-note">Campagne ${e(r.campaign)} : amortissement ${eur(r.amortization)} + assurance ${eur(r.insurance)} + entretiens ${eur(r.maintenance)}${r.maintenanceCount?` (${r.maintenanceCount})`:''} + carburant ${eur(r.fuel)}${r.fuelSource?` (${r.fuelSource==='pleins'?'pleins de l’engin':r.fuelSource==='travaux'?'carburant des travaux':'estimé : l/h × heures'})`:''} = <strong>${eur(r.total)}</strong>.${r.missing.length?` Manque : ${e(r.missing.join(', '))}.`:''}${r.estimated?' Le carburant est estimé, pas mesuré.':''}</p>
<div class="mc-compare"><span>Tarif saisi : <strong>${r.entered===null?'—':`${eur(r.entered)}/h`}</strong>${r.gapPct!==null?` <em class="mc-gap ${r.gapPct>0?'is-bad':'is-good'}">réel ${pct(r.gapPct)}</em>`:''}</span><span>Barème « ${e(categoryLabel(r.category))} » : <strong>${r.refValue===null?'non saisi':`${eur(r.refValue)}/${r.refUnit}`}</strong>${r.refGapPct!==null?` <em class="mc-gap ${gapTone(r.refGapPct)}">réel ${pct(r.refGapPct)}</em>`:''}</span>${r.remaining!==null?`<span>Entretien : <strong>${r.remaining<=0?`dépassé de ${n0.format(Math.abs(r.remaining))} h`:`dans ${n0.format(r.remaining)} h`}</strong></span>`:''}</div>
${r.completeness!==null&&r.completeness<80?`<p class="notice warning">Seuls ${r.completeness} % des travaux ont des heures : le coût horaire réel est surestimé.</p>`:''}`;
  }

  function actionsHtml(r){
    const clients=active(data(),'clients');
    const update=r.perHour!==null&&(r.entered===null||Math.abs(r.gapPct)>=1)?`<button type="button" class="button secondary" data-mc="ask-hourly" data-id="${e(r.id)}">Mettre à jour le coût horaire saisi</button>`:'';
    const client=clients.length&&(r.perHour!==null||r.perHa!==null)?`<label class="mc-client">Tarif de prestation d’un client<select data-mc-client="${e(r.id)}"><option value="">Choisir un client…</option>${clients.map(c=>`<option value="${e(c.id)}">${e(c.name||'Client')}</option>`).join('')}</select></label><button type="button" class="button secondary" data-mc="ask-client" data-id="${e(r.id)}">Utiliser comme tarif de prestation</button>`:'';
    return update||client?`<div class="mc-actions" data-mc-box="${e(r.id)}">${update}${client}</div><div class="mc-confirm" data-mc-confirm="${e(r.id)}" hidden></div>`:'';
  }

  /** Encart de la fiche matériel. */
  function equipmentHtml(m){
    const r=machineCost(data(),m,{campaign:campaignFor()});
    if(!r.entries&&r.total===0)return'';
    return`<h3>Coût réel (campagne ${e(r.campaign)})</h3>${costLines(r)}${actionsHtml(r)}${r.underused?`<p class="notice warning">${e(underuseText(r))}</p>`:''}<button type="button" class="button secondary" data-action="open-machine-costs">Comparer tout le matériel</button>`;
  }

  /** Ligne de référence de chaque montant repris du barème officiel : matériel, volume, main-d’œuvre, page. */
  function officialLinesHtml(rates,official){
    if(!official?.hasAmounts)return'';
    const items=RATE_CATEGORIES.filter(c=>rates.values[c.key].origin==='official'&&rates.values[c.key].value!==null).map(c=>{
      const v=rates.values[c.key],ref=official.values?.[c.key]||{};
      const meta=[ref.avecMO===true?'avec main-d’œuvre':ref.avecMO===false?'hors main-d’œuvre':'',ref.carburant===true?'carburant compris':'',ref.page?`p. ${ref.page}`:''].filter(Boolean).join(', ');
      return `<li><strong>${e(c.label)} : ${n1.format(v.value)} €/${v.unit}</strong>${ref.ligne?` — ${e(ref.ligne)}`:''}${meta?` (${e(meta)})`:''}</li>`;
    });
    // Barème exprimé dans une autre unité (ex. presse en €/balle) : affiché tel quel, jamais converti.
    const notes=RATE_CATEGORIES.map(c=>official.values?.[c.key]?.note).filter(Boolean).map(t=>`<li>${e(t)}</li>`);
    const notesHtml=notes.length?`<ul class="mc-sources">${notes.join('')}</ul>`:'';
    return (items.length?`<h4>Ligne de référence des montants officiels</h4><ul class="mc-sources">${items.join('')}</ul>`:'')+notesHtml;
  }

  /** Ce que l'app sait du barème officiel de l'exploitation : département, source, état. */
  function officialHtml({found,official}){
    if(!found.dept)return`<p class="notice info">Département inconnu : indiquez-le ci-dessous (ex. 55) pour retrouver le barème de votre région.</p>`;
    const where=`Département ${e(found.dept)}${found.origin?` (${ORIGIN_LABEL[found.origin]})`:''}${REGION_NAMES[regionOfDept(found.dept)]?`, ${e(REGION_NAMES[regionOfDept(found.dept)])}`:''}`;
    if(!official)return`<p class="notice info">${where} : aucun barème officiel publié pour ce département. Saisie manuelle.</p>`;
    const src=official.source,link=src.url?` <a href="${e(src.url)}" target="_blank" rel="noopener">Ouvrir le document</a>`:'';
    const head=`Barème d’entraide ${e(src.organisme)} ${e(src.millesime)}`;
    const newer=official.newer?`Un barème plus récent (${e(official.newer.organisme)} ${e(official.newer.millesime)}) couvre aussi ce département : ses montants ne sont pas encore intégrés.`:'';
    if(!official.hasAmounts)return`<p class="notice info">${where}. ${head} : identifié. Ses montants ne sont pas encore intégrés à Parcelles : saisie manuelle.${link}</p>${newer?`<p class="notice info">${newer}</p>`:''}`;
    return`<p class="form-note"><strong>${where}</strong>. ${head}.${link} Conditions : ${e(src.conditions)}</p>${newer?`<p class="notice info">${newer}</p>`:''}<p class="form-note">Les catégories sans montant saisi sont remplies automatiquement ; vos montants ne sont jamais modifiés.</p><button type="button" class="button secondary" data-mc="revert-official">Revenir au barème officiel</button>`;
  }

  function ratesForm(rates,context){
    const machines=active(data(),'materiels');
    return`<details class="mc-rates"${RATE_CATEGORIES.every(c=>rates.values[c.key].value===null)||!context.found.dept||context.official?' open':''}><summary>Barème de référence (entraide, CUMA)</summary>
${officialHtml(context)}
<form id="mc-rates-form" class="form-grid"><label>Millésime<input name="year" type="number" min="2000" max="2100" step="1" value="${e(rates.year??'')}" placeholder="${e(ratesYearPlaceholder(now))}"></label><label>Source<input name="source" value="${e(rates.source)}" placeholder="ex. barème BCMA de ma région"></label>
<label>Département<input name="dept" maxlength="3" autocomplete="off" value="${e(rates.dept??'')}" placeholder="${e(context.found.dept??'ex. 55')}"></label>
${RATE_CATEGORIES.map(c=>`<label>${e(c.label)}<span class="mc-rate"><input name="rate_${c.key}" type="number" min="0" max="5000" step="any" inputmode="decimal" value="${e(rates.values[c.key].value??'')}"><select name="unit_${c.key}" aria-label="Unité ${e(c.label)}"><option value="h"${rates.values[c.key].unit==='h'?' selected':''}>€/h</option><option value="ha"${rates.values[c.key].unit==='ha'?' selected':''}>€/ha</option></select></span></label>`).join('')}
<label>Sous-utilisé en dessous de (h/campagne)<input name="underuseHours" type="number" min="1" max="2000" step="1" value="${e(rates.underuseHours)}"></label>
<p class="form-error span-2" id="mc-rates-error" role="alert" hidden></p></form>
${officialLinesHtml(rates,context.official)}
${machines.length?`<h4>Catégorie de chaque engin</h4><div class="stack-list">${machines.map(m=>{const r=machineCost(data(),m,{campaign:current,rates});return`<label class="list-row"><span>${e(m.nom||'Matériel')}</span><select data-mc-assign="${e(m.id)}">${RATE_CATEGORIES.map(c=>`<option value="${c.key}"${c.key===r.category?' selected':''}>${e(c.label)}</option>`).join('')}</select></label>`;}).join('')}</div>`:''}
<p class="form-note">${e(RATES_NOTE)}${rates.updatedAt?` Mis à jour le ${e(new Date(rates.updatedAt).toLocaleDateString('fr-FR'))}.`:''}</p><button type="button" class="button secondary" data-mc="save-rates">Enregistrer le barème</button></details>`;
  }

  async function open({campaign}={}){
    if(campaign)current=campaign;
    const doc=await loadOfficialDoc();
    // Synchro avant l'affichage : une seule ouverture, avec les montants officiels déjà remplis.
    await syncOfficial(doc).catch(()=>null);
    const m=machineCosts(data(),{campaign:current});
    const context={found:officialContext(doc,m.rates).found,official:lastOfficial};
    modal('Coût réel du matériel',`Campagne ${m.campaign} · ${m.rates.year?`barème ${m.rates.year}${m.rates.source?` (${m.rates.source})`:''}`:(context.official?.hasAmounts&&!m.rates.year?`barème officiel ${e(context.official.source.millesime)}`:'barème non renseigné')}`,`
<div class="cm-tabs" role="group" aria-label="Campagne"><button type="button" class="choice-chip" data-mc="campaign" data-campaign="${e(shift(m.campaign,-1))}">← ${e(shift(m.campaign,-1))}</button><button type="button" class="choice-chip is-on" aria-pressed="true">${e(m.campaign)}</button><button type="button" class="choice-chip" data-mc="campaign" data-campaign="${e(shift(m.campaign,1))}">${e(shift(m.campaign,1))} →</button></div>
${m.alerts.length?`<ul class="stock-alerts">${m.alerts.map(r=>`<li class="is-warning">${e(underuseText(r))}</li>`).join('')}</ul>`:''}
<div class="mc-list">${m.rows.length?m.rows.map(r=>`<article class="mc-card"><header><h3>${e(r.name)}</h3><small>${e(categoryLabel(r.category))}${r.reliable?'':' · valeur à consolider'}</small></header>${costLines(r)}${actionsHtml(r)}</article>`).join(''):'<div class="empty-state">Aucun matériel enregistré.</div>'}</div>
${ratesForm(m.rates,context)}
<details class="margin-rules"><summary>Comment ce coût est calculé</summary><ul><li>Coût complet = amortissement annuel + assurance annuelle + entretiens datés de la campagne + carburant.</li><li>Carburant : pleins de l’engin (écran Carburant GNR), sinon carburant saisi dans les travaux, sinon consommation l/h × heures × prix moyen (estimé).</li><li>Heures et hectares : travaux terminés liés à l’engin et réalisations TP de la campagne. Un travail sans heures fait monter le €/h : regardez le taux de complétude.</li><li>Le barème vient de votre saisie ou, à défaut, du barème officiel publié pour votre département (source et millésime affichés).</li></ul></details>`,
    '<button type="button" class="button primary" data-action="close-modal">Fermer</button>','page',{back:'Matériel'});
  }

  const row=id=>{const m=store.get('materiels',id);return m?machineCost(data(),m,{campaign:document.querySelector('.mc-list')?current:campaignFor()}):null;};
  const confirmBox=(id,html)=>{const box=document.querySelector(`[data-mc-confirm="${CSS.escape(id)}"]`);if(box){box.innerHTML=html;box.hidden=false;}};
  const after=id=>{if(document.querySelector('.mc-list'))open();else refreshEquipment(id);};

  async function action(kind,c){
    const id=c.dataset.id;
    if(kind==='campaign')return open({campaign:c.dataset.campaign});
    if(kind==='cancel'){const box=c.closest('.mc-confirm');if(box)box.hidden=true;return;}
    if(kind==='ask-hourly'){const r=row(id);if(!r||r.perHour===null)return;return confirmBox(id,`<p>${r.entered===null?`Enregistrer le coût horaire réel (${eur(r.perHour)}/h) dans la fiche ?`:`Mettre à jour le coût horaire saisi (${eur(r.entered)}/h) avec la valeur réelle (${eur(r.perHour)}/h) ?`} Les futurs coûts estimés des travaux l’utiliseront ; les travaux déjà chiffrés ne changent pas.</p><button type="button" class="button secondary" data-mc="cancel">Annuler</button><button type="button" class="button primary" data-mc="confirm-hourly" data-id="${e(id)}">Utiliser ce coût horaire</button>`);}
    if(kind==='confirm-hourly'){const m=store.get('materiels',id),r=row(id);if(!m||!r)return;await store.upsert('materiels',hourlyCostPatch(m,r),{label:`Coût horaire ${m.nom} : ${r.perHour} €/h`});toast('Coût horaire mis à jour.','success');return after(id);}
    if(kind==='ask-client'){const r=row(id),sel=document.querySelector(`[data-mc-client="${CSS.escape(id)}"]`),client=sel?.value?store.get('clients',sel.value):null;if(!r)return;if(!client)return toast('Choisissez d’abord un client.','error');
      const perHa=r.refUnit==='ha'&&r.perHa!==null;const field=perHa?'hectareRate':'hourlyRate',value=perHa?r.perHa:r.perHour;if(value===null)return toast('Coût réel inconnu.','error');
      return confirmBox(id,`<p>Tarif ${perHa?'à l’hectare':'horaire'} de ${e(client.name||'ce client')} : ${client[field]?`${eur(Number(client[field]))} → `:''}${eur(value)}/${perHa?'ha':'h'} ? C’est le coût réel, sans main-d’œuvre ni marge : ajustez-le dans la fiche client si besoin.</p><button type="button" class="button secondary" data-mc="cancel">Annuler</button><button type="button" class="button primary" data-mc="confirm-client" data-id="${e(id)}" data-client="${e(client.id)}" data-field="${field}" data-value="${value}">Mettre à jour le client</button>`);}
    if(kind==='confirm-client'){const client=store.get('clients',c.dataset.client);if(!client)return;await store.upsert('clients',{...client,[c.dataset.field]:Number(c.dataset.value)},{label:`Tarif de ${client.name||'client'} mis à jour`});toast('Tarif du client enregistré.','success');return after(id);}
    if(kind==='revert-official'){
      const doc=await loadOfficialDoc(),rates=machineRates(data()),{official}=officialContext(doc,rates);
      if(!official?.hasAmounts)return toast('Aucun montant officiel à rétablir.','error');
      const prefs=data().preferences?.machineRates||{};
      await store.setPreferences({machineRates:{...prefs,values:revertRates(rates.values,official),official:{sourceId:official.source.id,millesime:official.source.millesime}}});
      toast('Montants du barème officiel rétablis.','success');return open();
    }
    if(kind==='save-rates'){
      const form=$('#mc-rates-form'),err=$('#mc-rates-error');if(!form||!validateForm(form))return;
      const res=validateRates(Object.fromEntries(new FormData(form)));if(res.error){err.textContent=res.error;err.hidden=false;return;}
      // Une valeur identique au barème officiel du département saisi reste « officielle » (elle suivra les millésimes) ; toute autre est « saisie ».
      const official=officialContext(await loadOfficialDoc(),{dept:res.value.dept}).official;
      const values={};for(const [key,v] of Object.entries(res.value.values)){const off=official?.values?.[key];const same=off&&off.value!==null&&v.value===off.value&&v.unit===off.unit;values[key]=v.value===null?{...v,origin:null,sourceId:null,millesime:null}:same?{...v,origin:'official',sourceId:official.source.id,millesime:official.source.millesime}:{...v,origin:'user',sourceId:null,millesime:null};}
      const assign={...machineRates(data()).assign};document.querySelectorAll('[data-mc-assign]').forEach(s=>{assign[s.dataset.mcAssign]=s.value;});
      const officialPref=official?{sourceId:official.source.id,millesime:official.source.millesime}:null;
      await store.setPreferences({machineRates:{...res.value,values,official:officialPref,assign,updatedAt:Date.now()}});toast('Barème enregistré.','success');return open();
    }
  }
  document.addEventListener('click',ev=>{const c=ev.target.closest('[data-mc]');if(!c||c.disabled)return;c.disabled=true;action(c.dataset.mc,c).catch(err=>toast(err.message,'error')).finally(()=>{c.disabled=false;});});
  return{open,equipmentHtml,syncOfficial:()=>loadOfficialDoc().then(doc=>syncOfficial(doc))};
}
