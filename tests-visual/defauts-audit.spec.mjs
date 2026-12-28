// Les défauts relevés par l'audit d'interface du 27 décembre 2026 (10.62.17), mesurés à l'écran sur la ferme d'exemple.
// La logique pure est dans test-defauts-audit.mjs ; les numéros sont ceux de l'audit.
import {expect, test} from '@playwright/test';

const MOMENT = new Date('2026-12-27T10:00:00+01:00');
const action = (page, champs) => page.evaluate(d => { const b = document.createElement('button'); b.type = 'button'; b.hidden = true; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, champs);
const boite = locator => locator.evaluate(e => { const r = e.getBoundingClientRect(); return {gauche: r.left, haut: r.top, droite: r.right, bas: r.bottom, largeur: r.width, hauteur: r.height}; });
const telephone = info => info.project.name.startsWith('iphone14');
const vue = async (page, view) => { await action(page, {view}); await expect(page.locator(`#view-${view}`)).toBeVisible(); };

test.use({actionTimeout: 10000});
test.beforeEach(async ({page, context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'mesures : un thème suffit');
  const origin = new URL(baseURL).origin;
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await page.clock.setFixedTime(MOMENT);
  await page.goto('index.html?ouvrir=exemple');
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
  // La ferme d'exemple se charge après l'ouverture : le délai suit une machine chargée, il ne mesure rien.
  await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000});
});

// Quel travail, sur la première parcelle de cette culture : s'arrête à « Les détails ».
async function saisir(page, type, culture) {
  const feuille = page.locator('#modal-root .qw');
  await action(page, {action: 'new-work'});
  await expect(feuille).toBeVisible();
  if (!await feuille.locator(`.qw-tile[data-type="${type}"]`).count()) await feuille.locator('.qw-other').click();
  await feuille.locator(`.qw-tile[data-type="${type}"]`).click();
  await expect(feuille.locator('.qw-title')).toHaveText('Sur quelles parcelles ?');
  for (const choisie of await feuille.locator('.qw-parcel[aria-checked="true"]').all()) await choisie.click();
  await feuille.locator(`[data-filter="culture:${culture}"]`).click();
  await feuille.locator('.qw-parcel').first().click();
  await feuille.locator('.qw-next').click();
  return feuille;
}

test('défaut 1 : « Semis blé » sur un soja enregistre du blé', async ({page}) => {
  const feuille = await saisir(page, 'Semis blé', 'Soja');
  await expect(feuille.locator('#qx-culture')).toHaveValue('Blé tendre');
  await expect(feuille.locator('[data-qw="sown"][aria-pressed="true"]')).toHaveText('Blé tendre');
  await expect(feuille).toContainText('Culture : Soja → Blé tendre sur 1 parcelle');
  await feuille.locator('.qw-next').click();
  await expect(feuille).toHaveCount(0);
});

test('défauts 4 et 13 : confirmation bien accordée, posée sur la barre du bas', async ({page}, info) => {
  const feuille = await saisir(page, 'Récolte soja', 'Soja');
  await feuille.locator('.qw-next').click();
  await expect(feuille).toHaveCount(0);
  const toast = page.locator('.toast-region .toast').first();
  await expect(toast).toBeVisible();
  if (telephone(info)) {
    // 136 px plus haut, elle couvrait la liste du jour.
    const nav = await boite(page.locator('.primary-nav').locator('visible=true')), t = await boite(toast);
    expect.soft(nav.haut - t.bas, 'entre le message et la barre').toBeGreaterThanOrEqual(8);
    expect.soft(nav.haut - t.bas, 'entre le message et la barre').toBeLessThanOrEqual(28);
  }
  await expect(toast).toContainText(/^Enregistré : Récolte soja · /);
});

test('défaut 1 : sans culture dans le type, celle de la rotation, et des pastilles pour la changer', async ({page}) => {
  const feuille = await saisir(page, 'Semis', 'Soja');
  const pastilles = feuille.locator('[data-qw="sown"]'), champ = feuille.locator('#qx-culture');
  await expect(champ).toHaveValue('Soja');
  await expect(feuille.locator('[data-qw="sown"][aria-pressed="true"]')).toHaveText('Soja');
  expect(await pastilles.count()).toBeGreaterThanOrEqual(4);
  const nom = await pastilles.first().textContent();
  expect(nom).not.toBe('Soja');
  await pastilles.first().click();
  await expect(champ).toHaveValue(nom);
  await champ.fill('Sarrasin');
  await expect(feuille.locator('[data-qw="sown"][aria-pressed="true"]')).toHaveCount(0);
});

test('défaut 1 : le formulaire complet suit le type et la parcelle tant que la culture n’est pas saisie', async ({page}) => {
  await action(page, {action: 'new-work'});
  const feuille = page.locator('#modal-root .qw');
  await feuille.locator('.qw-tile').first().click();
  await expect(feuille.locator('.qw-parcel').first()).toBeVisible(); // l'étape 2 arrive par une minuterie : compter avant elle, c'est désélectionner la parcelle suggérée
  if (!await feuille.locator('.qw-parcel[aria-checked="true"]').count()) await feuille.locator('.qw-parcel').first().click();
  await feuille.locator('.qw-next').click();
  await feuille.locator('[data-qw="full"]').click();
  const form = page.locator('#work-form'), culture = form.locator('[name="culture"]');
  await expect(form).toBeVisible();
  const enPlace = await culture.inputValue();
  expect(enPlace).not.toBe('');
  // Le champ est remplacé à l'écran par des pastilles : on y écrit comme elles.
  const type = valeur => form.locator('[name="type"]').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); }, valeur);
  await type('Semis tournesol');
  await expect(culture).toHaveValue('Tournesol');
  await type('Labour');
  await expect(culture).toHaveValue(enPlace);
});

test('défaut 3 : l’accueil et « À faire » annoncent le même nombre de prestations et le même montant', async ({page}) => {
  const ligne = page.locator('[data-home-card="campaign"] .campaign-figures div').filter({hasText: 'À facturer'});
  const [montant, nombre] = [await ligne.locator('dd').textContent(), await ligne.locator('small').textContent()];
  expect(nombre).toMatch(/^\d+ prestations?$/);
  await action(page, {action: 'open-invoices', tab: 'afaire'});
  const facturation = page.locator('#modal-root');
  await expect(facturation).toContainText('Prestations récentes à facturer');
  await expect(facturation).not.toContainText('Tout est à jour');
  const lignes = await facturation.locator('[aria-labelledby="bh-todo-recentes"] .bh-todo-item small, [aria-labelledby="bh-todo-oublis"] .bh-todo-item small').allTextContents();
  const chiffres = t => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
  expect(lignes.reduce((n, t) => n + parseInt(t, 10), 0)).toBe(parseInt(nombre, 10));
  expect(Math.round(lignes.reduce((n, t) => n + chiffres(t.match(/· ([\d\s,]+)\s€/)[1]), 0))).toBe(chiffres(montant));
});

test('défaut 5 : « Pas utile » ne serre plus le texte d’une notification', async ({page}) => {
  await action(page, {action: 'open-notifications'});
  const rang = page.locator('#modal-root .why-row').filter({has: page.locator('[data-action="advice-dismiss"]')}).first();
  await expect(rang).toBeVisible();
  const texte = await boite(rang.locator('.menu-row small')), rangee = await boite(rang);
  expect(texte.largeur / rangee.largeur, 'part de la ligne laissée au texte').toBeGreaterThan(0.6);
  expect((await boite(rang.locator('[data-action="advice-dismiss"]'))).hauteur).toBeGreaterThanOrEqual(44);
});

test('défaut 6 : sur ordinateur, le nom de la ferme n’est plus caché sous le menu', async ({page}, info) => {
  test.skip(telephone(info), 'ordinateur seulement');
  const menu = await boite(page.locator('.desktop-sidebar')), nom = await boite(page.locator('#farm-name'));
  expect(nom.gauche).toBeGreaterThanOrEqual(menu.droite + 8);
  await expect(page.locator('#farm-name')).toHaveText('Ferme des Saules (exemple)');
});

test('défauts 7 et 9 : pictogrammes de « À surveiller », nom entier d’un travail au Planning', async ({page}, info) => {
  test.skip(!telephone(info), 'téléphone seulement');
  const lignes = page.locator('#home-watch .home-watch-line');
  await expect(lignes).toHaveCount(2);
  await expect(page.locator('#home-watch .home-watch-dot svg')).toHaveCount(2);
  await vue(page, 'work');
  const noms = page.locator('#work-list .has-time .row-main strong');
  expect(await noms.count()).toBeGreaterThan(0);
  for (const nom of await noms.all()) expect(await nom.evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1), await nom.textContent()).toBe(true);
});

test('défaut 8 : dans Gestion, les interrupteurs gardent leur forme', async ({page}) => {
  await vue(page, 'map');
  await action(page, {action: 'open-map-layers'});
  const interrupteur = page.locator('.ly-switch').first();
  await expect(interrupteur).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.app = 'gestion'; });
  const {largeur, hauteur} = await boite(interrupteur);
  expect([Math.round(largeur), Math.round(hauteur)]).toEqual([46, 28]);
});

test('défaut 11 : « fin juil. 27 » ne se coupe pas entre deux lignes', async ({page}) => {
  const note = page.locator('.campaign-treasury small');
  await expect(note).toHaveText(/^fin\u00a0\S+/);
  expect((await note.textContent()).split(' · ')[0]).not.toMatch(/ /);
});

test('défaut 12 : la fiche d’une parcelle sans souci n’est plus sur fond d’alerte', async ({page}) => {
  await vue(page, 'parcels');
  const ids = await page.locator('#parcel-list [data-id]').evaluateAll(list => [...new Set(list.map(e => e.dataset.id))]);
  const fonds = {};
  for (const id of ids) {
    await action(page, {action: 'open-parcel', id});
    const bloc = page.locator('.parcel-situation');
    await expect(bloc).toBeVisible();
    const [etat, fond] = await bloc.evaluate(e => [e.dataset.etat, getComputedStyle(e).backgroundColor]);
    fonds[etat] = fond;
    if (fonds.clear && (fonds.soon || fonds.attention)) break;
  }
  expect(fonds.clear).toBeTruthy();
  const ambre = await page.evaluate(() => { const i = document.createElement('i'); i.style.background = 'var(--warning-soft)'; document.body.append(i); const c = getComputedStyle(i).backgroundColor; i.remove(); return c; });
  expect(fonds.clear).not.toBe(ambre);
});
