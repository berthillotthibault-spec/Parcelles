// Page « Douze mois » : menu, défilement, lumière, lamelles, applis et tarifs. Le studio 3D est chargé à part ;
// s'il échoue, la classe « vivant » est retirée et la page reste complète, immobile. Il repart si la cause disparaît.
import {PLANS, planPrice, formatPrice, priceNote} from '../../pricing.js';
import {DAY_HOURS} from './annee.js';
import {direct, leg, cue, sway, yields, clamp, smooth, mix, finesse, TEAM, HOME} from './mise-en-scene.js';
import {pulse, governor} from './cadence.js';
import {mountSteps} from './pas.js';
import {mountApps} from './vitrine.js';
import {mountMap} from './carte.js';
import {mountData} from './donnees.js';

const doc = document.documentElement;
const $ = (sel, root = document) => root.querySelector(sel), $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const easeOut = t => 1 - (1 - clamp(t)) ** 4;
// Durée du mouvement lent devant une étape, en secondes.
const STAY = 9;

// ——— Menu : encre sombre sur les sections claires, avec ou sans 3D ; panneau sur petit écran ———
const bar = $('.barre'), menu = $('.menu'), night = $$('.demarrer,.donnees'), light = $$('main > section:not([data-etape]),.passage'), under = new Set();
let inkWatch = null;
function watchInk() {
  inkWatch?.disconnect(); under.clear();
  // Une ligne au milieu du menu : la section qui la touche donne la couleur de l'encre.
  const y = Math.round(bar.offsetHeight / 2);
  inkWatch = new IntersectionObserver(list => { for (const e of list) { if (e.isIntersecting) under.add(e.target); else under.delete(e.target); } const dark = night.some(el => under.has(el)); bar.classList.toggle('sur-carte', dark); bar.classList.toggle('sur-clair', !dark && under.size > 0); }, {rootMargin: `-${y}px 0px -${Math.max(0, innerHeight - y - 1)}px 0px`});
  light.forEach(el => inkWatch.observe(el));
}
watchInk();
const openMenu = on => { bar.classList.toggle('ouvert', on); menu.setAttribute('aria-expanded', String(on)); menu.setAttribute('aria-label', on ? 'Fermer le menu' : 'Menu'); };
menu.addEventListener('click', e => {
  const on = !bar.classList.contains('ouvert');
  openMenu(on);
  // Au clavier (clic sans pointeur), le premier lien prend le focus : le panneau précède le bouton dans la page.
  if (on && !e.detail) requestAnimationFrame(() => $('#sections a').focus({preventScroll: true}));
});
bar.addEventListener('focusout', e => { if (e.relatedTarget && !bar.contains(e.relatedTarget)) openMenu(false); });
$('#sections').addEventListener('click', e => { if (e.target.closest('a')) openMenu(false); });
document.addEventListener('pointerdown', e => { if (!bar.contains(e.target)) openMenu(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && bar.classList.contains('ouvert')) { openMenu(false); menu.focus(); } });

// ——— Tarifs : le prix défile jusqu'à sa nouvelle valeur ———
for (const button of $$('[data-rythme]')) button.addEventListener('click', () => {
  for (const b of $$('[data-rythme]')) b.setAttribute('aria-pressed', String(b === button));
  const cycle = button.dataset.rythme;
  for (const plan of PLANS) {
    const el = $(`[data-price="${plan.id}"]`), to = planPrice(plan, cycle).perMonth, from = Number(el.dataset.now || plan.monthly), t0 = performance.now(), run = ++el.run || (el.run = 1);
    el.dataset.now = to;
    $(`[data-note="${plan.id}"]`).textContent = cycle === 'annual' ? priceNote(plan, 'annual').replace(' · ', ', ') : 'Payé chaque mois après l’essai';
    const step = now => {
      const k = calm() ? 1 : easeOut((now - t0) / 650);
      if (el.run !== run) return;
      const v = mix(from, to, k); el.textContent = k < 1 ? `${Number.isInteger(to) ? Math.round(v) : v.toFixed(2).replace('.', ',')} €` : formatPrice(to);
      if (k < 1) requestAnimationFrame(step);
    };
    step(t0);
  }
  if (chosen) advise(chosen);
});

// ——— Combien serez-vous ? Une lamelle par personne : le forfait et son prix suivent (limites de pricing.js) ———
const count = $('#personnes'), wall = $('.barres'), slabs = $$('i', wall);
let chosen = 0;
function advise(n) {
  chosen = n; count.value = n;
  const plan = PLANS.find(p => n <= p.users), cycle = $('[data-rythme][aria-pressed=true]').dataset.rythme, people = n === 1 ? '1 personne' : n === 12 ? '12 personnes et plus' : `${n} personnes`, said = `${people}\u00a0: ${plan.name}, ${formatPrice(planPrice(plan, cycle).perMonth)} par mois`;
  $('.combien').dataset.personnes = n; $('[data-combien]').textContent = said; count.setAttribute('aria-valuetext', said);
  slabs.forEach((el, i) => el.classList.toggle('la', i < n));
  for (const p of PLANS) { const card = $(`[data-plan="${p.id}"]`), title = $('h4', card), on = p === plan; card.classList.toggle('choisi', on); if (on) title.dataset.pour = n === 1 ? 'Pour vous' : `Pour ${people}`; else delete title.dataset.pour; }
}
count.addEventListener('input', () => advise(Number(count.value)));
// Au doigt ou à la souris : la lamelle sous le pointeur, en glissant aussi.
const under12 = e => { const r = slabs[0].getBoundingClientRect(), end = slabs[11].getBoundingClientRect().right; const n = 1 + Math.floor(clamp((e.clientX - r.left) / (end - r.left), 0, 0.9999) * 12); if (n !== chosen) advise(n); };
// Un doigt qui fait défiler la page ne répond pas à la question : il faut toucher, ou glisser de côté.
let press = null;
wall.addEventListener('pointerdown', e => { if (e.button) return; press = {id: e.pointerId, x: e.clientX, slide: e.pointerType === 'mouse'}; if (press.slide) { wall.setPointerCapture(e.pointerId); under12(e); } });
wall.addEventListener('pointermove', e => { if (e.pointerId !== press?.id) return; press.slide ||= Math.abs(e.clientX - press.x) > 10; if (press.slide) under12(e); });
wall.addEventListener('pointerup', e => { if (e.pointerId === press?.id) under12(e); press = null; });
wall.addEventListener('pointercancel', () => { press = null; });

// ——— Lamelles et ratures : elles prennent leur place à l'arrivée du visiteur, une fois ———
const rise = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { e.target.style.removeProperty('--l'); rise.unobserve(e.target); } }, {rootMargin: '0px 0px -18% 0px'});
if (doc.classList.contains('vivant')) for (const el of $$('.places,.jamais')) { el.style.setProperty('--l', '0'); $$('i', el).forEach((i, k) => { i.style.transitionDelay = `${k * 45}ms`; }); rise.observe(el); }

// ——— Impression : réponses dépliées et images différées chargées ———
let unfolded = [];
addEventListener('beforeprint', () => { unfolded = $$('details:not([open])'); for (const d of unfolded) d.open = true; for (const i of $$('img[loading=lazy]')) i.loading = 'eager'; });
addEventListener('afterprint', () => { for (const d of unfolded) d.open = false; unfolded = []; });

// ——— Arrivée directe sur une section (accueil.html#tarifs) : la page a pu changer de hauteur depuis le saut du navigateur
// (police, mise en page) ; on recale une fois, sauf si le visiteur a déjà bougé ou s'il revient en arrière ———
const goal = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (goal && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
  let touched = false;
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, {once: true, passive: true});
  const loaded = document.readyState === 'complete' ? null : new Promise(done => addEventListener('load', done, {once: true}));
  Promise.all([loaded, document.fonts?.ready]).then(() => requestAnimationFrame(() => { if (!touched) goal.scrollIntoView({behavior: 'instant'}); }));
}
// Jusque-là, aucun défilement doux : la page est déjà au bon endroit (accueil.html), le navigateur n'a pas à y aller en roulant.
const landed = () => requestAnimationFrame(() => requestAnimationFrame(() => doc.classList.remove('arrive')));
if (document.readyState === 'complete') landed(); else addEventListener('load', landed, {once: true});

// ——— Titres éclairés par le balayage de lumière : lettres séparées pour l'œil, phrase entière pour les lecteurs d'écran ———
const titles = [];
function splitTitle(h) {
  const text = h.textContent.trim().replace(/[ \n\t]+/g, ' '), read = Object.assign(document.createElement('span'), {className: 'lu', textContent: text}), seen = document.createElement('span');
  seen.setAttribute('aria-hidden', 'true');
  text.split(' ').forEach((word, i) => { if (i) seen.append(' '); seen.append(Object.assign(document.createElement('span'), {className: 'mot', textContent: word})); });
  h.replaceChildren(read, seen);
  const box = h.closest('[data-etape]');
  return {h, step: Number(box.dataset.etape), words: $$('.mot', seen).map(el => ({el, x: 0, now: ''}))};
}

// Un trajet est en cours : la vitrine des applis laisse la carte graphique à la grande scène.
let steering = () => false;
const calm = () => paused || !doc.classList.contains('vivant');
let paused = false;

// ——— Studio ———
const canvas = $('.scene'), still = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
let studio = null, scene = null;
async function live() {
  const life = new AbortController(), {signal} = life, nav = $('.mois'), months = $$('a', nav), mark = $('.curseur', nav), pauseButton = $('.pause'), send = $('[data-envoi]'), sendItems = $$('li', send);
  const steps = $$('[data-etape]').sort((a, b) => a.dataset.etape - b.dataset.etape), farewell = $('.fin .texte');
  // Textes des étapes : chacun tient sa place à l'écran pendant que la page défile, et ses blocs se suivent.
  const cues = [...$$('.ouverture-texte,.legende').map(text => ({step: 0, text})), ...$$('.chapitre .texte').map(text => ({step: Number(text.closest('[data-etape]').dataset.etape), text}))].map(c => ({...c, parts: c.text.className === 'legende' ? [c.text] : [...c.text.children], at: 0, gate: 1, on: true, shown: []}));
  if (!titles.length) titles.push(...$$('[data-lumiere]').map(splitTitle));
  // Un chapitre raconte un ou plusieurs mois (avril : de février à avril) : la frise les marque tous. [premier, nombre]
  const covers = steps.map(el => { const own = months.flatMap((a, i) => (a.hash === `#${el.id}` ? [i] : [])); return own.length ? [own[0], own.length] : null; });
  covers[0] = covers[1]; covers[steps.length - 1] = covers[steps.length - 2];
  const showRuler = on => { if (nav.dataset.on !== String(on)) { nav.dataset.on = on; nav.style.visibility = on ? '' : 'hidden'; } };
  const upright = matchMedia('(max-width: 47rem), (orientation: portrait)');
  // Arrêt : la page simple prend le relais, sans rien garder de la scène dans le document.
  let dead = false;
  function stop() {
    if (dead) return;
    dead = true; life.abort(); studio = null; scene?.playScreen(-1, false); apps.stop(); doc.classList.remove('vivant', 'pret'); pauseButton.hidden = true;
    nav.removeAttribute('style'); nav.classList.remove('lamelles'); months.forEach(a => { a.removeAttribute('style'); a.removeAttribute('aria-current'); }); steering = () => false;
    for (const el of [farewell, ...cues.flatMap(c => [c.text, ...c.parts])]) { el.removeAttribute('style'); el.classList.remove('absent'); } titles.forEach(q => q.words.forEach(w => { w.now = ''; w.el.removeAttribute('style'); }));
  }
  studio = {stop};
  const {createScene} = await import('./scene.js');
  scene ||= await createScene(canvas);
  if (dead) return;
  pauseButton.hidden = false;

  let vw = 0, vh = 0, spans = [], stops = [], roomy = 0.45, strip = 0.05, fits = [], keep = {right: 0, top: 1}, measured = false;
  function layout() {
    vw = doc.clientWidth; vh = canvas.clientHeight || innerHeight;
    scene.resize(vw, vh, finesse({width: vw, height: vh, dpr: devicePixelRatio}));
    const page = scrollY;
    for (const c of cues) { c.at = 0; c.text.style.translate = ''; }
    spans = steps.map(el => { const top = el.getBoundingClientRect().top + page; return {top, hold: Math.max(top, top + el.offsetHeight - innerHeight), stick: top + el.offsetHeight - ($('.colle', el)?.offsetHeight || innerHeight)}; });
    // La fin attend sous les lamelles de jour : son contenu se pose un peu plus bas que le haut de la section.
    spans[last].rest = spans[last].top + parseFloat(getComputedStyle(steps[last]).paddingTop);
    // `hold` : la page garde l'étape à l'écran ; `stick` : le texte reste collé, un peu plus longtemps quand la barre du navigateur mobile est repliée.
    spans[0].hold = spans[0].stick = 0; strip = $('.nom', nav).offsetHeight / vh;
    // Arrêts de la page : l'ouverture, les sept chapitres, les applis ; puis la fin de page, qui commence là où finissent les questions.
    const bottom = doc.scrollHeight - innerHeight, {top: ending, rest: close} = spans[last];
    stops = [...spans.slice(0, last).map(s => s.top), apps.section.getBoundingClientRect().top + page, ending - innerHeight, close, ...(bottom > close + 8 ? [bottom] : [])];
    // En portrait, les lamelles montent jusque sous les boutons de l'ouverture.
    roomy = clamp(1 - ($('.ouverture-texte').getBoundingClientRect().bottom + page + 26) / vh, 0.3, 0.72);
    // Les lamelles placées sous le texte de l'ouverture s'arrêtent avant lui (écrans bas, téléphone en paysage).
    // Un élément masqué n'a pas de place : sa boîte vide fausserait la mesure dès que la page est défilée.
    const boxes = $$('.ouverture .mot, .ouverture-texte > p:first-of-type, .ouverture .actions a, .gratuit').map(el => el.getBoundingClientRect()).filter(r => r.width);
    // La légende se pose juste au-dessus de la lamelle d'octobre.
    doc.style.setProperty('--aout', (strip + 0.13 + tall[10] * (0.86 - 0.13 - strip)).toFixed(3));
    doc.style.setProperty('--octobre', (strip + 0.11 + tall[0] * (roomy - 0.11 - strip)).toFixed(3));
    keep = {right: Math.max(...boxes.map(r => r.right)) / vw, top: 1 - (Math.max(...boxes.map(r => r.bottom)) + page + 14) / vh};
    // Texte très agrandi ou écran minuscule : dès qu'un texte ne tient plus dans sa place, la page simple prend le relais.
    const cramped = el => $('.texte', el).offsetHeight > vh * (1 - strip) - parseFloat(getComputedStyle($('.colle', el)).paddingTop);
    if (measured && (keep.top < strip + 0.02 || (!upright.matches && keep.right > 0.64) || steps.slice(1).some(cramped))) return stop();
    // En portrait, le téléphone occupe la place laissée entre la fin du texte et la frise ; sans place, il s'efface.
    fits = steps.map((el, i) => {
      const from = i ? $('.texte', el).getBoundingClientRect().bottom - $('.colle', el).getBoundingClientRect().top + 14 : (1 - roomy) * vh, to = vh * (1 - strip) - 12, free = to - from;
      return {scale: clamp(free / (vh * 0.8), 0.36, 0.82), from: from / vh, dy: 0.5 - (from + free / 2) / vh, away: free < (i ? 190 : 130) ? 1 : 0};
    });
    for (const t of titles) for (const w of t.words) { const r = w.el.getBoundingClientRect(); w.x = (r.left + r.width / 2) / vw; }
    scene.dirty = true;
  }
  // Le pied de page glisse par-dessus la fin de la scène : le bouton final n'est pas poussé hors de l'écran.
  const foot = $('.pied'), overlap = () => doc.style.setProperty('--pied', `${foot.offsetHeight}px`);

  // Défilement vers avancement : une étape par arrêt, trajet entre deux.
  const last = steps.length - 1;
  function locate(y) {
    if (y >= spans[last].top - innerHeight) return last;
    for (let i = last - 1; i >= 0; i--) if (y >= spans[i].top) {
      const {hold} = spans[i];
      return y <= hold || i === last - 1 ? i : i + (y - hold) / (spans[i + 1].top - hold);
    }
    return 0;
  }
  const onScreen = y => y < spans[last - 1].hold + innerHeight - 2 || y > spans[last].top - innerHeight;

  // Hauteur des lamelles : durée du jour, de la plus courte à la plus longue.
  const lo = Math.min(...DAY_HOURS), hi = Math.max(...DAY_HOURS), tall = DAY_HOURS.map(h => ((h - lo) / (hi - lo)) ** 1.3);
  const slats = {w: new Float32Array(12).fill(1), hot: new Float32Array(12), edges: new Float32Array(13), tops: new Float32Array(12), merge: 0, base: 0};
  let hovered = -1;
  months.forEach((a, i) => { const set = v => { hovered = v; ask(); }, off = () => { if (hovered === i) set(-1); }; a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set(i); }, {signal}); a.addEventListener('pointerleave', off, {signal}); a.addEventListener('focus', () => set(i), {signal}); a.addEventListener('blur', off, {signal}); });

  const pointer = {x: 0.5, y: 0.5, on: false, moved: false};
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') Object.assign(pointer, {x: e.clientX / vw, y: e.clientY / vh, on: true, moved: true}); ask(); }, {passive: true, signal});
  // L'iPhone se prend et se tourne, au doigt ou à la souris ; lâché, il revient de face par le chemin le plus court.
  // Les lamelles de l'ouverture sont des liens : tant que le doigt n'a pas glissé, elles gardent leur clic.
  const held = {id: -1, x: 0, y: 0, from: 0, angle: 0, speed: 0, when: 0, on: false};
  for (const el of [canvas, nav]) el.addEventListener('pointerdown', e => { if (e.button || held.id >= 0) return; Object.assign(held, {id: e.pointerId, x: e.clientX, y: e.clientY, from: held.angle, speed: 0, when: e.timeStamp, on: false}); }, {signal});
  nav.addEventListener('dragstart', e => e.preventDefault(), {signal});
  addEventListener('pointermove', e => {
    if (e.pointerId !== held.id) return;
    const gone = e.clientX - held.x;
    if (!held.on) { if (Math.abs(gone) < 7 || Math.abs(gone) < Math.abs(e.clientY - held.y)) return; held.on = true; canvas.setPointerCapture?.(e.pointerId); canvas.classList.add('tenu'); }
    const to = held.from + gone * Math.PI / Math.min(520, vw * 0.8);
    held.speed = (to - held.angle) / Math.max(1, e.timeStamp - held.when) * 1000; held.when = e.timeStamp; held.angle = to; pointer.moved = true; ask();
  }, {signal});
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    if (e.pointerId !== held.id) return;
    held.id = -1; canvas.classList.remove('tenu');
    const flung = held.on && type === 'pointerup' && e.timeStamp - held.when < 90 ? clamp(held.speed, -8, 8) * 0.3 : 0;
    held.angle -= Math.round((held.angle + flung) / (2 * Math.PI)) * 2 * Math.PI; held.on = false; ask();
  }, {signal});
  // Ce qui se joue à une étape suit le temps passé devant elle : `stay` secondes à l'étape, `finale` secondes devant la fin.
  const now = {p: 0, local: 0, open: 1, stay: 0, finale: 0, sent: 0, scroll: scrollY, time: 0}, lean = [0, 0], received = [0, 0];
  const day = $$('.passage:not(.bas) i');
  // Inertie de l'iPhone (de côté, de haut en bas, en rotation), vent du trajet, et état de l'image d'avant pour le flou de mouvement.
  const drag = [sway(), sway(), sway(6, 0.46)], gust = [0, 0], gale = [0, 0];
  let past = null, landing = false, shownOnce = false;
  const beat = pulse(), drive = governor({floor: 0.55, start: 0.85}), poise = governor({floor: 0.8, late: 1.9}), written = months.map(() => []);
  let before = performance.now(), called = 0, shownSend = -1, shownDawn = '', asked = 0, awake = performance.now(), rest = 0, pair = null, fine = 1, rolling = false, ended = '', route = '', posed = null, slip = null, blind = false, uneven = true;
  // Une seule image demandée à la fois ; rien n'est redemandé hors de l'écran ni en pause : défiler, bouger la souris ou
  // recevoir une capture réveille la scène.
  function ask() { if (!dead) asked ||= requestAnimationFrame(frame); }
  scene.wake = ask;
  // Un geste, une étape. Le dernier lien de la page vers l'année et la frise des mois prennent le même trajet.
  const ids = [...steps.slice(0, last).map(el => el.id), apps.section.id];
  const steer = mountSteps({
    signal, read: () => ({stops, free: last}), cut: () => paused, find: hash => ids.indexOf(hash.slice(1)),
    start: j => { awake = performance.now(); if (j > 0 && j < last) scene.loadScreen(j - 1); ask(); },
    claim: () => { held.id = -1; held.on = false; canvas.classList.remove('tenu'); }
  });

  /** Textes des étapes. `leg` : trajet en cours ; `dawn` : part de la nuit déjà recouverte par la page claire. */
  function speak([i, j, f], y, dawn, dt, front) {
    const aim = steer.goal(), home = steer.home();
    for (const c of cues) {
      const leaving = c.step === i, near = leaving || c.step === j, {top, stick} = spans[c.step];
      // Un trajet qui passe devant un chapitre sans s'y arrêter n'en montre pas le texte.
      const wanted = aim < 0 || aim === c.step || home === c.step || (aim >= last && f === 0) ? 1 : 0;
      c.gate = paused || !near ? wanted : c.gate + clamp(wanted - c.gate, -dt * 8, dt * 8);
      let on = false, extra = 0;
      if (near) c.parts.forEach((el, k) => {
        const [show, drift] = c.step === last - 1 && dawn > 0 ? cue(dawn * 1.3, true, k) : cue(f, leaving, k), slide = show > 0 && show < 1 ? drift * vh * (drift < 0 ? 0.026 : 0.055) : 0, seen = (show * c.gate).toFixed(3), moved = slide && el !== c.text ? `0 ${slide.toFixed(2)}px` : '', was = c.shown[k] ||= {seen: '1', moved: ''};
        if (Number(seen)) on = true;
        if (el === c.text) extra = slide;
        if (was.seen !== seen) { was.seen = seen; el.style.opacity = seen === '1.000' ? '' : seen; }
        if (was.moved !== moved) { was.moved = moved; el.style.translate = moved; }
      });
      // Invisible mais pas caché : un lecteur d'écran lit tous les chapitres, et la page le suit.
      if (on !== c.on) { c.on = on; c.text.classList.toggle('absent', !on); if (!on) c.parts.forEach((el, k) => { el.style.opacity = '0'; c.shown[k] = {seen: '0.000', moved: el.style.translate}; }); }
      // Compensation exacte du défilement, au même instant que lui et sans arrondi : le texte ne tremble pas.
      const at = !on ? 0 : extra + (y < top && c.step ? y - top : y > stick ? y - stick : 0);
      if (at !== c.at) { c.at = at; c.text.style.translate = at ? `0 ${at}px` : ''; }
    }
    for (const title of titles) if (title.step === i || title.step === j) {
      // Le titre de l'ouverture est lu avant que la scène démarre : elle ne l'éteint pas pour le rallumer.
      const lit = j && title.step === j && f < 1 ? front : 1;
      for (const w of title.words) { const v = (0.14 + 0.86 * smooth(clamp((lit * 1.35 - w.x) / 0.28))).toFixed(2); if (v !== w.now) { w.now = v; w.el.style.opacity = v; } }
    }
    // La fin monte avec la page, sous les lamelles de jour : elle s'éclaire en approchant de sa place.
    // Une fois en place, elle reste pleine : au bas de la page, son bouton ne doit pas paraître désactivé.
    const said = clamp(1.18 - Math.max(0, spans[last].rest - y) / innerHeight / 0.9).toFixed(3);
    if (said !== ended) { ended = said; farewell.style.opacity = said; farewell.classList.toggle('absent', !Number(said)); }
  }

  function frame(t) {
    asked = 0;
    if (dead) return;
    // Le trajet avance d'abord, à l'heure de l'image : la page, les textes et la scène montrent le même instant.
    const going = steer.advance(t), gap = t - called;
    called = t;
    if (going) awake = t;
    if (going !== rolling) { rolling = going; uneven = true; if (going) poise.rest(); else drive.rest(); }
    // Page immobile depuis un moment : une image sur deux suffit à la lumière et à l'air du mois.
    if (scrollY !== now.scroll || pointer.moved || hovered >= 0 || (now.stay > 0 && now.stay < STAY) || (now.finale > 0 && now.finale < 4)) awake = t;
    const idle = t - awake > 2200 && now.time > 5;
    // Au passage vers la page claire, la vitrine dessine aussi : la nuit, presque couverte, lui laisse la carte graphique.
    if (!going && !scene.dirty && (idle || Number(shownDawn) > 0.28) && (rest = (rest + 1) % (idle ? 2 : 3))) { uneven = true; if (idle) beat.tick(gap); ask(); return; }
    const y = scrollY, seen = onScreen(y), raw = t - before, dt = Math.min(0.05, raw / 1000);
    before = t;
    if (document.hidden) { scene.playScreen(-1, false); return; }
    // Sous les sections opaques, la frise est cachée : elle ne doit pas non plus recevoir le clavier.
    if (!seen) { now.finale = 0; posed = past = null; drag.forEach(d => d.still()); blind = uneven = true; showRuler(false); scene.playScreen(-1, false); if (going) ask(); return; }
    const target = locate(y), jump = Math.abs(target - now.p), moved = Math.abs(y - now.scroll);
    now.scroll = y;
    // Derrière les sections opaques, et de l'année à la fin de la page, la scène change d'un coup : elle reparaît en place. Conduite ou tenue par le doigt, la scène suit la page de près.
    const k = paused || blind || target === last || now.p === last ? 1 : 1 - Math.exp(-dt * (going || steer.held() ? 34 : 8));
    now.p = jump < 0.0004 ? target : mix(now.p, target, k); blind = false;
    // Un lien qui saute des chapitres relie directement le départ et l'arrivée, jusqu'à ce que la scène y soit posée.
    const trip = steer.trip();
    if (trip) { const ends = trip.map(j => Math.min(j, last - 1)); pair = ends[0] === ends[1] ? null : ends; }
    else if (pair && (now.p === target || !pair.includes(target))) pair = null;
    // Arrivé : le temps court. En route, tout se range pour l'étape d'après. En pause, l'étape est montrée finie.
    const here = Math.round(target), there = Math.abs(target - here) < 0.004 && Math.abs(now.p - here) < 0.03;
    now.stay = !there ? 0 : paused ? STAY : now.stay + dt;
    const told = 1 - (1 - clamp(now.stay / STAY)) ** 2;
    now.local = paused ? told : mix(now.local, told, 1 - Math.exp(-dt * (there ? 5 : 3)));
    now.finale = target !== last ? 0 : paused ? 60 : now.finale || y > spans[last].rest - innerHeight * 0.45 ? now.finale + dt : 0;
    const settled = slats.hot.every((v, i) => Math.abs(v - (i === hovered ? 1 : 0)) < 0.01);
    if (paused && jump < 0.0004 && moved < 0.5 && !scene.dirty && !pointer.moved && settled) return;
    ask();
    scene.dirty = false; pointer.moved = false;
    if (!paused) now.time += dt;

    const [from, to, part] = leg(now.p, pair);
    // Les blocs ne changent d'ouverture qu'une fois refermés (direct) : ils finissent toujours de s'ouvrir devant le visiteur.
    now.open = paused ? 1 : there ? mix(now.open, 1, 1 - Math.exp(-dt * 3.8)) : Math.abs(part - 0.5) < 0.2 ? 0.35 : now.open;
    const wide = !upright.matches, st = direct(now.p, {wide, local: now.local, open: now.open, trip: pair}), p = st.at, nearest = Math.round(p), age = paused && now.time < 4 ? 9 : now.time;
    // Première lumière au chargement, puis à l'arrivée de chaque étape.
    const sweep = p < 0.02 ? smooth(clamp((age - 0.35) / 2)) : 1, front = p < 0.02 ? sweep : st.front, dawn = clamp((y - spans[last - 1].hold) / innerHeight);
    speak(st.leg, y, dawn, dt, front);

    // Lamelles : elles montent au chargement, s'élargissent sous le pointeur, puis se rejoignent en un seul mur de verre.
    const end = p > 7.6, merge = end ? 0 : smooth(clamp((p - 0.02) / 0.5)), follow = 1 - Math.exp(-dt * 9), base = end ? 0 : strip, grown = end ? now.finale : age;
    let total = 0, x = 0;
    for (let i = 0; i < 12; i++) { slats.w[i] += ((wide && hovered === i && merge < 0.2 ? 2.1 : 1) - slats.w[i]) * follow; slats.hot[i] += ((hovered === i && merge < 0.5 ? 1 : 0) - slats.hot[i]) * follow; total += slats.w[i]; }
    // À la fin, l'année se rouvre : les douze lamelles remontent derrière le téléphone, plus basses que le titre.
    const room = end ? (wide ? [0.12, 0.6] : [0.1, 0.5]) : wide ? [0.13, 0.86] : [0.11, roomy];
    for (let i = 0; i < 12; i++) {
      slats.edges[i] = x; x += slats.w[i] / total;
      const limit = !end && slats.edges[i] < keep.right ? Math.max(base + 0.04, keep.top) : 1;
      slats.tops[i] = Math.min(limit, base + (room[0] + tall[i] * (room[1] - room[0] - base)) * (1 - (1 - clamp((grown - i * 0.07) / 1.5)) ** 4));
    }
    slats.edges[12] = 1; slats.merge = merge; slats.base = base;
    // La frise ne change jamais de taille (aucun saut de mise en page) : on découpe et on déplace seulement ses étiquettes.
    if (p < 0.03) months.forEach((a, i) => { const own = [slats.tops[i].toFixed(4), `${(((slats.edges[i] + slats.edges[i + 1]) / 2 - (i + 0.5) / 12) * vw).toFixed(1)}px`]; ['--haut', '--x'].forEach((name, n) => { if (written[i][n] !== own[n]) a.style.setProperty(name, written[i][n] = own[n]); }); });
    nav.classList.toggle('lamelles', p < 0.03);
    if (nav.dataset.now !== String(nearest)) { nav.dataset.now = nearest; months.forEach((a, i) => (nearest && i >= covers[nearest][0] && i < covers[nearest][0] + covers[nearest][1] ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); if (nearest) { const [at, many] = covers[nearest], name = i => $('.nom', months[i]).textContent; nav.style.setProperty('--t', at); nav.style.setProperty('--n', many); if (now.time > 1 && !paused) mark.animate([{opacity: 0}, {opacity: 1}], {duration: 420, easing: 'ease-out'}); mark.textContent = many > 1 ? `${name(at)} – ${name(at + many - 1)}` : name(at); } }
    showRuler(p < 7.5);
    // Sortie de la nuit : les lamelles de jour se lèvent, les plus hautes d'abord, puis la page claire les suit.
    if (dawn.toFixed(3) !== shownDawn) { shownDawn = dawn.toFixed(3); day.forEach((el, i) => { el.style.setProperty('--l', smooth(clamp(dawn * 2.6 - (1 - tall[i]) * 0.42)).toFixed(3)); }); }

    // La nuit, le réseau revient au milieu de l'étape : les saisies partent, les autres téléphones s'allument.
    // Ce qui est envoyé le reste, même si l'on repart avant la fin.
    now.sent = p > 6.6 ? 3 : p < 5.6 ? 0 : Math.max(now.sent, there && here === 6 ? Math.floor(clamp((now.stay - 1.2) / 3.2) * 3.99) : 0);
    const gone = now.sent;
    if (gone !== shownSend) {
      shownSend = gone; send.classList.toggle('la', gone > 0); $('[data-reseau]', send).textContent = gone ? 'Réseau retrouvé' : 'Pas de réseau'; $('[data-compte]', send).textContent = gone ? `${gone} saisie${gone > 1 ? 's' : ''} sur 3 envoyée${gone > 1 ? 's' : ''}` : '3 saisies gardées';
      sendItems.forEach((li, i) => { const ok = i < gone; li.classList.toggle('parti', ok); $('span', li).textContent = ok ? 'Envoyé aux autres appareils' : 'Gardé dans le téléphone'; });
    }
    for (const i of [0, 1]) received[i] = mix(received[i], gone > i ? 1 : 0, paused ? 1 : 0.07);

    // L'objet suit à peine le pointeur : juste assez pour que les reflets vivent.
    const aim = pointer.on && !paused ? [(pointer.y - 0.5) * 0.10, (pointer.x - 0.5) * 0.17] : [0, 0];
    for (const i of [0, 1]) lean[i] = mix(lean[i], aim[i], 1 - Math.exp(-dt * 4));
    if (!held.on && held.angle) { held.angle = Math.abs(held.angle) < 0.002 ? 0 : held.angle * Math.exp(-dt * 4.2); pointer.moved = true; }

    const active = nearest >= 1 && nearest <= 7 ? nearest - 1 : -1;
    for (const i of [active, active + 1, ...(active > 3 ? [TEAM] : []), ...(nearest > 7 ? [HOME] : [])]) if (i >= 0 || now.time > 1) scene.loadScreen(Math.max(0, i));
    // Page posée : la suite se prépare. En trajet, rien n'est décodé ni envoyé à la carte graphique.
    if (now.stay > 0.9 && !going) { scene.stock(Math.max(0, active + 1)); scene.readyClip(active + 1); }
    scene.playScreen(there && !going && dawn < 0.02 ? active : -1, !paused);
    const amount = from === 0 ? smooth(clamp((part - 0.35) * 2)) : 1;
    if (!wide) { const u = fits[Math.min(last - 1, from)], v = fits[Math.min(last - 1, to)], q = st.turn; if (!end) { st.scale = mix(u.scale, v.scale, q) * st.grow; st.dy = mix(u.dy, v.dy, q) - 0.375 * (st.grow - 1) * mix(u.scale, v.scale, q); } else st.scale = 1; st.pose[1] -= 6 * mix(u.away, v.away, q); }
    // Écran peu allongé (tablette couchée) : les gros plans reculent pour laisser sa colonne au texte.
    else {
      st.scale = 1 - (1 - clamp(vw / vh / 1.62, 0.7, 1)) * Math.max(clamp((st.pose[6] - 1) / 0.3), st.trio);
      // Téléphone couché : le texte prend toute la hauteur, l'astre se glisse derrière l'iPhone.
      if (vh < 500) st.astre = st.astre.map(([sx, ...more]) => [mix(0.5 + st.dx, sx, 0.15), more[0], more[1] * 0.9, more[2]]);
    }
    // Au chargement, le téléphone monte avec les lamelles.
    if (from === 0) st.pose[1] -= 6.2 * (1 - clamp((age - 0.45) / 1.9)) ** 4 * (1 - st.turn);
    // Arrivé par un lien sur un chapitre, il finit de monter pendant que le fond du mois se lève.
    else if (landing && age < 1.5) st.pose[1] -= 0.85 * (1 - clamp(age / 1.5)) ** 4;
    // Trajet détourné en route (autre lien, barre de défilement) : l'iPhone rejoint le nouveau chemin depuis là où il est, sans sauter.
    const way = String(pair), whole = [...st.pose, st.dx];
    if (way !== route) { route = way; slip = paused || !posed ? null : posed.map((v, n) => (n === 4 ? Math.atan2(Math.sin(v - whole[n]), Math.cos(v - whole[n])) : v - whole[n])); }
    if (slip) { const left = Math.exp(-dt * 4.5); slip = slip.map(v => v * left); whole.forEach((v, n) => { whole[n] = v + slip[n]; }); if (slip.every(v => Math.abs(v) < 0.001)) slip = null; }
    posed = whole; st.pose = whole.slice(0, 7); st.dx = whole[7];
    // Inertie : l'écart au ressort penche l'iPhone, puis le balance en s'éteignant. Vent : l'air du mois part à l'opposé du trajet.
    const from0 = past ? past.travel : null, travel = [st.dx, p], cut = paused || !from0 || Math.abs(p - from0[1]) > 0.4;
    if (cut) drag.forEach(d => d.still());
    const [side, high, turned] = [st.dx, st.pose[1], st.pose[4]].map((v, n) => (paused ? 0 : drag[n].add(v, dt)));
    st.pose[5] += yields(side * 1.5, 0.2); st.pose[4] += yields(turned * 0.22 - side * 1.4, 0.36); st.pose[3] += yields(high * 0.2, 0.14);
    const wind = cut ? [0, 0] : [(from0[0] - travel[0]) * 5.5, clamp(p - from0[1], -0.1, 0.1) * 2.4];
    for (const n of [0, 1]) { gust[n] += wind[n]; gale[n] = mix(gale[n], wind[n] / Math.max(dt, 0.004), cut ? 1 : 1 - Math.exp(-dt * 24)); }
    // La page claire recouvre la nuit : l'iPhone monte avec elle.
    if (!end) st.pose[1] += 1.3 * smooth(dawn);
    // Page immobile : une image sur deux laisse le temps de dessiner à la pleine définition, même sur une machine chargée.
    const wish = going ? drive.value : idle ? 1 : poise.value;
    fine = Math.abs(fine - wish) < 0.004 ? wish : mix(fine, wish, 1 - Math.exp(-dt * (going ? 16 : 6)));
    const shot = {
      ...st, dy: end ? (wide ? 0.005 : 0.322 - Math.max(0.34, fits[last].from + 0.01)) - clamp((spans[last].rest - y) / vh) : st.dy, time: now.time, lean: [lean[0], lean[1] + held.angle], front, sweep, slats, received, fine, moving: going || steer.held(),
      send: gone ? 1 : 0, heads: [0, 1].map(i => ((now.time * 0.42 + i * 0.5) % 1.25)), assemble: end ? 1 - (1 - clamp((now.finale - 0.2) / 1.7)) ** 3 : 0, launch: end ? smooth(clamp((now.finale - 2.3) / 0.9)) : 0,
      text: end ? [0.1, 0.42, 1, 0.55] : wide ? [0.74, mix(0.86, 1.02, st.dark), 2, 0.94 * amount] : [0.16, 0.5, 1, 0.94 * amount], halo: [0.5 + st.dx, 0.5 + st.dy, 0.5 * st.scale * Math.min(1.3, st.pose[6]), end ? 0.35 : 0.6 * Math.max(amount, 0.75)],
      travel, gust: [...gust], gale: [...gale], haze: end ? 0.5 * smooth(clamp(now.finale / 2)) : smooth(clamp((p - 0.35) / 0.5)), dt: raw / 1000, before: cut || raw > 120 ? null : past
    };
    scene.render(shot);
    past = shot; past.before = null;
    if (!shownOnce) { shownOnce = true; doc.classList.add('pret'); }

    // Finesse ajustée à la machine (cadence.js) : en trajet d'abord, à l'arrêt seulement si elle peine vraiment. Une image espacée exprès ne compte pas.
    if (!paused && !uneven && now.time > 1.5) { if (going) drive.feed(raw, beat.beat); else if (!idle) poise.feed(raw, beat.beat); }
    uneven = false;
  }
  pauseButton.addEventListener('click', () => { paused = !paused; pauseButton.setAttribute('aria-pressed', String(paused)); scene.dirty = true; ask(); }, {signal});
  pauseButton.setAttribute('aria-pressed', String(paused));
  let timer = 0;
  const again = () => { clearTimeout(timer); timer = setTimeout(() => { if (dead) return; overlap(); layout(); steer.hold(); ask(); }, 120); };
  addEventListener('resize', again, {signal});
  // Texte agrandi dans les réglages du navigateur : la fenêtre ne change pas, le bloc de texte si.
  const grown = new ResizeObserver(again); grown.observe($('.ouverture-texte')); signal.addEventListener('abort', () => grown.disconnect());
  addEventListener('scroll', ask, {passive: true, signal});
  document.addEventListener('visibilitychange', () => { before = performance.now(); drive.drop(); poise.drop(); ask(); }, {signal});
  overlap(); layout();
  // L'écran que l'iPhone montrera d'abord : reçu et décodé pendant que la carte graphique se prépare.
  const firstStep = () => Math.round(locate(scrollY)), firstScreen = () => (onScreen(scrollY) && firstStep() < last ? scene.loadScreen(Math.max(0, firstStep() - 1)) : null);
  firstScreen();
  await document.fonts?.ready; measured = true; overlap(); layout();
  if (dead) return;
  now.p = locate(scrollY);
  steering = () => rolling;
  scene.rehearse();
  // Sur un chapitre, la scène attend cet écran, deux secondes et demie au plus : le fond du mois et le texte sont déjà là.
  landing = onScreen(scrollY) && firstStep() > 0 && firstStep() < last;
  if (landing) { await Promise.race([firstScreen(), new Promise(done => setTimeout(done, 2500))]); if (dead) return; now.p = locate(scrollY); }
  scene.stats = () => ({p: now.p, local: now.local, stay: now.stay, finale: now.finale, fine, beat: beat.beat, drive: drive.value, stops: [...stops], size: scene.size});
  window.parcellesScene = scene;
  before = performance.now(); ask();
  // Arrivée entre deux étapes (lien vers la fin, page rechargée) : on se pose.
  steer.settle();
}

// Le studio démarre si l'appareil et les réglages du visiteur le permettent, et repart quand l'obstacle disparaît.
const able = () => Boolean(window.WebGL2RenderingContext) && !still.matches && !forced.matches;
function start() {
  if (studio || !able()) return;
  doc.classList.add('vivant');
  live().then(() => { if (studio && near) showApps(); }).catch(error => { console.warn('Scène 3D indisponible, page simple affichée :', error); if (studio) studio.stop(); else doc.classList.remove('vivant'); scene?.release(); scene = null; });
}
for (const query of [still, forced]) query.addEventListener('change', () => { if (able()) start(); else studio?.stop(); });
// La carte graphique peut reprendre la scène (mise en veille, mémoire) : on la rend, puis on la redessine à neuf.
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); studio?.stop(); scene?.release(); scene = null; });
canvas.addEventListener('webglcontextrestored', () => start());
// Fenêtre trop petite ou texte agrandi : la page simple a pris le relais ; on réessaie quand la place change.
let sized = 0;
addEventListener('resize', () => { watchInk(); clearTimeout(sized); sized = setTimeout(() => { if (doc.classList.contains('js') && !studio) start(); }, 500); });

// ——— Applis : la petite scène attend que le visiteur s'en approche, la grande passe d'abord ———
const apps = mountApps($('.applis'), {calm: () => calm(), paused: () => paused, busy: () => steering()});
mountMap($('.carte'), {calm: () => still.matches});
mountData($('.donnees'));
let near = false;
const showApps = () => apps.live().catch(error => console.warn('Vitrine 3D indisponible, image fixe affichée :', error));
new IntersectionObserver((entries, watch) => {
  if (!entries.some(e => e.isIntersecting)) return;
  watch.disconnect(); near = true;
  if (studio) showApps();
}, {rootMargin: '900px'}).observe(apps.show);
if (doc.classList.contains('vivant')) start();
