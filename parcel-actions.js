// Actions du délégué de clics pour les parcelles : fiche, édition, archivage, favoris, tri et outils
// d'une parcelle (n° 147, sorties d'app.js sans changement de comportement). Enregistrées par app.js.
import {ctx} from './app-context.js';
import {icon} from './ui.js';
import {summarizeParcelGrazing} from './grazing.js';

export const parcelActions = {
  // 10.46 : un état vide de recherche propose toujours une issue (bouton dans l'état vide).
  'clear-parcel-filters'() {
    const search = document.getElementById('parcel-search'); if (search) search.value = '';
    ctx.parcelFilter = 'all'; ctx.legendParcelFilter = null;
    document.querySelectorAll('[data-parcel-filter]').forEach(b => b.classList.toggle('is-active', b.dataset.parcelFilter === 'all'));
    ctx.renderParcels(ctx.state());
  },
  // n° 160 : outils des parcelles regroupés derrière « ··· » (la rangée de tuiles reste sur ordinateur).
  'parcels-tools'() {
    const tools = [
      ['choose-import', 'Importer', 'Fichier PAC, SHP, Excel, GeoJSON', 'entry'],
      ['open-rotations', 'Assolement', 'Cultures, surfaces et rotations', 'production'],
      ['open-grazing', 'Pâturage', 'Animaux actuellement au pré', 'fence'],
      ['open-documents', 'Documents', 'Classement et recherche', 'files']
    ].filter(([action]) => ctx.activities().visible(action));
    const rows = tools.map(([action, title, desc, ico]) => `<button class="menu-row" data-action="${action}"><span>${icon(ico, {size: 19})}</span>`
      + `<span><strong>${title}</strong><small>${desc}</small></span><b aria-hidden="true">›</b></button>`);
    ctx.modal('Outils des parcelles', '', `<div class="menu-list">${rows.join('')}</div>`, '', 'small');
  },
  'new-parcel'() { ctx.openParcelForm(); },
  'parcel-filters'() { ctx.openParcelFilters(); },
  'open-parcel'({id, control}) {
    ctx.closeModal(); ctx.closeFieldMode();
    if (ctx.currentView !== 'parcel') ctx.viewTransitions().shareFromRow(control);
    ctx.openParcel(id);
  },
  'edit-parcel'({id}) { ctx.closeModal(); ctx.openParcelForm(ctx.parcelById(id)); },
  'delete-parcel'({id}) {
    // Un lot encore au pré resterait sur une parcelle supprimée : il faut d'abord le sortir.
    const n = summarizeParcelGrazing(ctx.state().grazingSessions || [], id).total || 0;
    if (n > 0) {
      const who = n > 1 ? `${n} animaux sont` : '1 animal est';
      ctx.toast(`${who} encore au pré sur cette parcelle : sortez-les du pré avant de la placer dans la corbeille.`, 'error',
        {label: 'Pâturage', run: () => { ctx.closeModal(); ctx.openGrazing(); }});
      return;
    }
    ctx.confirmDelete('parcelles', id, 'cette parcelle');
  },
  async 'archive-parcel'({id}) {
    const p = ctx.parcelById(id);
    if (!p) return;
    await ctx.store.upsert('parcelles', {...p, archived: !p.archived}, {label: `Parcelle ${p.archived ? 'réactivée' : 'archivée'} : ${p.nom}`});
    ctx.closeModal();
    ctx.toast(p.archived ? 'Parcelle réactivée.' : 'Parcelle archivée.');
  },
  'parcel-actions'({id}) { ctx.closeModal(); ctx.openParcelActions(id); },
  'parcel-tab'({id, control}) { ctx.closeModal(); ctx.openParcelDetail(id, control.dataset.tab, {historyMode: 'replace'}); },
  async 'toggle-favorite'({id, control}) {
    const p = ctx.parcelById(id);
    if (!p) return;
    // Le rendu recrée l'étoile (ici, puis à l'image suivante via le planificateur de rendu) :
    // on lui rend le focus clavier après les deux pour annoncer le nouvel état.
    const hadFocus = Boolean(control) && document.activeElement === control;
    await ctx.store.upsert('parcelles', {...p, favorite: !p.favorite}, {label: `Favori ${!p.favorite ? 'activé' : 'désactivé'} : ${p.nom}`, queue: false});
    ctx.renderParcelDetailPage(id, ctx.currentParcelTab, ctx.state());
    if (!hadFocus) return;
    const refocus = () => ctx.$('#parcel-detail-top-actions [data-action="toggle-favorite"]')?.focus({preventScroll: true});
    refocus();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refocus);
  },
  'add-note'({id}) { ctx.closeModal(); ctx.openNote(id); },
  // Tri de la liste : options du sélecteur parcourues en boucle ; la distance demande une position connue.
  'cycle-parcel-sort'() {
    const s = ctx.$('#parcel-sort');
    if (!s) return;
    s.selectedIndex = (s.selectedIndex + 1) % s.options.length;
    s.dispatchEvent(new Event('change', {bubbles: true}));
    s.dispatchEvent(new Event('input', {bubbles: true}));
    ctx.renderParcels(ctx.state());
    if (s.value === 'distance' && !ctx.lastGps) ctx.toast('Position inconnue : parcelles triées par nom. Activez « Me localiser » sur la carte.');
  },
  'filter-culture'({control}) {
    ctx.closeModal(); ctx.switchView('parcels');
    const input = ctx.$('#parcel-search');
    if (input) input.value = control.dataset.culture || '';
    ctx.renderParcels(ctx.state());
  },
  // Carte, itinéraire, tracé et accès
  'parcel-on-map'({id}) { ctx.closeModal(); ctx.switchView('map'); setTimeout(() => ctx.parcelMap.select(id), 250); },
  'route-parcel'({id}) { ctx.routeParcel(id); },
  'draw-parcel'({id}) { ctx.closeModal(); if (id) ctx.startParcelDrawing(id); else ctx.startNewParcelDrawing(); },
  'approach-parcel'({id}) { ctx.closeModal(); ctx.approachUI().openApproach(id); },
  'parcel-entry-here'({id}) { ctx.approachUI().defineEntryHere(id); },
  async 'parcel-weather'({id}) { ctx.closeModal(); await ctx.openParcelWeather(id); },
  async 'share-parcel'({id}) { await ctx.shareParcel(id); }
};
