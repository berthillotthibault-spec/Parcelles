// Registre phytosanitaire 2027 (format officiel) : ce qui manque, saisie sur place, corrections, exports et envoi
// au client. Module différé (openLegalRegister) : rien n'est chargé au démarrage. Données lues via app-context.
import {ctx} from './app-context.js';
import {escapeHtml as e, downloadBlob} from './utils.js';
import {loadSheet} from './lazy-styles.js';
import {flowPdf, pdfFile} from './pdf-lite.js';
import {labelPoint} from './map-labels.js';
import {saveSettings} from './invoices.js';
import {applyFix, farmGaps, fixFor, fixGroups} from './register-gaps.js';
import {openCatchup} from './register-catchup-ui.js';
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
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const EXPORTS = {csv: 'text/csv;charset=utf-8', xml: 'application/xml;charset=utf-8', json: 'application/json'};

/** Ouvre le registre 2027 (année civile, client facultatif). */
export function openLegalRegister({year = null, clientId = ''} = {}) {
  loadSheet('phyto-register.css');
  view.year = Number(year) || new Date().getFullYear();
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

// Ce que la ferme elle-même ne sait pas encore manquera à tous ses prochains traitements : on le demande avec le reste.
function gapsOf(state, summary) {
  const listed = summary.missing.map(m => ({...m, unit: 'traitement'}));
  if (view.clientId) return listed;
  return [...listed, ...farmGaps(state).filter(g => !listed.some(m => m.label === g.label))];
}

// ---- Ce qui manque : chaque ligne se déplie sur sa réponse ------------------------------------------------------

const errorLine = '<p class="form-error" role="alert" hidden></p>';

function fixInput(fix, group, index) {
  const name = `fix-${index}`, label = `${group.label} : ${group.detail}`;
  if (fix.input === 'choice') return `<select name="${name}" data-pr-key="${e(group.key)}" aria-label="${e(label)}"><option value="">—</option>${fix.options.map(o =>
    `<option${o === group.value ? ' selected' : ''}>${e(o)}</option>`).join('')}</select>`;
  const mode = fix.input === 'date' ? 'type="date"' : fix.input === 'text' ? 'type="text"' : `type="text" inputmode="${fix.input}"`;
  return `<input name="${name}" data-pr-key="${e(group.key)}" ${mode} autocomplete="off" aria-label="${e(label)}" placeholder="${fix.input === 'date' ? '' : e(fix.help)}" value="${e(group.value)}">`;
}

function fixBody(gap, rows, state) {
  const fix = fixFor(gap.label);
  if (fix.target === 'farm') return farmHtml(state);
  if (fix.target === 'clients') return clientsHtml(state, new Set(rows.filter(r => r.missing.includes(gap.label)).map(r => r.client?.id || r.parcel?.clientId)));
  if (fix.need === 'bio') return `<p class="pr-note">L’agriculture biologique se note parcelle par parcelle. Une réponse suffit si toute la ferme est conduite de la même façon.</p>
    <div class="pr-bulk"><button type="button" class="button primary" data-pr-bio="non">Aucune en bio</button>
      <button type="button" class="button secondary" data-pr-bio="oui">Toutes en bio</button>
      <button type="button" class="button secondary" data-pr-open-parcels>Selon la parcelle</button></div>`;
  if (fix.target === 'parcels') return `<p class="pr-note">Le contour de la parcelle suffit. Sans contour, il faut son îlot, son numéro et le code de sa commune.</p>
    <button type="button" class="button primary" data-pr-open-parcels>Ouvrir les parcelles</button>`;
  const groups = fixGroups(rows, gap.label, state);
  return `<form class="pr-fix-form" data-pr-fix="${e(gap.label)}" novalidate>${groups.map((g, i) =>
    `<label class="pr-answer"><span>${e(g.label)}<small>${e(g.detail)}</small></span>${fixInput(fix, g, i)}</label>`).join('')}
    ${errorLine}<button class="button primary" type="submit">Enregistrer</button></form>`;
}

function missingHtml(gaps, rows, state) {
  if (!gaps.length) return '';
  return `<section class="pr-missing" aria-label="Ce qui manque"><h3>Ce qui manque</h3>${gaps.map((gap, i) =>
    `<details class="pr-fix" data-pr-label="${e(gap.label)}"${i ? '' : ' open'}><summary><span>${e(gap.label)}</span><span class="pr-count">${gap.unit ? plural(gap.count, gap.unit) : 'à renseigner'}</span></summary>
      <div class="pr-fix-body">${fixBody(gap, rows, state)}</div></details>`).join('')}</section>`;
}

// ---- Fiches de la ferme (repliées : elles servent surtout à corriger une réponse) --------------------------------

function farmHtml(state) {
  return `<form class="pr-fix-form" data-pr-form="farm" novalidate>
    <div class="form-grid"><label>SIRET de l’exploitation (14 chiffres)<input name="siret" inputmode="numeric" autocomplete="off" value="${e(holderSiret(state))}"></label></div>
    <p class="pr-note">Le même que sur vos factures : il n’est saisi qu’une fois.</p>
    ${errorLine}<button class="button primary" type="submit">Enregistrer le SIRET</button></form>`;
}

function parcelsHtml(state) {
  const parcels = activeParcels(state);
  if (!parcels.length) return '';
  const lines = parcels.map(p => `<fieldset class="pr-parcel" data-pr-parcel="${e(p.id)}"><legend>${e(p.nom || p.name || 'Parcelle')}</legend>
    <div class="form-grid pr-grid">
      <label>Îlot<input name="ilot-${e(p.id)}" inputmode="numeric" maxlength="4" value="${e(ilotOf(p) || p.ilot || '')}"></label>
      <label>N° de parcelle<input name="num-${e(p.id)}" inputmode="numeric" maxlength="3" value="${e(parcelNumberOf(p))}"></label>
      <label>Code commune (INSEE)<input name="insee-${e(p.id)}" maxlength="5" value="${e(inseeOf(p))}"></label>
      <button type="button" class="pr-link" data-pr-insee="${e(p.id)}">Trouver le code commune</button>
      <label>Conduite<select name="bio-${e(p.id)}">
        <option value="">Non renseigné</option><option value="oui"${p.bio === true ? ' selected' : ''}>Bio</option><option value="non"${p.bio === false ? ' selected' : ''}>Non bio</option>
      </select></label>
      <label>Bio depuis<input type="date" name="since-${e(p.id)}" value="${e(String(p.bioSince || '').slice(0, 10))}"></label>
    </div></fieldset>`).join('');
  return `<form class="pr-fix-form" data-pr-form="parcels" novalidate>
    <p class="pr-note">Îlot et numéro : inscrits sur le registre parcellaire graphique (RPG). Sans RPG, le registre utilise un point GPS de la parcelle.</p>
    <p class="pr-note">Pour trouver le code commune, le point central de la parcelle est envoyé à geo.api.gouv.fr (service de l’État). Aucun nom ni identifiant n’est envoyé.</p>
    ${lines}
    ${errorLine}<button class="button primary" type="submit">Enregistrer les parcelles</button></form>`;
}

function clientsHtml(state, only = null) {
  const clients = activeClients(state).filter(c => !only || only.has(c.id));
  if (!clients.length) return only ? '<p class="pr-note">Rattachez d’abord la parcelle à un client, dans sa fiche.</p>' : '';
  const lines = clients.map(c => `<label>SIRET de ${e(c.name || 'client')}<input name="siret-${e(c.id)}" inputmode="numeric" maxlength="14"
    value="${e(/^\d{14}$/.test(String(c.siren || '').replace(/\s+/g, '')) ? String(c.siren).replace(/\s+/g, '') : '')}"></label>`).join('');
  return `<form class="pr-fix-form" data-pr-form="clients" novalidate>
    <p class="pr-note">Pour une parcelle travaillée en prestation, le client est inscrit comme bénéficiaire du traitement.</p>
    <div class="form-grid">${lines}</div>
    ${errorLine}<button class="button primary" type="submit">Enregistrer les SIRET des clients</button></form>`;
}

const fold = (id, title, detail, body) => body ? `<details class="pr-fold" id="${id}"><summary><span>${title}</span><span class="pr-count">${detail}</span></summary><div class="pr-fix-body">${body}</div></details>` : '';

function rowsHtml(rows) {
  if (!rows.length) return '';
  const lines = rows.map(r => {
    const last = r.corrections.at(-1);
    const state = r.missing.length ? `<span class="pr-todo">À compléter : ${e(r.missing.join(', '))}</span>` : '<span class="pr-ready">Prêt</span>';
    const corr = r.corrections.length ? `<span class="pr-corr">Corrigé ${r.corrections.length} fois · ${e(frTime(last.at))} : ${e(last.reason)}</span>` : '';
    const text = `<strong>${e(r.cells.dateIntervention)} · ${e(r.cells.nomProduit || 'Produit à compléter')}</strong><span>${e(r.parcel?.nom || '—')}${r.deleted ? ' (supprimé, conservé)' : ''}</span>${state}${corr}`;
    return r.deleted ? `<li><div class="pr-row">${text}</div></li>` : `<li><button type="button" class="pr-row" data-action="edit-work" data-id="${e(r.id)}">${text}</button></li>`;
  }).join('');
  return `<ul class="pr-list">${lines}</ul>`;
}

function statusHtml(summary, gaps) {
  const {ready, total} = summary, percent = total ? Math.round(ready / total * 100) : 0;
  const rule = view.year >= 2027 ? `Format électronique obligatoire, au plus tard le 31 janvier ${view.year + 1}. À conserver 5 ans.`
    : 'Format électronique obligatoire à partir des traitements de 2027.';
  const line = total ? `<strong>${plural(ready, 'prêt')}</strong> sur ${plural(total, 'traitement')}`
    : gaps.length ? '<strong>Aucun traitement noté.</strong> Préparez la ferme pour le premier.' : '<strong>Aucun traitement noté.</strong> La ferme est prête pour le premier.';
  return `<section class="pr-state${total && ready === total && !gaps.length ? ' is-done' : ''}"><p class="pr-status" aria-live="polite">${line}</p>
    ${total ? `<div class="pr-bar" aria-hidden="true"><i style="inline-size:${percent}%"></i></div>` : ''}<p class="pr-note">${rule}</p></section>`;
}

function footerHtml(client, total) {
  if (!total) return '';
  const button = (kind, label, main) => `<button type="button" class="button ${main ? 'primary' : 'secondary'}" ${kind === 'send' ? 'data-pr-send' : `data-pr-export="${kind}"`}>${label}</button>`;
  return `${client ? button('send', 'Envoyer au client', true) : ''}${button('csv', `Exporter le registre ${view.year}`, !client)}${client ? '' : button('pdf', 'PDF lisible')}`;
}

// 10.65 : deux boutons au pied, les autres formats en fin de page.
function formatsHtml(client, total) {
  const row = (kind, label, detail) => `<button type="button" class="menu-row" data-pr-export="${kind}"><span><strong>${label}</strong><small>${detail}</small></span><b aria-hidden="true">›</b></button>`;
  return total ? `<section class="more-links"><h3>Autres formats</h3><div class="stack-list">${client ? row('pdf', 'PDF lisible', 'À relire ou à imprimer') : ''}${row('xml', 'Fichier XML', 'Même contenu, pour un logiciel')}${row('json', 'Fichier JSON', 'Même contenu, pour un logiciel')}</div></section>` : '';
}

function render() {
  const state = ctx.state(), rows = currentRows(), summary = legalSummary(rows), gaps = gapsOf(state, summary);
  const clients = activeClients(state), client = clients.find(c => c.id === view.clientId), parcels = activeParcels(state);
  const body = `${statusHtml(summary, gaps)}
    <div class="pr-top form-grid">
      <label>Année <select name="year" data-pr-year>${yearOptions().map(y => `<option value="${y}"${y === view.year ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
      ${clients.length ? `<label>Client <select name="client" data-pr-client><option value="">Toute la ferme</option>${clients.map(c =>
        `<option value="${e(c.id)}"${c.id === view.clientId ? ' selected' : ''}>${e(c.name || 'Client')}</option>`).join('')}</select></label>` : ''}
    </div>
    ${missingHtml(gaps, rows, state)}
    <button type="button" class="pr-paper" data-pr-paper><span><strong>Recopier un registre papier</strong><small>Une ligne du cahier à la fois, plusieurs parcelles d’un coup</small></span></button>
    ${fold('pr-rows', `Traitements ${view.year}`, String(rows.length), rowsHtml(rows))}
    ${fold('pr-farm', 'Exploitation', holderSiret(state) ? 'SIRET enregistré' : 'SIRET à renseigner', farmHtml(state))}
    ${fold('pr-parcels', 'Parcelles', String(parcels.length), parcelsHtml(state))}
    ${fold('pr-clients', 'Clients (prestations)', String(clients.length), clientsHtml(state))}
    ${client?.legalRegisterSentAt ? `<p class="pr-note">Dernier envoi à ce client : ${e(frTime(client.legalRegisterSentAt))}</p>` : ''}
    ${formatsHtml(client, summary.total)}
    <p class="pr-note pr-source">${LEGAL_COLUMNS.length} colonnes officielles, dans l’ordre de la notice. Source : ${e(LEGAL_SOURCE)} Les traitements de semences et les semis (tableaux C et D) ne sont pas couverts.</p>`;
  ctx.modal('Registre officiel 2027', `Registre phytosanitaire au format officiel, année ${view.year}`, body, footerHtml(client, summary.total), 'page');
  bind();
}

function openFold(id) {
  const box = document.getElementById(id);
  if (!box) return;
  box.open = true; box.scrollIntoView({block: 'start'});
  const empty = [...box.querySelectorAll('input:not([type="date"]), select')].find(el => !el.value);
  empty?.focus({preventScroll: false});
}

function fail(box, message) {
  const err = box?.querySelector('.form-error');
  if (err) { err.textContent = message; err.hidden = false; } else ctx.toast(message, 'error');
}

function bind() {
  const all = (sel, type, run) => document.querySelectorAll(sel).forEach(el => el.addEventListener(type, run));
  $('[data-pr-year]')?.addEventListener('change', ev => { view.year = Number(ev.target.value); render(); });
  $('[data-pr-client]')?.addEventListener('change', ev => { view.clientId = ev.target.value; render(); });
  all('[data-pr-form="farm"]', 'submit', saveFarm);
  all('[data-pr-form="parcels"]', 'submit', saveParcels);
  all('[data-pr-form="clients"]', 'submit', saveClients);
  all('[data-pr-fix]', 'submit', saveFix);
  all('[data-pr-bio]', 'click', ev => saveBio(ev.currentTarget.dataset.prBio === 'oui'));
  all('[data-pr-open-parcels]', 'click', () => openFold('pr-parcels'));
  all('[data-pr-insee]', 'click', ev => findInsee(ev.currentTarget));
  all('[data-pr-export]', 'click', ev => exportFile(ev.currentTarget.dataset.prExport));
  $('[data-pr-send]')?.addEventListener('click', sendToClient);
  $('[data-pr-paper]')?.addEventListener('click', () => openCatchup({year: view.year, onBack: () => render()}));
}

/** Une réponse, tous les traitements concernés : la trace de correction est écrite par le Store, comme pour toute modification. */
async function saveFix(ev) {
  ev.preventDefault();
  const form = ev.currentTarget, label = form.dataset.prFix, state = ctx.state();
  const values = Object.fromEntries([...form.querySelectorAll('[data-pr-key]')].map(el => [el.dataset.prKey, el.value]));
  const {works, error} = applyFix(currentRows(), label, values, state);
  if (error) return fail(form, error);
  if (!works.length) return fail(form, 'Remplissez au moins une ligne.');
  try {
    await ctx.store.upsertMany('interventions', works, {label: `Registre complété : ${label.replace(/ \(.*\)$/, '')}`, reason: 'Complément du registre'});
    ctx.toast(plural(works.length, 'traitement complété', 'traitements complétés') + '.'); render();
  } catch (err) { fail(form, err?.message || 'Traitements non enregistrés.'); }
}

/** Conduite de toutes les parcelles encore sans réponse : celles déjà renseignées ne changent pas. */
async function saveBio(bio) {
  const changed = activeParcels(ctx.state()).filter(p => p.bio === null || p.bio === undefined).map(p => ({...p, bio}));
  if (!changed.length) return;
  try {
    await ctx.store.upsertMany('parcelles', changed, {label: `Registre : ${bio ? 'parcelles en bio' : 'parcelles non bio'}`});
    ctx.toast(`${plural(changed.length, 'parcelle')} ${bio ? 'en bio' : 'non bio'}.`); render();
  } catch (error) { ctx.toast(error?.message || 'Parcelles non enregistrées.', 'error'); }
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
  const meta = {year: view.year, exportedAt: stamp}, content = {csv: () => legalCsv(rows), xml: () => legalXml(rows, meta), json: () => legalJson(rows, meta)}[kind];
  downloadBlob(`${base}.${kind}`, content ? new Blob([content()], {type: EXPORTS[kind]}) : pdfFile(pdfBytes(rows, stamp), base));
  ctx.toast(`Fichier ${kind.toUpperCase()} téléchargé.`);
  // L'accueil rappelle en janvier l'année finie, jusqu'à son export complet (toute la ferme, format électronique).
  if (content && !view.clientId) ctx.store.setPreferences({registerExports: {...ctx.state().preferences?.registerExports, [view.year]: Date.now()}}).catch(() => {});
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
