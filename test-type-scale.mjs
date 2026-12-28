// Six tailles de texte, 15 px au moins pour tout ce qui se lit (10.66.0). 13 px : étiquettes seulement (pastilles,
// compteurs, surtitres en capitales, barre du bas, axes, repères de carte, planning d'équipe). Une taille hors de
// l'échelle, ou une phrase à 13 px, fait échouer le test : agrandir le texte, ne pas allonger la liste.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const SCALE = new Set(['13px', '15px', '17px', '20px', '28px', '34px', 'inherit', '0']);
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const sheets = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.css') && f !== 'leaflet.min.css').sort();
// Dessin et non texte : la flèche de marche du prélèvement de sol.
const DRAWING = /\.soil-guide-arrow$/;
const LABEL = new RegExp(['badge', 'tag\\b', 'pill\\b', 'count\\b', 'count-label', 'counter\\b', 'eyebrow', 'kicker', 'axis', 'legend\\b.*small', 'leaflet', 'parcel-label', 'map-label',
  'nav-item', 'nav-plus', 'sidebar-app', 'sidebar-sync', 'network-label', 'brand small', 'brand-copy small', 'build', '-dot\\b', '-pin\\b', 'unit\\b', 'ilot', 'avatar', 'weekdays', 'daylabel',
  'hourlabel', 'colhead', 'eq-(time|card|now|state)', 'tp-day-cell', 'gantt', 'treasury-chart', 'home-plan-mark', 'date-block small', 'row-surface small', 'herd-badge', 'group-label',
  'ws-fc', 'week-band', 'frise-date', 'satellite-timeline label', 'ndvi-scale', 'silo span', 'line-no', 'row-type', 'sales-type', 'level\\b', '-state\\b', 'team-status', 'mk-status', 'flag\\b',
  'thead th', 'search-result-group h3', 'pr-corr', 'json', 'diagnostic-pre', 'rp-months', 'gr-h\\b', '::after'].join('|'));

const clean = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
/** Tailles écrites dans une règle : font-size, ou la taille d'un raccourci font (avant l'interligne). */
function sizesOf(body) {
  const out = [];
  for (const [, prop, value] of body.matchAll(/(?:^|;|\s)(font-size|font)\s*:\s*([^;!]+)/g)) {
    if (prop === 'font-size') { out.push(value.trim()); continue; }
    const size = /(?:^|\s)((?:\d*\.?\d+(?:px|rem|em|%)|clamp\([^)]*\)|min\([^)]*\)|var\(--fs-[\w-]+\)))(?=\s*\/|\s)/.exec(value);
    if (size) out.push(size[1]);
  }
  return out;
}
const rules = sheets.flatMap(file => [...clean(read(file)).matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(m => ({file, selector: m[1].trim().replace(/\s+/g, ' '), body: m[2]})));

test('échelle : chaque jeton de taille est l’une des six', () => {
  const tokens = [...clean(read('tokens.css')).matchAll(/(--fs-[\w-]+)\s*:\s*([^;}]+)/g)];
  assert.ok(tokens.length >= 7);
  for (const [, name, value] of tokens) assert.ok(SCALE.has(value.trim()), `${name}: ${value}`);
});

test('échelle : aucune autre taille dans les feuilles servies', () => {
  const wrong = rules.flatMap(r => DRAWING.test(r.selector) ? [] : sizesOf(r.body).filter(v => !SCALE.has(v) && !/^var\(--fs-[\w-]+\)$/.test(v)).map(v => `${r.file} : ${r.selector.slice(-80)} → ${v}`));
  assert.deepEqual(wrong, []);
});

test('13 px : étiquettes seulement, jamais une phrase', () => {
  const small = rules.filter(r => sizesOf(r.body).some(v => v === '13px' || v === 'var(--fs-caption)') && !/text-transform\s*:\s*uppercase/.test(r.body));
  assert.ok(small.length > 50, 'le test lit bien les règles');
  const wrong = small.flatMap(r => r.selector.split(/,(?![^(]*\))/).filter(s => !LABEL.test(s)).map(s => `${r.file} : ${s.trim().slice(-90)}`));
  assert.deepEqual([...new Set(wrong)], []);
});
