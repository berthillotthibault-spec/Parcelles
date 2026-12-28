// Rejouer la campagne (10.67.0) : le film part, s'arrête, se règle au curseur, s'exporte en image et en vidéo, et le
// bilan tient sur une page.
import {expect, test} from '@playwright/test';

const ouvrir = async (page, data = {}) => {
  await page.goto('/?ouvrir=exemple');
  await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000});
  await page.evaluate(d => { const b = document.createElement('button'); Object.assign(b.dataset, {action: 'open-replay', ...d}); document.body.append(b); b.click(); b.remove(); }, data);
  await expect(page.locator('.rp-canvas')).toBeVisible();
};
const curseur = (page, jour) => page.locator('.rp input[type="range"]').evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event('input', {bubbles: true})); }, jour);
const couleurs = page => page.locator('.rp-canvas').evaluate(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, vues = new Set(); for (let i = 0; i < d.length; i += 404) vues.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return vues.size; });

test('le film part seul, la pause l’arrête, le curseur change la carte et les chiffres', async ({page}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'comportement : un thème suffit');
  await page.emulateMedia({reducedMotion: 'no-preference'}); // la configuration des essais les réduit
  await ouvrir(page);
  const date = page.locator('.rp-date'), bouton = page.locator('.rp-play');
  await expect(bouton).toHaveAttribute('aria-label', 'Pause');
  const debut = await date.textContent();
  await expect(date).not.toHaveText(debut);
  // Toucher le curseur pendant la lecture va au jour pointé (il revenait au jour du film).
  await curseur(page, 60);
  await expect(bouton).toHaveAttribute('aria-label', 'Lire');
  await expect(date).toContainText('30 septembre');
  await bouton.click();
  await expect(date).not.toContainText('30 septembre');
  await bouton.click();
  await expect(bouton).toHaveAttribute('aria-label', 'Lire');
  const arret = await date.textContent();
  await page.waitForTimeout(400);
  await expect(date).toHaveText(arret);
  // Le bouton et le curseur se voient sans défiler : c'est l'écran entier de l'outil.
  const cadre = await page.locator('.rp-time').boundingBox(), barre = info.project.name.startsWith('iphone') ? await page.locator('#modal-root .primary-nav:visible').boundingBox() : null;
  expect(cadre.y + 56).toBeLessThan(barre?.y ?? page.viewportSize().height);
  await curseur(page, 0);
  await expect(date).toContainText('1er août');
  await expect(page.locator('.rp-figures')).toContainText('0 ha');
  await curseur(page, 364);
  await expect(page.locator('.rp-figures')).not.toContainText(/^0/);
  expect(await couleurs(page)).toBeGreaterThan(6);
});

test('animations réduites : rien ne part seul, « Lire » avance d’un mois', async ({page}, info) => {
  test.skip(info.project.name !== 'iphone14-clair', 'un seul projet suffit');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await ouvrir(page);
  const date = page.locator('.rp-date'), bouton = page.locator('.rp-play');
  await expect(bouton).toHaveAttribute('aria-label', 'Lire');
  await curseur(page, 0);
  await bouton.click();
  await expect(date).toContainText('31 août');
  await expect(bouton).toHaveAttribute('aria-label', 'Lire');
});

test('image, vidéo et bilan d’une page', async ({page, context}, info) => {
  test.skip(info.project.name !== 'bureau-clair', 'un seul projet suffit : les fichiers sont les mêmes partout');
  test.setTimeout(120000);
  // Rien ne part de l'appareil pendant l'export. (Les cours et les actualités se lisent en fond : lecture seule.)
  const dehors = [];
  await ouvrir(page);
  page.on('request', r => { if (r.method() !== 'GET' && /^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(page.url()).origin) dehors.push(r.url()); });
  await page.locator('[data-rp="image"]').click();
  const image = page.locator('.rp-ready img');
  await expect(image).toBeVisible();
  expect(await image.evaluate(async i => { await i.decode(); return [i.naturalWidth, i.naturalHeight]; })).toEqual([1080, 1350]);
  await page.locator('[data-rp="video"]').click();
  await expect(page.locator('.rp-ready canvas')).toBeVisible();
  const video = page.locator('.rp-ready video');
  await expect(video).toBeVisible({timeout: 90000});
  expect(await video.evaluate(async v => { if (v.readyState < 1) await new Promise(ok => { v.onloadedmetadata = ok; }); return [v.videoWidth, v.videoHeight]; })).toEqual([720, 900]);
  const attente = page.waitForEvent('download');
  await page.locator('.rp-ready [data-rp="save"]').click();
  expect((await attente).suggestedFilename()).toMatch(/^campagne-\d{4}-\d{2}\.(mp4|webm)$/);
  const ongle = context.waitForEvent('page');
  await page.locator('[data-rp="review"]').click();
  const bilan = await ongle;
  await expect(bilan.locator('h1')).toContainText('Ferme des Saules');
  await expect(bilan.locator('.cr-map path')).toHaveCount(15);
  await expect(bilan.locator('body')).not.toContainText('€');
  await bilan.emulateMedia({media: 'print'});
  expect(await bilan.evaluate(() => document.querySelector('.cr-page').scrollHeight / document.querySelector('.cr-page').offsetWidth)).toBeLessThan(297 / 210 + .01);
  expect(dehors).toEqual([]);
});

test('vidéo : « Arrêter » abandonne sans fichier, fermer l’outil aussi', async ({page}, info) => {
  test.skip(info.project.name !== 'iphone14-clair', 'un seul projet suffit');
  await ouvrir(page);
  await page.locator('[data-rp="video"]').click();
  await expect(page.locator('.rp-ready canvas')).toBeVisible();
  await page.locator('[data-rp="cancel"]').click();
  await expect(page.locator('.rp-ready')).toBeEmpty();
  await page.locator('[data-rp="video"]').click();
  await expect(page.locator('.rp-ready canvas')).toBeVisible();
  await page.locator('#modal-root .modal-back').click();
  await expect(page.locator('.rp')).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(page.locator('.toast')).toHaveCount(0);
});
