// @ts-check
// Phase 8 (10.56) : outils MCP exécutés par l'appli. Logique pure, sans DOM.
// Le serveur MCP (tools/parcelles-mcp.mjs, sur l'ordinateur de l'utilisateur) relaie chaque appel d'outil
// de l'assistant IA vers l'appli ouverte ; l'appli répond à partir de ses propres données.
// - lecture : réponses compactes (texte lisible + données JSON), plafonnées en nombre de lignes ;
// - navigation : ce que l'écran doit montrer (mcp-bridge-ui.js l'exécute) ;
// - écriture : jamais directe. L'appel devient une action de l'assistant (assistant-actions.js) que
//   l'utilisateur confirme ou refuse dans l'appli.
import {grazingDate, grazingStatus, grazingTotal, grazingType} from './grazing.js';
import {agendaDate, isPending} from './home-priorities.js';
import {campaignFor, normalize, toNumber} from './utils.js';

/** Version du catalogue d'outils : identique dans tools/parcelles-mcp.mjs (test-mcp.mjs le vérifie). */
export const MCP_CATALOG_VERSION = 1;
export const MCP_DEFAULT_PORT = 47821;
export const MAX_ROWS = 200;

export const READ_TOOLS = Object.freeze(['farm_overview', 'list_parcels', 'get_parcel', 'list_works', 'list_tasks', 'list_observations', 'list_stock', 'list_grazing']);
export const NAV_TOOLS = Object.freeze(['open_screen', 'open_parcel', 'show_parcels_on_map']);
/** Outil MCP → type d'action de l'assistant (brouillon et confirmation : assistant-actions.js). */
export const WRITE_TOOLS = Object.freeze({create_observation: 'create_observation', record_stock_movement: 'stock_movement', end_grazing: 'grazing_exit', plan_works: 'plan_works'});
export const MCP_TOOL_NAMES = Object.freeze([...READ_TOOLS, ...NAV_TOOLS, ...Object.keys(WRITE_TOOLS)]);
export const SCREENS = Object.freeze({today: 'Accueil', map: 'Carte', parcels: 'Parcelles', work: 'Planning'});

/** @param {string} name */
export const toolKind = name => READ_TOOLS.includes(name) ? 'read' : NAV_TOOLS.includes(name) ? 'navigate' : Object.hasOwn(WRITE_TOOLS, name) ? 'write' : '';

/** Libellé court d'un appel pour le journal de l'écran. @param {string} name */
export function toolLabel(name) {
  return ({farm_overview: 'Résumé de l’exploitation', list_parcels: 'Liste des parcelles', get_parcel: 'Fiche d’une parcelle', list_works: 'Liste des travaux',
    list_tasks: 'Liste des tâches', list_observations: 'Observations', list_stock: 'Stocks', list_grazing: 'Pâturage', open_screen: 'Ouvrir un écran',
    open_parcel: 'Ouvrir une parcelle', show_parcels_on_map: 'Montrer sur la carte', create_observation: 'Nouvelle observation',
    record_stock_movement: 'Mouvement de stock', end_grazing: 'Sortie du pré', plan_works: 'Travaux à planifier'})[name] || name;
}

/** @param {any} state @param {string} type @returns {any[]} */
const live = (state, type) => (state?.[type] || []).filter(row => row && !row.deletedAt);
/** @param {unknown} value @param {number} [max] */
const str = (value, max = 200) => String(value ?? '').trim().slice(0, max);
/** @param {unknown} value */
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
/** @param {unknown} value @param {number} fallback */
const limitOf = (value, fallback = 50) => Math.max(1, Math.min(MAX_ROWS, Math.floor(Number(value)) || fallback));
/** @param {number} value */
const round = value => Math.round(toNumber(value) * 100) / 100;
/** @param {unknown} query @param {...unknown} fields */
const matches = (query, ...fields) => { const q = normalize(String(query || '')); return !q || fields.some(f => normalize(String(f ?? '')).includes(q)); };

class ToolError extends Error {}
/** @param {string} message */
const fail = message => { throw new ToolError(message); };

/** Parcelle par identifiant ou par nom exact (sans accents ni casse), sinon par nom partiel unique. @param {any} state @param {any} args */
export function findParcel(state, args = {}) {
  const parcels = live(state, 'parcelles');
  if (args.parcelId) return parcels.find(p => p.id === args.parcelId) || null;
  const name = normalize(args.parcelName || '');
  if (!name) return null;
  const exact = parcels.filter(p => normalize(p.nom) === name);
  if (exact.length === 1) return exact[0];
  const partial = parcels.filter(p => normalize(p.nom).includes(name));
  return partial.length === 1 ? partial[0] : null;
}

/** @param {any} state @param {any} args */
function needParcel(state, args) {
  if (!args.parcelId && !args.parcelName) fail('Indiquez parcelId ou parcelName.');
  return findParcel(state, args) || fail('Parcelle introuvable (ou plusieurs parcelles correspondent à ce nom) : utilisez list_parcels pour obtenir son identifiant.');
}

/** @param {any} p @param {Map<string,string>} clients */
const parcelRow = (p, clients) => ({id: p.id, name: p.nom || '', surfaceHa: round(p.surfaceHa), crop: p.culture || '', commune: p.commune || '', ...(p.clientId ? {client: clients.get(p.clientId) || ''} : {}), hasContour: Boolean(p.geometry), ...(p.archived ? {archived: true} : {})});
/** @param {any} w @param {Map<string,string>} names */
const workRow = (w, names) => ({id: w.id, date: agendaDate(w) || str(w.date, 10), status: w.status || 'Terminé', type: w.type || '', parcelId: w.parcelId || '', parcel: names.get(w.parcelId) || '', ...(w.operator ? {operator: w.operator} : {}), ...(toNumber(w.surfaceWorked) ? {surfaceHa: round(w.surfaceWorked)} : {}), ...(toNumber(w.cost) ? {costEur: round(w.cost)} : {}), ...(w.note ? {note: str(w.note, 300)} : {})});
/** @param {any} s @param {Map<string,string>} names @param {string} today */
const grazingRow = (s, names, today) => ({id: s.id, parcelId: s.parcelId || '', parcel: names.get(s.parcelId) || '', lot: s.nom || '', animals: grazingTotal(s), animalType: grazingType(s), start: str(s.startDate, 10), end: s.endDate ? str(s.endDate, 10) : '', status: grazingStatus(s, {date: today})});
/** @param {any} item */
const isLow = item => item.alertBelow !== null && item.alertBelow !== undefined && item.alertBelow !== '' && toNumber(item.quantity) <= toNumber(item.alertBelow);

/** Réponse d'un outil : texte pour l'IA + données structurées. @param {string} text @param {any} data */
const answer = (text, data) => ({ok: true, text, data});
/** @param {any[]} rows @param {number} limit */
const page = (rows, limit) => ({rows: rows.slice(0, limit), total: rows.length, truncated: rows.length > limit});

/** @type {Record<string, (state: any, args: any, env: {today: string}) => {ok: true, text: string, data: any}>} */
const READERS = {
  farm_overview(state, _args, {today}) {
    const parcels = live(state, 'parcelles').filter(p => !p.archived), works = live(state, 'interventions');
    const byCrop = new Map();
    for (const p of parcels) { const c = p.culture || 'Sans culture'; byCrop.set(c, round((byCrop.get(c) || 0) + toNumber(p.surfaceHa))); }
    const pending = works.filter(w => isPending(w)), late = pending.filter(w => agendaDate(w) && agendaDate(w) < today);
    const tasks = live(state, 'tasks').filter(t => isPending(t, 'task'));
    const names = new Map(parcels.map(p => [p.id, p.nom]));
    const data = {
      farm: {name: state?.exploitation?.nom || '', commune: state?.exploitation?.commune || ''}, today, campaign: campaignFor(today),
      parcels: {count: parcels.length, surfaceHa: round(parcels.reduce((s, p) => s + toNumber(p.surfaceHa), 0)), byCrop: Object.fromEntries([...byCrop].sort((a, b) => b[1] - a[1]))},
      works: {pending: pending.length, late: late.length, nextDays: pending.filter(w => agendaDate(w) >= today).sort((a, b) => agendaDate(a).localeCompare(agendaDate(b))).slice(0, 10).map(w => workRow(w, names))},
      tasks: {pending: tasks.length, late: tasks.filter(t => isDay(t.dueDate) && t.dueDate < today).length},
      observationsToWatch: live(state, 'observations').filter(o => !o.resolvedAt && o.status !== 'Résolue').length,
      grazingNow: live(state, 'grazingSessions').filter(s => grazingStatus(s, {date: today}) === 'current').map(s => grazingRow(s, names, today)),
      lowStock: live(state, 'stockItems').filter(isLow).map(i => ({id: i.id, name: i.name, quantity: toNumber(i.quantity), unit: i.unit || '', alertBelow: toNumber(i.alertBelow)}))
    };
    const text = `${data.farm.name || 'Exploitation'} : ${data.parcels.count} parcelles, ${data.parcels.surfaceHa} ha (campagne ${data.campaign}). ` +
      `${data.works.pending} travaux à faire dont ${data.works.late} en retard, ${data.tasks.pending} tâches, ${data.grazingNow.length} lot(s) au pré, ${data.lowStock.length} stock(s) bas.`;
    return answer(text, data);
  },
  list_parcels(state, args) {
    const clients = new Map(live(state, 'clients').map(c => [c.id, c.name || c.nom || '']));
    const rows = live(state, 'parcelles').filter(p => (args.includeArchived || !p.archived) && matches(args.query, p.nom, p.culture, p.commune) && matches(args.crop, p.culture))
      .sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr')).map(p => parcelRow(p, clients));
    const out = page(rows, limitOf(args.limit, MAX_ROWS));
    return answer(`${out.total} parcelle(s)${out.truncated ? `, ${out.rows.length} affichées` : ''}.`, out);
  },
  get_parcel(state, args, {today}) {
    const p = needParcel(state, args), names = new Map([[p.id, p.nom]]);
    const clients = new Map(live(state, 'clients').map(c => [c.id, c.name || c.nom || '']));
    const works = live(state, 'interventions').filter(w => w.parcelId === p.id);
    const done = works.filter(w => !isPending(w)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 20);
    const pending = works.filter(w => isPending(w)).sort((a, b) => agendaDate(a).localeCompare(agendaDate(b)));
    const data = {...parcelRow(p, clients), ilot: p.ilot || '', notes: str(p.notes, 1000),
      pendingWorks: pending.map(w => workRow(w, names)), recentWorks: done.map(w => workRow(w, names)),
      observations: live(state, 'observations').filter(o => o.parcelId === p.id && !o.resolvedAt).map(o => ({id: o.id, date: o.date || '', type: o.type || '', title: o.title || '', severity: o.severity || 'info', note: str(o.note, 300)})),
      grazing: live(state, 'grazingSessions').filter(s => s.parcelId === p.id && grazingStatus(s, {date: today}) === 'current').map(s => grazingRow(s, names, today))};
    return answer(`${p.nom} : ${data.surfaceHa} ha${p.culture ? `, ${p.culture}` : ''}, ${pending.length} ${pending.length > 1 ? 'travaux' : 'travail'} à faire.`, data);
  },
  list_works(state, args) {
    const status = ['pending', 'done', 'all'].includes(args.status) ? args.status : 'all';
    const parcel = args.parcelId || args.parcelName ? needParcel(state, args) : null;
    if ((args.from && !isDay(args.from)) || (args.to && !isDay(args.to))) fail('Dates attendues au format AAAA-MM-JJ.');
    const names = new Map(live(state, 'parcelles').map(p => [p.id, p.nom]));
    const rows = live(state, 'interventions').filter(w => {
      const pending = isPending(w), day = agendaDate(w) || str(w.date, 10);
      return (status === 'all' || (status === 'pending') === pending) && (!parcel || w.parcelId === parcel.id) && matches(args.type, w.type) &&
        (!args.from || day >= args.from) && (!args.to || day <= args.to);
    }).map(w => workRow(w, names)).sort((a, b) => status === 'pending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
    const out = page(rows, limitOf(args.limit, 50));
    return answer(`${out.total} ${out.total > 1 ? 'travaux' : 'travail'}${out.truncated ? `, ${out.rows.length} affichés (précisez from, to ou limit)` : ''}.`, out);
  },
  list_tasks(state, args) {
    const names = new Map(live(state, 'parcelles').map(p => [p.id, p.nom]));
    const rows = live(state, 'tasks').filter(t => args.status === 'all' || (args.status === 'done' ? !isPending(t, 'task') : isPending(t, 'task')))
      .sort((a, b) => String(a.dueDate || '9').localeCompare(String(b.dueDate || '9')))
      .map(t => ({id: t.id, title: t.title || '', dueDate: t.dueDate || '', status: t.status || 'À faire', ...(t.parcelId ? {parcelId: t.parcelId, parcel: names.get(t.parcelId) || ''} : {}), ...(t.note ? {note: str(t.note, 300)} : {})}));
    const out = page(rows, limitOf(args.limit, 50));
    return answer(`${out.total} tâche(s).`, out);
  },
  list_observations(state, args) {
    const parcel = args.parcelId || args.parcelName ? needParcel(state, args) : null;
    const names = new Map(live(state, 'parcelles').map(p => [p.id, p.nom]));
    const rows = live(state, 'observations').filter(o => (args.includeResolved || !o.resolvedAt) && (!parcel || o.parcelId === parcel.id))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .map(o => ({id: o.id, date: o.date || '', type: o.type || '', title: o.title || '', severity: o.severity || 'info', status: o.status || '', parcelId: o.parcelId || '', parcel: names.get(o.parcelId) || '', ...(o.note ? {note: str(o.note, 300)} : {})}));
    const out = page(rows, limitOf(args.limit, 50));
    return answer(`${out.total} observation(s).`, out);
  },
  list_stock(state, args) {
    const rows = live(state, 'stockItems').filter(i => matches(args.query, i.name, i.category) && (!args.lowOnly || isLow(i)))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'))
      .map(i => ({id: i.id, name: i.name || '', category: i.category || '', quantity: toNumber(i.quantity), unit: i.unit || '', ...(i.alertBelow !== null && i.alertBelow !== undefined && i.alertBelow !== '' ? {alertBelow: toNumber(i.alertBelow), low: isLow(i)} : {})}));
    const out = page(rows, limitOf(args.limit, MAX_ROWS));
    return answer(`${out.total} produit(s) en stock.`, out);
  },
  list_grazing(state, args, {today}) {
    const names = new Map(live(state, 'parcelles').map(p => [p.id, p.nom]));
    const rows = live(state, 'grazingSessions').map(s => grazingRow(s, names, today)).filter(s => args.all || s.status === 'current')
      .sort((a, b) => b.start.localeCompare(a.start));
    const out = page(rows, limitOf(args.limit, 50));
    return answer(`${out.total} lot(s)${args.all ? '' : ' au pré aujourd’hui'}.`, out);
  }
};

/**
 * Plan d'une navigation, exécuté par l'écran : {screen} | {parcelId} | {parcelIds}.
 * @param {string} name @param {any} state @param {any} args
 */
function navigation(name, state, args) {
  if (name === 'open_screen') {
    if (!Object.hasOwn(SCREENS, args.screen)) fail(`Écran attendu : ${Object.keys(SCREENS).join(', ')}.`);
    return {ok: true, navigate: {screen: args.screen}, text: `Écran « ${SCREENS[/** @type {keyof typeof SCREENS} */ (args.screen)]} » ouvert.`};
  }
  if (name === 'open_parcel') {
    const p = needParcel(state, args);
    return {ok: true, navigate: {parcelId: p.id}, text: `Fiche de « ${p.nom} » ouverte.`};
  }
  const ids = Array.isArray(args.parcelIds) ? args.parcelIds : [], wanted = Array.isArray(args.parcelNames) ? args.parcelNames : [];
  const found = [...ids.map(id => findParcel(state, {parcelId: id})), ...wanted.map(n => findParcel(state, {parcelName: n}))].filter(Boolean);
  const shown = [...new Map(found.filter(p => p.geometry).map(p => [p.id, p])).values()].slice(0, 500);
  if (!shown.length) fail('Aucune de ces parcelles n’a de contour sur la carte.');
  return {ok: true, navigate: {parcelIds: shown.map(p => p.id)}, text: `${shown.length} parcelle(s) surlignée(s) sur la carte : ${shown.map(p => p.nom).join(', ')}.`};
}

/** Action de l'assistant correspondant à un outil d'écriture. @param {string} name @param {any} args */
export function writeAction(name, args = {}) {
  const type = /** @type {Record<string,string>} */ (WRITE_TOOLS)[name];
  if (!type) return null;
  const payload = name === 'plan_works' ? {works: Array.isArray(args.works) ? args.works : []} : {...args};
  return {type, label: toolLabel(name), payload};
}

/**
 * Exécute un outil de lecture ou de navigation. Une écriture renvoie {ok:true, write:action} : l'écran
 * demande la confirmation. Erreur métier : {ok:false, error}.
 * @param {string} name @param {any} args @param {any} state @param {{today?: string, allowWrites?: boolean, allowNavigation?: boolean}} [options]
 */
export function runTool(name, args, state, {today = grazingDate(), allowWrites = true, allowNavigation = true} = {}) {
  const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const kind = toolKind(name);
  if (!kind) return {ok: false, error: `Outil inconnu : ${name}. Mettez à jour tools/parcelles-mcp.mjs ou l’appli.`};
  try {
    if (kind === 'read') return READERS[name](state, input, {today});
    if (kind === 'navigate') return allowNavigation ? navigation(name, state, input) : {ok: false, error: 'L’utilisateur n’autorise pas l’IA à changer l’écran (Piloter avec une IA).'};
    if (!allowWrites) return {ok: false, error: 'L’utilisateur n’autorise pas les propositions d’écriture (Piloter avec une IA). Rien n’a été enregistré.'};
    return {ok: true, write: writeAction(name, input)};
  } catch (error) {
    if (error instanceof ToolError) return {ok: false, error: error.message};
    throw error;
  }
}

/** Code d'appairage : 12 caractères sans ambiguïté (pas de 0/O, 1/I/L), groupés par 4. @param {(n: number) => Uint8Array} [random] */
export function newPairingCode(random = n => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', bytes = random(12);
  let code = '';
  for (let i = 0; i < 12; i++) code += alphabet[bytes[i] % alphabet.length] + (i % 4 === 3 && i < 11 ? '-' : '');
  return code;
}
/** @param {unknown} code */
export const validPairingCode = code => /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(String(code || ''));
/** @param {unknown} port */
export const validPort = port => Number.isInteger(Number(port)) && Number(port) >= 1024 && Number(port) <= 65535;

/** Commande Claude Code et configuration Claude Desktop prêtes à copier. @param {{code: string, port?: number, path?: string}} options */
export function setupSnippets({code, port = MCP_DEFAULT_PORT, path = '/chemin/vers/parcelles-mcp.mjs'}) {
  const env = {PARCELLES_MCP_CODE: code, ...(Number(port) !== MCP_DEFAULT_PORT ? {PARCELLES_MCP_PORT: String(port)} : {})};
  const flags = Object.entries(env).map(([k, v]) => `-e ${k}=${v}`).join(' ');
  return {
    claudeCode: `claude mcp add parcelles ${flags} -- node ${/[\s'"]/.test(path) ? `'${path.replace(/'/g, `'\\''`)}'` : path}`,
    desktopJson: JSON.stringify({mcpServers: {parcelles: {command: 'node', args: [path], env}}}, null, 2)
  };
}
