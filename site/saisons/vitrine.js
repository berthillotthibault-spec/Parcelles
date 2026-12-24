// Section des applis : une liste d'onglets, l'iPhone qui se retourne sur l'écran choisi, le texte de l'appli.
// Sans 3D, le téléphone est dessiné en CSS (.iphone) et montre la même capture.
import {APPS} from '../../apps.js';
import {icon} from '../../ui.js';
import {clamp, mix} from './mise-en-scene.js';

const REST = -0.4, SPIN = 1250;
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const badge = (app, size) => { const el = make('span', {className: 'pastille', innerHTML: icon(app.icon, {size})}); el.style.setProperty('--c', app.color); return el; };
const ease = k => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

/** Transforme la liste servie en onglets. `calm()` : animations coupées ; `paused()` : mises en pause par le visiteur. */
export function mountApps(section, {calm, paused}) {
  const list = section.querySelector('.applis-liste'), frame = make('div', {className: 'iphone'}), show = make('div', {className: 'vitrine'}, frame), sheet = make('div', {className: 'appli-fiche', id: 'appli-fiche', tabIndex: 0}), tabs = [];
  sheet.setAttribute('role', 'tabpanel'); show.setAttribute('aria-hidden', 'true'); list.setAttribute('role', 'tablist'); list.setAttribute('aria-labelledby', 'applis-titre');
  for (const li of list.querySelectorAll('li')) {
    const app = APPS.find(a => a.id === li.dataset.appli), title = li.querySelector('h3').textContent, text = li.querySelector('p').textContent, tab = make('button', {type: 'button', id: `appli-${app.id}`}, badge(app, 20), title);
    tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', sheet.id); li.setAttribute('role', 'presentation');
    tabs.push({app, title, tab, text, media: li.dataset.ecran}); li.replaceChildren(tab);
  }
  list.after(show, sheet);

  let chosen = -1, volume = null, starting = false, lit = false, turn = 0;
  function open(i, focus = false) {
    if (i === chosen) return;
    const {app, title, tab, text, media} = tabs[i], before = chosen;
    chosen = i;
    tabs.forEach((t, k) => { t.tab.setAttribute('aria-selected', String(k === i)); t.tab.tabIndex = k === i ? 0 : -1; });
    section.style.setProperty('--appli', app.color); sheet.setAttribute('aria-labelledby', tab.id);
    sheet.replaceChildren(make('div', {className: 'appli-texte'}, badge(app, 30), make('h3', {textContent: title}), make('p', {textContent: text})));
    // Chargée à l'approche seulement (loading se pose avant src).
    frame.replaceChildren(Object.assign(new Image(), {loading: 'lazy', alt: '', width: 804, height: 1748, src: `./ecrans/${media}.webp`}));
    if (volume) volume.turnTo(i, before); else if (before >= 0 && lit) live().catch(() => {});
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
      e.preventDefault(); open((to + tabs.length) % tabs.length, true);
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
    const {createScene} = await import('./scene.js'), canvas = make('canvas'), scene = await createScene(canvas, {bare: true, screens: tabs.map(t => ({media: t.media, cuts: []}))});
    const life = new AbortController(), {signal} = life, aim = [0, 0], lean = [0, 0], spin = {from: REST, to: REST, start: 0, screen: chosen, next: chosen};
    let seen = false, last = 0, time = 0, dirty = true, dead = false, asked = 0;
    // Une seule image en attente : revenir sur l'onglet du navigateur ne lance pas une deuxième boucle.
    const next = () => { asked ||= requestAnimationFrame(frameAt); };
    // À l'arrêt, rien ne reste : ni écouteur, ni mémoire graphique.
    const stop = () => { if (dead) return; dead = true; volume = null; life.abort(); eye.disconnect(); size.disconnect(); canvas.remove(); show.classList.remove('volume'); canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); };
    const layout = () => { scene.resize(show.clientWidth, show.clientHeight, Math.min(devicePixelRatio || 1, 2)); dirty = true; };
    const size = new ResizeObserver(layout), eye = new IntersectionObserver(entries => { const now = entries.at(-1).isIntersecting; if (now && !seen) { seen = true; wake(); } else if (!now) seen = false; });
    // Mémoire reprise par l'appareil : l'image fixe revient, et le volume se reconstruit au prochain choix.
    canvas.addEventListener('webglcontextlost', stop);
    const warm = i => scene.loadScreen((i + tabs.length) % tabs.length);
    const mine = turn;
    await scene.loadScreen(chosen);
    if (mine !== turn) return stop();
    spin.screen = spin.next = chosen;
    lit = true; show.prepend(canvas); show.classList.add('volume'); layout();
    size.observe(show);

    function frameAt(t) {
      asked = 0;
      if (dead) return;
      if (!seen || document.hidden) { last = 0; return; }
      next();
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0), still = paused(), moving = spin.start > 0;
      last = t;
      if (still && !dirty && !moving) return;
      if (!still) time += dt;
      for (const k of [0, 1]) lean[k] += ((still ? 0 : aim[k]) - lean[k]) * (1 - Math.exp(-dt * 5));
      let angle = REST;
      if (moving) {
        const k = still ? 1 : clamp((performance.now() - spin.start) / SPIN);
        angle = mix(spin.from, spin.to, ease(k)); spin.now = angle;
        // L'écran change pendant que le dos fait face.
        if (Math.cos(angle) < 0 || k === 1) spin.screen = spin.next;
        if (k === 1) { spin.start = 0; angle = REST; }
      }
      dirty = false;
      scene.show({turn: angle + lean[1] + Math.sin(time * 0.5) * 0.05, tilt: 0.07 + lean[0], lift: Math.sin(time * 0.8) * 0.03, screen: spin.screen, scale: 1.17, time});
    }
    const wake = () => { dirty = true; last = 0; next(); };
    eye.observe(show);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) wake(); }, {signal});
    show.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = show.getBoundingClientRect(); aim[0] = ((e.clientY - r.top) / r.height - 0.5) * 0.22; aim[1] = ((e.clientX - r.left) / r.width - 0.5) * 0.5; }, {signal});
    show.addEventListener('pointerleave', () => { aim[0] = aim[1] = 0; }, {signal});
    // Les voisins seulement : la mémoire graphique ne porte pas huit écrans d'avance.
    setTimeout(() => { warm(chosen + 1); }, 600);
    volume = {
      stop, warm,
      async turnTo(i, before) {
        await warm(i);
        if (i !== chosen || dead) return;
        warm(i + 1);
        // Un tour complet, dans le sens de la liste ; un choix en plein mouvement repart de l'angle atteint.
        const from = spin.start ? Math.atan2(Math.sin(spin.now), Math.cos(spin.now)) : REST;
        Object.assign(spin, {next: i, from, to: REST + (i < before ? -2 : 2) * Math.PI, start: performance.now()}); dirty = true;
      }
    };
  }
  return {show, live, stop: () => { lit = false; turn++; volume?.stop(); }};
}
