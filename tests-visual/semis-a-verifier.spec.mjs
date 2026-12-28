// 10.69 : semis notés avec une autre culture que la leur. L'accueil le dit, l'agriculteur choisit, la parcelle et la
// rotation suivent, et « Annuler » remet tout comme avant.
import {expect, test} from '@playwright/test';

const pret = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
const lire = page => page.evaluate(async () => {
  const {Store} = await import('./state.js'), {StorageService} = await import('./storage.js'), s = new Store(new StorageService()); await s.init();
  const live = list => list.filter(x => !x.deletedAt);
  return {works: Object.fromEntries(live(s.state.interventions).map(w => [w.id, w.culture])), parcels: Object.fromEntries(s.state.parcelles.map(p => [p.id, p.culture])), rotations: live(s.state.rotations).length};
});
const carte = page => page.locator('#home-sowings'), semis = (page, id) => page.locator(`[data-sowing="${id}"]`);

test.beforeEach(async ({page, context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
  const origin = new URL(baseURL).origin;
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await page.clock.setFixedTime(new Date('2026-11-20T08:30:00+01:00'));
  await page.goto('cgu.html');
  await page.evaluate(async () => {
    const {Store} = await import('./state.js'), {StorageService} = await import('./storage.js'), {BUILD_ID} = await import('./utils.js'), s = new Store(new StorageService()); await s.init();
    await s.upsertMany('parcelles', [['p1', 'Champ Un', 'Soja'], ['p2', 'Champ Deux', 'Maïs'], ['p3', 'Champ Trois', 'Blé tendre']].map(([id, nom, culture]) => ({id, nom, culture, surfaceHa: 3})), {label: 'essai'});
    await s.upsertMany('interventions', [{id: 'w1', type: 'Semis blé', parcelId: 'p1', culture: 'Soja', date: '2026-10-14', status: 'Terminé'},
      {id: 'w2', type: 'Semis', parcelId: 'p2', culture: 'Maïs', date: '2026-10-20', status: 'Terminé'},
      {id: 'w3', type: 'Semis blé', parcelId: 'p3', culture: 'Blé tendre', date: '2026-10-21', status: 'Terminé'}], {label: 'essai'});
    await s.setPreferences({onboardingComplete: true, discoverySeenAt: '2026-01-01', lastSeenBuild: BUILD_ID});
  });
  await page.goto('index.html'); await pret(page);
});

test('retrouvés, corrigés d’un toucher, annulables', async ({page}) => {
  const avant = await lire(page);
  await expect(carte(page)).toContainText('2 semis notés avec une autre culture que la leur');
  await carte(page).getByRole('button', {name: /Vérifier/}).click();
  await expect(page.locator('#modal-title')).toHaveText('Semis à vérifier');
  await expect(page.locator('[data-sowing]')).toHaveCount(2); // le semis juste n'y est pas
  await expect(semis(page, 'w1').locator('[aria-pressed="true"]')).toHaveText('Blé tendre');
  await expect(semis(page, 'w2').locator('[aria-pressed="true"]')).toHaveCount(0); // rien ne le dit : à l'agriculteur de choisir
  await semis(page, 'w2').getByRole('button', {name: 'Blé tendre'}).click();
  await page.getByRole('button', {name: 'Corriger 2 semis'}).click();
  await expect(page.locator('#toast-root')).toContainText('2 semis corrigés.');
  await expect(carte(page)).toBeHidden();
  expect(await lire(page)).toEqual({works: {w1: 'Blé tendre', w2: 'Blé tendre', w3: 'Blé tendre'}, parcels: {p1: 'Blé tendre', p2: 'Blé tendre', p3: 'Blé tendre'}, rotations: 4});
  await page.locator('#toast-root').getByRole('button', {name: 'Annuler'}).click();
  await expect(page.locator('#toast-root')).toContainText('Correction annulée.');
  expect(await lire(page)).toEqual(avant);
  await expect(carte(page)).toBeVisible();
});

test('« Garder » : rien ne change, le semis n’est plus signalé', async ({page}) => {
  const avant = await lire(page);
  await carte(page).getByRole('button', {name: /Vérifier/}).click();
  await semis(page, 'w1').getByRole('button', {name: 'Garder Soja'}).click();
  await semis(page, 'w2').getByRole('button', {name: 'Garder Maïs'}).click();
  await page.locator('#sowing-fix').click();
  await expect(carte(page)).toBeHidden();
  expect(await lire(page)).toEqual(avant);
  await page.reload(); await pret(page); await page.waitForTimeout(800);
  await expect(carte(page)).toBeHidden();
});
