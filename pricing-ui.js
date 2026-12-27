// 10.46, refondu en 10.54 (phase 6) : écran « Mon forfait » (Plus › Compte & application, bulle de la pastille d'initiales,
// après la création ou l'adhésion d'une exploitation). Chargé à la demande (lazy-modules.js).
// Principes : fonctions principales sur chaque carte, le reste dans un tableau à part ; prix gros et lisibles ;
// forfait du milieu mis en avant (couleur d'accent) ; bascule mensuel / annuel avec l'économie affichée ;
// boutons qui disent ce qui se passe ; récapitulatif daté avant de commencer l'essai.
// Essai : carte bancaire demandée au début via Stripe Checkout (page du prestataire, jamais de champ de carte ici),
// résiliable avant la fin. Tant que PAYMENT_READY est faux, le bouton de carte reste désactivé (startCheckout à fournir).
// Où vit le forfait : exploitation locale → preferences.subscription ; exploitation cloud → document workspaces/{id}
// (champ subscription, écrit par le propriétaire seul, lu par l'admin), recopié dans preferences.subscription pour le hors-ligne.
import {escapeHtml as e} from './utils.js';
import {loadSheet} from './lazy-styles.js';
import {PLANS, COMPARISON, REASSURANCE, PRICES_PROVISIONAL, PAYMENT_READY, ANNUAL_MONTHS_PAID, TRIAL_MONTHS, canCancelTrial, cancelTrial, planPrice, formatPrice, priceNote, ctaLabel,
  isSubscription, subscriptionStatus, subscriptionSummary, needsTrialReminder, bubbleFor, trialTerms} from './pricing.js';

const CHECK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7"/></svg>';

function cell(value) {
  if (value === true) return `<td class="n">${CHECK}<span class="sr-only">Inclus</span></td>`;
  if (value === false) return '<td class="n"><span aria-hidden="true">–</span><span class="sr-only">Non inclus</span></td>';
  return `<td class="n">${e(value)}</td>`;
}

function priceHtml(plan, cycle) {
  const p = planPrice(plan, cycle);
  return `<span class="pricing-amount">${e(formatPrice(p.perMonth))}</span><span class="pricing-period">/ mois</span>`;
}

/** L'offre de forfait n'arrive d'elle-même qu'après ce nombre de travaux notés. */
const OFFER_AFTER_WORKS = 5;
const sameChoice = (plan, cycle, current) => Boolean(current && plan.id === current.plan && cycle === current.cycle);

/** Bouton d'une carte : forfait actuel (désactivé), changement de périodicité, changement de forfait ou essai. */
export function buttonLabel(plan, cycle, {current = null, canChoose = true} = {}) {
  if (sameChoice(plan, cycle, current)) return 'Votre forfait actuel';
  if (canChoose && current && plan.id === current.plan) return cycle === 'annual' ? 'Passer au paiement annuel' : 'Passer au paiement mensuel';
  return ctaLabel(plan, {current, canChoose});
}

function cardHtml(plan, cycle, opts) {
  const disabled = !opts.canChoose || sameChoice(plan, cycle, opts.current);
  const isCurrent = opts.current?.plan === plan.id;
  return `<article class="pricing-card${plan.popular ? ' is-popular' : ''}${isCurrent ? ' is-current' : ''}" data-plan="${e(plan.id)}" aria-labelledby="pricing-${e(plan.id)}">
    ${isCurrent ? '<p class="pricing-badge is-current">Votre forfait</p>' : plan.popular ? '<p class="pricing-badge">Recommandé</p>' : ''}
    <h3 id="pricing-${e(plan.id)}" class="pricing-name">${e(plan.name)}</h3>
    <p class="pricing-price" data-price>${priceHtml(plan, cycle)}</p>
    <p class="pricing-note" data-note>${e(priceNote(plan, cycle))}</p>
    <p class="pricing-pitch">${e(plan.pitch)}</p>
    <ul class="pricing-features">${plan.highlights.map(item => `<li>${CHECK}<span>${e(item)}</span></li>`).join('')}</ul>
    <button type="button" class="button ${plan.popular ? 'primary pricing-cta-accent' : 'secondary'} pricing-cta" data-pricing-choose="${e(plan.id)}"${disabled ? ' disabled' : ''}>${e(buttonLabel(plan, cycle, opts))}</button>
  </article>`;
}

const INTRO = {
  created: `Votre exploitation est prête. Choisissez votre forfait : les ${TRIAL_MONTHS} premiers mois sont offerts, résiliables avant la fin.`,
  start: `Parcelles passe aux forfaits. Choisissez le vôtre : les ${TRIAL_MONTHS} premiers mois sont offerts, résiliables avant la fin.`
};
const NOT_OWNER_INTRO = 'Le forfait de cette exploitation n’est pas encore choisi : c’est son propriétaire qui le fait.';

const dateFr = time => new Date(time).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});

function currentHtml(sub, {now, members, cloud, canChoose = false}) {
  if (!isSubscription(sub)) return '';
  const status = subscriptionStatus(sub, {now, members});
  const total = Math.max(1, sub.trialEndsAt - sub.startedAt);
  const used = Math.min(100, Math.max(0, Math.round((now - sub.startedAt) / total * 100)));
  const days = status.daysLeft ? `${status.daysLeft} jour${status.daysLeft > 1 ? 's' : ''} d’essai restant${status.daysLeft > 1 ? 's' : ''}` : 'Dernier jour d’essai';
  const left = status.state === 'trial' ? `${days} · premier débit le ${dateFr(sub.trialEndsAt)} sauf résiliation`
    : status.state === 'canceled' ? `${days} · essai résilié, rien ne sera débité`
    : `Engagement jusqu’au ${dateFr(sub.commitmentEndsAt)}`;
  const cancel = canChoose && canCancelTrial(sub, {now}) ? `<button type="button" class="button secondary pricing-cancel" data-pricing-cancel>Résilier l’essai avant le ${e(dateFr(sub.trialEndsAt))}</button>` : '';
  const users = cloud && members ? `<p class="pricing-current-users${status.overLimit ? ' is-over' : ''}">${members} utilisateur${members > 1 ? 's' : ''}${Number.isFinite(status.plan.users) ? ` sur ${status.plan.users} prévus` : ''}${status.overLimit ? ` : le forfait ${e(status.upgrade.name)} convient mieux.` : ''}</p>` : '';
  return `<section class="pricing-current" aria-label="Votre forfait">
    <p class="pricing-current-title">${e(subscriptionSummary(sub, {now}))}</p>
    <div class="pricing-meter" role="progressbar" aria-label="Avancement de l’essai" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${used}"><span style="width:${used}%"></span></div>
    <p class="pricing-current-left">${e(left)}</p>${users}${cancel}
  </section>`;
}

export function pricingBodyHtml(cycle = 'monthly', {current = null, canChoose = true, reason = '', now = Date.now(), members = 0, cloud = false} = {}) {
  const savings = planPrice(PLANS.find(p => p.popular), 'annual').savingsPerYear;
  const shown = isSubscription(current) ? current : null;
  // Essai résilié : les cartes se comportent comme sans forfait (reprendre un forfait repasse par la carte bancaire).
  const opts = {current: shown && !shown.canceledAt ? shown : null, canChoose};
  const intro = shown || !reason ? '' : canChoose ? INTRO[reason] || '' : NOT_OWNER_INTRO;
  return `<div class="pricing" data-cycle="${e(cycle)}">
    ${intro ? `<p class="pricing-intro">${e(intro)}</p>` : ''}
    ${currentHtml(shown, {now, members, cloud, canChoose})}
    ${canChoose ? '' : '<p class="notice info pricing-owner">Seul le propriétaire de l’exploitation choisit et change le forfait.</p>'}
    ${!PAYMENT_READY ? '<p class="notice info pricing-provisional">Le paiement par carte n’est pas encore ouvert : l’essai pourra commencer dès son ouverture. En attendant, rien n’est facturé et toutes les fonctions restent accessibles.</p>' : PRICES_PROVISIONAL ? '<p class="notice info pricing-provisional">Prix provisoires.</p>' : ''}
    <fieldset class="pricing-cycle"><legend class="sr-only">Périodicité du paiement</legend>
      <label><input type="radio" name="pricing-cycle" value="monthly"${cycle === 'monthly' ? ' checked' : ''}><span>Mensuel</span></label>
      <label><input type="radio" name="pricing-cycle" value="annual"${cycle === 'annual' ? ' checked' : ''}><span>Annuel <b class="pricing-save">${12 - ANNUAL_MONTHS_PAID} mois offerts</b></span></label>
    </fieldset>
    <p class="pricing-save-line" data-save-line>${e(saveLine(cycle, savings))}</p>
    <div class="pricing-grid">${PLANS.map(plan => cardHtml(plan, cycle, opts)).join('')}</div>
    <ul class="pricing-reassurance">${REASSURANCE.map(text => `<li>${CHECK}<span>${e(text)}</span></li>`).join('')}</ul>
    <details class="pricing-compare"><summary>Comparer toutes les fonctions</summary>
      <div class="pricing-scroll"><table class="pricing-table"><thead><tr><th scope="col">Fonction</th>${PLANS.map(p => `<th scope="col" class="n">${e(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${COMPARISON.map(([label, ...values]) => `<tr><th scope="row">${e(label)}</th>${values.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
    </details>
  </div>`;
}

function saveLine(cycle, savings) {
  return cycle === 'annual'
    ? `Avec l’annuel, le forfait Équipe vous fait économiser ${formatPrice(savings)} par an.`
    : `Passez à l’annuel : ${12 - ANNUAL_MONTHS_PAID} mois offerts, soit ${formatPrice(savings)} économisés par an sur le forfait Équipe.`;
}

// Ouverture de Stripe Checkout (mode abonnement, carte seulement, essai de 90 jours) : à fournir quand le Worker de paiement existera.
const noCheckout = async () => { throw new Error('Le paiement par carte n’est pas encore ouvert.'); };

export function createPricingUI({modal, closeModal = () => {}, toast = () => {}, store = null, state = () => store?.view?.() || {}, getSync = () => null, doc = globalThis.document, now = () => Date.now(), paymentReady = PAYMENT_READY, startCheckout = noCheckout} = {}) {
  let cycle = 'monthly';
  let members = 0;
  let bubbleResize = null;

  // Exploitation cloud active (connectée, document lu) ou exploitation locale.
  function context() {
    const sync = getSync();
    const prefs = state().preferences || {};
    const cloud = Boolean(sync?.status?.connected && sync.workspaceId && sync.workspace);
    const remote = cloud ? sync.workspace.subscription : undefined;
    const raw = cloud ? remote : prefs.subscription;
    // Essai résilié et terminé : plus de forfait.
    const sub = isSubscription(raw) && subscriptionStatus(raw, {now: now()}).state !== 'none' ? raw : null;
    return {sync, prefs, cloud, owner: !cloud || sync.role === 'owner', sub};
  }

  const blocked = () => Boolean(store?.isDemo || store?.tabReadOnly);

  async function countMembers(ctx) {
    if (!ctx.cloud) return 0;
    try { members = (await ctx.sync.listMembers()).length; } catch { /* hors ligne : on garde le dernier compte */ }
    return members;
  }

  async function save(sub) {
    const ctx = context();
    if (ctx.cloud) await ctx.sync.setSubscription(sub);
    await store?.setPreferences({subscription: sub, subscriptionOfferAt: now()});
  }

  function confirmChoice(planId) {
    const ctx = context();
    const plan = PLANS.find(p => p.id === planId);
    // Reprise après résiliation (essai pas encore fini) : mêmes dates d'essai, carte redemandée.
    const {sub, lines} = trialTerms(planId, cycle, {now: now(), previous: ctx.sub});
    const change = Boolean(ctx.sub && !ctx.sub.canceledAt);
    const label = change ? (ctx.sub.plan === planId ? buttonLabel(plan, cycle, {current: ctx.sub}) : `Passer à ${plan.name}`) : 'Renseigner ma carte bancaire';
    const waiting = !change && !paymentReady;
    const body = change
      ? '<p>Les dates de l’essai et de l’engagement ne changent pas. Le nouveau prix s’applique au premier débit.</p>'
      : `<ul class="pricing-terms">${lines.map(line => `<li>${CHECK}<span>${e(line)}</span></li>`).join('')}</ul>`
        + (waiting ? '<p class="notice info pricing-waiting">Paiement par carte bientôt disponible : l’essai pourra commencer dès son ouverture.</p>' : '');
    modal(change ? `Passer à ${plan.name}` : `Essai ${plan.name} : ${TRIAL_MONTHS} mois offerts`, `${formatPrice(planPrice(plan, cycle).perMonth)} par mois${cycle === 'annual' ? ', payé à l’année' : ''} après l’essai.`,
      `${body}<p class="form-error" role="alert"></p>`,
      `<button type="button" class="button secondary" data-pricing-back>Revenir aux forfaits</button><button type="button" class="button primary" data-pricing-confirm${waiting ? ' disabled' : ''}>${e(label)}</button>`, 'small');
    const root = doc.querySelector('#modal-root');
    root?.querySelector('[data-pricing-back]')?.addEventListener('click', () => open());
    root?.querySelector('[data-pricing-confirm]')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        // Nouvel essai : la page de paiement du prestataire enregistre la carte ; le forfait est inscrit à son retour.
        if (!change) { await startCheckout({plan: planId, cycle, sub}); return; }
        await save(sub);
        closeModal();
        toast(`Forfait ${plan.name} enregistré.`, 'success');
        refreshBubble();
      } catch (error) {
        button.disabled = false;
        const box = root.querySelector('.form-error');
        if (box) box.textContent = error?.message || 'Le forfait n’a pas pu être enregistré. Réessayez.';
      }
    });
  }

  function confirmCancel() {
    const ctx = context();
    if (!canCancelTrial(ctx.sub, {now: now()})) return;
    const end = dateFr(ctx.sub.trialEndsAt);
    modal('Résilier l’essai ?', `Vous gardez Parcelles jusqu’au ${end}.`,
      `<ul class="pricing-terms"><li>${CHECK}<span>Rien ne sera débité sur votre carte.</span></li><li>${CHECK}<span>Toutes les fonctions restent accessibles jusqu’au ${e(end)}.</span></li><li>${CHECK}<span>Vos données restent à vous : export complet à tout moment.</span></li></ul><p class="form-error" role="alert"></p>`,
      '<button type="button" class="button secondary" data-pricing-back>Garder mon essai</button><button type="button" class="button danger" data-pricing-cancel-confirm>Résilier l’essai</button>', 'small');
    const root = doc.querySelector('#modal-root');
    root?.querySelector('[data-pricing-back]')?.addEventListener('click', () => open());
    root?.querySelector('[data-pricing-cancel-confirm]')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await save(cancelTrial(context().sub, {now: now()}));
        closeModal();
        toast(`Essai résilié : rien ne sera débité. Parcelles reste accessible jusqu’au ${end}.`, 'success');
        refreshBubble();
      } catch (error) {
        button.disabled = false;
        const box = root.querySelector('.form-error');
        if (box) box.textContent = error?.message || 'La résiliation n’a pas pu être enregistrée. Réessayez.';
      }
    });
  }

  // Changement de périodicité : seuls les prix et les boutons changent, en place, avec un court flou (pas de nouveau rendu).
  function update(root, opts) {
    root.dataset.cycle = cycle;
    for (const card of root.querySelectorAll('[data-plan]')) {
      const plan = PLANS.find(p => p.id === card.dataset.plan);
      const price = card.querySelector('[data-price]');
      price.innerHTML = priceHtml(plan, cycle);
      price.classList.remove('is-swapping'); void price.offsetWidth; price.classList.add('is-swapping');
      card.querySelector('[data-note]').textContent = priceNote(plan, cycle);
      const button = card.querySelector('[data-pricing-choose]');
      button.textContent = buttonLabel(plan, cycle, opts);
      button.disabled = !opts.canChoose || sameChoice(plan, cycle, opts.current);
    }
    root.querySelector('[data-save-line]').textContent = saveLine(cycle, planPrice(PLANS.find(p => p.popular), 'annual').savingsPerYear);
  }

  async function open({reason = ''} = {}) {
    await loadSheet('pricing.css');
    const ctx = context();
    if (ctx.sub && !reason) cycle = ctx.sub.cycle;
    const opts = {current: ctx.sub && !ctx.sub.canceledAt ? ctx.sub : null, canChoose: ctx.owner && !blocked()};
    const title = ctx.sub ? 'Mon forfait' : 'Choisissez votre forfait';
    const render = () => pricingBodyHtml(cycle, {...opts, current: ctx.sub, reason, now: now(), members, cloud: ctx.cloud});
    modal(title, ctx.sub ? 'Votre forfait, votre essai et les autres formules.' : `${TRIAL_MONTHS} mois offerts, puis engagement d’un an.`, render(),
      `<button type="button" class="button secondary" data-action="close-modal">${ctx.sub || !opts.canChoose ? 'Fermer' : 'Choisir plus tard'}</button>`, 'large');
    const root = doc.querySelector('.pricing');
    if (!root) return;
    root.querySelector('.pricing-cycle')?.addEventListener('change', event => {
      if (event.target?.name !== 'pricing-cycle') return;
      cycle = event.target.value === 'annual' ? 'annual' : 'monthly';
      update(root, opts);
    });
    root.addEventListener('click', event => {
      if (event.target.closest('[data-pricing-cancel]')) { confirmCancel(); return; }
      const button = event.target.closest('[data-pricing-choose]');
      if (button && !button.disabled) confirmChoice(button.dataset.pricingChoose);
    });
    if (ctx.cloud && ctx.sub) {
      const before = members;
      await countMembers(ctx);
      if (members !== before && doc.querySelector('.pricing') === root) {
        const fresh = doc.createElement('div');
        fresh.innerHTML = currentHtml(ctx.sub, {now: now(), members, cloud: true, canChoose: opts.canChoose});
        const section = root.querySelector('.pricing-current');
        if (section && fresh.firstElementChild) section.replaceWith(fresh.firstElementChild);
      }
    }
  }

  function removeBubble() {
    doc.querySelectorAll('.pricing-bubble').forEach(node => node.remove());
    if (bubbleResize) globalThis.removeEventListener?.('resize', bubbleResize);
    bubbleResize = null;
  }

  // Bulle accrochée sous la pastille d'initiales de l'en-tête (propriétaire seulement).
  async function refreshBubble() {
    const ctx = context();
    const bubble = !blocked() && ctx.owner ? bubbleFor(ctx.sub, {now: now(), members, dismissedAt: Number(ctx.prefs.planBubbleDismissedAt) || 0, paymentReady}) : null;
    removeBubble();
    const header = doc.querySelector('.app-header');
    const chip = header?.querySelector('.profile-chip');
    if (!bubble || !header || !chip) return;
    await loadSheet('pricing.css');
    const node = doc.createElement('div');
    node.className = 'pricing-bubble';
    node.innerHTML = `<button type="button" class="pricing-bubble-main" data-action="open-pricing"><strong>${e(bubble.title)}</strong><small>${e(bubble.text)}</small></button>`
      + '<button type="button" class="pricing-bubble-close" data-pricing-bubble-close aria-label="Masquer ce rappel pendant 7 jours"><span aria-hidden="true">×</span></button>';
    header.append(node);
    const place = () => {
      const h = header.getBoundingClientRect(), c = chip.getBoundingClientRect();
      node.style.right = `${Math.max(8, Math.round(h.right - c.right))}px`;
      node.style.setProperty('--pricing-arrow', `${Math.max(12, Math.round(c.width / 2) - 7)}px`);
    };
    place();
    if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) node.animate?.([{opacity: 0, transform: 'translateY(-6px)'}, {opacity: 1, transform: 'none'}], {duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)'});
    bubbleResize = place;
    globalThis.addEventListener?.('resize', bubbleResize);
    node.querySelector('[data-pricing-bubble-close]').addEventListener('click', async () => {
      removeBubble();
      await store?.setPreferences({planBubbleDismissedAt: now()});
    });
  }

  /**
   * Au lancement et après la création ou l'adhésion d'une exploitation : recopie le forfait cloud, propose une fois le choix
   * du forfait quand l'appli a servi (toujours après une création ou une adhésion), si le paiement est ouvert, rappelle la fin de l'essai, place la bulle.
   */
  async function check({reason = ''} = {}) {
    if (blocked()) return;
    const ctx = context();
    const local = isSubscription(ctx.prefs.subscription) && subscriptionStatus(ctx.prefs.subscription, {now: now()}).state !== 'none' ? ctx.prefs.subscription : null;
    if (ctx.cloud) {
      if (ctx.sub && JSON.stringify(ctx.sub) !== JSON.stringify(local)) await store?.setPreferences({subscription: ctx.sub});
      // Exploitation créée depuis un espace local qui avait déjà un forfait : le propriétaire le reporte sur le cloud.
      else if (!ctx.sub && local && ctx.owner) await ctx.sync.setSubscription(local).catch(() => {});
      else if (!ctx.sub && local && !ctx.owner) await store?.setPreferences({subscription: null});
    }
    const fresh = context();
    if (fresh.cloud && fresh.owner && fresh.sub && fresh.sub.plan !== 'pro') await countMembers(fresh);
    const modalOpen = Boolean(doc.querySelector('#modal-root .modal'));
    const prefs = state().preferences || {};
    // Une offre arrive quand l'appli a rendu service (premiers travaux notés), et seulement si l'on peut y souscrire.
    const works = (state().interventions || []).filter(w => w && !w.deletedAt).length;
    const firstOffer = !fresh.sub && !prefs.subscriptionOfferAt && prefs.onboardingComplete && works >= OFFER_AFTER_WORKS;
    if (paymentReady && !fresh.sub && (reason === 'created' || reason === 'joined' || (firstOffer && !modalOpen))) {
      await store?.setPreferences({subscriptionOfferAt: now()});
      if (reason !== 'joined' || !fresh.owner) await open({reason: reason || 'start'});
    } else if (fresh.owner && fresh.sub && needsTrialReminder(fresh.sub, prefs.trialRemindedFor, {now: now()})) {
      await store?.setPreferences({trialRemindedFor: fresh.sub.trialEndsAt});
      const status = subscriptionStatus(fresh.sub, {now: now()});
      const end = new Date(fresh.sub.trialEndsAt).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long'});
      const price = formatPrice(planPrice(status.plan, fresh.sub.cycle).billed);
      toast(`Votre essai ${status.plan.name} se termine ${status.daysLeft ? `le ${end}` : 'aujourd’hui'} : ${price} seront alors débités. Pas convaincu ? Résiliez avant dans « Mon forfait ».`, 'info', {label: 'Mon forfait', run: () => open()}, {persist: true});
    }
    await refreshBubble();
  }

  return {open, check, refreshBubble};
}

