// Accueil du site vitrine : la scène 3D tourne vraiment et suit le défilement ; sans animation, la page se lit sans elle.
// Pas de comparaison de captures : le rendu 3D dépend de la carte graphique et du moment de l'image.
import {test, expect} from '@playwright/test';

const PAGE = 'site/accueil.html';
const step = page => page.evaluate(() => Math.round(window.parcellesScene.stats().p * 10) / 10);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

// Ouvre la page animée, scène prête. Machine sans WebGL2 (certaines CI) : le repli est vérifié à part, l'essai est passé.
async function openLive(page, address = PAGE) {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.goto(address);
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 absent de cette machine');
  await page.waitForFunction(() => window.parcellesScene?.stats, null, {timeout: 40000});
}

test.describe('site vitrine, douze mois', () => {
  test.skip(({colorScheme}) => colorScheme === 'dark', 'le site a un seul thème');
  test.setTimeout(120000); // rendu logiciel en CI

  test('animé : mise en forme, scène qui suit le défilement, pause, aucune erreur', async ({page}) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await openLive(page);
    // saisons.css appliquée (un ancien service worker de l'appli servait une feuille périmée : page sans mise en forme).
    await expect(page.locator('.barre')).toHaveCSS('position', 'fixed');
    await expect(page.locator('html')).toHaveClass(/vivant/);
    await expect(page.locator('.scene')).toBeVisible();
    // Étape 4 : le chapitre de mai couvre mai et juin ; la frise marque les deux, le texte est affiché.
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#mai').scrollIntoView(); });
    await expect.poll(() => step(page), {timeout: 40000}).toBe(4);
    expect(await page.locator('.mois [aria-current]').evaluateAll(all => all.map(a => a.dataset.mois))).toEqual(['7', '8']);
    await expect(page.locator('#mai .texte')).toHaveCSS('visibility', 'visible');
    // Sous une section opaque, la frise est cachée, donc hors du parcours au clavier.
    await page.evaluate(() => document.querySelector('#tarifs').scrollIntoView());
    await expect(page.locator('.mois')).toHaveCSS('visibility', 'hidden');
    await page.locator('.pause').evaluate(b => b.click());
    await expect(page.locator('.pause')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  test('arrivée directe sur #tarifs : la section est en haut de l’écran', async ({page}) => {
    await openLive(page, `${PAGE}#tarifs`);
    await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('#tarifs').getBoundingClientRect().top)), {timeout: 15000}).toBeLessThan(3);
  });

  test('petits écrans : les lamelles restent sous le texte, l’en-tête tient sur une ligne', async ({page}) => {
    for (const [width, height] of [[844, 390], [390, 844], [320, 640]]) {
      await page.setViewportSize({width, height});
      await openLive(page);
      await page.waitForTimeout(2600);
      const at = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const text = [...document.querySelectorAll('.ouverture .mot, .ouverture-texte > p:first-of-type, .ouverture .actions a')].map(e => e.getBoundingClientRect());
        const right = Math.max(...text.map(r => r.right)), bottom = Math.max(...text.map(r => r.bottom));
        return {bottom, tops: [...document.querySelectorAll('.mois a')].map(a => a.getBoundingClientRect()).filter(r => r.left < right).map(r => r.top), button: box('.barre .bouton').height, edge: box('.barre .bouton').right};
      });
      expect(Math.min(...at.tops), `lamelles sous le texte à ${width} × ${height}`).toBeGreaterThanOrEqual(at.bottom);
      expect(at.button, `bouton sur une ligne à ${width}`).toBeLessThan(47);
      expect(at.edge).toBeLessThanOrEqual(width);
      expect(await noOverflow(page)).toBe(true);
    }
  });

  test('écran minuscule ou texte très agrandi : la page simple prend le relais, rien ne se chevauche', async ({page}) => {
    await page.setViewportSize({width: 195, height: 422});
    await page.emulateMedia({reducedMotion: 'no-preference'});
    await page.goto(PAGE);
    await expect(page.locator('html')).not.toHaveClass(/vivant/, {timeout: 40000});
    const [actions, tallest] = await page.evaluate(() => [document.querySelector('.ouverture .actions').getBoundingClientRect().bottom, Math.min(...[...document.querySelectorAll('.mois a')].map(a => a.getBoundingClientRect().top))]);
    expect(tallest).toBeGreaterThanOrEqual(actions);
    expect(await noOverflow(page)).toBe(true);
  });

  test('animations réduites : pas de 3D, chaque chapitre montre sa capture, rien ne déborde', async ({page}) => {
    await page.goto(PAGE);
    await expect(page.locator('html')).not.toHaveClass(/vivant/);
    await expect(page.locator('.scene')).toBeHidden();
    await expect(page.locator('.pause')).toBeHidden();
    await expect(page.locator('.chapitre .capture')).toHaveCount(7);
    for (const box of await page.locator('.chapitre .capture').all()) await expect(box).toBeVisible();
    // Première appli ouverte ; les autres s'ouvrent au toucher.
    await page.getByRole('button', {name: 'Marchés'}).click();
    await expect(page.locator('[data-appli="marches"] p')).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
  });
});
