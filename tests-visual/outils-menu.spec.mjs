// Tous les outils du menu (10.62.15) : chacun s'ouvre sur téléphone et sur ordinateur sans erreur, sans texte qui
// déborde, sans page plus large que l'écran, et laisse un moyen de revenir. La liste vient de profile-menu.js et
// d'apps.js : un nouvel outil est contrôlé sans toucher à ce fichier.
// 10.65.0 : un outil ouvre toujours une page entière avec sa flèche, jamais une feuille ; la feuille sert à saisir.
// 10.64.0 : le titre qui s'ouvre est mot pour mot le libellé touché, le nom d'un onglet se retrouve en titre, et tous
// les boutons principaux ont la même couleur dans toutes les applis. 10.69.0 : sauf le « + », à la couleur de son appli.
// Origine : « Matériel », première ligne du menu, plantait depuis la 10.56 sans qu'aucun test ne l'ouvre.
import {test, expect} from '@playwright/test';
import {EXTRA_ITEMS, PROFILE_GROUPS, normalizeQuery} from '../profile-menu.js';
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
  // La ferme d'exemple se charge après l'ouverture : le délai suit une machine chargée, il ne mesure rien.
  await expect(page.locator('#demo-banner')).toBeVisible({timeout: 20000});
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

// Libellé de chaque outil tel que le menu l'affiche.
const libelles = page => page.evaluate(async () => {
  const {ctx} = await import('./app-context.js');
  document.querySelector('[data-action="open-profile-menu"]').click();
  for (let i = 0; i < 40 && !document.querySelector('.pm-all'); i++) await new Promise(ok => setTimeout(ok, 100));
  const noms = Object.fromEntries([...document.querySelectorAll('.pm-all [data-action], .pm-all [data-view]')].map(e => [e.dataset.focus ? 'gloves' : e.dataset.action || e.dataset.view, e.querySelector('strong').textContent.trim()]));
  ctx.closeModal();
  return noms;
});

const releve = page => page.evaluate(() => {
  const vu = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const net = e => (e.innerText || '').replace(/\s+/g, ' ').trim();
  const modale = document.querySelector('#modal-root.has-modal .modal');
  const pleinEcran = document.querySelector('.field-mode-overlay'); // mode terrain, tournée du jour
  const racine = modale || pleinEcran || document.querySelector('.view.is-active');
  const pied = modale ? [...modale.querySelectorAll('.modal-footer button, .modal-footer a')].filter(vu) : [];
  // Texte plus large que son bouton : mesuré sur le texte lui-même, scrollWidth ignore un texte centré qui dépasse des deux côtés.
  const deborde = b => { const z = document.createRange(); z.selectNodeContents(b); const t = z.getBoundingClientRect(), r = b.getBoundingClientRect(); return t.width > r.width + 1 || t.height > r.height + 1; };
  // Nom de l'écran : son titre, l'onglet intérieur choisi, ou la liste rappelée sous le titre (Planning).
  const titre = modale ? modale.querySelector('#modal-title') : [...(racine?.querySelectorAll('h1, h2') || [])].find(vu);
  const jeton = nom => { const z = document.createElement('i'); z.style.color = `var(${nom})`; document.body.append(z); const c = getComputedStyle(z).color; z.remove(); return c; };
  const accent = jeton('--accent'), appli = jeton('--app-accent'), attendu = b => (b.matches('.nav-plus, .sidebar-new-work, .app-space-plus') ? appli : accent);
  return {
    noms: [titre, ...(racine?.querySelectorAll('[role="tab"][aria-selected="true"], #work-scope .filter-chip') || [])].filter(Boolean).map(e => net(e).replace(/ ×$/, '')),
    couleurs: [...new Set([...document.querySelectorAll('.button.primary:not([disabled]), .nav-plus')].filter(vu).filter(b => getComputedStyle(b).backgroundColor !== attendu(b)).map(net))],
    ouvert: Boolean(modale || pleinEcran) || !document.querySelector('#view-today.is-active'),
    erreurs: [...document.querySelectorAll('#toast-root .toast.error')].map(net).filter(t => !/connexion|réseau|hors ligne/i.test(t)),
    messages: document.querySelectorAll('#toast-root .toast').length,
    texte: net(racine),
    retour: modale || pleinEcran ? Boolean([...racine.querySelectorAll('[data-action="close-modal"], .modal-close, #close-field, [data-dr="close"]')].some(vu)) : true,
    deborde: pied.filter(deborde).map(net),
    piedHaut: pied.filter(b => b.getBoundingClientRect().height > 64).map(net),
    large: document.documentElement.scrollWidth - innerWidth,
    fenetre: Boolean(modale),
    page: Boolean(modale?.classList.contains('page')),
    // Ordinateur : le menu de gauche se touche encore, et la page commence à son bord.
    menu: (() => {
      const menu = document.querySelector('.desktop-sidebar');
      if (!menu || !vu(menu)) return false;
      const touche = b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
      return [...menu.querySelectorAll('.sidebar-app')].filter(vu).every(touche) && (!modale || modale.getBoundingClientRect().left >= menu.getBoundingClientRect().right - 1);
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
    const defauts = [], noms = await libelles(page);
    expect(Object.keys(noms).length).toBeGreaterThan(60);
    for (const id of ids) {
      plantages.length = 0;
      await ouvrir(page, id);
      const item = EXTRA_ITEMS[id], nom = noms[item && id !== 'gloves' ? item.action || item.view : id], garde = keepsNav((item || {action: id}).action);
      // Un module peut arriver après l'écran de son appli : on relit jusqu'à ce que le bon écran soit posé, 4 s au plus.
      let r = await releve(page);
      const pose = () => (!nom || id === 'gloves' || r.noms.includes(nom)) && (!r.fenetre || !garde || (telephone ? r.barre : r.menu));
      for (let i = 0; i < 16 && !pose(); i++) { await page.waitForTimeout(250); r = await releve(page); }
      if (plantages.length) defauts.push(`${id} : plante (${plantages.join(' ; ')})`);
      // Un message qui explique l'absence de réseau est la bonne réponse ici (voir releve) ; tout autre est un défaut.
      if (r.erreurs.length) defauts.push(`${id} : message d'erreur « ${r.erreurs.join(' ; ')} »`);
      if (!r.ouvert && !r.erreurs.length && !r.messages) defauts.push(`${id} : rien ne s'ouvre`);
      if (telephone && r.fenetre && r.barre !== garde) defauts.push(`${id} : barre du bas ${r.barre ? 'visible sur un formulaire' : 'cachée'}`);
      if (!telephone && r.fenetre && !r.menu && garde) defauts.push(`${id} : menu de gauche caché`);
      if (nom && id !== 'gloves' && r.ouvert && !r.noms.includes(nom)) defauts.push(`${id} : on touche « ${nom} », il s'ouvre « ${r.noms.join(' › ')} »`);
      if (r.couleurs.length) defauts.push(`${id} : bouton principal d'une autre couleur « ${r.couleurs.join(' », « ')} »`);
      // L'éditeur de facture prend toute la page sur ordinateur, avec l'aperçu à côté : c'est voulu.
      if (r.fenetre && id !== 'new-invoice' && r.page !== garde) defauts.push(`${id} : ${r.page ? 'page pour un formulaire' : 'feuille pour un outil'}`);
      if (!r.retour) defauts.push(`${id} : aucun moyen de revenir`);
      if (/\bundefined\b|\bNaN\b|\[object /.test(r.texte)) defauts.push(`${id} : valeur technique affichée`);
      if (r.deborde.length) defauts.push(`${id} : texte qui déborde du bouton « ${r.deborde.join(' », « ')} »`);
      if (telephone && r.piedHaut.length) defauts.push(`${id} : bouton du bas sur plus de deux lignes « ${r.piedHaut.join(' », « ')} »`);
      if (r.large > 1) defauts.push(`${id} : page plus large que l'écran de ${r.large} px`);
    }
    expect(defauts).toEqual([]);
  });
}

test('onglets des applis : le nom de l’onglet se retrouve en titre, et le repère garde la couleur de l’appli', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('iphone'), 'barre du bas : téléphone');
  const defauts = [], mots = t => normalizeQuery(t).split(' ');
  for (const app of APPS) for (const onglet of app.tabs.filter(t => t.action)) {
    await page.evaluate(id => { location.hash = `#app/${id}`; }, app.id);
    const barre = page.locator('.app-nav').locator('visible=true');
    await barre.getByRole('button', {name: onglet.label, exact: true}).click();
    await expect(page.locator('#modal-root .modal')).toBeVisible();
    await page.waitForTimeout(250);
    const r = await releve(page);
    if (!r.noms.some(n => mots(onglet.label).every(m => mots(n).includes(m)))) defauts.push(`${app.title} › ${onglet.label} : il s'ouvre « ${r.noms.join(' › ')} »`);
    await page.locator('#modal-root .modal-close, #modal-root .modal-back').first().click();
    await expect(page.locator('#modal-root .modal')).toHaveCount(0);
  }
  expect(defauts).toEqual([]);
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

test('menu de gauche dans un outil : on change d’outil ou d’appli d’un clic, et il revient à sa place', async ({page}, info) => {
  test.skip(info.project.name !== 'bureau-clair', 'menu de gauche : ordinateur');
  const menu = page.locator('.desktop-sidebar');
  for (const height of [700, 800, 900]) {
    await page.setViewportSize({width: 1366, height});
    // Les noms des applis se lisent en entier, et les onglets tiennent sans défiler.
    expect(await menu.evaluate(e => ({defile: e.scrollHeight - e.clientHeight, coupes: [...e.querySelectorAll('.sidebar-app>span:last-child')].filter(n => n.scrollWidth > n.clientWidth).map(n => n.textContent)})), `${height} px`)
      .toEqual({defile: 0, coupes: []});
  }
  await ouvrir(page, 'open-treasury');
  await expect(menu.locator('#sidebar-app-nav [aria-current="page"]')).toHaveText('Trésorerie');
  await menu.getByRole('button', {name: 'Stocks'}).click();
  await expect(page.locator('#modal-title')).toHaveText('Stocks');
  await expect(menu.locator('#sidebar-app-nav [aria-current="page"]')).toHaveText('Stocks');
  await menu.getByRole('button', {name: 'Matériel'}).click();
  await expect(page.locator('#modal-root .modal')).toHaveCount(0);
  await expect(page.locator('#view-space')).toBeVisible();
  await expect(menu.locator('[data-app-title]')).toHaveText('Matériel');
  expect(await page.evaluate(() => document.querySelector('.desktop-sidebar').closest('#modal-root'))).toBe(null);
  // Un formulaire garde l'écran pour lui : le menu, inerte, reste dessous.
  await ouvrir(page, 'new-equipment');
  await expect(page.locator('#modal-root .desktop-sidebar')).toHaveCount(0);
});

// 10.68 : en-tête des outils sur une ligne, le message posé en haut recouvrait les onglets de la Facturation.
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
