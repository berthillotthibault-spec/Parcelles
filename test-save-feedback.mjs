import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {feedbackPlan, isSaveMessage, beepNotes, isToggleControl, SAVED_OVERLAY_MS} from './save-feedback.js';
import {haptic, HAPTIC_PATTERNS} from './motion.js';
import {normalizePersonalization} from './personalization.js';

test('messages d’enregistrement reconnus', () => {
  assert.equal(isSaveMessage('Observation enregistrée.'), true);
  assert.equal(isSaveMessage('Mise au pré enregistrée : 12 animaux'), true);
  assert.equal(isSaveMessage('Travail terminé.'), true);
  assert.equal(isSaveMessage('Mode plein soleil activé.'), false);
});

test('mode terrain : vibration, grande coche ; bip seulement si demandé', () => {
  const plan = feedbackPlan({type: 'success', message: 'Observation enregistrée.', fieldMode: true});
  assert.deepEqual([plan.haptic, plan.overlay, plan.beep], ['saved', true, null]);
  assert.equal(feedbackPlan({type: 'success', message: 'Observation enregistrée.', fieldMode: true, beep: true}).beep, 'saved');
  assert.equal(feedbackPlan({type: 'success', message: 'Observation enregistrée.', fieldMode: true, reducedMotion: true}).animate, false);
});

test('hors terrain : vibration sans coche ; plein champ : bip possible sans coche', () => {
  const plan = feedbackPlan({type: 'success', message: 'Travail enregistré.'});
  assert.deepEqual([plan.haptic, plan.overlay, plan.beep], ['saved', false, null]);
  const plein = feedbackPlan({type: 'success', message: 'Travail enregistré.', pleinChamp: true, beep: true});
  assert.deepEqual([plein.overlay, plein.beep], [false, 'saved']);
  assert.equal(feedbackPlan({type: 'success', message: 'Travail enregistré.', haptics: false}).haptic, null);
  assert.equal(feedbackPlan({type: 'success', message: 'Copié.'}).haptic, 'tick', '10.51.1 : un tic pour une confirmation sans enregistrement');
});

test('erreur : vibration longue en contexte terrain uniquement', () => {
  assert.equal(feedbackPlan({type: 'error', message: 'Échec', fieldMode: true}).haptic, 'error');
  assert.equal(feedbackPlan({type: 'error', message: 'Échec'}).haptic, 'error', '10.51.1 : une erreur vibre partout');
  assert.equal(feedbackPlan({type: 'error', message: 'Échec', haptics: false}).haptic, null);
  assert.equal(feedbackPlan({type: 'info', message: 'Chargement'}).haptic, null);
  assert.equal(beepNotes('error').length, 2);
  assert.equal(SAVED_OVERLAY_MS, 600);
});

test('motifs de vibration : 30 ms enregistré, 80-60-80 erreur, natif fort pour l’erreur', async () => {
  assert.equal(HAPTIC_PATTERNS.saved, 30);
  assert.deepEqual(HAPTIC_PATTERNS.error, [80, 60, 80]);
  const calls = [], nav = {vibrate: p => {calls.push(p); return true;}};
  assert.equal(await haptic('saved', {nav}), true); assert.equal(calls.at(-1), 30);
  const native = {capabilities: {haptics: true}, haptic: async style => {calls.push(style); return true;}};
  await haptic('error', {native, nav}); assert.equal(calls.at(-1), 'heavy');
});

test('réglage du bip : désactivé par défaut, exposé dans Personnaliser, branché sur toast()', () => {
  assert.equal(normalizePersonalization({}).saveBeep, false);
  assert.equal(normalizePersonalization({saveBeep: true}).saveBeep, true);
  assert.match(readFileSync(new URL('./personalization-ui.js', import.meta.url), 'utf8'), /name="saveBeep"/);
  assert.match(readFileSync(new URL('./app.js', import.meta.url), 'utf8'), /saveFeedback\(\)\.onToast\(message,type\)/);
});

test('sons d’interface : enregistré et erreur partout, tic doux à la bascule, désactivés par défaut', () => {
  assert.equal(normalizePersonalization({}).uiSounds, false);
  assert.equal(normalizePersonalization({uiSounds: true}).uiSounds, true);
  assert.equal(feedbackPlan({type: 'success', message: 'Travail enregistré.'}).beep, null);
  assert.equal(feedbackPlan({type: 'success', message: 'Travail enregistré.', sounds: true}).beep, 'saved');
  assert.equal(feedbackPlan({type: 'error', message: 'Échec', sounds: true}).beep, 'error');
  assert.equal(feedbackPlan({type: 'success', message: 'Copié.', sounds: true}).beep, null);
  const [tick] = beepNotes('toggle');
  assert.ok(tick.ms <= 40 && tick.gain < 0.25);
  assert.equal(isToggleControl({tagName: 'INPUT', type: 'checkbox'}), true);
  assert.equal(isToggleControl({tagName: 'INPUT', type: 'radio'}), true);
  assert.equal(isToggleControl({tagName: 'INPUT', type: 'text'}), false);
  assert.equal(isToggleControl({tagName: 'INPUT', type: 'checkbox', disabled: true}), false);
});

test('10.51.1 : vibration sur iPhone (interrupteur iOS 18), au toucher des contrôles d’action', async () => {
  const {iosHaptic, isIOS, IOS_TICKS} = await import('./motion.js');
  const {tapHaptic} = await import('./save-feedback.js');
  assert.equal(isIOS({userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)'}), true);
  assert.equal(isIOS({userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5}), true, 'iPad en mode bureau');
  assert.equal(isIOS({userAgent: 'Mozilla/5.0 (Linux; Android 14)'}), false);
  // Document minimal : un interrupteur caché, basculé une fois par tic, sans remonter jusqu'à l'application.
  const made = [];
  const el = tag => { const node = {tag, attrs: {}, style: {}, children: [], listeners: {}, clicks: 0, ownerDocument: doc, parentNode: null,
    setAttribute(k, v) { this.attrs[k] = v; }, append(c) { this.children.push(c); c.parentNode = this; },
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }, click() { this.clicks++; }}; made.push(node); return node; };
  const doc = {createElement: el, querySelector: () => null};
  doc.body = el('body');
  assert.equal(iosHaptic('tick', {doc}), true);
  const label = made.find(n => n.tag === 'label'), input = made.find(n => n.tag === 'input');
  assert.equal(input.type, 'checkbox'); assert.equal(input.attrs.switch, ''); assert.equal(label.attrs['aria-hidden'], 'true');
  assert.ok(['click', 'change', 'input'].every(t => label.listeners[t]?.length), 'événements arrêtés');
  assert.equal(label.parentNode, doc.body); assert.equal(label.clicks, 1);
  iosHaptic('error', {doc}); assert.equal(label.clicks, 2, 'premier tic tout de suite');
  await new Promise(r => setTimeout(r, 250)); assert.equal(label.clicks, 1 + IOS_TICKS.error);
  // Contrôles qui vibrent au toucher.
  const at = (match, extra = {}) => ({closest: sel => (match ? {disabled: false, getAttribute: () => null, classList: {contains: c => c === extra.cls}, ...extra} : null)});
  assert.equal(tapHaptic(at(true)), 'tick');
  assert.equal(tapHaptic(at(false)), null);
  assert.equal(tapHaptic(at(true, {disabled: true})), null);
  assert.equal(tapHaptic(at(true, {cls: 'danger'})), null, 'pas de tic qui encourage une suppression');
  assert.match(readFileSync(new URL('./app.js', import.meta.url), 'utf8'), /document\.addEventListener\('click',event=>\{try\{saveFeedback\(\)\.onTap\(event\);\}catch\{\}\},true\)/);
});
