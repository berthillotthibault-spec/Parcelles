// Accueil, partie basse (refonte, étape « reste ») : « À surveiller » (style A), « Tout le reste » replié (A)
// et tuiles comptées (style B). Fonctions pures (HTML sûr, safe-html.js) et montage qui remplit les conteneurs
// de index.html (#home-watch, #home-tiles, #home-more). Les cartes secondaires (tâches, vêlages, alertes,
// activité récente) sont déplacées dans le repli sur une colonne ; wide-layout.js les remet en colonnes au-delà de 1100 px.
import {html, raw} from './safe-html.js';
import {homeCounts} from './home-model.js';
import {FOLD_CARD_IDS, foldActive} from './wide-layout.js';

export {FOLD_CARD_IDS};
export const FOLD_STORAGE_KEY = 'parcelles:home-more';
const TONES = ['brick', 'amber', 'brand', 'slate', 'prairie', 'track'];
export const watchTone = value => (TONES.includes(value) ? value : 'track');
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// Cible d’ouverture par compteur : une carte repliée, ou « Ce matin » pour les décisions.
const OPEN_TARGET = {decisions: 'morning-brief', calvings: 'calvings', notifications: 'alerts'};
const CHIP_LABEL = {decisions: 'À décider', calvings: 'Vêlages', notifications: 'Alertes'};

/**
 * Puces du repli. Les compteurs facultatifs à zéro sont masqués (homeCounts) ; « Activité récente » est toujours là.
 * @param {{today?: number, late?: number, decisions?: number, calvings?: number, alerts?: number, animals?: number, cards?: number}} n
 * @returns {{chips: {key: string, label: string, value: number|null, open: string}[], rubriques: number}}
 */
export function moreCounts({today = 0, late = 0, decisions = 0, calvings = 0, alerts = 0, animals = 0, cards = 0} = {}) {
  const chips = homeCounts({today, late, decisions, calvings, alerts, animals})
    .filter(c => !c.hidden && OPEN_TARGET[c.target])
    .map(c => ({key: c.key, label: CHIP_LABEL[c.target], value: c.value, open: OPEN_TARGET[c.target]}));
  chips.push({key: 'recent', label: 'Activité récente', value: null, open: 'recent'});
  return {chips, rubriques: Math.max(0, Number(cards) || 0)};
}

/** Libellé du repli : « 5 rubriques » (le total des cartes repliées encore affichées). */
export const moreSummaryText = n => plural(Math.max(0, Number(n) || 0), 'rubrique', 'rubriques');

/**
 * Tuiles du style B : travail (ajout), décisions et vêlages (ouvrent le contenu replié).
 * @param {{decisions?: number, calvings?: number}} n
 */
export function tileRows({decisions = 0, calvings = 0} = {}) {
  return [
    {label: 'Travail', value: '+1', tone: 'vert', action: 'new-work'},
    {label: 'À décider', value: String(Number(decisions) || 0), tone: 'paille', open: 'morning-brief'},
    {label: 'Vêlages', value: String(Number(calvings) || 0), tone: 'vert', open: 'calvings'},
  ];
}

/**
 * Bloc « À surveiller » (style A) : surtitre et compteur, mini-carte 96 x 104 (quatre tuiles d’état), deux lignes repliées.
 * Textes venus des données : échappés par html``.
 * @param {{title?: string, message?: string, tone?: string}[]} alerts
 */
export function watchHtml(alerts = []) {
  const list = alerts.slice(0, 4);
  const tiles = [0, 1, 2, 3].map(i => `<i class="home-minimap-tile is-${watchTone(list[i]?.tone)}" aria-hidden="true"></i>`).join('');
  return html`<div class="home-watch-head"><h2 id="home-watch-title" class="home-watch-title">À surveiller</h2><span class="home-watch-count">${plural(alerts.length, 'alerte', 'alertes')}</span></div>
    <div class="home-watch-body"><div class="home-minimap" aria-hidden="true">${raw(tiles)}<i class="home-minimap-route"></i></div>
    <div class="home-watch-lines">${alerts.slice(0, 2).map(a => html`<button type="button" class="home-watch-line" data-action="open-notifications">
      <span class="home-watch-dot is-${watchTone(a.tone)}" aria-hidden="true"></span>
      <span class="home-watch-text"><b>${a.title || 'Alerte'}</b>${a.message ? html`<small>${a.message}</small>` : ''}</span><span class="home-chevron" aria-hidden="true">›</span></button>`)}</div></div>`;
}

/** Puces du repli (A) : chaque puce ouvre sa carte ou sa section. */
export function chipsHtml(rows = []) {
  return rows.map(r => html`<button type="button" class="home-more-chip" data-home-open="${r.open}">${r.label}${r.value != null ? html` <b>${r.value}</b>` : ''}</button>`);
}

/** Tuiles du style B (56 px) : « +1 Travail » ouvre la saisie, les autres ouvrent le contenu replié. */
export function tilesHtml(rows = []) {
  return rows.map(t => (t.action
    ? html`<button type="button" class="home-tile" data-tone="${t.tone}" data-action="${t.action}"><b>${t.value}</b><span>${t.label}</span><span class="home-chevron" aria-hidden="true">›</span></button>`
    : html`<button type="button" class="home-tile" data-tone="${t.tone}" data-home-open="${t.open}" aria-expanded="false"><b>${t.value}</b><span>${t.label}</span><span class="home-chevron" aria-hidden="true">›</span></button>`));
}

/**
 * Montage. Ne déplace que les cartes secondaires (classe hidden respectée) et ne touche pas aux données.
 * Sur grand écran (≥ 1100 px) rien n’est rendu ici : wide-layout.js masque ces blocs et range les cartes en colonnes.
 * @param {{doc?: Document, win?: Window, storage?: Storage|null}} [options]
 */
export function createHomeMoreUI({doc = globalThis.document, win = globalThis.window, storage = null} = {}) {
  if (!doc || !win) return {render() {}};
  const $ = id => doc.getElementById(id);
  let wired = false, restored = false;
  const read = () => { try { return storage?.getItem(FOLD_STORAGE_KEY) ?? null; } catch { return null; } };
  const write = value => { try { storage?.setItem(FOLD_STORAGE_KEY, value); } catch { /* stockage indisponible : pas de mémoire */ } };
  const setBlock = (el, shown) => { el.hidden = !shown; delete el.dataset.wideHidden; };
  // Éléments d’accueil rangés dans « Tout le reste » en une colonne (A : aussi « Maintenant » ; B : « Maintenant » reste en tête).
  // Un repère (commentaire) remplace l’élément à sa place d’origine, pour le retour en colonnes (wide-layout).
  const PARK_IDS = ['getting-started', 'story-name-prompt', 'home-late', 'today-summary', 'today-quick-actions', 'morning-brief', 'day-review', 'home-custom-empty'];
  // « Ce matin » (style A) : le bloc de portance vit dans la carte météo ; il part dans le repli pour garder la météo courte.
  const A_ONLY = ['next-action', 'soil-water-home'];
  const parked = new Map();
  function park(id, body) {
    const el = doc.getElementById(id);
    if (!el || !body || el.parentElement === body) return;
    let ph = parked.get(id);
    if (!ph) { ph = doc.createComment(`accueil:${id}`); parked.set(id, ph); }
    if (!ph.isConnected) el.before(ph);
    body.append(el);
  }
  function unpark(id) {
    const el = doc.getElementById(id), ph = parked.get(id);
    if (!el || !ph?.isConnected || el.parentElement === ph.parentElement) return;
    ph.before(el);
  }
  function syncExtras(style, body) {
    for (const id of [...PARK_IDS, ...A_ONLY]) {
      const want = body && (A_ONLY.includes(id) ? style === 'terroir' : PARK_IDS.includes(id));
      if (want) park(id, body); else unpark(id);
    }
  }

  function wire(more) {
    if (wired) return;
    wired = true;
    more.addEventListener('toggle', () => {
      write(more.open ? '1' : '0');
      doc.querySelectorAll('#home-tiles [data-home-open]').forEach(b => b.setAttribute('aria-expanded', String(more.open)));
    });
    doc.addEventListener('click', event => {
      const btn = event.target?.closest?.('[data-home-open]');
      if (!btn) return;
      const id = btn.dataset.homeOpen;
      const target = $(id) || doc.querySelector(`#view-today [data-home-card="${id}"]`);
      if (!target) return;
      if (more.contains(target)) {
        // Tuile du style B : bascule l’affichage du contenu replié.
        if (btn.closest('#home-tiles') && more.open) more.open = false;
        else more.open = true;
      }
      target.scrollIntoView?.({block: 'start'});
    });
  }

  /**
   * @param {{alerts?: any[], decisions?: number, calvings?: number, today?: number, late?: number, animals?: number}} args
   * À appeler après homeStoryUI.header et renderCalvingsCard, avant wideLayoutUI.today (les cartes doivent être dans le repli).
   */
  function render(args = {}) {
    const more = $('home-more'), watch = $('home-watch'), tiles = $('home-tiles');
    if (!more || !watch || !tiles) return;
    wire(more);
    if (!restored) { restored = true; if (read() === '1') more.open = true; }
    const style = doc.documentElement.dataset.style === 'champ' ? 'champ' : 'terroir';
    const narrow = foldActive(win.innerWidth || doc.documentElement.clientWidth || 0);
    syncExtras(style, narrow ? more.querySelector('.home-more-body') : null);
    if (!narrow) return; // grand écran : wide-layout.js gère
    const alerts = Array.isArray(args.alerts) ? args.alerts : [];
    const body = more.querySelector('.home-more-body');
    const cards = FOLD_CARD_IDS.map(id => doc.querySelector(`#view-today [data-home-card="${id}"]`)).filter(Boolean);
    for (const card of cards) {
      if (body && card.parentElement !== body) body.append(card);
      card.dataset.homeFold = 'more';
    }
    const shownCards = cards.filter(c => !c.classList.contains('hidden')).length;
    const counts = moreCounts({...args, alerts: alerts.length, cards: shownCards});
    if (alerts.length) watch.innerHTML = String(watchHtml(alerts));
    setBlock(watch, alerts.length > 0 && style === 'terroir');
    tiles.innerHTML = tilesHtml(tileRows(args)).map(String).join('');
    setBlock(tiles, style === 'champ');
    setBlock(more, true);
    const count = $('home-more-count');
    if (count) count.textContent = moreSummaryText(shownCards);
    const chipBox = $('home-more-chips');
    if (chipBox) chipBox.innerHTML = chipsHtml(counts.chips).map(String).join('');
    doc.querySelectorAll('#home-tiles [data-home-open]').forEach(b => b.setAttribute('aria-expanded', String(more.open)));
  }
  return {render};
}
