// Petit socle WebGL2 et calcul matriciel : rien d'autre que ce dont la scène a besoin.
export const mat = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  /** Perspective avec décentrement (dx, dy en part d'écran) : le sujet se place à gauche ou à droite sans tourner la caméra. */
  perspective(fovY, aspect, near, far, dx = 0, dy = 0) {
    const f = 1 / Math.tan(fovY / 2), o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[8] = -dx * 2; o[9] = -dy * 2; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far);
    return o;
  },
  ortho(r, near, far) { const o = new Float32Array(16); o[0] = 1 / r; o[5] = 1 / r; o[10] = 2 / (near - far); o[14] = (far + near) / (near - far); o[15] = 1; return o; },
  look(eye, to, up = [0, 1, 0]) {
    const z = norm(sub(eye, to)), x = norm(cross(up, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
  },
  /** Position, rotations (x puis y puis z, l'objet tourne d'abord sur z), taille. */
  pose(x, y, z, rx = 0, ry = 0, rz = 0, k = 1) {
    const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
    return new Float32Array([(c * e + d * b * f) * k, a * f * k, (-d * e + c * b * f) * k, 0, (-c * f + d * b * e) * k, a * e * k, (d * f + c * b * e) * k, 0, d * a * k, -b * k, c * a * k, 0, x, y, z, 1]);
  },
  invert(m) {
    const [a, b, c, d, e, f, g, h, i, j, k, l, n, o, p, q] = m;
    const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g;
    const G = i * o - j * n, H = i * p - k * n, I = i * q - l * n, J = j * p - k * o, K = j * q - l * o, L = k * q - l * p, det = A * L - B * K + C * J + D * I - E * H + F * G;
    return new Float32Array([f * L - g * K + h * J, c * K - b * L - d * J, o * F - p * E + q * D, k * E - j * F - l * D, g * I - e * L - h * H, a * L - c * I + d * H, p * C - n * F - q * B, i * F - k * C + l * B,
      e * K - f * I + h * G, b * I - a * K - d * G, n * E - o * C + q * A, j * C - i * E - l * A, f * H - e * J - g * G, a * J - b * H + c * G, o * B - n * D - p * A, i * D - j * B + k * A].map(v => v / det));
  },
  point(m, [x, y, z]) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w]; }
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

/** Programme avec réglage des variables uniformes par leur nom ; une variable absente du nuanceur est ignorée. */
export function program(gl, vertex, fragment, defines = '') {
  const make = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, `#version 300 es\n${defines}\n${source}`); gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram(), vs = make(gl.VERTEX_SHADER, vertex), fs = make(gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(p, vs); gl.attachShader(p, fs);
  gl.linkProgram(p);
  let table = null;
  const ready = () => {
    if (table) return;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Nuanceur : ${gl.getShaderInfoLog(vs) || ''}${gl.getShaderInfoLog(fs) || ''}${gl.getProgramInfoLog(p) || ''}`);
    table = new Map();
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i); table.set(u.name.replace('[0]', ''), {at: gl.getUniformLocation(p, u.name), type: u.type}); }
  };
  const set = values => {
    for (const name in values) {
      const u = table.get(name), v = values[name];
      if (!u || v === undefined) continue;
      switch (u.type) {
        case gl.FLOAT: if (typeof v === 'number') gl.uniform1f(u.at, v); else gl.uniform1fv(u.at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.at, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.at, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.at, false, v); break;
        default: gl.uniform1i(u.at, v);
      }
    }
  };
  const later = gl.getExtension('KHR_parallel_shader_compile');
  return {
    use(values) { ready(); gl.useProgram(p); if (values) set(values); return this; }, set, ready,
    /** Compilation finie ? Le demander ainsi ne bloque pas la page, contrairement à `ready`. */
    done: () => !later || gl.isContextLost() || gl.getProgramParameter(p, later.COMPLETION_STATUS_KHR)
  };
}

/** Tableau de sommets : attributs [emplacement, taille] entrelacés, puis attributs par instance. */
export function vertexArray(gl, data, layout, instance = null) {
  const vao = gl.createVertexArray(), bind = (array, parts, divisor) => {
    const buffer = gl.createBuffer(), stride = parts.reduce((n, [, size]) => n + size, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
    let offset = 0;
    for (const [at, size] of parts) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4); gl.vertexAttribDivisor(at, divisor); offset += size; }
    return {buffer, count: array.length / stride};
  };
  gl.bindVertexArray(vao);
  const mesh = bind(data, layout, 0), inst = instance ? bind(instance.data, instance.layout, 1) : null;
  gl.bindVertexArray(null);
  return {vao, count: mesh.count, instances: inst ? inst.count : 0, buffer: mesh.buffer};
}

/** Réglages d'une image vue de biais : mips et filtrage anisotrope, pour des textes nets. */
export function sharpen(gl) {
  for (const [k, v] of [['MIN_FILTER', 'LINEAR_MIPMAP_LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl[v]);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
}

export function texture(gl, {source = null, data = null, w = 0, h = 0, mips = false}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  sharpen(gl);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D); else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return t;
}
