// Registre phytosanitaire 2027 (format officiel) : ce qui manque, saisie sur place, corrections, exports et envoi
// au client. Module différé (openLegalRegister) : rien n'est chargé au démarrage. Données lues via app-context.
import {ctx} from './app-context.js';
import {escapeHtml as e, downloadBlob} from './utils.js';
import {loadSheet} from './lazy-styles.js';
import {flowPdf, pdfFile} from './pdf-lite.js';
import {labelPoint} from './map-labels.js';
import {saveSettings} from './invoices.js';
import {
  LEGAL_SOURCE, LEGAL_COLUMNS, legalRows, legalSummary, legalCsv, legalXml, legalJson, legalPdfBlocks, holderSiret, ilotOf,
  parcelNumberOf, inseeOf
} from './phyto-register.js';

const $ = (sel, root = document) => root.querySelector(sel);
const GEO_URL = 'https://geo.api.gouv.fr/communes';
const view = {year: new Date().getFullYear(), clientId: ''};

const activeParcels = state => (state.parcelles || []).filter(p => !p.deletedAt && !p.archived);
const activeClients = state => (state.clients || []).filter(c => !c.deletedAt);
const frTime = ms => new Date(Number(ms)).toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit', year: 'numeric'});

/** Ouvre le registre 2027 (année civile, client facultatif). */
export function openLegalRegister({year = null, clientId = ''} = {}) {
  loadSheet('phyto-register.css');
  if (year) view.year = Number(year);
  view.clientId = clientId || '';
  render();
}

function currentRows() {
  return legalRows(ctx.state(), {year: view.year, clientId: view.clientId});
}

function yearOptions() {
  const current = new Date().getFullYear();
  return [current + 1, current, current - 1, current - 2].filter(y => y >= 2026);
}

function missingHtml(summary) {
  if (!summary.total) return '<p class="pr-empty">Aucun traitement terminé pour cette période.</p>';
  if (!summary.missing.length) return '<p class="pr-ok">Tous les traitements ont les champs obligatoires.</p>';
  return `<div class="pr-missing"><h3>Ce qui manque</h3><ul>${summary.missing.map(m =>
    `<li>${e(m.label)} <span class="pr-count">${m.count} traitement${m.count > 1 ? 's' : ''}</span></li>`).join('')}</ul></div>`;
}

function farmHtml(state) {
  return `<form class="pr-block" id="pr-farm-form" novalidate><h3>Exploitation</h3>
    <label>SIRET de l’exploitation (14 chiffres)<input name="siret" inputmode="numeric" autocomplete="off" value="${e(holderSiret(state))}"></label>
    <p class="pr-note">Enregistré avec les paramètres de facturation, seul endroit où il est saisi.</p>
    <button class="button primary" type="submit">Enregistrer le SIRET</button><p class="form-error" hidden></p></form>`;
}

function parcelsHtml(state) {
  const parcels = activeParcels(state);
  if (!parcels.length) return '';
  const lines = parcels.map(p => `<tr data-pr-parcel="${e(p.id)}">
    <th scope="row">${e(p.nom || p.name || 'Parcelle')}</th>
    <td><input name="ilot-${e(p.id)}" inputmode="numeric" maxlength="4" value="${e(ilotOf(p) || p.ilot || '')}" aria-label="Îlot de ${e(p.nom || '')}"></td>
    <td><input name="num-${e(p.id)}" inputmode="numeric" maxlength="3" value="${e(parcelNumberOf(p))}" aria-label="N° de parcelle de ${e(p.nom || '')}"></td>
    <td><input name="insee-${e(p.id)}" maxlength="5" value="${e(inseeOf(p))}" aria-label="Code commune de ${e(p.nom || '')}">
      <button type="button" class="pr-link" data-pr-insee="${e(p.id)}">Trouver le code commune</button></td>
    <td><select name="bio-${e(p.id)}" aria-label="Conduite biologique de ${e(p.nom || '')}">
      <option value="">Non renseigné</option><option value="oui"${p.bio === true ? ' selected' : ''}>Bio</option><option value="non"${p.bio === false ? ' selected' : ''}>Non bio</option>
    </select></td>
    <td><input type="date" name="since-${e(p.id)}" value="${e(String(p.bioSince || '').slice(0, 10))}" aria-label="Bio depuis, pour ${e(p.nom || '')}"></td>
  </tr>`).join('');
  return `<form class="pr-block" id="pr-parcels-form" novalidate><h3>Parcelles</h3>
    <p class="pr-note">Îlot et numéro : inscrits sur le registre parcellaire graphique (RPG). Sans RPG, le registre demande un point GPS à la place.</p>
    <div class="pr-bulk"><button type="button" class="button secondary" data-pr-bio="oui">Tout en bio</button>
      <button type="button" class="button secondary" data-pr-bio="non">Rien en bio</button></div>
    <p class="pr-note" id="pr-insee-note">Pour trouver le code commune, le point central de la parcelle est envoyé à geo.api.gouv.fr (service de l’État). Aucun nom ni identifiant n’est envoyé.</p>
    <div class="pr-table-wrap"><table class="pr-table"><thead><tr><th scope="col">Parcelle</th><th scope="col">Îlot</th><th scope="col">N°</th>
    <th scope="col">Commune (INSEE)</th><th scope="col">Mode</th><th scope="col">Bio depuis</th></tr></thead><tbody>${lines}</tbody></table></div>
    <button class="button primary" type="submit">Enregistrer les parcelles</button><p class="form-error" hidden></p></form>`;
}

function clientsHtml(state) {
  const clients = activeClients(state);
  if (!clients.length) return '';
  const lines = clients.map(c => `<tr><th scope="row">${e(c.name || 'Client')}</th><td><input name="siret-${e(c.id)}" inputmode="numeric" maxlength="14"
    value="${e(/^\d{14}$/.test(String(c.siren || '').replace(/\s+/g, '')) ? String(c.siren).replace(/\s+/g, '') : '')}" aria-label="SIRET de ${e(c.name || '')}"></td></tr>`).join('');
  return `<form class="pr-block" id="pr-clients-form" novalidate><h3>Clients (prestations)</h3>
    <p class="pr-note">Seulement pour les parcelles travaillées en prestation : le SIRET à 14 chiffres du client est inscrit comme bénéficiaire.</p>
    <table class="pr-table"><tbody>${lines}</tbody></table>
    <button class="button primary" type="submit">Enregistrer les SIRET des clients</button><p class="form-error" hidden></p></form>`;
}

function rowsHtml(rows) {
  if (!rows.length) return '';
  const lines = rows.map(r => {
    const last = r.corrections.at(-1);
    const fix = r.missing.length ? `<span class="pr-todo">À compléter : ${e(r.missing.join(', '))}</span>` : '<span class="pr-ready">Prêt pour 2027</span>';
    const corr = r.corrections.length ? `<span class="pr-corr">Corrigé ${r.corrections.length} fois · ${e(frTime(last.at))} : ${e(last.reason)}</span>` : '';
    return `<tr><td>${e(r.cells.dateIntervention)}</td><td>${e(r.cells.nomProduit || '—')}</td><td>${e(r.parcel?.nom || '—')}${r.deleted ? ' <em>(supprimé, conservé)</em>' : ''}</td>
      <td>${fix}</td><td>${corr}</td></tr>`;
  }).join('');
  return `<div class="pr-block"><h3>Traitements ${view.year}</h3><div class="pr-table-wrap"><table class="pr-table"><thead><tr>
    <th scope="col">Date</th><th scope="col">Produit</th><th scope="col">Parcelle</th><th scope="col">État</th><th scope="col">Corrections</th></tr></thead>
    <tbody>${lines}</tbody></table></div></div>`;
}

function render() {
  const state = ctx.state();
  const rows = currentRows();
  const summary = legalSummary(rows);
  const clients = activeClients(state);
  const client = clients.find(c => c.id === view.clientId);
  const body = `<div class="pr-top">
      <label>Année <select name="year" data-pr-year>${yearOptions().map(y => `<option value="${y}"${y === view.year ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
      <label>Client <select name="client" data-pr-client><option value="">Tous les traitements</option>${clients.map(c =>
        `<option value="${e(c.id)}"${c.id === view.clientId ? ' selected' : ''}>${e(c.name || 'Client')}</option>`).join('')}</select></label>
    </div>
    <p class="pr-status" aria-live="polite"><strong>${summary.ready} prêt${summary.ready > 1 ? 's' : ''} pour ${view.year}</strong> sur ${summary.total} traitement${summary.total > 1 ? 's' : ''}.
      ${view.year >= 2027 ? 'Format électronique obligatoire pour les utilisations de 2027 (échéance : 31 janvier de l’année suivante).' : 'Format électronique non obligatoire pour les utilisations antérieures à 2027.'}</p>
    ${missingHtml(summary)}
    ${farmHtml(state)}${parcelsHtml(state)}${clientsHtml(state)}${rowsHtml(rows)}
    <div class="pr-block pr-export"><h3>Exporter</h3>
      <div class="pr-buttons"><button type="button" class="button secondary" data-pr-export="csv">CSV</button>
        <button type="button" class="button secondary" data-pr-export="xml">XML</button>
        <button type="button" class="button secondary" data-pr-export="json">JSON</button>
        <button type="button" class="button primary" data-pr-export="pdf">PDF lisible</button>
        ${client ? '<button type="button" class="button primary" data-pr-send>Envoyer au client</button>' : ''}</div>
      <p class="pr-note">Champs officiels : ${LEGAL_COLUMNS.length} colonnes dans l’ordre de la notice. Source : ${e(LEGAL_SOURCE)}</p>
      ${client?.legalRegisterSentAt ? `<p class="pr-note">Dernier envoi à ce client : ${e(frTime(client.legalRegisterSentAt))}</p>` : ''}</div>
    <p class="pr-note">Traitements de semences et semis (tableaux C et D de la notice) : non couverts par cet écran.</p>`;
  ctx.modal('Registre phytosanitaire', `Format officiel ${view.year}`, body,
    '<button class="button secondary" type="button" data-action="close-modal">Fermer</button>', 'page');
  bind();
}

function fail(box, message) {
  const err = box?.querySelector('.form-error');
  if (err) { err.textContent = message; err.hidden = false; } else ctx.toast(message, 'error');
}

function bind() {
  $('[data-pr-year]')?.addEventListener('change', ev => { view.year = Number(ev.target.value); render(); });
  $('[data-pr-client]')?.addEventListener('change', ev => { view.clientId = ev.target.value; render(); });
  $('#pr-farm-form')?.addEventListener('submit', saveFarm);
  $('#pr-parcels-form')?.addEventListener('submit', saveParcels);
  $('#pr-clients-form')?.addEventListener('submit', saveClients);
  document.querySelectorAll('[data-pr-bio]').forEach(b => b.addEventListener('click', () => {
    const value = b.dataset.prBio === 'oui' ? 'oui' : 'non';
    document.querySelectorAll('#pr-parcels-form select').forEach(s => { s.value = value; });
  }));
  document.querySelectorAll('[data-pr-insee]').forEach(b => b.addEventListener('click', () => findInsee(b)));
  document.querySelectorAll('[data-pr-export]').forEach(b => b.addEventListener('click', () => exportFile(b.dataset.prExport)));
  $('[data-pr-send]')?.addEventListener('click', sendToClient);
}

async function saveFarm(ev) {
  ev.preventDefault();
  const form = ev.currentTarget, siret = String(form.elements.siret.value || '').replace(/\s+/g, '');
  if (!/^\d{14}$/.test(siret)) return fail(form, 'Le SIRET doit comporter 14 chiffres.');
  try { await saveSettings(ctx.store, {siret}, {partial: true}); ctx.toast('SIRET enregistré.'); render(); }
  catch (error) { fail(form, error?.message || 'SIRET non enregistré.'); }
}

async function saveParcels(ev) {
  ev.preventDefault();
  const form = ev.currentTarget, state = ctx.state(), changed = [];
  for (const p of activeParcels(state)) {
    const get = name => form.elements[`${name}-${p.id}`]?.value ?? '';
    const ilot = get('ilot').replace(/\s+/g, ''), num = get('num').replace(/\s+/g, ''), insee = get('insee').trim().toUpperCase();
    const bioChoice = get('bio'), since = get('since');
    if (ilot && !/^\d{1,4}$/.test(ilot)) return fail(form, `Îlot de « ${p.nom || 'parcelle'} » : 4 chiffres au plus.`);
    if (num && !/^\d{1,3}$/.test(num)) return fail(form, `N° de « ${p.nom || 'parcelle'} » : 3 chiffres au plus.`);
    if (insee && !/^(\d{5}|2[AB]\d{3})$/.test(insee)) return fail(form, `Code commune de « ${p.nom || 'parcelle'} » : 5 caractères (2A/2B en Corse).`);
    const bio = bioChoice === 'oui' ? true : bioChoice === 'non' ? false : null;
    const next = {...p, ilot, numParcelle: num, codeInsee: insee, bio, bioSince: bio === true && /^\d{4}-\d{2}-\d{2}$/.test(since) ? since : ''};
    if (['ilot', 'numParcelle', 'codeInsee', 'bio', 'bioSince'].some(k => String(p[k] ?? '') !== String(next[k] ?? ''))) changed.push(next);
  }
  if (!changed.length) return ctx.toast('Aucune modification à enregistrer.');
  try { await ctx.store.upsertMany('parcelles', changed, {label: 'Registre : îlots, numéros et bio des parcelles'}); ctx.toast('Parcelles enregistrées.'); render(); }
  catch (error) { fail(form, error?.message || 'Parcelles non enregistrées.'); }
}

async function saveClients(ev) {
  ev.preventDefault();
  const form = ev.currentTarget, changed = [];
  for (const c of activeClients(ctx.state())) {
    const siret = String(form.elements[`siret-${c.id}`]?.value || '').replace(/\s+/g, '');
    if (siret && !/^\d{14}$/.test(siret)) return fail(form, `SIRET de « ${c.name || 'client'} » : 14 chiffres.`);
    const current = /^\d{14}$/.test(String(c.siren || '')) ? String(c.siren) : '';
    const keepSiren = c.siren && !/^\d{14}$/.test(String(c.siren)) ? c.siren : '';
    if (siret !== current) changed.push({...c, siren: siret || keepSiren});
  }
  if (!changed.length) return ctx.toast('Aucune modification à enregistrer.');
  try { await ctx.store.upsertMany('clients', changed, {label: 'Registre : SIRET des clients'}); ctx.toast('SIRET des clients enregistrés.'); render(); }
  catch (error) { fail(form, error?.message || 'SIRET non enregistrés.'); }
}

/** Code commune à partir du centre de la parcelle. Requête seulement sur demande. */
async function findInsee(button) {
  const parcel = (ctx.state().parcelles || []).find(p => p.id === button.dataset.prInsee);
  const point = parcel?.geometry ? labelPoint(parcel.geometry) : null;
  if (!point) return ctx.toast('Pas de contour pour cette parcelle : indiquez le code commune à la main.', 'error');
  const [lon, lat] = point;
  button.disabled = true;
  try {
    const response = await fetch(`${GEO_URL}?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&fields=code,nom&format=json`);
    if (!response.ok) throw new Error('Service indisponible.');
    const [commune] = await response.json();
    if (!commune?.code) throw new Error('Commune introuvable.');
    const input = document.querySelector(`[name="insee-${CSS.escape(parcel.id)}"]`);
    if (input) input.value = commune.code;
    ctx.toast(`Commune trouvée : ${commune.nom} (${commune.code}). Enregistrez les parcelles pour la garder.`);
  } catch (error) {
    ctx.toast(error?.message || 'Code commune non trouvé : saisissez-le à la main.', 'error');
  } finally { button.disabled = false; }
}

function exportFile(kind) {
  const rows = currentRows();
  if (!rows.length) return ctx.toast('Aucun traitement à exporter pour cette période.', 'error');
  const stamp = new Date().toISOString().slice(0, 10), base = `registre-phyto-${view.year}${view.clientId ? '-client' : ''}`;
  if (kind === 'csv') downloadBlob(`${base}.csv`, new Blob([legalCsv(rows)], {type: 'text/csv;charset=utf-8'}));
  else if (kind === 'xml') downloadBlob(`${base}.xml`, new Blob([legalXml(rows, {year: view.year, exportedAt: stamp})], {type: 'application/xml;charset=utf-8'}));
  else if (kind === 'json') downloadBlob(`${base}.json`, new Blob([legalJson(rows, {year: view.year, exportedAt: stamp})], {type: 'application/json'}));
  else if (kind === 'pdf') downloadBlob(`${base}.pdf`, pdfFile(pdfBytes(rows, stamp), base));
  ctx.toast(`Fichier ${kind.toUpperCase()} téléchargé.`);
}

function pdfBytes(rows, stamp) {
  const state = ctx.state();
  return flowPdf(legalPdfBlocks(rows, {year: view.year, farm: state.exploitation || {}, today: stamp}),
    {title: `Registre phytosanitaire ${view.year}`, footer: 'Parcelles · registre phytosanitaire'});
}

/** Envoi au client par le composeur : CSV + PDF, date d'envoi gardée sur la fiche client. */
async function sendToClient() {
  const state = ctx.state(), client = activeClients(state).find(c => c.id === view.clientId);
  const rows = currentRows();
  if (!client || !rows.length) return ctx.toast('Aucun traitement à envoyer à ce client.', 'error');
  const stamp = new Date().toISOString().slice(0, 10), base = `registre-phyto-${view.year}-${(client.name || 'client').replace(/\W+/g, '-')}`;
  const csv = new File([legalCsv(rows)], `${base}.csv`, {type: 'text/csv'});
  const pdf = pdfFile(pdfBytes(rows, stamp), base);
  const messaging = await ctx.messaging?.();
  if (!messaging?.openComposer) return ctx.toast('Messagerie indisponible pour le moment.', 'error');
  const farm = state.exploitation?.nom || 'Exploitation';
  const result = await messaging.openComposer({
    recipients: [{name: client.name, email: client.billingEmail || client.email, phone: client.phone}],
    channel: 'auto', files: [csv, pdf],
    subject: `Registre phytosanitaire ${view.year} : ${farm}`,
    body: `Bonjour,\n\nVous trouverez ci-joint le registre des traitements phytosanitaires réalisés sur vos parcelles en ${view.year} `
      + `(fichier CSV et version PDF lisible).\n\nCordialement,\n${farm}`,
    context: {entity: 'clients', id: client.id, kind: 'register', label: `Registre ${view.year} · ${client.name || ''}`.trim()}
  });
  if (result?.sent) {
    await ctx.store.upsert('clients', {...client, legalRegisterSentAt: Date.now(), legalRegisterSentYear: view.year},
      {label: `Registre ${view.year} envoyé au client`});
    ctx.toast('Registre envoyé et daté sur la fiche client.');
    render();
  }
}
