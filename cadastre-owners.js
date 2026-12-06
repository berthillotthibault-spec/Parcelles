// 10.44 : propriétaire d'une parcelle cadastrale quand c'est une personne morale (société, commune, État, GFA…).
// Source unique : « Fichiers des locaux et des parcelles des personnes morales » de la DGFiP (data.gouv.fr,
// Licence Ouverte), un CSV par département dans trois archives ZIP d'environ 130 Mo. Les personnes physiques
// n'y figurent pas : leurs nom, adresse et téléphone ne sont publiés nulle part et Parcelles ne les cherche pas.
//
// Le portail ne permet pas la lecture directe depuis le navigateur (pas d'en-tête CORS) : les octets passent par
// le relais « veille » (tools/worker-veille.example.js), qui ne fait que les transmettre. Parcelles lit le
// répertoire central de l'archive, ne télécharge que le fichier du département (quelques Mo), le décompresse
// (DecompressionStream) et garde un index par commune dans le stockage local de l'appareil (hors sauvegardes).
// Aucune donnée de l'exploitation n'est envoyée : seules les adresses publiques des archives transitent.

export const PM_DATASET_API = 'https://www.data.gouv.fr/api/1/datasets/fichiers-des-locaux-et-des-parcelles-des-personnes-morales/';
// Préfixe exigé des archives (aussi vérifié par le relais) : rien d'autre n'est téléchargé.
export const PM_ARCHIVE_PREFIX = 'https://data.economie.gouv.fr/api/v2/catalog/datasets/fichiers-des-locaux-et-des-parcelles-des-personnes-morales/attachments/';
export const PM_STORAGE_PREFIX = 'pm-index';

const text = value => (value === null || value === undefined ? '' : String(value).trim());

/** Département d'une parcelle (« 01 », « 2A », « 971 ») à partir de son IDU ou de son code INSEE. */
export function departmentOf(code) {
  const c = text(code).toUpperCase();
  if (!/^[0-9][0-9AB][0-9]{3}/.test(c)) return '';
  return c.startsWith('97') ? c.slice(0, 3) : c.slice(0, 2);
}
/** Commune (code INSEE à 5 caractères) d'un IDU. */
export const communeOf = idu => text(idu).toUpperCase().slice(0, 5);
/** Nom du fichier départemental dans les archives DGFiP : PM_<aa>_NB_<dép sur 3>.csv (01 → 010, 2A → 2A0, 971 → 971). */
export function departmentFileSuffix(dep) {
  const d = text(dep).toUpperCase();
  return d.length === 2 ? `${d}0` : d;
}

/**
 * Archives des parcelles du dernier millésime publié, d'après la fiche data.gouv.fr du jeu de données.
 * @returns {{year: number, urls: string[]}|null}
 */
export function latestParcelArchives(dataset) {
  const rows = (dataset?.resources || []).map(r => ({title: text(r.title), url: text(r.url), format: text(r.format).toLowerCase()}))
    .filter(r => r.format === 'zip' && /parcelles/i.test(r.title) && r.url.startsWith(PM_ARCHIVE_PREFIX))
    .map(r => ({...r, year: Number(/situation\s*(\d{4})/i.exec(r.title)?.[1])}))
    .filter(r => Number.isInteger(r.year));
  if (!rows.length) return null;
  const year = Math.max(...rows.map(r => r.year));
  return {year, urls: rows.filter(r => r.year === year).map(r => r.url)};
}

// ——— ZIP : lecture du répertoire central et d'une entrée, sans télécharger l'archive entière ———
const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

/** Position et taille du répertoire central, lues dans la fin de l'archive (enregistrement EOCD). */
export function readEndOfCentralDirectory(tail) {
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      const size = u32(tail, i + 12), offset = u32(tail, i + 16);
      if (size === 0xffffffff || offset === 0xffffffff) throw new Error('Archive ZIP64 non prise en charge.');
      return {size, offset, entries: u16(tail, i + 10)};
    }
  }
  throw new Error('Archive DGFiP illisible : fin de répertoire introuvable.');
}
/** Entrées du répertoire central : nom (sans dossier), méthode, tailles et position de l'en-tête local. */
export function readCentralDirectory(bytes) {
  const entries = [];
  const latin = new TextDecoder('latin1'), utf8 = new TextDecoder('utf-8');
  let p = 0;
  while (p + 46 <= bytes.length && u32(bytes, p) === 0x02014b50) {
    const flags = u16(bytes, p + 8), method = u16(bytes, p + 10), compressedSize = u32(bytes, p + 20), size = u32(bytes, p + 24);
    const nameLength = u16(bytes, p + 28), extraLength = u16(bytes, p + 30), commentLength = u16(bytes, p + 32), offset = u32(bytes, p + 42);
    const raw = bytes.subarray(p + 46, p + 46 + nameLength), path = (flags & 0x800 ? utf8 : latin).decode(raw);
    entries.push({path, name: path.split('/').pop(), method, compressedSize, size, offset});
    p += 46 + nameLength + extraLength + commentLength;
  }
  if (!entries.length) throw new Error('Archive DGFiP illisible : répertoire vide.');
  return entries;
}
/** Entrée du département dans un répertoire, ou null (PM_<aa>_NB_<dép>.csv). */
export function findDepartmentEntry(entries, dep) {
  const suffix = `_NB_${departmentFileSuffix(dep)}.csv`.toUpperCase();
  return entries.find(e => e.name.toUpperCase().startsWith('PM_') && e.name.toUpperCase().endsWith(suffix)) || null;
}
/** Début des données compressées d'après l'en-tête local (30 octets + nom + champ extra). */
export function localDataStart(header, entry) {
  if (u32(header, 0) !== 0x04034b50) throw new Error('Archive DGFiP illisible : en-tête local inattendu.');
  return entry.offset + 30 + u16(header, 26) + u16(header, 28);
}

// ——— CSV départemental ———
// Colonnes (descriptif DGFiP 2026, 24 colonnes séparées par « ; », sans guillemets) : 0 Département,
// 2 Code Commune, 4 Préfixe, 5 Section, 6 N° plan, 17 Code droit, 19 N° SIREN, 20 Groupe personne,
// 22 Forme juridique abrégée, 23 Dénomination.
const COLUMNS = {dep: 0, commune: 2, prefix: 4, section: 5, plan: 6, right: 17, siren: 19, group: 20, form: 22, name: 23};

/** IDU (14 caractères, comme l'IGN) d'une ligne : dép + commune + préfixe (000) + section sur 2 + plan sur 4. */
export function rowIdu(fields) {
  const dep = text(fields[COLUMNS.dep]).toUpperCase(), commune = text(fields[COLUMNS.commune]).padStart(3, '0');
  const prefix = text(fields[COLUMNS.prefix]) || '000', section = text(fields[COLUMNS.section]).toUpperCase().padStart(2, '0');
  const plan = text(fields[COLUMNS.plan]).padStart(4, '0');
  const idu = `${dep.slice(0, 2)}${commune}${prefix.padStart(3, '0')}${section}${plan}`;
  return /^[0-9][0-9AB][0-9]{6}[0-9A-Z]{2}[0-9]{4}$/.test(idu) ? idu : '';
}

/**
 * Index par commune construit au fil des lignes. Format compact de chaque commune :
 * {owners: [[dénomination, forme abrégée, SIREN, groupe]], parcels: {« préfixe+section+plan »: [[n° propriétaire, droit]]}}.
 */
export function createIndexBuilder() {
  const communes = new Map();
  let header = true, rows = 0;
  function add(line) {
    if (header) { header = false; if (/^D[ée]partement;/i.test(line.replace(/^\uFEFF/, ''))) return; }
    const fields = line.split(';');
    if (fields.length < 24) return;
    const idu = rowIdu(fields);
    if (!idu) return;
    const name = text(fields[COLUMNS.name]);
    if (!name) return;
    rows++;
    const insee = idu.slice(0, 5), local = idu.slice(5);
    let shard = communes.get(insee);
    if (!shard) { shard = {owners: [], ownerIndex: new Map(), parcels: {}}; communes.set(insee, shard); }
    const owner = [name, text(fields[COLUMNS.form]), text(fields[COLUMNS.siren]), text(fields[COLUMNS.group])];
    const key = owner.join('\u0001');
    let n = shard.ownerIndex.get(key);
    if (n === undefined) { n = shard.owners.length; shard.owners.push(owner); shard.ownerIndex.set(key, n); }
    const right = text(fields[COLUMNS.right]);
    const list = shard.parcels[local] ||= [];
    if (!list.some(([o, r]) => o === n && r === right)) list.push([n, right]);
  }
  function finish() {
    const out = {};
    for (const [insee, shard] of communes) out[insee] = {owners: shard.owners, parcels: shard.parcels};
    return {communes: out, rows};
  }
  return {add, finish};
}

/** Lit un flux de texte (morceaux quelconques) ligne par ligne vers le constructeur d'index. */
export async function indexTextStream(stream, builder, {onProgress = () => {}} = {}) {
  const reader = stream.getReader();
  let rest = '', chars = 0, lastReport = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    chars += value.length;
    const parts = (rest + value).split(/\r?\n/);
    rest = parts.pop();
    for (const line of parts) if (line) builder.add(line);
    if (chars - lastReport > 2_000_000) { lastReport = chars; onProgress({chars}); await new Promise(resolve => setTimeout(resolve, 0)); }
  }
  if (rest) builder.add(rest);
  return builder.finish();
}

/** Propriétaires d'un IDU dans l'index d'une commune : [{name, form, siren, group, right}]. */
export function ownersFor(shard, idu) {
  const list = shard?.parcels?.[text(idu).toUpperCase().slice(5)] || [];
  return list.map(([n, right]) => {
    const [name, form, siren, group] = shard.owners[n] || [];
    return {name, form, siren, group, right};
  }).filter(o => o.name);
}
/** Lien officiel vers la fiche d'entreprise (SIREN à 9 chiffres seulement ; les identifiants « U… » ne sont pas des SIREN). */
export function sirenUrl(siren) {
  return /^\d{9}$/.test(text(siren)) ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${text(siren)}` : '';
}
/** Libellé lisible d'un code droit ou d'un groupe DGFiP (« P - Propriétaire » → « Propriétaire »). */
export const codeLabel = value => text(value).replace(/^[0-9A-Z]\s*-\s*/, '');

// ——— Téléchargement par le relais et cache local ———
export const storageKey = (year, dep) => `${PM_STORAGE_PREFIX}:${year}:${text(dep).toUpperCase()}`;
export const communeKey = (year, insee) => `${PM_STORAGE_PREFIX}:${year}:c:${text(insee).toUpperCase()}`;

/** Adresse relais d'une plage d'octets d'une archive autorisée. */
export function relayZipUrl(endpoint, url, {start, end, suffix} = {}) {
  if (!text(endpoint)) throw new Error('Relais « veille » non configuré.');
  if (!text(url).startsWith(PM_ARCHIVE_PREFIX)) throw new Error('Archive non autorisée.');
  const params = new URLSearchParams({url});
  if (suffix !== undefined) params.set('suffix', String(suffix));
  else { params.set('start', String(start)); params.set('end', String(end)); }
  return `${text(endpoint).replace(/\/+$/, '')}/zip?${params}`;
}

/**
 * Index des personnes morales d'un département (téléchargé une fois par millésime) puis propriétaires de l'IDU.
 * Dépendances injectées pour les tests : fetchImpl, storage ({get, set}), endpoint.
 * @returns {Promise<{year: number, owners: Array, cached: boolean}>}
 */
export async function lookupOwners(idu, {endpoint, storage, fetchImpl = globalThis.fetch, onProgress = () => {}, confirmDownload = null, signal} = {}) {
  const dep = departmentOf(idu), insee = communeOf(idu);
  if (!dep) throw new Error('Référence cadastrale incomplète.');
  const datasetResponse = await fetchImpl(PM_DATASET_API, {signal});
  if (!datasetResponse.ok) throw new Error('Catalogue data.gouv.fr indisponible.');
  const archives = latestParcelArchives(await datasetResponse.json());
  if (!archives) throw new Error('Fichier des personnes morales introuvable sur data.gouv.fr.');
  const meta = await storage.get(storageKey(archives.year, dep));
  if (meta?.complete) {
    const shard = await storage.get(communeKey(archives.year, insee));
    return {year: archives.year, owners: ownersFor(shard, idu), cached: true};
  }
  const bytes = async (url, range) => {
    const response = await fetchImpl(relayZipUrl(endpoint, url, range), {signal});
    if (!response.ok) throw new Error(`Relais : réponse ${response.status}.`);
    return new Uint8Array(await response.arrayBuffer());
  };
  let found = null;
  for (const url of archives.urls) {
    onProgress({step: 'directory'});
    const eocd = readEndOfCentralDirectory(await bytes(url, {suffix: 65536}));
    const entry = findDepartmentEntry(readCentralDirectory(await bytes(url, {start: eocd.offset, end: eocd.offset + eocd.size - 1})), dep);
    if (entry) { found = {url, entry}; break; }
  }
  if (!found) throw new Error(`Département ${dep} absent du fichier DGFiP ${archives.year}.`);
  const {url, entry} = found;
  // Premier usage du département : accord explicite avant de télécharger quelques Mo.
  if (confirmDownload && !(await confirmDownload({dep, year: archives.year, bytes: entry.compressedSize}))) {
    const error = new Error('Téléchargement annulé.'); error.name = 'AbortError'; throw error;
  }
  const start = localDataStart(await bytes(url, {start: entry.offset, end: entry.offset + 29 + 1024}), entry);
  onProgress({step: 'download', bytes: entry.compressedSize});
  const response = await fetchImpl(relayZipUrl(endpoint, url, {start, end: start + entry.compressedSize - 1}), {signal});
  if (!response.ok || !response.body) throw new Error(`Relais : réponse ${response.status}.`);
  let stream = response.body;
  if (entry.method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
  else if (entry.method !== 0) throw new Error('Compression de l’archive non prise en charge.');
  const result = await indexTextStream(stream.pipeThrough(new TextDecoderStream('utf-8')), createIndexBuilder(), {onProgress: p => onProgress({step: 'index', ...p, total: entry.size})});
  for (const [code, shard] of Object.entries(result.communes)) await storage.set(communeKey(archives.year, code), shard);
  await storage.set(storageKey(archives.year, dep), {complete: true, year: archives.year, dep, rows: result.rows, communes: Object.keys(result.communes).length, source: url, builtAt: new Date().toISOString()});
  return {year: archives.year, owners: ownersFor(result.communes[insee], idu), cached: false};
}

// ——— Affichage dans la bulle cadastre (appelé par app.js : showCadastreOwner) ———
// Pas de popup.update() : Leaflet y réécrirait le contenu d'origine de la bulle.
/** Bloc « propriétaire » de la bulle (10.45.1 : version courte) : personnes morales trouvées, sinon particulier et démarche officielle. */
export function ownersHtml({owners = [], year} = {}, {escapeHtml, procedureHtml}) {
  const source = `<small>Source : DGFiP, personnes morales, situation ${escapeHtml(year)}.</small>`;
  if (!owners.length) {
    return `<strong>Propriétaire particulier probable</strong><small>Aucune personne morale inscrite sur cette parcelle.</small>${procedureHtml()}${source}`;
  }
  const plural = owners.length > 1 ? 's' : '';
  return `<strong>Propriétaire${plural}</strong>${owners.map(o => {
    const url = sirenUrl(o.siren), right = codeLabel(o.right);
    const meta = [o.form, right && right !== 'Propriétaire' ? right : ''].filter(Boolean).map(escapeHtml).join(' · ');
    const siren = url ? `<a href="${url}" target="_blank" rel="noopener">SIREN ${escapeHtml(o.siren)}</a>` : '';
    return `<span><b>${escapeHtml(o.name)}</b>${meta || siren ? `<br><small>${[meta, siren].filter(Boolean).join(' · ')}</small>` : ''}</span>`;
  }).join('')}${source}`;
}

/** Recherche et affichage dans la bulle ouverte (élément .cadastre-owner[data-idu]). */
// onChange : appelé après chaque changement du bloc, pour que la bulle se redimensionne et reste visible (10.46).
export async function showOwnerInPopup(idu, {storage, endpoint, escapeHtml, formatNumber, procedureHtml, onChange = () => {}, doc = globalThis.document}) {
  const slot = () => [...doc.querySelectorAll('.cadastre-owner')].find(el => el.dataset.idu === idu) || null;
  const show = html => { const el = slot(); if (el) { el.innerHTML = html; onChange(); } };
  const retry = `<button type="button" class="is-secondary" data-action="cadastre-owner" data-id="${escapeHtml(idu)}">Réessayer</button>`;
  if (!text(endpoint)) { show(procedureHtml()); return; }
  if (globalThis.navigator?.onLine === false) { show(`<small>Hors connexion : la recherche du propriétaire reprendra au retour du réseau.</small>${retry}`); return; }
  show('<small role="status">Recherche dans le fichier DGFiP des personnes morales…</small>');
  const mb = bytes => formatNumber(bytes / 1048576);
  try {
    const result = await lookupOwners(idu, {endpoint, storage,
      confirmDownload: ({dep, year, bytes}) => new Promise(resolve => {
        const el = slot();
        if (!el) { resolve(false); return; }
        el.innerHTML = `<small>Première recherche dans le département ${escapeHtml(dep)} : fichier officiel DGFiP ${escapeHtml(year)} `
          + `(${mb(bytes)} Mo), téléchargé une seule fois sur cet appareil.</small>`
          + '<button type="button" class="is-secondary" data-pm-ok>Télécharger</button><button type="button" class="is-secondary" data-pm-no>Annuler</button>';
        el.querySelector('[data-pm-ok]').onclick = () => resolve(true);
        el.querySelector('[data-pm-no]').onclick = () => resolve(false);
        onChange();
      }),
      onProgress: p => {
        if (p.step === 'download') show(`<small role="status">Téléchargement du fichier du département (${mb(p.bytes)} Mo)…</small>`);
        else if (p.step === 'index' && p.total) show(`<small role="status">Lecture du fichier officiel… ${Math.min(99, Math.round(p.chars / p.total * 100))} %</small>`);
      }});
    show(ownersHtml(result, {escapeHtml, procedureHtml}));
  } catch (error) {
    if (error?.name === 'AbortError') { show(`<small>Recherche annulée.</small>${retry}${procedureHtml()}`); return; }
    show(`<small>Propriétaire indisponible : ${escapeHtml(error?.message || 'erreur inconnue')}</small>${retry}`);
  }
}
