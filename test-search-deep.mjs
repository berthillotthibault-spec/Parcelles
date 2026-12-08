import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DEEP_TARGETS, buildDeepIndex, parseGoto} from './search-deep.js';
import {matchCommands} from './spotlight.js';
import {REG_LAYERS} from './regulatory.js';
import {normalize} from './utils.js';

const read = file => fs.readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
const index = buildDeepIndex();
const first = query => matchCommands(query, index, {limit: 3})[0];

test('recherche partout : « cadastre » mène à l’interrupteur du cadastre', () => {
  const hit = first('cadastre');
  assert.equal(hit.label, 'Afficher le cadastre');
  assert.equal(hit.action, 'search-goto');
  assert.deepEqual(parseGoto(hit.goto), {kind: 'layer', value: '[data-ly="cadastre"]'});
});

test('recherche partout : couches, fonds et réglages trouvés par leurs mots courants', () => {
  assert.equal(first('natura').goto, 'layer:[data-reg="natura-sic"]');
  assert.equal(first('photo aerienne').goto, 'layer:[data-ly="base"][data-value="ign-photo"]');
  assert.equal(first('zones vulnerables').goto, 'layer:[data-reg="zv"]');
  assert.equal(first('cabine de nuit').goto, 'settings:affichage');
  assert.equal(first('gazole').goto, 'settings:carburant');
  assert.equal(first('cadstre').label, 'Afficher le cadastre', 'une faute tolérée');
});

test('chaque couche visée existe dans la feuille Couches', () => {
  const layers = read('map-layers-ui.js'), regIds = REG_LAYERS.map(l => l.id);
  for (const [, label, , goto] of DEEP_TARGETS) {
    const target = parseGoto(goto);
    assert.ok(target, `${label} : destination lisible`);
    if (target.kind !== 'layer') continue;
    const reg = /data-reg="([^"]+)"/.exec(target.value), ly = /data-ly="([^"]+)"/.exec(target.value), plan = /data-plan="([^"]+)"/.exec(target.value);
    if (reg) assert.ok(regIds.includes(reg[1]), `${label} : couche réglementaire ${reg[1]}`);
    else if (ly) assert.ok(layers.includes(`sw('${ly[1]}'`) || layers.includes(`data-ly="${ly[1]}"`) || layers.includes(`chip('${ly[1]}'`), `${label} : data-ly="${ly[1]}"`);
    else if (plan) assert.ok(layers.includes(`data-plan="${plan[1]}"`), `${label} : data-plan`);
    else assert.ok(layers.includes('class="ly-more"'), `${label} : ${target.value}`);
  }
});

test('chaque réglage visé fait apparaître une section des Paramètres', () => {
  const settings = normalize(read('settings-ui.js'));
  for (const [, label, , goto] of DEEP_TARGETS) {
    const target = parseGoto(goto);
    if (target.kind === 'settings') assert.ok(settings.includes(normalize(target.value)), `${label} : « ${target.value} »`);
  }
});

test('destinations inconnues refusées', () => {
  assert.equal(parseGoto(''), null);
  assert.equal(parseGoto('javascript:alert(1)'), null);
});
