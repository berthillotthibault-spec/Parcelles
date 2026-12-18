// 10.62 — Document unique d’évaluation des risques (DUERP) : unités de travail, risques, versions figées,
// carnet terrain et contenu imprimable. Logique pure, sans DOM (duer-ui.js affiche, chargé à la demande).
// Données : farmKind 'duer' (un enregistrement modifiable) et 'duerVersion' (version figée, création seule).
// Le rappel annuel et la ligne de conformité sont dans regulated-ops.js (statique, une seule copie).
import {farmRecords} from './farm-records.js';
import {localDate, localIso} from './utils.js';

export {duerReminder, duerReviewInfo, duerComplianceCheck, DUER_YEARLY_FROM, DUER_NOTE} from './regulated-ops.js';

export const DUER_KIND = 'duer';
export const DUER_VERSION_KIND = 'duerVersion';

// Sources vérifiées pour l’écran (affichées avec leur date). Texte légal à reconfirmer si la réglementation change.
export const DUER_SOURCES = Object.freeze([
  {label: 'Service-Public : document unique d’évaluation des risques', url: 'https://entreprendre.service-public.gouv.fr/vosdroits/F35360'},
  {label: 'Code du travail, article R4121-1 (inventaire des risques par unité de travail)', url: 'https://code.travail.gouv.fr/code-du-travail/r4121-1'},
  {label: 'Code du travail, article R4121-2 (mise à jour)', url: 'https://code.travail.gouv.fr/code-du-travail/r4121-2'},
  {label: 'Code du travail, article R4121-4 (conservation de 40 ans, consultation)', url: 'https://code.travail.gouv.fr/code-du-travail/r4121-4'},
]);
export const DUER_SOURCE_NOTE = 'Sources : Service-Public (page vérifiée le 22/07/2026, consultée le 18/12/2026) et Code du travail (R4121-1, R4121-2, R4121-4).';
export const DUER_RETENTION_NOTE = 'Ce document doit être conservé 40 ans à compter de son élaboration (R4121-4). '
  + 'Gardez le PDF de chaque version hors de l’application : elle ne peut pas garantir cette durée.';

export const FREQUENCY_LABELS = Object.freeze({1: 'Rare', 2: 'Occasionnelle', 3: 'Fréquente', 4: 'Quotidienne'});
export const GRAVITY_LABELS = Object.freeze({1: 'Légère', 2: 'Modérée', 3: 'Grave', 4: 'Très grave'});
export const LEVEL_LABELS = Object.freeze({high: 'Élevé', medium: 'Moyen', low: 'Faible', none: 'Non noté'});
export const SCALE_NOTE = 'Échelle proposée par l’application (fréquence × gravité, de 1 à 4) : adaptez-la à votre exploitation.';

// Unités de travail suggérées (ferme laitière avec cultures). Synthèse à partir de modèles de documents MSA ;
// les risques sont des propositions : rien n’est coché d’avance, c’est à vous de les retenir.
export const WORK_UNITS = Object.freeze([
  {id: 'traite', name: 'Traite', risks: ['Entraînement par un animal ou un équipement', 'Projection de produits de nettoyage', 'Glissade sur sol mouillé', 'Douleurs de dos (postures)']},
  {id: 'troupeau', name: 'Soins et conduite du troupeau', risks: ['Coup de pied ou écrasement par un animal', 'Chute de plain-pied ou d’un quai', 'Risque biologique (mise bas, zoonoses)', 'Coactivité avec les engins']},
  {id: 'alimentation', name: 'Alimentation des animaux', risks: ['Renversement ou écrasement par un engin (mélangeuse, chargeur)', 'Entraînement par l’arbre de transmission', 'Douleurs de dos (manutention)', 'Chute sur le silo ou la trémie']},
  {id: 'lisier', name: 'Lisier et fumier', risks: ['Asphyxie ou intoxication (fosse, gaz)', 'Projection et contact avec les effluents', 'Risque hydraulique (flexibles sous pression)', 'Renversement de la tonne']},
  {id: 'fourrage', name: 'Récolte des fourrages', risks: ['Renversement de tracteur', 'Entraînement par l’arbre à cardan', 'Projection de corps étrangers', 'Accident sur la route entre parcelles et bâtiments']},
  {id: 'sol', name: 'Travail du sol et semis', risks: ['Renversement de tracteur', 'Bruit et vibrations', 'Coactivité avec d’autres personnes sur le chantier']},
  {id: 'phyto', name: 'Produits phytosanitaires et pulvérisation', risks: ['Exposition par inhalation ou par la peau', 'Stockage et préparation des produits', 'Rinçage et nettoyage du pulvérisateur', 'Dérive du produit par le vent']},
  {id: 'grain', name: 'Moisson et stockage du grain', risks: ['Renversement de moissonneuse ou de tracteur', 'Ensevelissement dans une benne ou un silo', 'Poussières et bruit', 'Incendie (chaleur, poussières)']},
  {id: 'atelier', name: 'Atelier et entretien', risks: ['Coupures et écrasements (outils)', 'Projections (meulage, soudure)', 'Électrocution', 'Huiles et bruit']},
  {id: 'hauteur', name: 'Bâtiments et travaux en hauteur', risks: ['Chute de hauteur (échelle, toit, bottes)', 'Chute d’objet', 'Manque d’air ou chaleur dans un bâtiment fermé']},
  {id: 'route', name: 'Déplacements sur la voie publique', risks: ['Accident de la route avec un engin agricole', 'Chute en montant sur une machine']},
  {id: 'isole', name: 'Travail isolé et bureau', risks: ['Malaise ou accident sans témoin', 'Blessure sans secours immédiat', 'Postures prolongées devant un écran']},
]);

const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const scaleOrNull = (value, labels) => (Object.hasOwn(labels, String(value)) ? Number(value) : null);
const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime());

/** Proposition de risque pour une unité : aucun score, aucune mesure, rien de validé. */
export function newRisk(id, label) {
  return {id, label: clip(label, 200), frequency: null, gravity: null, existing: '', planned: '', dueDate: '', doneAt: null};
}

/** Gabarits d’unités pour l’écran de création (copies, jamais les constantes). */
export function unitTemplates() {
  return WORK_UNITS.map(unit => ({id: unit.id, name: unit.name, risks: unit.risks.map((label, i) => ({id: `${unit.id}.${i}`, label}))}));
}

/** Unités retenues avec les seuls risques cochés. unitIds et ticked : listes d’identifiants (unit.id, `unit.id.i`). */
export function buildUnits({unitIds = [], ticked = []} = {}) {
  const wanted = new Set(unitIds), keys = new Set(ticked);
  return WORK_UNITS.filter(unit => wanted.has(unit.id)).map(unit => ({
    id: unit.id,
    name: unit.name,
    risks: unit.risks.map((label, i) => ({id: `${unit.id}.${i}`, label})).filter(risk => keys.has(risk.id)).map(risk => newRisk(risk.id, risk.label)),
  }));
}

/** Fréquence × gravité (1 à 16), ou null tant que l’une des deux n’est pas notée. */
export function riskScore(risk) {
  const f = scaleOrNull(risk?.frequency, FREQUENCY_LABELS), g = scaleOrNull(risk?.gravity, GRAVITY_LABELS);
  return f && g ? f * g : null;
}

export function riskLevel(score) {
  if (!Number.isFinite(score)) return 'none';
  return score >= 9 ? 'high' : score >= 4 ? 'medium' : 'low';
}

/** Liste des messages d’erreur (vide si valide). Ne modifie rien. */
export function validateDuer({headcount, units = []} = {}) {
  const errors = [];
  const n = Number(headcount);
  if (!Number.isInteger(n) || n < 0 || n > 999) errors.push('Indiquez le nombre de salariés (0 si vous n’en avez pas).');
  if (!units.length) errors.push('Ajoutez au moins une unité de travail.');
  for (const unit of units) {
    if (!clip(unit.name, 80)) errors.push('Chaque unité a besoin d’un nom.');
    for (const risk of unit.risks || []) {
      if (!clip(risk.label, 200)) errors.push(`Un risque de « ${clip(unit.name, 80)} » n’a pas de libellé.`);
      if (risk.frequency != null && riskScore({frequency: risk.frequency, gravity: 1}) == null) errors.push(`Fréquence invalide : ${risk.label}.`);
      if (risk.gravity != null && riskScore({frequency: 1, gravity: risk.gravity}) == null) errors.push(`Gravité invalide : ${risk.label}.`);
      if (risk.dueDate && !validDay(risk.dueDate)) errors.push(`Date de mesure invalide : ${risk.label}.`);
    }
  }
  return errors;
}

/** Risques de toutes les unités, à traiter en premier : mesures en retard, puis fréquence × gravité décroissante, puis non notés. */
export function prioritizedRisks(duer, {today = localIso()} = {}) {
  const rows = [];
  for (const unit of duer?.units || []) {
    for (const risk of unit.risks || []) {
      const score = riskScore(risk);
      const overdue = Boolean(risk.planned && risk.dueDate && !risk.doneAt && risk.dueDate < today);
      rows.push({unitId: unit.id, unitName: unit.name, risk, score, level: riskLevel(score), overdue});
    }
  }
  return rows.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.score ?? -1) - (a.score ?? -1)
    || a.unitName.localeCompare(b.unitName, 'fr') || a.risk.label.localeCompare(b.risk.label, 'fr'));
}

export function duerSummary(duer, {today = localIso()} = {}) {
  const rows = prioritizedRisks(duer, {today});
  return {
    headcount: Math.max(0, Math.round(Number(duer?.headcount)) || 0),
    units: (duer?.units || []).length,
    risks: rows.length,
    scored: rows.filter(r => r.score != null).length,
    planned: rows.filter(r => clip(r.risk.planned, 1)).length,
    done: rows.filter(r => r.risk.doneAt).length,
    overdue: rows.filter(r => r.overdue).length,
  };
}

/** Enregistrement courant (le plus récemment modifié), ou null. */
export function currentDuer(state) {
  return farmRecords(state, DUER_KIND).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
}

/** Versions figées, la plus récente en premier. */
export function duerVersions(state) {
  return farmRecords(state, DUER_VERSION_KIND).sort((a, b) => Number(b.number) - Number(a.number));
}

export function nextVersionNumber(state) {
  const numbers = duerVersions(state).map(v => Number(v.number) || 0);
  return (numbers.length ? Math.max(...numbers) : 0) + 1;
}

/** Charge utile figée d’une version. Lève une erreur si la raison est absente : elle est obligatoire. */
export function versionPayload(duer, {number, at = Date.now(), by = '', reason = '', today = localIso(new Date(at))} = {}) {
  const why = clip(reason, 300);
  if (why.length < 3) throw new Error('Indiquez la raison de cette version, en une phrase.');
  if (!Number.isInteger(number) || number < 1) throw new Error('Numéro de version invalide.');
  const snapshot = JSON.parse(JSON.stringify({headcount: duer?.headcount ?? 0, units: duer?.units || []}));
  return {number, at, by: clip(by, 60), reason: why, snapshot, summary: duerSummary({...duer, ...snapshot}, {today})};
}

/** Lignes courtes pour le carnet terrain (publié dans fieldAccess.board.docs). Aucune donnée client, prix ou téléphone. */
export function duerBoardDoc(state) {
  const duer = currentDuer(state);
  if (!duer) return null;
  const latest = duerVersions(state)[0] || null;
  const lines = [{t: 'p', x: latest ? `Version ${latest.number} du ${localDate(latest.at)}` : 'Document en cours de rédaction'}];
  for (const unit of duer.units || []) {
    lines.push({t: 'h', x: clip(unit.name, 80)});
    for (const risk of unit.risks || []) {
      const measures = [risk.existing && `Prévention : ${clip(risk.existing, 200)}`, risk.planned && `Prévu : ${clip(risk.planned, 200)}`].filter(Boolean);
      lines.push({t: 'li', x: clip([risk.label, ...measures].join(' · '), 300)});
    }
  }
  return {id: 'duer', version: latest ? Number(latest.number) : 0, title: 'Document unique (DUERP)', lines: lines.slice(0, 200)};
}

/** Blocs pour flowPdf (pdf-lite.js). version null = état courant du document. */
export function duerPdfBlocks(duer, {version = null, farm = '', today = localIso()} = {}) {
  const units = version ? version.snapshot?.units || [] : duer?.units || [];
  const blocks = [
    {type: 'h1', text: 'Document unique d’évaluation des risques'},
    {type: 'p', text: `Exploitation : ${farm || '—'}`},
    {type: 'p', text: version ? `Version ${version.number} du ${localDate(version.at)} · ${version.reason}` : `État au ${localDate(today)} (non figé)`, bold: true},
  ];
  const rows = prioritizedRisks({units}, {today});
  for (const unit of units) {
    blocks.push({type: 'h3', text: clip(unit.name, 80)});
    if (!(unit.risks || []).length) blocks.push({type: 'p', text: 'Aucun risque retenu.', muted: true});
    for (const risk of unit.risks || []) {
      const row = rows.find(r => r.risk.id === risk.id && r.unitId === unit.id);
      const scored = row?.score != null ? `fréquence ${FREQUENCY_LABELS[risk.frequency]}, gravité ${GRAVITY_LABELS[risk.gravity]} (niveau ${LEVEL_LABELS[row.level]})` : 'non noté';
      blocks.push({type: 'li', text: `${risk.label} : ${scored}`});
      blocks.push({type: 'p', small: true, muted: true, text: `Prévention existante : ${clip(risk.existing, 400) || 'non renseignée'}`});
      if (clip(risk.planned, 1)) blocks.push({type: 'p', small: true, muted: true, text: `Mesure prévue : ${clip(risk.planned, 400)}${risk.dueDate ? ` (avant le ${localDate(risk.dueDate)})` : ''}${risk.doneAt ? ' · faite' : ''}`});
    }
  }
  blocks.push({type: 'note', text: DUER_RETENTION_NOTE});
  blocks.push({type: 'p', small: true, muted: true, text: DUER_SOURCE_NOTE});
  return blocks;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/** Avis d’affichage imprimable : où et par qui le document peut être consulté (R4121-4). Texte échappé. */
export function duerNoticeHtml({farm = '', contact = '', lastDate = ''} = {}) {
  const title = 'Avis d’affichage : document unique d’évaluation des risques';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>`
    + `<h1>Document unique d’évaluation des risques</h1>`
    + `<p><strong>${esc(farm || 'Exploitation')}</strong>${lastDate ? ` · dernière mise à jour : ${esc(lastDate)}` : ''}</p>`
    + `<p>Le document unique d’évaluation des risques professionnels de cette exploitation est tenu à votre disposition.</p>`
    + `<p>Pour le consulter, adressez-vous à : ${esc(contact || '……………………………………')}.</p>`
    + `<p>Il peut être consulté par : les salariés ; les anciens salariés, pour les versions qui couvrent la période où ils ont travaillé ici ; `
    + `les membres du CSE, s’il en existe un ; le service de prévention et de santé au travail ; les agents de l’inspection du travail ; `
    + `les agents des services de prévention de la sécurité sociale.</p>`
    + `<p>${esc(DUER_SOURCE_NOTE)}</p></body></html>`;
}

/** Résumé par unité pour une fiche d’équipe : risques, prévention existante, mesures prévues et leur date. */
export function unitSheets(duer, {today = localIso()} = {}) {
  return (duer?.units || []).map(unit => ({
    id: unit.id,
    name: unit.name,
    risks: (unit.risks || []).map(risk => {
      const score = riskScore(risk);
      return {id: risk.id, label: risk.label, level: riskLevel(score), existing: risk.existing || '', planned: risk.planned || '',
        dueDate: risk.dueDate || '', done: Boolean(risk.doneAt), overdue: Boolean(risk.planned && risk.dueDate && !risk.doneAt && risk.dueDate < today)};
    }),
  }));
}
