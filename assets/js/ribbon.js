/* VYRA — 3D text ribbon that orbits the hero subject (raw WebGL2).
   The far half of the loop is hidden behind the subject using her cutout's
   alpha as a screen-space mask, so the ribbon truly wraps around her. */

const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec2 aUv;
uniform mat4 uProj, uView; uniform vec2 uOffset;
out vec2 vUv; out vec3 vN; out vec3 vP;
void main(){
  vec4 p = uView * vec4(aPos, 1.0);
  vP = p.xyz; vN = mat3(uView) * aNor; vUv = aUv;
  vec4 c = uProj * p; c.xy += uOffset * c.w; gl_Position = c;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vN; in vec3 vP; out vec4 o;
uniform sampler2D uText; uniform sampler2D uMask;
uniform vec4 uRect; uniform float uTime, uCZ, uAlpha, uReveal;
void main(){
  if (vUv.x / 3.0 > uReveal) discard;
  if (vP.z < uCZ) {
    vec2 m = (gl_FragCoord.xy - uRect.xy) / uRect.zw; m.y = 1.0 - m.y;
    if (m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) { if (texture(uMask, m).a > 0.35) discard; }
  }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 L = normalize(vec3(-0.45, 0.75, 0.9));
  vec3 V = normalize(-vP);
  float d = max(dot(n, L), 0.0);
  float s = pow(max(dot(n, normalize(L + V)), 0.0), 48.0);
  vec3 a = vec3(1.0, 0.24, 0.06), b = vec3(1.0, 0.56, 0.24);
  vec3 col = mix(a, b, clamp(vUv.y * 0.55 + d * 0.45, 0.0, 1.0)) * (0.62 + 0.5 * d) + s * 0.6;
  col += pow(1.0 - max(dot(n, V), 0.0), 3.0) * vec3(1.0, 0.62, 0.36) * 0.22;
  if (gl_FrontFacing) {
    float t = texture(uText, vec2(-vUv.x + uTime * 0.035, vUv.y)).a;
    col = mix(col, vec3(1.0), t * 0.97);
  } else col *= 0.6;
  float e = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
  col *= 0.8 + 0.2 * e;
  o = vec4(col * uAlpha, uAlpha);
}`;

function mat4Persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s;
  }
  return o;
}
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const trans = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const scale = s => new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);

function buildRibbon(segs = 520) {
  const turns = 1.32, R = 1.0, depth = 0.78, rise = 0.5, width = 0.17;
  const pts = [], pos = [], nor = [], uv = [];
  const P = s => {
    const th = -0.6 + s * turns * Math.PI * 2;
    return [R * Math.cos(th) * (1 + 0.06 * Math.sin(th * 2)), (s - 0.5) * rise + 0.09 * Math.sin(th * 2.0 + 0.6), R * depth * Math.sin(th)];
  };
  for (let i = 0; i <= segs; i++) pts.push(P(i / segs));
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(segs, i + 1)];
    const T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let up = [0, 1, 0.12];
    const d = up[0] * T[0] + up[1] * T[1] + up[2] * T[2];
    let B = norm([up[0] - d * T[0], up[1] - d * T[1], up[2] - d * T[2]]);
    // gentle twist along the length
    const tw = 0.42 * Math.sin(s * Math.PI * 2.2 + 0.4);
    const N0 = cross(T, B);
    B = norm(B.map((v, k) => v * Math.cos(tw) + N0[k] * Math.sin(tw)));
    const N = norm(cross(T, B));
    const c = pts[i];
    for (const side of [-1, 1]) {
      pos.push(c[0] + B[0] * width * 0.5 * side, c[1] + B[1] * width * 0.5 * side, c[2] + B[2] * width * 0.5 * side);
      nor.push(...N);
      uv.push(s * 3.0, side < 0 ? 1 : 0);
    }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), count: (segs + 1) * 2 };
}

function textTexture() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.font = '600 58px "Inter Tight", "Inter", sans-serif';
  x.textBaseline = 'middle';
  const words = ['Strategy', 'Design', 'Digital', 'Growth', 'Immersive', 'Worlds'];
  let px = 30;
  const gap = (2048 - words.reduce((a, w) => a + x.measureText(w).width, 0) - 30) / words.length;
  for (const w of words) {
    x.fillText(w, px, 66);
    px += x.measureText(w).width;
    x.beginPath(); x.arc(px + gap / 2, 64, 6, 0, Math.PI * 2); x.fill();
    px += gap;
  }
  return c;
}

export function initRibbon(canvas, figure, maskImg) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  gl.useProgram(prog);
  const geo = buildRibbon();
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const attr = (name, data, size) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  attr('aPos', geo.pos, 3); attr('aNor', geo.nor, 3); attr('aUv', geo.uv, 2);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { proj: U('uProj'), view: U('uView'), off: U('uOffset'), text: U('uText'), mask: U('uMask'), rect: U('uRect'), time: U('uTime'), cz: U('uCZ'), alpha: U('uAlpha'), reveal: U('uReveal') };

  const tex = (src, repeat) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const textTex = tex(textTexture(), true);
  const maskTex = tex(maskImg, false);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textTex); gl.uniform1i(u.text, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maskTex); gl.uniform1i(u.mask, 1);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const state = { alpha: 0, reveal: 0, mx: 0, my: 0, scroll: 0, center: [0.52, 0.33], radius: 0.29 };
  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
    canvas.width = W; canvas.height = H;
    gl.viewport(0, 0, W, H);
  }
  resize();

  function render(time) {
    if (state.alpha <= 0.001) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const cr = canvas.getBoundingClientRect(), fr = figure.getBoundingClientRect();
    const fov = 0.52, dist = 5;
    const proj = mat4Persp(fov, W / H, 0.1, 50);
    const unitsPerPx = (2 * dist * Math.tan(fov / 2)) / cr.height;
    const s = (fr.width * state.radius) * unitsPerPx;
    let view = trans(0, 0, -dist);
    view = mul(view, rotZ(-0.2 + state.mx * 0.05));
    view = mul(view, rotX(0.2 + state.my * 0.1 + state.scroll * 0.4));
    view = mul(view, rotY(time * 0.16 + state.mx * 0.35));
    view = mul(view, scale(s));
    // screen position of the orbit centre
    const cx = fr.left + fr.width * state.center[0] - cr.left, cy = fr.top + fr.height * state.center[1] - cr.top;
    const ox = (cx / cr.width) * 2 - 1, oy = 1 - (cy / cr.height) * 2;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(u.proj, false, proj);
    gl.uniformMatrix4fv(u.view, false, view);
    gl.uniform2f(u.off, ox, oy);
    gl.uniform4f(u.rect, (fr.left - cr.left) * dpr, (cr.bottom - fr.bottom) * dpr, fr.width * dpr, fr.height * dpr);
    gl.uniform1f(u.time, time);
    gl.uniform1f(u.cz, -dist);
    gl.uniform1f(u.alpha, state.alpha);
    gl.uniform1f(u.reveal, state.reveal);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, geo.count);
  }
  return { render, resize, state };
}
