// Rendu WebGL2 du studio : mur de verre, iPhone, blocs d'interface, marque. Aucune bibliothèque.
// Deux usages : la grande scène de la page, et la vitrine des applis (`bare` : mur de verre en pleine lumière, téléphone seul).
import {mat, program, texture, vertexArray, sharpen} from './gl.js';
import {MARK, LIGHT} from './annee.js';
import {PHONE, buildPhone, buildTile, buildSlab, buildQuad} from './modeles.js';
import {SCREENS, mix} from './mise-en-scene.js';
import * as S from './nuanceurs.js';

const FOV = 28 * Math.PI / 180, EYE = [0, 0, 12], FACE = PHONE.deep / 2 + 0.0004, FULL = [0, 0, ...PHONE.points], CUTS = 8;
// Place de l'icône sur l'écran d'accueil de la fin (points d'iPhone), et sa taille (4 unités de dessin).
const ICON = {x: 201, y: 318, size: 0.2};
const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIGHTS = LIGHT.map(month => month.map(rgb)), PALETTE = new Float32Array(LIGHTS.flat(2));
const BACK = [16, 38, 27].map(v => linear(v / 255)), DAY = [0.66, 0.69, 0.68, 1.15, 1.19, 1.17, 1, 1, 0.99];

/** Couleur de lumière au mois m (fraction comprise), en valeurs linéaires. */
export const tintAt = m => { const i = Math.min(11, Math.floor(m)), j = Math.min(11, i + 1), f = m - i; return [0, 1, 2].flatMap(k => [0, 1, 2].map(c => mix(linear(LIGHTS[i][k][c]), linear(LIGHTS[j][k][c]), f))); };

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
  const programs = {solid: program(gl, S.SOLID_VS, S.SOLID_FS), screen: program(gl, S.SCREEN_VS, S.SCREEN_FS), final: program(gl, S.FULL_VS, S.FINAL_FS)};
  Object.assign(programs, bare ? {day: program(gl, S.FULL_VS, S.DAY_FS)} : {silk: program(gl, S.FULL_VS, S.SILK_FS), wall: program(gl, S.FULL_VS, S.WALL_FS), thread: program(gl, S.THREAD_VS, S.THREAD_FS)});
  await new Promise(resolve => { requestAnimationFrame(resolve); });
  // Un nuanceur refusé par la carte graphique doit échouer ici, avant la première image : la page simple prend alors le relais.
  for (const p of Object.values(programs)) p.ready();
  const solid = data => vertexArray(gl, data, [[0, 3], [1, 3], [2, 4]]), phone = solid(buildPhone()), quad = vertexArray(gl, buildQuad(), [[0, 2]]), empty = gl.createVertexArray();
  // Marque : le carré de l'icône et ses trois parcelles, centrés sur l'origine (512 unités du dessin = 4 unités de scène).
  const place = ([x, y]) => [(x - 256) / 128, (256 - y) / 128], slab = bare ? null : solid(buildSlab(4, 0.42)), marks = bare ? [] : MARK.map(m => ({...m, mesh: solid(buildTile(m.poly.map(place), {gap: 0, radius: 0.07, deep: 0.3, bevel: 0.07}))}));

  const msaa = gl.createFramebuffer(), colorRb = gl.createRenderbuffer(), depthRb = gl.createRenderbuffer(), resolve = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  const most = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)), silk = bare ? null : {tex: null, target: gl.createFramebuffer(), w: 0, h: 0};
  let sceneTex = null, W = 0, H = 0, ratio = 1, glow = 4;
  /** Toile à la définition de l'écran (`out` pixels par point), studio à la sienne (`inner`) : l'image finale passe de l'une à l'autre. */
  function resize(cssW, cssH, {out, inner}) {
    const outW = Math.max(2, Math.round(cssW * out)), outH = Math.max(2, Math.round(cssH * out));
    if (canvas.width !== outW) canvas.width = outW;
    if (canvas.height !== outH) canvas.height = outH;
    ratio = Math.min(inner, most / cssW, most / cssH);
    const same = Math.abs(ratio - out) < 0.001, w = same ? outW : Math.max(2, Math.round(cssW * ratio)), h = same ? outH : Math.max(2, Math.round(cssH * ratio));
    if (w === W && h === H) return;
    W = w; H = h;
    // Le halo garde sa largeur à l'écran, quelle que soit la finesse du studio.
    glow = 4 + Math.log2(ratio / Math.min(out, 2));
    gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, W, H);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    if (sceneTex) gl.deleteTexture(sceneTex);
    sceneTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W, H))) + 1, gl.RGBA8, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolve); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    if (!silk) return;
    silk.h = 720; silk.w = Math.min(most, Math.round(720 * 1.24 * W / H));
    if (silk.tex) gl.deleteTexture(silk.tex);
    // Dix bits par couleur : les dégradés sombres ne se découpent pas en bandes.
    silk.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, silk.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB10_A2, silk.w, silk.h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, silk.target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, silk.tex, 0);
  }

  // Écrans : image fixe d'abord ; la vidéo la remplace dès qu'elle joue.
  // En vitrine, un écran qui n'est pas arrivé est en veille : sombre, il s'allume à la réception.
  const blank = texture(gl, {data: new Uint8Array(bare ? [17, 22, 20, 255] : [244, 245, 247, 255]), w: 1, h: 1}), screens = list.map(s => ({...s, tex: null, clip: null, wants: !!s.video && !navigator.connection?.saveData, frame: -1}));
  function loadScreen(i) {
    const s = screens[i];
    if (!s || s.asked || performance.now() < (s.later || 0)) return s?.done || null;
    s.asked = true;
    const img = new Image(); img.decoding = 'async'; img.src = `${mediaBase}${s.media}.webp`;
    s.done = img.decode().then(() => { s.tex = texture(gl, {source: img, mips: true}); api.dirty = true; api.wake(); }).catch(() => {
      // Réseau coupé : on réessaie, de plus en plus tard, jamais à chaque image.
      s.tries = (s.tries || 0) + 1; s.later = performance.now() + 2000 * 2 ** Math.min(s.tries, 5); s.asked = false; s.done = null;
    });
    return s.done;
  }
  function playScreen(active, moving) {
    screens.forEach((s, i) => {
      if (!s.wants) return;
      if (i === active && moving) {
        if (!s.clip) { const v = s.clip = document.createElement('video'); Object.assign(v, {muted: true, loop: true, playsInline: true, preload: 'auto', src: `${mediaBase}${s.media}.webm`}); v.setAttribute('playsinline', ''); v.addEventListener('error', () => { s.wants = false; }); }
        if (s.clip.paused) s.clip.play().catch(() => {});
        if (s.clip.readyState >= 2 && s.clip.currentTime !== s.frame) {
          s.frame = s.clip.currentTime;
          if (!s.live) { s.live = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, s.live); sharpen(gl); }
          gl.bindTexture(gl.TEXTURE_2D, s.live); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, s.clip); gl.generateMipmap(gl.TEXTURE_2D);
        }
      } else if (s.clip && !s.clip.paused) s.clip.pause();
    });
  }
  const picture = i => { const s = screens[i]; return (s && ((s.wants && s.live) || s.tex)) || blank; };

  /** Un ou plusieurs téléphones : châssis, puis écrans et blocs soulevés. */
  function drawPhones(phones, common) {
    const body = programs.solid.use(common); gl.bindVertexArray(phone.vao);
    for (const q of phones) { body.set({uM: q.m}); gl.drawArrays(gl.TRIANGLES, 0, phone.count); }
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(quad.vao);
    const glass = programs.screen.use(common);
    for (const q of phones) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, picture(q.a)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, picture(q.b));
      const cuts = q.out > 0.001 ? q.cuts || screens[q.t < 0.5 ? q.a : q.b].cuts : [], lifts = cuts.map(c => q.out * c[5]), rects = new Float32Array(CUTS * 4), heights = new Float32Array(CUTS), corners = new Float32Array(CUTS);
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

  function begin(back) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, back); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  function finish(time, bloom) {
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.DEPTH_TEST); gl.bindTexture(gl.TEXTURE_2D, sceneTex); if (bloom) gl.generateMipmap(gl.TEXTURE_2D);
    programs.final.use({uScene: 0, uRes: [W, H], uOut: [canvas.width, canvas.height], uTime: time, uBloom: [bloom, glow], uCrisp: W < canvas.width ? 0.6 : 0.4, uBare: bare ? 1 : 0}); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
  const lightsOf = panels => ({uPanel: panels.flatMap(q => q[0]), uPanelU: panels.flatMap(q => q[1]), uPanelV: panels.flatMap(q => q[2]), uPanelC: panels.flatMap(q => q[3])});

  /**
   * Vitrine : le mur de jour, puis le téléphone, écran `screen`, tourné de `turn` radians.
   * `at` : centre du téléphone et hauteur, en part du dessin ; `sun` : couleurs du soleil, l'ancienne et la nouvelle, et leur relais.
   */
  function show({turn, tilt, roll = 0, lift = 0, screen, at, sun, time = 0}) {
    const [cx, cy, tall] = at, aspect = W / H, scale = tall * SIGHT / PHONE.tall, vp = mat.mul(mat.perspective(FOV, aspect, 1, 60, cx - 0.5, 0.5 - cy), mat.look(EYE, [0, 0, 0]));
    begin(1); gl.depthMask(false); gl.bindVertexArray(empty);
    programs.day.use({uTime: time, uAspect: aspect, uFlutes: sun.flutes, uOld: hue(sun.old), uNew: hue(sun.next), uPaper: PAPER, uFront: sun.front, uWay: sun.way, uLift: 1, uSun: [cx - tall * 0.045 / aspect, 1 - cy + tall * 0.04, tall * sun.size, 1], uCast: [cx * aspect + tall * 0.03, 1 - cy - tall * 0.07, tall * 0.30, tall * 0.52]});
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    drawPhones([{m: mat.pose(0, lift, 0, tilt, turn, roll, scale), a: screen, b: screen, t: 0, out: 0, lit: 1}], {uVP: vp, uEye: EYE, uRes: [W, H], uTime: time, uDark: 0, uTint: DAY, ...lightsOf(DAYLIGHT), uA: 0, uB: 1, uFade: 1});
    finish(time, 0);
  }

  /** Grande scène : état calculé par mise-en-scene.js et page.js. */
  function render(st) {
    const aspect = W / H, vp = mat.mul(mat.perspective(FOV, aspect, 1, 60, st.dx, st.dy), mat.look(EYE, [0, 0, 0])), tint = tintAt(st.month);
    const common = {uVP: vp, uEye: EYE, uRes: [W, H], uTime: st.time, uDark: st.dark * 0.5, uTint: tint, ...lightsOf(studio(st, tint)), uA: 0, uB: 1, uFade: 1};
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.bindFramebuffer(gl.FRAMEBUFFER, silk.target); gl.viewport(0, 0, silk.w, silk.h);
    programs.silk.use({uTime: st.time, uAspect: aspect, uSoie: st.soie}); gl.drawArrays(gl.TRIANGLES, 0, 3);
    begin(1); gl.depthMask(false); gl.bindTexture(gl.TEXTURE_2D, silk.tex);
    programs.wall.use({uSilk: 0, ...common, uEdges: st.slats.edges, uTops: st.slats.tops, uHot: st.slats.hot, uMerge: st.slats.merge, uBase: st.slats.base, uPal: PALETTE, uPx: ratio, uAspect: aspect, uFront: mix(-0.3, 1.3, st.front), uBack: BACK, uText: st.text, uCoin: st.coin, uHalo: st.halo, uLevel: st.level, uAstre: st.astre, uSoie: st.soie});
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);

    const float = Math.sin(st.time * 0.55) * 0.045, [x, y, z, rx, ry, rz, k] = st.pose, size = k * st.scale, wide = st.spread;
    const first = mat.pose(x, y + float, z, rx + st.lean[0], ry + st.lean[1], rz, size), phones = [{m: first, a: st.screen[0], b: st.screen[1], t: st.screen[2], out: st.out, lit: 1}];
    if (st.mark > 0.5) {
      // Fin : l'icône de l'appli se compose devant l'écran d'accueil, puis s'y pose. Son ombre se resserre à mesure.
      const near = 1 - st.assemble, go = st.launch || 0, h = 0.10 + near * 1.5 + Math.sin(st.time * 0.8) * 0.012, half = ICON.size * 100.5 * 2, box = [ICON.x - half, ICON.y - half, ICON.x + half, ICON.y + half, half * 0.45, Math.min(1, 0.2 + near * 0.8)];
      Object.assign(phones[0], {out: 1 - go, cuts: [box], bare: true, launch: go && {k: go, box}});
      const base = mat.mul(first, mat.pose((ICON.x - 201) / 201, (437 - ICON.y) / 201, FACE + h, near * 0.6 + st.lean[0] * 0.6, near * -1.1 + st.lean[1] * 0.6, near * 0.25, ICON.size * (1 + near * 0.5))), pr = programs.solid.use(common);
      const piece = (m, mesh, color, glow) => { pr.set({uM: m, uColor: color, uGlow: glow}); gl.bindVertexArray(mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, mesh.count); };
      // L'appli s'ouvre par-dessus l'icône, qui n'est alors plus dessinée.
      if (go < 0.09) piece(base, slab, [0.98, 0.98, 0.965], 0.62);
      if (go < 0.09) marks.forEach((m, i) => { const late = Math.min(1, Math.max(0, st.assemble * 1.9 - 0.3 - i * 0.28)), q = (1 - late) ** 3; piece(mat.mul(base, mat.pose(0, 0, 0.25 + q * 2.6, q * 0.5, q * (i - 1) * 0.7, q * 0.4)), m.mesh, rgb(m.color), 0.42); });
    }

    // Téléphones : le premier porte les blocs soulevés, les deux autres montrent l'équipe, la nuit.
    if (st.trio > 0.01) for (const s of [-1, 1]) phones.push({m: mat.pose(x + s * mix(0.4, wide, st.trio) * st.scale, y - 0.1 + s * 0.1 + Math.sin(st.time * 0.55 + s) * 0.04, z - mix(2.4, 1.7, st.trio), rx, s * -0.44 + st.lean[1], s * -0.05, size * 0.86), a: st.team, b: st.team, t: 0, out: 0, lit: mix(0.3, 1, st.received[s < 0 ? 0 : 1])});
    const shown = phones.filter((q, i) => i || Math.abs(y) < 5.8);
    if (shown.length) drawPhones(shown, common);
    if (shown.length && st.trio > 0.6 && st.send > 0) {
      const top = PHONE.tall / 2 * size, thread = programs.thread.use({...common, uColor: [0.78, 0.87, 1], uFade: Math.min(1, st.send * 3) * (st.trio - 0.6) * 2.5, uPx: ratio, uRise: 1.5 * st.scale});
      gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.bindVertexArray(empty);
      for (const s of [-1, 1]) { thread.set({uFrom: [x + s * 0.5 * st.scale, y + top + 0.05 + float, z], uTo: [x + s * wide * st.scale, y - 0.1 + top * 0.86 + 0.05, z - 1.7], uHead: st.heads[s < 0 ? 0 : 1]}); gl.drawArrays(gl.POINTS, 0, 400); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    finish(st.time, mix(0.22, 0.5, st.dark));
  }

  const api = {
    gl, render, show, resize, loadScreen, playScreen, dirty: true, wake() {},
    get size() { return {W: canvas.width, H: canvas.height, inner: [W, H], ratio}; }
  };
  return api;
}
