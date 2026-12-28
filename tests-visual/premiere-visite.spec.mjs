// 10.69 : la toute première visite. L'écran d'attente s'affiche sans attendre les feuilles de style, l'écran de secours
// seulement si plus rien n'arrive, et le téléchargement pour le hors-ligne passe après le premier écran.
import {expect, test} from '@playwright/test';

const pret = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
test.beforeEach(async ({context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
  const origin = new URL(baseURL).origin;
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
});

test('écran d’attente affiché et lisible sans une seule feuille de style', async ({page}) => {
  const retenues = [];
  let ouvert = false;
  await page.route(/\.css(\?|$)/, route => (ouvert ? route.continue() : void retenues.push(route)));
  await page.goto('index.html', {waitUntil: 'commit'});
  await expect(page.locator('#app-boot h1')).toBeVisible();
  await expect(page.locator('[data-boot-label]')).toHaveText('Première ouverture : téléchargement de l’application…');
  await expect.poll(() => retenues.length).toBeGreaterThan(20);
  const rendu = await page.evaluate(() => {
    const boot = document.querySelector('#app-boot'), s = getComputedStyle(boot), t = getComputedStyle(boot.querySelector('p'));
    return {peint: performance.getEntriesByType('paint').length > 0, place: s.position, fond: s.backgroundColor, texte: t.color, taille: t.fontSize};
  });
  expect(rendu.peint).toBe(true); expect(rendu.place).toBe('fixed'); expect(rendu.taille).toBe('15px');
  expect(rendu.fond).not.toBe('rgba(0, 0, 0, 0)'); expect(rendu.texte).not.toBe(rendu.fond);
  ouvert = true; await Promise.all(retenues.map(route => route.continue()));
  await pret(page);
  await expect(page.locator('#app-boot')).toHaveCount(0);
});

test('réseau lent : l’écran de secours attend tant que des fichiers arrivent, et vient quand plus rien n’arrive', async ({page}) => {
  await page.clock.install();
  await page.route('**/app.js*', () => {}); // l'appli elle-même n'arrivera jamais
  await page.goto('index.html', {waitUntil: 'commit'});
  await expect(page.locator('#app-boot h1')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('link[rel="stylesheet"]').length)).toBe(25);
  await page.waitForTimeout(1500);
  await page.clock.runFor(8000);
  await page.evaluate(() => fetch('./manifest.webmanifest?essai=1').then(r => r.text())); await page.waitForTimeout(200);
  await page.clock.runFor(8000); // 16 s en tout, mais un fichier est arrivé il y a 8 s
  await expect(page.locator('#app-boot')).toHaveCount(1);
  await page.clock.runFor(5000);
  await expect(page.locator('#app-boot')).toHaveCount(0);
});

for (const [nom, adresse, ecran] of [['accueil', 'index.html', '#rpg-pick-map'], ['ferme d’exemple', 'index.html?ouvrir=exemple', '#demo-banner']]) {
  test(`hors-ligne préparé après le premier écran : ${nom}`, async ({page}) => {
    const ordre = [];
    await page.exposeFunction('__note', quoi => { ordre.push(quoi); });
    await page.addInitScript(sel => {
      const sw = navigator.serviceWorker; if (!sw) return;
      const vrai = sw.register.bind(sw); sw.register = (...a) => { window.__note(document.querySelector(sel)?.offsetParent ? 'après l’écran' : 'avant l’écran'); return vrai(...a); };
    }, ecran);
    await page.goto(adresse); await pret(page);
    await expect(page.locator(ecran)).toBeVisible();
    await expect.poll(() => ordre, {timeout: 15000}).toEqual(['après l’écran']);
  });
}
