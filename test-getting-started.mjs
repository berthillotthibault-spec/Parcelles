import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gettingStartedSteps, gettingStartedProgress, isEmptyFarm, shouldShowGettingStarted} from './getting-started.js';
import {emptyState} from './state.js';

test('ferme vide : trois étapes, la carte PAC d’abord, le reste attend', () => {
  const data = emptyState(), steps = gettingStartedSteps(data);
  assert.deepEqual(steps.map(s => s.id), ['parcels', 'work', 'activities']);
  assert.equal(steps[0].action, 'rpg-onboarding', 'le chemin le plus court vers ses parcelles');
  assert.equal(gettingStartedProgress(steps).done, 0);
  assert.equal(shouldShowGettingStarted(data), true);
  for (const s of steps) assert.match(s.action, /^[a-z-]+$/);
});

test('activités choisies : cochées dans la liste, même si tout est affiché', () => {
  const data = emptyState(), done = () => gettingStartedSteps(data).find(s => s.id === 'activities').done;
  assert.equal(done(), false);
  data.preferences.activitiesChosenAt = Date.now();
  assert.equal(done(), true);
  data.preferences.activitiesChosenAt = null; data.preferences.activeModules = ['crops'];
  assert.equal(done(), true);
});

test('les trois premières étapes passées, la suite arrive (sans redemander les activités)', () => {
  const data = emptyState(); data.parcelles = [{id: 'p1'}];
  assert.deepEqual(gettingStartedSteps(data).map(s => s.id), ['parcels', 'work', 'activities'], 'il manque encore un travail');
  data.interventions = [{id: 'w1'}];
  assert.deepEqual(gettingStartedSteps(data).map(s => s.id), ['parcels', 'work', 'grazing', 'install', 'backup', 'team']);
});

test('ferme vide : ni parcelle, ni travail, ni animal, ni client ; la corbeille ne compte pas', () => {
  const data = emptyState();
  assert.equal(isEmptyFarm(data), true);
  data.parcelles = [{id: 'p1', deletedAt: 1}];
  assert.equal(isEmptyFarm(data), true);
  for (const type of ['parcelles', 'interventions', 'tasks', 'animals', 'clients', 'materiels', 'chantiers', 'points'])
    assert.equal(isEmptyFarm({...emptyState(), [type]: [{id: 'x'}]}), false, type);
});

test('les étapes sont vérifiées d’après les données, sans compter la corbeille', () => {
  const data = emptyState();
  data.parcelles = [{id: 'p1'}]; data.interventions = [{id: 'w1', deletedAt: 1}];
  assert.equal(gettingStartedSteps(data).find(s => s.id === 'work').done, false);
  data.interventions.push({id: 'w2'});
  data.grazingSessions = [{id: 'g1'}]; data.metadata.lastExternalBackupAt = Date.now();
  data.preferences.teamInvitedAt = Date.now();
  const steps = gettingStartedSteps(data, {installed: false}), done = Object.fromEntries(steps.map(s => [s.id, s.done]));
  assert.deepEqual(done, {parcels: true, work: true, grazing: true, install: false, backup: true, team: true});
  assert.deepEqual(gettingStartedProgress(steps), {done: 5, total: 6, percent: 83, complete: false});
});

test('l’étape élevage (et équipe) ne s’affiche que si le module est actif', () => {
  const data = emptyState(); data.preferences.activeModules = ['crops'];
  data.parcelles = [{id: 'p1'}]; data.interventions = [{id: 'w1'}];
  assert.deepEqual(gettingStartedSteps(data).map(s => s.id), ['parcels', 'work', 'install', 'backup']);
  data.preferences.activeModules = ['livestock'];
  assert.ok(gettingStartedSteps(data).some(s => s.id === 'grazing'));
});

test('la carte disparaît une fois terminée ou masquée', () => {
  const data = emptyState(); data.preferences.activeModules = ['crops'];
  data.parcelles = [{id: 'p'}]; data.interventions = [{id: 'w'}]; data.metadata.lastExternalBackupAt = 1;
  assert.equal(shouldShowGettingStarted(data, gettingStartedSteps(data, {installed: true})), false);
  assert.equal(shouldShowGettingStarted(data, gettingStartedSteps(data, {installed: false})), true);
  data.preferences.gettingStartedHidden = true;
  assert.equal(shouldShowGettingStarted(data), false);
  assert.equal(gettingStartedProgress([]).complete, true);
});
