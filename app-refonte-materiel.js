// Accroche de la refonte, appli Matériel (contrat : voir app-refonte.js).
// homeHtml : l’accueil Matériel (maquette materiel.png, « Mon exploitation »). actions : la liste Engins en page entière.
// Le module carburant (fuel.js) est chargé à la demande, comme dans app.js (lazy) : sans lui, la tuile Consommation attend.
import {buildEquipmentRow, filterCounts, consumptionSummary} from './materiel-refonte-model.js';
import {renderEnginsHtml, renderMaterielHubHtml} from './materiel-refonte-ui.js';
import {icon} from './ui.js';

let fuelModule = null;
let fuelRequested = false;

// Données de l’appli : engins et entretiens non supprimés (même règle que `active()` de app.js).
function materielData(ctx) {
  const s = ctx.state();
  const live = list => (list || []).filter(item => !item.deletedAt);
  const machines = live(s.materiels);
  const records = live(s.maintenanceRecords);
  const rows = machines.map(m => buildEquipmentRow(m, records, {fmt: ctx.formatNumber, dateFr: ctx.localDate, works: live(s.interventions)}));
  const consumption = fuelModule ? consumptionSummary(machines, id => fuelModule.consumption(s, id)) : null;
  return {s, machines, rows, counts: filterCounts(rows), consumption};
}

// Premier appel : charge fuel.js puis redessine une fois (ensuite le module est en mémoire, pas de boucle).
function requestFuel(ctx) {
  if (fuelModule || fuelRequested) return;
  fuelRequested = true;
  import('./fuel.js').then(m => {
    fuelModule = m;
    ctx.rerender();
  }, () => {});
}

export function homeHtml(ctx) {if (typeof ctx?.state !== 'function') return null;
  requestFuel(ctx);
  const {rows, consumption} = materielData(ctx);
  return renderMaterielHubHtml({rows, consumption, style: ctx.style(), esc: ctx.escapeHtml, icon});
}

// Liste Engins en page entière (« ← Matériel »). Les filtres ré-ouvrent la page avec le nouveau filtre.
function openEngins(ctx, filter = 'tous') {
  const {machines, rows, counts} = materielData(ctx);
  ctx.modal('Engins', 'Compteurs, coûts, utilisation et entretiens.',
    renderEnginsHtml({rows, counts, filter, qrCount: machines.length, esc: ctx.escapeHtml, icon}),
    '', 'page', {back: 'Matériel'});
}

export const actions = {
  'materiel-engins'(el, ctx) {
    openEngins(ctx);
  },
  'materiel-filter'(el, ctx) {
    const filter = ['tous', 'due', 'panne'].includes(el.dataset.filter) ? el.dataset.filter : 'tous';
    openEngins(ctx, filter);
  },
};
