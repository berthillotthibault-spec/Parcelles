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
    // Une seule action verte : la position au doigt, la commune à la souris (10.69). Le reste est derrière « Autre façon ».
    const doigt = await page.evaluate(() => matchMedia('(pointer:coarse)').matches);
    await expect(page.locator('#modal-root .button.primary:visible')).toHaveText([doigt ? 'Autour de moi' : 'Chercher']);
    await expect(page.locator('#modal-root [data-action="open-demo"]')).toBeHidden();
    // Tout tient sans défiler, le champ comme les sorties.
    expect(await page.locator('#modal-root .modal-body').evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await page.click('.modal-footer [data-rpg-other]');
    await expect(page.locator('#modal-title')).toHaveText('Ajoutez vos parcelles');
    await expect(page.locator('.onboarding-choices .choice-card')).toHaveCount(6);
    await page.click('.onboarding-choices [data-onboarding="discovery"]');
    await expect(page.locator('#modal-title')).not.toHaveText('Ajoutez vos parcelles');
  });

  test('position refusée : la commune prend le relais, champ prêt', async ({page, context}) => {
    await context.clearPermissions();
    await page.click('#rpg-pick-locate');
    await expect(page.locator('#rpg-pick-status')).toHaveText('Position refusée ou introuvable : donnez votre commune.');
    await expect(page.locator('#modal-root .button.primary:visible')).toHaveText(['Chercher']);
    await expect(page.locator('#rpg-pick-commune')).toBeFocused();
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

  // 10.68 : « Qu'avez-vous fait hier ? ». Le premier travail se note dans la foulée, en quatre touchers.
  test('après la carte : un travail d’hier en quatre touchers, puis la question ne revient plus', async ({page, context}) => {
    await ign(context);
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-status')).toHaveText('4 parcelles PAC 2024 : touchez les vôtres.');
    for (const i of [0, 1]) await page.locator('#rpg-pick-map path.leaflet-interactive').nth(i).click();
    await page.click('#rpg-pick-add');
    const tuiles = page.locator('#modal-root [data-first-work]');
    await expect(page.locator('#rpg-first-title')).toHaveText('Et hier, qu’avez-vous fait ?');
    expect(await tuiles.count()).toBeGreaterThanOrEqual(3);
    // La question et ses réponses sont à l'écran avec la carte, sans défiler.
    for (const cible of ['#rpg-done-map', '#rpg-first-title', '#modal-root [data-first-work] >> nth=0', '#rpg-done-map-button']) await expect(page.locator(cible)).toBeInViewport({ratio: .98});
    const type = await tuiles.first().getAttribute('data-first-work');
    await tuiles.first().click(); // 1
    await expect(page.locator('#modal-root .qw')).toHaveAttribute('data-step', '2');
    await page.locator('#modal-root .qw-parcel').first().click(); // 2
    await page.locator('#modal-root [data-qw="next"]').click(); // 3
    await page.locator('#modal-root [data-qw="next"]').click(); // 4
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
    const [works, hier, reste] = await page.evaluate(async () => {
      const {ctx} = await import('./app-context.js'), {asksFirstWork} = await import('./first-work.js'), d = new Date(); d.setDate(d.getDate() - 1);
      return [ctx.state().interventions.map(w => ({type: w.type, date: w.date, status: w.status, parcelle: Boolean(w.parcelId)})), new Intl.DateTimeFormat('sv').format(d), asksFirstWork(ctx.state())];
    });
    expect(works).toEqual([{type, date: hier, status: 'Terminé', parcelle: true}]);
    expect(reste).toBe(false);
  });

  test('sans réseau : la carte le dit et propose un fichier', async ({page, context}) => {
    await context.setOffline(true);
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-offline')).toBeVisible();
    await expect(page.locator('#rpg-pick-offline [data-rpg-import]')).toBeVisible();
    await context.setOffline(false);
  });

  // 10.62.16 : la carte PAC est le premier écran ; une panne de l'IGN ne doit ni faire attendre sans fin ni laisser sans issue.
  const panne = async page => {
    await expect(page.locator('#rpg-pick-status')).toHaveText('L’IGN ne répond pas.');
    for (const sortie of ['#rpg-pick-retry', '#rpg-pick-offline [data-rpg-import]', '#modal-root [data-action="open-demo"]', '#onboarding-skip']) await expect(page.locator(sortie)).toBeInViewport({ratio: .98});
    await expect(page.locator('#modal-root .modal')).not.toContainText(/RPG est|couche|validée/);
    expect(await page.locator('#modal-root .modal-body').evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  };

  test('IGN muet : la recherche de commune puis la carte abandonnent, « Réessayer » reprend où l’on en était', async ({page, context}) => {
    await page.clock.install();
    let muet = true;
    await context.route('https://data.geopf.fr/geocodage/**', () => {});
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-status')).toHaveText('Recherche de la commune…');
    await page.clock.runFor(10500);
    await panne(page);
    // La commune répond, la carte PAC non : une seule attente de 20 s, pas une par millésime.
    await ign(context);
    await context.route('https://data.geopf.fr/wfs/**', route => (muet ? undefined : route.fallback()));
    await page.click('#rpg-pick-retry');
    await expect(page.locator('#rpg-pick-status')).toContainText('Chargement des parcelles PAC');
    await expect(page.locator('#rpg-pick-offline')).toBeHidden();
    await page.clock.runFor(20500);
    await panne(page);
    muet = false;
    await page.click('#rpg-pick-retry');
    await expect(page.locator('#rpg-pick-status')).toHaveText(/^4 parcelles PAC \d{4} : touchez les vôtres\.$/);
    await expect(page.locator('#rpg-pick-offline')).toBeHidden();
  });

  test('IGN en panne : réponse d’erreur dite simplement, avec les sorties', async ({page, context}) => {
    await ign(context);
    await context.route('https://data.geopf.fr/wfs/**', route => route.fulfill({status: 503, headers: {'access-control-allow-origin': '*'}, body: ''}));
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await panne(page);
    // Très petit téléphone : l'encadré vient à l'écran tout seul.
    await page.setViewportSize({width: 320, height: 568});
    await page.click('#rpg-pick-retry');
    await page.locator('#modal-root .modal-body').evaluate(el => { el.scrollTop = 0; });
    await page.press('#rpg-pick-commune', 'Enter');
    await expect(page.locator('#rpg-pick-status')).toHaveText('L’IGN ne répond pas.');
    await expect(page.locator('#rpg-pick-retry')).toBeInViewport({ratio: .98});
  });

  test('sans réseau après « Autour de moi » : « Réessayer » recharge le même endroit, sans réclamer la commune', async ({page, context}) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({longitude: CENTRE[0], latitude: CENTRE[1]});
    await ign(context);
    await context.setOffline(true);
    await page.click('#rpg-pick-locate');
    await expect(page.locator('#rpg-pick-offline')).toBeVisible();
    await context.setOffline(false);
    await page.click('#rpg-pick-retry');
    await expect(page.locator('#rpg-pick-status')).toHaveText(/^4 parcelles PAC \d{4} : touchez les vôtres\.$/);
  });

  test('deux recherches de suite : la première, en retard, ne remplace pas la seconde', async ({page, context}) => {
    await ign(context);
    let lente;
    await context.route(/geocodage\/search\?q=Lente/, route => { lente = route; });
    await page.fill('#rpg-pick-commune', 'Lente');
    await page.keyboard.press('Enter');
    await expect.poll(() => Boolean(lente)).toBe(true);
    await page.fill('#rpg-pick-commune', 'Villefictive');
    await page.keyboard.press('Enter');
    await expect(page.locator('#rpg-pick-status')).toHaveText(/^4 parcelles PAC/);
    await json(lente, {type: 'FeatureCollection', features: []}).catch(() => {}); // requête abandonnée : plus personne n'écoute
    await page.waitForTimeout(300);
    await expect(page.locator('#rpg-pick-status')).toHaveText(/^4 parcelles PAC/);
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
