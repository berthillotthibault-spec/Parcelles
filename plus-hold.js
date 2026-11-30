// Refonte (style Plein champ et Terroir épuré +) : un appui long sur le « + » de la barre ouvre directement la dictée
// (journal vocal). Un appui court reste la saisie. Le click qui suit un appui long est avalé. Inerte pour le lecteur (viewer).
const HOLD_MS = 450, MOVE_PX = 8;
export function bindPlusHold({doc = globalThis.document, onHold = () => {}} = {}) {
  let timer = null, start = null, swallow = false;
  const plusOf = event => event.target?.closest?.('.nav-plus') || null;
  const cancel = () => { clearTimeout(timer); timer = null; start = null; };
  doc.addEventListener('pointerdown', event => {
    swallow = false;
    cancel();
    if (!plusOf(event) || event.button > 0 || doc.documentElement.dataset.role === 'viewer') return;
    start = {x: event.clientX, y: event.clientY};
    timer = setTimeout(() => { timer = null; swallow = true; onHold(); }, HOLD_MS);
  });
  doc.addEventListener('pointermove', event => {
    if (timer && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_PX) cancel();
  });
  doc.addEventListener('pointerup', cancel);
  doc.addEventListener('pointercancel', cancel);
  doc.addEventListener('pointerleave', event => { if (plusOf(event)) cancel(); }, true);
  doc.addEventListener('contextmenu', event => { if (plusOf(event)) event.preventDefault(); }, true);
  doc.addEventListener('click', event => {
    if (!swallow) return;
    swallow = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
