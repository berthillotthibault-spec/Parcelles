// 10.64 : les moments forts. Le matin, la journée s'écoute ; à la fin d'une campagne, l'année se rejoue sur la carte.
import {expect, test} from '@playwright/test';

const voix = context => context.addInitScript(() => {
  globalThis.dits = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(globalThis, 'speechSynthesis', {configurable: true, value: {speaking: false, getVoices: () => [], speak(u) { this.speaking = true; this.current = u; globalThis.dits.push(u.text); }, cancel() { this.speaking = false; }}});
});
const exemple = async (page, heure) => {
  await page.clock.install({time: new Date(`2027-05-12T${heure}:00+02:00`)});
  await page.goto('index.html?ouvrir=exemple');
  await page.waitForSelector('#demo-banner', {timeout: 30000});
};

test.use({timezoneId: 'Europe/Paris'});
test.beforeEach(async ({context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
  const origin = new URL(baseURL).origin;
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await voix(context);
});

test('le matin : « Écouter ma journée » en tête du téléphone, lit la météo et les travaux, puis s’arrête', async ({page}, info) => {
  await exemple(page, '07:15');
  const ordinateur = info.project.name.startsWith('bureau'), bouton = ordinateur ? page.locator('#morning-brief [data-story="listen"]') : page.locator('#home-listen');
  await expect(bouton).toBeInViewport({ratio: .98});
  if (!ordinateur) { await expect(bouton).toContainText('Écouter ma journée'); await expect(bouton).toContainText(/\d+ secondes/); }
  await expect.poll(async () => { await bouton.click(); const dit = await page.evaluate(() => window.dits.at(-1)); await bouton.click(); return dit; }).toMatch(/^Bonjour.* mai\. .+ aujourd’hui : /);
  const [dit, encore] = await page.evaluate(() => [window.dits.at(-1), speechSynthesis.speaking]);
  expect(dit).not.toMatch(/km\/h|«/); expect(encore).toBe(false);
  await bouton.click();
  await expect(bouton).toHaveAttribute('aria-pressed', 'true');
  if (!ordinateur) await expect(bouton).toContainText('Arrêter la lecture');
});

test('l’après-midi : pas de grand bouton', async ({page}) => {
  await exemple(page, '14:30');
  await page.waitForTimeout(800);
  await expect(page.locator('#home-listen')).toHaveCount(0);
});

test('ma campagne en trente secondes : la carte se remplit, le bilan sans montant, l’image à partager', async ({page}, info) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await exemple(page, '14:30');
  await page.locator('#view-today [data-action="campaign-film"]').click();
  await expect(page.locator('#modal-title')).toHaveText('Ma campagne 2026/27');
  const pleines = () => page.locator('.cf-stage path').evaluateAll(list => list.reduce((n, p) => n + Number(p.style.fillOpacity || 0), 0));
  const travaux = async () => Number((await page.locator('[data-cf="works"]').textContent()).replace(/\D/g, ''));
  await expect(page.locator('[data-cf-play]')).toHaveAttribute('aria-label', 'Mettre en pause'); // la lecture part seule
  await page.clock.runFor(9000);
  const [tiers, n] = [await pleines(), await travaux()];
  expect(n).toBeGreaterThan(3); await expect(page.locator('[data-cf="month"]')).toHaveText(/20\d\d$/);
  // Tout tient sans défiler sur téléphone, commandes comprises.
  for (const cible of ['.cf-stage', '[data-cf-play]', '.cf-figures', '[data-cf-share]']) await expect(page.locator(cible)).toBeInViewport({ratio: .98});
  // Pause : plus rien ne bouge. Compté après l'appui : le film avance encore pendant les contrôles ci-dessus.
  await page.click('[data-cf-play]'); await expect(page.locator('[data-cf-play]')).toHaveAttribute('aria-label', 'Lire');
  const pause = await travaux(); await page.clock.runFor(5000); expect(await travaux()).toBe(pause);
  await page.click('[data-cf-play]'); await page.clock.runFor(31000);
  await expect(page.locator('.cf')).toHaveClass(/is-done/); await expect(page.locator('[data-cf-play]')).toHaveAttribute('aria-label', 'Revoir');
  expect(await pleines()).toBeGreaterThan(tiers); expect(await travaux()).toBeGreaterThan(pause);
  // Aucun montant tant qu'il n'est pas demandé, à l'écran comme sur l'image.
  await expect(page.locator('.cf')).not.toContainText(/\d €/);
  await page.locator('[data-cf-margin]').check(); await expect(page.locator('output[data-cf="margin"]')).toHaveText(/\d €$/);
  await page.locator('[data-cf-margin]').uncheck(); await expect(page.locator('.cf')).not.toContainText(/\d €/);
  const attente = page.waitForEvent('download'); await page.click('[data-cf-share]'); const image = await attente;
  expect(image.suggestedFilename()).toBe('Ma campagne 2026-27.png');
  await image.saveAs(info.outputPath('campagne.png'));
});

test('mouvement réduit : le bilan d’abord, sans lecture automatique', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await exemple(page, '14:30');
  await page.locator('#view-today [data-action="campaign-film"]').click();
  await expect(page.locator('.cf')).toHaveClass(/is-done/);
  await expect(page.locator('[data-cf-play]')).toHaveAttribute('aria-label', 'Revoir');
});
