// Actions du délégué de clics pour l'exploitation : rotations et campagnes, matériel et entretien, stocks, clients,
// facturation et messages, troupeau (n° 147, sorties d'app.js sans changement de comportement).
// Enregistrées par app.js dans actions.js.
import {ctx} from './app-context.js';
import {clientReportHtml, equipmentReportHtml, openPrintableReport} from './reports.js';
import {campaignFor} from './utils.js';

export const farmActions = {
  'open-herd-health'() { ctx.closeModal(); ctx.herdHealthUI?.open(); },
  'open-lot-sheet'({id}) { ctx.closeModal(); ctx.grainStockUI?.sheetModal(id); },
  'open-herd'() { ctx.herdUI?.open(); },
  'open-herd-animal'({id}) { ctx.herdUI?.openAnimal(id); },
  'open-herd-import'() { ctx.herdUI?.openImport(); },
  // n° 160 : vue Troupeau, « Déplacer le lot » et choix de l'animal pour un vêlage ou une pesée.
  'open-herd-view'() { ctx.closeModal(); ctx.switchView('herd'); },
  'open-planning'() { ctx.closeModal(); ctx.switchView('work'); },
  'herd-move'({id}) { ctx.closeModal(); ctx.openHerdMove(id); },
  // 10.61 : pesée d'un lot entier et déplacement confié (herd-lot-ui.js).
  'herd-weigh-lot'({id}) { ctx.closeModal(); ctx.lazy.run('herdLot', () => ctx.lazy.get('herdLot').openLotWeigh(id || '')); },
  'herd-plan-move'({id}) { ctx.closeModal(); ctx.lazy.run('herdLot', () => ctx.lazy.get('herdLot').openPlanMove(id)); },
  'herd-pick'({control}) { ctx.closeModal(); ctx.openHerdPick(control.dataset.kind || 'weighing'); },
  'open-herd-economics'({control}) { ctx.herdEconomicsUI?.open({campaign:control.dataset.campaign||campaignFor()}); },
  'open-rotations'() { ctx.openRotations(); },
  'stock-capture'() { ctx.stockCaptureUI?.open(); },
  'rotation-delays'() { ctx.rotationAdviceUI?.openSettings(); },
  'sowing-settings'() { ctx.sowingUI?.openSettings(); },
  'open-agro-risks'() { ctx.agroRiskUI?.openList(); },
  'pheno-observed'({id}) { ctx.phenologyUI?.openObserved(id); },
  'pheno-settings'({id}) { ctx.phenologyUI?.openSettings(id); },
  async 'prepare-next-campaign'() { await ctx.prepareNextCampaign(); },
  'open-campaign-planner'() { ctx.openCampaignPlanner(); },
  'add-rotation'({id}) { ctx.closeModal(); ctx.openRotationForm(id); },
  'edit-rotation'({id}) { const r=ctx.store.get('rotations',id); if(r){ctx.closeModal();ctx.openRotationForm(r.parcelId,r);} },
  'open-equipment'() { ctx.openEquipment(); },
  'open-equipment-detail'({id}) { ctx.openEquipmentDetail(id); },
  // Refonte Matériel : accueil, filtres de la liste Engins, signalement de panne (fonctions d'app.js exposées dans initContext).
  'open-materiel-hub'() { ctx.openMaterielHub(); },
  'equipment-filter'({control}) { ctx.equipmentFilter(control); },
  'report-breakdown'() { ctx.reportBreakdown(); },
  'report-breakdown-for'({id}) { ctx.reportBreakdownFor(id); },
  'new-equipment'() { ctx.closeModal(); ctx.openEquipmentForm(); },
  'edit-equipment'({id}) { ctx.closeModal(); ctx.openEquipmentForm(ctx.store.get('materiels',id)); },
  'new-maintenance'({id, control}) {
    ctx.closeModal();
    ctx.openMaintenanceForm(id,null,{returnTo:control.dataset.return==='list'?'list':'detail',type:control.dataset.type||''});
  },
  'edit-maintenance'({id}) { const r=ctx.store.get('maintenanceRecords',id); if(r){ctx.closeModal();ctx.openMaintenanceForm(r.equipmentId,r);} },
  'print-equipment-report'({id}) { openPrintableReport(equipmentReportHtml(ctx.state(),id)); },
  'open-clients'() { ctx.openClients(); },
  'open-invoices'({id, control}) { ctx.billingHubUI?.open(control.dataset.tab||id||''); },
  // 10.44 : appli Marchés (markets-ui.js) : un onglet par action.
  'open-markets'() { ctx.marketsUI?.open('cours'); },
  'open-market-news'() { ctx.marketsUI?.open('actus'); },
  'open-market-calendar'() { ctx.marketsUI?.open('calendrier'); },
  'open-forum'() { ctx.marketsUI?.open('forum'); },
  'open-suggestions'() { ctx.marketsUI?.open('suggestions'); }, // phase 3 : idées pour améliorer Parcelles
  'open-messages'() { ctx.messagingUI?.openMessagesCenter(); },
  'new-invoice'({id}) { ctx.billingHubUI?.newInvoice(id||''); },
  // Idée 13 (fil « À décider ») : relance préremplie (rien n'est envoyé sans confirmation) et brouillon de facture prérempli.
  'billing-remind'({id}) { ctx.billingHubUI?.remind(id||''); },
  'billing-prepare-invoice'({id}) { ctx.billingHubUI?.newInvoice(id||''); },
  'open-client-detail'({id}) { ctx.openClientDetail(id); },
  'open-client-requests'() { ctx.closeModal(); ctx.openClientRequests(); }, // 10.55 : demandes des clients (phase 7)
  'open-providers'() { ctx.closeModal(); ctx.openProviders(); }, // 10.55 : côté agriculteur, liens de ses ETA
  'open-mcp'() { ctx.openMcp(); }, // 10.56 : piloter Parcelles avec une IA, serveur MCP (phase 8)
  'ask-provider'({id}) { ctx.closeModal(); ctx.askProvider(id); },
  'new-client'() { ctx.closeModal(); ctx.openClientForm(); },
  'edit-client'({id}) { ctx.closeModal(); ctx.openClientForm(ctx.store.get('clients',id)); },
  'print-client-report'({id}) { openPrintableReport(clientReportHtml(ctx.state(),id)); },
  'open-farm'() { ctx.farmUI.home(ctx.selectedParcelId); },
  'open-stock'() { ctx.openStock(); },
  'new-stock'() { ctx.closeModal(); ctx.openStockForm(); },
  'edit-stock'({id}) { ctx.closeModal(); ctx.openStockForm(ctx.store.get('stockItems',id)); },
  'stock-movement'({id}) { ctx.closeModal(); ctx.openStockMovementForm(id); },
};
