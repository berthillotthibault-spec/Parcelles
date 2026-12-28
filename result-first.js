// @ts-check
// Le chiffre avant l'avertissement (10.65.0) : briques communes des écrans de résultat (Azote, PAC, Chiffres verts,
// Conformité, Pilotage…). L'ordre est toujours le même : le chiffre, le mot « Indicatif » qui se déplie, puis le détail.
import {escapeHtml as e} from './utils.js';

/** @typedef {{value: string, label: string, tone?: ''|'good'|'warn'|'bad', note?: string}} Figure  note : HTML déjà échappé, après le libellé */

/**
 * Chiffres de tête : un à quatre, le premier est la réponse à la question de l'écran.
 * @param {Figure[]} figures
 */
export function figuresHtml(figures) {
  return `<div class="lead-figures" role="group" aria-label="L’essentiel">${figures.filter(Boolean).map(f =>
    `<p class="lead-figure${f.tone ? ` is-${f.tone}` : ''}"><strong>${e(f.value)}</strong><span>${e(f.label)}${f.note || ''}</span></p>`).join('')}</div>`;
}

/**
 * Avertissement replié : le mot reste sous les yeux à côté du chiffre, la phrase entière s'ouvre d'un toucher.
 * @param {string} text @param {string} [word]
 */
export function indicativeHtml(text, word = 'Indicatif') {
  return `<details class="indicative"><summary>${e(word)}</summary><p>${e(text)}</p></details>`;
}

/**
 * Section repliée. Le premier <h3> du contenu devient le titre du pli (il garde son id) ; `hint` donne son chiffre.
 * @param {string} html @param {{hint?: string, open?: boolean}} [options]
 */
export function foldHtml(html, {hint = '', open = false} = {}) {
  const title = /<h3([^>]*)>([\s\S]*?)<\/h3>/.exec(html);
  if (!title) return html;
  return `<details class="fold"${open ? ' open' : ''}><summary><h3${title[1]}>${title[2]}</h3>${hint ? `<small>${e(hint)}</small>` : ''}</summary>`
    + `<div class="fold-body">${html.replace(title[0], '')}</div></details>`;
}

/**
 * Même pli, sur une section déjà affichée dont le premier enfant est un <h3>.
 * @param {Element} section @param {{hint?: string, open?: boolean}} [options]
 */
export function foldSection(section, {hint = '', open = false} = {}) {
  const title = section.firstElementChild;
  if (title?.tagName !== 'H3') return null;
  const doc = section.ownerDocument, fold = doc.createElement('details'), summary = doc.createElement('summary'), body = doc.createElement('div');
  fold.className = 'fold';
  fold.open = open;
  body.className = 'fold-body';
  summary.append(title);
  if (hint) { const small = doc.createElement('small'); small.textContent = hint; summary.append(small); }
  body.append(...section.childNodes);
  fold.append(summary, body);
  section.append(fold);
  return fold;
}

/** Liens de fin de page : ce qui encombrait le pied. @param {{label: string, detail?: string, action: string, data?: Record<string, string>}[]} links */
export function moreLinksHtml(links, title = 'Aller plus loin') {
  return `<section class="more-links"><h3>${e(title)}</h3><div class="stack-list">${links.filter(Boolean).map(l =>
    `<button type="button" class="menu-row" data-action="${e(l.action)}"${Object.entries(l.data || {}).map(([k, v]) => ` data-${k}="${e(v)}"`).join('')}>`
    + `<span><strong>${e(l.label)}</strong>${l.detail ? `<small>${e(l.detail)}</small>` : ''}</span><b aria-hidden="true">›</b></button>`).join('')}</div></section>`;
}
