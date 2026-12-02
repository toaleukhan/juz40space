import { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { startFilm } from '../utils/magicFilm';
import FilmStrips from './FilmStrips';
import beam from '../assets/hero/beam.mp4';
import beamPoster from '../assets/hero/beam.jpg';
import '../styles/magicFilm.css';

// Кабинет шапкасының фоны: прожектор сәулесі (видео) және ауада ширатылған
// 3D пленка. Пленка кадрларында — бөлімдердің нақты видеолары; кадрды басса,
// видео TikTok-та ашылады. Айда видео аз болса, ашық хиттермен толықтырамыз.

const MIN_FRAMES = 6;
const coverOf = (v) => (v.hasCover ? `${api.defaults.baseURL}/tiktok/covers/${encodeURIComponent(v.id)}?c=1` : null);

export default function MagicFilm({ videos }) {
  const canvas = useRef(null);
  const [extra, setExtra] = useState([]);
  const [failed, setFailed] = useState(false);
  const own = videos.filter((v) => v.hasCover);
  const enough = own.length >= MIN_FRAMES;

  useEffect(() => {
    if (enough) return undefined;
    let alive = true;
    fetch(`${api.defaults.baseURL}/tiktok/public/top-videos?limit=24`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => alive && Array.isArray(list) && setExtra(list.filter((v) => v.hasCover)))
      .catch(() => {});
    return () => { alive = false; };
  }, [enough]);

  const seen = new Set(own.map((v) => v.id));
  const list = (enough ? own : [...own, ...extra.filter((v) => !seen.has(v.id))]).slice(0, 18);
  // Минут сайынғы жаңару пленканы қайта құрмасын: тек құрамы өзгергенде
  const key = JSON.stringify(list.map((v) => [v.id, v.department, v.views, v.url, coverOf(v)]));

  useEffect(() => {
    const items = JSON.parse(key).map(([id, department, views, url, cover]) => ({ id, department, views, url, cover }));
    if (!canvas.current || !items.length) return undefined;
    try {
      return startFilm(canvas.current, items, { onFail: () => setFailed(true) });
    } catch {
      const t = setTimeout(() => setFailed(true), 0); // WebGL жоқ — қарапайым пленка
      return () => clearTimeout(t);
    }
  }, [key]);

  return (
    <>
      <div className="mf" aria-hidden="true">
        <img className="mf__beam" src={beamPoster} alt="" />
        <video className="mf__beam" src={beam} autoPlay muted loop playsInline />
        {!failed && <canvas ref={canvas} className="mf__film" />}
        <span className="mf__shade" />
      </div>
      {failed && list.length > 0 && <FilmStrips videos={list} single playable={false} className="th-film" />}
    </>
  );
}
