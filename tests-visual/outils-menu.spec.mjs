// Tous les outils du menu (10.62.15) : chacun s'ouvre sur téléphone et sur ordinateur sans erreur, sans texte qui
// déborde, sans page plus large que l'écran, et laisse un moyen de revenir. La liste vient de profile-menu.js et
// d'apps.js : un nouvel outil est contrôlé sans toucher à ce fichier.
// Origine : « Matériel », première ligne du menu, plantait depuis la 10.56 sans qu'aucun test ne l'ouvre.
import {test, expect} from '@playwright/test';
import {EXTRA_ITEMS, PROFILE_GROUPS} from '../profile-menu.js';
import {APPS, keepsNav} from '../apps.js';

const menu = PROFILE_GROUPS.map(g => ({title: g.title, ids: [...new Set(g.ids)]}));
const vus = new Set(menu.flatMap(g => g.ids));
const applis = [...new Set(APPS.flatMap(a => [...a.tools, ...a.tabs.map(t => t.action), a.plus?.action]))].filter(id => id && !vus.has(id));
const GROUPES = [...menu, {title: 'Barres et outils des applis', ids: applis}];

test.beforeEach(async ({page, context, baseURL}, info) => {
  test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
  test.setTimeout(150000);
  const origin = new URL(baseURL).origin;
  // Hors ligne vers l'extérieur : un outil sans réseau doit le dire, jamais planter.
  await context.route(/^https?:\/\//, route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await page.goto('index.html?ouvrir=exemple', {waitUntil: 'load'});
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
  await expect(page.locator('#demo-banner')).toBeVisible();
});

// Revient à l'accueil, fenêtre fermée et messages effacés, puis touche l'outil comme le ferait sa ligne de menu.
async function ouvrir(page, id) {
  const {action = '', view = ''} = EXTRA_ITEMS[id] || {action: id};
  await page.evaluate(async () => {
    const {ctx} = await import('./app-context.js');
    ctx.closeModal(); ctx.closeFieldMode();
    document.querySelector('#day-route [data-dr="close"]')?.click();
    if (location.hash !== '#today') location.hash = '#today';
  });
  await page.waitForFunction(() => !document.querySelector('#modal-root.has-modal, .field-mode-overlay') && document.querySelector('#view-today.is-active'), null, {timeout: 10000});
  await page.evaluate(({action, view}) => {
    document.querySelector('#toast-root').replaceChildren();
    const b = document.createElement('button');
    b.type = 'button'; b.hidden = true;
    if (action) b.dataset.action = action; else b.dataset.view = view;
    document.body.append(b); b.click(); b.remove();
  }, {action, view});
  // Modules chargés à la demande : on attend l'écran ou un message, puis que le contenu se pose.
  await page.waitForFunction(() => document.querySelector('#modal-root.has-modal .modal, .field-mode-overlay, #toast-root .toast') || !document.querySelector('#view-today.is-active'), null, {timeout: 10000}).catch(() => {});
  await page.waitForTimeout(350);
}

const releve = page => page.evaluate(() => {
  const vu = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const net = e => (e.innerText || '').replace(/\s+/g, ' ').trim();
  const modale = document.querySelector('#modal-root.has-modal .modal');
  const pleinEcran = document.querySelector('.field-mode-overlay'); // mode terrain, tournée du jour
  const racine = modale || pleinEcran || document.querySelector('.view.is-active');
  const pied = modale ? [...modale.querySelectorAll('.modal-footer button, .modal-footer a')].filter(b => vu(b) && !b.closest('.foot-more:not([open])')) : [];
  // Texte plus large que son bouton : mesuré sur le texte lui-même, scrollWidth ignore un texte centré qui dépasse des deux côtés.
  const deborde = b => { const z = document.createRange(); z.selectNodeContents(b); const t = z.getBoundingClientRect(), r = b.getBoundingClientRect(); return t.width > r.width + 1 || t.height > r.height + 1; };
  return {
    ouvert: Boolean(modale || pleinEcran) || !document.querySelector('#view-today.is-active'),
    erreurs: [...document.querySelectorAll('#toast-root .toast.error')].map(net).filter(t => !/connexion|réseau|hors ligne/i.test(t)),
    messages: document.querySelectorAll('#toast-root .toast').length,
    texte: net(racine),
    retour: modale || pleinEcran ? Boolean([...racine.querySelectorAll('[data-action="close-modal"], .modal-close, #close-field, [data-dr="close"]')].some(vu)) : true,
    deborde: pied.filter(deborde).map(net),
    piedHaut: pied.filter(b => b.getBoundingClientRect().height > 64).map(net),
    large: document.documentElement.scrollWidth - innerWidth,
    fenetre: Boolean(modale),
    // 10.64.0, règle unique d'écran : un outil est une page, on en sort par « ‹ », une action principale et le reste dans « ⋯ ».
    page: Boolean(modale?.classList.contains('page')),
    titre: net(modale?.querySelector('#modal-title') || {}),
    fermer: pied.filter(b => /^Fermer$/.test(net(b))).length,
    boutons: pied.length,
    piedPart: modale?.querySelector('.modal-footer') ? modale.querySelector('.modal-footer').getBoundingClientRect().height / innerHeight : 0,
    astuces: modale ? modale.querySelectorAll('.help-tip').length : 0,
    lateral: (() => {
      const menu = document.querySelector('.desktop-sidebar'), b = menu?.querySelector('.nav-item[data-view="today"]') && [...menu.querySelectorAll('.nav-item')].find(vu);
      if (!b) return false;
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && (!modale || modale.getBoundingClientRect().left >= menu.getBoundingClientRect().right - 1);
    })(),
    // Barre du bas : touchable sur ses deux premiers onglets, et rien de la fenêtre ne passe dessous.
    barre: (() => {
      const nav = [...document.querySelectorAll('.primary-nav')].find(vu);
      if (!nav) return false;
      const touche = b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
      return [...nav.querySelectorAll('.nav-item')].filter(vu).every(touche) && (!modale || modale.getBoundingClientRect().bottom <= nav.getBoundingClientRect().top + 1);
    })()
  };
});

for (const {title, ids} of GROUPES) {
  test(`outils du menu : ${title}`, async ({page}, info) => {
    const telephone = info.project.name.startsWith('iphone');
    const plantages = [];
    page.on('pageerror', e => plantages.push(e.message));
    const defauts = [];
    let astuces = 0;
    for (const id of ids) {
      plantages.length = 0;
      await ouvrir(page, id);
      const r = await releve(page);
      if (plantages.length) defauts.push(`${id} : plante (${plantages.join(' ; ')})`);
      // Un message qui explique l'absence de réseau est la bonne réponse ici (voir releve) ; tout autre est un défaut.
      if (r.erreurs.length) defauts.push(`${id} : message d'erreur « ${r.erreurs.join(' ; ')} »`);
      if (!r.ouvert && !r.erreurs.length && !r.messages) defauts.push(`${id} : rien ne s'ouvre`);
      if (telephone && r.fenetre && r.barre !== keepsNav((EXTRA_ITEMS[id] || {action: id}).action)) defauts.push(`${id} : barre du bas ${r.barre ? 'visible sur un formulaire' : 'cachée'}`);
      const outil = keepsNav((EXTRA_ITEMS[id] || {action: id}).action);
      if (r.fenetre && r.fermer) defauts.push(`${id} : « Fermer » en double dans le pied`);
      if (r.fenetre && outil && !r.page) defauts.push(`${id} : l'outil s'ouvre en feuille au lieu d'une page`);
      if (r.fenetre && outil && r.boutons > 2) defauts.push(`${id} : ${r.boutons} boutons en pied, deux au plus et le reste dans « ⋯ »`);
      if (telephone && r.fenetre && outil && r.piedPart > .13) defauts.push(`${id} : le pied prend ${Math.round(r.piedPart * 100)} % de l'écran`);
      if (!telephone && r.fenetre && outil && !r.lateral) defauts.push(`${id} : la barre latérale disparaît`);
      astuces += r.astuces;
      if (!r.retour) defauts.push(`${id} : aucun moyen de revenir`);
      if (/\bundefined\b|\bNaN\b|\[object /.test(r.texte)) defauts.push(`${id} : valeur technique affichée`);
      if (r.deborde.length) defauts.push(`${id} : texte qui déborde du bouton « ${r.deborde.join(' », « ')} »`);
      if (telephone && r.piedHaut.length) defauts.push(`${id} : bouton du bas sur plus de deux lignes « ${r.piedHaut.join(' », « ')} »`);
      if (r.large > 1) defauts.push(`${id} : page plus large que l'écran de ${r.large} px`);
    }
    if (astuces > 1) defauts.push(`${astuces} astuces le même jour : une au plus`);
    expect(defauts).toEqual([]);
  });
}

test('un nom, un écran : deux outils différents ne portent jamais le même titre', async ({page}, info) => {
  test.setTimeout(60000);
  test.skip(!info.project.name.startsWith('iphone'), 'les titres sont les mêmes sur ordinateur');
  const titres = new Map();
  for (const id of ['open-materiel-hub', 'materiel-engins', 'open-phyto-register', 'open-legal-register', 'open-statistics', 'open-farm', 'open-markets', 'open-market-news', 'open-market-calendar', 'open-forum', 'open-suggestions', 'open-clients', 'open-client-requests']) {
    await ouvrir(page, id);
    const {titre} = await releve(page);
    titres.set(titre, [...(titres.get(titre) || []), id]);
  }
  // Un seul écran « Clients », celui de la facturation : il en porte le titre.
  expect([...titres].filter(([, ids]) => ids.length > 1)).toEqual([]);
  expect([...titres.keys()]).toEqual(expect.arrayContaining(['Résultats', 'Ma ferme']));
});

test('un outil ouvert depuis un autre : « ‹ » y ramène, puis à la page', async ({page}, info) => {
  test.setTimeout(60000);
  await ouvrir(page, 'open-statistics');
  const titre = page.locator('#modal-title'), retour = page.locator('#modal-root .modal-back');
  await page.locator('#modal-root .foot-more > summary').click();
  await page.locator('#modal-root .foot-more [data-action="open-stock"]').click();
  await expect(titre).toHaveText('Stocks');
  await retour.click();
  await expect(titre).toHaveText('Résultats');
  await retour.click();
  await expect(page.locator('#modal-root .modal')).toHaveCount(0);
  // La barre (du bas ou latérale) ne laisse pas de trace : on change d'écran, on ne s'enfonce pas.
  await ouvrir(page, 'open-stock');
  const barre = info.project.name.startsWith('iphone') ? page.locator('.primary-nav').locator('visible=true') : page.locator('.desktop-sidebar');
  await barre.getByRole('button', {name: 'Marges'}).click();
  await expect(titre).toHaveText('Marges par culture');
  await retour.click();
  await expect(page.locator('#modal-root .modal')).toHaveCount(0);
});

test('barre du bas dans un outil : on change d’écran d’un toucher, et elle revient à sa place', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('iphone'), 'barre du bas : téléphone');
  const barre = page.locator('.primary-nav').locator('visible=true');
  await ouvrir(page, 'open-rotations');
  await expect(page.locator('#modal-title')).toHaveText('Assolement');
  await barre.getByRole('button', {name: 'Carte'}).click();
  await expect(page.locator('#view-map')).toBeVisible();
  await expect(page.locator('#modal-root .modal')).toHaveCount(0);
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Carte');
  expect(await page.evaluate(() => document.querySelector('.primary-nav').parentElement.id !== 'modal-root')).toBe(true);
  // Dans une autre appli, l'onglet de l'outil ouvert est marqué, et l'on passe à un autre outil sans repasser par l'accueil.
  await ouvrir(page, 'open-treasury');
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Trésorerie');
  await barre.getByRole('button', {name: 'Stocks'}).click();
  await expect(page.locator('#modal-title')).toHaveText('Stocks');
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Stocks');
  await page.locator('#modal-root .modal-back').click();
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Accueil');
  // Les onglets intérieurs de Facturation et ceux de la barre restent d'accord.
  await ouvrir(page, 'open-invoices');
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Suivi');
  await page.locator('#bh-tab-clients').click();
  await expect(barre.locator('[aria-current="page"]')).toHaveText('Clients');
  // Un formulaire ouvert depuis un outil couvre la barre ; elle revient avec l'outil.
  await page.keyboard.press('Escape');
  await ouvrir(page, 'open-equipment');
  await page.locator('#modal-root [data-action="new-equipment"]').first().click();
  await expect(page.locator('#modal-title')).toHaveText('Nouveau matériel');
  await expect(page.locator('#modal-root .primary-nav')).toHaveCount(0);
});

// 10.64 : les noms des applis poussaient « Modules » sous le pied de la barre latérale, à la hauteur d'un portable courant.
test('ordinateur de 800 px de haut : applis nommées, toutes les entrées de la barre latérale visibles', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('bureau'), 'barre latérale : ordinateur seulement');
  await page.setViewportSize({width: 1280, height: 800});
  const {limite, entrees, coupes, rangees} = await page.evaluate(() => {
    const vu = s => [...document.querySelectorAll(s)].filter(el => el.checkVisibility());
    const apps = vu('#sidebar-apps .sidebar-app'), haut = el => Math.round(el.querySelector('.sidebar-app-icon').getBoundingClientRect().top);
    return {limite: document.querySelector('.sidebar-foot').getBoundingClientRect().top, entrees: vu('.desktop-sidebar .nav-item').map(el => [el.textContent.trim(), Math.round(el.getBoundingClientRect().bottom)]),
      coupes: apps.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim()), rangees: [...new Set(apps.map(haut))].length, n: apps.length};
  });
  expect(entrees.length).toBeGreaterThan(3); expect(entrees.filter(([, bas]) => bas > limite + 1)).toEqual([]);
  expect(coupes).toEqual([]); expect(rangees, 'pictogrammes alignés, trois par rangée').toBe(3);
});

// 10.64 : en-tête des outils sur une ligne, le message posé en haut recouvrait les onglets de la Facturation.
test('téléphone : un message dans un outil ne couvre ni les onglets, ni le bouton principal, ni la barre', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('iphone14'), 'téléphone seulement');
  for (const [id, dessous] of [['open-invoices', '.bh-tabs'], ['open-legal-register', '.modal-footer > .button']]) {
    await ouvrir(page, id);
    await expect(page.locator(`#modal-root ${dessous}`).first()).toBeVisible();
    await page.evaluate(async () => { const {ctx} = await import('./app-context.js'); ctx.toast('Réglages enregistrés.'); });
    const message = page.locator('.toast-region > *').first();
    await expect(message).toBeInViewport({ratio: .98});
    const couverts = await message.evaluate((el, cible) => { const m = el.getBoundingClientRect();
      return ['.modal-header', cible, '.primary-nav', '.app-nav'].filter(s => [...document.querySelectorAll(`#modal-root ${s}`)].some(x => { const r = x.getBoundingClientRect(); return x.checkVisibility() && r.height && r.top < m.bottom && r.bottom > m.top; })); }, dessous);
    expect(couverts, id).toEqual([]);
  }
});

// Seuls boutons de cette fenêtre : l'astuce du jour et l'aide repliée. Ils passaient pour des commandes, puis disparaissaient.
test('une fenêtre sans commande défile au clavier, avec ou sans l’astuce du jour', async ({page}) => {
  for (const passage of ['première ouverture', 'astuce déjà vue']) {
    await ouvrir(page, 'open-sync');
    const corps = page.locator('#modal-root .modal-body');
    await expect(corps, passage).toHaveAttribute('tabindex', '0');
    await corps.evaluate(el => { el.style.maxHeight = '120px'; el.focus(); });
    await page.keyboard.press('End');
    await expect.poll(() => corps.evaluate(el => el.scrollTop), {message: passage}).toBeGreaterThan(0);
  }
});
