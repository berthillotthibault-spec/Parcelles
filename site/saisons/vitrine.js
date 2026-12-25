// Section des applis : huit noms en grand, l'iPhone devant un mur de verre à la couleur de l'appli, le texte à côté.
// L'iPhone se tourne au doigt ou à la souris : un tour complet, et l'appli suivante est à l'écran.
// Sans 3D, le téléphone est dessiné en CSS (.iphone) et montre la même capture.
import {APPS} from '../../apps.js';
import {icon} from '../../ui.js';
import {clamp, mix, finesse} from './mise-en-scene.js';

const REST = -0.4, TURN = 2 * Math.PI, SPIN = 1250;
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const badge = (app, size) => { const el = make('span', {className: 'pastille', innerHTML: icon(app.icon, {size})}); el.style.setProperty('--c', app.color); return el; };
const ease = k => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2), settle = k => 1 - (1 - k) ** 3;
const arrow = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/**
 * Transforme la liste servie en onglets. `calm()` : animations coupées ; `paused()` : mises en pause par le visiteur ; `busy()` : la page
 * est en trajet entre deux étapes, le mur défile avec elle sans être redessiné.
 */
export function mountApps(section, {calm, paused, busy = () => false}) {
  const list = section.querySelector('.applis-liste'), frame = make('div', {className: 'iphone'}), show = make('div', {className: 'vitrine'}, frame), sheets = make('div', {className: 'appli-fiches'}), tabs = [];
  show.setAttribute('aria-hidden', 'true'); list.setAttribute('role', 'tablist'); list.setAttribute('aria-labelledby', 'applis-titre');
  for (const li of list.querySelectorAll('li')) {
    const app = APPS.find(a => a.id === li.dataset.appli), title = li.querySelector('h3').textContent, text = li.querySelector('p').textContent, tab = make('button', {type: 'button', id: `appli-${app.id}`}, title);
    // Les huit textes restent dans la page, un seul est montré : rien ne se perd pour les moteurs ni pour les lecteurs d'écran.
    const sheet = make('div', {className: 'appli-fiche', id: `fiche-${app.id}`, tabIndex: 0, hidden: true}, badge(app, 26), make('h3', {textContent: title}), make('p', {textContent: text}), li.querySelector('a'));
    sheet.setAttribute('role', 'tabpanel'); sheet.setAttribute('aria-labelledby', tab.id);
    tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', sheet.id); li.setAttribute('role', 'presentation');
    tabs.push({app, tab, sheet, media: li.dataset.ecran}); li.replaceChildren(tab); sheets.append(sheet);
  }
  const near = i => (i + tabs.length) % tabs.length;
  const step = (way, label, d) => { const b = make('button', {type: 'button', innerHTML: arrow(d)}); b.setAttribute('aria-label', label); b.addEventListener('click', () => open(near(chosen + way), {way})); return b; };
  const count = make('span', {className: 'compte-applis'}), hint = make('span', {className: 'geste', textContent: 'ou faites tourner l’iPhone'});
  sheets.prepend(make('div', {className: 'tour'}, step(-1, 'Appli précédente', 'm14.5 5.5-6.5 6.5 6.5 6.5'), count, step(1, 'Appli suivante', 'm9.5 5.5 6.5 6.5-6.5 6.5'), hint)); list.after(show, sheets);

  let chosen = -1, volume = null, starting = false, lit = false, turn = 0;
  function read(i) {
    section.classList.remove('tourne'); count.textContent = `${i + 1} / ${tabs.length}`;
    tabs.forEach((t, k) => { t.sheet.hidden = k !== i; });
  }
  /** `way` : sens du tour ; `spun` : le visiteur a déjà lancé le téléphone à la main. */
  function open(i, {focus = false, way = 0, spun = false} = {}) {
    if (i === chosen) return;
    const {app, tab, media} = tabs[i], before = chosen;
    chosen = i;
    tabs.forEach((t, k) => { t.tab.setAttribute('aria-selected', String(k === i)); t.tab.tabIndex = k === i ? 0 : -1; });
    section.style.setProperty('--appli', app.color); list.style.setProperty('--rang', i);
    // Chargée à l'approche seulement (loading se pose avant src).
    frame.replaceChildren(Object.assign(new Image(), {loading: 'lazy', alt: '', width: 804, height: 1748, src: `./ecrans/${media}.webp`}));
    // Avec le volume, le texte change en même temps que l'écran, dos tourné ; sans lui, tout de suite.
    if (volume) volume.turnTo(i, way || (i < before ? -1 : 1), spun); else { read(i); if (before >= 0 && lit) live().catch(() => {}); }
    if (focus) tab.focus({preventScroll: true});
    // Sur téléphone, la liste défile de côté : l'onglet choisi reste en vue.
    if (before >= 0) list.scrollTo({left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth'});
  }
  tabs.forEach(({tab}, i) => {
    tab.addEventListener('click', () => open(i));
    // L'écran se charge dès que le pointeur approche : il est prêt quand le téléphone se retourne.
    tab.addEventListener('pointerenter', () => volume?.warm(i));
    tab.addEventListener('keydown', e => {
      const to = {ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1}[e.key];
      if (to === undefined) return;
      e.preventDefault(); open(near(to), {focus: true});
    });
  });
  open(0);

  /** Le téléphone en volume : une petite scène à part, dessinée seulement quand on la voit. */
  async function live() {
    if (volume || starting) return;
    starting = true;
    try { await build(); } finally { starting = false; }
  }
  async function build() {
    const {createScene} = await import('./scene.js'), canvas = make('canvas', {className: 'mur'}), scene = await createScene(canvas, {bare: true, screens: tabs.map(t => ({media: t.media, cuts: []}))});
    canvas.setAttribute('aria-hidden', 'true');
    const life = new AbortController(), {signal} = life, aim = [0, 0], lean = [0, 0], color = i => tabs[i].app.color;
    // angle : écart à la pose de repos ; from et to : trajet en cours ; hand : geste en cours.
    const spin = {angle: 0, from: 0, to: 0, start: 0, time: SPIN, curve: ease, screen: chosen, next: chosen}, sun = {old: color(chosen), next: color(chosen), front: 1, way: 1, since: 0};
    let seen = false, last = 0, drawnAt = 0, time = 0, dirty = true, dead = false, asked = 0, drawn = false, rest = false, hand = null, at = [0.5, 0.5, 0.7], flutes = 48;
    // Une seule image en attente : revenir sur l'onglet du navigateur ne lance pas une deuxième boucle.
    const next = () => { asked ||= requestAnimationFrame(frameAt); };
    // À l'arrêt, rien ne reste : ni écouteur, ni mémoire graphique.
    const stop = () => { if (dead) return; dead = true; volume = null; life.abort(); eye.disconnect(); size.disconnect(); canvas.remove(); show.classList.remove('volume', 'tenu'); read(chosen); canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); };
    // Le mur couvre toute la section ; le téléphone garde la place de la vitrine.
    const layout = () => {
      const s = section.getBoundingClientRect(), v = show.getBoundingClientRect();
      scene.resize(s.width, s.height, finesse({width: s.width, height: s.height, dpr: devicePixelRatio}));
      at = [(v.left - s.left + v.width / 2) / s.width, (v.top - s.top + v.height / 2) / s.height, Math.min(v.height * 0.9, v.width * 1.75) / s.height]; flutes = Math.max(4, Math.round(s.width / 132)) * 4; dirty = true; next();
    };
    const size = new ResizeObserver(layout), eye = new IntersectionObserver(entries => { const now = entries.at(-1).isIntersecting; if (now && !seen) { seen = true; wake(); } else if (!now) seen = false; });
    // Mémoire reprise par l'appareil : l'image fixe revient, et le volume se reconstruit au prochain choix.
    canvas.addEventListener('webglcontextlost', stop);
    const warm = i => scene.loadScreen(near(i)), mine = turn;
    // Une capture reçue après coup s'affiche aussitôt, même en pause.
    scene.wake = () => { dirty = true; next(); };
    await scene.loadScreen(chosen);
    if (mine !== turn) return stop();
    spin.screen = spin.next = chosen; sun.old = sun.next = color(chosen);
    lit = true; section.prepend(canvas); layout();
    size.observe(show); size.observe(section);

    /** Dos tourné : l'écran prend place, la couleur gagne le mur, et le texte suit si c'est l'appli choisie. */
    function flip(i) {
      if (spin.screen === i) return;
      Object.assign(sun, {old: sun.front > 0.5 ? sun.next : sun.old, next: color(i), front: 0, way: spin.angle < 0 ? -1 : 1, since: performance.now()});
      spin.screen = i; if (i === chosen) read(i);
    }
    function frameAt(t) {
      asked = 0;
      if (dead) return;
      if (!seen || document.hidden) { last = 0; return; }
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0), still = paused(), now = performance.now();
      // Écran manqué (réseau coupé) : redemandé de loin en loin par la scène elle-même.
      warm(spin.screen);
      last = t;
      if (still && !dirty && !hand && !spin.start && sun.front >= 1) return;
      next();
      if (busy() && drawn && !hand && !spin.start) { last = 0; return; }
      if (!still) time += dt;
      // Rien ne tourne : une image sur deux suffit au flottement.
      if (!hand && !spin.start && sun.front >= 1 && !dirty && Math.abs(aim[0] - lean[0]) + Math.abs(aim[1] - lean[1]) < 0.004 && (rest = !rest)) return;
      for (const k of [0, 1]) lean[k] += ((still || hand ? 0 : aim[k]) - lean[k]) * (1 - Math.exp(-dt * 5));
      if (hand) spin.angle = hand.from + hand.gone;
      else if (spin.start) { const k = still ? 1 : clamp((now - spin.start) / spin.time); spin.angle = mix(spin.from, spin.to, spin.curve(k)); if (k === 1) spin.start = 0; }
      // Au-delà du demi-tour, l'écran est celui d'arrivée ; en deçà, au doigt, celui de départ revient.
      if (Math.abs(spin.angle) > Math.PI) flip(hand ? near(chosen + (spin.angle < 0 ? 1 : -1)) : spin.next); else if (hand) flip(chosen);
      if (!hand && !spin.start) spin.angle = 0;
      if (sun.front < 1) sun.front = still ? 1 : clamp((now - sun.since) / 1000);
      section.classList.toggle('tourne', Math.abs(spin.angle) > 0.7 && spin.screen !== chosen || Math.abs(spin.angle) > 0.7 && Boolean(hand));
      dirty = false;
      scene.show({turn: REST + spin.angle + lean[1] + Math.sin(time * 0.5) * 0.05, tilt: 0.07 + lean[0], lift: Math.sin(time * 0.8) * 0.03, screen: spin.screen, at, time, dt: (t - drawnAt) / 1000, sun: {...sun, front: ease(sun.front), flutes, size: 0.385}});
      drawnAt = t;
      // Le mur et le téléphone n'apparaissent qu'une fois dessinés.
      if (!drawn) { drawn = true; canvas.classList.add('pret'); show.classList.add('volume'); }
    }
    const wake = () => { dirty = true; last = 0; next(); };
    eye.observe(section);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) wake(); }, {signal});
    show.addEventListener('pointerleave', () => { aim[0] = aim[1] = 0; }, {signal});

    // ——— Le geste : la largeur du téléphone vaut un demi-tour ; lâché au-delà du quart de tour, il finit sa course sur l'appli voisine ———
    const go = (to, i, curve, span) => { Object.assign(spin, {next: i, from: spin.angle, to, start: performance.now(), time: span, curve}); dirty = true; next(); };
    show.addEventListener('pointerdown', e => {
      if (e.button || hand) return;
      if (Math.abs(spin.angle) > Math.PI) spin.angle -= Math.sign(spin.angle) * TURN;
      hand = {id: e.pointerId, x: e.clientX, last: e.clientX, when: e.timeStamp, from: spin.angle, gone: 0, speed: 0, reach: Math.PI / (at[2] * section.clientHeight * 0.48)}; spin.start = 0;
      warm(chosen + 1); warm(chosen - 1); show.classList.add('tenu'); show.setPointerCapture?.(e.pointerId); next();
    }, {signal});
    show.addEventListener('pointermove', e => {
      if (e.pointerId !== hand?.id) { if (e.pointerType === 'mouse') { const r = show.getBoundingClientRect(); aim[0] = ((e.clientY - r.top) / r.height - 0.5) * 0.22; aim[1] = ((e.clientX - r.left) / r.width - 0.5) * 0.5; } return; }
      hand.speed = mix(hand.speed, (e.clientX - hand.last) * hand.reach / Math.max(1, e.timeStamp - hand.when) * 1000, 0.5); hand.when = e.timeStamp; hand.last = e.clientX;
      // Un tour au plus dans chaque sens : le suivant part au geste d'après.
      hand.gone = clamp((e.clientX - hand.x) * hand.reach, -TURN * 0.98 - hand.from, TURN * 0.98 - hand.from);
      if (Math.abs(e.clientX - hand.x) > 24) section.classList.add('essaye');
      next();
    }, {signal});
    const release = e => {
      if (e.pointerId !== hand?.id) return;
      spin.angle = hand.from + hand.gone;
      const flung = e.type === 'pointercancel' || e.timeStamp - hand.when > 90 ? 0 : clamp(hand.speed, -9, 9) * 0.28, goal = spin.angle + flung;
      hand = null; show.classList.remove('tenu');
      if (Math.abs(goal) > Math.PI / 2 || Math.abs(spin.angle) > Math.PI) open(near(chosen + (goal < 0 ? 1 : -1)), {way: goal < 0 ? 1 : -1, spun: true}); else go(0, chosen, settle, 700);
    };
    for (const type of ['pointerup', 'pointercancel']) show.addEventListener(type, release, {signal});
    // Le voisin seulement : la mémoire graphique ne porte pas huit écrans d'avance.
    setTimeout(() => { if (!dead) warm(chosen + 1); }, 600);
    volume = {
      stop, warm,
      async turnTo(i, toward, spun) {
        // Réseau lent : on n'attend pas plus d'une seconde, l'iPhone tourne et l'écran s'allume ensuite.
        await Promise.race([warm(i), new Promise(done => setTimeout(done, 1000))]);
        if (i !== chosen || dead || hand) return;
        warm(i + 1);
        if (spin.screen === i) read(i);
        // Un tour complet ; un choix en plein mouvement repart de l'angle atteint.
        if (!spun && Math.abs(spin.angle) > Math.PI) spin.angle -= Math.sign(spin.angle) * TURN;
        const to = -toward * TURN;
        if (spun) go(to, i, settle, 420 + 900 * Math.abs(to - spin.angle) / TURN); else go(to, i, ease, SPIN);
      }
    };
  }
  return {section, show, live, stop: () => { lit = false; turn++; volume?.stop(); }};
}
