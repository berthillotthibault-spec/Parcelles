// Rendu WebGL2 du studio : mur de verre, téléphone, blocs d'interface, marque. Aucune bibliothèque.
import {mat, program, texture, vertexArray} from './gl.js';
import {MARK, LIGHT} from './annee.js';
import {PHONE, buildPhone, buildTile, buildQuad} from './modeles.js';
import {SCREENS, mix} from './mise-en-scene.js';
import * as S from './nuanceurs.js';

const FOV = 28 * Math.PI / 180, EYE = [0, 0, 12];
const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIGHTS = LIGHT.map(month => month.map(rgb)), PALETTE = new Float32Array(LIGHTS.flat(2));

/** Couleur de lumière au mois m (fraction comprise), en valeurs linéaires. */
export const tintAt = m => { const i = Math.min(11, Math.floor(m)), j = Math.min(11, i + 1), f = m - i; return [0, 1, 2].flatMap(k => [0, 1, 2].map(c => mix(linear(LIGHTS[i][k][c]), linear(LIGHTS[j][k][c]), f))); };

export async function createScene(canvas, {maxRatio = 2, mediaBase = './media/'} = {}) {
  const gl = canvas.getContext('webgl2', {antialias: false, alpha: false, powerPreference: 'high-performance'});
  if (!gl) throw new Error('WebGL2 absent');
  const programs = {
    wall: program(gl, S.FULL_VS, S.WALL_FS), solid: program(gl, S.SOLID_VS, S.SOLID_FS), screen: program(gl, S.SCREEN_VS, S.SCREEN_FS),
    thread: program(gl, S.THREAD_VS, S.THREAD_FS), final: program(gl, S.FULL_VS, S.FINAL_FS)
  };
  await new Promise(resolve => { requestAnimationFrame(resolve); });
  // Un nuanceur refusé par la carte graphique doit échouer ici, avant la première image : la page simple prend alors le relais.
  for (const p of Object.values(programs)) p.ready();
  const solid = data => vertexArray(gl, data, [[0, 3], [1, 3], [2, 4]]), phone = solid(buildPhone()), quad = vertexArray(gl, buildQuad(), [[0, 2]]), empty = gl.createVertexArray();
  const markPoly = MARK.map(m => m.poly.map(([x, y]) => [(x - 262) / 128, (261 - y) / 128])), marks = MARK.map((m, i) => ({...m, mesh: solid(buildTile(markPoly[i], {gap: 0, radius: 0.06, deep: 0.34, bevel: 0.055}))}));

  const msaa = gl.createFramebuffer(), colorRb = gl.createRenderbuffer(), depthRb = gl.createRenderbuffer(), resolve = gl.createFramebuffer(), samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  let sceneTex = null, W = 0, H = 0, ratio = 1;
  function resize(cssW, cssH, dpr) {
    ratio = Math.min(dpr, maxRatio);
    const w = Math.max(2, Math.round(cssW * ratio)), h = Math.max(2, Math.round(cssH * ratio));
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, W, H);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    if (sceneTex) gl.deleteTexture(sceneTex);
    sceneTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W, H))) + 1, gl.RGBA8, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolve); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
  }

  // Écrans : image fixe d'abord ; la vidéo la remplace dès qu'elle joue.
  const blank = texture(gl, {data: new Uint8Array([240, 241, 244, 255]), w: 1, h: 1}), screens = SCREENS.map(s => ({...s, tex: null, clip: null, wants: !!s.video, frame: -1}));
  const setup = t => { gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [['MIN_FILTER', 'LINEAR_MIPMAP_LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl[v]); };
  function loadScreen(i) {
    const s = screens[i];
    if (!s || s.asked) return;
    s.asked = true;
    const img = new Image(); img.decoding = 'async';
    img.onload = () => { s.tex = texture(gl, {source: img, mips: true}); api.dirty = true; };
    img.src = `${mediaBase}${s.media}.jpg`;
  }
  function playScreen(active, moving) {
    screens.forEach((s, i) => {
      if (!s.wants) return;
      if (i === active && moving) {
        if (!s.clip) { const v = s.clip = document.createElement('video'); Object.assign(v, {muted: true, loop: true, playsInline: true, preload: 'auto', src: `${mediaBase}${s.media}.webm`}); v.setAttribute('playsinline', ''); v.addEventListener('error', () => { s.wants = false; }); }
        if (s.clip.paused) s.clip.play().catch(() => {});
        if (s.clip.readyState >= 2 && s.clip.currentTime !== s.frame) {
          s.frame = s.clip.currentTime;
          if (!s.live) { s.live = gl.createTexture(); setup(s.live); }
          gl.bindTexture(gl.TEXTURE_2D, s.live); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, s.clip); gl.generateMipmap(gl.TEXTURE_2D);
        }
      } else if (s.clip && !s.clip.paused) s.clip.pause();
    });
  }
  const picture = i => { const s = screens[i]; return (s && ((s.wants && s.live) || s.tex)) || blank; };

  function render(st) {
    const aspect = W / H, vp = mat.mul(mat.perspective(FOV, aspect, 1, 60, st.dx, st.dy), mat.look(EYE, [0, 0, 0])), tint = tintAt(st.month), [, mid, high] = [0, 1, 2].map(k => tint.slice(k * 3, k * 3 + 3));
    const warm = high.map(v => mix(1, v, 0.4)), rim = mid.map((v, k) => mix(mix(v, high[k], 0.6), 0.75, 0.5)), power = mix(1, 0.34, st.dark), sweep = mix(-9, 9, st.front);
    // Boîtes à lumière du studio ; la dernière est le front qui balaie l'objet quand une étape arrive.
    const panels = [
      [[-5.6, 4.4, 6.5], [2.1, 0, 1.5], [0, 2.3, -0.9], warm.map(v => v * 3.1 * power)], [[6.2, 0.4, -1.6], [0.18, 0, 0.42], [0, 4.6, 0], warm.map(v => v * 8 * mix(1, 0.6, st.dark))],
      [[0.5, 7.4, 1.5], [3.6, 0, 0], [0, 0, 1.3], warm.map(v => v * 2.2 * power)], [[-6, -0.5, -3], [0.2, 0, -0.5], [0, 4.4, 0], rim.map(v => v * 6)], [[sweep, 0.5, 7], [0.32, 0, 0], [0.5, 5.5, 0], high.map(v => v * 7 * (st.front > 0.001 && st.front < 0.999 ? 1 : 0))]
    ];
    const markM = mat.pose(0, 0, 0, 0.1 + st.lean[0], -0.34 + st.lean[1] + (1 - st.assemble) * 0.9, 0, st.markScale);
    const common = {
      uVP: vp, uEye: EYE, uRes: [W, H], uTime: st.time, uDark: st.dark * 0.5, uTint: tint, uPanel: panels.flatMap(q => q[0]), uPanelU: panels.flatMap(q => q[1]), uPanelV: panels.flatMap(q => q[2]), uPanelC: panels.flatMap(q => q[3]), uA: 0, uB: 1, uFade: 1
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false); gl.bindVertexArray(empty);
    programs.wall.use({...common, uEdges: st.slats.edges, uTops: st.slats.tops, uHot: st.slats.hot, uMerge: st.slats.merge, uBase: st.slats.base, uPal: PALETTE, uPx: ratio, uAspect: aspect, uFront: mix(-0.3, 1.3, st.front), uBack: st.back.map(linear), uText: st.text, uHalo: st.halo, uLevel: st.level});
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    if (st.mark > 0.01) {
      // Les trois parcelles du logo montent d'en bas et s'assemblent.
      const pr = programs.solid.use(common), k = 1 - st.assemble;
      marks.forEach((m, i) => { const d = [[-1.5, -2.6, 1.2], [1.7, -3, -1], [0, -3.6, 1.4]][i]; pr.set({uM: mat.mul(markM, mat.pose(d[0] * k, d[1] * k, d[2] * k - 0.17, k * (i - 1) * 1.2, k * (1.4 - i), k * 0.4)), uColor: rgb(m.color), uGlow: 0.5}); gl.bindVertexArray(m.mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, m.mesh.count); });
    }

    // Téléphones : le premier porte les blocs détachés, les deux autres montrent l'équipe, la nuit.
    const float = Math.sin(st.time * 0.55) * 0.045, [x, y, z, rx, ry, rz, k] = st.pose, main = mat.pose(x, y + float, z, rx + st.lean[0], ry + st.lean[1], rz, k * st.scale);
    const phones = [{m: main, a: st.screen[0], b: st.screen[1], t: st.screen[2], out: st.out, lit: 1}];
    if (st.trio > 0.01) for (const s of [-1, 1]) phones.push({m: mat.pose(x + s * mix(0.4, 2.02, st.trio) * st.scale, y - 0.1 + Math.sin(st.time * 0.55 + s) * 0.04, z - mix(2.4, 1.7, st.trio), rx, s * -0.44 + st.lean[1], 0, k * st.scale * 0.86), a: 5, b: 5, t: 0, out: 0, lit: mix(0.1, 1, st.received[s < 0 ? 0 : 1])});
    const shown = phones.filter((q, i) => i || Math.abs(y) < 5.6);
    if (shown.length) {
      const pr = programs.solid.use(common); gl.bindVertexArray(phone.vao);
      for (const q of shown) { pr.set({uM: q.m}); gl.drawArrays(gl.TRIANGLES, 0, phone.count); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(quad.vao);
      const sp = programs.screen.use(common), face = PHONE.deep / 2 + 0.0055;
      for (const q of shown) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, picture(q.a)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, picture(q.b));
        const cuts = q.out > 0.001 ? screens[q.t < 0.5 ? q.a : q.b].cuts : [], lifts = cuts.map(c => q.out * c[5]);
        const rects = new Float32Array(40), heights = new Float32Array(10), corners = new Float32Array(10); cuts.forEach((c, i) => { rects.set(c.slice(0, 4), i * 4); heights[i] = lifts[i]; corners[i] = c[4]; });
        sp.set({uM: q.m, uMix: q.t, uLit: q.lit, uCard: 0, uRect: [0, 0, 600, 1300], uRound: 84, uZ: face, uCuts: rects, uLift: heights, uCorner: corners}); gl.drawArrays(gl.TRIANGLES, 0, 6);
        [...cuts.keys()].sort((a, b) => lifts[a] - lifts[b]).forEach(i => { sp.set({uCard: 1, uRect: cuts[i].slice(0, 4), uRound: cuts[i][4], uZ: face + 0.004 + lifts[i] * 0.62}); gl.drawArrays(gl.TRIANGLES, 0, 6); });
      }
      gl.activeTexture(gl.TEXTURE0);
      if (st.trio > 0.6 && st.send > 0) {
        gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.bindVertexArray(empty); const th = programs.thread.use({...common, uColor: [0.78, 0.87, 1], uFade: Math.min(1, st.send * 3) * (st.trio - 0.6) * 2.5, uPx: ratio, uRise: 1.5 * st.scale}), top = PHONE.tall / 2 * k * st.scale;
        for (const s of [-1, 1]) { th.set({uFrom: [x + s * 0.5 * st.scale, y + top + 0.05 + float, z], uTo: [x + s * 2.02 * st.scale, y - 0.1 + top * 0.86 + 0.05, z - 1.7], uHead: st.heads[s < 0 ? 0 : 1]}); gl.drawArrays(gl.POINTS, 0, 400); }
        gl.depthMask(true);
      }
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.generateMipmap(gl.TEXTURE_2D);
    programs.final.use({uScene: 0, uRes: [W, H], uTime: st.time, uBloom: mix(0.22, 0.5, st.dark)}); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }

  const api = {
    gl, render, resize, loadScreen, playScreen, dirty: true,
    get size() { return {W, H, ratio}; }
  };
  return api;
}
