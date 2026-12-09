// Site vitrine : le récit d'ouverture tourne vraiment (mise en forme chargée, carte déroulée dans le téléphone,
// téléphone agrandi en fin de récit) et le repli sans animation montre la phrase et les points forts.
// Pas de comparaison de captures : les images de la vidéo arrivent à un rythme variable.
import {test, expect} from '@playwright/test';

const PAGE = 'site/accueil.html';
const scrollStory = (page, progress) => page.evaluate(p => {
  const recit = document.querySelector('[data-recit]');
  scrollTo(0, p * (recit.offsetHeight - innerHeight));
}, progress);

test.describe('site vitrine, récit d’ouverture', () => {
  test.skip(({colorScheme}) => colorScheme === 'dark', 'le site a un seul thème');

  test('animé : mise en forme, carte déroulée, téléphone agrandi, aucune erreur', async ({page}) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.emulateMedia({reducedMotion: 'no-preference'});
    await page.goto(PAGE);
    // site.css appliquée (un ancien service worker de l'appli servait une feuille périmée : page sans mise en forme).
    await expect(page.locator('.topnav')).toHaveCSS('position', 'fixed');
    await expect(page.locator('html')).toHaveClass(/recit-on/);
    await page.waitForTimeout(1500);
    await scrollStory(page, 0.5);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.r-map')).opacity), {timeout: 15000}).toBe('1');
    await expect.poll(() => page.evaluate(() => document.querySelector('.r-map canvas').width)).toBeGreaterThan(0);
    await scrollStory(page, 1);
    await expect.poll(() => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.r-phone')).transform).a)).toBeGreaterThan(1.3);
    await expect(page.locator('[data-season]')).toHaveText('34,1');
    expect(errors).toEqual([]);
  });

  test('animations réduites : premier écran immobile, puis la phrase et les points forts', async ({page}) => {
    await page.goto(PAGE);
    await expect(page.locator('html')).not.toHaveClass(/recit-on/);
    await expect(page.locator('.recit-static .vision h2')).toBeVisible();
    await expect(page.locator('.recit-static .feats button')).toHaveCount(5);
    expect(await page.evaluate(() => document.querySelector('[data-recit]').offsetHeight)).toBeLessThanOrEqual(await page.evaluate(() => innerHeight + 1));
  });
});
