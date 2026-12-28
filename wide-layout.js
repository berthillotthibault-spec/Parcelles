// n° 22 — Tableau de bord sur plusieurs colonnes (grand écran).
// Logique pure, en lecture seule : aucun état enregistré, aucun changement de schéma.
import {agendaDate,isPending} from './home-priorities.js';

export const WIDE_TWO_COLUMNS=1100;
export const WIDE_THREE_COLUMNS=1440;

// Disposition selon la largeur de la fenêtre : une, deux ou trois colonnes.
export function columnMode(width){
  const w=Number(width)||0;
  return w>=WIDE_THREE_COLUMNS?'three':w>=WIDE_TWO_COLUMNS?'two':'single';
}

// Colonne d’un bloc de l’accueil. L’ordre choisi dans « Personnaliser » est conservé à l’intérieur de chaque colonne.
const SIDE_CARDS=new Set(['weather','alerts']);
export function slotForCard(id,mode){
  if(mode==='single')return 'main';
  if(id==='recent')return mode==='three'?'extra':'side';
  return SIDE_CARDS.has(id)?'side':'main';
}

// Trie des identifiants de blocs selon l’ordre personnalisé ; les inconnus gardent leur ordre, à la fin.
export function orderCards(ids,order=[]){
  const rank=new Map((order||[]).map((id,i)=>[id,i]));
  return ids.map((id,i)=>({id,i,r:rank.has(id)?rank.get(id):Infinity})).sort((a,b)=>a.r-b.r||a.i-b.i).map(e=>e.id);
}

const isIsoDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''));
export function addDays(iso,n){
  if(!isIsoDay(iso))return '';
  const [y,m,d]=iso.split('-').map(Number),x=new Date(Date.UTC(y,m-1,d+Number(n||0)));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}-${String(x.getUTCDate()).padStart(2,'0')}`;
}

// Les sept prochains jours : travaux et tâches à faire, rangés à leur échéance (workDate des travaux en attente).
export function weekAgenda(data,today,days=7){
  if(!isIsoDay(today))return {days:[],overdue:0,total:0};
  const list=[];for(let i=0;i<days;i++)list.push({date:addDays(today,i),isToday:i===0,items:[]});
  const byDate=new Map(list.map(d=>[d.date,d]));let overdue=0;
  const push=(item,kind)=>{const date=agendaDate(item,kind);if(!date)return;if(date<today){overdue++;return;}byDate.get(date)?.items.push({kind,id:item.id,title:kind==='work'?item.type||'Travail':item.title||'Tâche',parcelId:item.parcelId||'',startTime:item.startTime||'',status:item.status||''});};
  for(const w of data?.interventions||[])if(isPending(w)&&!['Annulé','Annulée'].includes(w.status))push(w,'work');
  for(const t of data?.tasks||[])if(isPending(t,'task'))push(t,'task');
  for(const d of list)d.items.sort((a,b)=>String(a.startTime||'99:99').localeCompare(String(b.startTime||'99:99'))||String(a.title).localeCompare(String(b.title),'fr'));
  return {days:list,overdue,total:list.reduce((s,d)=>s+d.items.length,0)};
}

// Tâches à faire, échéance la plus proche d’abord, sans échéance à la fin.
export function pendingTasks(data,limit=6){
  const tasks=(data?.tasks||[]).filter(t=>isPending(t,'task')).sort((a,b)=>String(agendaDate(a,'task')||'9999').localeCompare(String(agendaDate(b,'task')||'9999'))||String(a.title||'').localeCompare(String(b.title||''),'fr'));
  return {items:tasks.slice(0,limit),total:tasks.length};
}

// Mini-carte SVG : projection équirectangulaire corrigée de la latitude. Retourne null sans géométrie exploitable.
function rings(geometry){
  if(!geometry)return [];
  if(geometry.type==='Polygon')return [geometry.coordinates?.[0]].filter(Boolean);
  if(geometry.type==='MultiPolygon')return (geometry.coordinates||[]).map(poly=>poly?.[0]).filter(Boolean);
  return [];
}
const validPoint=pt=>Array.isArray(pt)&&Number.isFinite(Number(pt[0]))&&Number.isFinite(Number(pt[1]))&&Math.abs(pt[0])<=180&&Math.abs(pt[1])<=90;
const bounds=list=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const e of list)for(const r of e.rings)for(const [x,y] of r){a=Math.min(a,x);c=Math.max(c,x);b=Math.min(b,y);d=Math.max(d,y);}return [a,b,c,d];};
// Cadre d’un axe : les parcelles du jour et leurs voisines, au moins 40 % de l’exploitation, sans en sortir.
const zoomAxis=(a,b,min,max)=>{const want=Math.min(max-min,Math.max((b-a)*1.5,(max-min)*.4)),from=Math.min(Math.max((a+b)/2-want/2,min),max-want);return [from,from+want];};
// Contour en pixels, sans les points à moins d’un demi-pixel du précédent (un contour PAC en compte des centaines).
function outline(ring,px,py){let lx=NaN,ly=NaN;const out=[];for(const [x,y] of ring){const X=px(x),Y=py(y);if(Math.abs(X-lx)<.5&&Math.abs(Y-ly)<.5)continue;out.push([X,Y]);lx=X;ly=Y;}return out;}
/** Plan de l’exploitation ; `frame` : cadré sur les parcelles de focusIds. Chaque forme porte son centre (x, y), pour un repère. */
export function miniMapShapes(parcels,focusIds=[],{width=300,height=200,pad=8,frame=false}={}){
  const focus=new Set(focusIds||[]);
  const items=(parcels||[]).filter(p=>!p?.deletedAt&&!p?.archived).map(p=>({p,rings:rings(p.geometry).map(r=>r.filter(validPoint)).filter(r=>r.length>=3)})).filter(e=>e.rings.length);
  if(!items.length)return null;
  const farm=bounds(items);let [minX,minY,maxX,maxY]=farm;
  const near=frame?items.filter(e=>focus.has(e.p.id)):[];
  if(near.length){const [a,b,c,d]=bounds(near);[minX,maxX]=zoomAxis(a,c,minX,maxX);[minY,maxY]=zoomAxis(b,d,minY,maxY);}
  const k=Math.cos(((minY+maxY)/2)*Math.PI/180)||1,spanX=Math.max((maxX-minX)*k,1e-9),spanY=Math.max(maxY-minY,1e-9);
  const scale=Math.min((width-2*pad)/spanX,(height-2*pad)/spanY);
  // Un axe montre souvent plus que le cadre : l’exploitation s’y centre si elle tient, sinon la vue s’arrête à son bord.
  const slide=(room,from,to,lo,hi)=>{const seen=room/scale,start=hi-lo<=seen?(lo+hi-seen)/2:Math.min(Math.max((from+to-seen)/2,lo),hi-seen);return (from-start)*scale;};
  const offX=pad+slide(width-2*pad,minX*k,maxX*k,farm[0]*k,farm[2]*k),offY=pad+slide(height-2*pad,-maxY,-minY,-farm[3],-farm[1]);
  const px=x=>offX+(x-minX)*k*scale,py=y=>offY+(maxY-y)*scale;
  const shapes=items.map(({p,rings:rs})=>{
    const lines=rs.map(r=>outline(r,px,py)),main=lines.reduce((a,b)=>b.length>a.length?b:a),xs=lines.flat().map(q=>q[0]),ys=lines.flat().map(q=>q[1]);
    const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],[x,y]=centreOf(main);
    return {id:p.id,nom:p.nom||'Parcelle',focus:focus.has(p.id),d:lines.map(l=>'M'+l.map(([X,Y])=>`${X.toFixed(1)} ${Y.toFixed(1)}`).join('L')+'Z').join(''),x,y,box};
  }).filter(s=>s.box[2]>=0&&s.box[3]>=0&&s.box[0]<=width&&s.box[1]<=height).map(({box,...s})=>s);
  // Les parcelles du jour sont dessinées en dernier, au-dessus des autres.
  shapes.sort((a,b)=>Number(a.focus)-Number(b.focus));
  return {width,height,shapes,focusCount:shapes.filter(s=>s.focus).length};
}
// Centre de gravité d’un contour ; moyenne des points s’il est plat.
function centreOf(ring){
  let area=0,x=0,y=0;
  ring.forEach(([ax,ay],i)=>{const [bx,by]=ring[(i+1)%ring.length],c=ax*by-bx*ay;area+=c;x+=(ax+bx)*c;y+=(ay+by)*c;});
  if(Math.abs(area)<1e-6)return [ring.reduce((s,q)=>s+q[0],0)/ring.length,ring.reduce((s,q)=>s+q[1],0)/ring.length];
  return [x/(3*area),y/(3*area)];
}
/** Écarte les repères qui se touchent (parcelles voisines ou minuscules) et les garde dans le cadre. */
export function spreadMarks(marks,{width,height,gap=24,edge=13}={}){
  const out=marks.map(m=>({...m})),keep=(v,max)=>Math.min(Math.max(v,edge),max-edge);
  for(let turn=0;turn<12;turn++){
    let moved=false;
    for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){
      const a=out[i],b=out[j];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d>=gap)continue;
      if(d<.01){dx=1;dy=0;d=1;}
      const push=(gap-Math.min(d,gap))/2+.5;moved=true;
      a.x=keep(a.x-dx/d*push,width);a.y=keep(a.y-dy/d*push,height);b.x=keep(b.x+dx/d*push,width);b.y=keep(b.y+dy/d*push,height);
    }
    if(!moved)break;
  }
  return out.map(m=>({...m,x:Math.round(keep(m.x,width)*10)/10,y:Math.round(keep(m.y,height)*10)/10}));
}

// Bas de l’accueil replié sous « Tout le reste » (une colonne). Au-delà de 1100 px ces blocs retrouvent leur colonne
// et le repli reste masqué : rien n’est replié sur grand écran.
export const FOLD_CARD_IDS=['tasks','calvings','alerts','recent'];
export const foldActive=width=>columnMode(width)==='single';
