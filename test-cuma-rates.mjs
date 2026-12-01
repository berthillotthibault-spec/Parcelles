// Barèmes CUMA / entraide : département, barème retenu, remplissage sans écrasement (logique pure).
// Les montants de test sont fictifs et ne viennent d'aucune source : ils ne sont jamais servis.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {
  normalizeDept, deptFromPostcode, deptFromAddress, resolveDept, regionOfDept, officialRatesFor, amountsOf,
  reconcileRates, revertRates, validRatesDoc, createCumaRatesSource, REGION_NAMES
} from './cuma-rates.js';

const servedPath = fileURLToPath(new URL('./cuma-rates.json', import.meta.url));
const served = JSON.parse(readFileSync(servedPath, 'utf8'));

const nul = unit => ({value: null, unit});
const src = (id, millesime, regions, departements, values = {}) => ({id, organisme: `Org ${id}`, millesime, url: `https://example.test/${id}.pdf`, regions, departements, conditions: 'test', values});

test('normalizeDept accepte les formes usuelles et refuse les inconnus', () => {
  assert.equal(normalizeDept('5'), '05');
  assert.equal(normalizeDept('2a'), '2A');
  assert.equal(normalizeDept(' 55 '), '55');
  assert.equal(normalizeDept('971'), '971');
  assert.equal(normalizeDept('96'), null);
  assert.equal(normalizeDept('20'), null);
  assert.equal(normalizeDept(''), null);
  assert.equal(normalizeDept(null), null);
});

test('chaque département métropolitain a une région connue', () => {
  const metro = [];
  for (let i = 1; i <= 95; i++) metro.push(String(i).padStart(2, '0'));
  metro.push('2A', '2B');
  for (const dept of metro.filter(d => d !== '20')) {
    const region = regionOfDept(dept);
    assert.ok(region, `pas de région pour ${dept}`);
    assert.ok(REGION_NAMES[region] || ['01', '02', '03', '04', '06'].includes(region), `région ${region} inconnue`);
  }
  assert.equal(regionOfDept('55'), '44');
  assert.equal(regionOfDept('45'), '24');
  assert.equal(regionOfDept('2B'), '94');
  assert.equal(regionOfDept('01'), '84');
});

test('département depuis un code postal, Corse comprise', () => {
  assert.equal(deptFromPostcode('55000'), '55');
  assert.equal(deptFromPostcode('01340'), '01');
  assert.equal(deptFromPostcode('20100'), '2A');
  assert.equal(deptFromPostcode('20200'), '2B');
  assert.equal(deptFromPostcode('97400'), '974');
  assert.equal(deptFromPostcode('00100'), null);
  assert.equal(deptFromPostcode('5500'), null);
  assert.equal(deptFromPostcode('Montrevel'), null);
});

test('département depuis un texte d’adresse', () => {
  assert.equal(deptFromAddress('1 route du Sougey\n01340 Montrevel'), '01');
  assert.equal(deptFromAddress('Rue de la Paix, 55000 Bar-le-Duc'), '55');
  assert.equal(deptFromAddress('Le Bourg 1234'), null);
  assert.equal(deptFromAddress(''), null);
});

test('ordre de résolution : saisi, puis exploitation, puis adresse', () => {
  assert.deepEqual(resolveDept({explicit: '08', departement: '55', addresses: ['01340 X']}), {dept: '08', origin: 'saisi'});
  assert.deepEqual(resolveDept({departement: '55', addresses: ['01340 X']}), {dept: '55', origin: 'exploitation'});
  assert.deepEqual(resolveDept({addresses: [null, '01340 Montrevel']}), {dept: '01', origin: 'adresse'});
  assert.deepEqual(resolveDept({explicit: 'xx', addresses: []}), {dept: null, origin: null});
});

test('barème retenu : le plus récent qui couvre le département', () => {
  const doc = {schema: 1, sources: [
    src('national', '2024-2025', ['44'], []),
    src('meuse', '2026', ['44'], ['55']),
    src('ardennes', '2025-2026', ['44'], ['08'])
  ]};
  const meuse = officialRatesFor(doc, '55');
  assert.equal(meuse.source.id, 'meuse');
  assert.equal(meuse.hasAmounts, false, 'pas de montant : on ne retombe pas sur un chiffre inventé');
  // Avec un montant disponible, on préfère la source la plus récente qui en contient.
  const withAmount = {schema: 1, sources: [src('national', '2024-2025', ['44'], [], {tracteur: {value: 10, unit: 'h'}}), src('meuse', '2026', ['44'], ['55'])]};
  const picked = officialRatesFor(withAmount, '55');
  assert.equal(picked.source.id, 'national');
  assert.equal(picked.hasAmounts, true);
  assert.equal(picked.values.tracteur.value, 10);
  assert.equal(picked.values.tracteur.unit, 'h');
  assert.equal(officialRatesFor(doc, '96'), null);
  assert.equal(officialRatesFor(doc, null), null);
  assert.equal(officialRatesFor({schema: 1, sources: []}, '55'), null);
});

const official = {
  dept: '55', region: '44', hasAmounts: true,
  source: {id: 'nat', organisme: 'Test', millesime: '2025', url: 'u'},
  values: {tracteur: {value: 30, unit: 'h'}, moissonneuse: {value: 90, unit: 'ha'}, herse: nul('ha')}
};
const blank = () => ({tracteur: {value: null, unit: 'h', origin: null}, moissonneuse: {value: null, unit: 'ha', origin: null}, herse: {value: null, unit: 'ha', origin: null}});

test('remplissage : catégories vides reçoivent le barème officiel, sans origine saisie', () => {
  const res = reconcileRates(blank(), official);
  assert.equal(res.changed, true);
  assert.equal(res.updated, false);
  assert.deepEqual({v: res.values.tracteur.value, o: res.values.tracteur.origin, s: res.values.tracteur.sourceId}, {v: 30, o: 'official', s: 'nat'});
  assert.equal(res.values.herse.value, null);
});

test('un montant saisi par l’utilisateur n’est jamais écrasé', () => {
  const current = blank();
  current.tracteur = {value: 42, unit: 'h', origin: 'user', sourceId: null, millesime: null};
  const res = reconcileRates(current, official);
  assert.equal(res.values.tracteur.value, 42);
  assert.equal(res.values.tracteur.origin, 'user');
  assert.equal(res.values.moissonneuse.value, 90);
});

test('un montant sans origine (saisi avant ce réglage) est traité comme saisi', () => {
  const current = blank();
  current.tracteur = {value: 42, unit: 'h'};
  const res = reconcileRates(current, official);
  assert.equal(res.values.tracteur.value, 42);
  assert.equal(res.values.tracteur.origin, undefined);
});

test('nouveau millésime : les valeurs officielles se mettent à jour, pas les saisies', () => {
  const first = reconcileRates(blank(), official).values;
  const next = {...official, source: {id: 'nat', organisme: 'Test', millesime: '2026', url: 'u'}, values: {tracteur: {value: 33, unit: 'h'}, moissonneuse: nul('ha')}};
  const res = reconcileRates({...first, herse: {value: 12, unit: 'ha', origin: 'user', sourceId: null, millesime: null}}, next);
  assert.equal(res.updated, true);
  assert.equal(res.values.tracteur.value, 33);
  assert.equal(res.values.tracteur.millesime, '2026');
  // Le nouveau millésime ne donne plus la moissonneuse : la valeur officielle est retirée.
  assert.equal(res.values.moissonneuse.value, null);
  assert.equal(res.values.herse.value, 12);
});

test('pas de barème pour la région : rien ne change', () => {
  const current = blank();
  const res = reconcileRates(current, null);
  assert.equal(res.changed, false);
  assert.deepEqual(res.values, current);
});

test('rétablir le barème officiel remplace les montants saisis, sans toucher aux catégories absentes', () => {
  const current = blank();
  current.tracteur = {value: 42, unit: 'h', origin: 'user', sourceId: null, millesime: null};
  const values = revertRates(current, official);
  assert.equal(values.tracteur.value, 30);
  assert.equal(values.tracteur.origin, 'official');
  assert.equal(values.herse.value, null);
});

test('registre auto-update : schéma contrôlé, lecture sans cache', async () => {
  const def = createCumaRatesSource({url: 'cuma-rates.json'});
  assert.equal(def.id, 'cuma-rates');
  assert.equal(def.ttlMs, 7 * 24 * 3600 * 1000);
  const calls = [];
  const okFetch = async (url, opts) => { calls.push([url, opts]); return {ok: true, json: async () => served}; };
  const out = await def.check({fetch: okFetch});
  assert.equal(calls[0][1].cache, 'no-store');
  assert.equal(out.version, served.generatedAt);
  assert.equal(def.validate(out), true);
  await assert.rejects(def.check({fetch: async () => ({ok: true, json: async () => ({foo: 1})})}));
  assert.equal(validRatesDoc({schema: 2, sources: []}), false);
});

test('fichier servi : schéma valide, départements et régions connus, aucun montant inventé', () => {
  assert.equal(validRatesDoc(served), true);
  assert.ok(served.sources.length >= 1);
  for (const s of served.sources) {
    for (const d of s.departements) assert.ok(normalizeDept(d) === d, `département ${d} invalide dans ${s.id}`);
    for (const r of s.regions) assert.ok(REGION_NAMES[r] || ['01', '02', '03', '04', '06'].includes(r), `région ${r} inconnue dans ${s.id}`);
    for (const [key, v] of Object.entries(s.values)) {
      assert.ok(v.value === null || (typeof v.value === 'number' && v.value > 0), `montant suspect ${key} dans ${s.id}`);
    }
  }
});

test('département 01 (AuRA) : montants du barème Est 2024-2025, avec ligne et page de référence', () => {
  const off = officialRatesFor(served, '01');
  assert.equal(off.region, '84');
  assert.equal(off.source.id, 'cuma-est-2024-2025');
  assert.equal(off.source.millesime, '2024-2025');
  assert.equal(off.hasAmounts, true);
  assert.equal(off.newer, null);
  assert.equal(off.values.tracteur.value, 20.6);
  assert.equal(off.values.tracteur.page, 12);
  assert.equal(off.values.tracteur.avecMO, false);
  assert.match(off.values.tracteur.ligne, /700 h\/an/);
  assert.equal(off.values.moissonneuse.value, 127);
  assert.equal(off.values.moissonneuse.avecMO, true);
  assert.equal(off.values.epandeur.value, 66);
  assert.equal(off.values.epandeur.unit, 'ha');
  assert.equal(off.values.epandeur.page, 32);
  assert.match(off.values.epandeur.ligne, /25 t\/ha/);
  // Presse : le document ne donne qu'un coût en €/balle : pas de montant converti, une note affichée.
  assert.equal(off.values.presse.value, null);
  assert.match(off.values.presse.note, /6 €\/balle.*p\. 41/);
});

test('département 08 : barème plus récent sans montants signalé, montants Est affichés pour le millésime retenu', () => {
  const off = officialRatesFor(served, '08');
  assert.equal(off.source.id, 'cuma-est-2024-2025');
  assert.equal(off.hasAmounts, true);
  assert.equal(off.newer.organisme, 'Fédération des CUMA des Ardennes (FDCUMA 08)');
  assert.equal(off.newer.millesime, '2025-2026');
});

test('région 24 : le barème CVL 2025/2026 remplace l’édition Est, la moissonneuse est hors MO', () => {
  const off = officialRatesFor(served, '18');
  assert.equal(off.source.id, 'cvl-horizons-2025-2026');
  assert.equal(off.values.moissonneuse.value, 110);
  assert.equal(off.values.moissonneuse.avecMO, false);
  assert.equal(off.values.tracteur.value, 20.1);
  assert.equal(off.values.ensileuse.value, null);
  assert.equal(off.values.pulverisateur.value, null, 'outil seul : pas de coût de chantier');
});

test('département sans barème publié : rien', () => {
  assert.equal(officialRatesFor(served, '85'), null);
  assert.equal(officialRatesFor(served, '75'), null);
  assert.equal(officialRatesFor(served, null), null);
});

test('département 01 : la valeur saisie par l’utilisateur n’est jamais écrasée', () => {
  const off = officialRatesFor(served, '01');
  const current = blank();
  current.tracteur = {value: 42, unit: 'h', origin: 'user', sourceId: null, millesime: null};
  const res = reconcileRates(current, off);
  assert.equal(res.values.tracteur.value, 42);
  assert.equal(res.values.tracteur.origin, 'user');
  assert.equal(res.values.moissonneuse.value, 127);
  assert.equal(res.values.moissonneuse.origin, 'official');
  assert.equal(res.values.moissonneuse.sourceId, 'cuma-est-2024-2025');
});

test('fichier servi : chaque montant renseigné a sa page, sa ligne de référence et ses conditions', () => {
  const counts = {};
  for (const s of served.sources) {
    counts[s.id] = 0;
    const withAmounts = Object.values(s.values).some(v => v.value !== null);
    for (const [key, v] of Object.entries(s.values)) {
      if (withAmounts) assert.ok(typeof v.ligne === 'string' && v.ligne.length > 0, `ligne absente pour ${key} dans ${s.id}`);
      if (v.value === null) continue;
      counts[s.id] += 1;
      assert.ok(Number.isInteger(v.page) && v.page > 0, `page absente pour ${key} dans ${s.id}`);
      assert.equal(typeof v.avecMO, 'boolean', `avecMO absent pour ${key} dans ${s.id}`);
    }
  }
  assert.equal(counts['cuma-est-2024-2025'], 12);
  assert.equal(counts['cvl-horizons-2025-2026'], 2);
  assert.equal(served.sources.find(s => s.id === 'cuma-est-2024-2025').regions.join(','), '27,32,44,84');
});

test('amountsOf garde la provenance des montants', () => {
  const out = amountsOf({values: {tracteur: {value: 20.6, unit: 'h', page: 12, ligne: 'L', avecMO: false, carburant: true}, herse: {value: null, unit: 'ha'}}});
  assert.deepEqual(out.tracteur, {value: 20.6, unit: 'h', page: 12, ligne: 'L', avecMO: false, carburant: true, note: null});
  assert.deepEqual(out.herse, {value: null, unit: 'ha', page: null, ligne: null, avecMO: null, carburant: null, note: null});
});

test('Nouvelle-Aquitaine (région 75, dépt 33) : barème régional janvier 2025, hors main-d’œuvre, montants et pages du document', () => {
  const off = officialRatesFor(served, '33');
  assert.equal(off.region, '75');
  assert.equal(off.source.id, 'chambre-regionale-na-2025');
  assert.equal(off.hasAmounts, true);
  assert.equal(off.values.tracteur.value, 22.9);
  assert.equal(off.values.tracteur.page, 4);
  assert.equal(off.values.tracteur.avecMO, false);
  assert.equal(off.values.moissonneuse.value, 80.2);
  assert.equal(off.values.moissonneuse.unit, 'ha');
  assert.equal(off.values.chargeur.value, 30.7);
  assert.equal(off.values.chargeur.carburant, null);
  // Épandage et presse : unités du document (€/voyage, €/balle) : pas de conversion, une note seulement.
  assert.equal(off.values.epandeur.value, null);
  assert.match(off.values.epandeur.note, /15,8 €\/voy/);
  assert.equal(off.values.presse.value, null);
  assert.match(off.values.presse.note, /2,70 €\/balle/);
  assert.equal(off.values.remorque.value, null);
});

test('Mayenne (dépt 53, région 52) : barème 2025 identifié, aucun montant inventé tant que les colonnes ne sont pas confirmées', () => {
  const off = officialRatesFor(served, '53');
  assert.equal(off.region, '52');
  assert.equal(off.source.id, 'fdcuma-mayenne-2025');
  assert.equal(off.hasAmounts, false);
  assert.ok(Object.values(off.values).every(v => v.value === null));
});
