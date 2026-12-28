// 10.44 : forum (forum.js) — mêmes contraintes que firestore.rules, contrôlées avant l'envoi.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {FORUM_CATEGORIES, FORUM_LIMITS, FORUM_COOLDOWN_S, cooldownLeft, CHARTER, CHARTER_VERSION, validateName, validatePost, topicDoc, replyDoc, reportDoc, categoryLabel, relativeTime, SUGGESTION_CATEGORY, SUGGESTION_STATUSES, statusLabel, voteCount, sortSuggestions} from './forum.js';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('pseudo : longueur, espaces, pas d’adresse e-mail', () => {
  assert.deepEqual(validateName('  Éleveur   de l’Ain '), {ok: true, value: 'Éleveur de l’Ain'});
  assert.equal(validateName('A').ok, false);
  assert.equal(validateName('x'.repeat(41)).ok, false);
  assert.equal(validateName('moi@exemple.fr').ok, false);
});

test('message : titre, corps, rubrique ; coordonnées signalées sans bloquer', () => {
  assert.equal(validatePost({title: 'Semis de colza', body: 'Vos dates ?', category: 'cultures'}).ok, true);
  const bad = validatePost({title: 'abc', body: '', category: 'autre'});
  assert.equal(bad.ok, false); assert.equal(bad.errors.length, 3);
  assert.equal(validatePost({body: 'Réponse courte'}, {reply: true}).ok, true);
  const phone = validatePost({title: 'Vends foin', body: 'Appelez le 06 12 34 56 78', category: 'divers'});
  assert.equal(phone.ok, true); assert.match(phone.warnings[0], /visibles par tous/);
  assert.equal(validatePost({body: 'a'.repeat(4001)}, {reply: true}).ok, false);
  assert.equal(validatePost({body: 'ok\u0000\u0007'}, {reply: true}).body, 'ok');
});

test('documents Firestore : champs exacts des règles, date serveur, compteur à zéro', () => {
  const now = {serverTimestamp: true};
  assert.deepEqual(Object.keys(topicDoc({title: 'T', body: 'B', category: 'cultures'}, {uid: 'u1', name: 'Moi', now})).sort(),
    ['authorName', 'authorUid', 'body', 'category', 'charter', 'createdAt', 'hidden', 'lastReplyAt', 'replyCount', 'title']);
  const t = topicDoc({title: 'T', body: 'B', category: 'cultures'}, {uid: 'u1', name: 'Moi', now});
  assert.equal(t.replyCount, 0); assert.equal(t.hidden, false); assert.equal(t.charter, CHARTER_VERSION); assert.equal(t.createdAt, now);
  assert.deepEqual(Object.keys(replyDoc({body: 'B'}, {uid: 'u1', name: 'Moi', now})).sort(), ['authorName', 'authorUid', 'body', 'createdAt', 'hidden']);
  assert.deepEqual(reportDoc({path: 'forum/abc123/replies/xyz', reason: ' Insulte '}, {uid: 'u2', now}), {path: 'forum/abc123/replies/xyz', reason: 'Insulte', reporterUid: 'u2', createdAt: now});
  assert.throws(() => reportDoc({path: '../workspaces/x', reason: 'r'}, {uid: 'u', now}), /introuvable/);
  assert.throws(() => reportDoc({path: 'forum/abc', reason: ''}, {uid: 'u', now}), /raison/);
});

test('mêmes rubriques, longueurs et champs que firestore.rules', () => {
  const cats = /function forumCategory\(c\) \{ return c in \[([^\]]+)\]/.exec(rules)[1].match(/'([a-z]+)'/g).map(s => s.slice(1, -1));
  assert.deepEqual(cats, [...FORUM_CATEGORIES.map(c => c.id), SUGGESTION_CATEGORY]);
  assert.match(rules, new RegExp(`forumText\\(request\\.resource\\.data\\.title, ${FORUM_LIMITS.title[0]}, ${FORUM_LIMITS.title[1]}\\)`));
  assert.match(rules, new RegExp(`forumText\\(request\\.resource\\.data\\.authorName, ${FORUM_LIMITS.name[0]}, ${FORUM_LIMITS.name[1]}\\)`));
  assert.match(rules, /forumText\(request\.resource\.data\.reason, 1, 500\)/);
  assert.match(rules, /request\.resource\.data\.charter == 1/);
  assert.match(rules, /match \/forumModerators\/\{uid\} \{\n\s+allow read: if signedIn\(\) && request\.auth\.uid == uid;\n\s+allow write: if false;/);
});

test('charte, libellés, dates relatives', () => {
  assert.ok(CHARTER.length >= 4 && CHARTER.some(l => /données personnelles/.test(l)));
  assert.equal(categoryLabel('elevage'), 'Élevage'); assert.equal(categoryLabel('x'), 'Divers');
  const now = new Date('2026-12-06T12:00:00Z');
  assert.equal(relativeTime(new Date('2026-12-06T11:59:30Z'), now), 'à l’instant');
  assert.equal(relativeTime(new Date('2026-12-06T11:15:00Z'), now), 'il y a 45 min');
  assert.equal(relativeTime({toDate: () => new Date('2026-12-06T09:00:00Z')}, now), 'il y a 3 h');
  assert.equal(relativeTime(null, now), '');
});

test('10.45.2 : « Changer de pseudo » rouvre le formulaire pré-rempli', async () => {
  const {readFileSync}=await import('node:fs');
  const src=readFileSync(new URL('./forum-ui.js',import.meta.url),'utf8');
  assert.match(src,/data-fo="rename">Changer de pseudo/);
  assert.match(src,/if \(what === 'rename'\) return renderCharter\(profile\?\.name \|\| ''\);/);
  assert.match(src,/value="\$\{current\}"/);
});

test('10.45.3 anti-spam : délai entre deux messages, aligné sur firestore.rules et posé dans le même lot',()=>{
  assert.equal(FORUM_COOLDOWN_S,30);
  assert.equal(cooldownLeft(0,1000),0);
  assert.equal(cooldownLeft(1000,1000),30);
  assert.equal(cooldownLeft(1000,21000),10);
  assert.equal(cooldownLeft(1000,31000),0);
  const rules=fs.readFileSync(new URL('./firestore.rules',import.meta.url),'utf8');
  assert.match(rules,new RegExp(`duration\\.value\\(${FORUM_COOLDOWN_S}, 's'\\)`));
  assert.equal((rules.match(/&& forumThrottled\(\)/g)||[]).length,5,'sujet, réponse, message au support, relance et signalement');
  const src=fs.readFileSync(new URL('./forum-ui.js',import.meta.url),'utf8');
  assert.match(src,/batch\.set\(db\(\)\.doc\(`forumThrottle\/\$\{user\(\)\.uid\}`\), \{lastPostAt: now\(\)\}\)/);
});

test('phase 3 : suggestions (rubrique, statuts alignés sur les règles, tri par soutiens)', () => {
  assert.equal(validatePost({title: 'Rappel la veille', body: 'Idée', category: SUGGESTION_CATEGORY}).ok, true);
  assert.equal(categoryLabel(SUGGESTION_CATEGORY), 'Suggestions');
  assert.ok(!FORUM_CATEGORIES.some(c => c.id === SUGGESTION_CATEGORY), 'pas dans les rubriques du forum');
  const statuses = /request\.resource\.data\.status in \[([^\]]+)\]\)\)/.exec(rules.slice(rules.indexOf('match /forum/{topicId}'),rules.indexOf('match /forumThrottle/')))[1].match(/'([a-z]+)'/g).map(x => x.slice(1, -1));
  assert.deepEqual(statuses, SUGGESTION_STATUSES.map(x => x.id));
  assert.equal(statusLabel('prevu'), 'Prévu');
  assert.equal(statusLabel(''), '');
  assert.equal(voteCount({}), 0);
  assert.equal(voteCount({votes: -2}), 0);
  const at = ms => ({toMillis: () => ms});
  const list = sortSuggestions([
    {id: 'a', votes: 2, lastReplyAt: at(1)}, {id: 'b', votes: 9, status: 'fait', lastReplyAt: at(5)},
    {id: 'c', lastReplyAt: at(9)}, {id: 'd', votes: 2, lastReplyAt: at(3)}, {id: 'e', votes: 5, status: 'prevu', lastReplyAt: at(0)}
  ]).map(t => t.id);
  assert.deepEqual(list, ['e', 'd', 'a', 'c', 'b']);
});
test('phase 3 : onglet Suggestions de Marchés, soutien et compteur dans le même lot', () => {
  const ui = fs.readFileSync(new URL('./forum-ui.js', import.meta.url), 'utf8');
  const markets = fs.readFileSync(new URL('./markets-ui.js', import.meta.url), 'utf8');
  assert.match(markets, /\['suggestions', 'Suggestions', 'Suggestions'\]/);
  assert.match(markets, /scope: 'suggestions'/);
  assert.match(ui, /batch\.set\(topicRef\.collection\('votes'\)\.doc\(user\(\)\.uid\)/);
  assert.match(ui, /batch\.update\(topicRef, \{votes: fs\(\)\.FieldValue\.increment/);
});
