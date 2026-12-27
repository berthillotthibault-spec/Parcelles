// Première ouverture, profil vierge : deux écrans au plus avant l'appli, un accueil réduit à « Bien démarrer »,
// ni alarme ni forfait. Le réseau extérieur est coupé, comme partout ici.
import {expect, test} from '@playwright/test';

test.describe('première ouverture', () => {
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin;
    await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.goto('index.html');
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
    await expect(page.locator('#onboarding-farm')).toBeVisible();
  });

  // Blocs visibles de l'accueil, sans son en-tête (sans hauteur sur téléphone).
  const accueil = page => page.evaluate(() => [...document.querySelectorAll('#view-today .today-page > *')]
    .filter(el => el.getClientRects().length && el.getBoundingClientRect().height > 1 && !el.matches('.today-welcome')).map(el => el.id || el.className.split(' ')[0]));

  test('un seul écran : deux champs, un bouton qui mène à ses parcelles', async ({page}) => {
    await expect(page.locator('#modal-title')).toHaveText('Bienvenue dans Parcelles');
    await expect(page.locator('#onboarding-farm input')).toHaveCount(2);
    await expect(page.locator('#onboarding-farm input[name="userName"]')).toHaveCount(0);
    await page.fill('#onboarding-farm input[name="nom"]', 'GAEC du Test');
    await page.fill('#onboarding-farm input[name="commune"]', 'Montrevel-en-Bresse');
    await page.click('#onboarding-next');
    await expect(page.locator('#modal-title')).toHaveText('Retrouver mes parcelles PAC');
    await expect(page.locator('#rpg-pick-commune')).toHaveValue('Montrevel-en-Bresse');
    expect(await page.evaluate(async () => { const {ctx} = await import('./app-context.js'); const s = ctx.state(); return [s.exploitation.nom, s.preferences.onboardingComplete]; }))
      .toEqual(['GAEC du Test', true]);
    // Sans carte PAC (pas de réseau, pas de déclaration), les autres chemins restent à un geste.
    await page.click('.modal-footer [data-rpg-other]');
    await expect(page.locator('#modal-title')).toHaveText('Ajoutez vos parcelles');
    await expect(page.locator('.onboarding-choices .choice-card')).toHaveCount(5);
  });

  test('« Plus tard » : l’accueil se résume à « Bien démarrer », sans alarme ni forfait', async ({page}) => {
    await page.click('#onboarding-skip');
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
    await expect(page.locator('#getting-started')).toBeVisible();
    await expect(page.locator('#getting-started .gs-row')).toHaveCount(3);
    expect(await accueil(page)).toEqual(['getting-started']);
    // Deuxième ouverture : toujours rien d'autre, même après les tâches de fond (forfait, stockage).
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1');
    await page.waitForTimeout(4500);
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
    await expect(page.locator('#toast-root .toast')).toHaveCount(0);
    expect(await accueil(page)).toEqual(['getting-started']);
  });

  test('première étape faite : l’accueil complet revient, la liste reste en tête', async ({page}) => {
    await page.click('#onboarding-skip');
    await page.evaluate(async () => { const {ctx} = await import('./app-context.js'); await ctx.store.upsert('parcelles', {nom: 'Les Prés', surfaceHa: 4, culture: 'Blé tendre'}, {label: 'test'}); });
    await expect(page.locator('#getting-started .is-done')).toHaveCount(1);
    const blocs = await accueil(page);
    expect(blocs.slice(0, 1)).toEqual(['getting-started']);
    expect(blocs.length).toBeGreaterThan(1);
  });

  test('carte vide : une phrase et le bouton qui mène aux parcelles', async ({page}) => {
    await page.click('#onboarding-skip');
    await page.locator('.nav-item[data-view="map"]').locator('visible=true').first().click(); // comme une main : une fois la fenêtre refermée
    await expect(page.locator('#map-empty')).toBeVisible();
    await page.click('#map-empty [data-action="rpg-onboarding"]');
    await expect(page.locator('#modal-title')).toHaveText('Retrouver mes parcelles PAC');
    await page.evaluate(async () => { const {ctx} = await import('./app-context.js'); ctx.closeModal(); await ctx.store.upsert('parcelles', {nom: 'Les Prés', surfaceHa: 4}, {label: 'test'}); });
    await expect(page.locator('#map-empty')).toBeHidden();
  });

  test('activités : rien de coché d’avance, le choix est retenu', async ({page}) => {
    await page.click('#onboarding-skip');
    await page.click('[data-gs-step="activities"]');
    await expect(page.locator('#modal-root .activity-chip[aria-pressed="true"]')).toHaveCount(0);
    await page.click('#modal-root [data-activity="crops"]');
    await page.click('#onboarding-activities-save');
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
    await expect(page.locator('#getting-started .is-done')).toHaveCount(1);
    expect(await page.evaluate(async () => (await import('./app-context.js')).ctx.state().preferences.activeModules)).toEqual(['crops']);
  });
});
