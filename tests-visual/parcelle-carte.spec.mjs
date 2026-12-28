// 10.68 : la parcelle en photo en tête de fiche, la carte qui garde la parcelle choisie visible, et des zones de toucher assez grandes.
import {expect, test} from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkmPm/HgAFhAKAjM45uwAAAABJRU5ErkJggg==', 'base64');
const pret = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});

test.describe('La parcelle et la carte', () => {
  let dalles;
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin; dalles = [];
    await context.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'data.geopf.fr' && url.searchParams.get('LAYER') === 'ORTHOIMAGERY.ORTHOPHOTOS') { dalles.push(url.href); return route.fulfill({contentType: 'image/png', body: PNG}); }
      return route.abort();
    });
    await page.goto('index.html?ouvrir=exemple', {waitUntil: 'load'}); await pret(page);
    await expect(page.locator('#demo-banner')).toBeVisible();
  });
  const fiche = async page => { await page.evaluate(() => { location.hash = '#parcels'; }); await page.locator('#parcel-list [data-action="open-parcel"]').first().click(); await expect(page.locator('#view-parcel')).toBeVisible(); };

  test('la fiche montre la parcelle en photo, découpée à son contour', async ({page}) => {
    await fiche(page);
    const photo = page.locator('#view-parcel .hero-shape');
    await expect(photo).toHaveClass(/is-photo/);
    expect(dalles.length).toBeGreaterThan(0); expect(await photo.locator('.is-aerial image').count()).toBeLessThanOrEqual(16);
    expect(await photo.locator('image').first().evaluate(i => Boolean(i.closest('[clip-path]')))).toBe(true);
    await expect(photo).toContainText('Photo aérienne');
    const h = (await photo.boundingBox()).height;
    expect(h).toBeGreaterThan(150);
  });

  // La liste des parcelles reste à gauche de la fiche : la photo ne prend pas la place du nom.
  test('ordinateur : un nom de deux mots tient sur une ligne à côté de la photo', async ({page}, info) => {
    test.skip(!info.project.name.startsWith('bureau'), 'photo à côté du titre : ordinateur');
    await fiche(page);
    for (const width of [1024, 1280, 1600]) {
      await page.setViewportSize({width, height: 800});
      const lignes = await page.locator('#parcel-detail-title').evaluate(h => { h.textContent = 'Grand Champ'; const r = document.createRange(); r.selectNodeContents(h); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; });
      expect(lignes, `${width} px`).toBe(1);
      expect((await page.locator('#view-parcel .hero-shape').boundingBox()).width, `${width} px`).toBeGreaterThan(200);
    }
  });

  test('sans réseau, la fiche garde le contour coloré, à la même place', async ({page, context}) => {
    await context.route(/data\.geopf\.fr/, route => route.abort());
    await fiche(page);
    const photo = page.locator('#view-parcel .hero-shape'); await page.waitForTimeout(600);
    await expect(photo).not.toHaveClass(/is-photo/);
    await expect(photo.locator('svg > path').first()).toBeVisible();
    await expect(photo).not.toContainText('Photo aérienne');
    expect((await photo.boundingBox()).height).toBeGreaterThan(150);
  });

  test('glisser sur la photo passe d’une date satellite à l’autre', async ({page}) => {
    await fiche(page);
    await page.evaluate(async png => {
      const {createParcelPhotoUI} = await import('./parcel-photo-ui.js'), {createParcelHeroUI} = await import('./parcel-hero-ui.js');
      const hero = document.createElement('div'); hero.className = 'detail-hero'; hero.id = 'essai'; document.querySelector('#view-parcel .parcel-detail-page').append(hero); // après la vraie : un nouveau rendu de la fiche prend la première
      const p = {id: 'x', geometry: {type: 'Polygon', coordinates: [[[5.10, 46.300], [5.12, 46.300], [5.12, 46.303], [5.10, 46.303], [5.10, 46.300]]]}};
      createParcelHeroUI({cultureColor: () => '#14803c'}).mount(hero, p, {}, {rotation: false});
      globalThis.demandees = [];
      await createParcelPhotoUI({frames: async () => ({bounds: [5.10, 46.300, 5.12, 46.303], dates: [{date: '2026-04-02', cached: true}, {date: '2026-05-12', cached: true}], load: async d => { globalThis.demandees.push(d); return png; }})}).mount(hero, p);
    }, `data:image/png;base64,${PNG.toString('base64')}`);
    const curseur = page.locator('#essai input[type="range"]');
    await expect(curseur).toHaveCount(1);
    expect(await curseur.evaluate(i => [i.min, i.max, i.value])).toEqual(['0', '2', '2']);
    await curseur.evaluate(i => { i.value = '0'; i.dispatchEvent(new Event('input', {bubbles: true})); });
    await expect(page.locator('#essai .hero-shape')).toContainText('2 avril 2026');
    expect(await page.evaluate(() => globalThis.demandees)).toEqual(['2026-04-02']);
    await curseur.evaluate(i => { i.value = '2'; i.dispatchEvent(new Event('input', {bubbles: true})); });
    await expect(page.locator('#essai .hero-shape')).toContainText('Photo aérienne');
    // Le doigt sur la photo mène la réglette.
    await page.locator('#essai svg').evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'}));
    const b = await page.locator('#essai svg').boundingBox();
    await page.mouse.move(b.x + b.width * .9, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width * .4, b.y + b.height / 2, {steps: 6}); await page.mouse.up();
    await expect(page.locator('#essai .hero-shape')).toContainText('12 mai 2026');
  });

  test('carte : la parcelle choisie reste entière au-dessus de sa fiche', async ({page}, info) => {
    test.skip(!info.project.name.startsWith('iphone'), 'la fiche ne couvre le bas de la carte que sur téléphone');
    await page.evaluate(() => { location.hash = '#map'; });
    await page.waitForFunction(() => document.querySelector('#map .leaflet-pane'));
    const mesure = async cible => page.evaluate(async ({zoom, nom}) => {
      const {ctx} = await import('./app-context.js'), m = ctx.parcelMap, p = ctx.state().parcelles.find(x => x.nom.includes(nom));
      m.select(p.id, {zoom}); await new Promise(r => setTimeout(r, 900));
      const box = m.map.getContainer().getBoundingClientRect(), b = L.geoJSON(p.geometry).getBounds(), a = m.map.latLngToContainerPoint(b.getNorthWest()), z = m.map.latLngToContainerPoint(b.getSouthEast());
      return {haut: a.y, bas: z.y + box.top, hautPage: a.y + box.top, gauche: a.x, droite: z.x, largeur: box.width, fiche: document.querySelector('#map-parcel-sheet').getBoundingClientRect().top};
    }, cible);
    for (const [zoom, nom] of [[true, 'Bief'], [false, 'Verchère'], [true, 'Grand']]) {
      const r = await mesure({zoom, nom});
      expect(r.bas, `${nom} : bas de la parcelle au-dessus de la fiche ${JSON.stringify(r)}`).toBeLessThanOrEqual(r.fiche);
      expect(r.bas - r.hautPage, `${nom} : assez grande pour se reconnaître ${JSON.stringify(r)}`).toBeGreaterThan(40);
      expect(r.haut, nom).toBeGreaterThanOrEqual(0); expect(r.gauche, nom).toBeGreaterThanOrEqual(0); expect(r.droite, nom).toBeLessThanOrEqual(r.largeur);
    }
  });

  test('au doigt, aucune commande de tous les jours sous 44 px', async ({page}, info) => {
    test.skip(!info.project.name.startsWith('iphone'), 'zones de toucher : téléphone');
    test.setTimeout(60000);
    const petites = () => page.evaluate(() => {
      const root = document.querySelector('#modal-root.has-modal .modal') || document.querySelector('.view.is-active'), out = [];
      for (const e of root.querySelectorAll('button,summary,input[type="checkbox"]')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || !e.checkVisibility()) continue;
        let h = r.height, w = r.width;
        for (const p of ['::before', '::after']) { const s = getComputedStyle(e, p); if (s.position === 'absolute' && s.content !== 'none') { h = Math.max(h, parseFloat(s.height) || 0); w = Math.max(w, parseFloat(s.width) || 0); } }
        if (h < 43.5 || w < 40) out.push(`${e.className || e.tagName} ${Math.round(w)}x${Math.round(h)}`);
      }
      return [...new Set(out)];
    });
    for (const vue of ['today', 'work', 'parcels', 'map']) { await page.evaluate(h => { location.hash = `#${h}`; }, vue); await page.waitForTimeout(700); expect(await petites(), vue).toEqual([]); }
    await fiche(page); expect(await petites(), 'fiche').toEqual([]);
    await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'open-treasury'; b.hidden = true; document.body.append(b); b.click(); b.remove(); });
    await expect(page.locator('#modal-root summary').first()).toBeVisible(); expect(await petites(), 'trésorerie').toEqual([]);
  });
});
