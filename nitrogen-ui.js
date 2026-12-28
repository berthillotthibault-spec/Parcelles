// n° 63 — Plus › Azote : PPF par parcelle, cahier d’enregistrement, alertes et PDF.
import {campaignFor,escapeHtml,formatNumber,localDate,normalize,localIso} from './utils.js';
import {validateForm} from './form-chips-ui.js';
import {flowPdf,pdfFile,sharePdf} from './pdf-lite.js';
import {
  FERTILIZER_LIBRARY,FERTILIZER_TYPES,NITROGEN_DISCLAIMER,NITROGEN_REFERENCES,SEASON_LABELS,
  nitrogenOverview,nitrogenReferences,normalizeComposition,num,parcelPlan,planPdfBlocks,registerPdfBlocks,rotationFor,zvParcelNote,zvStaleWarning
} from './nitrogen.js';
import {figuresHtml,foldHtml,indicativeHtml} from './result-first.js';

const e=escapeHtml;
const n0=v=>v===null||v===undefined?'—':formatNumber(v);
const shift=(campaign,delta)=>{const y=Number(String(campaign).slice(0,4))+delta;return`${y}/${String(y+1).slice(-2)}`;};

// A5 : zvAuto facultatif (parcelId => détection Sandre de zv-detect.js) ; absent, l’écran reste comme avant.
export function createNitrogenUI({store,modal,toast,bindChipChoices,zvAuto}){
  const $=selector=>document.querySelector(selector);
  const auto=id=>{try{return typeof zvAuto==='function'?zvAuto(id)||null:null;}catch{return null;}};
  const zvOpt=typeof zvAuto==='function'?auto:undefined;
  const today=()=>localIso();
  let campaign=campaignFor();

  function gaugeBar(p){
    const g=p.gauge,pct=g.ratio===null?0:Math.min(100,Math.round(g.ratio*100/1.5));
    return`<div class="nz-gauge is-${g.status}" role="img" aria-label="${e(g.label)}"><span style="width:${pct}%"></span><i style="left:${Math.round(100/1.5)}%" aria-hidden="true"></i></div><small class="nz-gauge-label">${e(g.label)}</small>`;
  }
  function planCard(p){
    const terms=p.ref?`${normalize(p.ref.label)===normalize(p.culture)?'':`${e(p.ref.label)} · `}objectif ${p.objective?`${formatNumber(p.objective.value)} ${e(p.ref.unit)} (${e(p.objective.method)}${p.objective.count?`, ${p.objective.count} campagne${p.objective.count>1?'s':''}`:''})`:'—'}`:p.culture?'Culture sans référence : à compléter dans les références':'Culture non renseignée';
    return`<li class="nz-card${p.complete?'':' is-incomplete'}" data-parcel="${e(p.parcel.id)}">
      <div class="nz-card-head"><strong>${e(p.parcel.nom)}</strong>${p.zone?'<span class="nz-tag">Zone vulnérable</span>':''}</div>
      <p class="nz-card-sub">${e(p.culture||'—')} · ${terms}</p>
      <dl class="nz-terms">
        <div><dt>Besoin</dt><dd>${n0(p.besoin)}</dd></div><div><dt>Reliquat</dt><dd>${n0(p.rsh)}</dd></div><div><dt>Sol</dt><dd>${n0(p.mh)}</dd></div>
        <div><dt>Précédent</dt><dd>${n0(p.precedent.effect)}</dd></div><div><dt>Couvert</dt><dd>${n0(p.cover.effect)}</dd></div><div class="is-dose"><dt>Dose X</dt><dd>${p.dose===null?'—':`${formatNumber(p.dose)} kg N/ha`}</dd></div>
      </dl>
      ${gaugeBar(p)}
      ${p.missing.length?`<p class="nz-missing">À compléter : ${e(p.missing.join(', '))}</p>`:''}
      <button class="small-button nz-edit" type="button" data-nz="plan" data-id="${e(p.parcel.id)}">${p.rsh===null?'Saisir le reliquat':'Modifier'}</button>
    </li>`;
  }
  function registerRow(r){
    return`<li class="nz-reg-row"><div><strong>${e(localDate(r.date))} · ${e(r.parcel?.nom||'Parcelle inconnue')}</strong><small>${e(r.product||'Produit non renseigné')}${r.fert?` · type ${e(r.fert.type)}`:''} · ${r.dose!==null?`${formatNumber(r.dose)} ${e(r.doseUnit)}`:'dose ?'}${r.quantity!==null?` · ${formatNumber(r.quantity)} au total`:''}${r.missing.length?` · manque : ${e(r.missing.join(', '))}`:''}</small></div><span class="nz-reg-n">${r.nEff===null?'—':`${formatNumber(r.nEff)}`}<small>kg N eff./ha</small></span></li>`;
  }

  function open(options={}){
    if(options.campaign)campaign=options.campaign;
    const o=nitrogenOverview(store.state,{today:today(),campaign,zvAuto:zvOpt});
    const chips=[shift(campaignFor(),-1),campaignFor(),shift(campaignFor(),1)].map(c=>`<button type="button" class="choice-chip${c===campaign?' is-on':''}" data-nz="campaign" data-value="${e(c)}" aria-pressed="${c===campaign}">${e(c)}</button>`).join('');
    const todo=o.plans.filter(p=>p.dose!==null&&p.dose-p.realized>=5),kg=todo.reduce((s,p)=>s+(p.dose-p.realized)*(Number(p.parcel.surfaceHa)||0),0);
    const figures=figuresHtml([
      o.plans.length?{value:kg>0?`${formatNumber(Math.round(kg/10)*10)} kg N`:'Rien',label:kg>0?`à apporter sur ${todo.length} parcelle${todo.length>1?'s':''}`:'de plus à apporter',tone:kg>0?'':'good'}:null,
      {value:`${formatNumber(o.organic.perHa)} kg/ha`,label:`d’azote organique, plafond ${formatNumber(o.organic.cap)}`,tone:o.organic.perHa>o.organic.cap?'bad':'good'},
      {value:String(o.alerts.length),label:o.alerts.length>1?'alertes à traiter':o.alerts.length?'alerte à traiter':'épandage en période interdite',tone:o.alerts.length?'bad':'good'}]);
    const alerts=o.alerts.length?`<h3>Alertes</h3><ul class="nz-alerts" role="list">${o.alerts.map(a=>`<li class="nz-alert">${a.workId?`<button type="button" class="nz-alert-button" data-action="edit-work" data-id="${e(a.workId)}">`:'<div>'}<strong>${e(a.label)}</strong><small>${e(a.note)}</small>${a.workId?'</button>':'</div>'}</li>`).join('')}</ul>`:'';
    const grazed=o.organic.grazing?`<p class="form-note">Azote organique : dont ${formatNumber(o.organic.grazingPerHa)} kg/ha déposés au pâturage (${formatNumber(o.organic.grazing)} kg au total).</p>`:'';
    modal('Azote (PPF)',`Plan de fumure et cahier, méthode du bilan simplifiée, campagne ${campaign}.`,
      `<div class="nitrogen">
        <div class="chip-choices nz-campaigns" role="group" aria-label="Campagne">${chips}</div>
        ${figures}${indicativeHtml(NITROGEN_DISCLAIMER)}${alerts}
        <h3>Plan prévisionnel par parcelle</h3>
        ${o.plans.length?`<ul class="nz-cards" role="list">${o.plans.map(planCard).join('')}</ul>`:'<div class="empty-state">Aucune culture renseignée pour cette campagne : complétez l’assolement.</div>'}
        ${foldHtml(`<h3>Cahier d’enregistrement</h3>
        <p class="form-note">Rempli automatiquement à partir des travaux de fertilisation terminés de la campagne.</p>
        ${o.register.length?`<ul class="nz-register" role="list">${o.register.map(registerRow).join('')}</ul>`:'<div class="empty-state">Aucun apport terminé pour cette campagne.</div>'}`,{hint:`${o.register.length} apport${o.register.length>1?'s':''} enregistré${o.register.length>1?'s':''}`})}${grazed}
        <p class="nz-source">Table de références ${e(o.refs.label)}. Source : ${e(o.refs.source)} <strong>${e(o.refs.verify)}</strong></p>
      </div>`,
      `<button class="button secondary" type="button" data-nz="references">Références</button><button class="button secondary" type="button" data-nz="pdf-register">PDF du cahier</button><button class="button primary" type="button" data-nz="pdf-plan">PDF du PPF</button>`,'large nitrogen-modal');
    bind();
  }

  function bind(){
    for(const b of document.querySelectorAll('[data-nz]'))b.onclick=()=>{
      const k=b.dataset.nz;
      if(k==='campaign')open({campaign:b.dataset.value});
      else if(k==='plan')openPlan(b.dataset.id);
      else if(k==='references')openReferences();
      else if(k==='pdf-plan')pdf('plan');
      else if(k==='pdf-register')pdf('register');
      else if(k==='back')open();
      else if(k==='zv-confirm')confirmZone(b.dataset.id,b.dataset.value==='true');
    };
  }

  async function pdf(kind){
    try{
      const blocks=kind==='plan'?planPdfBlocks(store.state,{today:today(),campaign}):registerPdfBlocks(store.state,{today:today(),campaign});
      const name=`${kind==='plan'?'PPF azote':'Cahier azote'} ${campaign}`;
      const file=pdfFile(flowPdf(blocks,{title:name,footer:`${name} · document indicatif`}),name);
      const result=await sharePdf(file,{title:name});
      if(result!=='cancelled')toast(result==='shared'?'PDF partagé.':'PDF téléchargé.','success');
    }catch(error){toast(`PDF impossible : ${error.message}`,'error');}
  }

  const back='<button class="button secondary" type="button" data-nz="back">Retour</button>';

  function openPlan(parcelId){
    const parcel=store.get('parcelles',parcelId);if(!parcel)return open();
    const plan=parcelPlan(store.state,parcel,campaign,{today:today(),zvAuto:zvOpt}),ppf=plan.rotation?.ppf||{};
    const znHtml=zvNoteHtml(parcel);
    const zone=parcel.zoneVulnerable===true?'true':parcel.zoneVulnerable===false?'false':'';
    const chip=(v,l)=>`<button type="button" class="choice-chip${zone===v?' is-on':''}" data-value="${v}" aria-pressed="${zone===v}">${l}</button>`;
    const hist=plan.history.length?plan.history.map(h=>`${h.campaign} : ${formatNumber(h.value)} (${h.source})`).join(' · '):'aucun rendement enregistré';
    modal(`PPF · ${parcel.nom}`,`${plan.culture||'Culture non renseignée'} · campagne ${campaign}`,
      `<form id="nz-plan-form" class="form-grid" novalidate>
        <label>Reliquat sortie hiver (kg N/ha) *<input name="rsh" type="number" inputmode="decimal" min="0" max="400" step="1" required value="${e(ppf.rsh??'')}"></label>
        <label>Objectif de rendement${plan.ref?` (${e(plan.ref.unit)})`:''}<input name="yieldTarget" type="number" inputmode="decimal" min="0" max="500" step="0.1" placeholder="${plan.objective?e(formatNumber(plan.objective.value)):''}" value="${e(ppf.yieldTarget??'')}"></label>
        <label>Fournitures du sol (kg N/ha)<input name="mh" type="number" inputmode="decimal" min="0" max="300" step="1" placeholder="${e(nitrogenReferences(store.state).mh)}" value="${e(ppf.mh??'')}"></label>
        <div class="field-label span-2"><span>Parcelle en zone vulnérable</span><input type="hidden" name="zoneVulnerable" value="${zone}"><div class="chip-choices" data-chip-target="zoneVulnerable">${chip('true','Oui')}${chip('false','Non')}${chip('',auto(parcel.id)?'Selon la détection':'Comme l’exploitation')}</div></div>${znHtml}
        <p class="form-note span-2">Rendements des 5 dernières campagnes : ${e(hist)}. Laissez l’objectif vide pour la moyenne olympique. Précédent : ${e(plan.precedent.culture||'non renseigné')} (${n0(plan.precedent.effect)} kg N/ha).</p>
        <p class="form-error span-2 hidden" role="alert"></p>
      </form>`,
      `${back}<button class="button primary" id="nz-plan-save">Enregistrer</button>`,'small nitrogen-form-modal');
    const form=$('#nz-plan-form');bindChipChoices?.(form);bind();
    $('#nz-plan-save').onclick=async()=>{
      if(!validateForm(form))return;
      const v=Object.fromEntries(new FormData(form));
      const next={rsh:num(v.rsh),yieldTarget:num(v.yieldTarget),mh:num(v.mh),updatedAt:Date.now()};
      try{
        const rotation=rotationFor(store.state,parcel.id,campaign);
        await store.upsert('rotations',{...(rotation||{parcelId:parcel.id,campaignId:campaign,culture:plan.culture||parcel.culture||''}),ppf:{...(rotation?.ppf||{}),...next}},{label:`PPF ${campaign} : ${parcel.nom}`});
        const zv=v.zoneVulnerable==='true'?true:v.zoneVulnerable==='false'?false:null;
        if((store.get('parcelles',parcel.id)?.zoneVulnerable??null)!==zv)await store.upsert('parcelles',{...store.get('parcelles',parcel.id),zoneVulnerable:zv},{label:`Zone vulnérable : ${parcel.nom}`});
        toast('PPF enregistré.','success');open();
      }catch(error){const err=form.querySelector('.form-error');err.textContent=error.message;err.classList.remove('hidden');}
    };
  }

  // Détection Sandre sous les puces Oui/Non (vide sans détection). Bouton en .button (cible tactile 44 px au moins).
  function zvNoteHtml(parcel){
    const zn=zvParcelNote(parcel,auto(parcel.id),nitrogenReferences(store.state)),yn=v=>v?'en zone':'hors zone';
    return zn?`<div class="form-note span-2 nz-zv-auto"><p>${zn.detected?'Zone vulnérable':'Zone vulnérable :'} ${e(zn.label)}.${zn.diverges?` Votre choix (${yn(zn.explicit)}) diffère de la détection (${yn(zn.detected)}) : il reste appliqué.`:''}</p>${zn.warning?`<p class="nz-missing">${e(zn.warning)}</p>`:''}${zn.confirmed?'':`<button class="button secondary" type="button" data-nz="zv-confirm" data-id="${e(parcel.id)}" data-value="${zn.detected}">Confirmer : ${yn(zn.detected)}</button>`}</div>`:'';
  }

  async function confirmZone(parcelId,value){
    const parcel=store.get('parcelles',parcelId);if(!parcel)return;
    try{
      await store.upsert('parcelles',{...parcel,zoneVulnerable:value},{label:`Zone vulnérable : ${parcel.nom}`});
      toast(`Zone vulnérable confirmée : ${value?'oui':'non'}.`,'success');
      // Mise à jour sur place : les valeurs saisies et non enregistrées de la fiche sont conservées.
      const form=document.querySelector('#nz-plan-form'),note=form?.querySelector('.nz-zv-auto');
      if(!form)return;
      const v=String(value),input=form.querySelector('input[name="zoneVulnerable"]');if(input)input.value=v;
      for(const c of form.querySelectorAll('[data-chip-target="zoneVulnerable"] .choice-chip')){const on=c.dataset.value===v;c.classList.toggle('is-on',on);c.setAttribute('aria-pressed',String(on));}
      if(note)note.outerHTML=zvNoteHtml(store.get('parcelles',parcelId)||{...parcel,zoneVulnerable:value});
      bind();
    }catch(error){const err=document.querySelector('#nz-plan-form .form-error');if(err){err.textContent=error.message;err.classList.remove('hidden');}else toast(error.message,'error');}
  }

  function openReferences(){
    const r=nitrogenReferences(store.state);
    const rows=r.cultures.map(c=>`<tr><th scope="row">${e(c.label)}<small>${e(SEASON_LABELS[c.season])}</small></th><td><label class="nz-cell"><span class="sr-only">Besoin unitaire ${e(c.label)}</span><input name="b:${e(c.key)}" type="number" inputmode="decimal" min="0" max="100" step="0.1" value="${e(c.b)}"></label></td><td><label class="nz-cell"><span class="sr-only">Rendement par défaut ${e(c.label)}</span><input name="y:${e(c.key)}" type="number" inputmode="decimal" min="1" max="500" step="0.1" value="${e(c.yield)}"></label><small>${e(c.unit)}</small></td></tr>`).join('');
    const zvWarn=(store.state.parcelles||[]).filter(p=>!p.deletedAt).map(p=>zvStaleWarning(auto(p.id),r)).find(Boolean)||'';
    const ban=r.banPeriods.map(p=>`<li>${e(p.type)} · ${e(SEASON_LABELS[p.season])} : du ${e(p.from.split('-').reverse().join('/'))} au ${e(p.to.split('-').reverse().join('/'))}</li>`).join('');
    modal('Références azote',`Table ${r.label}`,
      `<form id="nz-ref-form" novalidate>
        <p class="compliance-disclaimer"><strong>À vérifier.</strong> ${e(r.verify)} Source : ${e(r.source)}</p>
        <div class="table-wrap"><table class="nz-ref-table"><thead><tr><th>Culture</th><th>Besoin b (kg N/unité)</th><th>Rendement par défaut</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="form-grid"><label>Fournitures du sol par défaut (kg N/ha)<input name="mh" type="number" inputmode="decimal" min="0" max="300" step="1" value="${e(r.mh)}"></label>
        <label>Plafond d’azote organique (kg N/ha SAU)<input name="organicCap" type="number" inputmode="decimal" min="1" max="400" step="1" value="${e(r.organicCap)}"></label></div>
        <h3>Périodes d’interdiction d’épandage</h3>${zvWarn?`<p class="nz-missing">${e(zvWarn)}</p>`:''}<ul class="nz-ban">${ban}</ul>
        <p class="form-note">${Object.values(FERTILIZER_TYPES).map(e).join(' · ')}.</p>
        <h3>Fertilisants intégrés</h3><ul class="nz-ban">${FERTILIZER_LIBRARY.map(f=>`<li>${e(f.name)} : N ${formatNumber(f.N)} %, P₂O₅ ${formatNumber(f.P2O5)} %, K₂O ${formatNumber(f.K2O)} %, SO₃ ${formatNumber(f.SO3)} % · type ${e(f.type)} · Keq ${formatNumber(f.keq)}</li>`).join('')}</ul>
        <p class="form-note">Pour un autre engrais, renseignez sa composition dans Stock (Modifier › Composition).</p>
        <p class="form-error hidden" role="alert"></p>
      </form>`,
      `${back}<button class="button secondary" type="button" id="nz-ref-reset">Valeurs d’origine</button><button class="button primary" id="nz-ref-save">Enregistrer</button>`,'large nitrogen-form-modal');
    bind();
    const form=$('#nz-ref-form');
    const save=async references=>{await store.setExploitation({azote:{...(store.state.exploitation?.azote||{}),references}});toast('Références azote enregistrées.','success');open();};
    $('#nz-ref-reset').onclick=()=>save({});
    $('#nz-ref-save').onclick=async()=>{
      if(!validateForm(form))return;
      const v=Object.fromEntries(new FormData(form)),cultures={};
      for(const c of NITROGEN_REFERENCES.cultures){
        const b=num(v[`b:${c.key}`]),y=num(v[`y:${c.key}`]),x={};
        if(b!==null&&b!==c.b)x.b=b;if(y!==null&&y!==c.yield)x.yield=y;
        if(Object.keys(x).length)cultures[c.key]=x;
      }
      const mh=num(v.mh),cap=num(v.organicCap),current=store.state.exploitation?.azote?.references||{};
      try{await save({...current,cultures,...(mh!==null&&mh!==NITROGEN_REFERENCES.mh?{mh}:{mh:null}),...(cap!==null&&cap!==NITROGEN_REFERENCES.organicCap?{organicCap:cap}:{organicCap:null})});}
      catch(error){const err=form.querySelector('.form-error');err.textContent=error.message;err.classList.remove('hidden');}
    };
  }

  // Champs facultatifs « Composition » du formulaire de stock (app.js › openStockForm).
  function stockFieldsHtml(item={}){
    const f=normalizeComposition(item.fertilizer)||{};
    const field=(name,label,value,attrs='min="0" max="100" step="0.01"')=>`<label>${label}<input name="fz_${name}" type="number" inputmode="decimal" ${attrs} value="${e(value??'')}"></label>`;
    return`<details class="span-2 nz-stock"${item.fertilizer?' open':''}><summary>Composition (engrais, facultatif)</summary><div class="form-grid">
      ${field('N','N (%)',f.N)}${field('P2O5','P₂O₅ (%)',f.P2O5)}${field('K2O','K₂O (%)',f.K2O)}${field('SO3','SO₃ (%)',f.SO3)}
      <label>Type de fertilisant<select name="fz_type">${Object.entries(FERTILIZER_TYPES).map(([k,l])=>`<option value="${k}"${(f.type||'III')===k?' selected':''}>${e(l)}</option>`).join('')}</select></label>
      ${field('keq','Coefficient d’équivalence (0 à 1)',f.keq,'min="0" max="1" step="0.01"')}
      <p class="form-note span-2">Sert au PPF et au cahier azote. Sans composition, la bibliothèque intégrée (ammonitrate, urée, solution azotée, fumier et lisier bovins) est utilisée d’après le nom.</p>
    </div></details>`;
  }
  function readStockFields(values){
    const raw={};for(const k of Object.keys(values))if(k.startsWith('fz_')){raw[k.slice(3)]=values[k];delete values[k];}
    values.fertilizer=normalizeComposition(raw);
    return values;
  }

  return{open,openPlan,openReferences,stockFieldsHtml,readStockFields};
}
