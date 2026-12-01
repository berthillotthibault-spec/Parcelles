// Barèmes officiels CUMA / entraide : choix du barème selon le département de l'exploitation.
// Logique pure, sans réseau : le département vient de données déjà saisies dans l'app (préférence du
// barème, département de l'exploitation, adresse de facturation). Aucune géolocalisation nouvelle.
// Les montants viennent de cuma-rates.json (fichier servi, vérifié par auto-update.js) : ce module
// n'en invente aucun. Un montant absent reste null ; il n'est jamais remplacé par une valeur de mémoire.

export const CUMA_RATES_ID = 'cuma-rates';
export const CUMA_RATES_URL = 'cuma-rates.json';
export const CUMA_RATES_TTL_MS = 7 * 24 * 3600 * 1000;

export const REGION_NAMES = Object.freeze({
  '11': 'Île-de-France', '24': 'Centre-Val de Loire', '27': 'Bourgogne-Franche-Comté', '28': 'Normandie',
  '32': 'Hauts-de-France', '44': 'Grand Est', '52': 'Pays de la Loire', '53': 'Bretagne',
  '75': 'Nouvelle-Aquitaine', '76': 'Occitanie', '84': 'Auvergne-Rhône-Alpes',
  '93': 'Provence-Alpes-Côte d’Azur', '94': 'Corse'
});

// Département -> code région INSEE (métropole et Corse). Table embarquée, pas d'appel réseau.
const DEPT_REGION_TABLE = '01 84,02 32,03 84,04 93,05 93,06 93,07 84,08 44,09 76,10 44,11 76,12 76,13 93,14 28,15 84,16 75,17 75,18 24,19 75,2A 94,2B 94,21 27,22 53,23 75,24 75,25 27,26 84,27 28,28 24,29 53,30 76,31 76,32 76,33 75,34 76,35 53,36 24,37 24,38 84,39 27,40 75,41 24,42 84,43 84,44 52,45 24,46 76,47 75,48 76,49 52,50 28,51 44,52 44,53 52,54 44,55 44,56 53,57 44,58 27,59 32,60 32,61 28,62 32,63 84,64 75,65 76,66 76,67 44,68 44,69 84,70 27,71 27,72 52,73 84,74 84,75 11,76 28,77 11,78 11,79 75,80 32,81 76,82 76,83 93,84 93,85 52,86 75,87 75,88 44,89 27,90 27,91 11,92 11,93 11,94 11,95 11,971 01,972 02,973 03,974 04,976 06';
const DEPT_REGION = new Map(DEPT_REGION_TABLE.split(',').map(pair => pair.split(' ')));

/** Code département normalisé (01 à 95 sauf faux codes, 2A, 2B, 971 à 976) ou null. */
export function normalizeDept(value) {
  const raw = String(value ?? '').trim().toUpperCase();
  if (/^[1-9]$/.test(raw)) return `0${raw}`;
  return DEPT_REGION.has(raw) ? raw : null;
}

/** Département d'un code postal français (la Corse se lit au 20000 / 20200). */
export function deptFromPostcode(value) {
  const code = String(value ?? '').trim();
  if (!/^\d{5}$/.test(code)) return null;
  if (code.startsWith('20')) return Number(code) < 20200 ? '2A' : '2B';
  return normalizeDept(code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2));
}

/** Premier code postal (5 chiffres) trouvé dans un texte d'adresse, converti en département. */
export function deptFromAddress(text) {
  const match = String(text ?? '').match(/(?<!\d)(\d{5})(?!\d)/);
  return match ? deptFromPostcode(match[1]) : null;
}

/**
 * Département retenu, dans l'ordre : saisi dans le barème, département de l'exploitation,
 * puis code postal de l'adresse de facturation ou de la commune saisie.
 */
export function resolveDept({explicit = null, departement = null, addresses = []} = {}) {
  const steps = [
    ['saisi', () => normalizeDept(explicit)],
    ['exploitation', () => normalizeDept(departement)],
    ['adresse', () => addresses.map(deptFromAddress).find(Boolean) ?? null]
  ];
  for (const [origin, find] of steps) {
    const dept = find();
    if (dept) return {dept, origin};
  }
  return {dept: null, origin: null};
}

export const regionOfDept = dept => {
  const code = normalizeDept(dept);
  return code ? DEPT_REGION.get(code) ?? null : null;
};

const yearOf = millesime => Number(String(millesime ?? '').match(/\d{4}/)?.[0]) || 0;
const sourceCovers = (source, dept, region) =>
  (source.departements ?? []).includes(dept) || (source.regions ?? []).includes(region);
const hasAmounts = source => Object.values(source.values ?? {}).some(v => v && v.value !== null && v.value !== undefined);

/**
 * Montants d'une source : {catégorie: {value, unit, page, ligne, avecMO, carburant}}.
 * value reste null quand le barème ne le donne pas ; page, ligne, avecMO, carburant et note servent à l'affichage de la source.
 */
export function amountsOf(source) {
  const values = {};
  for (const [key, v] of Object.entries(source?.values ?? {})) {
    values[key] = {
      value: typeof v?.value === 'number' && Number.isFinite(v.value) ? v.value : null,
      unit: v?.unit === 'ha' ? 'ha' : 'h',
      page: Number.isInteger(v?.page) ? v.page : null,
      ligne: typeof v?.ligne === 'string' ? v.ligne : null,
      avecMO: typeof v?.avecMO === 'boolean' ? v.avecMO : null,
      carburant: typeof v?.carburant === 'boolean' ? v.carburant : null,
      note: typeof v?.note === 'string' && v.note.trim() ? v.note.trim() : null
    };
  }
  return values;
}

/**
 * Barème officiel retenu pour un département : le plus récent qui le couvre, avec des montants si possible.
 * Si un barème plus récent le couvre sans montants, il est signalé dans « newer » (non intégré).
 * Renvoie null si aucune source ne couvre le département.
 */
export function officialRatesFor(doc, dept) {
  const code = normalizeDept(dept), region = regionOfDept(code);
  if (!code || !Array.isArray(doc?.sources)) return null;
  const covering = doc.sources
    .filter(source => sourceCovers(source, code, region))
    .sort((a, b) => yearOf(b.millesime) - yearOf(a.millesime)
      || Number((b.departements ?? []).includes(code)) - Number((a.departements ?? []).includes(code))
      || String(a.id).localeCompare(String(b.id)));
  if (!covering.length) return null;
  const best = covering.find(hasAmounts) ?? covering[0];
  const latest = covering[0];
  return {
    dept: code,
    region,
    regionName: REGION_NAMES[region] ?? null,
    hasAmounts: hasAmounts(best),
    source: {id: best.id, organisme: best.organisme, millesime: best.millesime, url: best.url, conditions: best.conditions ?? ''},
    newer: latest !== best ? {organisme: latest.organisme, millesime: latest.millesime} : null,
    values: amountsOf(best)
  };
}

/**
 * Met à jour les montants saisis à partir du barème officiel.
 * - origin « user » (saisi ou vidé par l'utilisateur) : jamais modifié.
 * - origin « official » ou jamais renseigné : reçoit la valeur officielle, et suit les millésimes suivants.
 * current : {key: {value, unit, origin, sourceId, millesime}} ; renvoie {values, changed, updated}.
 */
export function reconcileRates(current, official) {
  const values = {};
  let changed = false, updated = false;
  for (const [key, cur] of Object.entries(current ?? {})) {
    // Un montant sans origine (saisi avant ce réglage) compte comme saisi par l'utilisateur.
    const byUser = cur.origin === 'user' || (cur.origin !== 'official' && cur.value !== null);
    if (!official || byUser) { values[key] = cur; continue; }
    const off = official.values?.[key];
    if (off?.value !== null && off?.value !== undefined) {
      const next = {value: off.value, unit: off.unit, origin: 'official', sourceId: official.source.id, millesime: official.source.millesime};
      if (cur.value !== next.value || cur.unit !== next.unit || cur.sourceId !== next.sourceId || cur.millesime !== next.millesime) changed = true;
      if (cur.origin === 'official' && cur.value !== null && cur.value !== next.value) updated = true;
      values[key] = next;
    } else if (cur.origin === 'official' && cur.value !== null) {
      // Le nouveau millésime ne donne plus ce montant : on le retire plutôt que garder un chiffre périmé.
      values[key] = {value: null, unit: cur.unit, origin: null, sourceId: null, millesime: null};
      changed = true;
      updated = true;
    } else values[key] = cur;
  }
  return {values, changed, updated};
}

/** Remet tous les montants officiels disponibles, à la demande de l'utilisateur. */
export function revertRates(current, official) {
  const values = {...current};
  for (const [key, off] of Object.entries(official?.values ?? {})) {
    if (off.value === null || off.value === undefined || !values[key]) continue;
    values[key] = {value: off.value, unit: off.unit, origin: 'official', sourceId: official.source.id, millesime: official.source.millesime};
  }
  return values;
}

/** Source du registre auto-update.js : lit cuma-rates.json et refuse une réponse qui n'a pas le bon schéma. */
export function createCumaRatesSource({url = CUMA_RATES_URL} = {}) {
  return {
    id: CUMA_RATES_ID,
    label: 'Barèmes CUMA / entraide',
    ttlMs: CUMA_RATES_TTL_MS,
    embedded: {value: null, version: null, label: 'barèmes servis avec l’application'},
    async check({fetch, signal} = {}) {
      const response = await fetch(url, {signal, cache: 'no-store', headers: {Accept: 'application/json'}});
      if (!response?.ok) throw new Error(`HTTP ${response?.status ?? '?'}`);
      const doc = await response.json();
      if (!validRatesDoc(doc)) throw new Error('barèmes : schéma inattendu');
      return {value: doc, version: doc.generatedAt ?? null, sourceDate: doc.generatedAt ?? null, note: `${doc.sources.length} barème(s) de référence`};
    },
    validate: result => validRatesDoc(result?.value)
  };
}

export const validRatesDoc = doc => doc?.schema === 1 && Array.isArray(doc.sources);
