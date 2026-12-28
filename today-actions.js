// Actions du délégué de clics pour l'accueil et la navigation générale : fenêtres, personnalisation, thème, aide,
// démonstration, recherche globale, notifications, assistant et compte (n° 147, sorties d'app.js sans changement
// de comportement). Enregistrées par app.js dans actions.js.
import {ctx} from './app-context.js';
import {openPersonalization} from './personalization-ui.js';
import {toggledTheme} from './theme.js';
import {recordAdviceDismissal, undoAdviceDismissal} from './learning.js';
import {calendarDue} from './habits.js';
import {templateToWork} from './templates.js';
import {WEATHER_FOLD_KEY} from './home-weather-strip.js';

// 10.49 : résultat « partout » de la recherche (search-deep.js). Couche : carte + feuille Couches, élément mis en
// évidence ; réglage : Paramètres filtrés sur la section. Repli sans data-value si la puce n'existe pas (NDVI…).
function spotlightElement(el) {
  if (!el) return;
  if (el.tagName === 'DETAILS') el.open = true;
  const details = el.closest('details'); if (details) details.open = true;
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView?.({block: 'center', behavior: reduce ? 'auto' : 'smooth'});
  el.classList.add('is-spotlit');
  el.focus?.({preventScroll: true});
  setTimeout(() => el.classList.remove('is-spotlit'), 2600);
}
function goToDeepTarget(goto) {
  const match = /^(layer|settings):(.+)$/.exec(String(goto || '')); if (!match) return; // même format que parseGoto (search-deep.js)
  const target = {kind: match[1], value: match[2]};
  ctx.closeModal();
  if (target.kind === 'layer') {
    ctx.switchView('map');
    ctx.mapLayersUI.open();
    const root = ctx.$('#map-layer-form');
    const el = root?.querySelector(target.value) || root?.querySelector(target.value.replace(/\[data-value="[^"]*"\]$/, ''));
    requestAnimationFrame(() => spotlightElement(el));
    return;
  }
  ctx.settingsUI.open();
  const input = ctx.$('#settings-search');
  if (input) { input.value = target.value; input.dispatchEvent(new Event('input')); }
}

const networkDetailsBody = () => `<div class="notice ${navigator.onLine?'info':'warning'}">${navigator.onLine?'Les fonctions réseau sont disponibles.'
  :'Les données locales restent accessibles et modifiables.'}</div>`;

// Ouverture d'une notification selon le type d'entité visé.
function openNotificationEntity(entity, id) {
  if(entity==='tasks')ctx.openTaskForm(ctx.store.get('tasks',id));
  // Travail de saison (habits.js) : travail groupé prérempli, recalculé à l'ouverture ; rien n'est enregistré seul.
  else if(entity==='habitCalendar'){
    const h=calendarDue(ctx.state()).find(x=>x.id===id),today=ctx.todayIso();
    ctx.openBatchWorkForm(h?.parcelIds||[],h?{type:h.type,date:h.from<today?today:h.from,status:'À faire'}:{});
  }
  else if(entity==='interventions')ctx.openWorkForm(ctx.store.get('interventions',id));
  else if(entity==='materiels')ctx.openEquipmentDetail(id);
  else if(entity==='regulated')ctx.lazy.run('regulatedOps',()=>ctx.regulatedOps().open());
  else if(entity==='duer')ctx.lazy.run('duer',()=>ctx.lazy.get('duer').openDuer());
  else if(entity==='bsv')ctx.lazy.run('bsv',()=>ctx.lazy.get('bsv').openBsv());
  else if(entity==='stockItems')ctx.openStock();
  else if(entity==='grazingSessions')ctx.openGrazingForm(ctx.store.get('grazingSessions',id));
  else if(entity==='observations')ctx.openObservations();
  else if(entity==='weather')ctx.openWeather();
  else if(entity==='sync')ctx.openSync();
  else if(entity==='backup')ctx.lazy.run('backupVault',()=>ctx.backupVaultUI?.open());
  else if(entity==='parcelComments')ctx.lazy.run('parcelComments',()=>ctx.parcelCommentsUI?.openInbox());
  else if(entity==='animals')ctx.lazy.run('herd',()=>ctx.herdUI?.openAnimal(id));
  else if(entity==='parcelles')ctx.openParcel(id);
}

// Ouverture d'un résultat de la recherche globale selon son type.
async function openSearchResult(type, id) {
  if(type==='template'){
    const t=ctx.store.get('templates',id);
    if(t)ctx.openWorkForm(templateToWork(t,ctx.todayIso()));
  }
  else if(type==='parcel')ctx.openParcel(id);
  else if(type==='work')ctx.openWorkForm(ctx.store.get('interventions',id));
  else if(type==='task')ctx.openTaskForm(ctx.store.get('tasks',id));
  else if(type==='equipment'){ctx.openEquipmentDetail(id);}
  else if(type==='client'){ctx.openClientDetail(id);}
  else if(type==='point'){
    const pt=ctx.store.get('points',id);
    if(pt){ctx.switchView('map');ctx.parcelMap.map?.setView([Number(pt.latitude),Number(pt.longitude)],18);}
  }
  else if(type==='observation'){ctx.openObservationForm(ctx.store.get('observations',id));}
  else if(type==='stock'){ctx.openStockForm(ctx.store.get('stockItems',id));}
  else if(type==='document'){await ctx.viewAttachment('documents',id);}
  else if(type==='chantier'){ctx.openChantierDetail(id);}
}

export const todayActions = {
  'close-modal'() { ctx.closeModal(); },
  'personalize'({control}) {
    openPersonalization({preferences:ctx.state().preferences,modal: ctx.modal,closeModal: ctx.closeModal,toast: ctx.toast,
      save:async preferences=>{await ctx.store.setPreferences(preferences);ctx.renderAll();}});
    if (control?.dataset.focus) spotlightElement(document.querySelector(`#personalization-form [name="${control.dataset.focus}"]`)?.closest('label'));
  },
  async 'hide-assistant'() {
    ctx.closeModal();
    await ctx.store.setPreferences({assistantDock:false});
    ctx.toast('Assistant masqué. Réactivez-le dans Personnaliser.','success',{label:'Annuler',run:()=>ctx.store.setPreferences({assistantDock:true})});
  },
  'today-summary-open'({control}) {
    const target=control.dataset.target;
    if(target==='grazing'){
      ctx.parcelFilter='grazing';ctx.switchView('parcels');
      ctx.$$('[data-parcel-filter]').forEach(b=>b.classList.toggle('is-active',b.dataset.parcelFilter==='grazing'));ctx.renderParcels(ctx.state());
    }else{ctx.workTab=target==='overdue'?'overdue':'today';ctx.switchView('work');ctx.renderWork(ctx.state());}
  },
  // Ligne météo de l'accueil : déplie ou replie les prévisions, et s'en souvient sur cet appareil.
  'weather-fold'({control}) {
    const open=control.getAttribute('aria-expanded')!=='true';
    control.setAttribute('aria-expanded',String(open));
    ctx.$('#weather-detail')?.classList.toggle('is-open',open);
    try{localStorage.setItem(WEATHER_FOLD_KEY,open?'1':'0');}catch{/* stockage indisponible : choix oublié à la fermeture */}
  },
  'palette-map'() { ctx.closeModal(); ctx.switchView('map'); },
  'global-search'() { ctx.openGlobalSearch(); },
  async 'getting-started-hide'() { await ctx.gettingStartedUI?.hide(); },
  async 'toggle-theme'() {
    ctx.closeModal();
    const style='terroir'; // 10.49 : style unique Épuré (mises en page Terroir), une ancienne préférence « champ » bascule aussi
    const previous=ctx.state().preferences.theme||'system',next=toggledTheme(previous,ctx.themeUI?.systemDark(),style);
    await ctx.store.setPreferences({theme:next});
    ctx.applyTheme();
    ctx.toast(next==='dark'?'Thème sombre.':'Thème clair.','success',
      {label:'Annuler',run:async()=>{await ctx.store.setPreferences({theme:previous});ctx.applyTheme();}});
  },
  'help-topic'({control}) { ctx.help().openTopic(control.dataset.helpKey||''); },
  async 'open-whats-new'() { await ctx.whatsNewUI?.open(); },
  async 'open-demo'() { await ctx.enterDemo(); },
  async 'exit-demo'() { await ctx.exitDemo(); },
  async 'open-install'() { await ctx.installUI?.open(); },
  // Feuille d'état de la synchronisation si elle est chargée, sinon simple fenêtre d'état.
  'network-details'() {
    if (ctx.syncStatusUI) { ctx.syncStatusUI.openSheet({autoRetry:true}); }
    else { ctx.modal('État de l’application',navigator.onLine?'Connexion disponible':'Hors connexion',networkDetailsBody(),
      `<button class="button secondary" data-action="close-modal">Fermer</button>`,'small'); }
  },
  'sync-sheet'() { if (ctx.syncStatusUI) { ctx.syncStatusUI.openSheet(); } },
  'open-assistant'() { ctx.openAssistant(); },
  'assistant-speak'() { ctx.speakLastAssistant(); },
  async 'assistant-remote-action'({id}) { await ctx.runAssistantRemoteAction(id); },
  async 'open-account'() { await ctx.openAccountTeam(); },
  'open-notifications'() { ctx.openNotifications(); },
  // Conseil jugé « pas utile » : mémorisé (learning.js), masqué pour la campagne au deuxième refus.
  async 'advice-dismiss'({id, control}) {
    const d=control.dataset, advice={rule:d.rule, entity:d.entity, entityId:id, parcelId:d.parcel||''};
    await ctx.store.setPreferences({dismissedAdvice:recordAdviceDismissal(ctx.state(), advice)});
    ctx.openNotifications();
    const undo = async () => {
      await ctx.store.setPreferences({dismissedAdvice:undoAdviceDismissal(ctx.state(), advice)});
      ctx.openNotifications();
    };
    ctx.toast('Noté : ce conseil sera masqué pour la campagne s’il ne vous sert toujours pas.', 'info', {label:'Annuler', run:undo});
  },
  'notification-open'({id, control}) {
    const entity=control.dataset.entity;
    ctx.closeModal();
    openNotificationEntity(entity, id);
  },
  // Fil « À décider » : tâche de commande préremplie (manque d’intrant prévu).
  'create-task-prefill'({control}) {
    let p={};
    try{p=JSON.parse(control.dataset.payload||'{}');}catch{/* charge illisible : formulaire vide */}
    ctx.closeModal();
    ctx.openTaskForm({title:p.title||'',dueDate:p.dueDate||'',note:p.notes||'',status:'À faire',priority:'Normale',parcelId:''});
  },
  'open-privacy'() { ctx.openPrivacy(); },
  'open-pricing'() { ctx.pricingUI?.open(); },
  'voice-assistant'() { ctx.startVoiceAssistant(); },
  'open-settings'() { ctx.settingsUI.open(); },
  'open-help'() { ctx.openHelp(); },
  'open-support'() { ctx.openHelp('support'); }, // phase 3 : bulle Support du centre d’aide
  'open-discovery'() { ctx.openDiscovery(); }, // phase 3 : Découverte
  'choose-activities'() { ctx.lazy.get('onboarding').openActivities(); }, // étape de « Bien démarrer »
  'search-hint'({control}) {
    const input=ctx.$('#global-search-input');
    if(input){input.value=control.dataset.query||'';ctx.renderGlobalSearch(input.value);input.focus();}
  },
  'search-goto'({control}) { goToDeepTarget(control.dataset.goto); },
  async 'global-open'({id, control}) {
    const type=control.dataset.resultType;
    ctx.closeModal();
    await openSearchResult(type, id);
  },
};
