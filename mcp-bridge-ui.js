// Phase 8 (10.56) : « Piloter avec une IA ». Module différé (lazy-modules.js : mcpBridge).
// - Page d'explication et d'installation : ce que l'IA peut faire, téléchargement du serveur MCP
//   (tools/parcelles-mcp.mjs), commande Claude Code et configuration Claude Desktop prêtes à copier,
//   code d'appairage, options, journal des derniers appels.
// - Connexion : longue attente (GET /poll) vers le serveur MCP local sur 127.0.0.1, seulement dans l'onglet
//   qui écrit (tab-coordinator.js). Chaque appel d'outil est exécuté par mcp-tools.js sur les données de l'appli.
// - Écritures : fiche de confirmation (brouillon d'assistant-actions.js) ; « Refuser », ✕ ou pas de réponse
//   en 9 minutes : rien n'est écrit et l'IA en est informée.
// Réglages propres à l'appareil (le serveur tourne sur cet ordinateur) : localStorage, jamais synchronisés.
import {ctx} from './app-context.js';
import {runTool, toolKind, toolLabel, newPairingCode, validPairingCode, validPort, setupSnippets, MCP_CATALOG_VERSION, MCP_DEFAULT_PORT, SCREENS} from './mcp-tools.js';
import {buildActionDraft} from './assistant-actions.js';
import {applyActionDraft, draftRowsHtml} from './assistant-remote-ui.js';
import {escapeHtml as e, BUILD_ID} from './utils.js';
import {loadSheet} from './lazy-styles.js';

const STORAGE_KEY = 'parcelles.mcp';
const CONFIRM_MS = 9 * 60000; // le serveur abandonne à 10 min : l'appli refuse avant lui
const SERVER_FILE = './tools/parcelles-mcp.mjs';
const DEFAULT_PATH = '~/Downloads/parcelles-mcp.mjs';
const STATUS = {
  off: ['Déconnectée', 'L’IA ne peut pas joindre Parcelles.'],
  searching: ['Recherche du serveur…', 'Lancez votre assistant IA (Claude Desktop ou Claude Code) : il démarre le serveur MCP. Autorisez l’accès au réseau local si le navigateur le demande.'],
  connected: ['Connectée', 'Votre assistant IA peut utiliser Parcelles tant que cet onglet reste ouvert.'],
  badcode: ['Code refusé', 'Le code d’appairage ne correspond pas à celui du serveur : recopiez la commande ci-dessous dans votre assistant, puis reconnectez.'],
  readonly: ['En pause', 'Parcelles est utilisée dans un autre onglet : la connexion reste dans l’onglet qui enregistre.']
};

const live = {status: 'off', running: false, abort: null, log: [], token: 0, pending: new Set()};

function load() {
  let saved = {};
  try { saved = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}') || {}; } catch {}
  return {code: validPairingCode(saved.code) ? saved.code : '', port: validPort(saved.port) ? Number(saved.port) : MCP_DEFAULT_PORT, enabled: saved.enabled === true,
    allowWrites: saved.allowWrites !== false, allowNavigation: saved.allowNavigation !== false, path: String(saved.path || DEFAULT_PATH).slice(0, 400)};
}
function save(patch) {
  const next = {...load(), ...patch};
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  return next;
}
function ensureCode() { const cfg = load(); return cfg.code ? cfg : save({code: newPairingCode()}); }

const base = cfg => `http://127.0.0.1:${cfg.port}`;
const headers = cfg => ({authorization: `Bearer ${cfg.code}`});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const modalOpen = () => document.getElementById('modal-root')?.classList.contains('has-modal');
const onOurPage = () => Boolean(document.getElementById('mcp-page'));

function setStatus(status) {
  if (live.status === status) return;
  live.status = status;
  refreshStatus();
}

function remember(entry) {
  live.log.unshift({at: Date.now(), ...entry});
  live.log.length = Math.min(live.log.length, 20);
  refreshLog();
}

async function reply(cfg, body) {
  try { await fetch(`${base(cfg)}/reply`, {method: 'POST', headers: {...headers(cfg), 'content-type': 'application/json'}, body: JSON.stringify(body)}); }
  catch (error) { console.warn('[Parcelles] MCP réponse', error); }
}

// Navigation demandée par l'IA : jamais par-dessus une fenêtre ouverte par l'utilisateur (saisie en cours).
function navigate(plan) {
  if (modalOpen() && !onOurPage()) return {ok: false, text: 'L’utilisateur a une fenêtre ouverte dans Parcelles : l’écran n’a pas été changé. Réessayez plus tard.'};
  if (modalOpen()) ctx.closeModal();
  if (plan.screen) ctx.switchView(plan.screen);
  else if (plan.parcelId) ctx.openParcel(plan.parcelId);
  else if (plan.parcelIds) {
    const rows = plan.parcelIds.map(id => ctx.parcelById(id)).filter(p => p?.geometry);
    ctx.switchView('map');
    setTimeout(() => { if (!ctx.parcelMap?.highlightGeometries(rows.map(p => p.geometry), {label: `${rows.length} parcelle${rows.length > 1 ? 's' : ''} (IA)`})) ctx.toast('Carte indisponible.', 'error'); }, 120);
  }
  return {ok: true};
}

// Fiche de confirmation d'une proposition d'écriture ; se résout par {ok, text} pour l'IA.
function confirmWrite(action) {
  const role = ctx.sync?.role || 'owner', today = ctx.todayIso();
  const first = buildActionDraft(action, ctx.state(), {role, today});
  if (!first.ok) return Promise.resolve({ok: false, text: `Proposition impossible : ${first.error} Rien n’a été enregistré.`});
  const deadline = Date.now() + CONFIRM_MS;
  return new Promise(resolve => {
    let settled = false, observer = null, timer = null;
    const settle = result => { if (settled) return; settled = true; observer?.disconnect(); clearTimeout(timer); live.pending.delete(entry); resolve(result); };
    const refused = {ok: false, text: 'L’utilisateur a refusé la proposition : rien n’a été enregistré. Ne la renvoyez pas sans qu’il le demande.'};
    const entry = {settle, refused};
    live.pending.add(entry);
    timer = setTimeout(() => {
      if (document.getElementById('mcp-confirm-write')) ctx.closeModal();
      settle({ok: false, text: 'L’utilisateur n’a pas répondu à temps : rien n’a été enregistré.'});
    }, CONFIRM_MS);
    function show() {
      if (settled) return ctx.toast('Cette proposition de l’IA a expiré.', 'info');
      // Le brouillon est refait à l'ouverture : les données ont pu changer depuis la demande.
      const draft = buildActionDraft(action, ctx.state(), {role: ctx.sync?.role || 'owner', today: ctx.todayIso()});
      if (!draft.ok) { ctx.toast(draft.error, 'error'); return settle({ok: false, text: `Proposition devenue impossible : ${draft.error} Rien n’a été enregistré.`}); }
      ctx.modal('Proposition de votre assistant IA', 'Rien n’est enregistré sans votre accord. Voici exactement ce qui sera écrit.',
        `<p><strong>${e(draft.title)}</strong></p>${draftRowsHtml(draft)}<p class="form-error" id="mcp-write-error" role="alert"></p>`,
        `<button class="button secondary" id="mcp-refuse-write">Refuser</button><button class="button primary" id="mcp-confirm-write">Confirmer</button>`, 'small');
      const button = document.getElementById('mcp-confirm-write'), root = document.getElementById('modal-root');
      document.getElementById('mcp-refuse-write').onclick = () => { settle(refused); ctx.closeModal(); };
      button.onclick = async () => {
        if (Date.now() > deadline) { ctx.closeModal(); return; }
        button.disabled = true;
        try {
          // Origine visible dans le journal d'activité : saisie proposée par l'IA via MCP.
          for (const w of draft.writes) if (w.after?.source === 'assistant-remote') w.after.source = 'assistant-mcp';
          const undo = await applyActionDraft(ctx.store, action, draft);
          settle({ok: true, text: `L’utilisateur a confirmé : « ${draft.title} » est enregistré dans Parcelles.`});
          ctx.closeModal();
          ctx.toast(`Enregistré : ${draft.title}.`, 'success', {label: 'Annuler', run: undo});
        } catch (error) {
          button.disabled = false;
          const box = document.getElementById('mcp-write-error');
          if (box) box.textContent = error?.message || 'Enregistrement impossible.';
        }
      };
      // ✕, fond, Échap ou autre fenêtre : la fiche disparaît sans réponse, c'est un refus.
      observer = new MutationObserver(() => { if (!button.isConnected) settle(refused); });
      if (root) observer.observe(root, {childList: true, subtree: true});
    }
    if (modalOpen() && !onOurPage()) ctx.toast(`Votre assistant IA propose : ${first.title}.`, 'info', {label: 'Voir', run: show}, {persist: true});
    else show();
  });
}

async function handle(cfg, request) {
  const name = String(request.name || ''), kind = toolKind(name);
  const entry = {name, label: toolLabel(name), kind, state: 'running'};
  remember(entry);
  let result;
  try {
    const out = runTool(name, request.arguments, ctx.state(), {today: ctx.todayIso(), allowWrites: cfg.allowWrites, allowNavigation: cfg.allowNavigation});
    if (!out.ok) result = {ok: false, text: out.error};
    else if (out.navigate) { const nav = navigate(out.navigate); result = nav.ok ? {ok: true, text: out.text} : nav; }
    else if (out.write) { entry.state = 'waiting'; refreshLog(); result = await confirmWrite(out.write); }
    else result = {ok: true, text: out.text, data: out.data};
  } catch (error) {
    console.warn('[Parcelles] MCP outil', name, error);
    result = {ok: false, text: 'Erreur dans Parcelles pendant cet appel.'};
  }
  entry.state = result.ok ? 'done' : 'failed'; entry.detail = result.ok && kind !== 'write' ? '' : result.text;
  refreshLog();
  await reply(cfg, {id: request.id, ...result});
}

async function loop(token) {
  let backoff = 1500, hello = false;
  while (live.running && live.token === token) {
    const cfg = load();
    if (!cfg.enabled || !cfg.code) break;
    if (ctx.store?.tabReadOnly) { hello = false; setStatus('readonly'); await sleep(5000); continue; }
    const controller = new AbortController(); live.abort = controller;
    try {
      if (!hello) {
        const res = await fetch(`${base(cfg)}/hello`, {method: 'POST', signal: controller.signal, headers: {...headers(cfg), 'content-type': 'application/json'},
          body: JSON.stringify({build: BUILD_ID, farm: ctx.state()?.exploitation?.nom || '', catalogVersion: MCP_CATALOG_VERSION})});
        if (res.status === 401) { setStatus('badcode'); break; }
        if (!res.ok) throw new Error(`hello ${res.status}`);
        hello = true; setStatus('connected');
      }
      const res = await fetch(`${base(cfg)}/poll`, {signal: controller.signal, headers: headers(cfg)});
      if (res.status === 401) { setStatus('badcode'); break; }
      if (!res.ok) throw new Error(`poll ${res.status}`);
      setStatus('connected'); backoff = 1500;
      const {requests = []} = await res.json();
      for (const request of requests) handle(cfg, request);
    } catch (error) {
      if (!live.running || live.token !== token) break;
      hello = false; setStatus('searching');
      await sleep(backoff); backoff = Math.min(backoff * 2, 30000);
    }
  }
  if (live.token === token) { live.running = false; if (live.status !== 'badcode') setStatus('off'); }
}

export function start() {
  const cfg = ensureCode();
  if (!cfg.enabled) save({enabled: true});
  live.running = true; live.token++;
  setStatus('searching');
  loop(live.token);
}

export function stop() {
  save({enabled: false});
  live.running = false; live.token++;
  live.abort?.abort();
  for (const entry of [...live.pending]) entry.settle({ok: false, text: 'L’utilisateur a déconnecté Parcelles : rien n’a été enregistré.'});
  setStatus('off');
}

/** Au lancement de l'appli : reprend la connexion si elle était active sur cet appareil. */
export function resume() { if (load().enabled && !live.running) start(); }

function statusHtml() {
  const [title, text] = STATUS[live.status] || STATUS.off, on = live.running;
  return `<div class="mcp-status is-${e(live.status)}" id="mcp-status" role="status"><span class="mcp-dot" aria-hidden="true"></span><div><strong>${e(title)}</strong><small>${e(text)}</small></div>` +
    `<button type="button" class="button ${on ? 'secondary' : 'primary'}" data-mcp="${on ? 'stop' : 'start'}">${on ? 'Déconnecter' : 'Connecter'}</button></div>`;
}

function logHtml() {
  if (!live.log.length) return '<p class="muted">Aucun appel pour l’instant.</p>';
  const time = at => new Date(at).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit', second: '2-digit'});
  const label = {running: 'en cours', waiting: 'attend votre réponse', done: 'fait', failed: 'refusé ou impossible'};
  return `<ul class="mcp-log">${live.log.map(x => `<li class="is-${e(x.state)}"><span>${e(time(x.at))}</span><strong>${e(x.label)}</strong><small>${e(label[x.state] || '')}${x.detail ? ` · ${e(x.detail)}` : ''}</small></li>`).join('')}</ul>`;
}

function refreshStatus() { const box = document.getElementById('mcp-status'); if (box) box.outerHTML = statusHtml(); bindPage(); }
function refreshLog() { const box = document.getElementById('mcp-log'); if (box) box.innerHTML = logHtml(); }

function snippetsHtml(cfg) {
  const s = setupSnippets({code: cfg.code, port: cfg.port, path: cfg.path});
  return `<p><strong>Claude Code</strong> (terminal)</p><div class="mcp-copy"><pre id="mcp-cmd" tabindex="0">${e(s.claudeCode)}</pre><button type="button" class="small-button" data-mcp-copy="mcp-cmd">Copier</button></div>` +
    `<p><strong>Claude Desktop</strong> (Réglages › Développeur › Modifier la configuration ; chemin complet, sans « ~ »)</p><div class="mcp-copy"><pre id="mcp-json" tabindex="0">${e(s.desktopJson)}</pre><button type="button" class="small-button" data-mcp-copy="mcp-json">Copier</button></div>` +
    '<p class="muted">Autre assistant compatible MCP : commande <code>node</code>, argument le chemin du fichier, variable <code>PARCELLES_MCP_CODE</code> égale au code.</p>';
}

function bindPage() {
  const page = document.getElementById('mcp-page');
  if (!page) return;
  page.querySelectorAll('[data-mcp]').forEach(b => b.onclick = () => {
    if (b.dataset.mcp === 'start') start();
    else if (b.dataset.mcp === 'stop') stop();
    else if (b.dataset.mcp === 'new-code') {
      if (!confirm('Nouveau code d’appairage ? Il faudra recopier la commande dans votre assistant IA.')) return;
      const was = live.running; if (was) stop();
      save({code: newPairingCode()}); open();
      if (was) start();
    }
  });
  page.querySelectorAll('[data-mcp-copy]').forEach(b => b.onclick = () => ctx.copyText(document.getElementById(b.dataset.mcpCopy)?.textContent || ''));
  page.querySelectorAll('[data-mcp-option]').forEach(input => input.onchange = () => save({[input.dataset.mcpOption]: input.checked}));
  const path = page.querySelector('#mcp-path');
  if (path) path.oninput = () => { const cfg = save({path: path.value.trim() || DEFAULT_PATH}); page.querySelector('#mcp-snippets').innerHTML = snippetsHtml(cfg); bindPage(); };
  const port = page.querySelector('#mcp-port');
  if (port) port.onchange = () => {
    if (!validPort(port.value)) { port.value = String(load().port); return ctx.toast('Port entre 1024 et 65535.', 'error'); }
    const was = live.running; if (was) stop();
    const cfg = save({port: Number(port.value)}); page.querySelector('#mcp-snippets').innerHTML = snippetsHtml(cfg); bindPage();
    if (was) start();
  };
}

/** Page « Piloter avec une IA ». */
export async function open() {
  await loadSheet('mcp-bridge.css');
  const cfg = ensureCode(), here = globalThis.location?.href || '';
  const fileUrl = new URL(SERVER_FILE, here || 'https://berthillotthibault-spec.github.io/Parcelles/').href;
  const screens = Object.values(SCREENS).join(', ');
  ctx.modal('Piloter avec une IA', 'Votre assistant IA lit vos données, ouvre des écrans et vous propose des saisies.', `<div class="mcp-page" id="mcp-page">
  ${statusHtml()}
  <section class="mcp-section"><h3>Ce que l’IA peut faire</h3><ul class="mcp-can">
    <li><strong>Lire</strong> : parcelles, travaux, tâches, observations, stocks et pâturage, pour répondre à vos questions (« qu’est-ce qui est en retard ? »).</li>
    <li><strong>Montrer</strong> : ouvrir un écran (${e(screens)}), une fiche de parcelle, surligner des parcelles sur la carte.</li>
    <li><strong>Proposer</strong> : une observation, un mouvement de stock, une sortie du pré, des travaux à faire. Une fiche montre exactement ce qui sera écrit : rien n’est enregistré sans « Confirmer ».</li>
  </ul><p class="muted">Elle ne supprime rien, ne voit ni factures ni comptes, et ne fonctionne que si cet onglet est ouvert et connecté.</p></section>
  <section class="mcp-section"><h3>Installer (une fois)</h3><ol class="mcp-steps">
    <li><span>Installez <a href="https://nodejs.org/" target="_blank" rel="noopener">Node.js</a> 18 ou plus récent sur cet ordinateur.</span></li>
    <li><span><a href="${e(fileUrl)}" download="parcelles-mcp.mjs">Téléchargez le serveur MCP de Parcelles</a> (un seul fichier, sans installation). Où l’avez-vous enregistré ?</span>
      <label class="mcp-field"><span>Chemin du fichier</span><input id="mcp-path" value="${e(cfg.path)}" autocomplete="off" spellcheck="false"></label></li>
    <li><span>Ajoutez-le à votre assistant IA (le code d’appairage est déjà dedans) :</span><div id="mcp-snippets">${snippetsHtml(cfg)}</div></li>
    <li><span>Relancez l’assistant, puis touchez <strong>Connecter</strong> ci-dessus. Demandez par exemple : « Quels travaux sont en retard sur l’exploitation ? »</span></li>
  </ol></section>
  <section class="mcp-section"><h3>Code et options</h3>
    <p>Code d’appairage : <strong class="mcp-code">${e(cfg.code)}</strong> <button type="button" class="small-button" data-mcp="new-code">Nouveau code</button></p>
    <label class="mcp-check"><input type="checkbox" data-mcp-option="allowNavigation" ${cfg.allowNavigation ? 'checked' : ''}> L’IA peut changer l’écran affiché</label>
    <label class="mcp-check"><input type="checkbox" data-mcp-option="allowWrites" ${cfg.allowWrites ? 'checked' : ''}> L’IA peut proposer des saisies (toujours avec votre confirmation)</label>
    <label class="mcp-field mcp-port"><span>Port local</span><input id="mcp-port" type="number" min="1024" max="65535" value="${e(String(cfg.port))}"></label>
  </section>
  <section class="mcp-section"><h3>Derniers appels</h3><div id="mcp-log">${logHtml()}</div></section>
  <div class="notice info"><strong>Bon à savoir.</strong> Fonctionne sur ordinateur, dans Chrome ou Edge (Safari bloque la connexion locale ; sur iPhone, ce n’est pas possible). Vos données d’un autre navigateur ne sont pas les mêmes : avec une exploitation cloud, connectez-vous à votre compte. Ce que l’IA lit est transmis à votre assistant et à son fournisseur ; rien ne passe par les serveurs de Parcelles. Le code d’appairage empêche les autres sites d’utiliser le serveur.</div>
</div>`, '<button class="button secondary" data-action="close-modal">Fermer</button>', '', {helpKey: 'mcp'});
  bindPage();
}
