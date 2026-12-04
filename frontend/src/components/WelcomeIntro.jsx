import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LOGO_PATHS, LOGO_VIEWBOX } from '../utils/juz40LogoPaths';
import '../styles/juz40-font.css';
import '../styles/welcome.css';

// Кіргеннен кейінгі «шоқжұлдыз» сәлемдесуі.
// Пәндердің жұлдыз-маскоттары түнгі аспанда шашырап тұрады, сосын
// Жетіқарақшы сияқты бір-біріне сызықпен жалғанып, JUZ40 сөзбелгісінің
// контурына орналасады. Логотип жарқырап толады, маскоттар кішкентай
// жұлдызға айналады, астында «Қош келдіңіз» шығады. Басса немесе Enter
// баса салса, бірден кабинетке өтеді.

// Анимацияға арнайы кішірейтілген маскоттар (200px): 13 үлкен суретті
// жылжыту телефонда қатып қалатын.
const allMascots = Object.values(import.meta.glob('../assets/subjects/small/*.webp', { eager: true, query: '?url', import: 'default' }));

const T = { show: 80, gather: 1300, lines: 1900, logo: 2900, hello: 3500, out: 5600, done: 6100 };

// Әр жолы бірдей шашырау (кездейсоқ, бірақ тұрақты)
const rand = (i, k) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

export default function WelcomeIntro({ name = '', onDone }) {
  const { w, h } = useViewport();
  const reduce = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const [phase, setPhase] = useState(reduce ? 'hello' : 'start');
  const [anchors, setAnchors] = useState(null);
  const pathRefs = useRef([]);
  const finished = useRef(false);

  // Логотиптің экрандағы орны мен масштабы
  const scale = Math.min(w * (w < 700 ? 0.84 : 0.66), 860) / LOGO_VIEWBOX.w;
  const ox = (w - LOGO_VIEWBOX.w * scale) / 2;
  const oy = h * 0.42 - (LOGO_VIEWBOX.h * scale) / 2;
  const size = Math.max(42, Math.min(84, w * 0.06));

  // Маскоттар тұратын нүктелер: логотип контурының бойымен бірдей қашықтықта
  useLayoutEffect(() => {
    const paths = pathRefs.current.filter(Boolean);
    if (!paths.length || typeof paths[0].getTotalLength !== 'function') return;
    // Контурдан тығыз нүктелер алып, бір-бірінен ең алыс 13-ін таңдаймыз:
    // жұлдыздар әріптерге біркелкі шашырайды. Сосын солдан оңға реттеп,
    // шоқжұлдыз сызығы иректеп өтетіндей етеміз.
    const dense = [];
    paths.forEach((p) => {
      const len = p.getTotalLength();
      for (let d = 0; d < len; d += len / 120) { const q = p.getPointAtLength(d); dense.push({ x: q.x, y: q.y }); }
    });
    const n = allMascots.length;
    const pts = [dense.reduce((m, q) => (q.x < m.x ? q : m), dense[0])];
    while (pts.length < n) {
      let best = null; let bestD = -1;
      dense.forEach((q) => {
        const dmin = Math.min(...pts.map((t) => Math.hypot(t.x - q.x, (t.y - q.y) * 1.4)));
        if (dmin > bestD) { bestD = dmin; best = q; }
      });
      pts.push(best);
    }
    pts.sort((u, v) => u.x - v.x);
    setAnchors(pts);
  }, []);

  useEffect(() => {
    const finish = () => {
      if (finished.current) return;
      finished.current = true;
      onDone?.();
    };
    let timers = [];
    let alive = true;
    const run = () => {
      if (!alive) return;
      const steps = reduce
      ? [[1600, 'out'], [2000, 'done']]
      : [[T.show, 'show'], [T.gather, 'gather'], [T.lines, 'lines'], [T.logo, 'logo'], [T.hello, 'hello'], [T.out, 'out'], [T.done, 'done']];
      timers = steps.map(([ms, p]) => setTimeout(() => (p === 'done' ? finish() : setPhase(p)), ms));
    };
    // Суреттер толық ашылмай басталса, алғашқы секунд қатып қалады
    const ready = allMascots.map((src) => { const im = new Image(); im.src = src; return im.decode?.().catch(() => {}); });
    Promise.race([Promise.all(ready), new Promise((r) => { setTimeout(r, 1200); })]).then(run);
    const key = (e) => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') finish(); };
    window.addEventListener('keydown', key);
    return () => { alive = false; timers.forEach(clearTimeout); window.removeEventListener('keydown', key); };
  }, [onDone, reduce]);

  const order = ['start', 'show', 'gather', 'lines', 'logo', 'hello', 'out'];
  const at = (p) => order.indexOf(phase) >= order.indexOf(p);

  const sky = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    left: `${rand(i, 1) * 100}%`, top: `${rand(i, 2) * 100}%`,
    s: rand(i, 3) < 0.15 ? 3 : rand(i, 3) < 0.5 ? 2 : 1, d: `${rand(i, 4) * 4}s`,
  })), []);

  const screen = (p) => ({ x: ox + p.x * scale, y: oy + p.y * scale });
  const linePts = anchors ? anchors.map((p) => { const s = screen(p); return `${s.x},${s.y}`; }).join(' ') : '';
  const first = name.trim().split(/\s+/);
  const hello = first[1] || first[0] || '';

  return (
    <div className={`wi${at('out') ? ' is-out' : ''}`} role="dialog" aria-label="Қош келдіңіз"
      onClick={() => { if (!finished.current) { finished.current = true; onDone?.(); } }}>
      <div className="wi-sky" aria-hidden="true">
        {sky.map((s, i) => (
          <i key={i} style={{ left: s.left, top: s.top, width: s.s, height: s.s, animationDelay: s.d }} />
        ))}
      </div>

      <span className={`wi-halo${at('hello') ? ' is-on' : ''}`} aria-hidden="true"
        style={{ left: ox - 60, top: oy - 60, width: LOGO_VIEWBOX.w * scale + 120, height: LOGO_VIEWBOX.h * scale + 120 }} />

      <svg className="wi-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <defs>
          <linearGradient id="wi-line" x1="0" x2="1">
            <stop offset="0" stopColor="#7ff0e0" />
            <stop offset=".5" stopColor="#ffe08a" />
            <stop offset="1" stopColor="#7ff0e0" />
          </linearGradient>
          <linearGradient id="wi-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#bdf3ea" />
          </linearGradient>
        </defs>

        {anchors && ['wi-lines wi-lines--glow', 'wi-lines'].map((c) => (
          <polyline key={c} className={`${c}${at('lines') ? ' is-on' : ''}${at('logo') ? ' is-fade' : ''}`}
            points={linePts} pathLength="1" fill="none" stroke="url(#wi-line)" />
        ))}

        <g transform={`translate(${ox} ${oy}) scale(${scale})`}>
          {LOGO_PATHS.map((d, i) => (
            <path key={d.slice(0, 20)} ref={(el) => { pathRefs.current[i] = el; }} d={d} fillRule="evenodd"
              pathLength="1" strokeWidth={1.7 / scale}
              className={`wi-logo${at('logo') ? ' is-draw' : ''}${at('hello') ? ' is-fill' : ''}`}
              style={{ transitionDelay: `${i * 90}ms, ${i * 90}ms` }} />
          ))}
        </g>
      </svg>

      {anchors && allMascots.map((src, i) => {
        const from = { x: (0.06 + rand(i, 7) * 0.88) * w, y: (0.08 + rand(i, 8) * 0.8) * h };
        const to = screen(anchors[i]);
        const p = at('gather') ? to : from;
        const sc = at('logo') ? 0.22 : 1;
        return (
          <div key={src} className={`wi-m${at('show') ? ' is-on' : ''}${at('logo') ? ' is-star' : ''}`}
            style={{
              width: size, height: size,
              transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(${sc})`,
              transitionDelay: at('gather') ? `${i * 45}ms` : `${i * 70}ms`,
            }}>
            <img src={src} alt="" draggable="false" style={{ animationDelay: `${-rand(i, 9) * 3}s` }} />
          </div>
        );
      })}

      <div className={`wi-hello${at('hello') ? ' is-on' : ''}`} style={{ top: oy + LOGO_VIEWBOX.h * scale + Math.max(28, h * 0.05) }}>
        <h1>{hello ? `Қош келдіңіз, ${hello}` : 'Қош келдіңіз'}</h1>
        <p>JUZ40 Space</p>
      </div>

      <span className="wi-skip">Өткізіп жіберу үшін басыңыз</span>
    </div>
  );
}
