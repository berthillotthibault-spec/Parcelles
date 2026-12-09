// Phase 8 (10.56) : serveur MCP (tools/parcelles-mcp.mjs) et outils exécutés par l'appli (mcp-tools.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {TOOLS, CATALOG_VERSION, DEFAULT_PORT, LEGACY_VERSIONS, createBridge, createMcpHandler} from './tools/parcelles-mcp.mjs';
import {MCP_TOOL_NAMES, MCP_CATALOG_VERSION, MCP_DEFAULT_PORT, WRITE_TOOLS, runTool, toolKind, writeAction, newPairingCode, validPairingCode, setupSnippets, findParcel} from './mcp-tools.js';
import {buildActionDraft} from './assistant-actions.js';
import {buildDemoFarm} from './demo-farm.js';

const TODAY = '2026-12-09';
const farm = buildDemoFarm(Date.parse(`${TODAY}T12:00:00`));
const CODE = 'ABCD-EFGH-JKMN';
const APP = 'https://berthillotthibault-spec.github.io';

test('catalogue identique côté serveur et côté appli', () => {
  assert.deepEqual(TOOLS.map(t => t.name).sort(), [...MCP_TOOL_NAMES].sort());
  assert.equal(CATALOG_VERSION, MCP_CATALOG_VERSION);
  assert.equal(DEFAULT_PORT, MCP_DEFAULT_PORT);
  assert.deepEqual(TOOLS.filter(t => !t.annotations.readOnlyHint).map(t => t.name).sort(), Object.keys(WRITE_TOOLS).sort());
  for (const t of TOOLS) {
    assert.equal(t.inputSchema.type, 'object', t.name);
    assert.ok(t.description.length > 20, t.name);
    if (!t.annotations.readOnlyHint) assert.match(t.description, /confirme ou refuse/, `${t.name} : la confirmation doit être annoncée à l’IA`);
  }
});

test('lecture : résumé, parcelles, fiche, travaux', () => {
  const overview = runTool('farm_overview', {}, farm, {today: TODAY});
  assert.equal(overview.ok, true);
  assert.equal(overview.data.parcels.count, farm.parcelles.filter(p => !p.archived).length);
  assert.match(overview.text, /parcelles/);
  const parcels = runTool('list_parcels', {query: 'noues'}, farm, {today: TODAY});
  assert.equal(parcels.data.rows[0].name, 'Les Noues');
  assert.equal(parcels.data.rows[0].geometry, undefined, 'pas de contour envoyé à l’IA');
  const detail = runTool('get_parcel', {parcelName: 'les noues'}, farm, {today: TODAY});
  assert.equal(detail.ok, true);
  assert.equal(detail.data.id, 'demo_p01');
  assert.ok(detail.data.recentWorks.length > 0);
  const pending = runTool('list_works', {status: 'pending'}, farm, {today: TODAY});
  assert.ok(pending.data.rows.every(w => !['Terminé', 'Annulé'].includes(w.status)));
  const dates = pending.data.rows.map(w => w.date);
  assert.deepEqual(dates, [...dates].sort(), 'à faire : du plus proche au plus lointain');
  assert.equal(runTool('list_works', {limit: 3}, farm, {today: TODAY}).data.rows.length, 3);
  assert.equal(runTool('list_stock', {}, farm, {today: TODAY}).data.total, farm.stockItems.length);
  assert.ok(runTool('list_grazing', {}, farm, {today: TODAY}).data.rows.every(s => s.status === 'current'));
});

test('erreurs métier lisibles par l’IA', () => {
  assert.match(runTool('get_parcel', {parcelName: 'Inexistante'}, farm).error, /introuvable/);
  assert.match(runTool('get_parcel', {}, farm).error, /parcelId ou parcelName/);
  assert.match(runTool('list_works', {from: '09/12/2026'}, farm).error, /AAAA-MM-JJ/);
  assert.match(runTool('open_screen', {screen: 'admin'}, farm).error, /Écran attendu/);
  assert.match(runTool('nope', {}, farm).error, /Outil inconnu/);
  assert.equal(findParcel(farm, {parcelName: 'e'}), null, 'nom partiel ambigu : aucune parcelle');
});

test('navigation et écriture selon les options', () => {
  assert.deepEqual(runTool('open_parcel', {parcelId: 'demo_p01'}, farm).navigate, {parcelId: 'demo_p01'});
  assert.match(runTool('open_parcel', {parcelId: 'demo_p01'}, farm, {allowNavigation: false}).error, /n’autorise pas/);
  const map = runTool('show_parcels_on_map', {parcelNames: ['Les Noues', 'Les Noues']}, farm);
  assert.deepEqual(map.navigate.parcelIds, ['demo_p01']);
  const write = runTool('plan_works', {works: [{parcelName: 'Les Noues', type: 'Semis', plannedDate: '2026-12-15'}]}, farm, {today: TODAY});
  assert.deepEqual(write.write, writeAction('plan_works', {works: [{parcelName: 'Les Noues', type: 'Semis', plannedDate: '2026-12-15'}]}));
  const draft = buildActionDraft(write.write, farm, {role: 'owner', today: TODAY});
  assert.equal(draft.ok, true);
  assert.equal(draft.writes[0].after.parcelId, 'demo_p01');
  assert.equal(buildActionDraft(write.write, farm, {role: 'viewer', today: TODAY}).ok, false, 'lecteur : aucune écriture');
  assert.match(runTool('create_observation', {title: 'x'}, farm, {allowWrites: false}).error, /Rien n’a été enregistré/);
  assert.equal(toolKind('end_grazing'), 'write');
});

test('code d’appairage et commandes d’installation', () => {
  const code = newPairingCode();
  assert.ok(validPairingCode(code), code);
  assert.equal(validPairingCode('ABCD-EFGH-IJKL'), false, 'pas de I ni de L ambigus');
  const s = setupSnippets({code, path: '/Users/moi/Mes fichiers/parcelles-mcp.mjs'});
  assert.equal(s.claudeCode, `claude mcp add parcelles -e PARCELLES_MCP_CODE=${code} -- node '/Users/moi/Mes fichiers/parcelles-mcp.mjs'`);
  assert.deepEqual(JSON.parse(s.desktopJson).mcpServers.parcelles, {command: 'node', args: ['/Users/moi/Mes fichiers/parcelles-mcp.mjs'], env: {PARCELLES_MCP_CODE: code}});
  assert.match(setupSnippets({code, port: 50000}).claudeCode, /-e PARCELLES_MCP_PORT=50000/);
});

test('protocole MCP : initialize, server/discover, versions, outils', async () => {
  const calls = [];
  const handle = createMcpHandler({callTool: async (name, args) => { calls.push([name, args]); return {content: [{type: 'text', text: 'ok'}], isError: false}; }});
  const init = await handle({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 't', version: '1'}}});
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'parcelles');
  assert.equal((await handle({jsonrpc: '2.0', id: 2, method: 'initialize', params: {protocolVersion: '2099-01-01'}})).result.protocolVersion, LEGACY_VERSIONS[0]);
  const discover = await handle({jsonrpc: '2.0', id: 3, method: 'server/discover', params: {_meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}});
  assert.ok(discover.result.supportedVersions.includes('2026-07-28'));
  assert.equal(discover.result.resultType, 'complete');
  const bad = await handle({jsonrpc: '2.0', id: 4, method: 'tools/list', params: {_meta: {'io.modelcontextprotocol/protocolVersion': '1900-01-01'}}});
  assert.equal(bad.error.code, -32022);
  assert.equal(bad.error.data.requested, '1900-01-01');
  const list = await handle({jsonrpc: '2.0', id: 5, method: 'tools/list'});
  assert.equal(list.result.tools.length, TOOLS.length);
  const called = await handle({jsonrpc: '2.0', id: 6, method: 'tools/call', params: {name: 'list_parcels', arguments: {query: 'a'}}});
  assert.equal(called.result.isError, false);
  assert.deepEqual(calls, [['list_parcels', {query: 'a'}]]);
  assert.equal((await handle({jsonrpc: '2.0', id: 7, method: 'tools/call', params: {name: 'rm_rf'}})).error.code, -32602);
  assert.equal((await handle({jsonrpc: '2.0', id: 8, method: 'sampling/x'})).error.code, -32601);
  assert.equal(await handle({jsonrpc: '2.0', method: 'notifications/initialized'}), null);
});

async function withBridge(fn) {
  const bridge = createBridge({code: CODE});
  const server = http.createServer((req, res) => bridge.handle(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn({bridge, base}); } finally { server.closeAllConnections(); server.close(); }
}
const appFetch = (base, path, {method = 'GET', body, code = CODE, origin = APP} = {}) => fetch(`${base}${path}`, {method,
  headers: {...(origin ? {origin} : {}), ...(code ? {authorization: `Bearer ${code}`} : {}), ...(body ? {'content-type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined});

test('pont local : code, origine, aller-retour d’un appel', async () => {
  await withBridge(async ({bridge, base}) => {
    const offline = await bridge.call('farm_overview', {});
    assert.equal(offline.isError, true);
    assert.match(offline.content[0].text, /pas connectée/);
    assert.equal((await appFetch(base, '/hello', {method: 'POST', body: {}, code: 'XXXX-XXXX-XXXX'})).status, 401);
    assert.equal((await appFetch(base, '/hello', {method: 'POST', body: {}, origin: 'https://evil.example'})).status, 403);
    const pre = await appFetch(base, '/poll', {method: 'OPTIONS', code: ''});
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
    assert.equal(pre.headers.get('access-control-allow-origin'), APP);
    const hello = await (await appFetch(base, '/hello', {method: 'POST', body: {build: 'x', farm: 'Ferme', catalogVersion: MCP_CATALOG_VERSION}})).json();
    assert.equal(hello.catalogVersion, CATALOG_VERSION);
    assert.equal(bridge.connected(), true);
    const pending = bridge.call('list_parcels', {query: 'noues'});
    const {requests} = await (await appFetch(base, '/poll')).json();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].name, 'list_parcels');
    const out = runTool(requests[0].name, requests[0].arguments, farm, {today: TODAY});
    assert.deepEqual(await (await appFetch(base, '/reply', {method: 'POST', body: {id: requests[0].id, ...out}})).json(), {ok: true});
    const result = await pending;
    assert.equal(result.isError, false);
    assert.equal(result.structuredContent.data.rows[0].name, 'Les Noues');
    // Longue attente : l'appel arrivé pendant le poll lui est remis aussitôt.
    const poll = appFetch(base, '/poll');
    await new Promise(r => setTimeout(r, 50));
    const refused = bridge.call('end_grazing', {parcelName: 'x'});
    const got = await (await poll).json();
    assert.equal(got.requests[0].name, 'end_grazing');
    await appFetch(base, '/reply', {method: 'POST', body: {id: got.requests[0].id, ok: false, text: 'L’utilisateur a refusé'}});
    assert.equal((await refused).isError, true);
  });
});

test('le serveur démarre en stdio et répond au client MCP', async () => {
  const port = 47000 + Math.floor(Math.random() * 900);
  const child = spawn(process.execPath, ['tools/parcelles-mcp.mjs', '--code', CODE, '--port', String(port)], {stdio: ['pipe', 'pipe', 'pipe']});
  try {
    let out = '';
    child.stdout.setEncoding('utf8');
    const lines = [];
    child.stdout.on('data', chunk => { out += chunk; let i; while ((i = out.indexOf('\n')) >= 0) { lines.push(JSON.parse(out.slice(0, i))); out = out.slice(i + 1); } });
    const wait = async n => { for (let t = 0; t < 100 && lines.length < n; t++) await new Promise(r => setTimeout(r, 30)); return lines; };
    child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-11-25', capabilities: {}, clientInfo: {name: 't', version: '1'}}})}\n`);
    child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'})}\n`);
    child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 2, method: 'tools/call', params: {name: 'farm_overview', arguments: {}}})}\n`);
    await wait(2);
    assert.equal(lines[0].result.protocolVersion, '2025-11-25');
    assert.equal(lines[1].result.isError, true, 'appli absente : erreur explicite');
    // L'appli se connecte : l'appel suivant lui parvient.
    await appFetch(`http://127.0.0.1:${port}`, '/hello', {method: 'POST', body: {catalogVersion: 1}});
    child.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 3, method: 'tools/call', params: {name: 'farm_overview', arguments: {}}})}\n`);
    const {requests} = await (await appFetch(`http://127.0.0.1:${port}`, '/poll')).json();
    await appFetch(`http://127.0.0.1:${port}`, '/reply', {method: 'POST', body: {id: requests[0].id, ok: true, text: 'Résumé', data: {n: 1}}});
    await wait(3);
    assert.equal(lines[2].id, 3);
    assert.equal(lines[2].result.content[0].text, 'Résumé');
  } finally { child.kill(); }
});

test('sans code valide, le serveur refuse de démarrer', async () => {
  const child = spawn(process.execPath, ['tools/parcelles-mcp.mjs'], {stdio: ['pipe', 'pipe', 'pipe'], env: {...process.env, PARCELLES_MCP_CODE: ''}});
  const [code] = await once(child, 'exit');
  assert.equal(code, 2);
});
