// Registre phytosanitaire : recopier un registre tenu sur papier, une ligne du cahier à la fois.
// Une ligne = un produit, une date, une ou plusieurs parcelles : un traitement complet par parcelle, prêt pour l'export
// officiel. Rien n'est retiré du stock, ces produits ont déjà été utilisés. Logique pure, testée sous Node.
import {campaignFor, normalize, uid} from './utils.js';
import {isTreatment} from './phyto.js';

export const DOSE_UNITS = Object.freeze(['L/ha', 'kg/ha', 'g/ha', 'mL/ha']);
const text = value => String(value ?? '').trim();
const digits = value => text(value).replace(/\s+/g, '');
const decimal = value => { const t = text(value).replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };
const alive = list => (list || []).filter(item => item && !item.deletedAt);
const treatments = state => alive(state?.interventions).filter(isTreatment);

/** Produits de la ferme : traitements déjà notés (le plus récent d'abord), puis produits du stock portant un AMM. */
export function knownProducts(state) {
  const found = new Map();
  const add = (name, sheet) => {
    const key = normalize(name);
    if (!key) return;
    const known = found.get(key) || {name: text(name), amm: '', dose: null, doseUnit: '', target: ''};
    const amm = digits(sheet.amm);
    found.set(key, {name: known.name, amm: known.amm || (/^\d{7}$/.test(amm) ? amm : ''), dose: known.dose ?? decimal(sheet.dose),
      doseUnit: known.doseUnit || text(sheet.doseUnit), target: known.target || text(sheet.target)});
  };
  for (const work of treatments(state).sort((a, b) => text(b.date).localeCompare(text(a.date)))) add(work.product, work);
  for (const item of [...alive(state?.stockItems), ...alive(state?.products)]) if (digits(item.phyto?.amm)) add(item.name || item.nom, item.phyto);
  return [...found.values()];
}

const refuse = (field, error) => ({works: [], skipped: 0, field, error});

/**
 * Traitements d'une ligne du cahier. Ce qui empêcherait le registre d'être complet est demandé tout de suite.
 * @returns {{works: Array<object>, skipped: number, field: string, error: string}}
 */
export function catchupWorks(state, line, {today = new Date().toISOString().slice(0, 10)} = {}) {
  const date = text(line.date).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refuse('date', 'Indiquez la date du traitement.');
  if (date > today) return refuse('date', 'Cette date est dans le futur.');
  const parcels = [...new Set(line.parcelIds || [])].map(id => alive(state?.parcelles).find(p => p.id === id)).filter(Boolean);
  if (!parcels.length) return refuse('parcelIds', 'Choisissez au moins une parcelle.');
  const product = text(line.product);
  if (!product) return refuse('product', 'Indiquez le nom du produit.');
  const amm = digits(line.amm);
  if (!/^\d{7}$/.test(amm)) return refuse('amm', 'Le n° AMM comporte 7 chiffres : il est sur l’étiquette du produit.');
  const dose = decimal(line.dose);
  if (dose === null || dose < 0) return refuse('dose', 'Indiquez la dose, par exemple 1,5.');
  if (!text(line.doseUnit)) return refuse('doseUnit', 'Choisissez l’unité de la dose.');
  const partial = parcels.length === 1 ? decimal(line.surface) : null;
  if (partial !== null && (partial <= 0 || partial > Number(parcels[0].surfaceHa || 0) + .01))
    return refuse('surface', `Surface traitée : ${parcels[0].nom || 'la parcelle'} fait ${String(parcels[0].surfaceHa).replace('.', ',')} ha.`);

  const done = new Set(treatments(state).map(w => `${w.parcelId}|${text(w.date).slice(0, 10)}|${normalize(w.product)}`));
  const fresh = parcels.filter(p => !done.has(`${p.id}|${date}|${normalize(product)}`));
  if (!fresh.length) return {...refuse('product', 'Cette ligne est déjà dans le registre.'), skipped: parcels.length};
  const batchId = uid('batch');
  const works = fresh.map(p => ({
    batchId, parcelId: p.id, type: 'Traitement', isPhytosanitary: true, status: 'Terminé', date, plannedDate: '',
    product, amm, dose, doseUnit: text(line.doseUnit), target: text(line.target), operator: text(line.operator),
    culture: text(line.culture) || text(p.culture), surfaceWorked: partial ?? Number(p.surfaceHa || 0), cost: 0,
    campaignId: campaignFor(date), source: 'local', copiedFrom: 'papier'
  }));
  return {works, skipped: parcels.length - fresh.length, field: '', error: ''};
}

/** Lignes recopiées d'une année, la dernière saisie d'abord. */
export function sheetTotals(state, year) {
  const lines = new Map();
  for (const work of treatments(state)) {
    if (work.copiedFrom !== 'papier' || !text(work.date).startsWith(String(year))) continue;
    const key = work.batchId || work.id, name = alive(state.parcelles).find(p => p.id === work.parcelId)?.nom || '—';
    const line = lines.get(key) || {key, date: work.date, product: work.product, names: [], ids: [], at: 0};
    line.names.push(name); line.ids.push(work.id); line.at = Math.max(line.at, Number(work.createdAt) || 0);
    lines.set(key, line);
  }
  const list = [...lines.values()].sort((a, b) => b.at - a.at)
    .map(({key, date, product, names, ids}) => ({key, date, product, parcels: names.join(', '), ids}));
  return {lines: list, works: list.reduce((n, l) => n + l.ids.length, 0)};
}
