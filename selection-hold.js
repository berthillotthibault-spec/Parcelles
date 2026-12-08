// Phase 2 (feuille de route 11) : déclencheur de la sélection multiple, chargé au démarrage (léger).
// Appui long (ou clic droit, touche Menu, Maj+F10) sur une ligne [data-select] : selection-ui.js est chargé à la
// demande et la sélection démarre. Pendant la sélection, chaque appui sur une ligne du même genre la coche ou la
// décoche au lieu de l'ouvrir ; Échap la referme. Le click qui suit un appui long au doigt est avalé.
import {haptic} from './motion.js'; // 10.51.1 : vibration aussi sur iPhone (déjà chargé au démarrage)
const HOLD_MS = 450, MOVE_PX = 10;

export function bindSelectionHold({doc = globalThis.document, create} = {}) {
  let ui = null, pending = null, timer = null, start = null, held = null, swallow = false, touching = false;
  const get = () => ui ? Promise.resolve(ui) : (pending ||= Promise.resolve(create()).then(made => (ui = made)).finally(() => { pending = null; }));
  const rowOf = target => target?.closest?.('[data-select]') || null;
  const idOf = row => row?.dataset.selectId || row?.dataset.id || row?.querySelector?.('[data-id]')?.dataset.id || '';
  const cancel = () => { clearTimeout(timer); timer = null; start = null; held = null; };
  const enter = (kind, id) => get().then(u => u.enter(kind, id)).catch(() => {});
  function hold(row) { cancel(); swallow = true; haptic('tick'); enter(row.dataset.select, idOf(row)); }

  doc.addEventListener('pointerdown', event => {
    swallow = false; cancel(); touching = event.pointerType === 'touch' || event.pointerType === 'pen';
    const row = rowOf(event.target);
    if (!row || event.button > 0 || event.target.closest?.('.selection-bar')) return;
    start = {x: event.clientX, y: event.clientY}; held = row;
    timer = setTimeout(() => hold(row), HOLD_MS);
  });
  doc.addEventListener('pointermove', event => { if (timer && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_PX) cancel(); }, {passive: true});
  // Sans click après l'appui long (ligne redessinée, doigt relâché ailleurs), l'appui suivant ne doit pas être avalé.
  doc.addEventListener('pointerup', () => { cancel(); setTimeout(() => { touching = false; }, 0); if (swallow) setTimeout(() => { swallow = false; }, 400); });
  doc.addEventListener('pointercancel', () => { cancel(); touching = false; });
  // Seul le défilement de la liste qui porte la ligne annule l'appui (pas un bandeau ou une carte qui défile ailleurs).
  doc.addEventListener('scroll', event => { const t = event.target; if (held && (t === doc || t === doc.documentElement || t?.contains?.(held))) cancel(); }, {capture: true, passive: true});
  // Android émet aussi contextmenu à l'appui long : le minuteur l'a déjà traité.
  doc.addEventListener('contextmenu', event => {
    const row = rowOf(event.target); if (!row) return;
    event.preventDefault();
    if (swallow) return;
    const finger = touching;
    hold(row); swallow = finger; // souris et clavier n'émettent pas de click ensuite
  }, true);
  doc.addEventListener('click', event => {
    if (swallow) { swallow = false; event.preventDefault(); event.stopPropagation(); return; }
    const row = rowOf(event.target);
    // Barre encore en chargement : l'appui est retenu puis appliqué (il n'ouvre pas la fiche).
    if (row && !ui && pending) { event.preventDefault(); event.stopPropagation(); const id = idOf(row), kind = row.dataset.select; pending.then(u => { if (u.active === kind) u.toggle(id); }).catch(() => {}); return; }
    if (!row || !ui?.active || row.dataset.select !== ui.active) return;
    event.preventDefault(); event.stopPropagation();
    ui.toggle(idOf(row));
  }, true);
  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape' && ui?.active) { event.preventDefault(); event.stopImmediatePropagation(); ui.exit(); }
  }, true);

  return {enter, exit: () => ui?.exit(), get active() { return ui?.active || null; }};
}
