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
  await expect.poll(async () => { await bouton.click(); const dit = await page.evaluate(() => dits.at(-1)); await bouton.click(); return dit; }).toMatch(/^Bonjour.* mai\. .+ aujourd’hui : /);
  const [dit, encore] = await page.evaluate(() => [dits.at(-1), speechSynthesis.speaking]);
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
