// n° 22 — Disposition en colonnes d’Aujourd’hui et de Travaux sur grand écran.
// Déplace uniquement des éléments existants du DOM (aucune donnée modifiée) et les remet en place sous 1100 px.
import {columnMode,slotForCard,orderCards,weekAgenda,pendingTasks,miniMapShapes,spreadMarks,WIDE_TWO_COLUMNS,WIDE_THREE_COLUMNS} from './wide-layout.js';
import {dailySituation,localDay} from './home-priorities.js';
import {dayNumbers} from './home-model.js';
import {cultureColor} from './crop-colors.js';
import {animateElement} from './motion.js';
import {escapeHtml,localDate} from './utils.js';

// Colonne principale : l’action, les tâches du jour et leurs raccourcis, pour garder « À faire maintenant » sans défiler.
const TODAY_MAIN_IDS=['next-action','my-tasks-home','today-summary','today-quick-actions','backup-reminder','home-custom-empty'];
// Le récit « Ce matin » et les mémos vocaux passent dans la colonne latérale, juste sous la météo.
const TODAY_SIDE_IDS=['morning-brief','voice-memos-home'];
// Une colonne (10.63.0) : le plan du jour et la prochaine action ouvrent l’accueil, juste sous la ligne météo.
const LEAD_IDS=['home-plan','next-action'];
// Blocs créés après coup par d’autres modules : remis à leur place d’origine au retour en une colonne.
const RESTORE_AFTER=[['my-tasks-home','next-action'],['voice-memos-home','morning-brief']];

export function createWideLayoutUI({doc=globalThis.document,win=globalThis.window}={}){
  if(!doc||!win)return {today(){},work(){},mode:()=>'single'};
  const queries=[WIDE_TWO_COLUMNS,WIDE_THREE_COLUMNS].map(w=>win.matchMedia?.(`(min-width:${w}px)`)).filter(Boolean);
  const mode=()=>columnMode(win.innerWidth||doc.documentElement.clientWidth||0);
  let todayArgs=null,workArgs=null,todaySnapshot=null,originalGrid=null,planKey='',planWidth=0,planDone=null;

  // ---------- Aujourd’hui ----------
  function todayPage(){return doc.querySelector('#view-today .today-page');}
  function snapshot(page){
    if(todaySnapshot)return;
    todaySnapshot=Array.from(page.children);
    originalGrid=todaySnapshot.find(el=>el.classList.contains('today-grid'))||null;
  }
  function cards(){return Array.from(doc.querySelectorAll('#view-today [data-home-card]'));}
  function foldBlocks(){return ['home-watch','home-tiles','home-more'].map(id=>doc.getElementById(id)).filter(Boolean);}
  function restoreToday(page,order){
    const wrap=page.querySelector(':scope > .wide-cols');
    if(!wrap)return;
    for(const el of todaySnapshot)if(el.isConnected)page.append(el);
    // Cartes du repli « Tout le reste » (homeFold) : rendues dans le repli, pas dans la grille.
    const moreBody=doc.querySelector('#home-more .home-more-body');
    if(originalGrid)for(const id of orderCards(cards().map(c=>c.dataset.homeCard),order)){const c=doc.querySelector(`#view-today [data-home-card="${id}"]`);if(c)(c.dataset.homeFold==='more'&&moreBody?moreBody:originalGrid).append(c);}
    // Comme renderToday : bandeau En retard après la météo, carte animaux après « Aujourd’hui » (sinon ils restent en tête de grille).
    if(originalGrid){const w=originalGrid.querySelector(':scope > [data-home-card="weather"]'),t=originalGrid.querySelector(':scope > [data-home-card="today"]'),late=doc.getElementById('home-late'),herd=doc.getElementById('home-animals');if(late&&w)w.after(late);if(herd&&t)t.after(herd);}
    // Éléments ajoutés par d’autres modules pendant l’affichage en colonnes (ex. signaux satellite) : remis avant le bilan.
    const review=doc.getElementById('day-review');
    for(const el of Array.from(wrap.querySelectorAll(':scope > div > *')))if(!el.classList.contains('wide-minimap')){if(review&&page.contains(review))review.before(el);else page.append(el);}
    wrap.remove();
    // Blocs « À surveiller », tuiles et repli : remis juste après la grille, masqués en grand écran, réaffichés ici.
    let anchor=originalGrid;
    for(const el of foldBlocks()){if(anchor&&page.contains(anchor)&&anchor.nextElementSibling!==el)anchor.after(el);anchor=el;if(el.dataset.wideHidden){el.hidden=false;delete el.dataset.wideHidden;}}
    for(const [id,anchor] of RESTORE_AFTER){const el=doc.getElementById(id),ref=doc.getElementById(anchor);if(el&&ref&&page.contains(ref))ref.after(el);}
    page.classList.remove('is-wide','is-wide-three');
  }
  function applyToday(){
    const page=todayPage();if(!page||!todayArgs)return;
    snapshot(page);
    const m=mode(),order=todayArgs.order||[];
    if(m==='single'){restoreToday(page,order);renderDayPlan(todayArgs.data);placeLead();return;}
    let wrap=page.querySelector(':scope > .wide-cols');
    if(!wrap){
      wrap=doc.createElement('div');wrap.className='wide-cols';
      wrap.innerHTML='<div class="wide-main"></div><div class="wide-side today-grid" role="complementary" aria-label="En un coup d’œil"></div><div class="wide-extra today-grid" role="complementary" aria-label="Activité"></div>';
      const welcome=page.querySelector(':scope > #getting-started')||page.querySelector(':scope > .today-welcome'); // n° 119 : la carte « Bien démarrer » reste en tête
      if(welcome)welcome.after(wrap);else page.prepend(wrap);
    }
    page.classList.add('is-wide');page.classList.toggle('is-wide-three',m==='three');
    // Grand écran : pas de repli ni de tuiles, les cartes occupent les colonnes.
    for(const el of foldBlocks()){if(!el.hidden){el.hidden=true;el.dataset.wideHidden='1';}}
    const main=wrap.querySelector('.wide-main'),side=wrap.querySelector('.wide-side'),extra=wrap.querySelector('.wide-extra');
    for(const id of TODAY_MAIN_IDS){const el=doc.getElementById(id);if(el)main.append(el);}
    if(originalGrid)main.append(originalGrid);
    let mini=side.querySelector('.wide-minimap');
    if(!mini){mini=doc.createElement('article');mini.className='panel wide-minimap';}
    side.prepend(mini);
    renderMiniMap(mini,todayArgs.data);
    for(const id of orderCards(cards().map(c=>c.dataset.homeCard),order)){
      const c=doc.querySelector(`#view-today [data-home-card="${id}"]`);if(!c)continue;
      const slot=slotForCard(id,m);
      (slot==='side'?side:slot==='extra'?extra:originalGrid||main).append(c);
    }
    const sideAnchor=side.querySelector(':scope > [data-home-card="weather"]')||mini;
    let after=sideAnchor;
    for(const id of TODAY_SIDE_IDS){const el=doc.getElementById(id);if(el){after.after(el);after=el;}}
    const sat=doc.getElementById('satellite-today');if(sat)side.append(sat);
    const review=doc.getElementById('day-review');if(review)side.append(review);
    extra.hidden=m!=='three';
  }
  // Après la météo si elle ouvre l’accueil (réglage par défaut), sinon tout en haut : l’ordre choisi dans « Personnaliser » est gardé.
  function placeLead(){
    const lead=LEAD_IDS.map(id=>doc.getElementById(id)).filter(Boolean);if(!originalGrid||!lead.length)return;
    const first=cards().find(c=>c.parentElement===originalGrid&&!c.classList.contains('hidden'));
    if(first?.dataset.homeCard==='weather')first.after(...lead);else originalGrid.prepend(...lead);
  }
  // Parcelles du jour : à faire (numérotées dans l’ordre de la liste), puis faites.
  function dayParcels(data){
    const cockpit=todayArgs?.cockpit||dailySituation(data||{},localDay()),parcels=(data?.parcelles||[]).filter(p=>!p.deletedAt),byId=new Map(parcels.map(p=>[p.id,p]));
    const numbers=dayNumbers(cockpit.actions,id=>Boolean(byId.get(id)?.geometry));
    const todo=new Set(cockpit.actions.map(e=>e.item?.parcelId).filter(id=>byId.has(id))),done=new Set(cockpit.done.map(item=>item?.parcelId).filter(id=>byId.has(id)&&!todo.has(id)));
    return {parcels,byId,numbers,todo,done};
  }
  // Parcelle du jour : teinte de sa culture, pâle si elle est à faire, pleine si elle est faite.
  const tint=(s,byId,done)=>s.focus?` class="${done.has(s.id)?'plan-done':'plan-todo'}" data-plan="${escapeHtml(s.id)}" style="--crop:${cultureColor(byId.get(s.id)?.culture)}"`:'';
  const marksHtml=({shapes,width,height},numbers)=>spreadMarks(shapes.filter(s=>numbers.has(s.id)).map(s=>({id:s.id,x:s.x,y:s.y})),{width,height})
    .map(m=>`<g class="home-plan-mark" aria-hidden="true"><circle cx="${m.x}" cy="${m.y}" r="11"/><text x="${m.x}" y="${m.y}" dy=".36em">${numbers.get(m.id)}</text></g>`).join('');
  // Plan du jour : les parcelles à faire à la teinte de leur culture, avec leur numéro ; une parcelle faite est pleine.
  function renderDayPlan(data){
    const root=doc.getElementById('home-plan');if(!root)return;
    const {parcels,byId,numbers,done}=dayParcels(data),focus=[...numbers.keys(),...[...done].filter(id=>byId.get(id).geometry)];
    const box=root.parentElement?.clientWidth||0,width=Math.min(Math.max(box||win.innerWidth-40,240),760),height=width>520?180:132;
    const key=[localDay(),width,focus.map(id=>`${id}:${numbers.get(id)||'x'}`),parcels.map(p=>`${p.id}${p.version||0}${p.archived?'a':''}`)].join('|');
    if(key===planKey)return;
    planKey=key;planWidth=width;
    const plan=focus.length?miniMapShapes(parcels,focus,{width,height,pad:14,frame:true}):null;
    root.hidden=!plan?.focusCount;
    if(root.hidden){root.innerHTML='';return;}
    const name=id=>byId.get(id)?.nom||'Parcelle',todo=[...numbers].map(([id,n])=>`${n}, ${name(id)}`),filled=[...done].map(name);
    root.innerHTML=`<button type="button" class="home-plan-open" data-view="map" aria-label="${escapeHtml(`Parcelles du jour${todo.length?`. À faire : ${todo.join(' ; ')}`:''}${filled.length?`. Fait : ${filled.join(', ')}`:''}. Ouvrir la carte`)}"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">`+
      plan.shapes.map(s=>`<path${tint(s,byId,done)} d="${s.d}"/>`).join('')+marksHtml(plan,numbers)+'</svg></button>';
    // Une parcelle qui vient d’être faite se remplit ; les autres rendus ne bougent pas.
    for(const path of planDone?root.querySelectorAll('.plan-done'):[])if(!planDone.has(path.dataset.plan))animateElement(path,[{fillOpacity:.3},{fillOpacity:1}],{duration:420});
    planDone=new Set(done);
  }
  function renderMiniMap(root,data){
    const {parcels,byId,numbers,todo,done}=dayParcels(data),focus=[...new Set([...numbers.keys(),...todo,...done])];
    const shapes=miniMapShapes(parcels,focus,{width:300,height:190});
    const names=new Map(parcels.map(p=>[p.id,p.nom||'Parcelle']));
    const list=focus.filter(id=>names.has(id)).slice(0,5);
    const n=list.length;
    root.hidden=!shapes&&!n;
    if(root.hidden){root.innerHTML='';return;}
    root.innerHTML=`<div class="panel-heading"><h2>Parcelles du jour</h2><button class="text-button" data-view="map">Carte</button></div>`+
      (shapes?`<svg class="wide-minimap-svg" viewBox="0 0 ${shapes.width} ${shapes.height}" role="img" aria-label="${n?`${n} parcelle${n>1?'s':''} concernée${n>1?'s':''} aujourd’hui, en surbrillance sur le plan de l’exploitation`:'Plan de l’exploitation'}">${shapes.shapes.map(s=>`<path${tint(s,byId,done)} d="${s.d}"${s.focus?` data-action="parcel-on-map" data-id="${escapeHtml(s.id)}"`:''}><title>${escapeHtml(s.nom)}</title></path>`).join('')}${marksHtml(shapes,numbers)}</svg>`:'')+
      (n?`<div class="wide-minimap-list">${list.map(id=>`<button class="wide-chip" data-action="parcel-on-map" data-id="${escapeHtml(id)}"><span class="wide-dot${numbers.has(id)?' is-num':''}" aria-hidden="true">${numbers.get(id)||''}</span>${escapeHtml(names.get(id))}</button>`).join('')}</div>`:'<p class="wide-note">Aucune parcelle concernée aujourd’hui.</p>');
  }

  // ---------- Travaux ----------
  function applyWork(){
    const list=doc.getElementById('work-list');if(!list||!workArgs)return;
    const m=mode();let split=list.closest('.wide-work');
    if(m==='single'){
      if(split){split.before(list);split.remove();}
      return;
    }
    if(!split){
      split=doc.createElement('div');split.className='wide-work';
      list.before(split);split.append(list);
      const aside=doc.createElement('aside');aside.className='wide-work-side';aside.setAttribute('aria-label','Semaine et tâches');split.append(aside);
    }
    renderWorkSide(split.querySelector('.wide-work-side'),workArgs.data);
  }
  function renderWorkSide(root,data){
    const today=localDay(),week=weekAgenda(data||{},today),tasks=pendingTasks(data||{},6);
    const parcels=new Map((data?.parcelles||[]).filter(p=>!p.deletedAt).map(p=>[p.id,p.nom||'Parcelle']));
    const dayName=iso=>{const x=new Date(iso+'T12:00:00');return {wd:x.toLocaleDateString('fr-FR',{weekday:'short'}).replace('.',''),d:x.getDate()};};
    const weekRows=week.days.map(day=>{const {wd,d}=dayName(day.date),shown=day.items.slice(0,3),more=day.items.length-shown.length;
      return `<li class="wide-day${day.isToday?' is-today':''}"><span class="date-block"><small>${escapeHtml(wd)}</small><b>${d}</b></span><div class="wide-day-items">${shown.length?shown.map(it=>`<button class="wide-item" data-action="${it.kind==='work'?'edit-work':'edit-task'}" data-id="${escapeHtml(it.id)}"><strong>${it.startTime?`${escapeHtml(it.startTime)} · `:''}${escapeHtml(it.title)}</strong>${it.parcelId&&parcels.has(it.parcelId)?`<small>${escapeHtml(parcels.get(it.parcelId))}</small>`:it.kind==='task'?'<small>Tâche</small>':''}</button>`).join('')+(more>0?`<button class="wide-more" data-action="open-calendar">+ ${more} autre${more>1?'s':''}</button>`:''):'<span class="wide-empty">Rien de prévu</span>'}</div></li>`;}).join('');
    const late=week.overdue?`<p class="wide-late">${week.overdue} élément${week.overdue>1?'s':''} en retard.</p>`:'';
    const taskRows=tasks.items.length?tasks.items.map(t=>{const due=String(t.dueDate||'').slice(0,10);const when=due?(due<today?'En retard':due===today?'Aujourd’hui':localDate(due)):'Sans échéance';
      return `<li class="wide-task"><button class="row-check" data-action="finish-task" data-id="${escapeHtml(t.id)}" aria-label="Marquer « ${escapeHtml(t.title||'Tâche')} » comme terminée"></button><button class="wide-item" data-action="edit-task" data-id="${escapeHtml(t.id)}"><strong>${escapeHtml(t.title||'Tâche')}</strong><small class="${due&&due<today?'is-late':''}">${t.parcelId&&parcels.has(t.parcelId)?`${escapeHtml(parcels.get(t.parcelId))} · `:''}${escapeHtml(when)}</small></button></li>`;}).join(''):'<li class="wide-empty-row">Aucune tâche à faire.</li>';
    root.innerHTML=`<section class="wide-panel"><div class="panel-heading"><h2>Cette semaine</h2><button class="text-button" data-action="open-calendar">Calendrier</button></div>${late}<ol class="wide-week">${weekRows}</ol></section>`+
      `<section class="wide-panel"><div class="panel-heading"><h2>Tâches à faire${tasks.total?` <span class="wide-count">${tasks.total}</span>`:''}</h2><button class="text-button" data-action="open-tasks">Tout voir</button></div><ul class="wide-tasks">${taskRows}</ul></section>`;
  }

  const onChange=()=>{applyToday();applyWork();};
  // Rotation du téléphone ou de la tablette sans changer de colonne : le plan est redessiné à la nouvelle largeur.
  win.addEventListener?.('resize',()=>{if(mode()==='single'&&todayArgs&&planWidth&&doc.getElementById('home-plan')?.parentElement?.clientWidth)renderDayPlan(todayArgs.data);});
  for(const q of queries){if(q.addEventListener)q.addEventListener('change',onChange);else q.addListener?.(onChange);}
  return {
    today(data,order,cockpit=null){todayArgs={data,order,cockpit};applyToday();},
    work(data){workArgs={data};applyWork();},
    mode
  };
}
