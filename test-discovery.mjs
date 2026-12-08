// Phase 3 : Découverte (discovery.js, discovery-ui.js) au premier lancement et depuis Réglages ou l'Aide.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {DISCOVERY_SLIDES, shouldShowDiscovery, stepTo, swipeDirection} from './discovery.js';
import {ART} from './help-art.js';

const read = file => fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');

test('diapositives : six, textes courts, infographie existante', () => {
  assert.equal(DISCOVERY_SLIDES.length, 6);
  assert.equal(new Set(DISCOVERY_SLIDES.map(s => s.id)).size, 6);
  for (const s of DISCOVERY_SLIDES) {
    assert.ok(ART[s.art], `${s.id} : infographie`);
    assert.ok(s.title.length <= 40, `${s.id} : titre court`);
    assert.ok(s.text.length <= 180, `${s.id} : texte court`);
  }
});

test('premier lancement seulement', () => {
  assert.equal(shouldShowDiscovery({}, {parcelCount: 0}), true);
  assert.equal(shouldShowDiscovery({discoverySeenAt: '2026-12-08T10:00:00Z'}), false);
  assert.equal(shouldShowDiscovery({onboardingComplete: true}), false);
  assert.equal(shouldShowDiscovery({}, {parcelCount: 3}), false);
  assert.equal(shouldShowDiscovery({}, {readOnly: true}), false);
  assert.equal(shouldShowDiscovery({}, {demo: true}), false);
  // app.js applique la même règle avant la configuration de l'exploitation.
  assert.match(read('app.js'), /function maybeOnboarding\(\)\{if\(state\(\)\.preferences\.onboardingComplete\|\|active\('parcelles'\)\.length\)return;if\(!state\(\)\.preferences\.discoverySeenAt&&!store\.isDemo&&!store\.tabReadOnly\)\{openDiscovery\(\{first:true,onDone:openOnboardingWelcome\}\)/);
});

test('navigation : bornes, balayage horizontal franc seulement', () => {
  assert.equal(stepTo(0, -1), 0);
  assert.equal(stepTo(5, 1), 5);
  assert.equal(stepTo(2, 1), 3);
  assert.equal(swipeDirection(-80, 10), -1);
  assert.equal(swipeDirection(80, 10), 1);
  assert.equal(swipeDirection(30, 0), 0, 'trop court');
  assert.equal(swipeDirection(-70, 90), 0, 'surtout vertical');
});

test('interface : présentation vue notée dès l’ouverture, mouvement réduit respecté, Réglages et Aide y mènent', () => {
  const ui = read('discovery-ui.js');
  assert.match(ui, /setPreferences\(\{discoverySeenAt: new Date\(\)\.toISOString\(\)\}\)/);
  assert.match(ui, /prefers-reduced-motion: reduce/);
  assert.match(read('help-center.css'), /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(read('app-refonte-reglages.js'), /action: 'open-discovery'/);
  assert.match(read('help-center-ui.js'), /data-action="open-discovery"/);
});
