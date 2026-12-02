// Айдың жеңімпазы — видео (MP4, 1080×1920, 9 секунд). Әр кадр тек уақыттан (t)
// есептеледі, сондықтан алдын ала көрініс пен жазылған файл бірдей шығады.
//   0–2.5 с  сәуле астында ұшқындар жиналып, алып «Z» сызылады
//   2.6 с    жарқыл: Z артқа кетіп, фонға айналады
//   3 с →    кубок, жеңімпаз аты, ұпай, сөздер, айдың хиті — соңына дейін тұрады

import api from '../services/api';
import { IMG_W as W, IMG_H as H, FOUR, font, spaced, fit, wrap, roundRect, trophy, compact, labelOf, blurbOf, loadBrand, loadImage } from './rankingImage';
import beamUrl from '../assets/hero/beam.mp4';
import beamPoster from '../assets/hero/beam.jpg';

export const DURATION = 9;
export const FPS = 30;
const BURST = 2.6;
const CX = W / 2;
const X = 80;
const CW = W - X * 2;
const MINT = '#86e9d5';
const GOLD = '#ffd873';

const clamp = (x) => Math.min(1, Math.max(0, x));
const prog = (t, from, dur) => clamp((t - from) / dur);
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const back = (p) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;
const lerp = (a, b, p) => a + (b - a) * p;

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ───────────── дайындық ───────────── */

// Higgsfield сәулесінің кадрлары: видеоны алға-артқа жүргізсе, тігісі білінбейді
async function loadBeam() {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = beamUrl;
  const wait = (ev) => new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('timeout')), 6000);
    v.addEventListener(ev, () => { clearTimeout(timer); ok(); }, { once: true });
    v.addEventListener('error', () => { clearTimeout(timer); no(new Error('beam')); }, { once: true });
  });
  const frames = [];
  try {
    const ready = wait('loadeddata');
    v.load();
    await ready;
    const n = 24;
    for (let i = 0; i < n; i += 1) {
      const seeked = wait('seeked');
      v.currentTime = 0.02 + (i / n) * Math.max(0.1, v.duration - 0.1);
      await seeked;
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      frames.push(c);
    }
  } catch { /* видео ашылмаса — суретімен саламыз */ }
  if (!frames.length) {
    const img = await loadImage(beamPoster);
    if (img) frames.push(img);
  }
  v.removeAttribute('src');
  return frames;
}

// Z контурындағы нүктелер (ұшқындар осыған жиналады)
function zPoints(n) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', FOUR);
  const len = p.getTotalLength();
  return { len, pts: Array.from({ length: n }, (_, i) => { const q = p.getPointAtLength((i / n) * len); return [q.x - 144.5, q.y - 36]; }) };
}

export async function loadVideoAssets(data) {
  const own = data.videos.filter((v) => !v.isTeam && v.hasCover).sort((a, b) => b.views - a.views).slice(0, 12);
  const [logo, beam, covers] = await Promise.all([
    loadBrand(), loadBeam(),
    Promise.all(own.map((v) => loadImage(`${api.defaults.baseURL}/tiktok/covers/${encodeURIComponent(v.id)}?c=1`, true))),
  ]);
  const { len, pts } = zPoints(220);
  const rnd = seeded(40);
  const sparks = pts.map((to) => ({ to, a: rnd() * Math.PI * 2, r: 600 + rnd() * 900, d: rnd(), s: 1.5 + rnd() * 3.5, gold: rnd() > 0.45, k: rnd() }));
  const dust = Array.from({ length: 90 }, () => ({ x: rnd() * W, y: rnd() * H, v: 14 + rnd() * 44, s: 1 + rnd() * 3, p: rnd() * 6.28, gold: rnd() > 0.6 }));
  return { logo, beam, covers: covers.filter(Boolean), zLen: len, sparks, dust, glow: { mint: glowDot(MINT), gold: glowDot(GOLD) } };
}

// Жұмсақ жарық нүкте — shadowBlur-дан әлдеқайда жылдам
function glowDot(color) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, color); g.addColorStop(0.5, `${color}44`); g.addColorStop(1, `${color}00`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return c;
}

function dot(ctx, img, x, y, r, alpha) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
}

/* ───────────── қабаттар ───────────── */

function drawBackground(ctx, t, a) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#041c21'); g.addColorStop(0.55, '#072f37'); g.addColorStop(1, '#03161a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (a.beam.length) {
    const n = a.beam.length;
    const span = Math.max(1, 2 * (n - 1));
    const at = (t * 6) % span;
    const idx = (k) => { const i = k % span; return i < n ? i : span - i; };
    const draw = (f, alpha) => {
      const fw = f.videoWidth || f.width; const fh = f.videoHeight || f.height;
      const h = 1300; const w = h * (fw / fh);
      ctx.globalAlpha = alpha;
      ctx.drawImage(f, W - w + 120, 0, w, h);
    };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fr = at % 1;
    const power = 0.85 * easeOut(prog(t, 0, 0.8));
    draw(a.beam[idx(Math.floor(at))], power * (1 - fr));
    draw(a.beam[idx(Math.floor(at) + 1)], power * fr);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, 700, 0, 1310);
    fade.addColorStop(0, 'rgba(5,38,45,0)'); fade.addColorStop(1, 'rgba(5,38,45,1)');
    ctx.fillStyle = fade; ctx.fillRect(0, 700, W, 612);
    const low = ctx.createLinearGradient(0, 1310, 0, H);
    low.addColorStop(0, '#05262d'); low.addColorStop(1, '#03161a');
    ctx.fillStyle = low; ctx.fillRect(0, 1310, W, H - 1310);
  }
}

// Шапкадағыдай пленка: нақты мұқабалар толқынмен жүзеді
function drawFilm(ctx, t, a, y0, alpha, speed, flip, calm = 0) {
  if (a.covers.length < 3 || alpha <= 0.01) return;
  const fw = 132; const fh = 178; const step = fw + 10;
  const count = Math.ceil((W + 600) / step);

  const base = Math.floor((t * speed) / step);
  const shift = t * speed - base * step;
  const wave = (x) => y0 + (flip ? -1 : 1) * Math.sin(x / 330 + t * 0.5) * lerp(60, 26, calm) - (x - CX) * lerp(0.16, 0.07, calm);
  ctx.save();
  for (let i = -2; i < count; i += 1) {
    const x = i * step + shift - 160;
    const y = wave(x);
    const ang = Math.atan2(wave(x + 20) - wave(x - 20), 40);
    const img = a.covers[(((i - base) % a.covers.length) + a.covers.length) % a.covers.length];
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#03181c';
    ctx.fillRect(-step / 2 - 2, -fh / 2 - 26, step + 4, fh + 52);
    ctx.fillStyle = 'rgba(134,233,213,.45)';
    for (let k = -2; k <= 2; k += 1) { ctx.fillRect(k * 28 - 6, -fh / 2 - 18, 12, 9); ctx.fillRect(k * 28 - 6, fh / 2 + 9, 12, 9); }
    const ih = img.naturalHeight; const iw = img.naturalWidth;
    const sw = Math.min(iw, ih * (fw / fh)); const sh = Math.min(ih, sw * (fh / fw));
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, -fw / 2, -fh / 2, fw, fh);
    ctx.fillStyle = `rgba(4,40,47,${0.12 + 0.34 * Math.abs(Math.sin(x / 330 + t * 0.5))})`;
    ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
    ctx.restore();
  }
  ctx.restore();
}

const four = typeof Path2D === 'undefined' ? null : new Path2D(FOUR);

// Суреттегі (PNG) «Z»-тің дәл орны: ортасы, масштабы, бұрышы — rankingImage.js
// фонындағы translate(-3740,-100) · scale(30) · rotate(-18°) есебінен.
const POSE = { x: 598.5, y: 962, scale: 30, rot: (-18 * Math.PI) / 180 };

// Көлемді Z: артқы қабаттары қою, беті жылтыр, үстімен жарық жүгіреді.
// Жарқылдан кейін камераға жақындап, суреттегі орнына тұрады.
function drawZ(ctx, t, a) {
  const out = easeInOut(prog(t, BURST - 0.1, 1.5)); // жақындау
  const line = easeInOut(prog(t, 0.35, 1.5));
  const fill = easeOut(prog(t, 1.6, 0.8));
  const scale = lerp(lerp(9.4, 10.4, prog(t, 0.3, 2.3)), POSE.scale, out);
  const x = lerp(CX, POSE.x, out);
  const y = lerp(860, POSE.y, out);
  const turn = Math.sin((t - 0.4) * 0.9) * (1 - out) * 0.5;
  const solid = fill * (1 - out);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(POSE.rot * out);
  ctx.scale(scale * Math.cos(turn), scale);
  ctx.translate(-144.5, -36);

  if (solid > 0) {
    const depth = 14;
    for (let i = depth; i >= 1; i -= 1) {
      ctx.save();
      ctx.translate(Math.sin(turn) * i * 0.9, i * 0.22);
      ctx.globalAlpha = solid;
      const k = i / depth;
      ctx.fillStyle = `rgb(${Math.round(lerp(20, 4, k))},${Math.round(lerp(118, 46, k))},${Math.round(lerp(116, 54, k))})`;
      ctx.fill(four);
      ctx.restore();
    }
    const g = ctx.createLinearGradient(118, 0, 171, 72);
    g.addColorStop(0, '#e9fff9'); g.addColorStop(0.35, MINT); g.addColorStop(0.7, '#2aa79c'); g.addColorStop(1, GOLD);
    ctx.globalAlpha = solid;
    ctx.fillStyle = g;
    ctx.fill(four);
    // Жарық жолағы
    ctx.save();
    ctx.clip(four);
    const s = lerp(60, 230, ((t - 1.4) % 2.6) / 2.6);
    const sg = ctx.createLinearGradient(s - 16, 0, s + 16, 22);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,.85)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg; ctx.globalAlpha = solid;
    ctx.fillRect(100, -10, 90, 95);
    ctx.restore();
  }
  // Соңғы күйі: суреттегідей қою беті, екі жағынан түсті жиегі
  if (out > 0) {
    const e = 16 / scale;
    [[-e, MINT, 0.75], [e, '#ff5c7f', 0.7]].forEach(([d, c, o]) => {
      ctx.save();
      ctx.translate(d, d);
      ctx.globalAlpha = o * out; ctx.fillStyle = c; ctx.fill(four);
      ctx.restore();
    });
    ctx.globalAlpha = out; ctx.fillStyle = '#06303a'; ctx.fill(four);
    const sg = ctx.createLinearGradient(118, 0, 171, 72);
    sg.addColorStop(0, 'rgba(134,233,213,.10)'); sg.addColorStop(0.5, 'rgba(134,233,213,0)'); sg.addColorStop(1, 'rgba(134,233,213,.12)');
    ctx.fillStyle = sg; ctx.fill(four);
    // ара-тұра жүгіріп өтетін жарық
    ctx.save();
    ctx.clip(four);
    const k = lerp(90, 210, ((t - BURST) % 3.2) / 3.2);
    const lg = ctx.createLinearGradient(k - 9, 0, k + 9, 10);
    lg.addColorStop(0, 'rgba(200,255,243,0)'); lg.addColorStop(0.5, 'rgba(200,255,243,.22)'); lg.addColorStop(1, 'rgba(200,255,243,0)');
    ctx.fillStyle = lg; ctx.fillRect(100, -10, 90, 95);
    ctx.restore();
  }
  // Сызылып жатқан контур
  if (line > 0 && out < 1) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.setLineDash([a.zLen * line, a.zLen]);
    [[3.4, 0.12, MINT], [1.5, 0.35, MINT], [0.55, 1, '#ffffff']].forEach(([w, o, c]) => {
      ctx.globalAlpha = o * (1 - out);
      ctx.strokeStyle = c; ctx.lineWidth = (w * 10) / scale;
      ctx.stroke(four);
    });
    ctx.setLineDash([]);
  }
  ctx.restore();
  return { scale, y };
}

function drawSparks(ctx, t, a) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  a.sparks.forEach((s) => {
    const p = easeInOut(prog(t, 0.1 + s.d * 1.1, 1.1));
    const out = easeOut(prog(t, BURST, 2.2));
    const ang = s.a + (1 - p) * 2.6;
    const zx = CX + s.to[0] * 10; const zy = 860 + s.to[1] * 10;
    let x = lerp(CX + Math.cos(ang) * s.r, zx, p);
    let y = lerp(860 + Math.sin(ang) * s.r, zy, p);
    if (out > 0) {
      x = zx + Math.cos(s.a) * out * s.r * 0.95;
      y = zy + Math.sin(s.a) * out * s.r * 0.95 + out * out * 160;
    }
    const tw = 0.6 + 0.4 * Math.sin(t * 9 + s.k * 30);
    dot(ctx, s.gold ? a.glow.gold : a.glow.mint, x, y, s.s * 4.5, prog(t, 0.05, 0.4) * tw * (1 - out));
  });
  // Үздіксіз көтерілетін шаң
  a.dust.forEach((d) => {
    const y = ((d.y - t * d.v) % H + H) % H;
    dot(ctx, d.gold ? a.glow.gold : a.glow.mint, d.x + Math.sin(t + d.p) * 18, y, d.s * 3.4, 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4 + d.p)));
  });
  ctx.restore();
}

function drawBurst(ctx, t) {
  const p = prog(t, BURST - 0.12, 1.3);
  if (p <= 0 || p >= 1) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const f = p < 0.1 ? p / 0.1 : (1 - p) ** 2;
  const r = 250 + easeOut(p) * 1500;
  const g = ctx.createRadialGradient(CX, 820, 0, CX, 820, r);
  g.addColorStop(0, `rgba(255,255,255,${0.95 * f})`); g.addColorStop(0.25, `rgba(255,224,150,${0.5 * f})`);
  g.addColorStop(0.6, `rgba(134,233,213,${0.2 * f})`); g.addColorStop(1, 'rgba(134,233,213,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = MINT; ctx.globalAlpha = f * 0.7; ctx.lineWidth = 10 * (1 - p) + 1;
  ctx.beginPath(); ctx.arc(CX, 820, easeOut(p) * 1150, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawRays(ctx, t, y, alpha) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(CX, y);
  for (let i = 0; i < 14; i += 1) {
    ctx.save();
    ctx.rotate((i / 14) * Math.PI * 2 + t * 0.16);
    const g = ctx.createLinearGradient(0, 0, 0, 430);
    g.addColorStop(0, `rgba(255,216,115,${0.26 * alpha})`); g.addColorStop(1, 'rgba(255,216,115,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.lineTo(48, 430); ctx.lineTo(-48, 430); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// Біртіндеп көтеріліп шығатын блок
function rise(ctx, t, from, draw, dy = 46) {
  const p = easeOut(prog(t, from, 0.65));
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(0, (1 - p) * dy);
  draw(p);
  ctx.restore();
}

// Ат әріп-әріппен, жарқылдап шығады
function magicName(ctx, t, from, text, y, size, a) {
  ctx.font = font(700, size);
  ctx.textAlign = 'left';
  const letters = [...text];
  const step = Math.min(0.06, 0.8 / letters.length);
  const total = ctx.measureText(text).width;
  let before = '';
  letters.forEach((ch, i) => {
    const x = CX - total / 2 + ctx.measureText(before).width;
    before += ch;
    const p = prog(t, from + i * step, 0.5);
    if (p <= 0 || ch === ' ') return;
    const cw = ctx.measureText(ch).width;
    const s = back(easeOut(p));
    ctx.save();
    ctx.globalAlpha = clamp(p * 2);
    ctx.translate(x + cw / 2, y); ctx.scale(lerp(1.9, 1, s), lerp(1.9, 1, s));
    const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fff3cf'); g.addColorStop(1, GOLD);
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(255,216,115,.75)'; ctx.shadowBlur = 26 + 40 * (1 - p);
    ctx.fillText(ch, -cw / 2, 0);
    ctx.restore();
    if (p < 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      dot(ctx, a.glow.gold, x + cw / 2, y, size * 1.3 * (1 - p), 1 - p);
      ctx.restore();
    }
  });
  ctx.textAlign = 'center';
}

function drawContent(ctx, t, a, model) {
  const all = model.winners.map((w) => w.name);
  const names = all.slice(0, 5);
  const more = all.length - names.length;
  const size = names.length > 3 ? 62 : names.length > 1 ? 78 : 112;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Мәтін оқылсын: ортасын қараңғылап қоямыз
  const veil = easeOut(prog(t, BURST + 0.1, 0.8));
  if (veil > 0) {
    const g = ctx.createRadialGradient(CX, 800, 80, CX, 800, 820);
    g.addColorStop(0, `rgba(3,24,28,${0.62 * veil})`); g.addColorStop(0.65, `rgba(3,24,28,${0.36 * veil})`); g.addColorStop(1, 'rgba(3,24,28,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // Бас жол
  rise(ctx, t, 0.2, () => {
    ctx.fillStyle = '#fff'; ctx.font = font(700, 30); ctx.textAlign = 'left';
    spaced(ctx, model.month.toUpperCase(), X, 120, 4.8);
    if (a.logo) ctx.drawImage(a.logo, W - X - 58 * (512.6 / 76.4), 90, 58 * (512.6 / 76.4), 58);
  }, -30);

  const nLine = size * 1.12;
  const namesH = (names.length + (more > 0 ? 1 : 0)) * nLine;
  let y = 560 - Math.max(0, namesH - 130) / 2;
  drawRays(ctx, t, y - 60, easeOut(prog(t, BURST + 0.2, 0.8)));
  const tp = prog(t, BURST + 0.15, 0.75);
  if (tp > 0) {
    const s = Math.max(0.01, back(easeOut(tp)));
    ctx.save();
    ctx.globalAlpha = clamp(tp * 3);
    ctx.translate(CX, y - 60 + Math.sin(t * 1.8) * 7); ctx.scale(s, s);
    trophy(ctx, -105, -112, 210);
    ctx.restore();
  }
  y += 110;
  rise(ctx, t, BURST + 0.6, () => { ctx.fillStyle = MINT; ctx.font = font(700, 32); spaced(ctx, labelOf(model), CX, y, 7); });
  y += 58;
  names.forEach((n, i) => {
    let s = size;
    ctx.font = font(700, s);
    while (s > 52 && ctx.measureText(n).width > CW - 20) { s -= 4; ctx.font = font(700, s); }
    magicName(ctx, t, BURST + 0.95 + i * 0.25, fit(ctx, n, CW - 20), y + nLine / 2, s, a);
    y += nLine;
  });
  const after = BURST + 1.6 + Math.max(0, names.length - 1) * 0.2;
  if (more > 0) { rise(ctx, t, after - 0.2, () => { ctx.fillStyle = '#fff'; ctx.font = font(700, 44); ctx.fillText(`+${more} бөлім`, CX, y + nLine / 2); }); y += nLine; }

  if (model.score) {
    y += 30;
    rise(ctx, t, after, () => {
      const v = (Number(model.score) * easeOut(prog(t, after, 1.1))).toFixed(1);
      ctx.font = font(700, 42);
      const pw = ctx.measureText(`${model.score} ұпай`).width + 84;
      const g = ctx.createLinearGradient(CX - pw / 2, 0, CX + pw / 2, 0);
      g.addColorStop(0, MINT); g.addColorStop(1, '#c9fff1');
      ctx.fillStyle = g; roundRect(ctx, CX - pw / 2, y, pw, 80, 40); ctx.fill();
      ctx.fillStyle = '#04343b'; ctx.fillText(`${v} ұпай`, CX, y + 42);
    });
    y += 80;
  }

  // Суреттегі сөздер — соңына дейін қалады
  y += 46;
  ctx.font = font(500, 38);
  wrap(ctx, blurbOf(model), CW - 60).forEach((l, i) => {
    const ly = y + i * 54 + 27;
    rise(ctx, t, after + 0.5 + i * 0.14, () => { ctx.font = font(500, 38); ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.fillText(l, CX, ly); });
  });

  // Айдың хиті мен көрсеткіштер
  rise(ctx, t, after + 1, () => drawStats(ctx, t, after + 1.1, model), 90);
  rise(ctx, t, after + 1.3, () => { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = font(500, 28); ctx.textAlign = 'center'; ctx.fillText('#juz40_life · juz40.space', CX, H - 97); }, 20);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawStats(ctx, t, from, model) {
  const top = 1390; const ch = 361; const ix = X + 50;
  ctx.fillStyle = 'rgba(8,52,60,.86)';
  roundRect(ctx, X, top, CW, ch, 44); ctx.fill();
  ctx.strokeStyle = 'rgba(134,233,213,.4)'; ctx.lineWidth = 2; ctx.stroke();
  const rowC = top + 105;
  ctx.fillStyle = MINT;
  ctx.beginPath(); ctx.arc(ix + 48, rowC, 48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#04343b';
  ctx.beginPath(); ctx.moveTo(ix + 37, rowC - 19); ctx.lineTo(ix + 67, rowC); ctx.lineTo(ix + 37, rowC + 19); ctx.closePath(); ctx.fill();
  const tx = ix + 124; const tw = CW - 224;
  const k = easeOut(prog(t, from, 1.1));
  ctx.textAlign = 'left';
  ctx.fillStyle = MINT; ctx.font = font(700, 24); spaced(ctx, 'АЙДЫҢ ХИТІ', tx, top + 54, 3.8);
  ctx.fillStyle = '#fff'; ctx.font = font(700, 64);
  ctx.fillText(fit(ctx, model.hit ? `${compact(k < 1 ? Math.round(model.hit.views * k) : model.hit.views)} қаралым` : '—', tw), tx, top + 102);
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = font(500, 28);
  ctx.fillText(fit(ctx, model.hit ? [model.hit.dept, model.hit.date].filter(Boolean).join(' · ') : 'Әзірге видео жоқ', tw), tx, top + 153);
  ctx.fillStyle = 'rgba(134,233,213,.25)'; ctx.fillRect(ix, top + 200, CW - 100, 2);
  const colW = (CW - 100) / 4;
  ctx.textAlign = 'center';
  [[model.totals.over15, '15K+ видео', String], [model.totals.videos, 'барлық видео', String], [model.totals.views, 'жалпы қаралым', compact], [model.totals.likes, '♥ лүпіл', compact]].forEach(([v, l, f], i) => {
    const cx = ix + colW * i + colW / 2;
    ctx.fillStyle = '#fff'; ctx.font = font(700, 52); ctx.fillText(fit(ctx, f(Math.round(v * k)), colW - 16), cx, top + 263);
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = font(500, 22); ctx.fillText(l, cx, top + 307);
  });
}

export function drawFrame(ctx, t, a, model) {
  ctx.save();
  drawBackground(ctx, t, a);
  const intro = prog(t, 0, 0.8);
  const out = easeInOut(prog(t, BURST, 0.9));
  drawFilm(ctx, t, a, lerp(1330, 1290, out), intro * lerp(0.55, 0, out), 46, true);
  drawZ(ctx, t, a);
  drawFilm(ctx, t, a, lerp(345, 322, out), intro * lerp(0.95, 0.6, out), -62, false, out);
  drawSparks(ctx, t, a);
  drawBurst(ctx, t);
  drawContent(ctx, t, a, model);
  ctx.restore();
}

/* ───────────── MP4 жазу ───────────── */

// Кадрларды бір-бірлеп кодтайды: баяу компьютерде де видео үзілмейді.
export async function encodeWinnerVideo(a, model, { onProgress, signal } = {}) {
  const mb = await import('mediabunny');
  if (!(await mb.canEncodeVideo('avc', { width: W, height: H, bitrate: 8e6 }))) {
    throw new Error('Бұл браузер видео жаза алмайды. Chrome, Edge немесе жаңа Safari-ден көріңіз.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: 8e6, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  const n = DURATION * FPS;
  try {
    for (let i = 0; i < n; i += 1) {
      if (signal?.aborted) throw new DOMException('Тоқтатылды', 'AbortError');
      drawFrame(ctx, i / FPS, a, model);
      await source.add(i / FPS, 1 / FPS);
      if (i % 5 === 0) { onProgress?.(i / n); await new Promise((r) => setTimeout(r)); }
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  onProgress?.(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}
