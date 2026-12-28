// Refonte « Réglementaire » : registre phyto en feuille (lignes repliées) et accueil en trois groupes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerRowModel, registerRowHtml, registerRulesRowHtml, registerBodyHtml, registerSummary, REGISTER_RULES_COUNT} from './reglementaire-refonte-registre.js';
import {groupRegulatoryTools, regulatoryToolsHtml, REGULATORY_TOOL_GROUPS} from './reglementaire-refonte-space.js';

const complete = {
  work: {id: 'w1', date: '2026-03-14', product: 'Fongicide blé', type: 'traitement'},
  parcel: {nom: 'Grand Champ'},
  cells: {Début: '08:30', Dose: 0.8, Unité: 'L/ha', Cible: 'Septoriose', Dérogation: '', Manquants: ''},
  complete: true,
};
const incomplete = {
  work: {id: 'w2', date: '2026-04-02', product: 'Herbicide maïs', type: 'traitement'},
  parcel: {nom: 'La Côte'},
  cells: {Début: '07:45', Dose: 1.5, Unité: 'L/ha', Cible: '', Dérogation: '', Manquants: 'date de récolte'},
  complete: false,
};

test('ligne complète : trois lignes de texte, aucun champ manquant', () => {
  const m = registerRowModel(complete);
  assert.equal(m.workId, 'w1');
  assert.equal(m.complete, true);
  assert.match(m.line1, /Grand Champ/);
  assert.match(m.line2, /Fongicide blé · 0,8 L\/ha/);
  assert.equal(m.line3, 'Cible : Septoriose');
  assert.equal(m.missing, '');
  const html = registerRowHtml(m);
  assert.match(html, /data-action="edit-work" data-id="w1"/);
  assert.doesNotMatch(html, /Manque/);
  assert.match(html, /badge success/);
});

test('ligne incomplète : le champ manquant reste visible en brique', () => {
  const m = registerRowModel(incomplete);
  assert.equal(m.complete, false);
  assert.equal(m.line3, '');
  assert.equal(m.missing, 'date de récolte');
  const html = registerRowHtml(m);
  assert.match(html, /class="phyto-missing reg-register-missing">Manque : date de récolte</);
  assert.match(html, /badge warning/);
});

test('dérogation et date sans heure ne perdent pas d information', () => {
  const m = registerRowModel({...complete, cells: {...complete.cells, Début: '', Dérogation: 'oui'}});
  assert.match(m.line3, /dérogation motivée/);
  assert.ok(!m.line1.includes(' · · '));
});

test('échappement : texte utilisateur neutralisé', () => {
  const html = registerRowHtml(registerRowModel({...complete, work: {...complete.work, product: '<img src=x>'}}));
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('ligne Règles et indicateurs : fixe, ouvre les règles, compte 3', () => {
  const html = registerRulesRowHtml();
  assert.match(html, /data-action="open-regulatory-rules"/);
  assert.match(html, /IFT · ZNT · zones vulnérables/);
  assert.equal(REGISTER_RULES_COUNT, 3);
  assert.match(html, />3</);
});

test('corps : pilules de campagne, avertissement, liste et règles dans cet ordre', () => {
  const html = registerBodyHtml({campaigns: ['2026/27', '2025/26'], current: '2026/27', rows: [complete, incomplete], disclaimer: 'Vérifiez.'});
  const pills = html.indexOf('reg-campaign-pill is-on');
  const warn = html.indexOf('class="indicative"');
  const list = html.indexOf('reg-register-list');
  const rules = html.indexOf('reg-rules-row');
  assert.ok(pills > 0 && warn > pills && list > warn && rules > list);
  assert.match(html, /data-phyto-campaign="2025\/26"/);
  assert.equal((html.match(/data-action="edit-work"/g) || []).length, 2);
});

test('corps vide : message explicite, règles toujours présentes', () => {
  const html = registerBodyHtml({campaigns: ['2026/27'], current: '2026/27', rows: []});
  assert.match(html, /Aucun traitement terminé/);
  assert.match(html, /open-regulatory-rules/);
});

test('résumé : même phrase que l en-tête d origine', () => {
  assert.equal(registerSummary('2026/27', [complete, incomplete]), 'Campagne 2026/27 · 2 traitements · 1 complet');
  assert.equal(registerSummary('2026/27', [complete]), 'Campagne 2026/27 · 1 traitement · 1 complet');
});

const TOOLS = [
  ['PAC', 'Déclaration', 'open-pac', 'files'], ['Télépac', 'Import', 'open-telepac-import', 'files'], ['Contrôle', 'Parcelle', 'open-parcel-check', 'parcels'],
  ['Registre', 'Phyto', 'open-phyto-register', 'files'], ['Catalogue', 'Phyto', 'open-phyto-catalog', 'files'], ['Azote', 'PPF', 'open-nitrogen', 'production'],
  ['Couverts', 'Cultures', 'open-covers', 'parcels'], ['Traçabilité', 'Lots', 'open-traceability', 'files'], ['Conformité', 'Contrôles', 'open-compliance', 'files'],
  ['Chiffres verts', 'HVE', 'open-green-indicators', 'production'], ['Opérations', 'Réglementées', 'open-regulated-ops', 'files'],
];

test('accueil : les 11 outils restent présents, rangés en 3 groupes', () => {
  assert.equal(REGULATORY_TOOL_GROUPS.length, 3);
  const groups = groupRegulatoryTools(TOOLS);
  assert.deepEqual(groups.map(g => g.label), ['PAC et parcelles', 'Phyto et azote', 'Contrôles et registres']);
  assert.equal(groups.reduce((n, g) => n + g.tools.length, 0), 11);
});

test('accueil : un outil inconnu n est jamais retiré', () => {
  const groups = groupRegulatoryTools([...TOOLS, ['Nouveau', 'X', 'open-new-thing', 'files']]);
  const other = groups.find(g => g.id === 'other');
  assert.equal(other.tools.length, 1);
  assert.equal(other.label, 'Autres outils');
});

test('accueil : HTML avec actions existantes et échappement', () => {
  const html = regulatoryToolsHtml(TOOLS, () => '<svg></svg>');
  for (const [, , action] of TOOLS) assert.match(html, new RegExp(`data-action="${action}"`));
  assert.equal((html.match(/class="reg-tool-group"/g) || []).length, 3);
  assert.match(html, /<svg><\/svg>/);
});
