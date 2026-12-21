export const SHEET_PAGE_LIMITS = Object.freeze({title: 120, body: 5000, machineName: 120, farmName: 120, sheets: 30});
export const SHEET_PAGE_MAX_BYTES = 704 * 1024;
export const SHEET_PAGE_TOKEN = /^[A-Za-z0-9]{24}$/;
const topics = new Set(['reglages', 'securite', 'entretien', 'protocole']);
const exact = (obj, keys) => obj != null && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
const text = (value, {max, multiline = false, required = false}) => typeof value === 'string'
  && value.length <= max && (!required || value.trim().length > 0) && !/[\uD800-\uDFFF]/u.test(value)
  && !(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/).test(value);
export const sheetPageId = (value, allowEmpty = false) => typeof value === 'string'
  && ((allowEmpty && value === '') || /^[A-Za-z0-9_-]{1,80}$/.test(value));

export function validSheetPage(page) {
  const limits = SHEET_PAGE_LIMITS;
  if (!exact(page, ['v', 'workspaceId', 'equipmentId', 'machineName', 'farmName', 'sheets'])
    || page.v !== 1 || !sheetPageId(page.workspaceId) || !sheetPageId(page.equipmentId, true)
    || !text(page.machineName, {max: limits.machineName, required: true}) || !text(page.farmName, {max: limits.farmName})
    || !Array.isArray(page.sheets) || page.sheets.length > limits.sheets) return false;
  const seen = new Set();
  for (const sheet of page.sheets) {
    if (!exact(sheet, ['id', 'topic', 'title', 'body', 'version', 'updatedAt']) || !sheetPageId(sheet.id) || seen.has(sheet.id)
      || !topics.has(sheet.topic) || !text(sheet.title, {max: limits.title, required: true})
      || !text(sheet.body, {max: limits.body, multiline: true, required: true})
      || !Number.isSafeInteger(sheet.version) || sheet.version < 1
      || !Number.isSafeInteger(sheet.updatedAt) || sheet.updatedAt < 0 || sheet.updatedAt > 8640000000000000) return false;
    seen.add(sheet.id);
  }
  return new TextEncoder().encode(JSON.stringify(page)).byteLength <= SHEET_PAGE_MAX_BYTES;
}
