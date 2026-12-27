// Première ouverture, profil vierge : la carte PAC d'abord (10.62.16), puis l'appli. Un accueil réduit à « Bien
// démarrer », ni alarme ni forfait. Le réseau extérieur est coupé, sauf une fausse réponse de l'IGN : commune et
// parcelles inventées.
import {expect, test} from '@playwright/test';

// Une bande de quatre parcelles autour du centre de la fausse commune : un toucher au milieu de chacune suffit.
const CENTRE = [5.13, 46.34];
const PARCELLES = [['1', 'BTH', 6.4], ['2', 'PPH', 3.1], ['3', 'MIS', 2.5], ['4', 'BTH', 1.6]].map(([id, code, ha], i) => {
  const x = CENTRE[0] - 0.008 + i * 0.004, y = CENTRE[1] - 0.002, X = x + 0.0036, Y = y + 0.004;
  return {type: 'Feature', id: `f${id}`, geometry: {type: 'Polygon', coordinates: [[[x, y], [X, y], [X, Y], [x, Y], [x, y]]]}, properties: {id_parcel: id, surf_parc: ha, code_cultu: code, code_group: '1'}};
});
const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: JSON.stringify(body)});
const ign = async context => {
  await context.route('https://data.geopf.fr/geocodage/**', route => json(route, {type: 'FeatureCollection', features: [{type: 'Feature', geometry: {type: 'Point', coordinates: CENTRE}, properties: {city: 'Villefictive', postcode: '01000'}}]}));
  await context.route('https://data.geopf.fr/wfs/**', route => (/GetFeature/.test(route.request().url())
    ? json(route, {type: 'FeatureCollection', features: PARCELLES, numberMatched: 4, totalFeatures: 4, numberReturned: 4}) : route.abort()));
};
// Couleurs des cultures touchées : celles de crop-colors.js, jamais recopiées ici.
const couleurs = page => page.evaluate(async () => { const {cultureColor} = await import('./crop-colors.js'); return ['Blé', 'Prairie', 'Maïs'].map(c => cultureColor(c)); });
const remplissage = (page, i) => page.locator('#rpg-pick-map path.leaflet-interactive').nth(i).getAttribute('fill');

test.describe('première ouverture', () => {
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin;
    await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.goto('index.html');
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
    await expect(page.locator('#rpg-pick-map')).toBeVisible();
  });

  // Blocs visibles de l'accueil, sans son en-tête (sans hauteur sur téléphone).
  const accueil = page => page.evaluate(() => [...document.querySelectorAll('#view-today .today-page > *')]
    .filter(el => el.getClientRects().length && el.getBoundingClientRect().height > 1 && !el.matches('.today-welcome')).map(el => el.id || el.className.split(' ')[0]));

  test('premier écran : la carte, une commune à donner, rien d’autre à remplir', async ({page}) => {
    await expect(page.locator('#modal-title')).toHaveText('Bienvenue dans Parcelles');
    await expect(page.locator('#modal-root input')).toHaveCount(1);
    await expect(page.locator('#rpg-pick-add')).toBeHidden(); // rien à ajouter : pas de bouton grisé
    await expect(page.locator('#modal-root [data-action="open-demo"]')).toBeVisible();
    // Tout tient sans défiler, le champ comme les sorties.
    expect(await page.locator('#modal-root .modal-body').evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await page.click('.modal-footer [data-rpg-other]');
    await expect(page.locator('#modal-title')).toHaveText('Ajoutez vos parcelles');
    await expect(page.locator('.onboarding-choices .choice-card')).toHaveCount(5);
  });

  test('toucher ses parcelles : chacune prend la couleur de sa culture, le total monte, la ferme est créée', async ({page, context}) => {
    await ign(context);
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-status')).toHaveText('4 parcelles PAC 2024 : touchez les vôtres.');
    const [ble, prairie, mais] = await couleurs(page), parcelle = i => page.locator('#rpg-pick-map path.leaflet-interactive').nth(i);
    expect([ble, prairie, mais]).not.toContain(await remplissage(page, 0));
    for (const i of [0, 1, 2]) await parcelle(i).click();
    expect([await remplissage(page, 0), await remplissage(page, 1), await remplissage(page, 2)]).toEqual([ble, prairie, mais]);
    await expect(page.locator('#rpg-pick-count')).toHaveText('3 parcelles · 12 ha');
    await expect(page.locator('#rpg-pick-crops li')).toHaveText(['Blé 6,4 ha', 'Prairie 3,1 ha', 'Maïs 2,5 ha']);
    // Le total et la légende restent à l'écran avec la carte, sans défiler : c'est là que l'effet se voit.
    for (const id of ['#rpg-pick-count', '#rpg-pick-crops', '#rpg-pick-map']) await expect(page.locator(id)).toBeInViewport({ratio: .98});
    // Un second toucher la retire.
    await parcelle(2).click();
    await expect(page.locator('#rpg-pick-count')).toHaveText('2 parcelles · 9,5 ha');
    await expect(page.locator('#rpg-pick-add')).toHaveText('Ajouter ces parcelles (2)');
    await page.click('#rpg-pick-add');
    await expect(page.locator('#modal-title')).toHaveText('Votre exploitation est sur la carte');
    await page.fill('#rpg-done-nom', 'GAEC du Test');
    await page.click('#rpg-done-map-button');
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
    await expect(page.locator('#view-map')).toBeVisible();
    expect(await page.evaluate(async () => { const {ctx} = await import('./app-context.js'); const s = ctx.state(); return [s.exploitation.nom, s.exploitation.commune, s.preferences.onboardingComplete, s.parcelles.length]; }))
      .toEqual(['GAEC du Test', 'Villefictive', true, 2]);
  });

  test('sans réseau : la carte le dit et propose un fichier', async ({page, context}) => {
    await context.setOffline(true);
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-offline')).toBeVisible();
    await expect(page.locator('#rpg-pick-offline [data-rpg-import]')).toBeVisible();
    await context.setOffline(false);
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
    await expect(page.locator('#onboarding-skip')).toHaveCount(0); // déjà venu : la carte seule, sans l'accueil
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
