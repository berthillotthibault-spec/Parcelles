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

  test('défilement complet : la mise en page ne saute pas', async ({page}) => {
    await page.addInitScript(() => { window.saut = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.saut += e.value; }).observe({type: 'layout-shift', buffered: true}); });
    await openLive(page);
    const height = await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; return document.documentElement.scrollHeight; }), view = page.viewportSize().height;
    for (let y = 0; y < height; y += view * 0.6) { await page.evaluate(to => scrollTo(0, to), y); await page.waitForTimeout(60); }
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.saut)).toBeLessThan(0.1);
  });

  test('contexte graphique perdu puis rendu : la page simple, puis la scène de nouveau', async ({page}) => {
    await openLive(page);
    await page.evaluate(() => { const gl = document.querySelector('.scene canvas, canvas.scene').getContext('webgl2'); window.perte = gl.getExtension('WEBGL_lose_context'); window.perte.loseContext(); });
    await expect(page.locator('html')).not.toHaveClass(/vivant/);
    await page.evaluate(() => window.perte.restoreContext());
    await expect(page.locator('html')).toHaveClass(/vivant/, {timeout: 40000});
    await page.waitForFunction(() => window.parcellesScene?.stats, null, {timeout: 40000});
  });

  test('menu mobile : s’ouvre, se ferme à Échap et au choix d’un lien', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await openLive(page);
    const button = page.locator('.menu');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.barre nav a').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    // Au clavier, le premier lien prend le focus.
    await page.keyboard.press('Enter');
    await expect(page.locator('.barre nav a').first()).toBeFocused();
    await page.locator('.barre nav a[href="#tarifs"]').click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('#tarifs').getBoundingClientRect().top)), {timeout: 15000}).toBeLessThan(90);
  });

  test('texte agrandi à 200 %, sans script : rien de caché, rien qui déborde', async ({page, browser}) => {
    await page.setViewportSize({width: 390, height: 844});
    await openLive(page);
    await page.waitForTimeout(600);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect(page.locator('html')).not.toHaveClass(/vivant/);
    expect(await noOverflow(page)).toBe(true);
    const plain = await browser.newPage({javaScriptEnabled: false, viewport: {width: 390, height: 844}});
    await plain.goto(new URL(PAGE, page.url().replace(/site\/.*/, '')).href);
    await expect(plain.locator('.barre nav a').first()).toBeVisible();
    await plain.close();
  });

  test('capture en échec : redemandée de loin en loin, jamais à chaque image', async ({page}) => {
    let asked = 0;
    await page.route('**/troupeau.webp', route => { asked++; return route.abort(); });
    await openLive(page);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#mai').scrollIntoView(); });
    await expect.poll(() => asked, {timeout: 40000}).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    expect(asked).toBeLessThan(4);
  });

  test('contraste forcé, impression : la page simple, lisible', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'no-preference', forcedColors: 'active'});
    await page.goto(PAGE);
    await expect(page.locator('html')).not.toHaveClass(/vivant/);
    await expect(page.locator('.scene')).toBeHidden();
    await expect(page.locator('#mai .texte')).toBeVisible();
    await page.emulateMedia({reducedMotion: 'no-preference', forcedColors: 'none', media: 'print'});
    await expect(page.locator('.scene')).toBeHidden();
    await expect(page.locator('#mai .texte')).toBeVisible();
  });

  test('arrivée directe sur #tarifs : la section est en haut de l’écran', async ({page}) => {
    await openLive(page, `${PAGE}#tarifs`);
    await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('#tarifs').getBoundingClientRect().top)), {timeout: 15000}).toBeLessThan(3);
  });

  test('vitrine des applis : l’iPhone en volume se retourne sur l’écran choisi', async ({page}) => {
    await openLive(page, `${PAGE}#applis`);
    await expect(page.locator('.vitrine')).toHaveClass(/volume/, {timeout: 40000});
    await page.getByRole('tab', {name: 'Marchés'}).click();
    await page.waitForTimeout(2500);
    await expect(page.getByRole('tabpanel')).toContainText('Cours agricoles');
    expect(await noOverflow(page)).toBe(true);
  });

  test('petits écrans : les lamelles restent sous le texte, l’en-tête tient sur une ligne', async ({page}) => {
    for (const [width, height] of [[844, 390], [874, 340], [390, 844], [402, 714], [320, 640]]) {
      await page.setViewportSize({width, height});
      await openLive(page);
      await page.waitForTimeout(2600);
      const at = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const text = [...document.querySelectorAll('.ouverture .mot, .ouverture-texte > p:first-of-type, .ouverture .actions a')].map(e => e.getBoundingClientRect());
        const right = Math.max(...text.map(r => r.right)), bottom = Math.max(...text.map(r => r.bottom));
        // La boîte de chaque mois est fixe (aucun saut de mise en page) : seule la découpe laisse voir la lamelle.
        const seen = a => { const r = a.getBoundingClientRect(), cut = getComputedStyle(a).clipPath.match(/inset\((?:calc\()?([\d.]+)(%|px)(?: ([+-]) ([\d.]+)px)?/); return {left: r.left, top: r.top + (cut[2] === '%' ? r.height * cut[1] / 100 : +cut[1]) + (cut[4] ? (cut[3] === '-' ? -1 : 1) * cut[4] : 0)}; };
        return {bottom, tops: [...document.querySelectorAll('.mois a')].map(seen).filter(r => r.left < right).map(r => r.top), button: box('.barre .bouton').height, edge: box('.barre .bouton').right};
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
    // Les huit applis : chaque onglet montre son écran et son texte, au doigt comme au clavier.
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(8);
    for (const tab of await tabs.all()) {
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.vitrine .iphone img')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.querySelector('.vitrine .iphone img').naturalWidth)).toBe(804);
      await expect(page.getByRole('tabpanel')).toContainText(await tab.textContent());
    }
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    // Menu lisible sur les sections claires, même sans 3D.
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#tarifs').scrollIntoView(); });
    await expect(page.locator('.barre')).toHaveClass(/sur-clair/);
    expect(await noOverflow(page)).toBe(true);
  });
});
