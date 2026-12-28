// Haut du Planning (10.62.15) : une seule barre (Aujourd'hui, Semaine, Calendrier), le reste derrière l'icône de filtre.
import {expect, test} from '@playwright/test';

const MOMENT = new Date('2026-05-12T09:30:00+02:00');
const barre = page => page.locator('#work-subviews [role="tab"]');
const options = page => page.locator('#work-options');
const icone = page => page.locator('#work-more');
const rappel = page => page.locator('#work-scope [data-work-tab="today"]');

test.describe('Planning', () => {
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin;
    await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.clock.setFixedTime(MOMENT);
    await page.goto('cgu.html', {waitUntil: 'load'});
    await page.evaluate(async () => {
      const {Store} = await import('./state.js'), {StorageService} = await import('./storage.js'), {BUILD_ID} = await import('./utils.js');
      const s = new Store(new StorageService()); await s.init();
      await s.setPreferences({onboardingComplete: true, activeModules: 'all', subscriptionOfferAt: Date.now(), lastSeenBuild: BUILD_ID, discoverySeenAt: Date.now()});
      for (const [id, nom] of [['pa', 'La Côte'], ['pb', 'Les Noues']]) await s.upsert('parcelles', {id, nom, culture: 'Blé tendre', surfaceHa: 6});
      const w = (id, parcelId, type, date, status = 'À faire') => s.upsert('interventions', {id, parcelId, type, date, plannedDate: date, status});
      for (const [i, type] of ['Fertilisation', 'Roulage', 'Hersage', 'Binage', 'Fauche'].entries()) await w(`j${i}`, i % 2 ? 'pa' : 'pb', type, '2026-05-12');
      await w('retard', 'pa', 'Désherbage mécanique', '2026-05-09');
      await w('fait', 'pb', 'Semis', '2026-04-02', 'Terminé');
      await s.upsert('tasks', {id: 't1', title: 'Commander l’ammonitrate', dueDate: '2026-05-14', status: 'À faire'});
    });
    await page.goto('index.html#work', {waitUntil: 'load'});
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
    await expect(page.locator('#work-title')).toBeVisible();
  });

  test('une seule barre, au moins trois travaux du jour visibles sans défiler', async ({page}) => {
    await expect(barre(page)).toHaveText(['Aujourd’hui', 'Semaine', 'Calendrier']);
    await expect(options(page)).toBeHidden();
    await expect(page.locator('#view-work .segmented').locator('visible=true')).toHaveCount(1);
    const entiers = await page.evaluate(() => {
      const nav = [...document.querySelectorAll('.primary-nav')].find(n => n.getClientRects().length), bas = nav ? nav.getBoundingClientRect().top : innerHeight;
      return [...document.querySelectorAll('#work-list>.work-row')].filter(r => r.getBoundingClientRect().bottom <= bas).length;
    });
    expect(entiers).toBeGreaterThanOrEqual(3);
  });

  test('l’icône ouvre la recherche, les filtres et les autres listes ; un rappel ramène à aujourd’hui', async ({page}) => {
    await expect(icone(page)).toHaveAttribute('aria-expanded', 'false');
    await icone(page).click();
    await expect(icone(page)).toHaveAttribute('aria-expanded', 'true');
    for (const nom of ['Planifiés', 'En retard', 'Historique', 'Équipe', 'Tâches', 'Chantiers', 'Matériel', 'Travail groupé']) await expect(options(page).getByRole('button', {name: nom})).toBeVisible();
    await options(page).getByRole('button', {name: 'Historique'}).click();
    await expect(options(page)).toBeHidden();
    await expect(icone(page)).toBeFocused();
    await expect(page.locator('#work-list>.work-row')).toHaveCount(1);
    await expect(rappel(page)).toContainText('Historique');
    await expect(barre(page).and(page.locator('[aria-selected="true"]'))).toHaveCount(0);
    await rappel(page).click();
    await expect(barre(page).first()).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#work-list>.work-row')).toHaveCount(5);
    await expect(rappel(page)).toHaveCount(0);
  });

  test('Tâches s’ouvre depuis l’icône ; « Aujourd’hui » y ramène depuis n’importe quelle liste', async ({page}) => {
    await icone(page).click();
    await options(page).getByRole('button', {name: 'Tâches'}).click();
    await expect(page).toHaveURL(/#work\/tasks$/);
    await expect(page.locator('#work-panel-sub')).toContainText('Commander l’ammonitrate');
    await expect(rappel(page)).toContainText('Tâches');
    // Depuis une sous-vue, une autre liste de travaux s'affiche tout de suite.
    await icone(page).click();
    await options(page).getByRole('button', {name: 'En retard'}).click();
    await expect(page.locator('#work-list>.work-row')).toHaveCount(1);
    await expect(page.locator('#work-list')).toContainText('Désherbage mécanique');
    await barre(page).filter({hasText: 'Semaine'}).click();
    await expect(page).toHaveURL(/#work\/week$/);
    await barre(page).first().click();
    await expect(page.locator('#work-list>.work-row')).toHaveCount(5);
  });

  test('un filtre ou une recherche en cours reste écrit quand le panneau est fermé', async ({page}) => {
    await icone(page).click();
    await page.locator('#work-filter-parcel').selectOption({label: 'La Côte'});
    await expect(page.locator('#work-list>.work-row')).toHaveCount(2);
    await page.locator('#work-search').fill('roul');
    await expect(page.locator('#work-list>.work-row')).toHaveCount(1);
    await icone(page).click();
    await expect(options(page)).toBeHidden();
    await expect(page.locator('#work-filter-summary')).toContainText('La Côte');
    await expect(page.locator('#work-filter-summary')).toContainText('« roul »');
    await page.locator('#work-filter-summary').getByRole('button', {name: 'Effacer'}).click();
    await expect(page.locator('#work-list>.work-row')).toHaveCount(5);
    await icone(page).click();
    await expect(page.locator('#work-filter-parcel')).toHaveValue('');
    await expect(page.locator('#work-search')).toHaveValue('');
  });

  // Les gros caractères du mode gants faisaient toucher « Aujourd'hui » et « Semaine » sur téléphone.
  test('mode gants et petit écran : chaque libellé de la barre tient dans sa pastille', async ({page}) => {
    const depasse = () => barre(page).evaluateAll(tabs => tabs.flatMap(tab => {
      const texte = document.createRange(); texte.selectNodeContents(tab);
      const a = texte.getBoundingClientRect(), b = tab.getBoundingClientRect(), fond = tab.parentElement.getBoundingClientRect();
      return a.left < b.left + 2 || a.right > b.right - 2 || b.right > fond.right ? [`${tab.textContent.trim()} : ${Math.round(a.width)} px dans ${Math.round(b.width)}`] : [];
    }));
    const {width, height} = page.viewportSize();
    for (const gants of [false, true]) {
      await page.evaluate(on => document.body.classList.toggle('gloves', on), gants);
      for (const largeur of [width, 360]) {
        await page.setViewportSize({width: largeur, height});
        // De 1280 à 360 px, la mise en page de téléphone arrive une image plus tard : on mesure l'écran posé.
        await expect.poll(depasse, {message: `gants ${gants}, ${largeur} px`}).toEqual([]);
      }
    }
  });
});
