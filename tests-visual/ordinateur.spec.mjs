// Grand écran (10.65.0) : la liste des parcelles reste à gauche de la fiche ouverte.
import {expect, test} from '@playwright/test';

test('fiche parcelle : la liste reste à côté, repère la parcelle ouverte et se filtre', async ({page}, info) => {
  test.skip(info.project.name !== 'bureau-clair', 'grand écran : un seul projet suffit');
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/?ouvrir=exemple');
  await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000});
  await page.evaluate(() => { location.hash = '#parcels'; });
  const lignes = page.locator('#parcel-list [data-action="open-parcel"]'), ouverte = page.locator('#parcel-list [aria-current="true"]');
  const total = await lignes.count();
  expect(total).toBeGreaterThan(5);
  await lignes.nth(1).click();
  await expect(page.locator('#view-parcel')).toBeVisible();
  await expect(lignes.nth(1)).toBeVisible();
  // La recherche n'est pas sous l'en-tête : un clic la touche.
  await page.locator('#parcel-search').click({timeout: 3000});
  await expect(ouverte).toHaveCount(1);
  await lignes.nth(4).click();
  await expect(ouverte).toContainText(await page.locator('#parcel-detail-title').textContent());
  await page.locator('#parcel-search').fill('mais');
  await expect.poll(() => lignes.count()).toBeLessThan(total);
  await expect(page.locator('#view-parcel')).toBeVisible();
  // Un seul titre de page : celui de la fiche.
  await expect(page.locator('h1:visible')).toHaveCount(1);
  // Fenêtre plus étroite : la fiche seule, comme avant.
  await page.setViewportSize({width: 1200, height: 900});
  await expect(page.locator('#view-parcels')).toBeHidden();
});
