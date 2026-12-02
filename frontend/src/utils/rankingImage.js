// TikTok жарысының ай қорытындысы — story-сурет (PNG, 1080×1920).
// Дизайны: қою фон, TikTok түстеріндегі алып «4», ақ карточкалар —
// «Айдың жеңімпазы» (кубок, бөлімдер, ұпай) және «Айдың хиті» + 4 көрсеткіш.
// Сыртқы кітапханасыз, Canvas 2D-мен, JUZ40 қарпімен.

import { MONTHS_KK, monthLabel } from './tiktok';
import mediaLogoWhite from '../assets/brand/juz40-media-white.svg';

export const IMG_W = 1080;
export const IMG_H = 1920;
const VIRAL_VIEWS = 15000;

const C = {
  pink: '#FE2C55', cyan: '#25F4EE', ink: '#111111', text: '#1d1d1f',
  muted: '#6b7079', faint: '#8a8f98', line: '#e6e8ec', line2: '#d9dde3', white: '#FFFFFF',
};
const FONT = "'JUZ40', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
export const font = (weight, size) => `${weight} ${size}px ${FONT}`;
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

// 48200 → 48.2K, 1500000 → 1.5M, 86000 → 86K (сурет үшін нүктемен)
export function compact(n) {
  const x = Number(n) || 0;
  const t = (v) => (v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ''));
  if (x >= 1e6) return `${t(x / 1e6)}M`;
  if (x >= 1e3) return `${t(x / 1e3)}K`;
  return String(Math.round(x));
}

// [start..end] аралығындағы барлық күн саны (демалыс та саналады)
function countDays(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5) + 1;
}

// Суретке керек деректер (таза функция — сынақпен тексеріледі)
export function buildImageModel(data) {
  const own = data.videos.filter((v) => !v.isTeam);
  const maxBy = {};
  for (const v of own) maxBy[v.departmentId] = Math.max(maxBy[v.departmentId] || 0, v.views || 0);
  const nameBy = Object.fromEntries(data.leaderboard.map((r) => [r.departmentId, r.name]));
  const rows = data.leaderboard.map((r) => ({
    place: r.place,
    name: r.name,
    username: r.username,
    videos: r.videoCount,
    maxViews: maxBy[r.departmentId] || 0,
    totalViews: r.totalViews,
    total: r.total,
  }));
  const isCurrent = data.window.isCurrent;
  const [y, m, d] = data.window.effectiveEnd.split('-');
  const winners = rows.filter((r) => r.place === 1);
  const runnerUp = rows.find((r) => r.place > 1) || null;
  const mostActive = rows.reduce((a, r) => (r.videos > (a?.videos || 0) ? r : a), null);
  const daysLeft = isCurrent && data.allDays
    ? Math.max(0, countDays(data.window.effectiveEnd, data.allDays.end) - 1)
    : null;

  // Айдың хиті — ең көп қаралған видео
  const top = own.reduce((a, v) => ((v.views || 0) > (a?.views || 0) ? v : a), null);
  let hit = null;
  if (top && top.views > 0) {
    const day = String(top.postDay || top.postedAt || '').slice(0, 10).split('-');
    hit = {
      views: top.views,
      dept: nameBy[top.departmentId] || '',
      date: day.length === 3 ? `${Number(day[2])} ${MONTHS_KK[Number(day[1]) - 1].toLowerCase()}` : '',
    };
  }

  return {
    month: monthLabel(data.month),
    monthNo: Number(String(data.month).split('-')[1]) || null,
    isCurrent,
    status: isCurrent ? `Аралық рейтинг · ${d}.${m}.${y} жағдайы` : 'Айдың қорытындысы',
    winners,
    score: winners[0] ? r1(winners[0].total) : null,
    gap: winners.length === 1 && runnerUp ? Math.round((winners[0].total - runnerUp.total) * 10) / 10 : null,
    runnerUp: runnerUp?.name || null,
    mostActive: mostActive && mostActive.videos > 0 ? { name: mostActive.name, videos: mostActive.videos } : null,
    daysLeft,
    hit,
    rows,
    totals: {
      videos: rows.reduce((a, r) => a + r.videos, 0),
      views: rows.reduce((a, r) => a + r.totalViews, 0),
      likes: own.reduce((a, v) => a + (v.likes || 0), 0),
      over15: own.filter((v) => (v.views || 0) >= VIRAL_VIEWS).length,
    },
  };
}

// Сурет пен видеоға ортақ сөздер
export const labelOf = (model) => (model.isCurrent ? 'ҚАЗІРГІ КӨШБАСШЫ' : 'АЙДЫҢ ЖЕҢІМПАЗЫ');
export function blurbOf(model) {
  if (!model.winners.length) return 'Бұл айда әзірге видео жоқ.';
  if (!model.isCurrent) return 'TikTok платформасында жоғары нәтиже көрсетіп, шығармашылық пен табандылық танытқаны үшін марапатталады!';
  return model.daysLeft
    ? `Ай соңына ${model.daysLeft} күн қалды — көшбасшылық әлі өзгеруі мүмкін!`
    : 'Ай соңына санаулы сағат қалды — нәтиже жақында белгілі болады!';
}

/* ───────────── сызу көмекшілері ───────────── */

// Әріп аралығы бар мәтін (ортаға туралағанда соңғы аралықты есепке алады)
export function spaced(ctx, text, x, y, spacing) {
  if ('letterSpacing' in ctx) {
    ctx.letterSpacing = `${spacing}px`;
    const shift = ctx.textAlign === 'center' ? spacing / 2 : 0;
    ctx.fillText(text, x + shift, y);
    ctx.letterSpacing = '0px';
    return;
  }
  ctx.fillText(text, x, y);
}

export function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

export function wrap(ctx, text, maxW) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
}

function card(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 30;
  ctx.fillStyle = C.white;
  roundRect(ctx, x, y, w, h, 44);
  ctx.fill();
  ctx.restore();
}

// JUZ40 «4» белгісі (логотиптегі пішін)
export const FOUR = 'M159.231 47.9983H132.185L165.13 14.4824V0H117.949V12.0008H150.894L119.679 43.7573C118.574 44.8811 117.949 46.4067 117.949 47.9983V54.675C117.949 57.6142 120.293 59.9992 123.183 59.9992H159.231V72H171.028V36.0025H159.231V48.0034V47.9983Z';

function background(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#111111'); g.addColorStop(1, '#2a2a2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const four = new Path2D(FOUR);
  [[-3756, -116, C.cyan, 0.45], [-3724, -84, C.pink, 0.45], [-3740, -100, '#1b1b1b', 1]].forEach(([tx, ty, color, a]) => {
    ctx.save();
    ctx.translate(540, 960); ctx.rotate(-18 * Math.PI / 180); ctx.translate(-540, -960);
    ctx.translate(tx, ty); ctx.scale(30, 30);
    ctx.globalAlpha = a; ctx.fillStyle = color;
    ctx.fill(four);
    ctx.restore();
  });

  // Ұсақ шу (тұрақты, кездейсоқ емес)
  if (typeof document !== 'undefined') {
    const n = document.createElement('canvas');
    n.width = 256; n.height = 256;
    const nc = n.getContext('2d');
    const img = nc.createImageData(256, 256);
    let s = 42;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(rnd() * 0.07 * 2 * 255 * 0.5);
    }
    nc.putImageData(img, 0, 0);
    ctx.save();
    ctx.fillStyle = ctx.createPattern(n, 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// Алтын кубок (viewBox 0 0 120 130)
export function trophy(ctx, x, y, w) {
  const s = w / 120;
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  const gd = ctx.createLinearGradient(0, 0, 120, 130);
  gd.addColorStop(0, '#FFE38A'); gd.addColorStop(0.5, '#F2B92E'); gd.addColorStop(1, '#C98410');
  ctx.fillStyle = gd;
  ctx.fill(new Path2D('M30 10h60v28c0 20-13 36-30 36S30 58 30 38z'));
  ctx.strokeStyle = gd; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M30 18H14c0 18 8 28 20 30M90 18h16c0 18-8 28-20 30'));
  ctx.fillRect(53, 72, 14, 22);
  roundRect(ctx, 38, 92, 44, 10, 3); ctx.fill();
  ctx.fillStyle = '#8B4A1C'; roundRect(ctx, 30, 102, 60, 22, 4); ctx.fill();
  ctx.fillStyle = '#F2B92E'; roundRect(ctx, 40, 108, 40, 10, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 5;
  ctx.stroke(new Path2D('M44 18c0 14 4 26 12 34'));
  ctx.restore();
}

/* ───────────── сурет ───────────── */

export function drawRanking(ctx, model, logo = null) {
  const W = IMG_W;
  const H = IMG_H;
  const X = 80; // карточкалардың сол/оң шегі
  const CW = W - X * 2;
  const CX = W / 2;

  background(ctx, W, H);
  ctx.textBaseline = 'middle';

  // Бас жол: ай және логотип
  ctx.fillStyle = C.white; ctx.font = font(700, 30); ctx.textAlign = 'left';
  spaced(ctx, model.month.toUpperCase(), X, 120, 4.8);
  if (logo) {
    const h = 58; const w = h * (512.6 / 76.4);
    ctx.drawImage(logo, W - X - w, 90, w, h);
  }

  /* ── 1-карточка: жеңімпаз ── */
  const all = model.winners.map((w) => w.name);
  const names = all.slice(0, 5);
  const more = all.length - names.length;
  const nSize = names.length > 3 ? 54 : 68;
  const nLine = nSize * 1.08;
  const label = labelOf(model);
  const blurb = blurbOf(model);

  ctx.font = font(500, 36);
  const blurbLines = wrap(ctx, blurb, CW - 120);
  const namesH = (names.length + (more > 0 ? 1 : 0)) * nLine;
  const pillH = model.score ? 26 + 67 : 0;
  const h1 = 64 + 162 + 26 + 34 + 18 + namesH + pillH + 40 + 2 + 34 + blurbLines.length * 50.4 + 58;
  const top1 = 290;
  card(ctx, X, top1, CW, h1);

  let y = top1 + 64;
  trophy(ctx, CX - 75, y, 150);
  y += 162 + 26;
  ctx.textAlign = 'center';
  ctx.fillStyle = C.pink; ctx.font = font(700, 28);
  spaced(ctx, label, CX, y + 17, 5);
  y += 34 + 18;

  ctx.fillStyle = C.ink; ctx.font = font(700, nSize);
  names.forEach((n) => { ctx.fillText(fit(ctx, n, CW - 120), CX, y + nLine / 2); y += nLine; });
  if (more > 0) { ctx.font = font(700, 40); ctx.fillText(`+${more} бөлім`, CX, y + nLine / 2); y += nLine; }

  if (model.score) {
    y += 26;
    ctx.font = font(700, 36);
    const txt = `${model.score} ұпай`;
    const pw = ctx.measureText(txt).width + 64;
    ctx.fillStyle = C.pink; roundRect(ctx, CX - pw / 2, y, pw, 67, 34); ctx.fill();
    ctx.fillStyle = C.white; ctx.fillText(txt, CX, y + 35);
    y += 67;
  }

  y += 40;
  ctx.fillStyle = C.line2; ctx.fillRect(X + 100, y, CW - 200, 2);
  y += 2 + 34;
  ctx.fillStyle = C.text; ctx.font = font(500, 36);
  blurbLines.forEach((l) => { ctx.fillText(l, CX, y + 25.2); y += 50.4; });

  /* ── 2-карточка: айдың хиті + көрсеткіштер ── */
  const top2 = Math.max(1360, top1 + h1 + 60);
  card(ctx, X, top2, CW, 361);
  const ix = X + 50;
  const rowC = top2 + 40 + 65;
  ctx.fillStyle = C.pink;
  ctx.beginPath(); ctx.arc(ix + 48, rowC, 48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.moveTo(ix + 48 - 11, rowC - 19); ctx.lineTo(ix + 48 + 19, rowC); ctx.lineTo(ix + 48 - 11, rowC + 19); ctx.closePath(); ctx.fill();

  const tx = ix + 96 + 28;
  const tw = CW - 100 - 124;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.faint; ctx.font = font(700, 24);
  spaced(ctx, 'АЙДЫҢ ХИТІ', tx, top2 + 40 + 14.5, 3.8);
  ctx.fillStyle = C.ink; ctx.font = font(700, 64);
  ctx.fillText(fit(ctx, model.hit ? `${compact(model.hit.views)} қаралым` : '—', tw), tx, top2 + 40 + 62.5);
  ctx.fillStyle = C.muted; ctx.font = font(500, 28);
  const hd = model.hit ? [model.hit.dept, model.hit.date].filter(Boolean).join(' · ') : 'Әзірге видео жоқ';
  ctx.fillText(fit(ctx, hd, tw), tx, top2 + 40 + 113);

  const lineY = top2 + 40 + 130 + 30;
  ctx.fillStyle = C.line; ctx.fillRect(ix, lineY, CW - 100, 2);

  const stats = [
    [String(model.totals.over15), '15K+ видео'],
    [String(model.totals.videos), 'барлық видео'],
    [compact(model.totals.views), 'жалпы қаралым'],
    [compact(model.totals.likes), '♥ лүпіл'],
  ];
  const colW = (CW - 100) / 4;
  const gy = lineY + 2 + 30;
  ctx.textAlign = 'center';
  stats.forEach(([v, l], i) => {
    const cx = ix + colW * i + colW / 2;
    if (i > 0) { ctx.fillStyle = C.line; ctx.fillRect(ix + colW * i - 1, gy, 2, 89); }
    ctx.fillStyle = C.ink; ctx.font = font(700, 52); ctx.fillText(fit(ctx, v, colW - 16), cx, gy + 31);
    ctx.fillStyle = C.muted; ctx.font = font(500, 22); ctx.fillText(l, cx, gy + 75);
  });

  // Төменгі жол
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = C.white; ctx.font = font(500, 28);
  ctx.fillText('#juz40_life · juz40.space', CX, H - 97);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// Сурет; жүктелмесе — null
export function loadImage(src, cors = false) {
  return new Promise((resolve) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// JUZ40 қарпі мен ақ логотип
export async function loadBrand() {
  try {
    await Promise.all([400, 500, 700].map((w) => document.fonts?.load(`${w} 40px JUZ40`, 'ҚазанӘіңғүұқөһ1')));
  } catch { /* қаріп жүктелмесе — жүйелік қаріппен салынады */ }
  return loadImage(mediaLogoWhite);
}

// Браузерде: JUZ40 қарпі жүктелгенін күтіп, PNG Blob қайтарады.
export async function renderRankingPng(model, scale = 2) {
  const logo = await loadBrand();
  const canvas = document.createElement('canvas');
  canvas.width = IMG_W * scale;
  canvas.height = IMG_H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  drawRanking(ctx, model, logo);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
