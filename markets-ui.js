// 10.44 : appli « Marchés » — écran plein à onglets : Cours, Actus, Calendrier, Forum. Module différé
// (lazy-modules.js, clé « markets »), feuille markets.css liée à la première ouverture (lazy-styles.js).
// Données : markets.js (INSEE direct ; Commission européenne par le relais), veille.js (flux officiels par le relais),
// veille-calendar.js (dates et liens vérifiés), forum-ui.js. Chargement et caches : markets-data.js (rafraîchis à chaque
// lancement de l'application) ; l'écran reste
// lisible hors connexion avec la date des données.
import {html, raw} from './safe-html.js';
import {loadSheet} from './lazy-styles.js';
import {INSEE_SERIES, SERIES_FAMILIES, CEREAL_SERIES, FERTILISER_LABELS, MONTHS, CAUTION, monthlyMeans, seriesStats, timingAdvice, formatChange} from './markets.js';
import {TOPICS} from './veille.js';
import {createMarketData} from './markets-data.js';
import {KEY_DATES, LINK_GROUPS, VERIFIED_ON, upcomingDates, daysUntil} from './veille-calendar.js';
import {createForumUI} from './forum-ui.js';

await loadSheet('markets.css');

// Troisième valeur : le nom de l'outil dans les menus, repris mot pour mot en titre (10.64.0).
export const TABS = Object.freeze([['cours', 'Cours', 'Cours et prix'], ['actus', 'Actualités', 'Actualités officielles'],
  ['calendrier', 'Échéances', 'Échéances et démarches'], ['forum', 'Forum', 'Forum'], ['suggestions', 'Suggestions', 'Suggestions']]);
const titleOf = name => TABS.find(([k]) => k === name)?.[2] || 'Marchés';
const GROUPS = [['intrants', 'Intrants · achat'], ['produits', 'Produits · vente'], ['cereales', 'Céréales €/t'], ['engrais', 'Engrais UE €/t']];
const nf = (v, d = 1) => Number(v).toLocaleString('fr-FR', {maximumFractionDigits: d, minimumFractionDigits: d});
const monthLabel = period => { const [y, m] = period.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; };
const timeLabel = at => new Date(at).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
const dayLabel = iso => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'}).replace(/^1 /, '1er ');

export function createMarketsUI(host = {}) {
  const {store, modal, toast, doc = globalThis.document} = host;
  const endpoint = () => String(globalThis.PARCELLES_VEILLE_ENDPOINT || '').trim();
  let tab = 'cours', group = 'intrants', topic = '', installed = false;
  const family = {intrants: SERIES_FAMILIES.intrants[0][0], produits: SERIES_FAMILIES.produits[0][0]};
  const charts = new Map();
  const forum = createForumUI({store, toast, getSync: host.getSync});
  const ideas = createForumUI({store, toast, getSync: host.getSync, scope: 'suggestions'}); // phase 3 : onglet Suggestions
  const board = () => (tab === 'suggestions' ? ideas : forum);
  const panel = () => doc.getElementById('mk-panel');

  // Données : markets-data.js (réseau à la première lecture après le lancement de l'application, puis cache).
  const data = createMarketData({storage: store.storage, endpoint});
  const updated = d => `Relevé le ${dayLabel(new Date(d.at).toISOString())} à ${timeLabel(d.at)}, mis à jour à chaque lancement de l’application.`;

  function open(name = 'cours') {
    loadSheet('markets.css');
    tab = TABS.some(([k]) => k === name) ? name : 'cours';
    install();
    modal(titleOf(tab), 'Cours, actualités, échéances, forum et suggestions. Sources officielles.', String(html`<div class="mk" data-mk-root>
      <div class="mk-tabs" role="tablist" aria-label="Sections">${TABS.map(([k, label]) => html`<button type="button" role="tab" class="mk-tab${k === tab ? ' is-on' : ''}" id="mk-tab-${k}" aria-selected="${k === tab}" aria-controls="mk-panel" data-mk="tab" data-value="${k}">${label}</button>`)}</div>
      <div id="mk-panel" class="mk-panel" role="tabpanel" aria-labelledby="mk-tab-${tab}" tabindex="-1"></div></div>`), '', 'page');
    showTab();
    paint();
  }
  function setTab(name) {
    tab = name;
    const title = doc.getElementById('modal-title');
    if (title && panel()) title.textContent = titleOf(name);
    doc.querySelectorAll('[data-mk="tab"]').forEach(b => { const on = b.dataset.value === name; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    panel()?.setAttribute('aria-labelledby', `mk-tab-${name}`);
    showTab();
    paint();
  }
  // Onglet actif visible dans la barre défilante (Suggestions est le dernier, hors écran sur téléphone).
  const showTab = () => doc.querySelector('.mk-tab.is-on')?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
  function paint() {
    const el = panel();
    if (!el) return;
    if (tab === 'cours') return paintPrices(el);
    if (tab === 'actus') return paintNews(el);
    if (tab === 'calendrier') return paintCalendar(el);
    return board().render(el);
  }

  // ——— Cours ———
  async function paintPrices(el) {
    const chips = html`<div class="mk-chips" role="group" aria-label="Séries">${GROUPS.map(([k, label]) => html`<button type="button" class="mk-chip${group === k ? ' is-on' : ''}" data-mk="group" data-value="${k}" aria-pressed="${group === k}">${label}</button>`)}</div>`;
    const intro = html`<p class="mk-caution"><strong>Repères, pas prévisions.</strong> ${CAUTION}</p>`;
    el.innerHTML = String(html`${chips}${intro}<p class="mk-empty" role="status">Chargement des données officielles…</p>`);
    charts.clear();
    let cards, source, stale, families = '', when = '';
    try {
      if (group === 'intrants' || group === 'produits') {
        const d = await data.insee();
        source = 'INSEE, indices mensuels des prix agricoles (IPAMPA pour les intrants, IPPAP pour les produits), base 2020 = 100.';
        const fam = family[group];
        families = html`<div class="mk-chips is-sub" role="group" aria-label="Rubriques">${SERIES_FAMILIES[group].map(([k, label]) => html`<button type="button" class="mk-chip${fam === k ? ' is-on' : ''}" data-mk="family" data-value="${k}" aria-pressed="${fam === k}">${label}</button>`)}</div>`;
        cards = INSEE_SERIES.filter(s => s.group === group && s.family === fam).map(s => ({key: s.id, label: s.label, points: d.value[s.id]?.points || [], unit: '', role: group, noun: 'l’indice'}));
        stale = d.fresh ? '' : `Hors ligne ou source indisponible : données du ${dayLabel(new Date(d.at).toISOString())}.`;
        when = d.fresh ? updated(d) : '';
      } else if (!endpoint()) {
        el.innerHTML = String(html`${chips}${intro}<div class="mk-empty"><p>Ces prix (Commission européenne) passent par le relais « veille », pas encore configuré.</p>
          <p class="mk-note">Indices INSEE disponibles sans relais : onglets Intrants et Produits.</p></div>`);
        return;
      } else if (group === 'cereales') {
        const d = await data.cereals();
        source = 'Commission européenne (portail agri-food), prix hebdomadaires France en €/t ; repères calculés sur les moyennes mensuelles.';
        cards = CEREAL_SERIES.map(c => {
          const weekly = d.value[`${c.product}|${c.market}`] || [];
          return {key: `${c.product}|${c.market}`, label: c.label, points: monthlyMeans(weekly), unit: ' €/t', role: 'produits', noun: 'le prix', lastWeek: weekly.at(-1)};
        });
        stale = d.fresh ? '' : `Données du ${dayLabel(new Date(d.at).toISOString())}.`;
        when = d.fresh ? updated(d) : '';
      } else {
        const d = await data.fertilisers();
        source = 'Commission européenne (portail agri-food), prix mensuels moyens des engrais dans l’Union européenne, en €/t.';
        cards = Object.entries(FERTILISER_LABELS).map(([k, label]) => ({key: k, label, points: d.value[k] || [], unit: ' €/t', role: 'intrants', noun: 'le prix'}));
        stale = d.fresh ? '' : `Données du ${dayLabel(new Date(d.at).toISOString())}.`;
        when = d.fresh ? updated(d) : '';
      }
    } catch (error) {
      el.innerHTML = String(html`${chips}${intro}<div class="mk-empty"><p>Source officielle indisponible pour le moment (${error.message}).</p>
        <button type="button" class="button secondary" data-mk="reload">Réessayer</button></div>`);
      return;
    }
    if (tab !== 'cours' || !panel()) return;
    el.innerHTML = String(html`${chips}${families}${intro}${stale ? html`<p class="mk-note is-warn" role="status">${stale}</p>` : ''}
      <div class="mk-grid">${cards.map(card)}</div><p class="mk-source">Source : ${source}${when ? html` ${when}` : ''}</p>`);
  }

  function card(c) {
    const stats = seriesStats(c.points);
    if (!stats) return html`<article class="mk-card"><h3>${c.label}</h3><p class="mk-note">Aucune donnée publiée.</p></article>`;
    const advice = timingAdvice(stats, {role: c.role, noun: c.noun});
    const last = c.lastWeek ? `${nf(c.lastWeek.value, 2)} €/t` : `${nf(stats.last.value)}${c.unit}`;
    const when = c.lastWeek ? `semaine du ${dayLabel(c.lastWeek.date)}` : monthLabel(stats.last.period);
    const recent = c.points.slice(-60);
    charts.set(c.key, {points: recent, unit: c.unit});
    return html`<article class="mk-card"><h3>${c.label}</h3>
      <p class="mk-value"><strong>${last}</strong> <span>${when}</span></p>
      <p class="mk-changes">${c.lastWeek ? html`<span>Moyennes mensuelles :</span>` : ''}<span>1 mois <b>${formatChange(stats.change1m)}</b></span><span>12 mois <b>${formatChange(stats.change12m)}</b></span></p>
      ${raw(chartSvg(recent, c.key, c.label, c.unit))}
      <p class="mk-advice">${advice.text}</p>
      <details class="mk-table"><summary>Valeurs mensuelles</summary><table><thead><tr><th scope="col">Mois</th><th scope="col">Valeur</th></tr></thead>
        <tbody>${recent.slice(-12).reverse().map(p => html`<tr><td>${monthLabel(p.period)}</td><td>${nf(p.value)}${c.unit}</td></tr>`)}</tbody></table></details></article>`;
  }

  // Courbe d'une série (5 ans, mensuel) : trait 2 px, axes discrets, repère au survol ou au toucher (data-mk-chart).
  function chartSvg(points, key, label, unit) {
    if (points.length < 2) return '';
    const W = 320, H = 120, L = 34, R = 8, T = 8, B = 18;
    const values = points.map(p => p.value), min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
    const x = i => L + (i / (points.length - 1)) * (W - L - R), y = v => T + (1 - (v - min) / span) * (H - T - B);
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
    return `<figure class="mk-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${label} : de ${nf(values[0])}${unit} (${monthLabel(points[0].period)}) à ${nf(values.at(-1))}${unit} (${monthLabel(points.at(-1).period)})`)}" data-mk-chart="${esc(key)}">`
      + `<line class="mk-grid-line" x1="${L}" x2="${W - R}" y1="${y(max)}" y2="${y(max)}"/><line class="mk-grid-line" x1="${L}" x2="${W - R}" y1="${y(min)}" y2="${y(min)}"/>`
      + `<text class="mk-axis" x="${L - 4}" y="${y(max) + 3}" text-anchor="end">${nf(max, 0)}</text><text class="mk-axis" x="${L - 4}" y="${y(min) + 3}" text-anchor="end">${nf(min, 0)}</text>`
      + `<text class="mk-axis" x="${L}" y="${H - 4}">${points[0].period.slice(0, 4)}</text><text class="mk-axis" x="${W - R}" y="${H - 4}" text-anchor="end">${points.at(-1).period.slice(0, 4)}</text>`
      + `<path class="mk-line" d="${d}"/><circle class="mk-dot" cx="${x(points.length - 1)}" cy="${y(values.at(-1))}" r="3.5"/>`
      + `<g class="mk-cross"><line class="mk-cross-line" y1="${T}" y2="${H - B}"/><circle class="mk-cross-dot" r="4"/></g>`
      + `<rect class="mk-hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg><figcaption class="mk-tip" aria-live="polite"></figcaption></figure>`;
  }
  function onPointer(event) {
    const svg = event.target.closest?.('[data-mk-chart]');
    if (!svg) return;
    const data = charts.get(svg.dataset.mkChart);
    if (!data) return;
    const box = svg.getBoundingClientRect(), W = 320, L = 34, R = 8, T = 8, B = 18, H = 120;
    const rel = ((event.clientX - box.left) / box.width) * W;
    const i = Math.max(0, Math.min(data.points.length - 1, Math.round(((rel - L) / (W - L - R)) * (data.points.length - 1))));
    const values = data.points.map(p => p.value), min = Math.min(...values), span = (Math.max(...values) - min) || 1;
    const cx = L + (i / (data.points.length - 1)) * (W - L - R), cy = T + (1 - (data.points[i].value - min) / span) * (H - T - B);
    const cross = svg.querySelector('.mk-cross');
    cross.classList.add('is-on');
    cross.querySelector('line').setAttribute('x1', cx); cross.querySelector('line').setAttribute('x2', cx);
    cross.querySelector('circle').setAttribute('cx', cx); cross.querySelector('circle').setAttribute('cy', cy);
    svg.parentElement.querySelector('.mk-tip').textContent = `${monthLabel(data.points[i].period)} : ${nf(data.points[i].value)}${data.unit}`;
  }

  // ——— Actualités ———
  async function paintNews(el) {
    if (!endpoint()) {
      el.innerHTML = String(html`<div class="mk-empty"><p>Les flux officiels passent par le relais « veille », pas encore configuré.</p>
        <p><a href="https://agriculture.gouv.fr/les-actualites" target="_blank" rel="noopener">Actualités du ministère de l’Agriculture</a> ·
        <a href="https://entreprendre.service-public.gouv.fr/actualites" target="_blank" rel="noopener">Actualités Service Public Entreprendre</a></p></div>`);
      return;
    }
    el.innerHTML = String(html`<p class="mk-empty" role="status">Chargement des actualités officielles…</p>`);
    let news;
    try {
      news = await data.news();
    } catch (error) {
      el.innerHTML = String(html`<div class="mk-empty"><p>Actualités indisponibles pour le moment (${error.message}).</p><button type="button" class="button secondary" data-mk="reload">Réessayer</button></div>`);
      return;
    }
    if (tab !== 'actus' || !panel()) return;
    const items = news.value.filter(n => !topic || n.topic === topic);
    el.innerHTML = String(html`<div class="mk-chips" role="group" aria-label="Thèmes">${[{id: '', label: 'Tout'}, ...TOPICS].map(t => html`<button type="button" class="mk-chip${topic === t.id ? ' is-on' : ''}" data-mk="topic" data-value="${t.id}" aria-pressed="${topic === t.id}">${t.label}</button>`)}</div>
      ${news.fresh ? '' : html`<p class="mk-note is-warn">Actualités du ${dayLabel(new Date(news.at).toISOString())} (hors ligne).</p>`}
      ${items.length ? html`<ul class="mk-news">${items.map(n => html`<li><a href="${n.link}" target="_blank" rel="noopener"><strong>${n.title}</strong></a>
        <span class="mk-note">${n.source}${n.date ? ` · ${dayLabel(n.date)}` : ''}${n.topic ? html` · <span class="mk-tag">${TOPICS.find(t => t.id === n.topic)?.label}</span>` : ''}</span>
        ${n.summary ? html`<p>${n.summary}</p>` : ''}</li>`)}</ul>` : html`<p class="mk-empty">Aucune actualité dans ce thème.</p>`}
      <p class="mk-source">Sources : flux officiels du ministère de l’Agriculture et de Service Public Entreprendre, limités aux sujets agricoles. Chaque titre ouvre l’article d’origine.${news.fresh ? ` ${updated(news)}` : ''}</p>`);
  }

  // ——— Calendrier, démarches, aides, conseils ———
  function paintCalendar(el) {
    const today = new Date().toISOString().slice(0, 10), list = upcomingDates(today, KEY_DATES);
    el.innerHTML = String(html`<section class="mk-section"><h3>Prochaines échéances</h3><ul class="mk-dates">${list.map(d => {
      const n = d.date ? daysUntil(d.date, today) : null;
      return html`<li class="mk-card"><p class="mk-date">${d.date ? dayLabel(d.date) : 'Date à venir'}${n !== null ? html` <span>${n === 0 ? 'aujourd’hui' : `dans ${n} jour${n > 1 ? 's' : ''}`}</span>` : ''}
        <span class="mk-status is-${d.status === 'confirmé' ? 'ok' : 'wait'}">${d.status === 'confirmé' ? 'Confirmé' : 'À confirmer'}</span></p>
        <strong>${d.title}</strong><p>${d.detail}</p><a href="${d.source}" target="_blank" rel="noopener">${d.sourceLabel}</a></li>`;
    })}</ul></section>
      ${LINK_GROUPS.map(g => html`<section class="mk-section"><h3>${g.title}</h3><ul class="mk-links">${g.links.map(l => html`<li><a href="${l.url}" target="_blank" rel="noopener"><strong>${l.label}</strong><span>${l.detail}</span></a></li>`)}</ul></section>`)}
      <p class="mk-source">Dates lues le ${dayLabel(VERIFIED_ON)} sur les pages officielles citées. Elles peuvent changer : la source officielle fait foi.</p>`);
  }

  function install() {
    if (installed) return;
    installed = true;
    doc.addEventListener('click', event => {
      const mk = event.target.closest?.('[data-mk]');
      if (mk && mk.closest('[data-mk-root]')) {
        const what = mk.dataset.mk;
        if (what === 'tab') setTab(mk.dataset.value);
        else if (what === 'group') { group = mk.dataset.value; paint(); }
        else if (what === 'topic') { topic = mk.dataset.value; paint(); }
        else if (what === 'family') { family[group] = mk.dataset.value; paint(); }
        else if (what === 'reload') paint();
        return;
      }
      const fo = event.target.closest?.('[data-fo]');
      if (fo && fo.closest('[data-mk-root]')) board().act(fo);
    });
    doc.addEventListener('submit', event => {
      const form = event.target.closest?.('[data-fo-form]');
      if (!form || !form.closest('[data-mk-root]')) return;
      event.preventDefault();
      board().submit(form);
    });
    doc.addEventListener('change', event => {
      const select = event.target.closest?.('[data-fo-status]');
      if (select && select.closest('[data-mk-root]')) board().setStatus(select);
    });
    doc.addEventListener('pointermove', onPointer);
    doc.addEventListener('pointerdown', onPointer);
  }

  return {open, setTab, get tab() { return tab; }};
}
