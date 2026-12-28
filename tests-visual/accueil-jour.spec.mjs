// Accueil et confirmation (10.63.0), mesurés à l'écran sur la ferme d'exemple. La logique pure est dans test-accueil-jour.mjs.
import {expect, test} from '@playwright/test';

const MOMENT = new Date('2026-12-27T10:00:00+01:00');
const action = (page, champs) => page.evaluate(d => { const b = document.createElement('button'); b.type = 'button'; b.hidden = true; Object.assign(b.dataset, d); document.body.append(b); b.click(); b.remove(); }, champs);
const boite = locator => locator.evaluate(e => { const r = e.getBoundingClientRect(); return {haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, hauteur: r.height, largeur: r.width}; });
const telephone = info => info.project.name.startsWith('iphone14');
// La ferme d'exemple recharge la page une fois : son bandeau visible et l'accueil rempli disent que c'est fini.
const prete = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1' && document.querySelector('#demo-banner')?.checkVisibility()
  && document.querySelector('#next-action .next-done'), null, {timeout: 30000});

test.use({actionTimeout: 10000});
test.beforeEach(async ({page, context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'mesures : un thème suffit');
  const origin = new URL(baseURL).origin;
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await page.clock.setFixedTime(MOMENT);
});
const ouvrir = async page => { await page.goto('index.html?ouvrir=exemple'); await prete(page); };

for (const [nom, taille] of [['téléphone courant', {width: 390, height: 664}], ['petit téléphone', {width: 320, height: 568}]]) {
  test(`premier travail et ses boutons visibles sans défiler : ${nom}`, async ({page}, info) => {
    test.skip(!telephone(info), 'téléphone seulement');
    await page.setViewportSize(taille);
    await ouvrir(page);
    const barre = await boite(page.locator('.primary-nav').locator('visible=true'));
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const boutons = await page.locator('#next-action .cockpit-actions button').locator('visible=true').all();
    expect(boutons.length).toBeGreaterThanOrEqual(2);
    for (const bouton of boutons) {
      const b = await boite(bouton);
      expect(b.bas, await bouton.textContent()).toBeLessThanOrEqual(barre.haut);
      expect(b.hauteur).toBeGreaterThanOrEqual(44);
    }
    expect((await boite(page.locator('.ws-line'))).hauteur).toBeLessThanOrEqual(60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('la météo se déplie d’un appui, et reste comme on l’a laissée', async ({page}, info) => {
  test.skip(!telephone(info), 'téléphone seulement');
  await ouvrir(page);
  const ligne = page.locator('.ws-line'), detail = page.locator('#weather-detail');
  await expect(ligne).toHaveAttribute('aria-expanded', 'false');
  await expect(detail).toBeHidden();
  await ligne.click();
  await expect(page.locator('.ws-line')).toHaveAttribute('aria-expanded', 'true');
  await expect(detail).toBeVisible();
  await page.reload();
  await prete(page);
  await expect(detail).toBeVisible();
});

test('plan du jour : « Fait » remplit la parcelle, les numéros suivent la liste, un appui ouvre la carte', async ({page}, info) => {
  test.skip(!telephone(info), 'téléphone seulement');
  await ouvrir(page);
  const plan = page.locator('#home-plan'), numeros = plan.locator('.home-plan-mark text');
  const avant = await numeros.count(), pleines = await plan.locator('.plan-done').count();
  expect(avant).toBeGreaterThan(1);
  expect(await numeros.count()).toBeLessThanOrEqual(await page.locator('#today-work-list .agenda-dot.is-num').count());
  await page.locator('#next-action .next-done').click();
  await expect(plan.locator('.plan-done')).toHaveCount(pleines + 1);
  await expect(numeros).toHaveCount(avant - 1);
  await plan.locator('button').click();
  await expect(page.locator('#view-map')).toBeVisible();
});

test('téléphone tourné : l’accueil large garde l’ordre choisi, et le revoilà au retour', async ({page}, info) => {
  test.skip(!telephone(info), 'téléphone seulement');
  await page.setViewportSize({width: 390, height: 844});
  await ouvrir(page);
  const ordre = () => page.locator('.today-grid').evaluate(g => [...g.children].filter(e => e.checkVisibility()).map(e => e.id || e.dataset.homeCard).slice(0, 3));
  const debout = await ordre();
  expect(debout).toEqual(['weather', 'home-plan', 'next-action']);
  await page.setViewportSize({width: 1200, height: 800});
  await expect(page.locator('#home-plan')).toBeHidden();
  await page.setViewportSize({width: 390, height: 844});
  await expect.poll(ordre).toEqual(debout);
});

test('pastille : revient à zéro quand on a lu les notifications', async ({page}) => {
  await ouvrir(page);
  // La pastille est dessinée par CSS à partir de ce nombre ; elle disparaît à zéro.
  const pastille = page.locator('.profile-chip').locator('visible=true').first();
  await expect(pastille).toHaveAttribute('data-count', '2');
  await action(page, {action: 'open-notifications'});
  await expect(page.locator('#modal-root')).toBeVisible();
  await page.locator('#modal-root .modal-close:visible, #modal-root .modal-back:visible').first().click();
  await expect(pastille).toHaveAttribute('data-count', '0');
  await page.reload();
  await prete(page);
  await expect(pastille).toHaveAttribute('data-count', '0');
});

test('le bouton annonce ce qu’il fait, puis la parcelle confirme', async ({page}) => {
  await ouvrir(page);
  await action(page, {action: 'new-work'});
  const feuille = page.locator('#modal-root .qw');
  if (!await feuille.locator('.qw-tile[data-type="Récolte soja"]').count()) await feuille.locator('.qw-other').click();
  await feuille.locator('.qw-tile[data-type="Récolte soja"]').click();
  for (const choisie of await feuille.locator('.qw-parcel[aria-checked="true"]').all()) await choisie.click();
  await feuille.locator('[data-filter="culture:Soja"]').click();
  await feuille.locator('.qw-parcel').first().click();
  await feuille.locator('.qw-next').click();
  const bouton = feuille.locator('.qw-next');
  await expect(bouton).toHaveText('Enregistrer comme fait');
  await feuille.locator('[data-date="custom"]').click();
  await feuille.locator('#qw-custom-date').fill('2027-01-05');
  await expect(bouton).toHaveText('Planifier');
  await feuille.locator('[data-date="today"]').click();
  await expect(bouton).toHaveText('Enregistrer comme fait');
  await bouton.click();
  const message = page.locator('.toast.is-parcel');
  await expect(message).toBeVisible();
  await expect(message.locator('.saved-parcel-fill')).toHaveCount(1);
  await expect(message.locator('small')).not.toBeEmpty();
  await expect(message.locator('.saved-parcel')).toHaveAttribute('aria-hidden', 'true');
  await expect(message.getByRole('button', {name: 'Annuler'})).toBeVisible();
  // Animations réduites (réglage des essais) : pleine d'emblée.
  expect(await message.locator('.saved-parcel-fill').evaluate(e => e.getAnimations().length)).toBe(0);
  await expect(page.locator('#live-region')).toHaveText(/^Enregistré : Récolte soja · .+ \S+/);
});

test.describe('avec animations', () => {
  test.use({reducedMotion: 'no-preference'});
  test('la silhouette se remplit en moins d’une demi-seconde', async ({page}) => {
    await ouvrir(page);
    await page.locator('#next-action .next-done').click();
    const duree = await page.locator('.toast.is-parcel .saved-parcel-fill').first().evaluate(e => {
      const a = e.getAnimations()[0]; return a ? a.effect.getComputedTiming().endTime : null;
    });
    expect(duree).toBeGreaterThan(100);
    expect(duree).toBeLessThan(500);
  });
});
