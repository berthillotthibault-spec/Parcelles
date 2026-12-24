// Page « Douze mois » : défilement, lumière, lamelles, applis et tarifs. Le studio 3D est chargé à part ;
// si elle échoue, la classe « vivant » est retirée et la page reste complète, immobile.
import {APPS} from '../../apps.js';
import {icon} from '../../ui.js';
import {PLANS, planPrice, formatPrice, priceNote} from '../../pricing.js';
import {DAY_HOURS} from './annee.js';
import {direct, clamp, smooth, mix} from './mise-en-scene.js';

const doc = document.documentElement;
const $ = (sel, root = document) => root.querySelector(sel), $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const easeOut = t => 1 - (1 - clamp(t)) ** 4;

// ——— Applis : la ligne choisie s'ouvre et le téléphone se retourne sur son écran ———
const rows = $$('.applis li'), phone = $('[data-tel]'), faces = $$('.face', phone);
let turn = 0, tiltX = 4, tiltY = -18;
const appOf = id => APPS.find(app => app.id === id);
const setTilt = () => { phone.style.setProperty('--ry', `${turn * 180 + tiltY}deg`); phone.style.setProperty('--rx', `${tiltX}deg`); };
function openApp(row, first = false) {
  if (!first && row.classList.contains('ouverte')) return;
  for (const r of rows) { const on = r === row; r.classList.toggle('ouverte', on); $('button', r).setAttribute('aria-expanded', String(on)); }
  if (!first) turn++;
  const face = faces[turn % 2], app = appOf(row.dataset.appli);
  if (row.dataset.ecran) {
    // Chargées à l'approche seulement (loading se pose avant src).
    const picture = props => Object.assign(new Image(), {loading: 'lazy', alt: '', ...props, src: `./media/${row.dataset.ecran}.jpg`});
    face.replaceChildren(picture());
    if (!$('.apercu', row)) $('div', row).append(picture({className: 'apercu', width: 600, height: 1300}));
  }
  else { const tile = document.createElement('div'); tile.className = 'icone'; tile.style.background = app.color; tile.innerHTML = icon(app.icon, {size: 120}); tile.append(Object.assign(document.createElement('strong'), {textContent: app.title})); face.replaceChildren(tile); }
  setTilt();
}
for (const row of rows) { row.style.setProperty('--appli', appOf(row.dataset.appli).color); $('button', row).addEventListener('click', () => openApp(row)); }
// La première ligne est ouverte dès la page servie : rien ne change de hauteur ensuite sous les yeux du visiteur.
openApp(rows[0], true);
$('.applis').addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || calm()) return;
  tiltY = (e.clientX / innerWidth - 0.78) * 46; tiltX = 4 - (e.clientY / innerHeight - 0.5) * 16; setTilt();
});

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
      el.textContent = k < 1 ? `${Math.round(mix(from, to, k))} €` : formatPrice(to);
      if (k < 1) requestAnimationFrame(step);
    };
    step(t0);
  }
});

// ——— Arrivée directe sur une section (accueil.html#tarifs) : la page a pu changer de hauteur depuis le saut du navigateur
// (police, mise en page) ; on recale une fois, sauf si le visiteur a déjà bougé ou s'il revient en arrière ———
const goal = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
if (goal && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
  let touched = false;
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, {once: true, passive: true});
  const loaded = document.readyState === 'complete' ? null : new Promise(done => addEventListener('load', done, {once: true}));
  Promise.all([loaded, document.fonts?.ready]).then(() => requestAnimationFrame(() => { if (!touched) goal.scrollIntoView({behavior: 'instant'}); }));
}

// ——— Titres éclairés par le balayage de lumière : lettres séparées pour l'œil, phrase entière pour les lecteurs d'écran ———
function splitTitle(h) {
  const text = h.textContent.trim().replace(/\s+/g, ' '), read = Object.assign(document.createElement('span'), {className: 'lu', textContent: text}), seen = document.createElement('span');
  seen.setAttribute('aria-hidden', 'true');
  text.split(' ').forEach((word, i) => { if (i) seen.append(' '); seen.append(Object.assign(document.createElement('span'), {className: 'mot', textContent: word})); });
  h.replaceChildren(read, seen);
  const box = h.closest('[data-etape]');
  return {h, step: Number(box.dataset.etape), words: $$('.mot', seen).map(el => ({el, x: 0, now: ''}))};
}

const calm = () => paused || !doc.classList.contains('vivant');
let paused = false;

// ——— Studio ———
async function live() {
  const canvas = $('.scene'), nav = $('.mois'), months = $$('a', nav), bar = $('.barre'), pauseButton = $('.pause'), send = $('[data-envoi]'), sendItems = $$('li', send);
  const steps = $$('[data-etape]').sort((a, b) => a.dataset.etape - b.dataset.etape), titles = $$('[data-lumiere]').map(splitTitle), cues = $$('.colle').map(box => ({box, text: $('.texte', box), show: ''}));
  // Un chapitre raconte un ou plusieurs mois (avril : de février à avril) : la frise les marque tous. [premier, nombre]
  const covers = steps.map(el => { const own = months.flatMap((a, i) => (a.hash === `#${el.id}` ? [i] : [])); return own.length ? [own[0], own.length] : null; });
  covers[0] = covers[1]; covers[steps.length - 1] = covers[steps.length - 2];
  const showRuler = on => { if (nav.dataset.on !== String(on)) { nav.dataset.on = on; nav.style.visibility = on ? '' : 'hidden'; } };
  const upright = matchMedia('(max-width: 47rem), (orientation: portrait)'), small = innerWidth < 760;
  const {createScene} = await import('./scene.js'), scene = await createScene(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); });
  pauseButton.hidden = false;

  let vw = 0, vh = 0, spans = [], quality = 1, dead = false, roomy = 0.45, strip = 0.05, fits = [], keep = {right: 0, top: 1}, measured = false;
  function layout() {
    vw = doc.clientWidth; vh = canvas.clientHeight || innerHeight;
    scene.resize(vw, vh, Math.min(devicePixelRatio || 1, Math.sqrt((small ? 1.9e6 : 4.2e6) / (vw * vh)), 2) * quality);
    const page = scrollY;
    spans = steps.map(el => { const top = el.getBoundingClientRect().top + page; return {top, hold: Math.max(top, top + el.offsetHeight - innerHeight)}; });
    spans[0].hold = 0; strip = $('.nom', nav).offsetHeight / vh;
    // En portrait, les lamelles montent jusque sous les boutons de l'ouverture.
    roomy = clamp(1 - ($('.ouverture .actions').getBoundingClientRect().bottom + page + 26) / vh, 0.3, 0.72);
    // Les lamelles placées sous le texte de l'ouverture s'arrêtent avant lui (écrans bas, téléphone en paysage).
    const boxes = $$('.ouverture .mot, .ouverture-texte > p:first-of-type, .ouverture .actions a').map(el => el.getBoundingClientRect());
    keep = {right: Math.max(...boxes.map(r => r.right)) / vw, top: 1 - (Math.max(...boxes.map(r => r.bottom)) + page + 14) / vh};
    // Texte très agrandi ou écran minuscule : dès qu'un texte ne tient plus dans sa place, la page simple prend le relais.
    const cramped = el => $('.texte', el).offsetHeight > vh * (1 - strip) - parseFloat(getComputedStyle($('.colle', el)).paddingTop);
    if (measured && (keep.top < strip + 0.02 || (!upright.matches && keep.right > 0.64) || steps.slice(1).some(cramped))) return stop();
    // En portrait, le téléphone occupe la place laissée entre la fin du texte et la frise ; sans place, il s'efface.
    fits = steps.map((el, i) => {
      const from = i ? $('.texte', el).getBoundingClientRect().bottom - $('.colle', el).getBoundingClientRect().top + 14 : (1 - roomy) * vh, to = vh * (1 - strip) - 12, free = to - from;
      return {scale: clamp(free / (vh * 0.8), 0.36, 0.82), dy: 0.5 - (from + free / 2) / vh, away: free < 190 ? 1 : 0};
    });
    for (const t of titles) for (const w of t.words) { const r = w.el.getBoundingClientRect(); w.x = (r.left + r.width / 2) / vw; }
    scene.dirty = true;
  }
  // Le pied de page glisse par-dessus la fin de la scène : le bouton final n'est pas poussé hors de l'écran.
  const foot = $('.pied'), overlap = () => doc.style.setProperty('--pied', `${foot.offsetHeight}px`);

  // Défilement vers avancement : palier devant chaque étape, trajet entre deux.
  const last = steps.length - 1;
  function locate(y) {
    if (y >= spans[last].top - innerHeight) return {p: last, local: clamp((y - spans[last].top + innerHeight * 0.5) / (spans[last].hold - spans[last].top + innerHeight * 0.5))};
    for (let i = last - 1; i >= 0; i--) if (y >= spans[i].top) {
      const {top, hold} = spans[i];
      if (y <= hold || i === last - 1) return {p: i, local: clamp((y - top) / Math.max(1, hold - top))};
      return {p: i + (y - hold) / (spans[i + 1].top - hold), local: 1};
    }
    return {p: 0, local: 0};
  }
  const onScreen = y => y < spans[last - 1].hold + innerHeight || y > spans[last].top - innerHeight;

  // Hauteur des lamelles : durée du jour, de la plus courte à la plus longue.
  const lo = Math.min(...DAY_HOURS), hi = Math.max(...DAY_HOURS), tall = DAY_HOURS.map(h => ((h - lo) / (hi - lo)) ** 1.3);
  const slats = {w: new Float32Array(12).fill(1), hot: new Float32Array(12), edges: new Float32Array(13), tops: new Float32Array(12), merge: 0, base: 0};
  let hovered = -1;
  months.forEach((a, i) => { const off = () => { if (hovered === i) hovered = -1; }; a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovered = i; }); a.addEventListener('pointerleave', off); a.addEventListener('focus', () => { hovered = i; }); a.addEventListener('blur', off); });

  const pointer = {x: 0.5, y: 0.5, on: false, moved: false};
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') Object.assign(pointer, {x: e.clientX / vw, y: e.clientY / vh, on: true, moved: true}); }, {passive: true});
  const now = {p: 0, local: 0, scroll: scrollY, time: 0}, lean = [0, 0], received = [0, 0];
  let before = performance.now(), slow = 0, frames = 0, tried = 0, shownSend = -1;

  function frame(t) {
    if (dead) return;
    requestAnimationFrame(frame);
    const y = scrollY, seen = onScreen(y), raw = t - before, dt = Math.min(0.05, raw / 1000);
    before = t;
    if (document.hidden) { scene.playScreen(-1, false); return; }
    bar.classList.toggle('sur-clair', !seen || document.elementsFromPoint(8, 8).some(el => el.closest('.applis,.tarifs,.donnees')));
    // Sous les sections opaques, la frise est cachée : elle ne doit pas non plus recevoir le clavier.
    if (!seen) { showRuler(false); scene.playScreen(-1, false); return; }
    const target = locate(y), jump = Math.abs(target.p - now.p), moved = Math.abs(y - now.scroll);
    now.scroll = y;
    // Un saut caché derrière les sections opaques se fait sans trajet.
    const k = jump > 1.6 && (target.p === last || now.p === last) ? 1 : 1 - Math.exp(-dt * 6.5);
    now.p = jump < 0.0004 ? target.p : mix(now.p, target.p, k); now.local = mix(now.local, target.local, Math.abs(target.p - now.p) > 0.5 ? 0.02 : 1 - Math.exp(-dt * 5));
    const settled = slats.hot.every((v, i) => Math.abs(v - (i === hovered ? 1 : 0)) < 0.01);
    if (paused && jump < 0.0004 && Math.abs(target.local - now.local) < 0.001 && moved < 0.5 && !scene.dirty && !pointer.moved && settled) return;
    scene.dirty = false; pointer.moved = false;
    if (!paused) now.time += dt;

    const wide = !upright.matches, p = now.p, st = direct(p, {wide, local: now.local}), nearest = Math.round(p), age = paused && now.time < 4 ? 9 : now.time;
    // Première lumière au chargement, puis à l'arrivée de chaque étape.
    const front = p < 0.02 ? smooth(clamp((age - 0.35) / 2)) : p < 0.45 ? 1 : st.front;
    for (const title of titles) {
      const f = title.step === 0 ? (p < 0.02 ? front : 1) : p >= title.step ? 1 : p > title.step - 1 ? front : 0;
      for (const w of title.words) { const v = (0.14 + 0.86 * smooth(clamp((f * 1.35 - w.x) / 0.28))).toFixed(2); if (v !== w.now) { w.now = v; w.el.style.opacity = v; } }
    }
    // Les textes s'effacent pendant les trajets : ils ne passent ni sous le menu ni devant le téléphone.
    for (const c of cues) {
      const off = c.box.getBoundingClientRect().top / innerHeight, show = clamp(1.2 - Math.abs(off) / (off > 0 ? 0.3 : 0.2)).toFixed(3);
      if (show !== c.show) { c.show = show; c.text.style.opacity = show; c.text.style.visibility = show > 0 ? '' : 'hidden'; }
    }

    // Lamelles : elles montent au chargement, s'élargissent sous le pointeur, puis se rejoignent en un seul mur de verre.
    const merge = smooth(clamp((p - 0.02) / 0.5)), follow = 1 - Math.exp(-dt * 9), base = strip;
    let total = 0, x = 0;
    for (let i = 0; i < 12; i++) { slats.w[i] += ((wide && hovered === i && merge < 0.2 ? 2.1 : 1) - slats.w[i]) * follow; slats.hot[i] += ((hovered === i && merge < 0.5 ? 1 : 0) - slats.hot[i]) * follow; total += slats.w[i]; }
    const room = wide ? [0.13, 0.86] : [0.11, roomy];
    for (let i = 0; i < 12; i++) {
      slats.edges[i] = x; x += slats.w[i] / total;
      const limit = slats.edges[i] < keep.right ? Math.max(base + 0.04, keep.top) : 1;
      slats.tops[i] = Math.min(limit, base + (room[0] + tall[i] * (room[1] - room[0] - base)) * (1 - (1 - clamp((age - i * 0.07) / 1.5)) ** 4));
    }
    slats.edges[12] = 1; slats.merge = merge; slats.base = base;
    if (merge < 1) { nav.style.gridTemplateColumns = [...slats.w].map(w => `${mix(w, 1, merge).toFixed(3)}fr`).join(' '); if (p < 0.03) months.forEach((a, i) => a.style.setProperty('--h', slats.tops[i].toFixed(4))); }
    else if (nav.style.gridTemplateColumns) nav.style.gridTemplateColumns = '';
    const from = covers[Math.floor(p)], to = covers[Math.ceil(p)], way = smooth(p - Math.floor(p));
    nav.classList.toggle('lamelles', p < 0.03); nav.style.setProperty('--t', mix(from[0], to[0], way).toFixed(3)); nav.style.setProperty('--n', mix(from[1], to[1], way).toFixed(3));
    if (nav.dataset.now !== String(nearest)) { nav.dataset.now = nearest; months.forEach((a, i) => (nearest && i >= covers[nearest][0] && i < covers[nearest][0] + covers[nearest][1] ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); }
    showRuler(p < 7.5);

    // La nuit, le réseau revient au milieu de l'étape : les saisies partent, les autres téléphones s'allument.
    const net = p > 5.6 && p < 6.6 ? clamp((now.local - 0.28) / 0.5) : 0, gone = p > 6.6 ? 3 : Math.floor(net * 3.99);
    if (gone !== shownSend) {
      shownSend = gone; send.classList.toggle('la', gone > 0); $('[data-reseau]', send).textContent = gone ? 'Réseau retrouvé' : 'Pas de réseau'; $('[data-compte]', send).textContent = gone ? `${gone} saisie${gone > 1 ? 's' : ''} sur 3 envoyée${gone > 1 ? 's' : ''}` : '3 saisies gardées';
      sendItems.forEach((li, i) => { const ok = i < gone; li.classList.toggle('parti', ok); $('span', li).textContent = ok ? 'Envoyé aux autres appareils' : 'Gardé dans le téléphone'; });
    }
    for (const i of [0, 1]) received[i] = mix(received[i], gone > i ? 1 : 0, paused ? 1 : 0.07);

    // L'objet suit à peine le pointeur : juste assez pour que les reflets vivent.
    const aim = pointer.on && !paused ? [(pointer.y - 0.5) * 0.10, (pointer.x - 0.5) * 0.17] : [0, 0];
    for (const i of [0, 1]) lean[i] = mix(lean[i], aim[i], 1 - Math.exp(-dt * 4));

    const active = nearest >= 1 && nearest <= 7 ? nearest - 1 : -1;
    for (const i of [active, active + 1]) if (i >= 0 || now.time > 1) scene.loadScreen(Math.max(0, i));
    scene.playScreen(Math.abs(p - nearest) < 0.4 ? active : -1, !paused);
    const amount = p < 1 ? smooth(clamp((p - 0.35) * 2)) : 1, end = p > 7.6;
    if (!wide) { const i = Math.min(last - 1, Math.floor(p)), u = fits[i], v = fits[Math.min(last - 1, i + 1)], q = smooth(clamp(p - i)); st.scale = mix(u.scale, v.scale, q); st.dy = mix(u.dy, v.dy, q); st.pose[1] -= 6 * mix(u.away, v.away, q); }
    // Au chargement, le téléphone monte avec les lamelles.
    if (p < 0.5) st.pose[1] -= 6.2 * (1 - clamp((age - 0.45) / 1.9)) ** 4;
    scene.render({
      ...st, dx: end ? 0 : st.dx, dy: end ? (wide ? -0.1 : 0.005) : st.dy, time: now.time, lean, front, slats, received, back: [16 / 255, 38 / 255, 27 / 255],
      send: gone ? 1 : 0, heads: [0, 1].map(i => ((now.time * 0.42 + i * 0.5) % 1.25)), markScale: wide ? 0.86 : 0.5, assemble: end ? 1 - (1 - clamp(now.local * 2.4)) ** 3 : 0,
      text: end ? [0.12, 0.5, 1, 0.9] : wide ? [0.72, p > 5.4 && p < 6.6 ? 1.02 : 0.86, 2, 0.94 * amount] : [0.16, 0.5, 1, 0.94 * amount], halo: [0.5 + st.dx, 0.5 + st.dy, 0.52 * st.scale, end ? 0.3 : 0.72 * Math.max(amount, 0.75)]
    });

    // Finesse d'affichage ajustée à la machine : on baisse d'un cran si les images tardent, et on revient si cela n'a rien changé.
    if (!paused && raw < 400 && now.time > 1.5 && tried < 4) {
      frames++; slow += raw;
      if (frames >= 50) {
        const mean = slow / frames; frames = 0; slow = 0;
        if (frame.last && mean > frame.last * 0.92) { quality = frame.back; frame.last = 0; tried = 9; layout(); }
        else if (mean > 24) { frame.last = mean; frame.back = quality; quality *= 0.75; tried++; layout(); } else frame.last = 0;
      }
    }
  }
  function stop() {
    dead = true; scene.playScreen(-1, false); doc.classList.remove('vivant'); pauseButton.hidden = true;
    nav.removeAttribute('style'); months.forEach(a => { a.removeAttribute('style'); a.removeAttribute('aria-current'); }); cues.forEach(c => c.text.removeAttribute('style')); titles.forEach(q => q.words.forEach(w => w.el.removeAttribute('style')));
  }

  pauseButton.addEventListener('click', () => { paused = !paused; pauseButton.setAttribute('aria-pressed', String(paused)); scene.dirty = true; });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { if (e.matches) stop(); });
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { overlap(); layout(); }, 120); });
  document.addEventListener('visibilitychange', () => { before = performance.now(); frames = slow = 0; });
  overlap(); layout();
  await document.fonts?.ready; measured = true; overlap(); layout();
  if (dead) return;
  Object.assign(now, locate(scrollY));
  scene.stats = () => ({p: now.p, local: now.local, quality, size: scene.size});
  window.parcellesScene = scene;
  requestAnimationFrame(t => { before = t; frame(t); });
}

if (doc.classList.contains('vivant')) live().catch(error => { console.warn('Scène 3D indisponible, page simple affichée :', error); doc.classList.remove('vivant'); });
