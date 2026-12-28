// Pilotage : la marge d'abord, une question par pli, les autres écrans en fin de page (10.65.0). Sorti d'app.js, chargé à l'ouverture.
import {escapeHtml as e, formatNumber, campaignFor} from './utils.js';
import {buildPilotage} from './pilotage.js';
import {marginRulesHtml, euro, explainButton} from './margin-ui.js';
import {figuresHtml, foldHtml, moreLinksHtml} from './result-first.js';

const count = (n, one, many) => `${formatNumber(n)} ${n > 1 ? many : one}`;
const empty = text => `<div class="empty-state">${text}</div>`;

/** La marge en grand, puis d'où elle vient. Un montant inconnu s'affiche « — », jamais 0 €. */
export function marginSummaryHtml(model) {
  const t = model.total, why = (key, label) => explainButton('margin', label, {key, campaign: model.campaign});
  const missing = t.withoutProduct ? ` (${count(t.withoutProduct, 'parcelle', 'parcelles')} sans rendement)` : '';
  return figuresHtml([
    {value: euro(t.margin), label: `${t.margin === null ? 'marge non calculable' : 'marge prévisionnelle'}${t.marginHa === null ? '' : ` · ${euro(t.marginHa)}/ha`} · ${model.reliability.label.replace(' %', '\u00a0%')}`,
      tone: t.margin === null ? '' : t.margin < 0 ? 'bad' : 'good', note: why('margin', 'Marge prévisionnelle')},
    {value: euro(t.productArea ? t.product : null), label: `produit attendu${missing}`, note: why('product', 'Produit attendu')},
    {value: euro(t.realized + t.forfait), label: `charges réalisées${t.forfait ? ' (dont forfait)' : ''}`, note: why('realized', 'Charges réalisées')},
    {value: euro(t.engaged), label: 'charges à venir', note: why('engaged', 'Charges engagées')}
  ]);
}

const cultureRowsHtml = model => model.byCulture.map(c => `<div class="list-row"><div><strong>${e(c.culture)}</strong>`
  + `<small>${formatNumber(c.area)} ha · produit ${euro(c.productHa)}/ha · charges ${euro(c.costHa)}/ha · fiable à ${c.reliability} %</small></div>`
  + `<strong class="${c.margin !== null && c.margin < 0 ? 'negative' : ''}">${c.marginHa === null ? '—' : `${euro(c.marginHa)}/ha`}</strong></div>`).join('');

/** @param {{state: () => any, modal: Function, parts: () => any}} host  parts : modules économiques déjà chargés (costs, sales…) */
export function createPilotageUI({state, modal, parts}) {
  function campaigns(current) {
    const [y] = current.split('/').map(Number), now = campaignFor();
    const near = [...new Set([`${y - 1}/${String(y).slice(-2)}`, current, now])].sort();
    return `<div class="chip-choices" role="group" aria-label="Campagne">${near.map(c =>
      `<button type="button" class="choice-chip${c === current ? ' is-on' : ''}" data-action="pilotage-campaign" data-campaign="${e(c)}" aria-pressed="${c === current}">${e(c)}</button>`).join('')}</div>`;
  }

  function comparison(p) {
    const known = p.current.margin !== null && p.previous.margin !== null, delta = known ? p.current.margin - p.previous.margin : null;
    const label = `Comparaison ${e(p.previousCampaign)} → ${e(p.campaign)}`;
    return `<p class="form-note">${known ? `${label} : marge ${delta >= 0 ? '+' : '−'}${euro(Math.abs(delta))} (${e(p.previousCampaign)} fiable à ${p.previous.reliability} %).`
      : `${label} : non calculable, rendement ou prix absent sur l’une des campagnes.`}</p>`;
  }

  function open(campaign = campaignFor()) {
    const p = buildPilotage(state(), {campaign}), {costs, sales, netMargin, herdEconomics, measuredYield} = parts();
    const best = p.model.byCulture.filter(c => c.marginHa !== null && c.marginHa !== undefined).sort((a, b) => b.marginHa - a.marginHa)[0];
    const parcels = p.parcelRows.slice(0, 10).map(x => `<button class="list-row is-button" data-action="open-parcel" data-id="${e(x.parcel.id)}"><div><strong>${e(x.parcel.nom)}</strong>`
      + `<small>${e(x.culture || '')} · ${formatNumber(x.area)} ha · charges ${euro(x.costHa)}/ha · fiable à ${x.reliability} %</small></div>`
      + `<strong class="${x.margin !== null && x.margin < 0 ? 'negative' : ''}">${x.marginHa === null ? '—' : `${euro(x.marginHa)}/ha`}</strong></button>`).join('');
    const machines = p.equipment.slice(0, 6).map(x => `<button class="list-row is-button" data-action="open-equipment-detail" data-id="${e(x.id)}"><div><strong>${e(x.name)}</strong>`
      + `<small>${formatNumber(x.workHours)} h · travail ${euro(x.workCost)} · entretien ${euro(x.maintenanceCost)}</small></div><strong>${euro(x.totalKnownCost)}</strong></button>`).join('');
    const machineTotal = p.equipment.reduce((sum, x) => sum + (x.totalKnownCost || 0), 0);
    const stock = `<h3>Stocks</h3><div class="preview-summary"><div class="preview-stat"><strong>${euro(p.stock.value)}</strong><small>valeur stocks${explainButton('stock', 'valeur des stocks')}</small></div>`
      + `<div class="preview-stat"><strong>${p.stock.lowCount}</strong><small>stocks faibles</small></div></div>`;
    const herd = herdEconomics?.pilotageCardHtml(p.campaign) || '', net = netMargin?.pilotageSection(p.campaign) || '';
    const body = `<div class="pilotage">${campaigns(p.campaign)}${marginSummaryHtml(p.model)}${comparison(p)}${marginRulesHtml()}<div class="folds">`
      + foldHtml(`<h3>Performance par culture</h3><div class="stack-list">${cultureRowsHtml(p.model) || empty('Renseignez rendement et prix dans les fiches parcelles pour calculer le produit brut.')}</div>`,
        {hint: best ? `${best.culture} en tête, ${euro(best.marginHa)}/ha` : 'rendement ou prix à renseigner'})
      + foldHtml(`<h3>Parcelles</h3><div class="stack-list">${parcels || empty('Aucune parcelle.')}</div>`, {hint: count(p.parcelRows.length, 'parcelle', 'parcelles')})
      + (measuredYield ? foldHtml(measuredYield.pilotageSection(p.campaign), {hint: 'mesuré par la moissonneuse'}) : '')
      + (costs ? foldHtml(costs.pilotageSection(p.campaign), {hint: 'par culture'}) : '')
      + (net ? foldHtml(net, {hint: 'charges de structure et aides comprises'}) : '')
      + (sales ? foldHtml(sales.pilotageSection(p.campaign), {hint: 'contrats et volumes vendus'}) : '')
      + (herd ? foldHtml(herd) : '')
      + foldHtml(`<h3>Matériel · coût connu</h3><div class="stack-list">${machines || empty('Aucun matériel.')}</div>`, {hint: p.equipment.length ? euro(machineTotal) : ''})
      + foldHtml(stock, {hint: `${euro(p.stock.value)}${p.stock.lowCount ? ` · ${count(p.stock.lowCount, 'stock faible', 'stocks faibles')}` : ''}`})
      + `</div>${moreLinksHtml([
        {label: 'Marges par culture', detail: 'Charges, produit et prix d’équilibre', action: 'open-crop-margins', data: {campaign: p.campaign}},
        {label: 'Et si…', detail: 'Changer un prix ou un rendement, voir la marge', action: 'open-simulator', data: {campaign: p.campaign}},
        {label: 'Rapport PDF', detail: 'Produit, charges et marge de la campagne', action: 'print-pilotage-report', data: {campaign: p.campaign}},
        {label: 'Dossier de campagne', detail: 'Banque, centre de gestion ou coopérative', action: 'open-dossier', data: {campaign: p.campaign}},
        {label: 'Rejouer la campagne', detail: 'La carte d’août à juillet, en image ou en vidéo', action: 'open-replay', data: {campaign: p.campaign}},
        {label: 'Stocks', detail: 'Valeur, seuils et mouvements', action: 'open-stock'}
      ])}</div>`;
    modal('Pilotage', `Campagne ${p.campaign}`, body, '', 'large');
    measuredYield?.mountPilotage(p.campaign);
  }
  return {open};
}
