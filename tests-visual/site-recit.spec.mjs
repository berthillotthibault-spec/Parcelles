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
    // Le texte de l'étape est entier ; ceux des autres sont transparents, sans être cachés aux lecteurs d'écran.
    const seen = id => page.locator(`${id} .texte`).evaluate(el => [Math.min(...[...el.children].map(c => Number(getComputedStyle(c).opacity))), Math.max(...[...el.children].map(c => Number(getComputedStyle(c).opacity))), getComputedStyle(el).visibility]);
    await expect.poll(() => seen('#mai'), {timeout: 20000}).toEqual([1, 1, 'visible']); expect(await seen('#janvier')).toEqual([0, 0, 'visible']);
    // Sous une section opaque, la frise est cachée, donc hors du parcours au clavier.
    await page.evaluate(() => document.querySelector('#tarifs').scrollIntoView());
    await expect(page.locator('.mois')).toHaveCSS('visibility', 'hidden');
    await page.locator('.pause').evaluate(b => b.click());
    await expect(page.locator('.pause')).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });

  // Où l'on est : numéro de l'arrêt à l'écran (0 ouverture, 1 à 7 chapitres, 8 applis…), ou -1 entre deux.
  const stop = page => page.evaluate(() => window.parcellesScene.stats().stops.findIndex(y => Math.abs(y - scrollY) < 2));
  const onStop = (page, wanted, why) => expect.poll(() => stop(page), {timeout: 20000, message: why}).toBe(wanted);
  // Le dessin est coupé : en rendu logiciel, une image prend une seconde et les gestes arriveraient en paquets.
  async function openSteps(page, hash = '') { await openLive(page, PAGE + hash); await page.evaluate(() => { window.parcellesScene.render = () => {}; }); }

  test('un geste, une étape : molette et clavier mènent seuls au chapitre suivant, sans rien faire défiler de plus', async ({page, isMobile}) => {
    test.skip(isMobile, 'pas de molette');
    await openSteps(page, '#janvier');
    await onStop(page, 2);
    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, 100);
    await onStop(page, 3, 'un cran : de décembre-janvier à février-avril');
    await expect.poll(() => step(page), {timeout: 20000}).toBe(3);
    // Cinq crans rapprochés : un seul geste, une seule étape.
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 100);
    await onStop(page, 4); await page.waitForTimeout(900); expect(await stop(page)).toBe(4);
    await page.mouse.wheel(0, -100); await onStop(page, 3, 'retour');
    await page.keyboard.press('ArrowDown'); await onStop(page, 4, 'flèche'); await page.keyboard.press('PageUp'); await onStop(page, 3, 'page précédente');
    // Frise : même trajet ; l'adresse et le point de lecture suivent.
    await page.locator('.mois a[href="#aout"] .nom').click(); await onStop(page, 6, 'lien de la frise');
    expect(await page.evaluate(() => [location.hash, document.activeElement.id])).toEqual(['#aout', 'aout']);
  });

  test('en trajet : un seul texte à la fois, immobile sur la page qui défile ; un lien va droit à son chapitre', async ({page}) => {
    await openSteps(page, '#janvier');
    await onStop(page, 2);
    // À chaque image : textes visibles, décalage du texte montré par rapport à sa place, chapitre et étapes reliées par la scène.
    await page.evaluate(() => {
      window.vu = []; window.parcellesScene.render = st => { window.leg = st.leg; };
      const texts = [...document.querySelectorAll('.chapitre .texte, .ouverture-texte')], look = () => {
        const shown = texts.filter(t => [...t.children].some(c => Number(getComputedStyle(c).opacity) > 0.02));
        window.vu.push({shown: shown.map(t => t.closest('[data-etape]').id), top: shown[0] && Math.round(shown[0].getBoundingClientRect().top * 10) / 10, leg: window.leg}); requestAnimationFrame(look);
      };
      look();
    });
    await page.keyboard.press('ArrowDown'); await onStop(page, 3);
    await expect.poll(() => page.evaluate(() => window.vu.at(-1).shown), {timeout: 20000}).toEqual(['avril']); await page.waitForTimeout(500);
    const seen = await page.evaluate(() => window.vu.splice(0));
    expect(Math.max(...seen.map(v => v.shown.length)), 'jamais deux textes').toBeLessThanOrEqual(1);
    for (const id of ['janvier', 'avril']) { const tops = seen.filter(v => v.shown[0] === id).map(v => v.top); expect(tops.length, `${id} mesuré`).toBeGreaterThan(5); expect(Math.max(...tops) - Math.min(...tops), `${id} ne défile pas`).toBeLessThan(1); }
    await page.evaluate(() => document.querySelector('.mois a[href="#aout"]').click()); await onStop(page, 6);
    await expect.poll(() => page.evaluate(() => window.vu.at(-1).shown), {timeout: 20000}).toEqual(['aout']);
    const direct = await page.evaluate(() => window.vu.splice(0));
    expect([...new Set(direct.flatMap(v => v.shown))].sort(), 'rien des chapitres passés').toEqual(['aout', 'avril']);
    expect(direct.some(v => v.leg && v.leg[0] === 3 && v.leg[1] === 6), 'd’avril à août sans feuilleter').toBe(true);
  });

  test('lien choisi en plein trajet : rien ne saute, la page finit au bon chapitre ; fenêtre changée en route : le but reste le même', async ({page}) => {
    await openSteps(page, '#janvier');
    await onStop(page, 2);
    // Ce que voit la scène, image par image : étapes reliées, part parcourue, place de l'iPhone, voile du texte, opacité du titre quitté.
    await page.evaluate(() => { window.vu = []; window.parcellesScene.render = st => { window.vu.push({leg: st.leg, dx: st.dx, veil: st.text[3], left: Number(getComputedStyle(document.querySelector('#janvier h2')).opacity)}); }; });
    const link = id => page.evaluate(q => document.querySelector(`.mois a[href="${q}"]`).click(), id), along = () => page.evaluate(() => window.vu.splice(0));
    const smooth = list => list.slice(1).map((v, k) => [v, list[k]]).filter(([v, w]) => Math.abs(v.dx - w.dx) > 0.12 || Math.abs(v.veil - w.veil) > 0.4 || (v.leg[0] === w.leg[0] && v.leg[1] !== w.leg[1] && w.leg[2] > 0.2 && w.leg[2] < 0.8));
    await link('#avril'); await page.waitForTimeout(500); await link('#aout'); await onStop(page, 6, 'le second lien l’emporte');
    const first = await along(); expect(first.length).toBeGreaterThan(20); expect(smooth(first), 'un trajet neuf').toEqual([]);
    const gone = first.findIndex(v => v.left === 0); expect(gone).toBeGreaterThan(0); expect(first.slice(gone).every(v => v.left === 0), 'le texte quitté ne revient pas').toBe(true);
    // Trajet qui saute des chapitres : le lien suivant attend l'arrivée.
    await link('#octobre'); await page.waitForTimeout(400); await link('#mai'); await onStop(page, 4, 'le lien qui attendait'); expect(smooth(await along())).toEqual([]);
    const size = page.viewportSize(); await link('#juillet'); await page.waitForTimeout(300);
    await page.setViewportSize({width: size.width, height: Math.round(size.height * 0.85)}); await page.waitForTimeout(600); await onStop(page, 5, 'fenêtre changée en route');
  });

  test('un geste, une étape : au doigt aussi ; un geste à peine esquissé ou de côté ne change pas de chapitre', async ({page, isMobile}) => {
    test.skip(!isMobile, 'écran tactile');
    await openSteps(page, '#janvier');
    await onStop(page, 2);
    const cdp = await page.context().newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
    const swipe = async (dx, dy, pause = 16) => { await touch('touchStart', 200, 400); for (let i = 1; i <= 8; i++) { await touch('touchMove', 200 + dx * i / 8, 400 + dy * i / 8); await page.waitForTimeout(pause); } await touch('touchEnd'); };
    await swipe(0, -90); await onStop(page, 3, 'vers le haut : chapitre suivant');
    await swipe(4, -300); await onStop(page, 4, 'grand geste : une seule étape'); await page.waitForTimeout(600); expect(await stop(page)).toBe(4);
    await swipe(0, 120); await onStop(page, 3, 'vers le bas : chapitre précédent');
    await swipe(0, -12, 60); await page.waitForTimeout(900); expect(await stop(page)).toBe(3);
    await swipe(120, 4); await page.waitForTimeout(600); expect(await stop(page)).toBe(3);
    // Doigt posé pendant le trajet et gardé jusqu'à l'arrivée : la page ne recule pas, et le geste suivant compte.
    await swipe(0, -90); await page.waitForTimeout(200); await touch('touchStart', 200, 500); await touch('touchMove', 200, 492); await onStop(page, 4, 'arrivée, doigt posé');
    const rest = await page.evaluate(() => scrollY); await touch('touchMove', 200, 489); await page.waitForTimeout(100); expect(Math.abs(await page.evaluate(() => scrollY) - rest)).toBeLessThan(12);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', 200, 489 - i * 25); await page.waitForTimeout(16); } await touch('touchEnd'); await onStop(page, 5, 'même doigt, étape suivante');
  });

  test('entre les applis et les questions, la page se lit librement ; laissée entre deux chapitres, elle se pose', async ({page, isMobile}) => {
    await openSteps(page, '#septembre');
    await onStop(page, 7);
    await page.keyboard.press('PageDown'); await onStop(page, 8, 'arrivée sur les applis');
    if (!isMobile) { await page.mouse.move(500, 300); await page.waitForTimeout(400); await page.mouse.wheel(0, 260); await page.waitForTimeout(900); expect(await stop(page), 'défilement ordinaire').toBe(-1); }
    await page.evaluate(() => scrollTo({top: innerHeight * 2.4, behavior: 'instant'}));
    await expect.poll(async () => await stop(page) > 0, {timeout: 20000}).toBe(true);
    // Fenêtre redimensionnée, téléphone tourné : le chapitre à l'écran le reste.
    const at = await stop(page), size = page.viewportSize();
    await page.setViewportSize({width: size.width, height: size.height - 60}); await onStop(page, at, 'fenêtre changée');
  });

  test('arrivée directe sur la fin : la page se pose, le menu reste sombre sur la nuit', async ({page}) => {
    await openSteps(page, '#fin');
    await onStop(page, 10);
    await expect(page.locator('.barre')).not.toHaveClass(/sur-clair/);
    await expect(page.locator('#fin .bouton')).toBeInViewport();
  });

  test('en pause : on change de chapitre d’un coup, sans mouvement', async ({page}) => {
    await openSteps(page, '#mai');
    await onStop(page, 4);
    await page.locator('.pause').evaluate(b => b.click());
    await page.evaluate(() => { window.vues = new Set(); addEventListener('scroll', () => window.vues.add(Math.round(scrollY))); });
    await page.keyboard.press('PageDown'); await onStop(page, 5);
    expect(await page.evaluate(() => window.vues.size)).toBeLessThanOrEqual(1);
  });

  test('netteté : la scène a la définition de l’écran, à chaque densité', async ({page}) => {
    await openSteps(page);
    const [canvas, wanted, inner] = await page.evaluate(() => { const c = document.querySelector('canvas.scene, .scene canvas'), {size} = window.parcellesScene.stats(); return [c.width, Math.round(c.clientWidth * Math.min(3, devicePixelRatio)), size.inner[0]]; });
    expect(Math.abs(canvas - wanted)).toBeLessThanOrEqual(2);
    expect(inner).toBeGreaterThanOrEqual(canvas * 0.95);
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

  // Refaire une capture sans recaler ses découpes soulèverait des morceaux de texte au lieu des cartes.
  test('blocs soulevés : chaque découpe suit les bords d’une carte de sa capture', async ({page}) => {
    await page.goto('cgu.html');
    const ecarts = await page.evaluate(async () => {
      const {SCREENS} = await import('./site/saisons/mise-en-scene.js'), out = [];
      for (const {media, cuts} of SCREENS.filter(s => s.cuts.length)) {
        const image = await createImageBitmap(await (await fetch(`./site/ecrans/${media}.webp`)).blob()), k = image.width / 402;
        const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
        // Un bord : à 1,5 point près, la couleur change, au quart, à la moitié et aux trois quarts du côté.
        const bord = (x, y, dx, dy) => {
          const n = Math.round(1.5 * k), vu = Array.from({length: 2 * n + 1}, (_, i) => [...c.getImageData(Math.round(x * k) + (i - n) * dx, Math.round(y * k) + (i - n) * dy, 1, 1).data]);
          return Math.max(...[0, 1, 2].map(v => Math.max(...vu.map(q => q[v])) - Math.min(...vu.map(q => q[v])))) >= 8;
        };
        for (const [i, [x0, y0, x1, y1]] of cuts.entries()) for (const [nom, fixe, dx, dy] of [['haut', y0, 0, 1], ['bas', y1, 0, 1], ['gauche', x0, 1, 0], ['droite', x1, 1, 0]]) {
          if (![0.25, 0.5, 0.75].every(t => (dy ? bord(x0 + (x1 - x0) * t, fixe, 0, 1) : bord(fixe, y0 + (y1 - y0) * t, 1, 0)))) out.push(`${media}, bloc ${i + 1}, ${nom}`);
        }
      }
      return out;
    });
    expect(ecarts).toEqual([]);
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
    // Imprimée alors que la scène est en route, devant un seul chapitre : tous les textes sortent.
    await page.goto('about:blank'); await page.emulateMedia({forcedColors: 'none'}); await openSteps(page, '#aout'); await onStop(page, 6); await expect.poll(() => step(page), {timeout: 20000}).toBe(6);
    await page.emulateMedia({reducedMotion: 'no-preference', forcedColors: 'none', media: 'print'});
    await expect(page.locator('.scene')).toBeHidden();
    await expect(page.locator('#mai .texte')).toBeVisible();
    expect(await page.locator('.ouverture-texte > *, .chapitre .texte > *, .fin .texte > *').evaluateAll(all => all.filter(el => { const s = getComputedStyle(el); return s.display !== 'none' && (s.opacity !== '1' || s.visibility !== 'visible'); }).map(el => el.textContent.slice(0, 30)))).toEqual([]);
  });

  test('arrivée directe sur #tarifs : la section est en haut de l’écran', async ({page}) => {
    await openLive(page, `${PAGE}#tarifs`);
    await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('#tarifs').getBoundingClientRect().top)), {timeout: 15000}).toBeLessThan(3);
  });

  test('arrivée directe sur un chapitre : en place dès la première image, sur le fond du mois, l’écran de l’iPhone demandé une seule fois', async ({page}) => {
    const asked = []; page.on('request', r => r.url().endsWith('/facturation.webp') && asked.push(r.url()));
    // Relevé à chaque image, page lue : écart au chapitre, et fond du mois tant que la scène n'est pas prête.
    await page.addInitScript(() => { window.track = []; const look = () => { const box = document.readyState !== 'loading' && document.querySelector('#janvier'); if (box && window.track.length < 400) window.track.push([Math.abs(box.getBoundingClientRect().top), document.documentElement.classList.contains('pret'), Number(getComputedStyle(box, '::before').opacity)]); requestAnimationFrame(look); }; requestAnimationFrame(look); });
    await openLive(page, `${PAGE}#janvier`);
    await expect(page.locator('html')).toHaveClass(/pret/, {timeout: 20000});
    const track = await page.evaluate(() => window.track);
    expect(Math.max(...track.map(t => t[0])), 'la page n’a jamais défilé toute seule').toBeLessThan(3);
    expect(track.filter(t => !t[1]).every(t => t[2] === 1), 'fond du mois en attendant la scène').toBe(true);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('#janvier'), '::before').visibility), {timeout: 20000}).toBe('hidden');
    await expect(page.locator('html')).not.toHaveClass(/arrive/); expect(asked.length).toBe(1);
  });

  test('ouverture : le titre reste lisible pendant que la scène démarre ; la ferme d’exemple est à un geste', async ({page}) => {
    await page.addInitScript(() => { window.dim = 1; const look = () => { for (const el of document.querySelectorAll('.ouverture h1,.ouverture .mot')) window.dim = Math.min(window.dim, Number(getComputedStyle(el).opacity)); requestAnimationFrame(look); }; requestAnimationFrame(look); });
    await openLive(page);
    await expect.poll(() => page.evaluate(() => window.parcellesScene.stats().stay), {timeout: 30000}).toBeGreaterThan(0.4);
    expect(await page.evaluate(() => window.dim)).toBe(1);
    const link = page.locator('.ouverture .actions .lien'); await expect(link).toBeVisible(); await expect(link).toHaveAttribute('href', '../?ouvrir=exemple');
    expect((await link.innerText()).trim()).toMatch(/^Voir un(?:e ferme d’)? ?exemple$/);
  });

  test('« Essayer… » : le lien du chapitre est à l’écran, sous le doigt et au clavier, et celui des autres ne prend pas le toucher', async ({page}) => {
    await openLive(page);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#avril').scrollIntoView(); });
    await expect.poll(() => step(page), {timeout: 40000}).toBe(3);
    const place = id => page.locator(`${id} .essai`).evaluate(a => { const r = a.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return {hit: a.contains(top), tall: r.height >= 32, above: r.bottom <= document.querySelector('.mois a .nom').getBoundingClientRect().top, inside: r.x >= 0 && r.right <= innerWidth, seen: getComputedStyle(a).opacity === '1'}; });
    await expect.poll(() => place('#avril'), {timeout: 20000}).toEqual({hit: true, tall: true, above: true, inside: true, seen: true});
    expect((await place('#mai')).hit).toBe(false);
    // Au clavier : le lien d'un autre chapitre y mène.
    await page.locator('#janvier .essai').focus();
    await expect.poll(() => step(page), {timeout: 40000}).toBe(2);
    await expect.poll(async () => (await place('#janvier')).seen, {timeout: 20000}).toBe(true);
  });

  // 10.62.11 : l'appli ouvrait l'écran en empilant ses propres étapes ; il fallait 3 ou 4 « précédent » pour revenir au site.
  for (const [mois, vu] of [['janvier', '#modal-title'], ['avril', '#modal-title'], ['mai', '#view-herd.is-active']]) {
    test(`« Essayer… » (${mois}) puis « précédent » : un seul appui ramène au chapitre`, async ({page}) => {
      await page.emulateMedia({reducedMotion: 'reduce'});
      await page.goto(`${PAGE}#${mois}`);
      const go = async () => {
        await page.locator(`#${mois} .essai`).click();
        await page.waitForFunction(() => document.documentElement.classList.contains('is-demo') && !location.search, null, {timeout: 40000});
        await expect(page.locator(vu)).toBeVisible({timeout: 20000});
      };
      await go();
      await page.goBack();
      expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(`${new URL(PAGE, 'http://x').pathname}#${mois}`);
      // La ferme d'exemple est déjà ouverte, la fenêtre se ferme : même résultat. Un écran ouvert par le visiteur, lui, garde son étape.
      await go();
      await page.keyboard.press('Escape');
      await expect(page.locator('#modal-root.has-modal')).toHaveCount(0);
      if (mois === 'mai') {
        const before = await page.evaluate(() => location.hash);
        await page.locator('[data-view="map"]:visible, [data-view="work"]:visible, [data-view="space"]:visible').first().click();
        await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(before);
        await page.goBack();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(before);
      }
      await page.goBack();
      expect(page.url()).toContain(`accueil.html#${mois}`);
    });
  }

  test('vitrine des applis : l’iPhone en volume se retourne sur l’écran choisi', async ({page}) => {
    await openLive(page, `${PAGE}#applis`);
    await expect(page.locator('.vitrine')).toHaveClass(/volume/, {timeout: 40000});
    await page.getByRole('tab', {name: 'Marchés'}).click();
    await page.waitForTimeout(2500);
    await expect(page.getByRole('tabpanel')).toContainText('Cours agricoles');
    expect(await noOverflow(page)).toBe(true);
  });

  test('l’iPhone se tourne à la main : un tour, et l’appli voisine est à l’écran ; un petit geste le ramène', async ({page}) => {
    await openLive(page, `${PAGE}#applis`);
    await expect(page.locator('.vitrine')).toHaveClass(/volume/, {timeout: 40000});
    await page.locator('.vitrine').evaluate(el => { document.documentElement.style.scrollBehavior = 'auto'; el.scrollIntoView({block: 'center'}); });
    await page.waitForTimeout(400);
    const chosen = () => page.locator('.applis-liste [aria-selected=true]').textContent(), box = await page.locator('.vitrine').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    const drag = async far => { await page.mouse.move(x - far / 2, y); await page.mouse.down(); await page.mouse.move(x + far / 2, y, {steps: 14}); await page.waitForTimeout(150); await page.mouse.up(); };
    await drag(24); await page.waitForTimeout(900);
    expect(await chosen()).toBe('Champs');
    await drag(-Math.min(300, box.width * 0.8));
    await expect.poll(chosen).toBe('Troupeau');
    await expect(page.getByRole('tabpanel')).toContainText('carnet sanitaire', {timeout: 5000});
    await page.getByRole('button', {name: 'Appli précédente'}).click();
    await expect(page.getByRole('tabpanel')).toContainText('import PAC', {timeout: 5000});
    // Les huit textes restent dans la page.
    await expect(page.locator('.appli-fiche')).toHaveCount(8);
  });

  test('carte : toucher une parcelle l’ajoute au relevé, la retoucher l’enlève, au doigt comme au clavier', async ({page}) => {
    await openLive(page, `${PAGE}#demarrer`);
    const total = page.locator('[data-hectares]'), sum = () => page.evaluate(() => [...document.querySelectorAll('.parcelles .prise')].reduce((s, e) => s + Number(e.dataset.ha), 0).toFixed(1).replace('.', ','));
    await expect(page.locator('[data-parcelles]')).toHaveText('3 parcelles');
    const free = page.locator('.parcelles path:not(.prise)[data-ha^="6."]').first();
    await free.evaluate(el => { el.id = 'essai'; el.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 0})); });
    await expect(page.locator('[data-parcelles]')).toHaveText('4 parcelles');
    await expect(page.locator('#essai')).toHaveClass(/prise/);
    await expect(total).toHaveText(new RegExp(`^${await sum()}\\sha$`));
    await expect(page.locator('[data-annonce]')).toContainText('4 parcelles');
    await page.locator('#essai').focus(); await page.keyboard.press('Space');
    await expect(page.locator('[data-parcelles]')).toHaveText('3 parcelles');
    // Une seule étape de tabulation pour toute la carte ; les flèches vont à la voisine.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.parcelles [tabindex="0"]')).toHaveCount(1);
    expect(await page.evaluate(() => document.activeElement.closest('.parcelles') !== null && document.activeElement.id)).not.toBe('essai');
  });

  test('fin de page : à chaque hauteur de défilement, les lamelles de jour ne recouvrent ni le titre ni le bouton', async ({page}) => {
    for (const [width, height] of [[1440, 900], [402, 714]]) {
      await page.setViewportSize({width, height});
      await openLive(page);
      const covered = await page.evaluate(async () => {
        document.documentElement.style.scrollBehavior = 'auto';
        const top = document.querySelector('#fin').getBoundingClientRect().top + scrollY, bad = [];
        for (let k = -0.9; k <= 0.6; k += 0.1) {
          scrollTo(0, top + k * innerHeight);
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const low = Math.max(...[...document.querySelectorAll('.passage.bas i')].map(i => i.getBoundingClientRect().bottom)), title = document.querySelector('#fin h2').getBoundingClientRect().top;
          if (title < low - 1) bad.push([k.toFixed(1), Math.round(title), Math.round(low)]);
        }
        return bad;
      });
      expect(covered, `${width} × ${height}`).toEqual([]);
    }
  });

  test('ouverture : au survol d’une lamelle, les noms des mois restent entiers', async ({page}) => {
    await page.setViewportSize({width: 1440, height: 860});
    await openLive(page);
    await page.waitForTimeout(2500);
    await page.mouse.move(420, 770); await page.waitForTimeout(900);
    // Les étiquettes glissent avec les lamelles : la découpe du lien ne doit pas les rogner de côté.
    const cut = await page.evaluate(() => getComputedStyle(document.querySelector('.mois a')).clipPath);
    expect(cut).toMatch(/^inset\([^)]*-\d/);
  });

  test('ouverture : la légende ne touche ni le texte ni les boutons, sur les écrans d’ordinateur courants', async ({page}) => {
    await openLive(page);
    for (const [width, height] of [[1024, 600], [1280, 640], [1280, 720], [1366, 768], [1440, 700], [1536, 730], [1920, 950]]) {
      await page.setViewportSize({width, height});
      const hit = () => page.evaluate(() => {
        const box = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); }, note = document.querySelector('.legende');
        if (getComputedStyle(note).display === 'none') return [];
        const l = box(note), wide = l.right <= innerWidth && l.top >= document.querySelector('.barre').offsetHeight - 2 ? [] : ['hors de l’écran ou sous le menu'];
        return [...wide, ...[...document.querySelectorAll('.ouverture h1 .mot, .ouverture-texte > p, .ouverture .actions a')].filter(el => { const o = box(el); return l.left < o.right && l.right > o.left && l.top < o.bottom && l.bottom > o.top; }).map(el => el.className || el.tagName)];
      });
      await expect.poll(hit, {message: `${width} × ${height}`, timeout: 8000}).toEqual([]);
    }
  });

  test('chapitres : les douze lamelles restent au-dessus des mois, celles du chapitre allumées ; sur téléphone, un repère entier', async ({page}) => {
    await openLive(page);
    const go = async id => { await page.evaluate(q => { document.documentElement.style.scrollBehavior = 'auto'; const el = document.querySelector(q); scrollTo(0, el.getBoundingClientRect().top + scrollY + 60); }, id); await expect(page.locator(`.mois a[href="${id}"]`).first()).toHaveAttribute('aria-current', 'true', {timeout: 15000}); await page.waitForTimeout(900); };
    await go('#avril');
    const read = () => page.evaluate(() => [...document.querySelectorAll('.mois a')].map(a => { const s = getComputedStyle(a, '::before'); return [parseFloat(s.height), Number(s.opacity) > 0.9]; }));
    await expect.poll(async () => (await read()).filter(b => b[1]).length, {timeout: 8000}).toBe(3);
    const bars = await read(); expect(Math.max(...bars.map(b => b[0]))).toBe(bars[8][0]); expect(Math.min(...bars.map(b => b[0]))).toBe(bars[2][0]);
    await page.setViewportSize({width: 375, height: 667});
    for (const [id, said] of [['#octobre', 'oct. – nov.'], ['#septembre', 'sept.']]) {
      await go(id);
      const mark = await page.locator('.curseur').evaluate(el => { const r = el.getBoundingClientRect(); return {text: el.textContent, left: r.left, right: r.right}; });
      expect(mark.text).toBe(said); expect(mark.left).toBeGreaterThanOrEqual(0); expect(mark.right).toBeLessThanOrEqual(375);
    }
  });

  test('tarifs : toucher la quatrième lamelle, c’est être quatre ; le clavier et le rythme de paiement suivent', async ({page}) => {
    await openLive(page, `${PAGE}#tarifs`);
    const said = page.locator('[data-combien]');
    await page.locator('.barres i').nth(3).click();
    await expect(said).toHaveText(/^4 personnes\s: Équipe, 29\s€ par mois$/); await expect(page.locator('[data-plan=team]')).toHaveClass(/choisi/); await expect(page.locator('.barres .la')).toHaveCount(4);
    await page.locator('#personnes').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await expect(said).toHaveText(/^6 personnes\s: ETA/); await expect(page.locator('#personnes')).toHaveAttribute('aria-valuetext', /ETA, 59\s€ par mois/);
    await page.keyboard.press('Home'); await page.getByRole('button', {name: 'À l’année'}).click();
    await expect(said).toHaveText(/^1 personne\s: Solo, 10\s€ par mois$/);
  });

  test('fin sur téléphone : l’iPhone ouvert reste visible au-dessus du pied de page', async ({page}) => {
    await page.setViewportSize({width: 375, height: 667}); await openLive(page);
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, document.documentElement.scrollHeight); });
    const room = await page.evaluate(() => document.querySelector('.pied').getBoundingClientRect().top - document.querySelector('#fin .actions').getBoundingClientRect().bottom);
    expect(room).toBeGreaterThan(130);
  });

  test('vos données : le dessin suit la ligne lue, au bureau comme au téléphone', async ({page}) => {
    for (const size of [{width: 1440, height: 860}, {width: 390, height: 700}]) {
      await page.setViewportSize(size); await openLive(page);
      for (const state of ['telephone', 'reseau', 'compte', 'jamais']) {
        await page.evaluate(q => { document.documentElement.style.scrollBehavior = 'auto'; const r = document.querySelector(`dl [data-etat=${q}]`).getBoundingClientRect(); scrollTo(0, r.top + scrollY + r.height / 2 - innerHeight * (innerWidth < 760 ? 0.64 : 0.56)); }, state);
        await expect(page.locator('.donnees')).toHaveAttribute('data-etat', state);
      }
      expect(await noOverflow(page)).toBe(true);
    }
  });

  test('petits écrans : les lamelles restent sous le texte, l’en-tête tient sur une ligne', async ({page}) => {
    for (const [width, height] of [[844, 390], [874, 340], [390, 844], [402, 714], [320, 640]]) {
      await page.setViewportSize({width, height});
      await openLive(page);
      await page.waitForTimeout(2600);
      const at = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        const text = [...document.querySelectorAll('.ouverture .mot, .ouverture-texte > p:first-of-type, .ouverture .actions a, .gratuit')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect());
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
      await expect(page.getByRole('tabpanel').getByRole('link', {name: `Essayer ${await tab.textContent()}`})).toBeVisible();
    }
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    // Menu lisible sur les sections claires, même sans 3D.
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#tarifs').scrollIntoView(); });
    await expect(page.locator('.barre')).toHaveClass(/sur-clair/);
    expect(await noOverflow(page)).toBe(true);
  });
});
