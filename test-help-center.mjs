// Phase 3 : centre d'aide (help-center.js, help-art.js, help-center-ui.js) et messages au support.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {HELP_CATEGORIES, GUIDES, CAPTURES, searchHelp, guideById, fold, SUPPORT_TOPICS, SUPPORT_LIMITS, validateSupport, supportDoc} from './help-center.js';
import {ART, art} from './help-art.js';
import {FAQ} from './help.js';

const read = file => fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
const actions = new Set([...fs.readdirSync(new URL('.', import.meta.url)).filter(f => /-actions\.js$/.test(f))
  .flatMap(f => [...read(f).matchAll(/^\s+(?:async )?'([a-z-]+)'\(/gm)].map(m => m[1]))]);

test('guides : identifiants uniques, thème connu, 3 étapes, action existante, illustration présente', () => {
  assert.equal(new Set(GUIDES.map(g => g.id)).size, GUIDES.length);
  for (const g of GUIDES) {
    assert.ok(HELP_CATEGORIES.some(c => c.id === g.cat), `${g.id} : thème`);
    assert.equal(g.steps.length, 3, `${g.id} : 3 étapes`);
    assert.ok(g.title && g.summary && g.keywords, `${g.id} : textes`);
    if (g.action) assert.ok(actions.has(g.action[1]), `${g.id} : action ${g.action[1]} sans gestionnaire`);
    if (g.art) assert.ok(ART[g.art], `${g.id} : infographie ${g.art}`);
    assert.ok(g.art || g.capture, `${g.id} : ni capture ni infographie`);
  }
  for (const c of HELP_CATEGORIES) assert.ok(GUIDES.some(g => g.cat === c.id), `${c.id} : thème vide`);
  assert.equal(guideById('saisie').title, 'Saisir un travail');
  assert.equal(guideById('inconnu'), null);
});

test('captures : fichiers JPEG servis, petits, cités par les guides, hors CORE (chargés à la demande)', () => {
  const sw = read('sw.js');
  assert.ok(CAPTURES.length >= 8);
  for (const file of CAPTURES) {
    assert.match(file, /^aide-[a-z-]+\.jpg$/);
    const size = fs.statSync(new URL(`./${file}`, import.meta.url)).size;
    assert.ok(size > 10_000 && size < 160_000, `${file} : ${size} octets`);
    assert.ok(!sw.includes(`'./${file}'`), `${file} : pas dans CORE (poids du hors connexion)`);
  }
});

test('recherche : sans accents, tous les mots, guides et FAQ', () => {
  assert.equal(fold('Réseau  Été'), 'reseau  ete');
  const all = searchHelp('');
  assert.equal(all.guides.length, GUIDES.length);
  assert.equal(all.faq.length, FAQ.length);
  assert.ok(searchHelp('reseau').guides.some(g => g.id === 'hors-ligne'));
  assert.ok(searchHelp('SAUVEGARDE téléphone').guides.some(g => g.id === 'sauvegarde'));
  assert.ok(searchHelp('changer de téléphone').faq.length >= 1, 'racine : changer → change');
  assert.ok(searchHelp('comment importer mes parcelles').guides.some(g => g.id === 'parcelles'), 'mots vides ignorés');
  assert.deepEqual(searchHelp('xylophone quantique').guides, []);
  assert.equal(searchHelp('a').guides.length, GUIDES.length, 'une lettre : pas de filtre');
});

test('infographies : SVG accessible, jetons de couleur, aucune couleur de texte codée en dur', () => {
  for (const id of Object.keys(ART)) {
    const svg = art(id);
    assert.match(svg, /^<svg class="hc-art" viewBox="[^"]+" role="img" aria-label="[^"<]{10,}"/, id);
    assert.ok(!/<script|on[a-z]+=/i.test(svg), `${id} : pas de script`);
    assert.ok(!/fill="#(?:000|fff)/i.test(svg.replace(/fill="#fff" opacity/g, '')), `${id} : texte par jetons`);
  }
  assert.equal(art('inconnu'), '');
});

test('support : formulaire contrôlé comme firestore.rules, document exact', () => {
  const rules = read('firestore.rules');
  const topics = /request\.resource\.data\.topic in \[([^\]]+)\]/.exec(rules)[1].match(/'([a-z]+)'/g).map(s => s.slice(1, -1));
  assert.deepEqual(topics, SUPPORT_TOPICS.map(t => t.id));
  assert.match(rules, new RegExp(`forumText\\(request\\.resource\\.data\\.body, ${SUPPORT_LIMITS.body[0]}, ${SUPPORT_LIMITS.body[1]}\\)`));
  assert.equal(validateSupport({topic: 'question', body: 'court'}).ok, false);
  assert.equal(validateSupport({topic: 'pub', body: 'Un message assez long'}).ok, false);
  assert.equal(validateSupport({topic: 'question', body: 'Un message assez long', contactEmail: 'pas-une-adresse'}).ok, false);
  const ok = validateSupport({topic: 'probleme', body: '  La carte ne charge plus.\r\n', contactEmail: ''});
  assert.equal(ok.ok, true);
  assert.equal(ok.value.body, 'La carte ne charge plus.');
  const now = {server: true};
  assert.deepEqual(supportDoc(ok.value, {uid: 'u1', now, appVersion: 'v', device: ''}), {uid: 'u1', topic: 'probleme', body: 'La carte ne charge plus.', appVersion: 'v', createdAt: now, status: 'nouveau'});
  const full = supportDoc({...ok.value, contactEmail: 'a@b.fr'}, {uid: 'u1', now, appVersion: 'x'.repeat(60), device: 'y'.repeat(300)});
  assert.equal(full.appVersion.length, 40);
  assert.equal(full.device.length, 200);
  assert.equal(full.contactEmail, 'a@b.fr');
  const keys = /supportMessages[^]*?hasOnly\(\[([^\]]+)\]/.exec(rules)[1].match(/'(\w+)'/g).map(s => s.slice(1, -1));
  for (const k of Object.keys(full)) assert.ok(keys.includes(k), `${k} admis par les règles`);
});

test('interface : bulles Communauté et Support, envoi avec le délai anti-spam, rien d’injecté sans échappement', () => {
  const ui = read('help-center-ui.js');
  assert.match(ui, /class="hc-bubble" data-action="open-forum"/);
  assert.match(ui, /class="hc-bubble is-support" data-hc="support"/);
  assert.match(ui, /batch\.set\(db\(\)\.doc\(`forumThrottle\/\$\{user\(\)\.uid\}`\), \{lastPostAt: now\}\)/);
  assert.ok(!/innerHTML = (?!String\(html`|String\(content\))/.test(ui), 'innerHTML seulement par safe-html');
  assert.match(read('app.js'), /lazy\.onLoad\('helpCenter',m=>helpCenterUI=m\.createHelpCenterUI\(/);
  assert.match(read('app-refonte-reglages.js'), /action: 'open-support'/);
});
