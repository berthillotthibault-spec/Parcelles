// Contrat de publication des planches, utilisé sans DOM ni Firebase par le navigateur et le Worker.
export const ACCESS_ID_RE = /^[A-Za-z0-9]{24}$/;
export const BOARD_MAX_ITEMS = 60;
export const BOARD_MAX_SHEETS = 60;
export const BOARD_MAX_DOCS = 5;
export const BOARD_MAX_LINES = 200;
export const BOARD_MAX_BYTES = 704 * 1024;
const ITEM_KEYS = ['ref','title','parcel','lat','lng','date','note'];

export function parseDayIso(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return {y, mo, d};
}

// Problèmes qui empêcheraient la publication (liste blanche de champs : aucun client, prix, téléphone ni e-mail).
export function boardErrors(board) {
  const shape = (obj, keys) => obj !== null && typeof obj === 'object' && !Array.isArray(obj)
    && [Object.prototype,null].includes(Object.getPrototypeOf(obj)) && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
  const text = (v, max) => typeof v === 'string' && v.length <= max;
  const coordinate = (v, max) => v === null || (Number.isFinite(v) && Math.abs(v) <= max);
  if (!shape(board, ['farmName','day','items','sheets','docs','publishedAt'])
    || !text(board.farmName,120) || !text(board.day,10) || !parseDayIso(board.day)
    || !Number.isSafeInteger(board.publishedAt) || board.publishedAt < 0) return ['Planche mal formée.'];
  const errors = [];
  if (!Array.isArray(board.items) || board.items.length > BOARD_MAX_ITEMS) errors.push('Trop de travaux sur la planche.');
  else for (const item of board.items) {
    if (!shape(item, ITEM_KEYS)) errors.push('Champ non autorisé sur un travail.');
    else if (typeof item.ref !== 'string' || !/^(interventions|tasks):[^:]{1,120}$/.test(item.ref)) errors.push('Référence de travail invalide.');
    else if (!text(item.title,120) || !text(item.parcel,120) || !text(item.note,300) || !text(item.date,10)
      || !parseDayIso(item.date) || !coordinate(item.lat,90) || !coordinate(item.lng,180)) errors.push('Travail mal formé sur la planche.');
  }
  if (!Array.isArray(board.sheets) || board.sheets.length > BOARD_MAX_SHEETS) errors.push('Trop de fiches sur la planche.');
  else for (const s of board.sheets) if (!shape(s,['token','title']) || typeof s.token !== 'string'
    || !ACCESS_ID_RE.test(s.token) || !text(s.title,120)) errors.push('Fiche mal formée sur la planche.');
  if (!Array.isArray(board.docs) || board.docs.length > BOARD_MAX_DOCS) errors.push('Trop de documents sur la planche.');
  else for (const d of board.docs) {
    if (!shape(d,['id','version','title','lines']) || !text(d.id,80) || !d.id.length
      || !Number.isSafeInteger(d.version) || d.version < 0 || !text(d.title,120)
      || !Array.isArray(d.lines) || d.lines.length > BOARD_MAX_LINES) {
      errors.push('Document mal formé sur la planche.');
      continue;
    }
    for (const line of d.lines) if (!shape(line,['t','x']) || !['h','p','li'].includes(line.t) || !text(line.x,300))
      errors.push('Ligne de document invalide.');
  }
  if (errors.length===0 && new TextEncoder().encode(JSON.stringify(board)).byteLength > BOARD_MAX_BYTES) errors.push('Planche trop volumineuse.');
  return errors;
}

// Signature du contenu : sans publishedAt, pour ne republier que si quelque chose a changé.
const sortedTree = v => Array.isArray(v) ? v.map(sortedTree) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,sortedTree(v[key])])) : v;
// Signature fonctionnelle, pas cryptographique ; l'heure de publication n'en fait pas partie.
export function boardSignature(board) {
  const {publishedAt,...content}=board || {};
  return JSON.stringify(sortedTree(content));
}
