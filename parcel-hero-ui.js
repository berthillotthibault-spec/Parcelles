// n° 29 - Silhouette de parcelle dans la liste et en-tête « héros » de la fiche.
import {cachedSilhouette,silhouetteView,rotationFrieze} from './parcel-silhouette.js';
import {escapeHtml as e,campaignFor} from './utils.js';

export function createParcelHeroUI({cultureColor}){
  // Avatar de ligne : silhouette réelle colorée par la culture, initiales à défaut de contour.
  function avatar(p,initials){
    const color=cultureColor(p.culture),d=cachedSilhouette(p,44);
    if(!d)return `<span class="crop-dot" style="background:${color}" aria-hidden="true">${e(initials)}</span>`;
    return `<span class="crop-dot has-shape" style="--shape:${color}" aria-hidden="true"><svg viewBox="0 0 44 44" width="44" height="44" focusable="false"><path d="${d}"/></svg></span>`;
  }
  // En-tête de fiche : la parcelle en grand (parcel-photo-ui.js y pose la photo), puis le titre et le sous-titre existants.
  function mount(hero,p,data,{rotation=true}={}){
    if(!hero||!p)return;
    const v=silhouetteView(p.geometry),d=v?.d;let shape=hero.querySelector('.hero-shape');
    if(d){if(!shape){shape=document.createElement('div');shape.className='hero-shape';hero.prepend(shape);}
    // Même contour qu'au rendu précédent : la photo déjà posée reste en place.
    if(shape.dataset.shape!==p.id+d){shape.dataset.shape=p.id+d;delete shape.dataset.photo;shape.className='hero-shape';shape.innerHTML=`<svg viewBox="0 0 ${v.width} ${v.height}" focusable="false" aria-hidden="true"><path d="${d}"/></svg>`;}}
    else shape?.remove();
    hero.classList.toggle('has-shape',Boolean(d));
    if(!rotation){hero.querySelector('.hero-rotation')?.remove();return;}
    const frieze=rotationFrieze(p,(data?.rotations||[]),campaignFor(),3);
    let row=hero.querySelector('.hero-rotation');if(!row){row=document.createElement('ol');row.className='hero-rotation';row.setAttribute('aria-label','Rotation sur trois campagnes');hero.append(row);}
    row.innerHTML=frieze.map(c=>`<li class="${c.current?'is-current':''}${c.culture?'':' is-empty'}" style="--rot:${c.culture?cultureColor(c.culture):'transparent'}"><small>${e(c.campaignId)}</small><strong title="${e(c.culture||'Non renseignée')}">${e(c.culture||'—')}</strong></li>`).join('');
  }
  // Frise de rotation seule : la fiche la place dans le groupe « Mémoire et pilotage » (n° 58).
  function friezeHtml(p,data){
    return `<ol class="hero-rotation" aria-label="Rotation sur trois campagnes">${rotationFrieze(p,(data?.rotations||[]),campaignFor(),3).map(c=>`<li class="${c.current?'is-current':''}${c.culture?'':' is-empty'}" style="--rot:${c.culture?cultureColor(c.culture):'transparent'}"><small>${e(c.campaignId)}</small><strong title="${e(c.culture||'Non renseignée')}">${e(c.culture||'—')}</strong></li>`).join('')}</ol>`;
  }
  return{avatar,mount,friezeHtml};
}
