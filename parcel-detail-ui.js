// n° 58 — Fiche parcelle selon le style : A « Terroir épuré + » (défaut) et B « Plein champ ».
// Ce module ORDONNE les morceaux HTML déjà produits par les modules existants (parcelSituation, soil-water-ui,
// regulatory, phenology, sowing, charts, farm, comments, grazing, etc.). Il ne crée aucune action ni donnée :
// les data-action, data-id, data-soil-card, data-pheno-card, data-sowing-card et #parcel-comments sont repris tels quels.
import {isPending} from './home-priorities.js';
import {escapeHtml as e} from './utils.js';

export const DETAIL_VISIBLE_TABS = 4;

// Groupes A (4 repliés) et lignes B (8 blocs de 56 px), dans l’ordre des maquettes.
export const FOLD_GROUPS_A = {
  sol: {title: 'Sol et climat', detail: 'Sol, températures, portance'},
  reg: {title: 'Réglementaire', detail: 'Natura 2000 · ZNT'},
  memoire: {title: 'Mémoire et pilotage', detail: 'Historique, notes, commentaires'},
  animaux: {title: 'Animaux au pré', detail: 'Aucun animal en ce moment'}
};
export const FOLD_LINES_B = [
  ['animaux', 'Animaux au pré'],
  ['reg', 'Réglementaire'],
  ['analyse', 'Analyse de sol'],
  ['sommes', 'Sommes de températures'],
  ['portance', 'Portance'],
  ['historique', 'Historique'],
  ['memoire', 'Mémoire et pilotage'],
  ['commentaires', 'Commentaires']
];

// Persistance des replis : clé `${id}|${groupe}` -> ouvert (true) ou fermé (false). Survit aux re-rendus.
const foldStates = new Map();
const nonEmpty = value => String(value ?? '').trim() !== '';

export const foldKey = (id, group) => `${id}|${group}`;
export function foldIsOpen(key, defaultOpen = false) {
  return foldStates.has(key) ? foldStates.get(key) === true : defaultOpen === true;
}
export function setFoldState(key, open) {
  foldStates.set(key, open === true);
}
// Ouverture par défaut seulement si le groupe porte un signal (portance à éviter, Natura 2000, retard).
export function foldDefaultOpen(group, signals = {}) {
  return signals?.[group] === true;
}

// Onglets : 4 visibles puis « Plus » ; l’onglet actif reste visible (le bouton « Plus » porte alors is-active).
export function tabsModel(tabs = [], activeKey = '', visible = DETAIL_VISIBLE_TABS) {
  const list = Array.isArray(tabs) ? tabs : [];
  const shown = list.slice(0, visible), hidden = list.slice(visible);
  return {shown, hidden, activeHidden: hidden.some(([key]) => key === activeKey)};
}
export function tabsHtml({id, tabs = [], activeKey = ''}) {
  const m = tabsModel(tabs, activeKey);
  const tab = ([key, label], overflow) => `<button class="${activeKey === key ? 'is-active' : ''}" data-action="parcel-tab" data-id="${e(id)}" data-tab="${e(key)}"${overflow ? ' data-overflow' : ''}>${e(label)}</button>`;
  const more = m.hidden.length ? `<button type="button" class="${m.activeHidden ? 'is-active' : ''}" data-detail-more aria-expanded="false">Plus</button>` : '';
  return m.shown.map(t => tab(t, false)).join('') + more + m.hidden.map(t => tab(t, true)).join('');
}

// État clé (portance) : ligne ambre sous le titre en A ; en B, pilule dans la carte « Prochain travail ».
export function keyStateHtml(key) {
  if (!key?.label) return '';
  return `<p class="detail-key" data-tone="${e(key.tone || 'warning')}"><strong>${e(key.label)}</strong>${key.detail ? `<span>${e(key.detail)}</span>` : ''}</p>`;
}

// Prochain travail : « Commencer » seulement si le travail est en attente (start-planned-work ne fait rien sinon).
export function nextBlockHtml({next, id, dateLabel = '', style = 'terroir', keyHtml = ''}) {
  const item = next?.item;
  if (!item) return '';
  const work = next.kind === 'work';
  const title = item.type || item.title || 'Action';
  const when = `${next.overdue ? 'En retard · ' : ''}${dateLabel || 'Sans échéance'}`;
  let actions;
  // « Commencer » seulement pour un travail en attente (pas déjà « En cours »).
  if (work && isPending(item) && item.status !== 'En cours') actions = `<button class="button primary" data-action="start-planned-work" data-id="${e(item.id)}">Commencer</button><button class="button secondary" data-action="postpone-work" data-id="${e(item.id)}">Reporter</button>`;
  else actions = `<button class="button secondary" data-action="${work ? 'edit-work' : 'edit-task'}" data-id="${e(item.id)}">Ouvrir</button>`;
  const head = style === 'champ' ? `<p class="detail-next-kicker">PROCHAIN TRAVAIL · ${e(when)}</p>` : `<p class="eyebrow">${work ? 'Travail prévu' : 'Tâche'} · ${e(when)}</p>`;
  return `<section class="detail-next" aria-label="Prochain travail">${head}${style === 'champ' ? keyHtml : ''}<h2>${e(title)}</h2><div class="detail-next-actions">${actions}</div></section>`;
}

// Repli <details> : summary natif, persistance par clé, ouverture par défaut selon les signaux.
export function foldHtml({id, group, title, detail = '', count = 0, value = '', body = '', signals = {}, style = 'terroir'}) {
  const key = foldKey(id, group);
  const open = foldIsOpen(key, foldDefaultOpen(group, signals));
  const badge = style === 'champ'
    ? (nonEmpty(value) ? `<span class="parcel-fold-value">${e(value)}</span>` : '')
    : (count > 0 ? `<b>${count}</b>` : '');
  return `<details class="parcel-fold" data-group="${e(group)}" data-fold-key="${e(key)}"${open ? ' open' : ''}><summary><span class="parcel-fold-title">${e(title)}${detail ? `<small>${e(detail)}</small>` : ''}</span>${badge}</summary><div class="parcel-fold-body">${body}</div></details>`;
}

// Assemble la fiche. `parts` contient les morceaux HTML déjà rendus (voir NOTES.md) :
// key (objet portanceKeyState), situation, metrics (4 cartes), band (3 cartes, B), grazing, grazingCount,
// soilWater, soilAnalysis, phenology, sowing, charts, regulatory, ift, seeds, note, last, frieze, farm, comments,
// values (texte court par ligne B), signals ({sol, reg, memoire}).
// Renvoie {key, body} : key va dans #parcel-detail-key (A seulement), body dans #parcel-detail-body.
export function composeDetail({style = 'terroir', id, parts = {}, dateLabel = ''}) {
  const p = parts || {};
  const champ = style === 'champ';
  const keyObj = p.key || null;
  const next = nextBlockHtml({next: p.next, id, dateLabel, style, keyHtml: champ ? keyStateHtml(keyObj) : ''});
  const situation = p.situation || '';
  if (!champ) {
    const sol = [p.soilWater, p.soilAnalysis, p.phenology, p.sowing, p.charts];
    const memoire = [p.metrics, p.ift, p.seeds, p.note, p.last, p.frieze, p.farm, p.comments];
    const groups = [
      foldHtml({id, group: 'sol', ...FOLD_GROUPS_A.sol, count: sol.filter(nonEmpty).length, body: sol.join(''), signals: p.signals, style}),
      foldHtml({id, group: 'reg', ...FOLD_GROUPS_A.reg, count: nonEmpty(p.regulatory) ? 1 : 0, body: p.regulatory || '', signals: p.signals, style}),
      foldHtml({id, group: 'memoire', ...FOLD_GROUPS_A.memoire, count: 0, body: memoire.join(''), signals: p.signals, style}),
      foldHtml({id, group: 'animaux', ...FOLD_GROUPS_A.animaux, detail: p.grazingCount ? 'Animaux présents' : FOLD_GROUPS_A.animaux.detail, count: p.grazingCount ? 1 : 0, body: p.grazing || '', signals: p.signals, style})
    ];
    return {
      key: keyStateHtml(keyObj),
      body: `${next}${situation}<div class="detail-fold-head"><span>Sur la parcelle</span><span>${groups.length} groupes</span></div><div class="detail-fold-list">${groups.join('')}</div>`
    };
  }
  const v = p.values || {};
  const lines = {
    animaux: {title: 'Animaux au pré', value: v.animaux ?? (p.grazingCount ? 'En cours' : 'Aucun'), body: p.grazing || ''},
    reg: {title: 'Réglementaire', value: v.reg ?? 'Natura 2000 · ZNT', body: p.regulatory || ''},
    analyse: {title: 'Analyse de sol', value: v.analyse ?? (nonEmpty(p.soilAnalysis) ? '' : 'À saisir'), body: p.soilAnalysis || ''},
    sommes: {title: 'Sommes de températures', value: v.sommes ?? '', body: [p.phenology, p.sowing, p.charts].filter(nonEmpty).join('')},
    portance: {title: 'Portance', value: v.portance ?? '', body: p.soilWater || ''},
    historique: {title: 'Historique', value: v.historique ?? '', body: `<p><button class="button secondary" data-action="parcel-tab" data-id="${e(id)}" data-tab="history">Ouvrir l’historique</button></p>`},
    memoire: {title: 'Mémoire et pilotage', value: '', body: [p.frieze, p.ift, p.seeds, p.note, p.last, p.farm].filter(nonEmpty).join('')},
    commentaires: {title: 'Commentaires', value: '', body: p.comments || ''}
  };
  const folds = FOLD_LINES_B.map(([group]) => foldHtml({id, group, title: lines[group].title, value: lines[group].value, body: lines[group].body, signals: p.signals, style}));
  const band = p.band || p.metrics || '';
  return {
    key: '',
    body: `${band ? `<div class="detail-band">${band}</div>` : ''}${next}${situation}<div class="detail-fold-head"><span>DÉTAILS REPLIÉS</span><span>${FOLD_LINES_B.length} BLOCS</span></div><div class="detail-fold-list">${folds.join('')}</div>`
  };
}

// En-tête : sous-titre riche découpé. Eyebrow « commune · campagne », sous-titre « culture · surface ».
// Lignage et synchro ne sont plus dans l’en-tête : la fiche les place dans « Mémoire et pilotage ».
export function heroTextParts({parcel, campaign = '', surfaceLabel = '', style = 'terroir'}) {
  const commune = parcel?.commune || '';
  const eyebrow = [commune, campaign].filter(nonEmpty).join(' · ');
  const subtitle = [parcel?.culture || 'Culture non renseignée', surfaceLabel].filter(nonEmpty).join(' · ');
  return {eyebrow: style === 'champ' ? eyebrow.toUpperCase() : eyebrow, subtitle};
}

// Délégation unique (à appeler une fois) : bouton « Plus » des onglets et ouverture des replis.
// À l’ouverture d’un repli, un événement resize est émis : Leaflet (trackResize) et les graphiques se redimensionnent.
let bound = false;
export function bindDetailUI(doc = globalThis.document) {
  if (!doc || bound) return false;
  bound = true;
  doc.addEventListener('toggle', ev => {
    const d = ev.target;
    if (!d?.matches?.('details.parcel-fold')) return;
    if (d.dataset.foldKey) setFoldState(d.dataset.foldKey, d.open);
    if (d.open && doc.defaultView) doc.defaultView.dispatchEvent(new Event('resize'));
  }, true);
  doc.addEventListener('click', ev => {
    const button = ev.target?.closest?.('[data-detail-more]');
    if (!button) return;
    const nav = button.closest('.detail-tabs');
    const open = !nav?.classList.contains('is-more-open');
    nav?.classList.toggle('is-more-open', open);
    button.setAttribute('aria-expanded', String(open));
  });
  return true;
}
