// Ширатылған 3D кино пленка (таза WebGL2, кітапханасыз). Кадрлары —
// видеолардың мұқабалары: бір canvas-атласқа салынып, лента бойымен жылжиды.

import { fmtCompact } from './tiktok';

const CELL_W = 170;
const COVER_H = 250;
const EDGE = 44; // перфорация жолағы
const STRIP_H = COVER_H + EDGE * 2;
const WIDTH = 1.22; // лентаның ені (әлем бірлігі)
const CAM_Z = 6.4;
const FOV = 0.66; // радиан
const STEPS = 260;
const SPEED = 0.16; // әлем бірлігі / секунд
const DUST = 130;

// Лентаның жолы: сол жақ төменнен келіп, бір рет ширатылып, оң жоғарыға кетеді.
// Алдыңғы бөліктері солдан оңға жүреді — жазулар айналық болмайды.
const PATH = [
  [-9.5, -1.6, 0.7], [-6.2, -1.4, 0.6], [-3.6, -1.1, 0.4], [-1.6, -0.75, 0.1], [0.2, -0.42, -0.3], [1.9, -0.25, -0.9],
  [2.7, 0.05, -1.9], [1.5, 0.3, -2.7], [-0.6, 0.4, -2.8], [-2.3, 0.45, -2.0], [-2.7, 0.5, -0.8],
  [-1.5, 0.55, 0.0], [0.4, 0.62, 0.15], [2.4, 0.8, 0.0], [4.6, 1.1, -0.2], [7.5, 1.7, -0.8],
];

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 uv; layout(location=3) in float t;
uniform mat4 m; uniform float scroll; uniform float time; out vec2 vUv; out vec3 vN; out vec3 vP; out float vT;
void main(){ vec3 q=p; q.y+=sin(t*9.0+time*0.7)*0.05; q.z+=cos(t*7.0+time*0.55)*0.06;
 vUv=vec2(uv.x-scroll,uv.y); vN=n; vP=q; vT=t; gl_Position=m*vec4(q,1.0); }`;
const FS = `#version 300 es
precision highp float; in vec2 vUv; in vec3 vN; in vec3 vP; in float vT; uniform sampler2D tex; uniform float hover; uniform float count; uniform float time; out vec4 o;
void main(){ vec4 c=texture(tex,vUv); if(c.a<0.08) discard; vec3 col=c.rgb/max(c.a,0.001);
 float l=dot(col,vec3(.3,.59,.11));
 vec3 teal=mix(vec3(.01,.10,.11),vec3(.62,1.0,.90),l);
 float back=gl_FrontFacing?0.0:1.0;
 col=mix(col,teal,mix(.26,.88,back));
 vec3 N=normalize(vN)*(gl_FrontFacing?1.0:-1.0); vec3 L=normalize(vec3(4.5,3.0,2.6)-vP);
 float d=max(dot(N,L),0.0); vec3 V=normalize(vec3(0.,0.,6.4)-vP);
 float spec=pow(max(dot(reflect(-L,N),V),0.0),18.0);
 col*=mix(.86+.5*d,.34+.3*d,back);
 col+=vec3(.37,.92,.83)*spec*.45;
 float shine=smoothstep(.02,0.,abs(fract(vT*1.0-time*.06)-.5)-.005); col+=vec3(.37,.92,.83)*shine*.16;
 float edge=smoothstep(.028,0.,min(vUv.y,1.0-vUv.y)); col+=vec3(.37,.92,.83)*edge*.5;
 float id=floor(mod(vUv.x,1.0)*count+.0001); if(hover>=0.0&&abs(id-hover)<.5&&back<.5) col*=1.28;
 float depth=smoothstep(-3.4,.6,vP.z); col=mix(col*vec3(.45,.72,.70),col,depth);
 float a=c.a*smoothstep(0.0,.16,vT)*smoothstep(1.0,.93,vT); o=vec4(col*a,a); }`;
const DVS = `#version 300 es
layout(location=0) in vec4 d; uniform mat4 m; uniform float time; uniform float px; out float vA;
void main(){ float s=d.w; vec3 q=d.xyz; q.x=mod(q.x-time*(.05+.09*s)+7.0,14.0)-7.0; q.y=mod(q.y+time*(.02+.04*s)+2.6,5.2)-2.6; q.x+=sin(time*.6+s*40.)*.12;
 gl_Position=m*vec4(q,1.0); gl_PointSize=px*(2.0+7.0*s*s); vA=(.25+.75*pow(.5+.5*sin(time*(1.2+2.*s)+s*60.),3.0)); }`;
const DFS = `#version 300 es
precision mediump float; in float vA; out vec4 o;
void main(){ vec2 c=gl_PointCoord-.5; float r=length(c); float star=max(0.,1.-abs(c.x)*9.)*max(0.,1.-abs(c.y)*2.2)+max(0.,1.-abs(c.y)*9.)*max(0.,1.-abs(c.x)*2.2);
 float g=(smoothstep(.5,0.,r)*.35+star*.5)*vA; o=vec4(vec3(.62,1.,.9)*g,0.0); }`;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

function catmull(pts, u) {
  const f = u * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const t = f - i;
  const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
}

// Лента қимасы: әр қадамда орта нүкте, көлденең бағыт, нормаль, ұзындық
export function buildRibbon(steps = STEPS) {
  const out = [];
  let len = 0;
  let prev = null;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const p = catmull(PATH, t);
    const tan = norm(sub(catmull(PATH, Math.min(1, t + 0.002)), catmull(PATH, Math.max(0, t - 0.002))));
    const up0 = norm([0.16, 1, 0.2]);
    const dot = up0[0] * tan[0] + up0[1] * tan[1] + up0[2] * tan[2];
    const up = norm(up0.map((x, k) => x - dot * tan[k]));
    if (prev) len += Math.hypot(...sub(p, prev));
    prev = p;
    out.push({ t, p, up, n: cross(tan, up), len });
  }
  return out;
}

function matrix(aspect, shift, rx, ry) {
  const f = 1 / Math.tan(FOV / 2);
  const near = 0.1; const far = 40;
  const [cx, sx, cy, sy] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry)];
  // Көрініс: айналдыру → жылжыту → перспектива (бағана бойынша)
  const r = [cy, sx * sy, -cx * sy, 0, 0, cx, sx, 0, sy, -sx * cy, cx * cy, 0, shift, -0.28, -CAM_Z, 1];
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) for (let k = 0; k < 4; k += 1) {
    let s = 0;
    for (let j = 0; j < 4; j += 1) s += p[j * 4 + k] * r[c * 4 + j];
    m[c * 4 + k] = s;
  }
  return m;
}

function project(m, p) {
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w];
}

function program(gl, vs, fs) {
  const pr = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
    gl.attachShader(pr, sh);
  });
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
  return pr;
}

function drawCell(ctx, i, item, img) {
  const x = i * CELL_W;
  ctx.clearRect(x, 0, CELL_W, STRIP_H);
  ctx.fillStyle = 'rgba(6,20,23,.97)';
  ctx.fillRect(x, 0, CELL_W, STRIP_H);
  ctx.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 5; k += 1) {
    [13, STRIP_H - 13 - 18].forEach((y) => { ctx.beginPath(); ctx.roundRect(x + 7 + k * (CELL_W / 5), y, 20, 18, 5); ctx.fill(); });
  }
  ctx.globalCompositeOperation = 'source-over';
  const [cx, cy, cw, ch] = [x + 6, EDGE, CELL_W - 12, COVER_H];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 9); ctx.clip();
  const bg = ctx.createLinearGradient(cx, cy, cx, cy + ch);
  bg.addColorStop(0, '#1b6e7e'); bg.addColorStop(1, '#0d3b45');
  ctx.fillStyle = bg; ctx.fillRect(cx, cy, cw, ch);
  if (img) {
    const s = Math.max(cw / img.width, ch / img.height);
    ctx.drawImage(img, cx + (cw - img.width * s) / 2, cy + (ch - img.height * s) / 2, img.width * s, img.height * s);
  }
  const g = ctx.createLinearGradient(0, cy + ch * 0.55, 0, cy + ch);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.82)');
  ctx.fillStyle = g; ctx.fillRect(cx, cy, cw, ch);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.font = "500 17px 'JUZ40', sans-serif";
  ctx.fillText(String(item.department || ''), cx + 10, cy + ch - 42, cw - 20);
  ctx.fillStyle = '#fff'; ctx.font = "700 30px 'JUZ40', sans-serif";
  ctx.fillText(fmtCompact(item.views), cx + 10, cy + ch - 12, cw - 20);
}

// Пленканы іске қосады; тоқтататын функция қайтарады.
export function startFilm(canvas, given, { onFail } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) throw new Error('webgl2');
  const items = [...given];
  const base = given.length;
  while (items.length < 8) items.push(given[items.length % base]);
  const N = items.length;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const host = canvas.closest('.tt-hero, .rp-hero') || canvas;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const atlas = document.createElement('canvas');
  atlas.width = N * CELL_W; atlas.height = STRIP_H;
  if (atlas.width > maxTex) throw new Error('texture');
  const actx = atlas.getContext('2d');
  const imgs = [];
  let dirty = true;
  let alive = true;
  let raf = 0;
  const paint = (i) => { drawCell(actx, i, items[i], imgs[i]); dirty = true; if (still && alive) requestAnimationFrame(frame); };
  items.forEach((it, i) => {
    paint(i);
    if (!it.cover) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => { if (alive) { imgs[i] = im; paint(i); } };
    im.src = it.cover;
  });
  document.fonts?.load("700 30px 'JUZ40'", 'Қ1').then(() => alive && items.forEach((_, i) => paint(i))).catch(() => {});

  const ribbon = buildRibbon();
  const unit = (CELL_W / STRIP_H) * WIDTH; // бір кадрдың ұзындығы
  const verts = [];
  ribbon.forEach((s) => [-1, 1].forEach((k) => {
    verts.push(...s.p.map((x, j) => x + s.up[j] * k * (WIDTH / 2)), ...s.n, s.len / (unit * N), k < 0 ? 1 : 0, s.t);
  }));
  const film = program(gl, VS, FS);
  const dust = program(gl, DVS, DFS);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]].forEach(([loc, size, off]) => {
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, off);
  });
  const dvao = gl.createVertexArray();
  gl.bindVertexArray(dvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: DUST }, () => [rnd() * 14 - 7, rnd() * 5.2 - 2.6, rnd() * 2.5 - 1, rnd()]).flat()), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  gl.frontFace(gl.CW); // лента жолағының үшбұрыштары сағат тілімен
  const loc = (pr, n) => gl.getUniformLocation(pr, n);
  const U = { m: loc(film, 'm'), scroll: loc(film, 'scroll'), time: loc(film, 'time'), hover: loc(film, 'hover'), count: loc(film, 'count') };
  const D = { m: loc(dust, 'm'), time: loc(dust, 'time'), px: loc(dust, 'px') };

  let visible = true;
  let hover = -1;
  const aim = { x: 0, y: 0 };
  const cur = { x: 0, y: 0 };
  let time = 0;
  let scroll = 0;
  let last = 0;
  let mat = null;

  function frame(now) {
    cancelAnimationFrame(raf);
    if (!alive) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!still) {
      time += dt;
      scroll += dt * (hover >= 0 ? SPEED * 0.15 : SPEED) / (unit * N);
      cur.x += (aim.x - cur.x) * 0.05; cur.y += (aim.y - cur.y) * 0.05;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (dirty) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
        gl.generateMipmap(gl.TEXTURE_2D);
      } catch { alive = false; onFail?.(); return; }
      dirty = false;
    }
    const aspect = w / h;
    const half = Math.tan(FOV / 2) * CAM_Z * aspect; // көріністің жарты ені
    mat = matrix(aspect, Math.max(0.2, Math.min(half - 3.1, half * 0.42)), cur.y * 0.05, cur.x * 0.08);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(film); gl.bindVertexArray(vao);
    gl.uniformMatrix4fv(U.m, false, mat); gl.uniform1f(U.scroll, scroll % 1); gl.uniform1f(U.time, time);
    gl.uniform1f(U.hover, hover); gl.uniform1f(U.count, N);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, ribbon.length * 2);
    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(dust); gl.bindVertexArray(dvao);
    gl.uniformMatrix4fv(D.m, false, mat); gl.uniform1f(D.time, time); gl.uniform1f(D.px, dpr);
    gl.drawArrays(gl.POINTS, 0, DUST);
    if (!still && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const wake = () => { last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };

  // Тінтуір астындағы кадр: лентаның алдыңғы бетіндегі ең жақын бөлік
  const pick = (e) => {
    if (!mat || e.target.closest('a,button,input,select,textarea')) return -1;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = 1 - ((e.clientY - r.top) / r.height) * 2;
    let best = -1; let bestW = Infinity;
    for (let i = 8; i < ribbon.length - 1; i += 1) {
      const q = [[i, -1], [i + 1, -1], [i + 1, 1], [i, 1]].map(([j, k]) => project(mat, ribbon[j].p.map((v, a) => v + ribbon[j].up[a] * k * (WIDTH / 2))));
      let pos = 0; let neg = 0;
      for (let k = 0; k < 4; k += 1) {
        const [a, b] = [q[k], q[(k + 1) % 4]];
        if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0) pos += 1; else neg += 1;
      }
      if ((pos === 4 || neg === 4) && q[0][2] < bestW && q[0][2] > 0.1) {
        bestW = q[0][2];
        const u = (((ribbon[i].len / (unit * N) - scroll) % 1) + 1) % 1;
        best = pos === 4 ? Math.min(N - 1, Math.floor(u * N)) : -1;
      }
    }
    return best;
  };
  const move = (e) => {
    const r = canvas.getBoundingClientRect();
    aim.x = ((e.clientX - r.left) / r.width) * 2 - 1; aim.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    hover = pick(e);
    host.style.cursor = hover >= 0 ? 'pointer' : '';
    if (still) wake();
  };
  const leave = () => { hover = -1; aim.x = 0; aim.y = 0; host.style.cursor = ''; };
  const click = (e) => {
    const i = pick(e);
    if (i >= 0 && items[i].url) window.open(items[i].url, '_blank', 'noopener');
  };
  const lost = (e) => { e.preventDefault(); if (alive) { alive = false; onFail?.(); } };
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) wake(); });
  io.observe(canvas);
  const ro = new ResizeObserver(() => wake());
  ro.observe(canvas);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('click', click);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', lost);
  wake();

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    io.disconnect(); ro.disconnect();
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerleave', leave);
    host.removeEventListener('click', click);
    document.removeEventListener('visibilitychange', wake);
    canvas.removeEventListener('webglcontextlost', lost);
    host.style.cursor = '';
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteProgram(film); gl.deleteProgram(dust);
  };
}
