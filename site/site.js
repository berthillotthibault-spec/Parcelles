// Site vitrine (phase 10) : effets de mouvement sans bibliothèque, et contenus tirés des modules de l'appli
// (applis, guides de l'aide, infographies), pour qu'ils restent à jour d'eux-mêmes.
// Tout est coupé si l'on réduit les animations (réglage du système) : la page reste lisible et complète.
import {APPS} from '../apps.js';
import {icon} from '../ui.js';
import {GUIDES, HELP_CATEGORIES} from '../help-center.js';
import {ART} from '../help-art.js';

const doc = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
doc.classList.add('js');
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const appById = id => APPS.find(app => app.id === id);

// Écrans des bandeaux (site/media, générés par tools/make-site-media.mjs).
export const MARQUEE = [
  ['accueil', 'Accueil : la journée, la météo et ce qui demande votre attention'],
  ['carte', 'Carte des parcelles'],
  ['saisie', 'Saisie d’un travail'],
  ['troupeau-accueil', 'Accueil du troupeau'],
  ['facturation-suivi', 'Suivi des factures'],
  ['gestion-tresorerie', 'Trésorerie'],
  ['reglementaire-azote', 'Plan azote'],
  ['tp-fin-journee', 'Fin de journée d’un chantier'],
  ['aide-centre', 'Centre d’aide'],
  ['carte-point', 'Repère posé sur la carte'],
  ['fiche', 'Fiche d’une parcelle'],
  ['materiel-carburant', 'Carburant des engins'],
  ['gestion-marges', 'Marges par culture'],
  ['troupeau-pature', 'Pâturage'],
  ['reglementaire-phyto', 'Registre phytosanitaire'],
  ['facturation-accueil', 'Accueil de la facturation'],
  ['decouverte', 'Découverte de l’appli'],
  ['tp-chantiers', 'Chantiers'],
  ['troupeau-sante', 'Carnet sanitaire'],
  ['materiel-accueil', 'Accueil du matériel']
];

// Couleurs et icônes des applis (catalogue de l'appli, apps.js).
for (const el of $$('[data-app]')) el.style.setProperty('--app', appById(el.dataset.app)?.color || '#0c0c0c');
for (const el of $$('[data-app-tile]')) {
  const app = appById(el.dataset.appTile);
  if (!app) continue;
  el.style.setProperty('--tile', app.color);
  el.innerHTML = icon(app.icon, {size: 48});
  el.setAttribute('aria-hidden', 'true');
}

// Bandeaux : deux rangées, chacune répétée trois fois pour ne jamais montrer de bord.
const rows = $$('[data-marquee]');
const half = Math.ceil(MARQUEE.length / 2);
rows.forEach((row, r) => {
  const items = r === 0 ? MARQUEE.slice(0, half) : MARQUEE.slice(half);
  row.innerHTML = [0, 1, 2].map(copy => items.map(([file, alt]) =>
    `<img src="./media/${file}.jpg" alt="${copy ? '' : alt}" loading="lazy" decoding="async" width="600" height="1300"${copy ? ' aria-hidden="true"' : ''}>`).join('')).join('');
});

// Infographies de la Découverte et guides de l'aide.
const arts = document.querySelector('[data-arts]');
if (arts) {
  const picks = [['tabs', 'Se repérer'], ['saisie', 'Saisir un travail'], ['offline', 'Sans réseau'], ['sync', 'En équipe'], ['planning', 'Le Planning'], ['sauvegarde', 'Sauvegarder']];
  arts.innerHTML = picks.filter(([id]) => ART[id]).map(([id, title]) => `<figure class="art" data-fade>${ART[id]()}<figcaption>${title}</figcaption></figure>`).join('');
}
const guides = document.querySelector('[data-guides]');
if (guides) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  guides.innerHTML = HELP_CATEGORIES.map(cat => {
    const list = GUIDES.filter(g => g.cat === cat.id);
    if (!list.length) return '';
    return `<div data-fade><h3>${esc(cat.label)}</h3><ul>${list.map(g => `<li><strong>${esc(g.title)}</strong><span>${esc(g.summary)}</span></li>`).join('')}</ul></div>`;
  }).join('');
}

// Apparitions au défilement (équivalent de FadeIn) : décalage x/y, délai et durée lus sur l'élément.
const fadeIn = el => {
  el.classList.add('in');
  if (reduced) return;
  const {x = 0, y = 30, delay = 0, duration = 0.7} = Object.fromEntries(Object.entries(el.dataset).map(([k, v]) => [k, Number(v)]));
  el.animate([{opacity: 0, transform: `translate(${x}px, ${y}px)`}, {opacity: 1, transform: 'none'}],
    {duration: duration * 1000, delay: delay * 1000, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'backwards'});
};
const fadeObserver = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) { fadeObserver.unobserve(entry.target); fadeIn(entry.target); }
}, {rootMargin: '50px'});
for (const el of $$('[data-fade]')) {
  const {x, y, delay, duration} = el.dataset;
  // Valeurs par défaut du modèle : y 30, durée 0,7 s ; data-y="0" garde un glissement purement horizontal.
  if (y === undefined) el.dataset.y = '30';
  Object.assign(el.dataset, {x: x ?? '0', delay: delay ?? '0', duration: duration ?? '0.7'});
  fadeObserver.observe(el);
}

// Vidéos : lues seulement quand elles sont visibles (et jamais si l'on réduit les animations).
const videoObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (isIntersecting && !reduced) target.play().catch(() => {});
    else target.pause();
  }
}, {threshold: 0.25});
for (const video of $$('video[data-autoplay]')) {
  videoObserver.observe(video);
  // Toucher la vidéo la met en pause ou la relance (critère WCAG 2.2.2).
  video.addEventListener('click', () => (video.paused ? video.play().catch(() => {}) : video.pause()));
}

// Texte révélé lettre par lettre au défilement (équivalent d'AnimatedText, décalage « start 0.8 » à « end 0.2 »).
const reveals = $$('[data-reveal]').map(p => {
  const text = p.textContent.trim();
  p.setAttribute('aria-label', text);
  p.innerHTML = text.split(/(\s+)/).map(word => /^\s+$/.test(word) ? word
    : `<span class="word" aria-hidden="true" style="white-space:nowrap">${[...word].map(c => `<span class="ch">${c}</span>`).join('')}</span>`).join('');
  return {p, chars: $$('.ch', p)};
});

// Défilement : bandeaux, texte révélé et cartes empilées, recalculés une fois par image.
const marquee = document.querySelector('.marquee');
const stack = document.querySelector('[data-stack]');
const cards = stack ? $$('.card', stack) : [];
const clamp01 = v => Math.min(1, Math.max(0, v));
function frame() {
  const vh = innerHeight;
  if (marquee) {
    const top = marquee.getBoundingClientRect().top + scrollY;
    const offset = (scrollY - top + vh) * 0.3;
    rows[0] && (rows[0].style.transform = `translateX(${offset - 200 - rows[0].scrollWidth / 3}px)`);
    rows[1] && (rows[1].style.transform = `translateX(${-(offset - 200) - rows[1].scrollWidth / 3}px)`);
  }
  for (const {p, chars} of reveals) {
    const r = p.getBoundingClientRect();
    // 0 quand le haut du paragraphe atteint 80 % de l'écran, 1 quand son bas atteint 20 %.
    const progress = clamp01((vh * 0.8 - r.top) / (vh * 0.8 - vh * 0.2 + r.height));
    const n = chars.length;
    chars.forEach((ch, i) => { ch.style.opacity = String(0.2 + 0.8 * clamp01((progress - i / n) * n / 8)); });
  }
  if (stack && cards.length) {
    const r = stack.getBoundingClientRect();
    const progress = clamp01(-r.top / Math.max(1, r.height - vh));
    cards.forEach((card, i) => {
      const target = 1 - (cards.length - 1 - i) * 0.03;
      const start = i / cards.length;
      const t = clamp01((progress - start) / (1 - start));
      card.style.transform = `scale(${1 - (1 - target) * t})`;
    });
  }
}
if (!reduced) {
  let queued = false;
  const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; frame(); }); } };
  addEventListener('scroll', onScroll, {passive: true});
  addEventListener('resize', onScroll, {passive: true});
  frame();
}

// Récit d'ouverture : scène épinglée, pilotée par une seule boucle rAF sur le défilement lissé (sp, de 0 à 1).
// Le téléphone grandit jusqu'à remplir l'écran, puis video-carte.webm y défile image par image : la vidéo est lue une
// fois au chargement et chaque image gardée en JPEG (une vidéo WebM n'a que peu d'images clés, la chercher en direct saccade).
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const words = el => {
  el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
  el.innerHTML = el.innerHTML.split(/(<br>)/).map(part => part === '<br>' ? part
    : part.split(/(\s+)/).filter(Boolean).map(w => /^\s+$/.test(w) ? ' ' : `<span class="w" aria-hidden="true">${w}</span>`).join('')).join('');
  return $$('.w', el);
};

function frameCache(video, onFrame) {
  const FPS = 24, cache = {frames: [], NF: 0, w: 0, h: 0};
  const grab = document.createElement('canvas');
  let g = null, fallbackOn = false;
  const store = (i, quality) => {
    if (cache.frames[i]) return;
    g.drawImage(video, 0, 0, grab.width, grab.height);
    grab.toBlob(blob => { if (blob && !cache.frames[i]) { cache.frames[i] = blob; onFrame(i); } }, 'image/jpeg', quality);
  };
  const fallback = () => {
    if (fallbackOn) return;
    fallbackOn = true;
    video.pause();
    let i = 1;
    const next = () => { if (i < cache.NF) video.currentTime = Math.min(i / FPS, video.duration - 0.01); };
    video.addEventListener('seeked', () => { store(i, 0.86); i++; next(); });
    next();
  };
  const start = () => {
    if (cache.NF || !Number.isFinite(video.duration)) return;
    cache.NF = Math.max(2, Math.round(video.duration * FPS));
    const scale = Math.min(1, 600 / video.videoWidth);
    cache.w = grab.width = Math.round(video.videoWidth * scale);
    cache.h = grab.height = Math.round(video.videoHeight * scale);
    g = grab.getContext('2d');
    store(0, 0.9);
    if ('requestVideoFrameCallback' in video) {
      const tick = (now, meta) => {
        store(Math.min(cache.NF - 1, Math.round(meta.mediaTime * FPS)), 0.86);
        if (!video.ended) video.requestVideoFrameCallback(tick);
      };
      video.requestVideoFrameCallback(tick);
      video.play().catch(fallback);
    } else fallback();
  };
  cache.nearest = want => {
    for (let k = 0; k < cache.NF; k++) {
      if (cache.frames[want - k]) return want - k;
      if (cache.frames[want + k]) return want + k;
    }
    return -1;
  };
  if (video.readyState >= 2) start();
  else video.addEventListener('loadeddata', start, {once: true});
  video.addEventListener('durationchange', start);
  return cache;
}

const recit = document.querySelector('[data-recit]');
if (recit) {
  const $ = sel => recit.querySelector(sel);
  const stage = $('.stage'), phone = $('.r-phone'), title = $('.r-title'), line = $('.r-line');
  const screenVideo = $('.phone-screen'), map = $('.r-map'), canvas = $('.r-map canvas'), source = $('.r-source');
  const l0 = $('.l0'), l1 = $('.l1'), l2 = $('.l2'), l3 = $('.l3'), l4 = $('.l4');
  const hud = $('.hud'), caption = $('.caption'), hint = $('.hint');
  const flies = $$('.fly', recit), spots = $$('.spot', recit);
  const decor = $('.r-decor'), ambient = $('.r-ambient');

  // Courbes de niveau autour de trois collines (une ligne maîtresse sur quatre), dessinées une fois.
  const topo = $('.topo');
  if (topo) {
    const hills = [[300, 700, 1.3, 11], [1290, 230, 1.7, 12], [980, 860, 4.2, 8]];
    topo.innerHTML = hills.map(([cx, cy, seed, levels]) => {
      const lines = [];
      for (let k = 1; k <= levels; k++) {
        const r = k * 46, pts = [];
        for (let i = 0; i <= 96; i++) {
          const a = i / 96 * Math.PI * 2;
          const w = 1 + 0.16 * Math.sin(3 * a + seed + k * 0.12) + 0.08 * Math.sin(5 * a + seed * 2) + 0.04 * Math.sin(9 * a + k);
          pts.push(`${(cx + Math.cos(a) * r * w * 1.25).toFixed(1)},${(cy + Math.sin(a) * r * w * 0.8).toFixed(1)}`);
        }
        lines.push(`<path${k % 4 ? '' : ' class="major"'} d="M${pts.join('L')}Z"/>`);
      }
      return `<g>${lines.join('')}</g>`;
    }).join('');
  }
  const visionWords = words($('.vision h2')), visionRest = [$('.vision .chip'), $('.vision p')];
  const acctWords = words($('.acct'));
  const cred = $('.cred'), season = $('.season'), seasonCount = $('[data-season]'), feats = $$('.feats button', recit);
  const bars = $$('.season rect', recit), cta = $('.r-cta'), bar = $('.prog i'), marks = $$('.prog b', recit), tap = $('.r-tap');
  let lastSwap = 0;
  const total = Number(seasonCount.dataset.total);
  const nav = document.querySelector('.topnav');
  const story = !reduced;
  // Menu fixe : fond opaque une fois le récit passé (lisible sur les sections claires).
  const navSolid = () => nav?.classList.toggle('solid', recit.getBoundingClientRect().bottom < innerHeight * 0.5);
  addEventListener('scroll', navSolid, {passive: true});
  navSolid();
  const geo = {};

  // Le téléphone se pose sur le bas des lettres du titre, à toutes les tailles d'écran (comme les fougères du modèle).
  const layout = () => {
    const W = stage.clientWidth, H = stage.clientHeight, mobile = W <= 820;
    const r = line.getBoundingClientRect(), s0 = stage.getBoundingClientRect();
    const pt = r.top - s0.top + r.height * (mobile ? 0.9 : 0.55);
    const ph = Math.max(240, mobile ? H - pt - 230 : Math.min(H * 0.7, H - pt - 24));
    const pw = (ph - 14) * 390 / 844 + 14;
    // Taille finale : toute la hauteur sous le menu, sans dépasser la largeur sur un téléphone.
    const top = 64, s1 = Math.min((H - top - 24) / ph, (W * 0.92) / pw), yEnd = top + (H - top - 24 - ph * s1) / 2 - pt;
    Object.assign(geo, {W, H, pt, ph, pw, s1, yEnd});
    phone.style.setProperty('--pt', `${pt}px`);
    phone.style.setProperty('--pw', `${pw}px`);
    // Repères posés sur l'écran du téléphone une fois agrandi.
    const x0 = W / 2 - pw * s1 / 2, w = pw * s1, h = ph * s1, y0 = pt + yEnd;
    for (const spot of spots) {
      spot.style.left = `${x0 + Number(spot.dataset.u) * w}px`;
      spot.style.top = `${y0 + Number(spot.dataset.v) * h}px`;
    }
  };
  layout();
  addEventListener('resize', layout, {passive: true});
  document.fonts?.ready.then(layout);

  // Toucher un repère ou une ligne de la liste la met en avant (un seul à la fois).
  const only = (list, el) => { for (const other of list) if (other !== el) other.classList.remove('on'); el.classList.toggle('on'); };
  for (const spot of spots) spot.addEventListener('click', () => only(spots, spot));
  for (const li of feats) li.addEventListener('click', () => only(feats, li));
  screenVideo.addEventListener('click', () => (screenVideo.paused ? screenVideo.play().catch(() => {}) : screenVideo.pause()));

  if (!story) {
    // Animations réduites : premier écran immobile, puis la phrase et les points forts du récit en bloc simple.
    // La vidéo ne part que si on la touche.
    source.remove();
    const still = document.createElement('section');
    still.className = 'recit-static';
    still.setAttribute('aria-label', 'Notre idée et nos points forts');
    still.append($('.vision').cloneNode(true), $('.feats').cloneNode(true));
    recit.after(still);
  } else {
    doc.classList.add('recit-on');
    source.preload = 'auto';
    const ctx = canvas.getContext('2d'), actx = ambient.getContext('2d');
    ambient.width = 48; ambient.height = 32;
    let shown = -1, want = 0, busy = false;
    const cache = frameCache(source, i => { if (i === want) drawWant(); });
    async function drawWant() {
      if (busy || !cache.NF) return;
      const i = cache.nearest(want);
      if (i < 0 || i === shown) return;
      busy = true;
      try {
        const bmp = await createImageBitmap(cache.frames[i]);
        if (canvas.width !== bmp.width) { canvas.width = bmp.width; canvas.height = bmp.height; }
        ctx.drawImage(bmp, 0, 0);
        // Petite copie, étirée et floutée par CSS : les couleurs de la carte débordent autour du téléphone.
        actx.drawImage(bmp, 0, bmp.height * 0.25, bmp.width, bmp.height * 0.5, 0, 0, 48, 32);
        bmp.close?.();
      } catch { /* image illisible : on garde la précédente */ }
      shown = i;
      busy = false;
      if (cache.nearest(want) !== shown) drawWant();
    }

    // video-recit (tools/make-site-media.mjs) : vol vers les parcelles de 0,4 à 2,9 s, pause de 3 à 3,9 s (le site pose
    // ses repères), toucher sur Les Noues et sa fiche de 3,9 à 6,4 s. Défilement (sp) -> temps de la vidéo, par paliers.
    const KEYS = [[0.1, 0.4], [0.44, 2.9], [0.68, 3.9], [0.84, 6.4]];
    const clipTime = p => {
      if (p <= KEYS[0][0]) return KEYS[0][1];
      for (let k = 1; k < KEYS.length; k++) {
        const [p0, t0] = KEYS[k - 1], [p1, t1] = KEYS[k];
        if (p <= p1) return t0 + ease(seg(p, p0, p1)) * (t1 - t0);
      }
      return KEYS.at(-1)[1];
    };
    let sp = 0, last = performance.now(), mx = 0, my = 0, sx = 0, sy = 0, playing = false;
    addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, {passive: true});
    const show = (el, on) => { el.style.visibility = on ? 'visible' : 'hidden'; };
    // La boucle ne tourne que lorsque le récit est à l'écran.
    let running = false;
    const tick = now => {
      if (!running) return;
      requestAnimationFrame(tick);
      const dt = Math.min(64, now - last); last = now;
      const rect = recit.getBoundingClientRect();
      const p = clamp01(-rect.top / Math.max(1, recit.offsetHeight - innerHeight));
      sp += (p - sp) * (1 - 0.86 ** (dt / 16.7));
      if (Math.abs(p - sp) < 0.0002) sp = p;
      sx += (mx - sx) * 0.06; sy += (my - sy) * 0.06;
      if (rect.bottom < -50) return; // récit sorti de l'écran : rien à redessiner

      // Téléphone : caméra qui avance jusqu'à le faire tenir sur toute la hauteur.
      const z = 1 - (1 - seg(sp, 0.02, 0.3)) ** 3, s = 1 + (geo.s1 - 1) * z;
      phone.style.transform = `translate3d(${-sx * 18 * (1 - z * 0.6)}px, ${geo.yEnd * z - sy * 12}px, 0) scale(${s})`;
      // Écran : de la saisie (vidéo en boucle) à la carte déroulée par le défilement.
      const first = Math.round(KEYS[0][1] * 24);
      const ready = cache.NF > 0 && cache.frames[first];
      // Bascule vers la carte seulement quand sa première image utile est prête (sinon la saisie continue).
      // Bascule franche (fondu CSS de 0,25 s) : un fondu lié au défilement laisserait deux écrans superposés à l'arrêt.
      const swap = ready && sp > 0.08 ? 1 : 0;
      map.style.opacity = swap;
      // Éclair sur l'onglet Carte, comme un toucher, quand la saisie laisse place à la carte.
      if (swap && !lastSwap) tap.animate([{opacity: 0, scale: 0.3}, {opacity: 1, scale: 1, offset: 0.35}, {opacity: 0, scale: 1.5}], {duration: 600, easing: 'ease-out'});
      lastSwap = swap;
      ambient.style.opacity = swap ? 0.9 * z : 0;
      // Décor : il s'éloigne et s'efface pendant que la caméra plonge.
      decor.style.transform = `translate3d(${sx * -14}px, ${sy * -10}px, 0) scale(${1 + z * 0.25})`;
      decor.style.opacity = 1 - z * 0.7;
      if (swap < 1 && rect.top < innerHeight && !playing) { playing = true; screenVideo.play().catch(() => {}); }
      if (swap >= 1 && playing) { playing = false; screenVideo.pause(); }
      want = ready ? Math.min(cache.NF - 1, Math.round(clipTime(sp) * 24)) : first;
      if (ready) drawWant();

      // Héros.
      const h = seg(sp, 0.03, 0.13);
      title.style.transform = `translate3d(${-sx * 10}px, ${-h * 80 - sy * 6}px, 0) scale(${1 + h * 0.12})`;
      title.style.filter = h ? `blur(${h * 14}px)` : '';
      title.style.opacity = 1 - h;
      hud.style.transform = `translate3d(${sx * 26}px, ${sy * 18 - h * 40}px, 0)`;
      hud.style.opacity = 1 - seg(sp, 0.02, 0.08);
      caption.style.opacity = hint.style.opacity = cta.style.opacity = 1 - seg(sp, 0.01, 0.05);
      show(l0, h < 1); show(l1, h < 1);

      // Tuiles d'applis qui frôlent la caméra.
      const fp = seg(sp, 0.02, 0.16), fe = fp * fp;
      for (const fly of flies) {
        const {fx, fy, depth} = fly.dataset, d = Number(depth);
        fly.style.transform = `translate3d(${fx * fp * 70 + sx * -24 * d}vw, ${fy * fp * 60 + sy * -16 * d}vh, 0) scale(${1 + fe * 1.6 * d})`;
        fly.style.filter = fe ? `blur(${fe * 5 * d}px)` : '';
        fly.style.opacity = 1 - seg(fp, 0.45, 0.9);
        show(fly, fp < 1);
      }

      // Idée : les mots sortent du flou.
      const vIn = seg(sp, 0.16, 0.27), vOut = seg(sp, 0.34, 0.42);
      show(l2, vIn > 0 && vOut < 1);
      visionWords.forEach((w, i) => {
        const k = clamp01(vIn * 1.6 - i * 0.08);
        w.style.transform = `translate3d(0, ${(1 - k) * 30 - vOut * 60}px, 0)`;
        w.style.filter = `blur(${(1 - k) * 12 + vOut * 14}px)`;
        w.style.opacity = k * (1 - vOut);
      });
      // L'écran s'assombrit sous la phrase (et sous le titre de la saison sur téléphone) pour la garder lisible.
      phone.style.setProperty('--dim', Math.max(vIn * (1 - vOut) * 0.55, geo.W <= 820 ? seg(sp, 0.72, 0.8) * 0.35 : 0));
      for (const el of visionRest) { el.style.opacity = clamp01(vIn * 2 - 0.6) * (1 - vOut); el.style.translate = `0 ${-vOut * 50}px`; }

      // Carte : texte écrit mot à mot, repères qui apparaissent.
      const aIn = seg(sp, 0.43, 0.53), aOut = seg(sp, 0.64, 0.69);
      show(l3, aIn > 0 && aOut < 1);
      acctWords.forEach((w, i) => {
        const k = clamp01(aIn * 2.2 - i / acctWords.length * 1.2);
        w.style.opacity = (0.15 + 0.85 * k) * (1 - aOut);
        w.style.filter = `blur(${(1 - k) * 6 + aOut * 10}px)`;
      });
      spots.forEach((spot, i) => {
        const k = seg(sp, 0.47 + i * 0.02, 0.51 + i * 0.02);
        spot.style.transform = `translate3d(${sx * -30}px, ${sy * -20}px, 0) scale(${k * (1 - aOut)})`;
      });

      // Saison : titre, carte vitrée qui compte, liste.
      const sIn = seg(sp, 0.72, 0.82), cIn = ease(seg(sp, 0.74, 0.86));
      show(l4, sIn > 0 || cIn > 0);
      cred.style.opacity = sIn;
      cred.style.transform = `translateY(${(1 - sIn) * 30}px)`;
      cred.style.filter = sIn < 1 ? `blur(${(1 - sIn) * 8}px)` : '';
      season.style.opacity = cIn;
      season.style.transform = `translate3d(${sx * -14}px, ${(1 - cIn) * 60 + sy * -10}px, 0) rotateY(${sx * 8}deg) rotateX(${-sy * 8}deg)`;
      seasonCount.textContent = (total * seg(sp, 0.76, 0.9)).toFixed(1).replace('.', ',');
      bars.forEach((el, i) => { el.style.transform = `scaleY(${ease(seg(sp, 0.77 + i * 0.025, 0.85 + i * 0.025))})`; });
      feats.forEach((li, i) => {
        const k = ease(seg(sp, 0.76 + i * 0.025, 0.82 + i * 0.025));
        li.style.opacity = k;
        li.style.transform = `translateX(${(1 - k) * 40}px)`;
      });
      bar.style.transform = `scaleX(${sp})`;
      marks.forEach(m => m.classList.toggle('on', sp >= parseFloat(m.style.left) / 100 - 0.005));
    };
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
      if (!entry.isIntersecting) { running = false; playing = false; screenVideo.pause(); }
    }).observe(recit);
  }
}

// Menu sur téléphone : bouton qui ouvre la liste des sections.
const topnav = document.querySelector('.topnav'), menuBtn = topnav?.querySelector('.menu-btn');
if (menuBtn) {
  const setOpen = open => { topnav.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.addEventListener('click', () => setOpen(!topnav.classList.contains('open')));
  for (const link of $$('.menu a', topnav)) link.addEventListener('click', () => setOpen(false));
  addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
}

// Chiffres : comptés de 0 la première fois que le bloc arrive aux 60 % de l'écran.
for (const block of $$('[data-stats]')) {
  if (reduced) break;
  const items = $$('[data-count]', block);
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now();
    const step = now => {
      const k = ease(clamp01((now - t0) / 1600));
      for (const dt of items) dt.textContent = `${Math.round(Number(dt.dataset.count) * k)}${dt.dataset.suffix || ''}`;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, {rootMargin: '0px 0px -40% 0px'});
  io.observe(block);
}

// Inclinaison au pointeur des forfaits.
if (!reduced && matchMedia('(pointer: fine)').matches) {
  for (const card of $$('.plan')) {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(1000px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  }
}
