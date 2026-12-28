// Plus › Automatisations : liste des règles et formulaire chargés à l’ouverture (allègement d’app.js, palier 1).
// Le moteur (runAutomationCycle, executeAutomationActions) reste dans app.js.
import {escapeHtml, localDateTime} from './utils.js';
import {icon as uiIcon} from './ui.js';
import {validateForm} from './form-chips-ui.js';
import {explainButton} from './margin-ui.js'; // n° 110
import {AUTOMATION_ACTIONS, AUTOMATION_FIELDS, AUTOMATION_KINDS, AUTOMATION_OPERATORS, AUTOMATION_TARGETS, AUTOMATION_TRIGGERS, automationActions, automationRuleLabel, automationRuleSummary, automationTemplates, evaluateAutomationRules} from './automations.js';
import {GESTURE_PREF, GESTURE_WINDOW_PREF, GESTURE_WINDOWS, detectGestures, dismissGesture, gestureReason, gestureRule, gestureWindowDays}
  from './gesture-rules.js'; // idée 4

export function createAutomationsUI({state, store, active, modal, toast, weather = () => null, doc = globalThis.document} = {}) {
  const $ = selector => doc.querySelector(selector), $$ = selector => [...doc.querySelectorAll(selector)];
  function automationFieldOptions(target,current=''){
    const fields=AUTOMATION_FIELDS[target]||[];
    return `<option value="">— Aucune —</option>${fields.map(([value,label])=>`<option value="${value}" ${current===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}`;
  }

  function openAutomationRuleForm(rule=null){
    const r=rule||{name:'',kind:'custom',target:'tasks',trigger:'interval',triggerEntity:'tasks',matchMode:'all',conditions:[],actions:[{type:'notify'}],cooldownHours:6,maxMatches:25,enabled:true};
    const conditions=[...(r.conditions||[])];while(conditions.length<3)conditions.push({field:'',operator:'eq',value:''});
    const actions=automationActions(r),has=type=>actions.some(a=>a.type===type),taskAction=actions.find(a=>a.type==='create_task')||{};
    const targetOptions=Object.entries(AUTOMATION_TARGETS).map(([value,meta])=>`<option value="${value}" ${r.target===value?'selected':''}>${escapeHtml(meta.label)}</option>`).join('');
    const triggerOptions=Object.entries(AUTOMATION_TRIGGERS).map(([value,meta])=>`<option value="${value}" ${r.trigger===value?'selected':''}>${escapeHtml(meta.label)}</option>`).join('');
    const operatorOptions=current=>Object.entries(AUTOMATION_OPERATORS).map(([value,label])=>`<option value="${value}" ${current===value?'selected':''}>${escapeHtml(label)}</option>`).join('');
    modal(rule?'Modifier l’automatisation':'Nouvelle automatisation','Combinez jusqu’à trois conditions. Les écritures automatiques sont limitées et dédupliquées.',`<form id="automation-rule-form"><div class="form-grid"><label class="span-2">Nom *<input name="name" required data-autofocus value="${escapeHtml(r.name||'')}"></label><label>Cible<select name="target" id="automation-target">${targetOptions}</select></label><label>Déclencheur<select name="trigger">${triggerOptions}</select></label><label>Correspondance<select name="matchMode"><option value="all" ${r.matchMode!=='any'?'selected':''}>Toutes les conditions</option><option value="any" ${r.matchMode==='any'?'selected':''}>Au moins une condition</option></select></label><label>Pause après exécution (h)<input name="cooldownHours" type="number" min="0" max="720" step="0.5" value="${Number(r.cooldownHours??6)}"></label><label>Maximum de correspondances<input name="maxMatches" type="number" min="1" max="200" value="${Number(r.maxMatches??25)}"></label><label class="check-row"><input name="enabled" type="checkbox" ${r.enabled!==false?'checked':''}><span>Règle active</span></label></div><h3>Conditions</h3><div id="automation-conditions" class="stack-list">${conditions.slice(0,3).map((c,i)=>`<div class="form-grid automation-condition-row"><label>Champ<select name="field${i}">${automationFieldOptions(r.target||'tasks',c.field)}</select></label><label>Opérateur<select name="operator${i}">${operatorOptions(c.operator||'eq')}</select></label><label class="span-2">Valeur<input name="value${i}" value="${escapeHtml(c.value??'')}" placeholder="Laissez vide pour les opérateurs de date/vide"></label></div>`).join('')}</div><h3>Actions</h3><div class="stack-list"><label class="check-row"><input type="checkbox" name="actionNotify" ${has('notify')?'checked':''}><span><strong>Notification</strong><small>Notification iPhone ou navigateur si disponible.</small></span></label><label class="check-row"><input type="checkbox" name="actionTask" ${has('create_task')?'checked':''}><span><strong>Créer une tâche</strong><small>Une seule tâche active par règle et élément correspondant.</small></span></label><div class="form-grid"><label class="span-2">Titre de tâche<input name="taskTitle" value="${escapeHtml(taskAction.titleTemplate||'{rule} · {label}')}" placeholder="{rule} · {label}"></label><label>Échéance + jours<input name="taskDueOffset" type="number" min="-30" max="365" value="${Number(taskAction.dueOffsetDays||0)}"></label><label>Priorité<select name="taskPriority">${['Basse','Normale','Haute'].map(v=>`<option ${taskAction.priority===v?'selected':''}>${v}</option>`).join('')}</select></label></div><label class="check-row"><input type="checkbox" name="actionJournal" ${has('journal')?'checked':''}><span><strong>Journal</strong><small>Ajoute une trace lisible dans le journal local.</small></span></label></div></form>`,`<button class="button secondary" data-action="open-automations">Annuler</button>${rule?'<button class="button secondary" id="test-automation-rule">Tester sans agir</button>':''}<button class="button primary" id="save-automation-rule">Enregistrer</button>`,'large');
    const target=$('#automation-target');target.onchange=()=>{$$('#automation-conditions select[name^="field"]').forEach(select=>{const previous=select.value;select.innerHTML=automationFieldOptions(target.value,previous);});};
    const readRule=()=>{const form=$('#automation-rule-form'),v=Object.fromEntries(new FormData(form));const conditions=[];for(let i=0;i<3;i++){if(v[`field${i}`])conditions.push({field:v[`field${i}`],operator:v[`operator${i}`]||'eq',value:v[`value${i}`]??''});}const actions=[];if(form.elements.actionNotify.checked)actions.push({type:'notify'});if(form.elements.actionTask.checked)actions.push({type:'create_task',titleTemplate:v.taskTitle||'{rule} · {label}',dueOffsetDays:Number(v.taskDueOffset||0),priority:v.taskPriority||'Normale'});if(form.elements.actionJournal.checked)actions.push({type:'journal'});if(!actions.length)actions.push({type:'notify'});return{...r,name:v.name.trim(),kind:'custom',target:v.target,trigger:v.trigger,triggerEntity:v.target,matchMode:v.matchMode,conditions,actions,cooldownHours:Number(v.cooldownHours||0),maxMatches:Number(v.maxMatches||25),enabled:form.elements.enabled.checked};};
    $('#save-automation-rule').onclick=async()=>{const form=$('#automation-rule-form');if(!validateForm(form))return;const entity=readRule();await store.upsert('automationRules',entity,{label:`Automatisation enregistrée : ${entity.name}`});openAutomations();toast('Automatisation enregistrée.');};
    $('#test-automation-rule')?.addEventListener('click',async()=>{const candidate=readRule(),tmp={...candidate,id:r.id,enabled:true,lastRunAt:null};const base=state(),snapshot={...base,automationRules:[...(base.automationRules||[])]},index=snapshot.automationRules.findIndex(x=>x.id===r.id);if(index>=0)snapshot.automationRules[index]=tmp;else snapshot.automationRules.push(tmp);const results=evaluateAutomationRules(snapshot,Date.now(),{manual:true,force:true,weather:weather()}).filter(x=>x.rule.id===tmp.id);const matches=results[0]?.matches||[];modal('Test de la règle',`${matches.length} ${(matches.length)>1?'correspondances':'correspondance'}, aucune donnée modifiée.`,matches.length?`<div class="stack-list">${matches.slice(0,30).map(m=>`<div class="list-row"><div><strong>${escapeHtml(m.label||m.message)}</strong><small>${escapeHtml(m.entity)} · ${escapeHtml(m.entityId||'')}</small></div></div>`).join('')}</div>`:'<div class="empty-state">Aucune correspondance actuellement.</div>',`<button class="button primary" data-action="open-automations">Retour</button>`,'large');});
  }

  // Idée 4 : automatisations proposées d’après les gestes répétés (gesture-rules.js). Rien n’est écrit sans confirmation.
  function gestureSection(data){
    // Le délai reste réglable quand il ne donne rien : la section reste visible dès qu'un délai a été choisi.
    const list=detectGestures(data),days=gestureWindowDays(data.preferences),chosen=data.preferences?.[GESTURE_WINDOW_PREF]!==undefined;
    if(!list.length&&!chosen)return'';
    const options=GESTURE_WINDOWS.map(n=>`<option value="${n}" ${n===days?'selected':''}>${n} jours</option>`).join('');
    const picker=`<label class="gesture-window"><span>Délai entre les deux gestes</span><select id="gesture-window">${options}</select></label>`;
    const row=(g,i)=>`<div class="list-row gesture-row"><div><strong>${escapeHtml(`Après « ${g.from} » → tâche « ${g.to} »`)}</strong>`
      +`<small>${escapeHtml(gestureReason(g))}</small></div><div class="gesture-actions">`
      +`<button class="small-button" data-gesture-create="${i}">Créer la règle</button> <button class="small-button" data-gesture-dismiss="${i}">Non merci</button></div></div>`;
    const rows=list.length?list.map(row).join(''):'<p class="muted">Aucune proposition avec ce délai.</p>';
    return `<div class="settings-group gesture-proposals"><h3>Proposées d’après vos habitudes</h3>${picker}<div class="stack-list">${rows}</div></div>`;
  }
  function bindGestures(data){
    const select=$('#gesture-window');
    if(select)select.onchange=async()=>{await store.setPreferences({[GESTURE_WINDOW_PREF]:Number(select.value)});openAutomations();};
    const list=detectGestures(data);if(!list.length)return;
    $$('[data-gesture-create]').forEach(button=>{button.onclick=()=>confirmGesture(list[Number(button.dataset.gestureCreate)]);});
    $$('[data-gesture-dismiss]').forEach(button=>{button.onclick=async()=>{
      const g=list[Number(button.dataset.gestureDismiss)];if(!g)return;
      const before=state().preferences?.[GESTURE_PREF]||[];
      await store.setPreferences({[GESTURE_PREF]:dismissGesture(state().preferences,g.key)});openAutomations();
      toast('Proposition écartée.','success',{label:'Annuler',run:async()=>{await store.setPreferences({[GESTURE_PREF]:before});openAutomations();}});
    };});
  }
  function confirmGesture(g){
    if(!g)return;const rule=gestureRule(g);
    const due=g.dueOffsetDays?`échéance à J+${g.dueOffsetDays}`:'échéance le jour même';
    const what=`Le jour où un travail « ${g.from} » est terminé, une tâche « ${g.to} » est créée sur la même parcelle (${due}).`;
    modal('Créer la règle proposée',gestureReason(g),`<div class="stack-list"><div class="list-row"><div><strong>${escapeHtml(rule.name)}</strong>`
      +`<small>${escapeHtml(`${what} Vous pourrez la modifier, la mettre en pause ou la supprimer.`)}</small></div></div>`
      +`<div class="list-row"><div><small>${escapeHtml(automationRuleSummary(rule))}</small></div></div></div>`,
    '<button class="button secondary" id="gesture-cancel">Annuler</button><button class="button primary" id="gesture-confirm">Créer la règle</button>');
    $('#gesture-cancel').onclick=()=>openAutomations();
    $('#gesture-confirm').onclick=async()=>{
      await store.upsert('automationRules',rule,{label:`Automatisation créée : ${rule.name}`});openAutomations();
      toast('Règle créée.','success',{label:'Annuler',run:async()=>{await store.remove('automationRules',rule.id);openAutomations();}});
    };
  }

  function openAutomations(){
    const data=state(),rules=active('automationRules',data),runs=active('automationRuns',data).sort((a,b)=>Number(b.ranAt||b.createdAt)-Number(a.ranAt||a.createdAt));
    const templates=automationTemplates();
    modal('Automatisations','Règles locales « Si → Alors » : plusieurs conditions, plusieurs actions et déclenchements sur modification. Les créations de tâches sont dédupliquées.',`<div class="preview-summary"><div class="preview-stat"><strong>${rules.filter(r=>r.enabled).length}</strong><small>actives</small></div><div class="preview-stat"><strong>${runs.length}</strong><small>exécutions</small></div><div class="preview-stat"><strong>${state().preferences.automationEnabled!==false?'Activé':'Désactivé'}</strong><small>moteur</small></div></div>${gestureSection(data)}<div class="settings-group"><h3>Mes règles</h3><div class="stack-list">${rules.length?rules.map(r=>`<div class="list-row"><div><strong>${r.enabled?uiIcon('automation',{size:14,className:'ui-icon inline-icon'}):''}${escapeHtml(automationRuleLabel(r))}${explainButton('automation',automationRuleLabel(r),{id:r.id})}</strong><small>${escapeHtml(automationRuleSummary(r))}${r.lastResult?` · dernier résultat ${r.lastResult.count||0}`:''}</small></div><div><button class="small-button" data-action="edit-automation" data-id="${r.id}">Modifier</button> <button class="small-button" data-action="test-automation" data-id="${r.id}">Tester</button> <button class="small-button" data-action="toggle-automation" data-id="${r.id}">${r.enabled?'Pause':'Activer'}</button> <button class="small-button danger" data-action="delete-automation" data-id="${r.id}">Supprimer</button></div></div>`).join(''):'<div class="empty-state">Aucune règle. Créez une règle ou utilisez un modèle.</div>'}</div></div><div class="settings-group"><h3>Modèles</h3><div class="stack-list">${templates.map((t,i)=>`<button class="menu-row" data-action="add-automation-template" data-template="${i}"><span>${uiIcon('plus',{size:19})}</span><span><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(AUTOMATION_KINDS[t.kind]?.description||AUTOMATION_TARGETS[t.target]?.label||'')}</small></span><b>›</b></button>`).join('')}</div></div>${runs.length?`<details class="form-section"><summary>Dernières exécutions</summary><div class="stack-list">${runs.slice(0,20).map(r=>`<div class="list-row"><div><strong>${escapeHtml(r.ruleName||'Automatisation')}</strong><small>${localDateTime(r.ranAt||r.createdAt)} · ${r.count||0} ${(r.count||0)>1?'correspondances':'correspondance'} · ${escapeHtml((r.actions||[]).map(a=>`${AUTOMATION_ACTIONS[a.type]?.label||a.type}${a.count!==undefined?` (${a.count})`:''}`).join(' + ')||r.trigger||'')}</small></div></div>`).join('')}</div></details>`:''}`,`<button class="button secondary" data-action="new-automation">Nouvelle règle</button><button class="button secondary" data-action="toggle-automation-engine">${state().preferences.automationEnabled!==false?'Désactiver le moteur':'Activer le moteur'}</button><button class="button secondary" data-action="run-automations">Exécuter maintenant</button><button class="button secondary" data-action="close-modal">Fermer</button>`,'large');
    bindGestures(data);
  }
  return {open: openAutomations, openRuleForm: openAutomationRuleForm};
}
