// Ferme d'exemple ouverte depuis le site, sur un profil vierge : c'est la vitrine de l'appli. Elle montre une météo,
// des montants et son nom, et la sortie mène à la création de sa propre ferme.
import {expect, test} from '@playwright/test';

test.describe('ferme d’exemple', () => {
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin;
    await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.goto('index.html?ouvrir=exemple');
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
    await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000}); // chargée après l'ouverture : suit une machine chargée
  });

  test('l’accueil a une météo d’exemple et des montants lisibles', async ({page}) => {
    await expect(page.locator('#weather-content')).toContainText(/-?\d+\s?°/);
    await expect(page.locator('#weather-content')).not.toContainText(/indisponible|inconnue/i);
    expect(await page.evaluate(() => localStorage.getItem('parcelles:weather')), 'jamais mélangée à la vraie').toBeNull();
    await expect(page.locator('[data-home-card="campaign"]')).toContainText(/\d\s?€/);
    expect(await page.locator('#view-today').textContent()).not.toContain('••••');
  });

  test('Facturation et Travaux publics portent le nom de la ferme', async ({page}) => {
    for (const [action, zone] of [['open-invoices', '#modal-root'], ['open-public-works', 'body']]) {
      await page.evaluate(a => { const b = document.createElement('button'); b.dataset.action = a; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, action);
      await expect(page.locator(zone)).toContainText('Ferme des Saules');
      expect((await page.locator(`${zone} :is(.bh-eyebrow,.tp-head)`).allTextContents()).join(' ')).not.toMatch(/mon exploitation/i);
    }
  });

  test('« Créer ma ferme » mène au premier écran', async ({page}) => {
    await expect(page.locator('#demo-banner [data-action="exit-demo"]')).toHaveText('Créer ma ferme');
    await page.click('#demo-banner [data-action="exit-demo"]');
    await expect(page.locator('#modal-title')).toHaveText('Bienvenue dans Parcelles', {timeout: 20000});
    await expect(page.locator('#demo-banner')).toBeHidden();
  });
});
