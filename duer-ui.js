// 10.62 — Document unique (DUERP) : création guidée, éditeur des risques, versions figées, PDF, avis d’affichage,
// fiches par unité et « J’ai lu ». Module différé « duer » (lazy-modules.js), action open-duer. Préfixe de classes du-.
import {ctx} from './app-context.js';
import {html, raw} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {saveFarmRecord} from './farm-records.js';
import {haptic} from './motion.js';
import {flowPdf, sharePdf, pdfFile} from './pdf-lite.js';
import {openPrintableReport} from './reports.js';
import {acksFor, saveAck} from './read-acks.js';
import {localDate, localIso} from './utils.js';
import {
  DUER_KIND, DUER_SOURCES, DUER_RETENTION_NOTE, DUER_SOURCE_NOTE, FREQUENCY_LABELS, GRAVITY_LABELS, LEVEL_LABELS, SCALE_NOTE, WORK_UNITS,
  buildUnits, currentDuer, duerNoticeHtml, duerPdfBlocks, duerVersions, duerSummary, nextVersionNumber, prioritizedRisks,
  unitSheets, unitTemplates, validateDuer, versionPayload, newRisk,
} from './duer.js';
import {addYears, duerReviewInfo, DUER_YEARLY_FROM, DUER_NOTE} from './regulated-ops.js';

const $ = sel => document.querySelector(sel);
const fail = (message) => { const el = $('#du-error'); if (el) el.textContent = message; else ctx.toast(message, 'error'); };
const canWrite = (action = 'update') => { const s = ctx.store; return !s?.writeGuard || Boolean(s.writeGuard({entity: 'integrationImports', action, farmKind: DUER_KIND})); };
const identity = () => String(ctx.state().preferences?.teamIdentity || '').trim() || 'Exploitant';
const uidOf = () => ctx.sync?.user?.uid || 'local';
const farmName = () => ctx.state().exploitation?.nom || 'Mon exploitation';
const frDay = value => (value ? localDate(value) : '—');
const today = () => localIso();
const esc = value => String(value ?? '');
// Effectif vide = non renseigné (NaN), pas 0 salarié : Number('') vaudrait 0 et passerait la validation.
const readHeadcount = data => { const text = String(data.get('headcount') ?? '').trim(); return text === '' ? NaN : Number(text); };

const CSS = 'duer.css';
let listening = false;
let draft = null;      // création en cours : {headcount, unitIds, ticked, step}
let editing = null;    // éditeur : copie de travail des unités

const LEVEL_CLASS = {high: 'is-high', medium: 'is-medium', low: 'is-low', none: 'is-none'};
const selectOptions = (labels, current) => html`<option value="">—</option>${Object.entries(labels).map(([k, l]) => html`<option value="${k}" ${raw(Number(current) === Number(k) ? 'selected' : '')}>${k} · ${l}</option>`)}`;

function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit, true);
}

/** Ouvre l’écran principal (ou la création si aucun document n’existe). */
export async function openDuer() {
  await loadSheet(CSS);
  listen();
  const duer = currentDuer(ctx.state());
  if (!duer) return createStart();
  return home();
}

function statusBlock(state) {
  const info = duerReviewInfo(state, {today: today()});
  const latest = duerVersions(state)[0];
  if (!info) return '';
  const tone = info.status === 'ko' ? 'is-ko' : info.status === 'warn' ? 'is-warn' : 'is-ok';
  const label = !info.next ? 'Aucune version figée' : info.mandatory
    ? (info.status === 'ko' ? 'Mise à jour en retard' : info.status === 'warn' ? 'Mise à jour proche' : 'À jour')
    : 'Mise à jour conseillée chaque année';
  return html`<section class="du-status ${raw(tone)}" aria-live="polite"><strong>${label}</strong>
    <p>${info.headcount} salarié${info.headcount > 1 ? 's' : ''} déclaré${info.headcount > 1 ? 's' : ''}${latest ? ` · dernière version n° ${latest.number} du ${localDate(Number(latest.at))}` : ''}</p>
    ${info.mandatory && info.next ? html`<p>Prochaine mise à jour avant le ${frDay(info.next)}.</p>` : ''}
    ${!info.mandatory ? html`<p>À partir de ${DUER_YEARLY_FROM} salariés, la mise à jour annuelle devient obligatoire. Pour votre exploitation, c’est un conseil.</p>` : ''}</section>`;
}

function prioritiesHtml(duer) {
  const rows = prioritizedRisks(duer, {today: today()}).slice(0, 8);
  if (!rows.length) return html`<p class="du-muted">Aucun risque retenu pour l’instant.</p>`;
  return html`<ol class="du-priorities">${rows.map(r => html`<li class="du-priority ${raw(LEVEL_CLASS[r.level])}"><span class="du-level">${LEVEL_LABELS[r.level]}</span>
    <span><strong>${r.risk.label}</strong><small>${r.unitName}${r.overdue ? ' · mesure en retard' : ''}</small></span></li>`)}</ol>`;
}

function home() {
  const state = ctx.state(), duer = currentDuer(state), sum = duerSummary(duer, {today: today()});
  const body = html`${raw(statusBlock(state))}
    <section class="du-block"><h3>Priorités</h3>${prioritiesHtml(duer)}
      <p class="du-muted">${sum.units} unité${sum.units > 1 ? 's' : ''} de travail · ${sum.risks} risque${sum.risks > 1 ? 's' : ''} · ${sum.scored} noté${sum.scored > 1 ? 's' : ''}${sum.overdue ? ` · ${sum.overdue} mesure${sum.overdue > 1 ? 's' : ''} en retard` : ''}</p></section>
    <section class="du-block du-actions">
      <button type="button" class="button secondary" data-du="edit">Modifier les unités et les risques</button>
      <button type="button" class="button primary" data-du="version">Enregistrer une version</button>
      <button type="button" class="button secondary" data-du="change">Après un changement important</button>
      <button type="button" class="button secondary" data-du="versions">Voir les versions</button>
      <button type="button" class="button secondary" data-du="sheets">Fiches par unité et « J’ai lu »</button>
      <button type="button" class="button secondary" data-du="pdf">Exporter le PDF de l’état actuel</button>
      <button type="button" class="button secondary" data-du="notice">Imprimer l’avis d’affichage</button>
    </section>
    <section class="du-block du-rules"><h3>Ce qu’il faut savoir</h3>
      <p>${DUER_NOTE}</p>
      <p>${DUER_RETENTION_NOTE}</p>
      <p class="du-muted">${SCALE_NOTE}</p>
      <details><summary>Sources et date de consultation</summary><ul>${DUER_SOURCES.map(s => html`<li><a href="${s.url}" target="_blank" rel="noopener">${s.label}</a></li>`)}</ul><p class="du-muted">${DUER_SOURCE_NOTE}</p></details>
    </section>`;
  ctx.modal('Document unique', `Exploitation ${farmName()} · document tenu à jour pour les salariés`, body, '', 'large');
}

function createStart() {
  const body = html`<p>Le document unique recense les risques de chaque unité de travail (traite, alimentation, pulvérisation…), leur niveau
    et les mesures de prévention. Il est obligatoire dès le premier salarié.</p>
    <p class="du-muted">L’application vous propose des risques courants ; aucun n’est validé à votre place. Vous gardez la main sur le contenu.</p>
    <p class="du-muted">${DUER_NOTE}</p>
    <div class="du-actions"><button type="button" class="button primary" data-du="create">Commencer la création</button></div>
    <details><summary>Sources</summary><ul>${DUER_SOURCES.map(s => html`<li><a href="${s.url}" target="_blank" rel="noopener">${s.label}</a></li>`)}</ul></details>`;
  ctx.modal('Créer le document unique', 'Étape par étape, sans compte à part.', body, '', 'large');
}

/* ---- Création guidée : effectif et unités, puis risques proposés par unité ---- */
function createStep1() {
  draft = draft?.step === 1 ? draft : {headcount: '', unitIds: WORK_UNITS.map(u => u.id), ticked: [], step: 1};
  const body = html`<form data-du-form="create1" class="form-grid du-form" id="du-form" novalidate>
    <label>Nombre de salariés (0 si aucun)<input name="headcount" type="number" inputmode="numeric" min="0" max="999" step="1" value="${draft.headcount}" required></label>
    <fieldset class="du-group"><legend>Unités de travail à retenir</legend>
      <p class="du-muted">Cochez les unités où quelqu’un travaille, y compris vous.</p>
      <div class="du-chips">${unitTemplates().map(u => html`<label class="chip-check"><input type="checkbox" name="unit" value="${u.id}" ${raw(draft.unitIds.includes(u.id) ? 'checked' : '')}><span>${u.name}</span></label>`)}</div>
    </fieldset>
    <p class="form-error" id="du-error" aria-live="polite"></p>
  </form>`;
  ctx.modal('Créer le document', 'Étape 1 sur 2 · effectif et unités de travail', body, '<button type="button" class="button secondary" data-action="close-modal">Annuler</button><button type="submit" form="du-form" class="button primary">Continuer vers les risques</button>', 'large');
}

function createStep2() {
  const templates = unitTemplates().filter(t => draft.unitIds.includes(t.id));
  const body = html`<form data-du-form="create2" class="form-grid du-form" id="du-form" novalidate>
    <p class="du-muted">Risques courants proposés pour chaque unité. Aucun n’est coché d’avance : cochez ceux qui concernent votre exploitation.</p>
    ${templates.map(t => html`<fieldset class="du-group"><legend>${t.name}</legend><div class="du-chips">${t.risks.map(r => html`<label class="chip-check"><input type="checkbox" name="risk" value="${r.id}" ${raw(draft.ticked.includes(r.id) ? 'checked' : '')}><span>${r.label}</span></label>`)}</div></fieldset>`)}
    <p class="form-error" id="du-error" aria-live="polite"></p>
  </form>`;
  ctx.modal('Créer le document', 'Étape 2 sur 2 · vous pourrez noter chaque risque ensuite', body, '<button type="button" class="button secondary" data-du="create-back">Retour</button><button type="submit" form="du-form" class="button primary">Créer le document</button>', 'large');
}

/* ---- Éditeur des risques : fréquence × gravité, mesures existantes et prévues ---- */
function editorHtml(units) {
  return units.map((unit, ui) => html`<fieldset class="du-group du-unit"><legend>${unit.name}</legend>
    ${unit.risks.map((risk, ri) => html`<div class="du-risk">
      <p class="du-risk-title"><strong>${risk.label}</strong></p>
      <div class="du-grid">
        <label>Fréquence<select name="f:${ui}:${ri}">${selectOptions(FREQUENCY_LABELS, risk.frequency)}</select></label>
        <label>Gravité<select name="g:${ui}:${ri}">${selectOptions(GRAVITY_LABELS, risk.gravity)}</select></label>
      </div>
      <label>Prévention existante<textarea name="e:${ui}:${ri}" rows="2" maxlength="400">${esc(risk.existing)}</textarea></label>
      <label>Mesure prévue<textarea name="p:${ui}:${ri}" rows="2" maxlength="400">${esc(risk.planned)}</textarea></label>
      <div class="du-grid"><label>Date prévue<input type="date" name="d:${ui}:${ri}" value="${risk.dueDate || ''}"></label>
        <label class="chip-check"><input type="checkbox" name="done:${ui}:${ri}" ${raw(risk.doneAt ? 'checked' : '')}><span>Faite</span></label></div>
    </div>`)}
    <label>Ajouter un risque à cette unité<input name="new:${ui}" maxlength="200" placeholder="Décrivez le risque"></label>
  </fieldset>`);
}

function editor() {
  const duer = currentDuer(ctx.state());
  if (!duer) return createStart();
  editing = JSON.parse(JSON.stringify(duer.units || []));
  const body = html`<form data-du-form="editor" class="form-grid du-form" id="du-form" novalidate>
    <label>Nombre de salariés (0 si aucun)<input name="headcount" type="number" inputmode="numeric" min="0" max="999" step="1" value="${Number(duer.headcount) || 0}" required></label>
    <p class="du-muted">${SCALE_NOTE}</p>
    ${editorHtml(editing)}
    <p class="form-error" id="du-error" aria-live="polite"></p>
  </form>`;
  ctx.modal('Risques et mesures', 'Les modifications ne créent pas de version : enregistrez une version quand le document est revu.', body, '<button type="button" class="button secondary" data-du="home">Annuler</button><button type="submit" form="du-form" class="button primary">Enregistrer les modifications</button>', 'large');
}

/** Lit le formulaire de l’éditeur dans les unités (copie) ; renvoie les unités mises à jour. */
function readEditor(form, units) {
  const data = new FormData(form);
  return units.map((unit, ui) => {
    const risks = unit.risks.map((risk, ri) => {
      const f = data.get(`f:${ui}:${ri}`), g = data.get(`g:${ui}:${ri}`);
      const planned = String(data.get(`p:${ui}:${ri}`) || '').trim();
      const done = data.get(`done:${ui}:${ri}`) === 'on';
      return {...risk, frequency: f ? Number(f) : null, gravity: g ? Number(g) : null, existing: String(data.get(`e:${ui}:${ri}`) || '').trim(),
        planned, dueDate: String(data.get(`d:${ui}:${ri}`) || ''), doneAt: done ? (risk.doneAt || Date.now()) : null};
    });
    const added = String(data.get(`new:${ui}`) || '').trim();
    if (added) risks.push(newRisk(`${unit.id}.x${Date.now().toString(36)}${risks.length}`, added));
    return {...unit, risks};
  });
}

/* ---- Versions figées ---- */
function versionForm(reasonDefault = '') {
  const number = nextVersionNumber(ctx.state());
  const body = html`<form data-du-form="version" class="form-grid du-form" id="du-form" novalidate>
    <p>Version n° ${number}, datée d’aujourd’hui. Une version figée ne se modifie plus : elle reste pour la conservation.</p>
    <label>Raison de cette version (obligatoire)<textarea name="reason" rows="3" maxlength="300" required>${reasonDefault}</textarea></label>
    <p class="du-muted">Par exemple : « Revue annuelle », « Nouveau bâtiment », « Embauche d’un salarié ».</p>
    <p class="form-error" id="du-error" aria-live="polite"></p>
  </form>`;
  ctx.modal('Enregistrer une version', 'Le document est figé à cette date, avec sa raison.', body, '<button type="button" class="button secondary" data-du="home">Annuler</button><button type="submit" form="du-form" class="button primary">Enregistrer la version</button>', '');
}

function versionsHtml(state) {
  const list = duerVersions(state);
  if (!list.length) return html`<p class="du-muted">Aucune version figée pour l’instant.</p>`;
  return html`<ul class="du-versions">${list.map(v => html`<li class="du-version"><div><strong>Version ${v.number} · ${localDate(Number(v.at))}</strong>
    <small>${v.reason || ''}</small><small>${v.summary?.units ?? 0} unité(s) · ${v.summary?.risks ?? 0} risque(s)${v.summary?.overdue ? ` · ${v.summary.overdue} mesure(s) en retard à cette date` : ''}</small></div>
    <button type="button" class="button secondary" data-du="pdf-version" data-id="${v.id}">PDF</button></li>`)}</ul>`;
}

function versions() {
  const body = html`${versionsHtml(ctx.state())}<p class="du-muted">${DUER_RETENTION_NOTE}</p>`;
  ctx.modal('Versions du document', 'Chaque version figée peut être exportée en PDF.', body, '', 'large');
}

/* ---- Fiches par unité et « J’ai lu » ---- */
function readersOf(state, duer, version) {
  const seen = new Map();
  for (const ack of acksFor(state, duer.id) || []) {
    if (Number(ack.refVersion) !== version) continue;
    const key = ack.authorUid && ack.authorUid !== 'local' ? ack.authorUid : `nom:${String(ack.authorName || '').trim().toLowerCase()}`;
    seen.set(key, ack.authorName || 'Personne');
  }
  return [...seen.values()];
}

function sheets() {
  const state = ctx.state(), duer = currentDuer(state);
  if (!duer) return createStart();
  const latest = duerVersions(state)[0], version = latest ? Number(latest.number) : 0;
  const readers = readersOf(state, duer, version);
  const body = html`<p class="du-muted">Fiches à lire par l’équipe. Chaque personne confirme « J’ai lu » : la confirmation vaut pour la version en cours.</p>
    <p class="du-state" aria-live="polite">${version ? `Version ${version} en cours.` : 'Aucune version figée : enregistrez une version avant de demander la lecture.'}
      ${readers.length ? ` Lu par : ${readers.join(', ')}.` : ' Personne n’a encore lu.'}</p>
    ${unitSheets(duer, {today: today()}).map(u => html`<section class="du-sheet"><h3>${u.name}</h3>
      ${u.risks.length ? u.risks.map(r => html`<div class="du-sheet-risk"><strong>${r.label}</strong><small>Niveau : ${LEVEL_LABELS[r.level]}</small>
        ${r.existing ? html`<small>Prévention : ${r.existing}</small>` : ''}${r.planned ? html`<small>Prévu : ${r.planned}${r.dueDate ? ` avant le ${frDay(r.dueDate)}` : ''}${r.done ? ' · fait' : ''}</small>` : ''}</div>`) : html`<p class="du-muted">Aucun risque retenu.</p>`}
    </section>`)}
    <p class="form-error" id="du-error" aria-live="polite"></p>
    ${version && uidOf() === 'local' ? html`<div class="form-grid"><label>Votre nom<input id="du-reader" maxlength="60" autocomplete="name" value="${identity() === 'Exploitant' ? '' : identity()}"></label></div>` : ''}
    <div class="du-actions"><button type="button" class="button primary" data-du="ack" data-version="${version}" ${version ? '' : 'disabled'}>J’ai lu cette version</button></div>`;
  ctx.modal('Fiches par unité', `Exploitation ${farmName()}`, body, '', 'large');
}

/* ---- PDF, avis d’affichage ---- */
async function exportPdf(version) {
  const state = ctx.state(), duer = currentDuer(state);
  if (!duer) return ctx.toast('Aucun document à exporter.', 'error');
  const title = version ? `Document unique version ${version.number}` : 'Document unique (état actuel)';
  const blocks = duerPdfBlocks(duer, {version, farm: farmName(), today: today()});
  const bytes = flowPdf(blocks, {title, footer: DUER_SOURCE_NOTE, author: farmName()});
  const name = version ? `document-unique-v${version.number}-${localIso(new Date(Number(version.at)))}` : `document-unique-${today()}`;
  const outcome = await sharePdf(pdfFile(bytes, name), {title});
  if (outcome === 'downloaded') ctx.toast('PDF téléchargé. Conservez-le hors de l’application.', 'success');
  haptic('success', {enabled: ctx.state().preferences?.nativeHaptics !== false});
}

function notice() {
  const info = duerReviewInfo(ctx.state(), {today: today()});
  const doc = duerNoticeHtml({farm: farmName(), contact: ctx.state().exploitation?.nomContact || '', lastDate: info?.last ? localDate(info.last) : ''});
  openPrintableReport(doc);
}

/* ---- Enregistrements ---- */
async function saveCreation(form) {
  const data = new FormData(form);
  // L’effectif vient de l’étape 1 (le formulaire de l’étape 2 n’a pas ce champ).
  const headcount = Number(draft?.headcount);
  const units = buildUnits({unitIds: draft.unitIds, ticked: [...data.getAll('risk')]});
  const errors = validateDuer({headcount, units});
  if (errors.length) return fail(errors[0]);
  if (!canWrite('create')) return fail('Votre rôle ne permet pas de créer le document.');
  await saveFarmRecord(ctx.store, DUER_KIND, {headcount, units, reviewedAt: '', nextReviewAt: '', version: 1}, null);
  draft = null;
  ctx.toast('Document unique créé. Notez maintenant chaque risque.', 'success');
  editor();
}

async function saveEditor(form) {
  const duer = currentDuer(ctx.state());
  if (!duer) return createStart();
  const units = readEditor(form, editing || duer.units || []);
  const headcount = readHeadcount(new FormData(form));
  if (!Number.isInteger(headcount) || headcount < 0 || headcount > 999) return fail('Indiquez le nombre de salariés (0 si aucun).');
  const errors = validateDuer({headcount, units});
  if (errors.length) return fail(errors[0]);
  if (!canWrite('update')) return fail('Votre rôle ne permet pas de modifier le document.');
  await saveFarmRecord(ctx.store, DUER_KIND, {...duer, headcount, units, version: (Number(duer.version) || 1) + 1}, duer);
  editing = null;
  haptic('saved', {enabled: ctx.state().preferences?.nativeHaptics !== false});
  ctx.toast('Modifications enregistrées. Elles ne sont figées qu’avec une version.', 'success');
  home();
}

async function saveVersion(form, reasonFallback = '') {
  const state = ctx.state(), duer = currentDuer(state);
  if (!duer) return createStart();
  const reason = String(new FormData(form).get('reason') || reasonFallback || '').trim();
  let payload;
  try { payload = versionPayload(duer, {number: nextVersionNumber(state), at: Date.now(), by: identity(), reason, today: today()}); }
  catch (error) { return fail(error.message); }
  if (!canWrite('update')) return fail('Votre rôle ne permet pas d’enregistrer une version.');
  await saveFarmRecord(ctx.store, 'duerVersion', payload, null);
  const next = addYears(today(), 1);
  await saveFarmRecord(ctx.store, DUER_KIND, {...duer, reviewedAt: today(), nextReviewAt: next, version: (Number(duer.version) || 1) + 1}, duer);
  haptic('success', {enabled: ctx.state().preferences?.nativeHaptics !== false});
  ctx.toast(`Version ${payload.number} enregistrée. Gardez son PDF hors de l’application.`, 'success');
  home();
}

async function acknowledge(version) {
  const state = ctx.state(), duer = currentDuer(state);
  if (!duer || !version) return;
  // Sans compte, plusieurs personnes peuvent lire sur le même appareil : chacune donne son nom.
  const name = uidOf() === 'local' ? String(document.getElementById('du-reader')?.value || '').trim() : identity();
  if (!name) return fail('Indiquez votre nom pour enregistrer la lecture.');
  await saveAck(ctx.store, {refId: duer.id, refVersion: version, authorUid: uidOf(), authorName: name, source: 'app', at: Date.now()});
  haptic('saved', {enabled: ctx.state().preferences?.nativeHaptics !== false});
  ctx.toast('Lecture enregistrée.', 'success');
  sheets();
}

function onClick(event) {
  const el = event.target.closest?.('[data-du]');
  if (!el) return;
  event.preventDefault();
  const act = el.dataset.du;
  if (act === 'create') { draft = {headcount: '', unitIds: WORK_UNITS.map(u => u.id), ticked: [], step: 1}; createStep1(); }
  else if (act === 'create-back') createStep1();
  else if (act === 'edit') editor();
  else if (act === 'version') versionForm();
  else if (act === 'change') versionForm('Changement important des conditions de travail : ');
  else if (act === 'versions') versions();
  else if (act === 'sheets') sheets();
  else if (act === 'pdf') exportPdf(null);
  else if (act === 'pdf-version') exportPdf(duerVersions(ctx.state()).find(v => v.id === el.dataset.id) || null);
  else if (act === 'notice') notice();
  else if (act === 'ack') acknowledge(Number(el.dataset.version) || 0);
  else if (act === 'home') home();
}

function onSubmit(event) {
  const form = event.target;
  const kind = form?.dataset?.duForm;
  if (!kind) return;
  event.preventDefault();
  if (kind === 'create1') {
    const data = new FormData(form);
    const headcount = readHeadcount(data);
    const unitIds = data.getAll('unit');
    if (!Number.isInteger(headcount) || headcount < 0 || headcount > 999) return fail('Indiquez le nombre de salariés (0 si aucun).');
    if (!unitIds.length) return fail('Cochez au moins une unité de travail.');
    draft = {headcount, unitIds, ticked: [], step: 2};
    createStep2();
  }
  else if (kind === 'create2') {
    draft.ticked = [...new FormData(form).getAll('risk')];
    saveCreation(form);
  }
  else if (kind === 'editor') saveEditor(form);
  else if (kind === 'version') saveVersion(form);
}

