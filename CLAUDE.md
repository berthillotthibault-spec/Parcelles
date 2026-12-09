<!-- claude-skills-manager:installed-skills -->
## Installed Claude Skills

Claude Code discovers and loads skills under `.claude/skills/` automatically — nothing here needs to be read for that to work. This table is kept up to date purely as a human-readable summary of what's installed and why.

| Skill | Detected via | Description |
|---|---|---|
| extension-value-audit | `**/.claude/learning/hook-health.jsonl, **/.claude/learning/task-skill-proposals.json, **/.claude/learning/skill-adoption.jsonl, **/.claude/learning/runs.jsonl` | Give an honest, evidence-based verdict on whether the "Claude Skills Manager" VS Code extension (claude-skill-deployer) is actually delivering real value in THIS project — not a usage-count report of individual skills (see skill-usage-insights for that), but a judgment of the extension's own core mechanisms (adaptive skill suggestions/confidence scoring, task-focus, budget/cost gating, MCP-Force security mode, cross-agent sync, hooks pipeline) against real .claude/learning/ telemetry and the agent's own actual session experience. Use when asked "is this extension helping", "give feedback on Claude Skills Manager", "extension ROI", "does the extension actually do anything", "audit the extension's value", or similar. Produces a blunt, numbers-grounded report — not marketing copy. |
| file-style-conventions | `**/*` | Apply two lightweight file-hygiene conventions when writing or editing files - no emoji characters outside Markdown (.md) files, and YAML files (.yml/.yaml) end with exactly one trailing newline. Use whenever creating or editing non-Markdown files that might contain emoji, or any .yml/.yaml file. |
| github-actions-ci | `**/.github/workflows/*.yml, **/.github/workflows/*.yaml, **/.github/**/*.md, **/test/**, **/src/**, **/*.test.ts, **/*.test.js` | Debug GitHub Actions pipeline failures and reproduce CI stages locally. Use when asked to debug CI, fix a failing workflow, reproduce a job with act, or run a pre-flight check before pushing. |
| pdf | `**/pdf/**/*.pdf, **/reports/**/*.pdf, **/pdf*.py, **/pdf*.ts, **/pdf*.js, **/generate*pdf*, **/*pdf*generator*` | Use this skill whenever the user wants to do anything with PDF files. This includes reading or extracting text/tables from PDFs, combining or merging multiple PDFs into one, splitting PDFs apart, rotating pages, adding watermarks, creating new PDFs, filling PDF forms, encrypting/decrypting PDFs, extracting images, and OCR on scanned PDFs to make them searchable. If the user mentions a .pdf file or asks to produce one, use this skill. |
| self-learning | `**/*` | Maintain a project-local self-learning base of task/command outcomes — record successes and failures with timestamps, durations, and fixes; generate a patterns report (pass rates, recurring errors, known fixes); and surface a learned hint before retrying something that failed before. Use at the start of a session to check learned hints, after running a non-trivial command/skill to record the outcome, when asked "what failed before" or "what did we learn", or to record a manual decision/learning. |
| skill-creator | `**/*` | Create new skills, modify and improve existing skills, and measure skill performance. Use when users want to create a skill from scratch, edit, or optimize an existing skill, run evals to test a skill, benchmark skill performance with variance analysis, or optimize a skill's description for better triggering accuracy. |
| skill-feedback-adaptation | `**/.claude/learning/skill-feedback.jsonl, **/.claude/learning/task-skill-proposals.json, **/.claude/learning/**` | AUTO-START on new agent session/window (injected by profile-init-watch for Claude, Cursor, Kiro, Copilot) and on new tasks — analyze the prompt and repo, write task-skill-proposals.json, then read top proposed skills before other work. Also register user disagreement into skill-feedback.jsonl when the user says no, not, wrong, stop, or disagrees with agent output. |
| skill-official-updater | `**/*` | At the start of a new session, do a cheap check for new or updated official Anthropic skills (github.com/anthropics/skills) and automatically add or update them in skills_library/ (no user prompt). Also use on explicit request ("check for official skill updates", "sync official skills"). |
| skill-usage-insights | `**/.claude/learning/runs.jsonl, **/.claude/skills/**` | Analyze recorded skill usage in this project (.claude/learning/runs.jsonl, written by self-learning) and the skills installed in .claude/skills/ to produce a usage and KPI report - which skills are actively used and reliable, which are failing, and which are unused or low-value, with recommendations on what to add or remove. Use when asked for "skill usage stats", "skill KPIs", "which skills should we add or remove", or "are our installed skills still useful". |

<!-- /claude-skills-manager:installed-skills -->

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Parcelles is an offline-first PWA for farm management (parcels, field work/interventions, grazing, equipment, public works, harvest, satellite, weather). The UI, comments, docs and commit messages are in **French**; keep that convention. It is published as-is to GitHub Pages (`https://berthillotthibault-spec.github.io/Parcelles/`). There is no bundler and no framework: plain ES modules loaded directly by the browser. `node_modules/` (Playwright, http-server) is dev-only and git-ignored; never add a runtime dependency.

## Repository layout: flat publication, legacy leftovers

The repo **is** the deployed site: every served file lives at the root (no `js/`, `css/`, `icons/` folders). Dev-only files (`tools/`, `test-*.mjs`, `package.json`, `.github/`) are harmless when published.

- Never commit real farm data: everything in the repo is public. The SHP/ZIP tests use the anonymized `fixtures/parcelles-fictives.*`, generated by `tools/make-fixture.mjs` from a real export kept outside the repo; `test-static.mjs` fails if a `.shp`, `.dbf`, `.zip`, spreadsheet or other non-site extension appears at the root or outside that fixture. The old `SOURCE_*` snapshots, `build-flat.mjs`, `preflight.mjs`, `import-all.html` and `module-smoke.html` were removed (still in git history).
- `Parcelles v3.dc.html` + `support.js` are the design-handoff prototype, not the app. `AUDIT_MAQUETTE.md` tracks conformity to it; `BUGS.md` the last bug hunt.
- `DEPLOYMENT.md`, `CLOUD_SETUP.md`, `TEST_PLAN.md` describe the old tree (for example `firebase/` paths). The rules files sit at the root: `firestore.rules`, `storage.rules`, `firebase.json`.
- Mixed CRLF/LF line endings in `app.js`, `index.html`, `map.js`… Never reformat a whole file: make exact, targeted replacements and keep the surrounding line ending. `app.js` has very long lines; locate code with grep, not line numbers.

## Commands

Node is installed per-user in `~/.local/node/bin` (not on the default PATH): `export PATH=~/.local/node/bin:$PATH`.

```bash
npm test                      # node --check on every served .js, then the test-*.mjs LISTED in package.json (add new test files there)
node --test test-motion.mjs   # one file
node --test --test-name-pattern="<name>" test-home-priorities.mjs   # one test
npm run serve                 # http-server on :8080 with no-store caching
npm run lint                  # eslint, plafond --max-warnings 239 : ne pas ajouter d'avertissements
npm run typecheck             # tsc --noEmit sur jsconfig.json (JS vérifié, pas de TypeScript)
npm run release               # tools/release.mjs (aide à la publication)
npm run offline-check         # vérifie la liste CORE du service worker
npm run perf | npm run a11y   # budget de performance / axe-core
npm run visual                # Playwright tests-visual/ ; visual:update pour régénérer les captures
npm run audit                 # Playwright audit of the mockup (needs the server), screenshots in audit/apres/
npm run parcours              # Playwright end-to-end billing + messages journey (tests-visual/parcours-complet.spec.mjs), PORT_VISUEL to change the port
```

`tools/audit-maquette.mjs <url> <outdir> --seed` seeds a blank browser profile (never the user's data). The « veille » relay (`PARCELLES_VEILLE_ENDPOINT`) answers 403 to any origin other than GitHub Pages: in local or Playwright tests, route its requests through node with an `origin: https://berthillotthibault-spec.github.io` header. A Leaflet popup whose DOM is changed in place must be built from an element (`popup.setContent(el)`), then `popup.update()` to resize and re-pan; with string content `update()` rewrites the original HTML.

GitHub Pages serves the site under `/Parcelles/`: a `robots.txt` there is ignored by crawlers (only the domain root counts), so the repo ships `sitemap.xml` only; `404.html` must use absolute `/Parcelles/...` paths. The forum anti-spam (`forumThrottle/{uid}`, 30 s) is enforced by `firestore.rules` and written in the same batch by `forum-ui.js`: deploy the rules together with the client, or posting fails. `og-image.png` is regenerated by `node tools/make-og-image.mjs`.

Multi-select (10.50): any list row with `data-select="<kind>"` (+ `data-select-id` if the id is not in `data-id`) becomes long-press selectable; kinds and their bar actions live in `selection.js` (`SELECT_KINDS`). Only `selection-hold.js` is loaded at startup. `partage.html` reads `publicShares/{id}` anonymously through the Firestore REST API: deploy `firestore.rules` with it.

Help center (10.51, phase 3): `help-center.js` (guides, search, support form rules) + `help-center-ui.js` (lazy) + `help-art.js` (inline SVG infographics, token colours, no `<marker>` ids) + `help-center.css` (lazy sheet: selectors must start with `.hc`/`.dc`, no `@keyframes`, use `el.animate`). Guide screenshots `aide-*.jpg` sit at the root, outside `CORE`, regenerated by `node tools/make-help-captures.mjs`. `discovery-ui.js` runs at first launch before the farm setup (`preferences.discoverySeenAt`). Support messages go to Firestore `supportMessages` (same 30 s `forumThrottle` batch as the forum); Marchés › Suggestions = forum category `suggestions` with `votes/{uid}` + counter in one batch: deploy `firestore.rules` with the client. In lazy CSS, an element with `display:grid|flex` ignores `hidden`: add `[hidden]{display:none}`.

Haptics (10.51.1): always call `haptic()` from `motion.js`, never `navigator.vibrate` (absent on iPhone; `haptic()` falls back to toggling a hidden `<input type="checkbox" switch>`, iOS 18+, one tick, only inside a user gesture). Tap ticks are chosen by `TAP_HAPTIC_SELECTOR` in `save-feedback.js`; preference `nativeHaptics`. Leaflet popups take theme colours from `style-epure.css` (Leaflet's white default broke dark themes).

Sign-in (10.53): logic lives in `sync-auth.js` + `account-auth-ui.js` (lazy, outside the startup budget; keep `sync.js` lean). Passkeys = `passkeys.js` + Cloudflare Worker `tools/worker-passkeys.example.js` (setup and current state in `PASSKEYS_SETUP.md`; redeploy after changing it). Firebase enforces the password policy server-side: the client rules in `sync-auth.js` (`PASSWORD_RULES`, `SPECIAL_CHARACTERS` = Firebase's exact list, no `-`) must stay identical. WebAuthn calls need the user gesture on Safari: fetch options before the click. The common form validation empties `.form-error` on input, and `.form-error:empty` hides it: set its text when showing it.

ETA client requests (10.55, phase 7): `client-requests.js` (pure, shared with the public page) + `client-requests-ui.js` (lazy, with lazy sheet `client-requests.css`, classes `cr-*`) + `demande.html`/`demande.js` (public page, writes through the Firestore REST API without an account). Firestore: `clientLinks/{token}` (token kept on the client entity as `requestLink`) and `workspaces/{id}/clientRequests/{id}`; an anonymous request must be committed in the same batch as `lastRequestAt` on the link (20 s throttle): deploy `firestore.rules` with the client. The real-time listener only starts when a client has an active link (`watchClientRequests` in `app.js`). `tools/test-rules.mjs` replays the page's exact REST batch against the emulator. Push when the app is closed: the passkeys Worker (`/push/subscribe|unsubscribe|notify`, VAPID secret `VAPID_PRIVATE_JWK`, public key `PARCELLES_PUSH_PUBLIC_KEY` in `config.js`, `push` handler in `sw.js`); redeploy the Worker after changing `tools/worker-passkeys.example.js`. Farmer side: « Mes prestataires » (`preferences.providerLinks`), prefill through `demande.html#token&lieu=…&ha=…&lat=…&lng=…`. Never `window.open(url,'_blank','noopener')` with a fallback: it always returns null.

Service-worker caching makes stale files likely in a normal browser: use a private window or `Plus › Mes données › Diagnostic` (Mise à jour / Nettoyer cache).

## Architecture

- **Entry point**: `index.html` loads vendored globals (`leaflet.min.js`, `xlsx.full.min.js`, `shp.min.js`; see `VENDOR-README.md`, don't upgrade them), then `config.js`, then `app.js` as a module. `app.js` (~365 KB) is the orchestrator: it imports nearly every module, owns screen rendering and navigation (Aujourd'hui / Carte / Parcelles / Travaux / Plus) and wires the feature UIs. Feature pairs follow a `foo.js` (pure logic) + `foo-ui.js` (`createFooUI(...)` factory) pattern, for example `grazing`, `yield`, `satellite`, `public-works`, `harvest`, `farm`.
- **State**: `state.js` exports `emptyState()`, `migrateData()` and `Store`. The whole app state is a single object persisted in IndexedDB via `storage.js`, keyed per workspace (`state` for local, `state:workspace:<id>` for cloud farms). Writes are serialized through `Store.enqueueWrite`, and every mutation is logged and queued for sync. Only one tab writes: `tab-coordinator.js` takes the `parcelles-writer` Web Lock (other tabs go read-only via `store.setTabReadOnly`, with a « Utiliser ici » banner) and broadcasts each persist on `BroadcastChannel('parcelles-state')` so other tabs call `store.reloadFromStorage()`. `persist()` also writes through `storage.setIfCurrent`, which refuses the write if another tab saved since (`StaleStateError`; `_mutate` reloads and replays once). Entities carry `id`, `createdAt`, `updatedAt`, `version`, `source` and `sourceId`. `state()` in `app.js` returns `store.view()`: one clone shared by every reader until the state object, `metadata.revision` or `metadata.updatedAt` changes (and at most for the current task). Never mutate what `state()` returns (copy first); set `globalThis.__PARCELLES_FREEZE_VIEWS=true` to deep-freeze it and catch offenders. A Store method that changes `this.state` in place without bumping the revision must call `invalidateView()`.
- **Data format version**: `APP_VERSION` in `utils.js` is the schema version. Changing the stored shape requires bumping it and adding a step in `migrateData()`, which must stay forward-compatible with old backups.
- **Sync** (`sync.js`): optional Firebase (compat SDK loaded from gstatic at runtime) using the public config in `config.js`. Firestore rejects nested arrays, so payloads go through `encodeCloudPayload` (nested arrays such as GeoJSON coordinates are JSON-stringified under a tag, with `payloadEncoding:'nested-arrays-v1'`). Field names must be Firestore-compatible. When local and remote both changed, sync creates conflicts (`syncConflicts`) instead of overwriting. Roles (`owner` / `editor` / `viewer`) are enforced in the UI by `permissions.js`, but the real security boundary is `firestore.rules` / `storage.rules`.
- **External services**: the satellite feature calls a Cloudflare Worker (`PARCELLES_SATELLITE_ENDPOINT` in `config.js`), and the remote assistant (`remote-ai.js`) calls a user-configured HTTPS endpoint. Its write actions (`create_work`, `create_task`, …) always require user confirmation. Never put private API keys in any served file.
- **UI pattern**: screens are HTML template strings built in `render*` / `open*Form` functions; one delegated click handler in `app.js` dispatches on `data-action` / `data-id`. Use `modal(title, description, body, footer, size)`, `toast(message, type, {label, run}, {persist})`, `store.upsert(type, entity, {label})` (merges into the existing entity). Forms use `bindChipChoices` for single-choice chips and an inline `.form-error` instead of `alert`/`reportValidity`.
- **Dates of work**: `workDate()` returns the due date (`plannedDate||date`) for pending work and the completion date (`date`) for closed work; `finish-work` keeps the due date in `plannedDate`. Campaigns use the `2026/27` format (`campaignFor()`).
- **Map**: `map.js` (`ParcelMap`, Leaflet) and `rpg.js` (PAC/RPG parcel layer).
- **Imports**: `import-export.js`, with `shapefile-fallback.js` and `zip-lite.js` as internal fallbacks when `shp.min.js` is unavailable.
- **Visual styles**: `preferences.visualStyle` is `terroir` (default), `champ` (Plein champ, always dark) or `epure` (10.48, 60/30/10 + Apple principles). Épuré keeps Terroir layouts: `<html data-style="terroir" data-look="epure">`, so JS that tests `dataset.style==='champ'` needs no change; its tokens live at the end of `tokens.css`, its rules in `style-epure.css` (layer overrides), and per-app `--accent` is never redefined. Capture all styles with `node tools/captures-refonte.mjs --out <dir> --styles epure,epure-sombre` (add `CAPTURE_PROBE=<module>` to run a probe, e.g. CVDS `qualityProbe`, on each screen).
- **CSS**: the stylesheets load in a fixed order, with `design-v3.css` last. It is the current visual layer (Instrument Sans/Serif, cream background) and overrides the earlier sheets without changing logic.

## Releasing a change (cache busting)

The app is cached aggressively by `sw.js`, so every release must:

1. Bump the build to the same value in three places: `BUILD` in `sw.js`, `<meta name="parcelles-build">` in `index.html` and `BUILD_ID` in `utils.js` (`test-static.mjs` checks this). `runtime.js` registers `sw.js?build=<BUILD_ID>`.
2. Add any new served file to the `CORE` list in `sw.js` (and to `REQUIRED_ASSETS` in `runtime.js` if `app.js` imports it). When the static import graph of `app.js` changes, run `node tools/modulepreload.mjs --write` to refresh the `modulepreload` block of `index.html` (`test-budget.mjs` checks it). Installation fails if a listed file is missing, and an unlisted file won't work offline.
3. Bump the `?v=` query string on `design-v3.css` in `index.html` when that file changes.
4. Add an entry to `CHANGELOG.md` (in French). `MISE_A_JOUR.md` holds the user-facing update instructions.

The user publishes by uploading files directly to `main` on GitHub. Several commits are "Add files via upload", so expect whole-file replacements in the history.
