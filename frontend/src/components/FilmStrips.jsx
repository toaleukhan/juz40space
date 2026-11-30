import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { fmtCompact } from '../utils/tiktok';
import '../styles/film.css';

// Кіру бетінің оң жағы: айдың ең көп қаралған видеолары екі кино
// пленкасында қарама-қарсы бағытта жылжиды. Пленка ортасынан өтіп бара
// жатқан бір видео дыбыссыз ойнайды (TikTok ресми плеері), қалғанында —
// мұқаба. Тінтуір апарса — пленка тоқтайды; басса — видео TikTok-та ашылады.

const PLAYER_ORIGIN = 'https://www.tiktok.com';
const PLAYER_PARAMS = new URLSearchParams({
  autoplay: '1', loop: '1', force_muted: '1', controls: '0', progress_bar: '0', play_button: '0',
  volume_control: '0', fullscreen_button: '0', timestamp: '0', music_info: '0', description: '0',
  rel: '0', native_context_menu: '0', closed_caption: '0',
}).toString();
const MIN_PER_STRIP = 7; // пленка панельден қысқа болмас үшін
const PRELOAD_PX = 220; // ортаға осынша жақындағанда плеерді алдын ала жүктейміз
const ACTIVE_PX = 90; // осы аймақта — «ортада», ойнайды
const GRADIENTS = [
  ['#0d9488', '#fde68a'], ['#ea580c', '#111827'], ['#2563eb', '#93c5fd'], ['#7c3aed', '#f0abfc'],
  ['#d97706', '#fde68a'], ['#c026d3', '#fbcfe8'], ['#dc2626', '#fca5a5'], ['#0f766e', '#99f6e4'],
];

const coverOf = (v) => (v?.hasCover ? `${api.defaults.baseURL}/tiktok/covers/${encodeURIComponent(v.id)}` : null);

function fill(list, n) {
  if (!list.length) return Array.from({ length: n }, () => null);
  const out = [];
  while (out.length < n) out.push(...list);
  return out.slice(0, Math.max(n, list.length));
}

// videos — берілсе, серверден сұрамаймыз (кабинетте айдың өз видеолары).
// single — бір ғана пленка; playable — ортадағы видео ойнасын.
export default function FilmStrips({ videos: given = null, single = false, playable = true, className = '' }) {
  const [fetched, setFetched] = useState([]);
  const videos = given || fetched;

  useEffect(() => {
    if (given) return undefined;
    let alive = true;
    fetch(`${api.defaults.baseURL}/tiktok/public/top-videos?limit=24`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => alive && Array.isArray(list) && setFetched(list))
      .catch(() => {});
    return () => { alive = false; };
  }, [given]);

  // Жұп орындағылар — жоғарғы пленкаға, тақ — төменгіге (екеуінде де үздіктер болсын).
  // Сервер әр бөлімнің ең жақсы видеосын міндетті түрде қосады.
  const [top, bottom] = useMemo(() => (single
    ? [fill(videos, MIN_PER_STRIP * 2), []]
    : [fill(videos.filter((_, i) => i % 2 === 0), MIN_PER_STRIP), fill(videos.filter((_, i) => i % 2 === 1), MIN_PER_STRIP)]
  ), [videos, single]);

  if (single) {
    return <Strip items={top} className={`lg-film--single ${className}`} playable={playable} />;
  }
  return (
    <div className={`lg-films ${className}`}>
      <Strip items={top} className="lg-film--a" playable={playable} />
      <Strip items={bottom} className="lg-film--b" offset={3} />
    </div>
  );
}

// Бір пленка. Ішіндегі тізім екі рет қайталанады — шексіз айналу үшін.
function Strip({ items, className, playable = false, offset = 0 }) {
  const ref = useRef(null);
  const [near, setNear] = useState({ active: null, preload: [] });

  // Ортаға жақын кадрларды анықтаймыз (тек ойнайтын пленкада)
  useEffect(() => {
    if (!playable) return undefined;
    const tick = () => {
      const root = ref.current;
      const panel = root?.closest('.lg-right') || root;
      if (!root || !panel) return;
      const pr = panel.getBoundingClientRect();
      const cx = pr.left + pr.width / 2;
      let best = null; let bestD = Infinity; const pre = [];
      root.querySelectorAll('[data-real="1"]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - cx);
        if (d < PRELOAD_PX) pre.push(el.dataset.k);
        if (d < bestD) { bestD = d; best = el.dataset.k; }
      });
      const active = bestD < ACTIVE_PX ? best : null;
      setNear((prev) => (prev.active === active && prev.preload.join() === pre.join() ? prev : { active, preload: pre }));
    };
    tick();
    const t = setInterval(tick, 400);
    return () => clearInterval(t);
  }, [playable, items]);

  const loop = [...items, ...items];
  return (
    <div className={`lg-film ${className}`} ref={ref}>
      <div className="lg-film__track">
        {loop.map((v, i) => {
          const k = `${i}`;
          return (
            <Frame key={k} k={k} video={v} tone={GRADIENTS[(i + offset) % GRADIENTS.length]}
              mount={playable && near.preload.includes(k)} active={playable && near.active === k} />
          );
        })}
      </div>
    </div>
  );
}

function Frame({ k, video, tone, mount, active }) {
  const frame = useRef(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!mount) return undefined;
    const onMsg = (e) => {
      if (e.origin !== PLAYER_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let msg = e.data;
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { return; } }
      if (!msg || !msg['x-tiktok-player']) return;
      if (msg.type === 'onPlayerReady') {
        frame.current?.contentWindow?.postMessage({ type: 'mute', 'x-tiktok-player': true }, PLAYER_ORIGIN);
        frame.current?.contentWindow?.postMessage({ type: 'play', 'x-tiktok-player': true }, PLAYER_ORIGIN);
      }
      if ((msg.type === 'onStateChange' && msg.value === 1)
        || (msg.type === 'onCurrentTime' && msg.value?.currentTime > 0.2)) setPlaying(true);
    };
    window.addEventListener('message', onMsg);
    return () => { window.removeEventListener('message', onMsg); setPlaying(false); };
  }, [mount]);

  const style = { '--a': tone[0], '--b': tone[1] };
  if (!video) return <div className="lg-cell is-empty" style={style} data-k={k} aria-hidden="true"><span className="lg-cell__play" /></div>;
  const cover = coverOf(video);
  const live = active && playing;
  return (
    <a className={`lg-cell ${live ? 'is-live' : ''}`} style={style} data-k={k} data-real="1"
      href={video.url} target="_blank" rel="noreferrer" tabIndex={-1}
      aria-label={`${video.department}, ${fmtCompact(video.views)} қаралым`}>
      {cover && <img src={cover} alt="" loading="lazy" decoding="async" />}
      {mount && (
        <iframe ref={frame} className="lg-cell__video" title="" aria-hidden="true" tabIndex={-1}
          src={`${PLAYER_ORIGIN}/player/v1/${encodeURIComponent(video.id)}?${PLAYER_PARAMS}`}
          allow="autoplay; encrypted-media" />
      )}
      <span className="lg-cell__play" />
      <small>{video.department}</small>
      <b>{fmtCompact(video.views)}</b>
    </a>
  );
}
