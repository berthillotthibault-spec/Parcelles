// 10.69.0 : fiches de la carte. La fiche PAC s'écrivait en vert foncé sur le fond sombre du thème (1,06:1) et ses
// boutons passaient sous l'échelle et les crédits. Contraste mesuré à l'écran, boutons touchables.
import {test, expect} from '@playwright/test';

const ouvrir = async (page, theme) => {
  await page.goto('index.html?ouvrir=exemple', {waitUntil: 'load'});
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
  await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000});
  await page.evaluate(async t => { const {ctx} = await import('./app-context.js'); await ctx.store.setPreferences({theme: t}); ctx.applyTheme(); location.hash = '#map'; }, theme);
  await page.waitForFunction(() => document.querySelector('#view-map.is-active #map .leaflet-pane'));
  await expect(page.locator('.map-controls')).toBeVisible();
  await expect(page.locator('.map-legend')).toBeVisible();
  // Par le toucher d'un contour, comme l'utilisateur : c'est lui qui mesure la place laissée par la recherche et la légende.
  await page.evaluate(async () => {
    const {ctx} = await import('./app-context.js'), m = ctx.parcelMap, c = m.map.getCenter(), d = .0012;
    const geometry = {type: 'Polygon', coordinates: [[[c.lng - d, c.lat - d], [c.lng + d, c.lat - d], [c.lng + d, c.lat + d], [c.lng - d, c.lat + d], [c.lng - d, c.lat - d]]]};
    const properties = {id_parcel: '1', code_cultu: 'MIS', code_group: '2', cat_cult_p: 'TA', surf_parc: 9.64, num_ilot: '1'};
    m.createRpgLayer({type: 'FeatureCollection', features: [{type: 'Feature', geometry, properties}]}, 2025).addTo(m.map).getLayers()[0].fire('click', {latlng: c});
  });
  await expect(page.locator('.rpg-popup')).toBeVisible();
};
// Contraste du texte sur le fond de la fiche, et ce qui se trouve vraiment sous le doigt au milieu de chaque bouton.
const releve = page => page.evaluate(() => {
  const cv = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d', {willReadFrequently: true});
  const lum = c => { cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), [r, g, b] = cv.getImageData(0, 0, 1, 1).data; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const fond = lum(getComputedStyle(document.querySelector('.leaflet-popup-content-wrapper')).backgroundColor);
  return {
    textes: [...document.querySelectorAll('.rpg-popup :is(strong, small, dt, dd)')].map(e => { const a = lum(getComputedStyle(e).color); return {texte: e.textContent.slice(0, 30), contraste: (Math.max(a, fond) + .05) / (Math.min(a, fond) + .05)}; }),
    boutons: [...document.querySelectorAll('.rpg-popup button')].map(b => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return b.contains(e) ? 'touchable' : `couvert par ${e?.closest('[id]')?.id || ''} ${e?.className || e?.tagName || 'rien'} (${Math.round(r.y)})`; }),
    pleins: [...document.querySelectorAll('.rpg-popup button')].filter(b => getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)').length
  };
});

for (const theme of ['light', 'dark', 'night']) {
  test(`fiche PAC lisible et boutons touchables (${theme})`, async ({page}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'le thème est choisi par le test');
    await ouvrir(page, theme);
    const {textes, pleins} = await releve(page);
    expect(textes.length).toBeGreaterThan(6);
    expect(textes.filter(t => t.contraste < 4.5)).toEqual([]);
    // La carte glisse pour montrer la fiche entière : on attend qu'elle se pose, puis les deux boutons doivent se toucher.
    await expect.poll(async () => (await releve(page)).boutons, {timeout: 8000}).toEqual(['touchable', 'touchable']);
    expect(pleins).toBe(1); // une seule action verte, l'autre en contour
  });
}
