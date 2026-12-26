// Rendu WebGL2 du studio : mur de verre, iPhone, blocs d'interface, marque. Aucune bibliothèque.
// Deux usages : la grande scène de la page, et la vitrine des applis (`bare` : mur de verre en pleine lumière, téléphone seul).
import {mat, program, texture, vertexArray, sharpen} from './gl.js';
import {MARK, LIGHT} from './annee.js';
import {PHONE, buildPhone, buildTile, buildSlab, buildQuad, buildBox} from './modeles.js';
import {SCREENS, mix, direct} from './mise-en-scene.js';
import * as S from './nuanceurs.js';

const FOV = 28 * Math.PI / 180, EYE = [0, 0, 12], FACE = PHONE.deep / 2 + 0.0004, FULL = [0, 0, ...PHONE.points], CUTS = 8;
// Place de l'icône sur l'écran d'accueil de la fin (points d'iPhone), et sa taille (4 unités de dessin).
const ICON = {x: 201, y: 318, size: 0.2};
// Coins du châssis, pour savoir s'il bouge vite à l'écran.
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => [u * PHONE.body / 2, v * PHONE.tall / 2, 0]);
/** Blocs soulevés l'un après l'autre, avec un rien d'élan au bout. `out` : ouverture de l'ensemble ; `i` : rang du bloc sur `n`. */
const rise = (out, i, n) => { const late = 0.16 * Math.min(n - 1, 3), t = Math.min(1, Math.max(0, out * (1 + late) - late * (n > 1 ? i / (n - 1) : 0))) - 1; return 1 + 1.9 * t ** 3 + 0.9 * t * t; };
const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIGHTS = LIGHT.map(month => month.map(rgb)), PALETTE = new Float32Array(LIGHTS.flat(2));
const BACK = [16, 38, 27].map(v => linear(v / 255)), DAY = [0.66, 0.69, 0.68, 1.15, 1.19, 1.17, 1, 1, 0.99];

/** Couleurs de lumière d'un mois (ombre, couleur, éclat), en valeurs linéaires. */
const TINTS = LIGHTS.map(month => month.flat().map(linear));

/** Boîtes à lumière du studio : centre, demi-largeur, demi-hauteur, couleur. La dernière balaie l'objet quand une étape arrive. */
function studio(st, tint) {
  const [mid, high] = [1, 2].map(k => tint.slice(k * 3, k * 3 + 3)), warm = high.map(v => mix(1, v, 0.4)), rim = mid.map((v, c) => mix(mix(v, high[c], 0.6), 0.75, 0.5)), power = mix(1, 0.34, st.dark), times = (c, k) => c.map(v => v * k);
  return [
    [[-5.6, 4.4, 6.5], [2.1, 0, 1.5], [0, 2.3, -0.9], times(warm, 3.1 * power)], [[6.2, 0.4, -1.6], [0.18, 0, 0.42], [0, 4.6, 0], times(warm, 8 * mix(1, 0.6, st.dark))],
    [[0.5, 7.4, 1.5], [3.6, 0, 0], [0, 0, 1.3], times(warm, 2.2 * power)], [[-6, -0.5, -3], [0.2, 0, -0.5], [0, 4.4, 0], times(rim, 6)],
    [[mix(-9, 9, st.front), 0.5, 7], [0.32, 0, 0], [0.5, 5.5, 0], times(high, 7 * (st.front > 0.001 && st.front < 0.999 ? 1 : 0))]
  ];
}
/** Lumière de jour de la vitrine : deux grands panneaux doux, un filet franc sur l'arête droite, des creux sombres entre eux. */
const DAYLIGHT = [
  [[-5.2, 3.2, 7.5], [2.4, 0, 1.2], [0, 3.2, -0.6], [2.1, 2.1, 2.08]], [[6.4, 0.6, 0.4], [0.25, 0, 0.5], [0, 4.8, 0], [4.6, 4.6, 4.6]],
  [[0, 7.6, 2], [3.6, 0, 0], [0, 0, 1.5], [2.2, 2.2, 2.2]], [[-6.4, -0.4, -2.4], [0.25, 0, -0.6], [0, 4.6, 0], [3.4, 3.5, 3.45]], [[2.4, -7, 5], [2.4, 0, 0], [0, 0.4, 1], [0.7, 0.72, 0.71]]
];

// Hauteur vue à la distance de l'objet, papier des sections claires (--givre) et couleur d'une appli, en valeurs linéaires.
const SIGHT = 2 * EYE[2] * Math.tan(FOV / 2), PAPER = rgb('#edf3ee').map(v => v ** 2.2), hue = color => rgb(color).map(v => v ** 2.2);

export async function createScene(canvas, {mediaBase = './ecrans/', bare = false, screens: list = SCREENS} = {}) {
  const gl = canvas.getContext('webgl2', {antialias: false, alpha: false, powerPreference: 'high-performance'});
  if (!gl) throw new Error('WebGL2 absent');
  const programs = {solid: program(gl, S.SOLID_VS, S.SOLID_FS), screen: program(gl, S.SCREEN_VS, S.SCREEN_FS), final: program(gl, S.FULL_VS, S.FINAL_FS), haste: program(gl, S.HASTE_VS, S.HASTE_FS)};
  Object.assign(programs, bare ? {day: program(gl, S.FULL_VS, S.DAY_FS)} : {silk: program(gl, S.FULL_VS, S.SILK_FS), wall: program(gl, S.FULL_VS, S.WALL_FS), thread: program(gl, S.THREAD_VS, S.THREAD_FS), air: program(gl, S.AIR_VS, S.AIR_FS), down: program(gl, S.FULL_VS, S.DOWN_FS), up: program(gl, S.FULL_VS, S.UP_FS)});
  await new Promise(resolve => { requestAnimationFrame(resolve); });
  // Un nuanceur refusé par la carte graphique doit échouer ici, avant la première image : la page simple prend alors le relais.
  // Les compilations se font en parallèle : on attend sans bloquer la page.
  while (!Object.values(programs).every(p => p.done())) await new Promise(resolve => { requestAnimationFrame(resolve); });
  for (const p of Object.values(programs)) p.ready();
  const solid = data => vertexArray(gl, data, [[0, 3], [1, 3], [2, 4]]), phone = solid(buildPhone()), quad = vertexArray(gl, buildQuad(), [[0, 2]]), crate = vertexArray(gl, buildBox(PHONE.body, PHONE.tall, PHONE.deep), [[0, 3]]), empty = gl.createVertexArray();
  // Marque : le carré de l'icône et ses trois parcelles, centrés sur l'origine (512 unités du dessin = 4 unités de scène).
  const place = ([x, y]) => [(x - 256) / 128, (256 - y) / 128], slab = bare ? null : solid(buildSlab(4, 0.42)), marks = bare ? [] : MARK.map(m => ({...m, mesh: solid(buildTile(m.poly.map(place), {gap: 0, radius: 0.07, deep: 0.3, bevel: 0.07}))}));

  const msaa = gl.createFramebuffer(), colorRb = gl.createRenderbuffer(), depthRb = gl.createRenderbuffer(), resolve = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  const most = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  // Textures où l'on dessine : la soie du mois et celle du suivant, le halo à cinq tailles, réduit puis remonté.
  const layer = (h = 0) => ({tex: null, target: gl.createFramebuffer(), w: 0, h}), silks = bare ? [] : [layer(720), layer(720)], small = bare ? [] : [256, 128, 64, 32, 16].map(layer), large = bare ? [] : [null, 128, 64, 32].map(h => h && layer(h)), haste = layer(160);
  /** Dix bits par couleur : les dégradés sombres ne se découpent pas en bandes. */
  function allot(l, w, format = gl.RGB10_A2) {
    if (l.tex && l.w === w) return;
    if (l.tex) gl.deleteTexture(l.tex);
    l.w = w; l.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, l.h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, l.target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.tex, 0);
  }
  // W × H : taille des tampons ; w × h : ce qu'on y dessine cette fois-ci (`fine` : la part gardée). Rien n'est réalloué en route.
  const shot = {tex: null, target: resolve, w: 0, h: 0};
  let W = 0, H = 0, w = 0, h = 0, ratio = 1, fine = 1;
  const focus = part => { fine = part; w = Math.max(2, Math.round(W * part)); h = Math.max(2, Math.round(H * part)); };
  /** Toile à la définition de l'écran (`out` pixels par point), studio à la sienne (`inner`) : l'image finale passe de l'une à l'autre. */
  // Téléphones de l'image d'avant (vitrine) ; après un changement de taille, l'image d'avant ne dit plus rien du mouvement.
  let prior = null, fresh = true;
  function resize(cssW, cssH, {out, inner}) {
    prior = null; fresh = true;
    const outW = Math.max(2, Math.round(cssW * out)), outH = Math.max(2, Math.round(cssH * out));
    if (canvas.width !== outW) canvas.width = outW;
    if (canvas.height !== outH) canvas.height = outH;
    ratio = Math.min(inner, most / cssW, most / cssH);
    const same = Math.abs(ratio - out) < 0.001, toW = same ? outW : Math.max(2, Math.round(cssW * ratio)), toH = same ? outH : Math.max(2, Math.round(cssH * ratio));
    if (toW === W && toH === H) return;
    W = toW; H = toH; focus(fine);
    gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, W, H);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    shot.w = 0; shot.h = H; allot(shot, W, gl.RGBA8);
    for (const l of silks) allot(l, Math.min(most, Math.round(l.h * 1.24 * W / H)));
    for (const l of [...small, ...large, haste]) if (l) allot(l, Math.max(2, Math.min(most, Math.round(l.h * W / H))));
  }

  // Écrans : image fixe d'abord ; la vidéo la remplace dès qu'elle joue.
  // En vitrine, un écran qui n'est pas arrivé est en veille : sombre, il s'allume à la réception.
  const blank = texture(gl, {data: new Uint8Array(bare ? [17, 22, 20, 255] : [244, 245, 247, 255]), w: 1, h: 1}), screens = list.map(s => ({...s, tex: null, clip: null, wants: !!s.video && !navigator.connection?.saveData, frame: -1}));
  // Décodage hors du fil principal quand le navigateur le permet : une capture qui arrive ne fait pas sauter d'image.
  async function receive(url) {
    if (window.createImageBitmap) { const answer = await fetch(url); if (!answer.ok) throw new Error(url); const file = await answer.blob(); try { return await createImageBitmap(file); } catch { /* décodeur absent : l'image ordinaire prend le relais */ } }
    const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode();
    return img;
  }
  const hang = s => { s.tex = texture(gl, {source: s.ready, mips: true}); s.ready.close?.(); s.ready = null; };
  function loadScreen(i) {
    const s = screens[i];
    if (!s || s.asked || performance.now() < (s.later || 0)) return s?.done || null;
    s.asked = true;
    s.done = receive(`${mediaBase}${s.media}.webp`).then(picture => { s.ready = picture; if (bare) hang(s); api.dirty = true; api.wake(); }).catch(() => {
      // Réseau coupé : on réessaie, de plus en plus tard, jamais à chaque image.
      s.tries = (s.tries || 0) + 1; s.later = performance.now() + 2000 * 2 ** Math.min(s.tries, 5); s.asked = false; s.done = null;
    });
    return s.done;
  }
  /** Page au repos : les captures des étapes d'après arrivent une à une, avant qu'on en ait besoin. */
  let stocking = false;
  function stock(from) {
    if (stocking || navigator.connection?.saveData) return;
    const order = [...screens.keys()].sort((u, v) => (u - from + screens.length) % screens.length - (v - from + screens.length) % screens.length), i = order.find(k => !screens[k].asked && !(performance.now() < screens[k].later));
    if (i !== undefined) { stocking = true; Promise.resolve(loadScreen(i)).finally(() => { stocking = false; }); }
  }
  /** Envoi à la carte graphique : une capture à la fois, page immobile, sauf celles qu'on est en train de montrer. */
  function hangScreens(shown, moving) {
    for (const i of shown) if (screens[i]?.ready) hang(screens[i]);
    const next = moving ? null : screens.find(s => s.ready);
    if (next) hang(next);
  }
  /** Vidéo de l'étape i : prête d'avance, page immobile, pour démarrer sans attendre à l'arrivée. */
  function readyClip(i) {
    const s = screens[i];
    if (!s?.wants || s.clip) return;
    const v = s.clip = document.createElement('video'); s.fresh = false;
    Object.assign(v, {muted: true, loop: true, playsInline: true, preload: 'auto', src: `${mediaBase}${s.media}.webm`}); v.setAttribute('playsinline', ''); v.addEventListener('error', () => { s.wants = false; });
    // Une image de la vidéo n'est envoyée qu'une fois : le navigateur prévient quand il en a une nouvelle.
    if (v.requestVideoFrameCallback) { s.signals = true; const seen = () => { s.fresh = true; api.wake(); v.requestVideoFrameCallback(seen); }; v.requestVideoFrameCallback(seen); }
  }
  function playScreen(active, moving) {
    screens.forEach((s, i) => {
      if (!s.wants) return;
      if (i === active && moving) {
        readyClip(i);
        if (s.clip.paused) s.clip.play().catch(() => {});
        if (s.clip.readyState >= 2 && (s.signals ? s.fresh : s.clip.currentTime !== s.frame)) {
          s.frame = s.clip.currentTime; s.fresh = false;
          if (!s.live) { s.live = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, s.live); sharpen(gl); }
          gl.bindTexture(gl.TEXTURE_2D, s.live); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, s.clip); gl.generateMipmap(gl.TEXTURE_2D);
        }
      } else if (s.clip && !s.clip.paused) s.clip.pause();
    });
  }
  const picture = i => { const s = screens[i]; return (s && ((s.wants && s.live) || s.tex)) || blank; };

  /** Châssis des téléphones. Dessinés avant le mur : la carte graphique ne calcule pas le verre qu'ils cachent. */
  function drawBodies(phones, common) {
    const body = programs.solid.use(common); gl.bindVertexArray(phone.vao);
    for (const q of phones) { body.set({uM: q.m}); gl.drawArrays(gl.TRIANGLES, 0, phone.count); }
  }
  /** Leurs écrans et les blocs soulevés, par-dessus le mur. */
  function drawScreens(phones, common) {
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(quad.vao);
    const glass = programs.screen.use(common);
    for (const q of phones) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, picture(q.a)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, picture(q.b));
      const cuts = q.out > 0.001 ? q.cuts || screens[q.t < 0.5 ? q.a : q.b].cuts : [], lifts = cuts.map((c, i) => rise(q.out, i, cuts.length) * c[5]), rects = new Float32Array(CUTS * 4), heights = new Float32Array(CUTS), corners = new Float32Array(CUTS);
      cuts.forEach((c, i) => { rects.set(c.slice(0, 4), i * 4); heights[i] = lifts[i]; corners[i] = c[4]; });
      glass.set({uM: q.m, uMix: q.t, uLit: q.lit, uCard: 0, uFit: 0, uRect: FULL, uRound: PHONE.corner, uCurve: PHONE.curve, uGrow: 1, uZ: FACE, uCuts: rects, uLift: heights, uCorner: corners}); gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (q.launch) {
        const {k, box: from} = q.launch, rect = [0, 0, 402, 874].map((v, i) => from[i] + (v - from[i]) * k), front = screens[0].tex || blank;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, front); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, front);
        glass.set({uMix: 0, uFit: 1, uCard: 1, uRect: rect, uRound: from[4] + (PHONE.corner - from[4]) * k, uCurve: PHONE.curve, uGrow: 1, uZ: FACE + 0.004 + 0.42 * (1 - k) ** 2, uFade: Math.min(1, k * 14)}); gl.drawArrays(gl.TRIANGLES, 0, 6); glass.set({uFade: 1, uFit: 0});
      }
      if (!q.bare) [...cuts.keys()].sort((a, b) => lifts[a] - lifts[b]).forEach(i => { glass.set({uCard: 1, uRect: cuts[i].slice(0, 4), uRound: cuts[i][4], uCurve: 2.4, uGrow: 1 + lifts[i] * 0.05, uZ: FACE + 0.003 + lifts[i] * 0.34}); gl.drawArrays(gl.TRIANGLES, 0, 6); });
    }
    gl.activeTexture(gl.TEXTURE0); gl.disable(gl.BLEND);
  }

  /**
   * Flou de mouvement : vitesse à l'écran de chaque téléphone, lue par l'image finale. `was` : où il était à l'image d'avant, `dt` secondes
   * plus tôt. La pose dure 14 ms ; une machine lente en prend un peu plus (22 ms au plus), l'œil relie mieux ses images. Image d'avant
   * trop vieille : elle ne dit plus rien du mouvement, pas de flou.
   */
  function rush(vp, phones, was, dt) {
    if (!was || !(dt > 0.001 && dt < 0.12)) return false;
    const reach = Math.min(2, Math.max(0.014, Math.min(dt * 0.6, 0.022)) / dt), pairs = phones.map((q, i) => [mat.mul(vp, q.m), was.phones[i] && mat.mul(was.vp, was.phones[i].m)]).filter(p => p[1]);
    // Moins d'un pixel : rien à flouter, rien à payer.
    const far = Math.max(0, ...pairs.flatMap(([a, b]) => CORNERS.map(c => { const u = mat.point(a, c), v = mat.point(b, c); return Math.hypot((u[0] - v[0]) * canvas.width, (u[1] - v[1]) * canvas.height) / 2 * reach; })));
    if (far < 1.2) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, haste.target); gl.viewport(0, 0, haste.w, haste.h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0.5, 0.5, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const pr = programs.haste.use({uReach: reach}); gl.bindVertexArray(crate.vao);
    for (const [now, before] of pairs.reverse()) { pr.set({uNow: now, uWas: before}); for (const at of [-0.55, 0.55, 0]) { pr.set({uAt: at}); gl.drawArrays(gl.TRIANGLES, 0, crate.count); } }
    return true;
  }

  const cover = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  function begin(back) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, back); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  /** Halo : de grande en petite taille, puis l'inverse. Il a la même largeur à l'écran quelle que soit la finesse du studio. */
  function spill() {
    const into = l => { gl.bindFramebuffer(gl.FRAMEBUFFER, l.target); gl.viewport(0, 0, l.w, l.h); };
    let from = shot.tex, span = [w / W, h / H];
    for (const l of small) { into(l); gl.bindTexture(gl.TEXTURE_2D, from); programs.down.use({uFrom: 0, uSpan: span, uPix: [span[0] / l.w, span[1] / l.h]}); cover(); from = l.tex; span = [1, 1]; }
    let last = small[4];
    for (const [k, share] of [[3, 0.55], [2, 0.65], [1, 0.85]]) { into(large[k]); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, small[k].tex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, last.tex); programs.up.use({uFrom: 0, uBase: 1, uPix: [1 / last.w, 1 / last.h], uWide: share}); cover(); last = large[k]; }
    return last.tex;
  }
  function finish(time, bloom, moved = null) {
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    const halo = bloom ? spill() : null, fast = Boolean(moved) && rush(...moved);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fast ? haste.tex : null); gl.viewport(0, 0, canvas.width, canvas.height); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, halo); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shot.tex);
    programs.final.use({uScene: 0, uGlow: 1, uRes: [w, h], uFull: [W, H], uOut: [canvas.width, canvas.height], uTime: time, uBloom: bloom, uHaste: 2, uRush: fast ? 1 : 0, uCrisp: w < canvas.width ? 0.6 : 0.4, uBare: bare ? 1 : 0}); cover(); gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }
  const lightsOf = panels => ({uPanel: panels.flatMap(q => q[0]), uPanelU: panels.flatMap(q => q[1]), uPanelV: panels.flatMap(q => q[2]), uPanelC: panels.flatMap(q => q[3])});

  /**
   * Vitrine : le mur de jour, puis le téléphone, écran `screen`, tourné de `turn` radians.
   * `at` : centre du téléphone et hauteur, en part du dessin ; `sun` : couleurs du soleil, l'ancienne et la nouvelle, et leur relais.
   */
  function show({turn, tilt, roll = 0, lift = 0, screen, at, sun, time = 0, dt = 0}) {
    const [cx, cy, tall] = at, aspect = W / H, scale = tall * SIGHT / PHONE.tall, vp = mat.mul(mat.perspective(FOV, aspect, 1, 60, cx - 0.5, 0.5 - cy), mat.look(EYE, [0, 0, 0]));
    const common = {uVP: vp, uEye: EYE, uRes: [W, H], uTime: time, uDark: 0, uTint: DAY, ...lightsOf(DAYLIGHT), uTide: [0, 1, 0], uA: 0, uB: 1, uFade: 1}, phones = [{m: mat.pose(0, lift, 0, tilt, turn, roll, scale), a: screen, b: screen, t: 0, out: 0, lit: 1}];
    begin(1); drawBodies(phones, common); gl.depthMask(false); gl.bindVertexArray(empty);
    programs.day.use({uTime: time, uAspect: aspect, uFlutes: sun.flutes, uOld: hue(sun.old), uNew: hue(sun.next), uPaper: PAPER, uFront: sun.front, uWay: sun.way, uLift: 1, uSun: [cx - tall * 0.045 / aspect, 1 - cy + tall * 0.04, tall * sun.size, 1], uCast: [cx * aspect + tall * 0.03, 1 - cy - tall * 0.07, tall * 0.30, tall * 0.52]});
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    drawScreens(phones, common);
    finish(time, 0, [vp, phones, prior, dt]); prior = {vp, phones};
  }

  /** Vue et place des téléphones pour un état : le premier porte les blocs soulevés, les deux autres montrent l'équipe, la nuit. */
  function stage(st) {
    const vp = mat.mul(mat.perspective(FOV, W / H, 1, 60, st.dx, st.dy), mat.look(EYE, [0, 0, 0])), float = Math.sin(st.time * 0.55) * 0.045, [x, y, z, rx, ry, rz, k] = st.pose, size = k * st.scale;
    const phones = [{m: mat.pose(x, y + float, z, rx + st.lean[0], ry + st.lean[1], rz, size), a: st.screen[0], b: st.screen[1], t: st.screen[2], out: st.out, lit: 1}];
    if (st.trio > 0.01) for (const s of [-1, 1]) phones.push({m: mat.pose(x + s * st.spread * st.trio * st.scale, y - 0.1 + s * 0.1 + Math.sin(st.time * 0.55 + s) * 0.04, z - mix(2.4, 1.7, st.trio), rx, s * -0.44 + st.lean[1], s * -0.05, size * mix(0.68, 0.86, st.trio)), a: st.team, b: st.team, t: 0, out: 0, lit: mix(0.3, 1, st.received[s < 0 ? 0 : 1])});
    return {vp, float, size, phones};
  }

  /** Grande scène : état calculé par mise-en-scene.js et page.js ; `st.before` et `st.dt` : l'état de l'image d'avant et le temps passé depuis. */
  function render(st) {
    focus(st.fine ?? 1); hangScreens([st.screen[0], st.screen[1], ...(st.trio > 0.01 ? [st.team] : [])], st.moving);
    const aspect = W / H, {vp, float, size, phones} = stage(st), first = phones[0].m, [x, y, z] = st.pose, wide = st.spread, seen = phones.filter((q, i) => i || Math.abs(y) < 5.8), px = ratio * fine, [before, after] = st.month.map(m => TINTS[m]), tint = before.map((v, k) => mix(v, after[k], st.turn)), going = st.leg[2] > 0 && st.leg[2] < 1;
    const common = {uVP: vp, uEye: EYE, uRes: [w, h], uTime: st.time, uDark: st.dark * 0.5, uTint: tint, ...lightsOf(studio(st, tint)), uTide: [...st.tide, going ? 1 : 0], uA: 0, uB: 1, uFade: 1};
    // Pendant un trajet, deux drapés : celui du mois quitté et celui du mois qui vient. Ils sont flous et bougent : moins de pixels suffisent.
    const part = going ? 0.72 : 1, cloth = [...silks.keys()].filter(k => !k || going);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    for (const k of cloth) { gl.bindFramebuffer(gl.FRAMEBUFFER, silks[k].target); gl.viewport(0, 0, Math.round(silks[k].w * part), Math.round(silks[k].h * part)); programs.silk.use({uTime: st.time, uAspect: aspect, uSoie: st.soie[k]}); cover(); }
    // L'opaque d'abord, le mur ensuite, là où rien ne le cache ; puis l'air du mois, les écrans et l'envoi entre appareils.
    begin(1);
    if (seen.length) drawBodies(seen, common);
    if (st.mark > 0.5) {
      // Fin : l'icône de l'appli se compose devant l'écran d'accueil, puis s'y pose. Son ombre se resserre à mesure.
      const near = 1 - st.assemble, go = st.launch || 0, above = 0.10 + near * 1.5 + Math.sin(st.time * 0.8) * 0.012, half = ICON.size * 100.5 * 2, box = [ICON.x - half, ICON.y - half, ICON.x + half, ICON.y + half, half * 0.45, Math.min(1, 0.2 + near * 0.8)];
      Object.assign(phones[0], {out: 1 - go, cuts: [box], bare: true, launch: go && {k: go, box}});
      const base = mat.mul(first, mat.pose((ICON.x - 201) / 201, (437 - ICON.y) / 201, FACE + above, near * 0.6 + st.lean[0] * 0.6, near * -1.1 + st.lean[1] * 0.6, near * 0.25, ICON.size * (1 + near * 0.5))), pr = programs.solid.use(common);
      const piece = (m, mesh, color, glow) => { pr.set({uM: m, uColor: color, uGlow: glow}); gl.bindVertexArray(mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, mesh.count); };
      // L'appli s'ouvre par-dessus l'icône, qui n'est alors plus dessinée.
      if (go < 0.09) piece(base, slab, [0.98, 0.98, 0.965], 0.62);
      if (go < 0.09) marks.forEach((m, i) => { const late = Math.min(1, Math.max(0, st.assemble * 1.9 - 0.3 - i * 0.28)), q = (1 - late) ** 3; piece(mat.mul(base, mat.pose(0, 0, 0.25 + q * 2.6, q * 0.5, q * (i - 1) * 0.7, q * 0.4)), m.mesh, rgb(m.color), 0.42); });
    }
    gl.depthMask(false); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, silks[1].tex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, silks[0].tex);
    programs.wall.use({...common, uSilk: 0, uSilkB: 1, uSilkAt: [part, part], uTint: before, uTintB: after, uEdges: st.slats.edges, uTops: st.slats.tops, uHot: st.slats.hot, uMerge: st.slats.merge, uBase: st.slats.base, uPal: PALETTE, uPx: px, uAspect: aspect, uFront: mix(-0.3, 1.3, st.sweep), uBack: BACK, uText: st.text, uCoin: st.coin, uHalo: st.halo, uLevel: st.level, uAstre: st.astre[0], uAstreB: st.astre[1], uShine: [st.soie[0][3], st.soie[1][3]]});
    cover(); gl.depthMask(true);

    // L'air du mois passe devant le mur et le cadre, jamais sur les écrans : un flocon y effacerait du texte.
    breeze(st, common, aspect, going, before, after);
    if (seen.length) drawScreens(seen, common);
    if (seen.length && st.trio > 0.6 && st.send > 0) {
      const top = PHONE.tall / 2 * size, thread = programs.thread.use({...common, uColor: [0.78, 0.87, 1], uFade: Math.min(1, st.send * 3) * (st.trio - 0.6) * 2.5, uPx: px, uRise: (aspect < 1 ? 0.62 : 1.5) * st.scale}); // En portrait, le texte est juste au-dessus : l'arc reste sous lui.
      gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.bindVertexArray(empty);
      for (const s of [-1, 1]) { thread.set({uFrom: [x + s * 0.5 * st.scale, y + top + 0.05 + float, z], uTo: [x + s * wide * st.scale, y - 0.1 + top * 0.86 + 0.05, z - 1.7], uHead: st.heads[s < 0 ? 0 : 1]}); gl.drawArrays(gl.POINTS, 0, 400); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    finish(st.time, mix(0.22, 0.5, st.dark), st.before && !fresh ? [vp, phones, stage(st.before), st.dt] : null); fresh = false;
  }
  /** Air du mois : en trajet, celui qu'on quitte et celui qui vient, chacun de son côté du front de lumière. */
  function breeze(st, common, aspect, going, before, after) {
    const sides = [0, 1].filter(k => (!k || going) && st.air[k].share * st.haze > 0.01);
    if (!sides.length) return;
    gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE); gl.bindVertexArray(empty);
    const pr = programs.air.use({...common, uAspect: aspect, uGust: st.gust, uGale: st.gale, uText: st.text, uCoin: st.coin, uShare: st.haze});
    for (const k of sides) { const {fall, grain, share} = st.air[k], tint = k ? after : before; pr.set({uSide: k, uFall: fall, uGrain: grain, uColor: [6, 7, 8].map(c => Math.min(1, tint[c] ** 0.4545 * 1.02))}); gl.drawArrays(gl.POINTS, 0, Math.round((aspect > 1 ? 260 : 150) * share)); }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /**
   * Répétition générale, en tout petit : chaque nuanceur et chaque forme sert une fois avant que le visiteur n'arrive, sinon la carte
   * graphique les prépare au moment où ils apparaissent (août, la fin) et l'image s'arrête.
   */
  function rehearse() {
    const slats = {edges: Float32Array.from({length: 13}, (_, i) => i / 12), tops: new Float32Array(12).fill(0.5), hot: new Float32Array(12), merge: 0.5, base: 0.05}, extra = {time: 0, lean: [0, 0], slats, received: [1, 1], send: 1, heads: [0.3, 0.6], assemble: 0.5, launch: 0.05, sweep: 1, text: [0.7, 0.8, 2, 0.9], halo: [0.5, 0.5, 0.5, 0.5], fine: 0.06, moving: true, gust: [0, 0], gale: [0, 0], haze: 1, dt: 0.016}, at = p => ({...direct(p, {local: 1, open: 1}), ...extra});
    for (const p of [2.5, 6, 8]) render({...at(p), before: at(p - 0.1)});
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(16 / 255, 38 / 255, 27 / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Contexte graphique perdu : les vidéos se taisent et rendent leur mémoire. */
  const release = () => { for (const s of screens) if (s.clip) { s.clip.pause(); s.clip.removeAttribute('src'); s.clip.load(); s.clip = null; s.wants = false; } };

  const api = {
    gl, release, render, show, resize, rehearse, loadScreen, stock, readyClip, playScreen, dirty: true, wake() {},
    get size() { return {W: canvas.width, H: canvas.height, inner: [W, H], ratio, fine}; }
  };
  return api;
}
