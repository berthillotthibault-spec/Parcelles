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

// Ligne de liste : même contenu que l’ancienne ligne (emplacement, dernier entretien, compteur, heures restantes).
// `fmt` et `dateFr` sont injectés (formatNumber et localDate de l’application) ; des valeurs de repli sont prévues pour les tests.
export function buildEquipmentRow(machine, records = [], {fmt = defaultFmt, dateFr = iso => iso} = {}) {
  const remaining = remainingHours(machine);
  const status = equipmentStatus(machine, remaining);
  const last = records.filter(r => r.equipmentId === machine.id).sort(byDateDesc)[0] || null;
  const meter = num(machine.currentMeter);
  const parts = [
    machine.location || machine.emplacement || '',
    last ? `dernier entretien : ${last.type || 'Entretien'} · ${dateFr(last.date)}` : '',
    meter !== null ? `${fmt(meter)} h` : '',
    remaining !== null && remaining > 0 ? `entretien dans ${fmt(remaining)} h` : '',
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
