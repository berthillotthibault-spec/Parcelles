// 10.68 : le registre 2027 de bout en bout. L'accueil dit ce qui manque, chaque manque se corrige sur place, un cahier
// papier se recopie ligne par ligne, et le contrôle finit par un dossier PDF.
import {expect, test} from '@playwright/test';

const pret = page => page.waitForFunction(() => document.documentElement.dataset.appReady === '1', null, {timeout: 30000});
const app = (page, fn, arg) => page.evaluate(async ({src, value}) => { const {ctx} = await import('./app-context.js'); return (0, eval)(`(${src})`)(ctx, value); }, {src: fn.toString(), value: arg});

test.describe('Registre 2027', () => {
  test.beforeEach(async ({page, context, baseURL}, info) => {
    test.skip(info.project.name.endsWith('sombre'), 'parcours fonctionnel : un thème suffit');
    const origin = new URL(baseURL).origin;
    await context.route(/^https?:\/\//, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.clock.setFixedTime(new Date('2027-05-12T08:30:00+02:00'));
    await page.goto('index.html?ouvrir=exemple', {waitUntil: 'load'}); await pret(page);
    await expect(page.locator('#demo-banner')).toBeVisible();
  });
  const abimer = page => app(page, async ctx => {
    const works = ctx.state().interventions.filter(w => w.isPhytosanitary && w.status === 'Terminé' && w.date.startsWith('2027'));
    await ctx.store.upsertMany('interventions', works.map(w => ({...w, amm: '', product: 'Désherbex'})), {label: 'Essai'});
    return works.length;
  });

  test('un registre complet ne prend aucune place à l’accueil', async ({page}) => {
    await expect(page.locator('#today-work-list')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator('#home-register')).toBeHidden();
  });

  test('l’accueil dit ce qui manque, et une seule saisie complète tous les traitements du produit', async ({page}) => {
    const n = await abimer(page); expect(n).toBeGreaterThan(0);
    const carte = page.locator('#home-register');
    await expect(carte).toBeVisible(); await expect(carte).toContainText('Registre 2027'); await expect(carte).toContainText('n° AMM');
    await carte.getByRole('button', {name: /Compléter/}).click();
    const fenetre = page.locator('#modal-root .modal');
    await expect(fenetre).toContainText(`0 prêt sur ${n}`);
    const manque = fenetre.locator('.pr-fix').filter({hasText: 'n° AMM'});
    await expect(manque.locator('input')).toHaveCount(1);
    await manque.locator('input').fill('12'); await manque.getByRole('button', {name: 'Enregistrer'}).click();
    await expect(manque.locator('.form-error')).toContainText('7 chiffres');
    await manque.locator('input').fill('9990001'); await manque.getByRole('button', {name: 'Enregistrer'}).click();
    await expect(fenetre).toContainText(`${n} prêts sur ${n}`);
    await expect(fenetre.locator('.pr-fix')).toHaveCount(0);
    await fenetre.locator('.modal-close, .modal-back').first().click();
    await expect(carte).toBeHidden();
  });

  test('« Plus tard » retire la carte sans rien changer au registre', async ({page}) => {
    await abimer(page);
    await page.locator('#home-register').getByRole('button', {name: 'Plus tard'}).click();
    await expect(page.locator('#home-register')).toBeHidden();
    await page.reload({waitUntil: 'load'}); await pret(page); await page.waitForTimeout(800);
    await expect(page.locator('#home-register')).toBeHidden();
  });

  test('un cahier papier se recopie ligne par ligne, prêt pour l’export', async ({page}) => {
    await app(page, ctx => { const b = document.createElement('button'); b.dataset.action = 'open-legal-register'; document.body.append(b); b.click(); b.remove(); });
    const fenetre = page.locator('#modal-root .modal');
    await fenetre.getByRole('button', {name: /Recopier un registre papier/}).click();
    const f = page.locator('#pr-cform'); await expect(f).toBeVisible();
    await f.locator('[name="date"]').fill('2027-03-02');
    await f.locator('[name="product"]').fill('Fongix');
    await f.getByRole('button', {name: 'Enregistrer'}).or(fenetre.getByRole('button', {name: /Enregistrer la ligne/})).first().click();
    await expect(f.locator('.form-error')).toBeVisible();
    const noms = await f.locator('.pr-cparcel').allInnerTexts(); expect(noms.length).toBeGreaterThan(3);
    await f.locator('.pr-cparcel').nth(0).click(); await f.locator('.pr-cparcel').nth(1).click();
    await f.locator('[name="amm"]').fill('9990001'); await f.locator('[name="dose"]').fill('1,5');
    await fenetre.getByRole('button', {name: /Enregistrer la ligne/}).click();
    await expect(page.locator('.pr-clines li')).toHaveCount(1);
    await expect(page.locator('.pr-clines')).toContainText('Fongix');
    // La ligne suivante : la date reste, le produit déjà saisi ramène son AMM, sa dose et son unité.
    await expect(f.locator('[name="date"]')).toHaveValue('2027-03-02'); await expect(f.locator('[name="product"]')).toHaveValue('');
    await f.locator('[name="product"]').fill('Fongix'); await f.locator('[name="product"]').blur();
    await expect(f.locator('[name="amm"]')).toHaveValue('9990001'); await expect(f.locator('[name="dose"]')).toHaveValue('1,5');
    const lignes = await app(page, ctx => ctx.state().interventions.filter(w => w.copiedFrom === 'papier').length);
    expect(lignes).toBe(2);
    const large = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); expect(large).toBeLessThanOrEqual(0);
  });

  test('le contrôle montre d’abord ce qui est à faire et finit par un dossier PDF', async ({page}) => {
    await abimer(page);
    await app(page, ctx => { const b = document.createElement('button'); b.dataset.action = 'open-compliance'; document.body.append(b); b.click(); b.remove(); });
    const fenetre = page.locator('#modal-root .modal'); await expect(fenetre).toContainText('Prêt pour un contrôle');
    const rangs = await fenetre.locator('.compliance-row:visible').evaluateAll(l => l.map(e => ['is-ko', 'is-warn', 'is-unknown', 'is-ok'].findIndex(c => e.classList.contains(c))));
    expect(rangs.length).toBeGreaterThan(0); expect(Math.max(...rangs), 'à jour et non suivis repliés').toBeLessThanOrEqual(1);
    await expect(fenetre.locator('details.compliance-rest')).toHaveCount(2);
    const phyto = fenetre.locator('[data-check="phyto"]');
    const [fichier] = await Promise.all([page.waitForEvent('download'), fenetre.getByRole('button', {name: 'Dossier PDF'}).click()]);
    expect(fichier.suggestedFilename()).toMatch(/^dossier-controle.*\.pdf$/);
    const {readFile} = await import('node:fs/promises'); const pdf = await readFile(await fichier.path());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(pdf.length).toBeGreaterThan(4000);
    await phyto.getByRole('button', {name: 'Compléter'}).click();
    await expect(fenetre.locator('.pr-fix').first()).toBeVisible();
  });
});
