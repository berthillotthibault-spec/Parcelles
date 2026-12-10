// Refonte « Matériel » (maquette materiel.png) : logique pure de l’accueil Matériel et de la liste Engins.
// Aucun accès au DOM ni au store : les données sont passées en paramètre, les libellés sont ceux de l’application.

const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function num(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// Heures restantes avant l’entretien prévu (négatif = entretien dépassé), null si une valeur manque.
export function remainingHours(machine) {
  const due = num(machine?.maintenanceDue), meter = num(machine?.currentMeter);
  return due !== null && meter !== null ? due - meter : null;
}

// Même règle que la liste Engins existante : panne ou entretien dans le statut, sinon entretien dû au compteur, sinon statut libre, sinon disponible.
export function equipmentStatus(machine, remaining = remainingHours(machine)) {
  const s = norm(machine?.status);
  if (s.includes('panne')) return {key: 'panne', label: machine.status, tone: 'is-late'};
  if (s.includes('entretien')) return {key: 'due', label: machine.status, tone: 'is-late'};
  if (remaining !== null && remaining <= 0) return {key: 'due', label: 'Entretien dû', tone: 'is-late'};
  if (machine?.status) return {key: 'ok', label: machine.status, tone: ''};
  return {key: 'ok', label: 'Disponible', tone: 'is-today'};
}

const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));

// ——— 10.61 : une échéance par opération (vidange, graissage, courroies…), en heures, à une date ou en bottes. ———
// Une fiche d'entretien écrite par le nouveau formulaire porte multiDue:true et nextDue (h), nextDate, nextBales.
// La dernière fiche de chaque opération fait foi ; les anciennes fiches (un seul « prochain entretien », recopié
// d'une opération à l'autre) ne créent pas d'échéance : maintenanceDue de l'engin continue de valoir pour elles.
export const DUE_SOON = Object.freeze({hours: 25, days: 30, bales: 500});
const alive = list => (Array.isArray(list) ? list : []).filter(x => x && !x.deletedAt);
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const latestFirst = (a, b) => byDateDesc(a, b) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);

export const isBaler = machine => num(machine?.baleMeter) !== null || /presse|round ?baller|botteleuse|enrubann/.test(norm([machine?.nom, machine?.category, machine?.type].join(' ')));

/** Compteur de bottes : dernier relevé, plus les bottes des pressages terminés depuis avec cet engin. */
export function baleCounter(machine, works = []) {
  const base = num(machine?.baleMeter), since = String(machine?.baleMeterDate || '');
  if (base === null) return null;
  return base + alive(works).filter(w => (w.equipmentId || w.machineId) === machine.id && w.status === 'Terminé' && num(w.bales) > 0 && since && String(w.date || '') > since)
    .reduce((sum, w) => sum + num(w.bales), 0);
}

/** Échéances ouvertes d'un engin, la plus pressée d'abord : {type, record, hours, days, bales, level}. */
export function maintenanceDues(machine, records = [], {today = isoToday(), works = []} = {}) {
  const latest = new Map();
  for (const r of alive(records).filter(x => x.equipmentId === machine?.id).sort(latestFirst)) {
    const key = norm(r.type || 'Entretien');
    if (!latest.has(key)) latest.set(key, r);
  }
  const meter = num(machine?.currentMeter), counter = baleCounter(machine, works), out = [];
  for (const r of latest.values()) {
    if (!r.multiDue) continue;
    const dueHours = num(r.nextDue), dueBales = num(r.nextBales), dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r.nextDate || '')) ? r.nextDate : '';
    if (dueHours === null && dueBales === null && !dueDate) continue;
    const hours = dueHours !== null && meter !== null ? dueHours - meter : null;
    const bales = dueBales !== null && counter !== null ? dueBales - counter : null;
    const days = dueDate ? Math.round((Date.parse(`${dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) : null;
    const parts = [[hours, DUE_SOON.hours], [days, DUE_SOON.days], [bales, DUE_SOON.bales]].filter(([v]) => v !== null);
    const level = parts.some(([v]) => v <= 0) ? 'late' : parts.some(([v, soon]) => v <= soon) ? 'soon' : 'ok';
    const urgency = parts.length ? Math.min(...parts.map(([v, soon]) => v / soon)) : Infinity;
    out.push({type: r.type || 'Entretien', record: r, dueHours, dueBales, dueDate, hours, days, bales, level, urgency});
  }
  return out.sort((a, b) => a.urgency - b.urgency || a.type.localeCompare(b.type, 'fr'));
}

/** « dépassé de 12 h · dans 800 bottes · le 12/03/2027 ». */
export function dueText(due, {fmt = defaultFmt, dateFr = iso => iso} = {}) {
  const left = (v, unit) => (v > 0 ? `dans ${fmt(v)} ${unit}` : v === 0 ? 'à faire maintenant' : `dépassé de ${fmt(-v)} ${unit}`);
  return [due.hours !== null ? left(due.hours, 'h') : due.dueHours !== null ? `à ${fmt(due.dueHours)} h` : '',
    due.bales !== null ? left(due.bales, 'bottes') : due.dueBales !== null ? `à ${fmt(due.dueBales)} bottes` : '',
    due.dueDate ? `${due.days < 0 ? 'prévu le' : 'le'} ${dateFr(due.dueDate)}` : ''].filter(Boolean).join(' · ');
}

/**
 * Champs de l'engin lus par l'accueil, le calendrier, la tournée et les rappels : prochaine échéance en heures et
 * prochaine date. Une échéance saisie à la main sur la fiche de l'engin reste tant qu'aucune opération n'en donne.
 */
export function machineDuePatch(machine, records = []) {
  const dues = maintenanceDues(machine, records), hours = dues.map(d => d.dueHours).filter(v => v !== null), dates = dues.map(d => d.dueDate).filter(Boolean).sort();
  return {maintenanceDue: hours.length ? Math.min(...hours) : machine?.duesFromRecords ? null : machine?.maintenanceDue ?? null,
    maintenanceDate: dates[0] || (machine?.duesFromRecords ? null : machine?.maintenanceDate ?? null), duesFromRecords: hours.length > 0 || dates.length > 0};
}

// Ligne de liste : même contenu que l’ancienne ligne (emplacement, dernier entretien, compteur, heures restantes).
// `fmt` et `dateFr` sont injectés (formatNumber et localDate de l’application) ; des valeurs de repli sont prévues pour les tests.
export function buildEquipmentRow(machine, records = [], {fmt = defaultFmt, dateFr = iso => iso, works = [], today} = {}) {
  const remaining = remainingHours(machine);
  const next = maintenanceDues(machine, records, {works, today})[0] || null;
  let status = equipmentStatus(machine, remaining);
  if (status.key === 'ok' && next?.level === 'late') status = {key: 'due', label: 'Entretien dû', tone: 'is-late'};
  const last = records.filter(r => r.equipmentId === machine.id).sort(byDateDesc)[0] || null;
  const meter = num(machine.currentMeter);
  const parts = [
    machine.location || machine.emplacement || '',
    last ? `dernier entretien : ${last.type || 'Entretien'} · ${dateFr(last.date)}` : '',
    meter !== null ? `${fmt(meter)} h` : '',
    next && next.level !== 'ok' ? `${next.type.toLowerCase()} ${dueText(next, {fmt, dateFr})}` : remaining !== null && remaining > 0 ? `entretien dans ${fmt(remaining)} h` : '',
  ].filter(Boolean);
  return {
    id: machine.id,
    nom: machine.nom || '',
    status,
    remaining,
    meter,
    parts,
    subline: parts.join(' · ') || 'Touchez pour noter un entretien',
  };
}

// Compteurs des filtres « Tous · n », « À entretenir · n », « Panne · n ».
export function filterCounts(rows) {
  return {
    tous: rows.length,
    due: rows.filter(r => r.status.key === 'due').length,
    panne: rows.filter(r => r.status.key === 'panne').length,
  };
}

export const EQUIPMENT_FILTERS = [['tous', 'Tous'], ['due', 'À entretenir'], ['panne', 'Panne']];

export function filterRows(rows, filter = 'tous') {
  if (filter === 'due') return rows.filter(r => r.status.key === 'due');
  if (filter === 'panne') return rows.filter(r => r.status.key === 'panne');
  return rows;
}

// Tuile « Maintenant » : l’entretien dû le plus urgent (plus petit reste, ou le plus dépassé) ; à défaut la panne ; sinon rien.
export function heroRow(rows) {
  const due = rows.filter(r => r.status.key === 'due')
    .sort((a, b) => (a.remaining ?? Infinity) - (b.remaining ?? Infinity) || a.nom.localeCompare(b.nom, 'fr'));
  if (due.length) return due[0];
  return rows.find(r => r.status.key === 'panne') || null;
}

// Tuile « Consommation » : tracteur dont le dernier plein s’écarte le plus de sa moyenne (ou premier avec un relevé).
// `consumptionFor(id)` renvoie le résultat de fuel.consumption(state, id) ; sans relevé, renvoie null.
export function consumptionSummary(machines, consumptionFor) {
  let best = null;
  for (const m of machines) {
    const c = consumptionFor(m.id);
    if (!c?.last) continue;
    const drift = c.drift ?? 0;
    if (!best || Math.abs(drift) > Math.abs(best.drift)) {
      best = {id: m.id, nom: m.nom || '', lph: c.last.lph, reference: c.reference ?? c.average ?? null, drift: c.drift ?? null, alert: !!c.alert};
    }
  }
  return best;
}

// Outils de l’accueil Matériel : mêmes actions que les entrées existantes (ouvrent les écrans actuels).
export const MATERIEL_TOOLS = [
  {label: 'Engins', hint: 'Compteurs, entretiens', action: 'materiel-engins', icon: 'tractor'},
  {label: 'Carburant GNR', hint: 'Cuve, consommation l/h et remboursement TICPE', action: 'open-fuel', icon: 'package'},
  {label: 'Coût réel du matériel', hint: '€/h, €/ha et barème', action: 'open-machine-costs', icon: 'wallet'},
  {label: 'Nouvelle mission machine', hint: 'Parcelles, opération, dose · export ISOXML TASKDATA', action: 'new-machine-mission', icon: 'map'},
  {label: 'Intégrations agricoles', hint: 'GPX, KML, traces machine et météo', action: 'open-integrations', icon: 'locate'},
];

function defaultFmt(value) {
  return new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2}).format(Number(value) || 0);
}
