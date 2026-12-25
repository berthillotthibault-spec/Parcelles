// Un geste, une étape : un cran de molette, un coup de doigt ou une touche, et la page va seule jusqu'au chapitre suivant.
// Le défilement reste celui du navigateur (barre, liens, retour en arrière) : ce module le conduit d'un arrêt à l'autre.
// Entre les applis et les questions, la page se parcourt librement.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const STEP = 1350, MORE = 380, LONGEST = 2600;

/** Trajet de 0 à 1 : départ à la vitesse `push` (1 = vitesse moyenne), arrivée posée. Un départ à rebours freine d'abord. */
export const course = (t, push = 0) => t * push + t ** 3 * (10 - 6 * push) + t ** 4 * (8 * push - 15) + t ** 5 * (6 - 3 * push);
/** Vitesse du même trajet, pour enchaîner sans à-coup. */
export const pace = (t, push = 0) => push + 3 * t ** 2 * (10 - 6 * push) + 4 * t ** 3 * (8 * push - 15) + 5 * t ** 4 * (6 - 3 * push);

/** Arrêt suivant dans le sens `way` depuis `y`, ou -1 : bout de page, ou passage libre entre les arrêts `free` et `free + 1`. */
export function nextStop(stops, free, y, way) {
  let j = -1;
  if (way > 0) j = stops.findIndex(s => s > y + 2); else for (let i = 0; i < stops.length && stops[i] < y - 2; i++) j = i;
  return j === (way > 0 ? free + 1 : free) ? -1 : j;
}

/** Page laissée entre deux arrêts : on finit dans le sens pris si un dixième du chemin est fait, sinon on revient. -1 : rien à faire. */
export function landing(stops, free, y, from) {
  const j = stops.findIndex(s => s > y + 2), i = j - 1;
  if (j < 1 || i === free || y - stops[i] < 2) return -1;
  const part = (y - stops[i]) / (stops[j] - stops[i]);
  return y >= from ? (part > 0.1 ? j : i) : part < 0.9 ? i : j;
}

/**
 * Lecture de la molette : range les évènements en gestes. Un pavé tactile envoie encore une seconde d'élan après le geste : cet élan
 * faiblit, il ne compte pas. Un nouveau geste se reconnaît à une pause, à un changement de sens, à une reprise franche, ou à une
 * poussée qui dure sans faiblir. Rend le numéro du geste, son sens, et `armed` : assez franc pour agir.
 */
export function wheelReader() {
  let id = 0, way = 0, since = 0, last = -1e9, sum = 0, list = [];
  return (delta, time) => {
    const side = Math.sign(delta), size = Math.abs(delta), before = list.filter(e => time - e.time < 150), low = Math.min(...before.map(e => e.size)), age = time - since;
    const half = from => list.reduce((s, e) => s + (time - e.time >= from && time - e.time < from + 200 ? e.size : 0), 0), steady = age > 700 && half(0) > 160 && half(0) > half(200) * 0.9 && half(200) > 160;
    if (time - last > 170 || side !== way || (age > 260 && before.length > 2 && size > low * 1.8 + 12) || steady) { id++; way = side; since = time; sum = 0; list = []; }
    last = time; sum += size; list.push({time, size});
    if (list.length > 80) list.shift();
    return {id, way, armed: sum >= 10};
  };
}

/**
 * Branche les gestes sur la page. `read()` rend {stops, free} à jour ; `cut()` : pas d'animation, on change d'étape d'un coup ;
 * `start(j)` : départ vers l'arrêt j ; `claim()` : le doigt fait défiler, il ne tourne plus l'iPhone ; `find(hash)` : arrêt d'un lien, ou -1.
 */
export function mountSteps({read, cut, start, claim, find, signal}) {
  const wheel = wheelReader();
  let run = null, spent = 0, finger = null, idle = 0, pressed = false, rest = {j: -1, y: scrollY};
  const jump = y => scrollTo({top: y, behavior: 'instant'});
  const leave = way => { const {stops, free} = read(); return nextStop(stops, free, scrollY, way); };
  const done = (j, y) => { run = null; rest = {j, y}; };

  /** Va à l'arrêt j ; `speed` (pixels par milliseconde) : vitesse déjà prise. */
  function go(j, speed = 0) {
    const {stops} = read(), from = scrollY, to = stops[j], far = to - from, screens = Math.abs(far) / innerHeight;
    start(j);
    if (Math.abs(far) < 1.5 || cut()) { jump(to); return done(j, to); }
    const time = Math.min(LONGEST, screens < 1 ? STEP * clamp(Math.sqrt(screens), 0.45) : STEP + MORE * (screens - 1)), launch = speed ? clamp(speed * time / far, -1.2, 2.2) : 0.6;
    run = {j, from, far, to, time, push: launch, way: Math.sign(far), begin: performance.now(), at: from};
    requestAnimationFrame(advance);
  }
  function advance() {
    if (!run || signal.aborted) return;
    // Le visiteur a repris la main par un autre chemin (barre de défilement, recherche dans la page) : on lui laisse la page.
    if (Math.abs(scrollY - run.at) > 4) { run = null; return later(); }
    const t = clamp((performance.now() - run.begin) / run.time), y = t < 1 ? run.from + run.far * course(t, run.push) : run.to;
    jump(y); run.at = scrollY;
    if (t < 1) requestAnimationFrame(advance); else done(run.j, run.to);
  }
  /** Geste pendant un trajet : dans l'autre sens, on revient ; dans le même, passé quatre dixièmes, on enchaîne sur l'étape d'après. */
  function push(way) {
    const t = clamp((performance.now() - run.begin) / run.time), speed = run.far * pace(t, run.push) / run.time, {stops, free} = read();
    if (way !== run.way) { const j = nextStop(stops, free, scrollY, way); if (j >= 0) go(j, speed); return; }
    const j = t > 0.4 ? nextStop(stops, free, stops[run.j], way) : -1;
    if (j >= 0) go(j, speed);
  }

  // ——— Molette et pavé tactile ———
  addEventListener('wheel', e => {
    if (e.defaultPrevented || !e.deltaY || e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const {id, way, armed} = wheel(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1), e.timeStamp);
    // Élan déjà lancé dans une section libre : le navigateur le mène au bout, puis la page se pose (settle).
    if (!e.cancelable) return;
    if (run) { e.preventDefault(); if (armed && spent !== id) { spent = id; push(way); } return; }
    const j = leave(way);
    // Le geste qui vient d'amener ici ne pousse pas plus loin.
    if (j < 0) { if (spent === id) e.preventDefault(); return; }
    e.preventDefault();
    if (armed && spent !== id) { spent = id; go(j); }
  }, {passive: false, signal});

  // ——— Doigt : la page le suit sur quelques millimètres, puis finit seule ———
  const only = e => [...e.changedTouches].find(t => t.identifier === finger?.id);
  addEventListener('touchstart', e => {
    const t = e.touches[0];
    if (e.touches.length > 1 && finger?.ours && !finger.spent && !run) settle(true);
    finger = e.touches.length > 1 || (window.visualViewport?.scale || 1) > 1.01 ? null : {id: t.identifier, x: t.clientX, y: t.clientY, top: scrollY, last: t.clientY, when: e.timeStamp, speed: 0, ours: null, spent: false};
  }, {passive: true, signal});
  addEventListener('touchmove', e => {
    const t = finger && only(e);
    if (!t) return;
    const gone = finger.y - t.clientY, side = t.clientX - finger.x, way = Math.sign(gone);
    if (finger.ours === null) {
      if (!gone && !side) return;
      finger.ours = e.cancelable && Math.abs(gone) >= Math.abs(side) && Boolean(run || leave(way) >= 0);
      if (finger.ours) claim();
    }
    if (!finger.ours) return;
    if (e.cancelable) e.preventDefault();
    finger.speed = (finger.last - t.clientY) / Math.max(1, e.timeStamp - finger.when); finger.last = t.clientY; finger.when = e.timeStamp;
    if (finger.spent) return;
    if (run) { if (Math.abs(gone) > 24) { finger.spent = true; push(way); } return; }
    if (Math.abs(gone) > Math.min(110, innerHeight * 0.13)) { finger.spent = true; const j = leave(way); if (j >= 0) go(j, clamp(finger.speed, -3, 3)); else settle(true); return; }
    jump(finger.top + gone);
  }, {passive: false, signal});
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, e => {
    const t = finger && only(e);
    if (!t) return;
    const {ours, spent: used, speed, top} = finger, gone = finger.y - t.clientY, flick = e.type === 'touchend' && e.timeStamp - finger.when < 90 && Math.abs(speed) > 0.2 && Math.sign(speed) === Math.sign(gone);
    finger = null;
    if (!ours) return later();
    if (used || run || !gone) return;
    const j = flick || Math.abs(gone) > innerHeight * 0.05 ? leave(Math.sign(gone)) : -1;
    if (j >= 0) go(j, clamp(speed, -3, 3)); else { const {stops} = read(), back = stops.findIndex(s => Math.abs(s - top) < 3); if (back >= 0) go(back); else settle(true); }
  }, {signal});

  // ——— Clavier ———
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea,[contenteditable],[role=tablist]')) return;
    const space = e.key === ' ' && !e.target.closest?.('button,summary'), way = {ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1}[e.key] || (space ? (e.shiftKey ? -1 : 1) : 0);
    if (!way) return;
    if (run) { e.preventDefault(); push(way); return; }
    const j = leave(way);
    if (j >= 0) { e.preventDefault(); go(j); }
  }, {signal});

  // ——— Liens vers un chapitre : même trajet ; l'adresse et le point de lecture suivent, comme pour un lien ordinaire ———
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const j = find(a.hash), box = document.getElementById(a.hash.slice(1));
    if (j < 0 || !box) return;
    e.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, '', a.hash);
    if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
    box.focus({preventScroll: true}); go(j);
  }, {signal});

  // ——— Tout autre défilement (barre, élan, recherche) : une fois arrêté, la page se pose sur l'étape ———
  function settle(now = false) {
    clearTimeout(idle);
    if (run || signal.aborted || (!now && (finger || pressed))) return;
    const {stops, free} = read(), y = scrollY, j = landing(stops, free, y, rest.y);
    if (j >= 0) go(j); else rest = {j: stops.findIndex(s => Math.abs(s - y) < 3), y};
  }
  const later = (wait = 160) => { clearTimeout(idle); idle = setTimeout(settle, wait); };
  if ('onscrollend' in window) document.addEventListener('scrollend', () => { if (!run) later(60); }, {signal}); else addEventListener('scroll', () => { if (!run) later(220); }, {passive: true, signal});
  addEventListener('pointerdown', e => { pressed = e.pointerType === 'mouse'; }, {signal});
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (pressed) { pressed = false; later(); } }, {signal});
  signal.addEventListener('abort', () => { clearTimeout(idle); run = null; });

  return {
    go, settle, moving: () => Boolean(run),
    /** Mise en page changée (rotation, fenêtre) : l'étape à l'écran le reste. */
    hold() { const {stops} = read(), to = stops[rest.j]; if (!run && !finger && to !== undefined && Math.abs(scrollY - rest.y) < 3 && Math.abs(to - scrollY) > 1) { jump(to); rest.y = to; } }
  };
}
