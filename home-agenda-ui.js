// @ts-check
// Accueil « Aujourd’hui » (refonte, étape 2, agenda) : la liste du jour en frise (style A « Terroir épuré + »)
// ou en lignes « Ensuite aujourd’hui » (style B « Plein champ »). Même entrée que todayListHtml (home-view.js) :
// même ordre (retard, heures, « Journée », faits) et mêmes attributs verrouillés par test-home-view.mjs
// (home-row, home-row-main, home-check, is-done, aria-pressed, data-action, data-id). Les classes propres à la
// refonte s’ajoutent sur les mêmes éléments. Pur : aucune lecture de stockage ; couleurs et tailles viennent de la feuille de style.
import {html, raw} from './safe-html.js';
import {icon} from './ui.js';
import {GLYPHS} from './quick-entry-ui.js';
import {typeBadge} from './quick-work.js';
import {homeRows, homeNow, dayNumbers} from './home-model.js';

const num = value => Number(value || 0).toLocaleString('fr-FR', {maximumFractionDigits: 1});
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const badge = type => { const b = typeBadge(type || 'Travail'); return html`<span class="wk-badge" data-family="${b.family}" aria-hidden="true">${raw(GLYPHS[b.family] || GLYPHS.other)}</span>`; };
const titleOf = entry => entry.kind === 'work' ? (entry.item.type || 'Travail') : (entry.item.title || 'Tâche');
const dueOf = entry => String(entry.kind === 'work' ? (entry.item.plannedDate || entry.item.date || '') : (entry.item.dueDate || ''));
// Heure à la française, insécable (comme home-view.js) : « 14 h », « 8 h 30 ».
const clock = t => { const [h, m] = String(t).split(':'); return `${Number(h)}\u00a0h${m && m !== '00' ? `\u00a0${m}` : ''}`; };

/**
 * Date courte d’une échéance en retard : « 21 nov. ». Chaîne vide si la date est absente ou invalide.
 * @param {string} due date ISO AAAA-MM-JJ
 */
export function agendaDayLabel(due) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due || '')) return '';
  return new Date(`${due}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
}

/**
 * Libellé de l’heure de la frise : « 08:30 » tel quel, « Retard », « Journée », « Fait ». Style B : date du retard.
 * @param {{kind: string, item: any, overdue?: boolean, isDone?: boolean}} entry @param {boolean} champ
 */
function whenLabel(entry, champ) {
  if (entry.isDone) return 'Fait';
  if (entry.overdue) return (champ && agendaDayLabel(dueOf(entry))) || 'Retard';
  return entry.item.startTime ? String(entry.item.startTime) : 'Journée';
}

/**
 * Une étape de la liste. Style A : heure | rail | case | texte | « ··· ». Style B : tuile | texte | heure (ligne ronde).
 * @param {{kind: string, item: any, overdue?: boolean, isDone?: boolean}} entry
 * @param {{parcels: Map<string, any>, champ: boolean, numbers: Map<string, number>}} ctx numbers : repères du plan du jour
 */
function stepHtml(entry, {parcels, champ, numbers}) {
  const p = parcels.get(entry.item.parcelId);
  const done = Boolean(entry.isDone);
  const late = Boolean(entry.overdue);
  const ha = entry.kind === 'work' ? (Number(entry.item.surfaceWorked) || Number(p?.surfaceHa) || 0) : 0;
  const where = p?.nom || (entry.kind === 'task' ? 'Tâche' : '');
  const due = agendaDayLabel(dueOf(entry));
  const parts = late
    ? [where, champ ? 'en retard' : (due ? `prévu le ${due}`.replaceAll(' ', '\u00a0') : '')]
    : [where, ha ? `${num(ha)} ha` : '', entry.item.startTime ? `à ${clock(entry.item.startTime)}` : ''];
  const meta = parts.filter(Boolean).join(' · ');
  // Style A : l’heure est déjà dans la colonne de gauche ; elle reste dite dans le libellé du bouton.
  const shown = champ || late ? meta : parts.slice(0, 2).filter(Boolean).join(' · ').replace(/ ha$/, '\u00a0ha');
  const number = done ? 0 : numbers.get(entry.item.parcelId);
  const title = titleOf(entry);
  const work = entry.kind === 'work';
  const action = done ? (work ? 'reopen-work' : 'reopen-task') : (work ? 'finish-work' : 'finish-task');
  const cls = `home-row${done ? ' is-done' : ''} agenda-step${late ? ' is-late' : ''}${!late && entry.item.startTime ? ' is-timed' : ''}`;
  const label = `${title}${meta ? `, ${meta}` : ''} : ${done ? 'remettre à faire' : 'marquer comme fait'}`;
  const text = html`<span class="home-row-text"><b>${title}</b>${shown ? html`<small>${shown}</small>` : ''}</span>`;
  const when = whenLabel(entry, champ);
  const main = champ
    ? html`<button type="button" class="home-row-main" data-action="${action}" data-id="${entry.item.id}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${label}"><span class="agenda-tile" aria-hidden="true">${badge(work ? entry.item.type : entry.item.title)}</span>${text}<span class="agenda-hour">${when}</span></button>`
    : html`<button type="button" class="home-row-main" data-action="${action}" data-id="${entry.item.id}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${label}"><span class="home-check" aria-hidden="true">${done ? raw(icon('check', {size: 16})) : ''}</span>${text}</button>`;
  const more = html`<button type="button" class="home-row-more" data-action="${work ? 'edit-work' : 'edit-task'}" data-id="${entry.item.id}" aria-label="Ouvrir ${title}">···</button>`;
  return champ
    ? html`<div class="${cls}">${main}${more}</div>`
    : html`<div class="${cls}"><span class="agenda-time${late ? ' is-late' : ''}">${when}</span><span class="agenda-rail" aria-hidden="true">${number ? html`<i class="agenda-dot is-num">${number}</i>` : html`<i class="agenda-dot"></i>`}</span>${main}${more}</div>`;
}

/**
 * Repère « Maintenant » (style A) : heure, point brand, libellé et trait.
 * @param {string} now « HH:MM » @returns {any}
 */
function nowMarkerHtml(now) {
  const label = String(now).replace(/^0/, '');
  return html`<div class="agenda-now"><span class="agenda-time">${label}</span><span class="agenda-rail"><i class="agenda-dot"></i></span><span class="agenda-now-label">Maintenant</span></div>`;
}

/**
 * Liste « Aujourd’hui » du style courant. Retards en tête, puis travaux et tâches datés (par heure) avec le repère
 * « Maintenant » (style A seulement ; en B, le travail en cours est dans la tuile « Maintenant » de l’accueil),
 * puis « Journée », puis les éléments faits. Vide si rien à faire ni fait : app.js pose alors l’état vide.
 * @param {{pending: {kind: string, item: any, overdue?: boolean}[], done: {kind: string, item: any}[]}} lists
 * @param {Map<string, any>} parcels
 * @param {{style?: 'terroir' | 'champ', now?: string}} [options] style : `data-style` de la page ; now : « HH:MM » (vide = pas de repère)
 */
export function agendaListHtml({pending = [], done = []} = {}, parcels = new Map(), {style = 'terroir', now = ''} = {}) {
  const champ = style === 'champ';
  const ids = new Set(pending.map(e => e.item.id));
  const rows = homeRows({pending, done: done.filter(d => !ids.has(d.item.id))});
  const late = rows.late.length;
  const open = late + rows.timed.length + rows.day.length;
  if (!open && !rows.done.length) return '';
  const ctx = {parcels, champ, numbers: dayNumbers(pending, id => Boolean(parcels.get(id)?.geometry))};
  const showNow = !champ && Boolean(now);
  const current = showNow ? homeNow(rows, now) : null;
  const timed = rows.timed.flatMap(e => (e === current ? [nowMarkerHtml(now), stepHtml(e, ctx)] : [stepHtml(e, ctx)]));
  // Tout l’horaire est passé : le repère ferme la partie « passé » en fin de groupe horaire.
  const tail = showNow && !current && rows.timed.length ? [nowMarkerHtml(now)] : [];
  const list = [
    ...rows.late.map(e => stepHtml(e, ctx)),
    ...timed,
    ...tail,
    ...rows.day.map(e => stepHtml(e, ctx)),
    ...rows.done.map(e => stepHtml(e, ctx)),
  ];
  const head = champ
    ? html`<div class="agenda-head"><p class="agenda-kicker">Ensuite aujourd’hui</p>${late ? html`<p class="agenda-sum is-late">${late} en retard</p>` : ''}</div>`
    : html`<div class="agenda-head"><p class="agenda-kicker">À faire aujourd’hui</p><p class="agenda-sum">${open ? plural(open, 'travail', 'travaux') : 'Tout est fait'}${late ? ` · ${late} en retard` : ''}</p></div>`;
  return html`<div class="agenda agenda-${champ ? 'champ' : 'terroir'}">${head}<div class="home-today agenda-list">${list}</div></div>`;
}
