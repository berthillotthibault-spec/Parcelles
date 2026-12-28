// Vue Troupeau (n° 160) : onglet de premier niveau qui agrège le pâturage, le registre du troupeau et le carnet
// sanitaire existants. Actions rapides, lots au pré (« Jour N »), animaux au bâtiment, « À venir » sur 14 jours,
// et feuille « Déplacer · lot » qui passe par moveGrazingLot / endGrazingSession (grazing-records.js).
// Module différé (clé herdHome de lazy-modules.js) ; logique dans herd-home.js.
import {html, raw} from './safe-html.js';
import {icon} from './ui.js';
import {herdLots, animalsInside, herdHeadline, herdUpcoming, moveDestinations} from './herd-home.js';
import {moveGrazingLot, endGrazingSession, grazingReentryAlert} from './grazing-records.js';
import {filterAnimals} from './herd.js';
import {longOpenLots} from './grazing.js';
import {herdWatch} from './herd-watch.js';
import {foldRows, splitUpcoming} from './herd-refonte-model.js';

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
// « Autres outils » (repliés) : les mêmes outils que le menu Outils de l'appli, sans en retirer.
const MORE_TOOLS = [
  ['open-herd-health', 'Carnet sanitaire', 'Soins, délais d’attente et prophylaxie'],
  ['open-forage', 'Bilan fourrager', 'Stocks en t MS, besoins d’hivernage et coupes d’herbe'],
  ['open-herd-economics', 'Atelier bovin', 'Marge, UGB et coût de l’herbe'],
  ['open-herd-import', 'Import CSV', 'Inventaire du portail éleveur (BDNI)'],
];
// Ligne « À venir » (même bouton, mêmes data-action qu'avant).
const eventRow = e => html`<button type="button" class="herd-event" data-action="${e.action}"${e.id ? html` data-id="${e.id}"` : ''}>
          ${dayBlock(e.date)}<span class="herd-event-text"><b>${e.title}</b>${e.sub ? html`<small>${e.sub}</small>` : ''}</span></button>`;
const dayBlock = iso => {
  const d = new Date(`${iso}T12:00:00`);
  return html`<span class="herd-date"><small>${d.toLocaleDateString('fr-FR', {weekday: 'short'}).replace('.', '')}</small><b>${d.getDate()}</b></span>`;
};

export function createHerdHomeUI({store, state, modal, closeModal, toast, todayIso, cultureColor = () => 'var(--brand)', doc = document}) {
  let pendingAlert = null;
  let moving = false;

  function render(root = doc.getElementById('herd-home')) {
    if (!root) return;
    const data = state(), today = todayIso();
    const lots = herdLots(data, {today}), inside = animalsInside(data, {today}), upcoming = herdUpcoming(data, {today});
    // Plein champ : premier événement dans la tuile « Maintenant » ; Terroir épuré + : liste complète.
    const champ = doc.documentElement?.dataset?.style === 'champ';
    const {now, rest} = splitUpcoming(upcoming, {champ}), shownEvents = foldRows(rest, 2);
    const long = new Set(longOpenLots(data, {date: today}).map(l => l.id));
    let watch = [];
    try {watch = herdWatch(data, {today});} catch {watch = [];}
    // Un animal par ligne (son point le plus grave, la liste est déjà triée), autres points comptés à part.
    const byAnimal = new Map();
    for (const w of watch) byAnimal.set(w.animalId, [...(byAnimal.get(w.animalId) || []), w]);
    const animalsToWatch = [...byAnimal.values()];
    if (!root.dataset.stillBound) {
      root.dataset.stillBound = '1';
      root.addEventListener('click', event => {
        const id = event.target.closest('[data-herd-still]')?.dataset.herdStill;
        if (!id) return;
        // « Toujours là » : écrit sur le passage (synchronisé) ; à défaut de droit d'écriture, réglage de cet appareil.
        const session = (state().grazingSessions || []).find(s => s.id === id), day = todayIso();
        const local = () => store.setPreferences({grazingStillThere: {...(state().preferences?.grazingStillThere || {}), [id]: day}});
        (session ? store.upsert('grazingSessions', {...session, stillThereAt: day}, {label: 'Lot toujours au pré'}).catch(local) : local())
          .then(() => render(root)).catch(error => toast(error.message, 'error'));
      });
    }
    const summary = doc.getElementById('herd-summary');
    // Sous-titre de la maquette : « 62 têtes · 2 lots au pré · 3 vêlages attendus » ; sans animal, le libellé d'avant.
    const out = lots.reduce((sum, l) => sum + l.n, 0), total = out + inside.length;
    const calvings = upcoming.filter(e => e.title.startsWith('Vêlage')).length;
    if (summary) summary.textContent = total ? `${plural(total, 'tête', 'têtes')} · ${plural(lots.length, 'lot au pré', 'lots au pré')} · ${plural(calvings, 'vêlage attendu', 'vêlages attendus')}` : herdHeadline(data, {today});
    root.innerHTML = String(html`
      <div class="herd-top"><button type="button" class="text-button herd-register" data-action="open-herd">Registre des animaux</button></div>
      ${now ? html`<section class="herd-now" aria-labelledby="herd-now-title"><p class="herd-now-kicker" id="herd-now-title">Maintenant</p>
        <b class="herd-now-title">${now.title}</b>${now.sub ? html`<small class="herd-now-sub">${now.sub}</small>` : ''}
        <button type="button" class="herd-now-button" data-action="${now.action}"${now.id ? html` data-id="${now.id}"` : ''}>Ouvrir</button></section>` : ''}
      <div class="herd-actions" role="group" aria-label="Actions rapides">
        <button type="button" class="herd-action" data-action="herd-pick" data-kind="calving">${raw(icon('herd', {size: 22}))}<b>Vêlage</b><small>Naissance</small></button>
        <button type="button" class="herd-action" data-action="open-herd-health">${raw(icon('shield', {size: 22}))}<b>Soin</b><small>Traitement</small></button>
        <button type="button" class="herd-action" data-action="herd-pick" data-kind="weighing">${raw(icon('ruler', {size: 22}))}<b>Pesée</b><small>Poids</small></button>
      </div>
      <section class="herd-section" aria-labelledby="herd-lots-title"><h2 id="herd-lots-title" class="herd-h" tabindex="-1">Lots</h2>
        ${lots.length ? lots.map(l => html`<article class="herd-lot herd-lot-row"><div class="herd-lot-main">
          <div class="herd-lot-head"><span class="herd-badge is-out"><b>${l.n}</b><small>${l.n > 1 ? 'têtes' : 'tête'}</small></span>
            <span class="herd-lot-text"><b>${l.name}</b><small>${l.parcelName} · depuis le ${new Date(`${l.startDate}T12:00:00`).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})}</small></span></div>
          <p class="herd-lot-days">Jour ${l.days} au pré</p>
          ${long.has(l.id) ? html`<p class="herd-lot-days">Ouvert depuis longtemps : encore au pré ? <button type="button" class="text-button" data-herd-still="${l.id}">Toujours là</button></p>` : ''}
          </div><button type="button" class="herd-lot-button" data-action="herd-move" data-id="${l.id}">Déplacer le lot</button></article>`)
        : html`<p class="herd-empty">Aucun lot au pré.</p>`}
        ${inside.length ? html`<article class="herd-lot herd-lot-row"><div class="herd-lot-main">
          <div class="herd-lot-head"><span class="herd-badge"><b>${inside.length}</b><small>${inside.length > 1 ? 'têtes' : 'tête'}</small></span>
            <span class="herd-lot-text"><b>Au bâtiment</b><small>${plural(inside.length, 'animal enregistré', 'animaux enregistrés')} hors d’un lot au pré</small></span></div>
          </div><button type="button" class="herd-lot-button" data-action="new-grazing">Mettre au pré</button></article>` : ''}
      </section>
      <section class="herd-section" aria-labelledby="herd-next-title"><h2 id="herd-next-title" class="herd-h">À venir <small class="herd-h-note">· 14 jours</small></h2>
        ${upcoming.length ? html`<div class="herd-events">${shownEvents.visible.map(eventRow)}</div>
        ${shownEvents.hidden ? html`<details class="herd-fold"><summary>+ ${plural(shownEvents.hidden, 'autre', 'autres')}</summary><div class="herd-events">${rest.slice(2).map(eventRow)}</div></details>` : ''}`
        : html`<p class="herd-empty">Rien de prévu dans les 14 prochains jours.</p>`}
      </section>
      ${animalsToWatch.length ? html`<details class="herd-section herd-fold" aria-labelledby="herd-watch-title"><summary id="herd-watch-title" class="herd-h">À surveiller · ${plural(animalsToWatch.length, 'animal', 'animaux')}</summary>
        <div class="herd-events">${animalsToWatch.slice(0, 5).map(([w, ...more]) => html`<button type="button" class="herd-event herd-watch is-${w.level}" data-action="open-herd-animal" data-id="${w.animalId}"><span class="herd-event-text"><b>${w.label}</b><small>${w.text.slice(w.label.length + 3)}${more.length ? ` (+ ${plural(more.length, 'autre point', 'autres points')})` : ''}</small></span></button>`)}</div>
        ${animalsToWatch.length > 5 ? html`<p class="herd-empty">Et ${plural(animalsToWatch.length - 5, 'autre animal', 'autres animaux')} dans le registre complet.</p>` : ''}
        <p class="herd-empty">Repères indicatifs tirés de vos vêlages, inséminations, pesées et soins.</p></details>` : html`<details class="herd-section herd-fold" aria-labelledby="herd-watch-title"><summary id="herd-watch-title" class="herd-h">À surveiller · aucun</summary><p class="herd-empty">Aucun repère à signaler.</p></details>`}
      <details class="herd-section herd-fold herd-tools" aria-labelledby="herd-tools-title"><summary id="herd-tools-title" class="herd-h">Autres outils · ${2 + MORE_TOOLS.length}</summary>
        <div class="herd-events"><button type="button" class="herd-event" data-action="open-herd"><span class="herd-event-text"><b>Registre des animaux</b><small>Tous les animaux, fiches et imports</small></span><span aria-hidden="true">›</span></button>
        <button type="button" class="herd-event" data-action="open-grazing"><span class="herd-event-text"><b>Tout le pâturage</b><small>Lots, parcelles et rotations</small></span><span aria-hidden="true">›</span></button>
        ${MORE_TOOLS.map(([action, title, desc]) => html`<button type="button" class="herd-event" data-action="${action}"><span class="herd-event-text"><b>${title}</b><small>${desc}</small></span><span aria-hidden="true">›</span></button>`)}</div>
      </details>`);
  }

  function openMove(sessionId) {
    const data = state(), today = todayIso();
    const lot = herdLots(data, {today}).find(l => l.id === sessionId);
    if (!lot) { toast('Ce lot n’est plus au pré.', 'error'); return; }
    pendingAlert = null;
    const rows = moveDestinations(data, {fromParcelId: lot.parcelId, today});
    const body = html`<div class="herd-move">
      <label class="qw-field"><span>Date du déplacement</span><input id="herd-move-date" type="date" value="${today}" min="${lot.startDate}" max="${today}"></label>
      <p class="herd-move-lead">Choisissez la destination, ou <button type="button" class="text-button" data-action="herd-plan-move" data-id="${lot.id}">confiez ce déplacement</button> à quelqu’un.</p>
      ${rows.length ? rows.map(r => html`<button type="button" class="herd-dest" data-move-to="${r.parcel.id}">
        <span class="qw-dot" style="background:${cultureColor(r.parcel.culture || '')}" aria-hidden="true"></span>
        <span class="herd-event-text"><b>${r.parcel.nom}</b><small>${(Number(r.parcel.surfaceHa) || 0).toLocaleString('fr-FR', {maximumFractionDigits: 1})} ha · ${r.status}</small></span><span aria-hidden="true">›</span></button>`)
      : html`<p class="herd-empty">Aucune autre prairie : renseignez une culture de prairie sur vos parcelles.</p>`}
      <button type="button" class="herd-dest" data-move-to=""><span class="qw-dot is-inside" aria-hidden="true"></span>
        <span class="herd-event-text"><b>Rentrer au bâtiment</b><small class="herd-move-exit">Sortie du pré aujourd’hui</small></span><span aria-hidden="true">›</span></button>
      <div class="herd-move-alert" role="alert" hidden></div></div>`;
    modal(`Déplacer · ${lot.name}`, `${plural(lot.n, 'tête', 'têtes')} · ${lot.parcelName} · jour ${lot.days}`, String(body), '', 'herd-move-sheet');
    doc.querySelector('#modal-root .herd-move')?.addEventListener('click', event => {
      const confirm = event.target.closest('[data-move-confirm]');
      if (confirm) { pendingAlert = confirm.dataset.moveConfirm; move(lot, pendingAlert); return; }
      const button = event.target.closest('[data-move-to]');
      if (button) move(lot, button.dataset.moveTo);
    });
    // La ligne « Rentrer au bâtiment » suit la date choisie.
    doc.querySelector('#herd-move-date')?.addEventListener('input', event => {
      const v = event.target.value, el = doc.querySelector('#modal-root .herd-move-exit');
      if (el) el.textContent = !v || v >= today ? 'Sortie du pré aujourd’hui' : `Sortie du pré le ${v.split('-').reverse().slice(0, 2).join('/')}`;
    });
  }

  async function move(lot, parcelId) {
    const today = todayIso(), chosen = doc.querySelector('#herd-move-date')?.value, date = chosen && chosen <= today ? chosen : today;
    if (moving) return; // double appui (gants, rebond) : un seul déplacement
    // L'attribut min ne bloque pas une date tapée : contrôle ici, rien n'est écrit.
    if (chosen && chosen < lot.startDate) {
      const box = doc.querySelector('#modal-root .herd-move-alert');
      if (box) { box.hidden = false; box.innerHTML = String(html`<p>La date doit être au plus tôt celle de l’entrée, le ${String(lot.startDate).split('-').reverse().join('/')}.</p>`); }
      doc.querySelector('#herd-move-date')?.focus();
      return;
    }
    if (parcelId && pendingAlert !== parcelId) {
      const alert = grazingReentryAlert(state(), parcelId, date);
      if (alert) {
        // Confirmation par un bouton distinct, jamais par un second appui sur la même ligne.
        const box = doc.querySelector('#modal-root .herd-move-alert');
        if (box) {
          box.hidden = false;
          box.innerHTML = String(html`<p>${alert.message || 'Parcelle encore sous délai de rentrée après un traitement.'}</p><button type="button" class="button secondary" data-move-confirm="${parcelId}">Déplacer quand même</button>`);
          box.querySelector('button')?.focus();
        }
        return;
      }
    }
    moving = true;
    doc.querySelectorAll('#modal-root .herd-dest').forEach(b => { b.disabled = true; });
    const before = {...lot.session};
    let created = null;
    try {
      if (parcelId) created = await moveGrazingLot(store, lot.session, parcelId, {date});
      else await endGrazingSession(store, lot.id, {date});
    } catch (error) {
      toast(error?.message || 'Déplacement impossible.', 'error');
      doc.querySelectorAll('#modal-root .herd-dest').forEach(b => { b.disabled = false; });
      return;
    } finally { moving = false; }
    closeModal();
    // La carte du lot est reconstruite avec l'id du nouveau passage : le focus va sur son bouton, sinon sur le titre « Lots ».
    const refocus = () => {
      const target = (created?.id && doc.querySelector(`[data-action="herd-move"][data-id="${String(created.id).replace(/["\\]/g, '\\$&')}"]`)) || doc.querySelector('#herd-lots-title');
      target?.focus?.({preventScroll: true});
    };
    const raf = doc.defaultView?.requestAnimationFrame;
    if (raf) raf.call(doc.defaultView, refocus); else refocus();
    const name = (state().parcelles || []).find(p => p.id === parcelId)?.nom;
    // Annuler : le passage d'origine est rouvert tel qu'il était, le nouveau passage retiré.
    const undo = async () => {
      if (created?.id) await store.remove('grazingSessions', created.id);
      await store.upsert('grazingSessions', {...before, endDate: before.endDate || null}, {label: `Déplacement annulé : ${lot.name}`});
    };
    // Sans droit de suppression (opérateur), un déplacement ne s'annule pas : le passage créé ne peut être retiré.
    const canUndo = !created || !store.writeGuard || store.writeGuard({entity: 'grazingSessions', action: 'delete', entityId: created.id});
    toast(parcelId ? `${lot.name} → ${name}` : `${lot.name} : retour au bâtiment`, 'success', canUndo ? {label: 'Annuler', run: undo} : undefined);
  }

  // Vêlage et pesée se font depuis la fiche de l'animal (formulaires existants de herd-ui.js) : on choisit l'animal.
  async function openPick(kind) {
    const today = todayIso();
    // 10.61 : « Pesée » propose d'abord un lot entier.
    let lots = [];
    if (kind === 'weighing') { try { lots = (await import('./herd-lot-ui.js')).weighableLots(state(), today); } catch { /* module indisponible : choix par animal */ } }
    const animals = filterAnimals(state(), {status: 'present', today, sex: kind === 'calving' ? 'F' : ''});
    const title = kind === 'calving' ? 'Vêlage : quelle mère ?' : 'Pesée';
    const body = animals.length
      ? html`<div class="herd-move">${lots.length ? html`<p class="herd-move-lead">Un lot entier</p>${lots.map(l => html`<button type="button" class="herd-dest" data-action="herd-weigh-lot" data-id="${l.id}">
          <span class="herd-event-text"><b>${l.name}</b><small>${[plural(l.n, 'animal', 'animaux'), l.place].filter(Boolean).join(' · ')}</small></span><span aria-hidden="true">›</span></button>`)}<p class="herd-move-lead">Un seul animal</p>` : ''}${animals.map(a => html`<button type="button" class="herd-dest" data-action="open-herd-animal" data-id="${a.id}">
          <span class="herd-event-text"><b>${a.name || a.nationalId || 'Animal'}</b><small>${[a.nationalId, a.breed].filter(Boolean).join(' · ')}</small></span><span aria-hidden="true">›</span></button>`)}</div>`
      : html`<p class="herd-empty">Aucun animal enregistré.</p><p><button type="button" class="button primary" data-action="open-herd">Ouvrir le registre</button></p>`;
    modal(title, kind === 'calving' ? 'La fiche s’ouvre : « Vêlage » y enregistre la naissance.' : 'Un lot entier d’un coup, ou un animal depuis sa fiche.', String(body), '', 'herd-move-sheet');
  }

  return {render, openMove, openPick};
}
