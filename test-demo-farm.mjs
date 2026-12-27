// n° 118 : exploitation de démonstration (demo-farm.js) et espace séparé du Store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildDemoFarm, demoWeather, isStaleVisit, DEMO_FARM_NAME, DEMO_WORKSPACE_ID} from './demo-farm.js';
import {Store, migrateData, emptyState, externalBackupStatus, isDemoState} from './state.js';
import {APP_VERSION, ENTITY_TYPES, campaignFor, validateIntervention, validateParcel} from './utils.js';
import {parcelMargin} from './pilotage.js';
import {SyncService, DEMO_SYNC_MESSAGE} from './sync.js';
import {computeNotifications} from './notifications.js';
import {treasuryForecast} from './treasury.js';
import {campaignCardModel} from './campaign-card.js';
import {legalRows} from './phyto-register.js';
import {numberingIssues, receivable, settingsReady} from './invoices.js';
import {herdSummary, normalizeAnimal, normalizeAnimalEvent} from './herd.js';
import {activeWithdrawals, healthReminders} from './herd-health.js';
import {herdWatch} from './herd-watch.js';
import {validateContract} from './sales.js';

const REF = '2026-10-14';
const DAY = 86400000;
const days = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / DAY);
const active = (data, type) => data[type].filter(x => !x.deletedAt);
const PENDING = ['À faire', 'Planifié', 'En cours'];

test('même date de référence : mêmes données', () => {
  assert.deepEqual(buildDemoFarm(REF), buildDemoFarm(REF));
  assert.deepEqual(buildDemoFarm(new Date(`${REF}T08:00:00`)), buildDemoFarm(new Date(`${REF}T22:00:00`)));
});

test('structure valide après migrateData, sans rien perdre', () => {
  const demo = buildDemoFarm(REF), migrated = migrateData(demo);
  assert.equal(migrated.version, APP_VERSION);
  for (const type of ENTITY_TYPES) {
    assert.ok(Array.isArray(migrated[type]), `${type} manquant`);
    assert.deepEqual(migrated[type].map(x => x.id), (demo[type] || []).map(x => x.id), type);
  }
  for (const key of Object.keys(emptyState().preferences)) assert.ok(key in demo.preferences, `préférence ${key} manquante`);
  for (const key of Object.keys(emptyState().metadata)) assert.ok(key in demo.metadata, `métadonnée ${key} manquante`);
  assert.equal(migrated.exploitation.nom, DEMO_FARM_NAME);
  assert.ok(isDemoState(migrated));
  assert.equal(migrated.preferences.workspaceId, DEMO_WORKSPACE_ID);
  for (const key of ['syncEnabled', 'autoSync', 'autoBackup', 'platformBackendEnabled', 'remoteAiEnabled']) assert.equal(migrated.preferences[key], false, key);
  assert.equal(migrated.preferences.onboardingComplete, true);
  assert.deepEqual(migrated.queue, []);
});

test('chaque fiche porte ses champs communs et des références valides', () => {
  const demo = buildDemoFarm(REF), ids = new Set();
  for (const type of ENTITY_TYPES) for (const item of demo[type] || []) {
    for (const key of ['id', 'createdAt', 'updatedAt', 'version', 'source']) assert.ok(item[key] !== undefined && item[key] !== '', `${type}.${key}`);
    assert.ok('sourceId' in item && 'deletedAt' in item, `${type} ${item.id}`);
    assert.ok(item.id.startsWith('demo_'), item.id);
    assert.ok(!ids.has(item.id), `identifiant en double ${item.id}`); ids.add(item.id);
  }
  const has = (type, id) => demo[type].some(x => x.id === id);
  for (const p of demo.parcelles) assert.deepEqual(validateParcel(p), [], p.nom);
  for (const w of demo.interventions) {
    assert.deepEqual(validateIntervention(w), [], w.id);
    assert.ok(has('parcelles', w.parcelId), w.id);
    if (w.equipmentId) assert.ok(has('materiels', w.equipmentId), w.id);
    assert.equal(w.campaignId, campaignFor(`${w.date}T12:00:00`), w.id);
  }
  for (const r of demo.rotations) { assert.ok(has('parcelles', r.parcelId)); assert.match(r.campaignId, /^\d{4}\/\d{2}$/); assert.ok(r.culture); }
  for (const g of demo.grazingSessions) assert.ok(has('parcelles', g.parcelId));
  for (const t of demo.tasks) if (t.parcelId) assert.ok(has('parcelles', t.parcelId));
  for (const c of demo.chantiers) { assert.ok(has('clients', c.clientId)); assert.ok(has('materiels', c.equipmentId)); for (const log of c.tpLogs) assert.ok(has('materiels', log.equipmentId)); }
});

test('contenu attendu : 15 parcelles, 3 campagnes, un lot au pré, 5 engins, un chantier TP', () => {
  const demo = buildDemoFarm(REF), current = campaignFor(`${REF}T12:00:00`);
  assert.equal(demo.parcelles.length, 15);
  const campaigns = [...new Set(demo.rotations.map(r => r.campaignId))].sort();
  assert.equal(campaigns.length, 3); assert.equal(campaigns[2], current);
  for (const p of demo.parcelles) {
    assert.equal(demo.rotations.filter(r => r.parcelId === p.id).length, 3, p.nom);
    assert.equal(demo.rotations.find(r => r.parcelId === p.id && r.campaignId === current).culture, p.culture);
  }
  const onPasture = demo.grazingSessions.filter(g => !g.endDate);
  assert.equal(onPasture.length, 1); assert.ok(onPasture[0].animalsCount > 0);
  assert.equal(demo.materiels.length, 5);
  assert.equal(demo.chantiers.filter(c => c.kind === 'tp').length, 1);
  assert.ok(demo.chantiers[0].tpLogs.length >= 1);
});

test('une journée normale, chaque jour de l’année : deux travaux et une tâche, rien en retard, du fait et de l’à venir', () => {
  for (let i = 0; i < 366; i++) {
    const ref = new Date(Date.UTC(2027, 7, 1 + i, 12)).toISOString().slice(0, 10), demo = migrateData(buildDemoFarm(ref)), works = demo.interventions;
    const gap = w => days(w.plannedDate || w.date, ref), pending = works.filter(w => PENDING.includes(w.status)), today = pending.filter(w => gap(w) === 0);
    assert.deepEqual(pending.filter(w => gap(w) < 0).map(w => w.type), [], `${ref} : travail en retard`);
    assert.deepEqual(demo.tasks.filter(t => t.status === 'À faire' && days(t.dueDate, ref) < 0), [], `${ref} : tâche en retard`);
    assert.deepEqual(today.map(w => w.startTime), ['08:30', '14:00'], ref); assert.notEqual(today[0].parcelId, today[1].parcelId, ref);
    assert.equal(demo.tasks.filter(t => t.status === 'À faire' && t.dueDate === ref).length, 1, ref);
    assert.ok(pending.filter(w => gap(w) > 0).length >= 3, `${ref} : presque rien à venir`);
    const done = works.filter(w => w.status === 'Terminé');
    assert.ok(done.every(w => days(w.date, ref) < 0), `${ref} : un travail fait est dans le futur`);
    assert.ok(done.filter(w => days(w.date, ref) >= -45).length >= 3, `${ref} : presque rien de fait récemment`);
    // Aucune alerte de retard, y compris les rappels « de saison » appris des campagnes passées.
    const alerts = computeNotifications(demo, {now: Date.parse(`${ref}T12:00:00Z`), today: ref});
    assert.deepEqual(alerts.filter(n => n.level === 'urgent' || /retard|non fait/i.test(n.title)).map(n => n.title), [], ref);
  }
});

test('travaux de saison : pas de semis en hiver ni de moisson à l’automne', () => {
  const near = ref => buildDemoFarm(ref).interventions.filter(w => w.status === 'À faire').map(w => w.type).join(' ');
  assert.doesNotMatch(near('2026-12-25'), /Semis|Récolte|Fauche/); assert.match(near('2026-12-25'), /Taille des haies/);
  assert.match(near('2027-04-20'), /Semis maïs/); assert.match(near('2027-07-10'), /Récolte/); assert.match(near(REF), /Semis blé/);
});

test('visite rouverte un autre jour : la ferme repart à la date du jour, les vraies données ne bougent pas', async () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /if\(store\.isDemo&&!demoFarm\(\)\.isStaleVisit\(state\(\)\)\)\{/); assert.match(app, /if\(store\.isDemo\)await store\.exitDemo\(\);await store\.enterDemo\(/);
  const visit = buildDemoFarm(REF); assert.equal(isStaleVisit(visit, new Date(`${REF}T23:30:00`)), false); assert.equal(isStaleVisit(visit, new Date('2026-10-15T00:10:00')), true);
  const {storage, store} = await realStore(), before = structuredClone(storage.data.get('state'));
  await store.enterDemo(buildDemoFarm(REF)); assert.equal(store.state.metadata.demoReferenceDate, REF);
  await store.exitDemo(); await store.enterDemo(buildDemoFarm('2026-10-20'));
  assert.equal(store.state.metadata.demoReferenceDate, '2026-10-20'); assert.equal(store.state.metadata.demoReturnWorkspace, 'local');
  assert.deepEqual(storage.data.get('state'), before);
});

test('trésorerie : jamais négative, chaque jour de l’année, avec un point bas avant la moisson', () => {
  for (let i = 0; i < 366; i += 1) {
    const day = new Date(Date.UTC(2026, 11, 25 + i, 12)).toISOString().slice(0, 10), f = treasuryForecast(buildDemoFarm(day), {start: day.slice(0, 7), today: day});
    assert.ok(!f.openingMissing && f.opening > 0, `${day} : solde de départ`);
    assert.ok(f.low.balance > 5000, `${day} : point bas ${f.low.balance}`);
    assert.match(f.low.key, /-(07|08)$/, `${day} : point bas en ${f.low.key}`);
    assert.ok(f.totals.income > f.totals.expense, `${day} : l’année finit dans le rouge`);
    assert.deepEqual([Object.values(f.missing).filter(Boolean), f.duplicates], [[], []], `${day} : source manquante ou double compte`);
  }
});

test('trésorerie : d’un mois à l’autre, le solde de départ suit le prévisionnel', () => {
  // Hors travaux prévus et factures à encaisser (comptés à part), le solde ouvert en janvier est celui que décembre prévoyait.
  const plain = day => { const s = buildDemoFarm(day); s.interventions = []; s.integrationImports = []; return treasuryForecast(s, {start: day.slice(0, 7), today: day}); };
  for (const [a, b] of [['2026-08-03', '2026-09-03'], ['2026-10-14', '2026-11-14'], ['2026-12-25', '2027-01-25'], ['2027-06-10', '2027-07-10']]) assert.ok(Math.abs(plain(a).months[0].balance - plain(b).opening) <= 1, `${a} puis ${b}`);
});

test('écrans montrés par le site : ni vides ni en défaut, chaque jour de l’année', () => {
  for (let i = 0; i < 366; i += 1) {
    const day = new Date(Date.UTC(2026, 11, 25 + i, 12)).toISOString().slice(0, 10), demo = migrateData(buildDemoFarm(day)), campaign = campaignFor(`${day}T12:00:00`);
    // Facturation : de quoi encaisser, rien en retard, numéros sans trou ni doublon.
    const due = receivable(demo, day);
    assert.ok(due.due > 0 && due.lateCount === 0, `${day} : factures`); assert.deepEqual(numberingIssues(demo), {duplicates: [], gaps: []}, day); assert.ok(settingsReady(demo));
    // Registre : tout traitement fait est complet ; il y en a dès le 6 août, la campagne commençant le 1er.
    const rows = legalRows(demo).filter(r => r.work.campaignId === campaign);
    assert.deepEqual(rows.filter(r => !r.ready).map(r => r.missing), [], day); if (!/-08-0[1-5]$/.test(day)) assert.ok(rows.length, `${day} : registre vide`);
    // Troupeau : animaux présents, vêlages attendus, aucun soin ni rappel en souffrance.
    const herd = herdSummary(demo, {today: day});
    assert.deepEqual([herd.present, herd.males, herd.calvings, herd.bdni], [24, 1, 2, []], day); assert.deepEqual(herdWatch(demo, {today: day}), [], day);
    assert.equal(activeWithdrawals(demo, {today: day}).active, false, day); assert.ok(healthReminders(demo, {today: day}).every(r => r.status === 'ok'), day);
    // Accueil : une marge fiable, une part de récolte vendue, et rien à renseigner.
    const card = campaignCardModel(demo, {campaign});
    assert.ok(card.reliable && card.sold > 0.3 && card.sold < 1, `${day} : ${card.sold}`); assert.equal(card.action.kind, 'invoice', `${day} : ${card.action.text}`);
  }
});

test('fiches ajoutées : acceptées par les règles de saisie de l’appli, sans numéro réel', () => {
  const demo = buildDemoFarm(REF), after = Date.parse(`${REF}T12:00:00Z`);
  for (const a of demo.animals) assert.equal(normalizeAnimal(a, {state: demo, id: a.id, today: REF}).nationalId, a.nationalId);
  for (const e of demo.animalEvents) normalizeAnimalEvent(e, {state: demo, today: REF});
  assert.equal(demo.animals.filter(a => a.sessionId === 'demo_g1').length, demo.grazingSessions[0].animalsCount);
  for (const c of demo.integrationImports.filter(x => x.farmKind === 'salesContract')) assert.equal(validateContract(c).error, undefined);
  for (const w of demo.interventions) if (w.amm) assert.match(w.amm, /^999\d{4}$/, 'aucun numéro AMM réel');
  for (const m of demo.materiels) assert.ok(m.maintenanceDue > m.currentMeter, m.nom);
  for (const x of demo.integrationImports) assert.ok(x.createdAt <= after, x.id);
  assert.equal(demo.exploitation.invoicing.siret, '0'.repeat(14));
});

test('météo d’exemple : datée du jour, sept jours complets, de saison, annoncée comme un exemple', () => {
  for (let d = 0; d < 366; d += 5) {
    const now = new Date(2026, 0, 1 + d, 15, 20), w = demoWeather(now), iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    assert.equal(w.daily.time[0], iso);
    assert.equal(w.daily.time.length, 7);
    assert.equal(w.hourly.time.length, 7 * 24);
    assert.equal(w.current.time, `${iso}T15:00`);
    for (const [key, list] of [...Object.entries(w.hourly), ...Object.entries(w.daily)]) {
      assert.equal(list.length, key in w.hourly && list === w.hourly[key] ? 168 : 7, key);
      if (key !== 'time') assert.ok(list.every(Number.isFinite), key);
    }
    assert.equal(w.current.temperature_2m, w.hourly.temperature_2m[15]);
  }
  const max = month => demoWeather(new Date(2026, month, 15, 12)).daily.temperature_2m_max[0];
  assert.ok(max(0) < 10 && max(6) > 22, `janvier ${max(0)}, juillet ${max(6)}`);
  assert.match(demoWeather(new Date(2026, 5, 1)).place, /exemple/);
  assert.deepEqual(demoWeather(new Date(2026, 5, 1, 9)), demoWeather(new Date(2026, 5, 1, 9)), 'toujours la même');
});

test('retour de la visite : « Créer ma ferme » quand il n’y en a pas encore', () => {
  assert.equal(buildDemoFarm(REF).preferences.demoReturn, 'back');
  assert.equal(buildDemoFarm(REF, {firstFarm: true}).preferences.demoReturn, 'create');
});

test('contours fictifs plausibles : anneaux fermés, surfaces cohérentes, sans chevauchement', () => {
  const demo = buildDemoFarm(REF), boxes = [];
  for (const p of demo.parcelles) {
    const ring = p.geometry.coordinates[0];
    assert.equal(p.geometry.type, 'Polygon');
    assert.deepEqual(ring[0], ring.at(-1));
    let area = 0;
    for (let i = 0; i < ring.length - 1; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[i + 1]; area += (x1 * 76900) * (y2 * 111200) - (x2 * 76900) * (y1 * 111200); }
    const ha = Math.abs(area) / 2 / 10000;
    assert.ok(Math.abs(ha - p.surfaceHa) / p.surfaceHa < 0.2, `${p.nom} : ${ha.toFixed(1)} ha dessinés pour ${p.surfaceHa}`);
    const xs = ring.map(c => c[0]), ys = ring.map(c => c[1]);
    boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), p.nom]);
    assert.ok(xs.every(x => x > 5 && x < 5.3) && ys.every(y => y > 46.2 && y < 46.4), p.nom);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    assert.ok(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1], `${a[4]} chevauche ${b[4]}`);
  }
});

test('Pilotage et marges ont des chiffres : coûts et rendements sur les campagnes', () => {
  const demo = migrateData(buildDemoFarm(REF)), current = campaignFor(`${REF}T12:00:00`);
  const crops = active(demo, 'parcelles').filter(p => !/Prairie/.test(p.culture));
  const margins = crops.map(p => parcelMargin(demo, p, {campaign: current}));
  assert.ok(margins.some(m => m.product > 0), 'aucun produit attendu');
  assert.ok(margins.some(m => m.charges > 0), 'aucune charge');
  const previous = [...new Set(demo.rotations.map(r => r.campaignId))].sort()[1];
  assert.ok(crops.some(p => parcelMargin(demo, p, {campaign: previous}).product > 0), 'campagne précédente vide');
});

test('aucun rappel de sauvegarde pour la démonstration', () => {
  const demo = buildDemoFarm(REF);
  const old = {...demo, metadata: {...demo.metadata, lastExternalBackupAt: Date.parse('2020-01-01')}};
  assert.equal(externalBackupStatus(old, Date.parse(`${REF}T12:00:00Z`)).due, false);
});

// Stockage en mémoire qui journalise les écritures, pour prouver que les données réelles ne sont jamais réécrites.
function memoryStorage() {
  const data = new Map(), backups = new Map(), writes = [];
  return {
    data, backups, writes,
    async init() {},
    async get(k) { return data.has(k) ? structuredClone(data.get(k)) : null; },
    async getStored(k) { return this.get(k); },
    async set(k, v) { writes.push(k); data.set(k, structuredClone(v)); },
    async setIfCurrent(k, v, isCurrent) { if (!isCurrent(await this.get(k))) { const e = new Error('stale'); e.name = 'StaleStateError'; throw e; } writes.push(k); data.set(k, structuredClone(v)); },
    async delete(k) { writes.push(`delete:${k}`); data.delete(k); },
    async backupPut(row) { backups.set(row.id, structuredClone(row)); return row; },
    async backupList() { return [...backups.values()]; },
    async backupDelete(id) { backups.delete(id); },
    async pruneBackups() {},
    async historyAdd() { writes.push('history'); }
  };
}

async function realStore() {
  const storage = memoryStorage(), store = new Store(storage);
  await store.init();
  await store.upsert('parcelles', {id: 'vraie_p1', nom: 'Ma vraie parcelle', culture: 'Blé tendre', surfaceHa: 3.2});
  await store.upsert('interventions', {id: 'vrai_w1', parcelId: 'vraie_p1', type: 'Semis', date: '2026-10-01', status: 'Terminé'});
  return {storage, store};
}

test('entrée puis sortie de démonstration : données réelles intactes et jamais réécrites', async () => {
  const {storage, store} = await realStore();
  const before = structuredClone(storage.data.get('state'));
  const backupsBefore = [...storage.backups.keys()].sort();
  storage.writes.length = 0;
  assert.equal(await store.enterDemo(buildDemoFarm(REF)), true);
  assert.equal(store.isDemo, true);
  assert.equal(store.storageKey, 'state:workspace:demo');
  assert.equal(store.state.parcelles.length, 15);
  assert.equal(store.state.metadata.demoReturnWorkspace, 'local');
  assert.deepEqual((await storage.get('active-workspace')).id, DEMO_WORKSPACE_ID);
  // Modifications pendant la visite : ni file d’envoi, ni sauvegarde automatique, ni historique durable.
  await store.setPreferences({syncEnabled: true});
  await store.upsert('parcelles', {id: 'demo_p01', nom: 'Renommée en démo'});
  await store.remove?.('parcelles', 'demo_p02');
  assert.deepEqual(store.state.queue, []);
  assert.ok(!storage.writes.includes('history'));
  assert.deepEqual([...storage.backups.keys()].sort(), backupsBefore);
  // Instantané pris par un import annulable pendant la visite (sans espace précisé) : retiré à la sortie.
  await storage.backupPut({id: 'preimport_demo', period: 'preimport', createdAt: 1, state: store.snapshot()});
  assert.equal(await store.exitDemo(), true);
  assert.deepEqual([...storage.backups.keys()].sort(), backupsBefore);
  assert.equal(store.isDemo, false);
  assert.equal(store.storageKey, 'state');
  assert.deepEqual((await storage.get('active-workspace')).id, 'local');
  assert.ok(!storage.data.has('state:workspace:demo'), 'espace démo non vidé');
  assert.ok(!storage.writes.some(k => k === 'state'), `données réelles réécrites : ${storage.writes.join(', ')}`);
  assert.deepEqual(storage.data.get('state'), before);
  assert.deepEqual(store.state.parcelles.map(p => p.nom), ['Ma vraie parcelle']);
  // L’espace réel reste modifiable après le retour.
  await store.upsert('parcelles', {id: 'vraie_p2', nom: 'Deuxième', surfaceHa: 1});
  assert.equal(storage.data.get('state').parcelles.length, 2);
});

test('démonstration : une seconde entrée repart d’un jeu neuf ; lecture seule refusée', async () => {
  const {storage, store} = await realStore();
  await store.enterDemo(buildDemoFarm(REF));
  await store.upsert('parcelles', {id: 'demo_p01', nom: 'Modifiée'});
  assert.equal(await store.enterDemo(buildDemoFarm(REF)), false, 'déjà en démo');
  await store.exitDemo();
  await store.enterDemo(buildDemoFarm(REF));
  assert.equal(store.get('parcelles', 'demo_p01').nom, 'Les Noues');
  await store.exitDemo();
  store.setTabReadOnly(true);
  await assert.rejects(store.enterDemo(buildDemoFarm(REF)), {name: 'TabReadOnlyError'});
  assert.equal(store.isDemo, false);
  assert.ok(!storage.data.has('state:workspace:demo'));
});

test('retour vers un espace cloud mémorisé, et redémarrage dans la démo', async () => {
  const storage = memoryStorage();
  storage.data.set('active-workspace', {id: 'ws42'});
  const store = new Store(storage); await store.init();
  await store.upsert('parcelles', {id: 'c1', nom: 'Cloud'});
  const before = structuredClone(storage.data.get('state:workspace:ws42')), backupsBefore = [...storage.backups.keys()].sort();
  await store.enterDemo(buildDemoFarm(REF));
  assert.equal(store.state.metadata.demoReturnWorkspace, 'ws42');
  // Rechargement de la page pendant la démo : on rouvre la démo.
  const reopened = new Store(storage); await reopened.init();
  assert.equal(reopened.isDemo, true);
  assert.equal(reopened.state.parcelles.length, 15);
  assert.equal(reopened.state.metadata.lastAutoBackupDay, null);
  await reopened.exitDemo();
  assert.equal(reopened.workspaceId, 'ws42');
  assert.equal(reopened.state.preferences.workspaceId, 'ws42');
  assert.deepEqual(storage.data.get('state:workspace:ws42'), before);
  assert.deepEqual([...storage.backups.keys()].sort(), backupsBefore);
  assert.ok([...storage.backups.values()].every(row => row.workspaceId !== DEMO_WORKSPACE_ID && !isDemoState(row.state)));
});

test('sync.js : aucune synchronisation tant que la démo est active', async () => {
  const {store} = await realStore();
  await store.enterDemo(buildDemoFarm(REF));
  const sync = new SyncService(store);
  assert.equal(sync.demoActive, true);
  assert.equal(sync.workspaceId, '');
  const status = await sync.init();
  assert.equal(status.connected, false);
  assert.equal(status.message, DEMO_SYNC_MESSAGE);
  await assert.rejects(sync.sync({force: true}), {message: DEMO_SYNC_MESSAGE});
  await assert.rejects(sync.signIn('a@b.c', 'motdepasse'), {message: DEMO_SYNC_MESSAGE});
  await assert.rejects(sync.selectWorkspace('ws1'), {message: DEMO_SYNC_MESSAGE});
  assert.deepEqual(await sync.pushPending(), {sent: 0, conflicts: 0, merged: 0, errors: 0, waiting: 0});
  await store.exitDemo();
  assert.equal(sync.demoActive, false);
});
