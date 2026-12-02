import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import MediaLogo from '../../components/MediaLogo';
import { monthLabel, shiftMonth, currentMonth, fmtCompact, fmtInt, fmtDateTime } from '../../utils/tiktok';
import { deptColor } from '../../utils/deptColor';
import DeptAvatar from './DeptAvatar';
import MagicFilm from '../../components/MagicFilm';
import { AvatarContext, coverUrl } from './avatarContext';
import '../../styles/juz40-font.css';
import '../../styles/overview.css';
import '../../styles/report.css';
import '../../styles/cinema.css';

// Сервер бос болмаса (429, 5xx) немесе желі үзілсе, өзі 3 рет қайталайды.
// Кідіріс кездейсоқ: бәрі қайтадан бір сәтте соқпасын.
async function fetchRetry(url, wanted) {
  for (let i = 0; ; i += 1) {
    const r = await fetch(url).catch((e) => e);
    const busy = r instanceof Error || r.status === 429 || r.status >= 500;
    if (!busy || i === 3 || !wanted()) {
      if (r instanceof Error) throw r;
      return r;
    }
    await new Promise((ok) => setTimeout(ok, 1500 * 2 ** i * (0.7 + Math.random() * 0.6)));
  }
}

// TikTok жарысының ашық есебі: /r/:token. Логинсіз, тек TikTok-та ашық
// сандар — видео, қаралым, жариялау күндері, видеолардың сілтемелері.
// Ұпай мен жюри бағасы мұнда жоқ. /r/:token#username — бірден сол бөлім.
export default function PublicReport() {
  const { token } = useParams();
  const [params, setParams] = useSearchParams();
  const thisMonth = currentMonth();
  const month = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : thisMonth;
  // Жауап қай ай/токенге тиесілі екенін сақтаймыз — ай ауысқанда ескісі көрінбейді
  const key = `${token}|${month}`;
  const [result, setResult] = useState({ key: null, data: null, error: '' });
  const data = result.key === key ? result.data : null;
  const error = result.key === key ? result.error : '';
  const [open, setOpen] = useState(() => decodeURIComponent((window.location.hash || '').slice(1)) || null);
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchRetry(`${api.defaults.baseURL}/tiktok/public/report/${encodeURIComponent(token)}?month=${month}`, () => alive)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || 'Есепті ашу мүмкін болмады');
        return body;
      })
      .then((d) => alive && setResult({ key, data: d, error: '' }))
      .catch((e) => alive && setResult({ key, data: null, error: e.message }));
    return () => { alive = false; };
  }, [key, token, month]);

  // Сілтемеде #бөлім болса — сол картаға жылжимыз
  useEffect(() => {
    if (!data || !open) return;
    const el = document.getElementById(`d-${open}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [data, open]);

  // Пленка: әр бөлімнің ең көп қаралған видеосы, сосын жалпы топ (ең көбі 24)
  const filmVideos = useMemo(() => {
    if (!data) return [];
    const all = data.departments.flatMap((d) => d.videos.map((v) => ({ ...v, department: d.name, deptId: d.id })))
      .sort((a, b) => b.views - a.views);
    const seen = new Set();
    const best = all.filter((v) => (seen.has(v.deptId) ? false : seen.add(v.deptId)));
    const rest = all.filter((v) => !best.includes(v));
    return [...best, ...rest].slice(0, 24).sort((a, b) => b.views - a.views);
  }, [data]);
  const maxViews = useMemo(() => Math.max(1, ...(data?.departments || []).map((d) => d.totalViews)), [data]);

  const avatars = useMemo(() => Object.fromEntries((data?.departments || [])
    .filter((d) => d.avatarVersion).map((d) => [d.id, d.avatarVersion])), [data]);

  const toggle = (username) => {
    const next = open === username ? null : username;
    setOpen(next);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${next ? `#${next}` : ''}`);
  };

  const copyLink = async (username) => {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}#${username}`;
    try { await navigator.clipboard.writeText(url); } catch { /* көшіру мүмкін болмаса — үнсіз */ }
    setCopied(username);
    setTimeout(() => setCopied((c) => (c === username ? null : c)), 1600);
  };

  const setMonth = (m) => {
    const next = new URLSearchParams(params);
    next.set('month', m);
    setParams(next, { replace: true });
  };

  return (
    <AvatarContext.Provider value={avatars}>
      <div className="cine">
      <div className="tt-page rp">
        <section className="rp-hero">
          {(data || error) && <MagicFilm videos={filmVideos} />}
          <header className="rp-top">
            <div className="rp-brand"><MediaLogo height={26} tone="light" /></div>
            <div className="tt-month rp-month" aria-label="Ай">
              <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Алдыңғы ай">‹</button>
              <span>{monthLabel(month)}</span>
              <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} aria-label="Келесі ай">›</button>
            </div>
          </header>
          <div className="rp-hero__inner">
            <h1>TikTok <em>жарысы</em>{data?.finished ? <span className="rp-final">Қорытынды</span> : null}</h1>
            {data && !data.finished && <p className="rp-note">Ұпайлар мен орындар ай біткен соң ашылады</p>}
            {data && (
              <dl className="rp-totals">
                <div><dt>Видео</dt><dd>{fmtInt(data.totals.videos)}</dd></div>
                <div><dt>Қаралым</dt><dd>{fmtCompact(data.totals.views)}</dd></div>
                <div><dt>Бөлім</dt><dd>{data.departments.length}</dd></div>
                <div><dt>{data.isCurrent ? 'Өткен күн' : 'Айдағы күн'}</dt><dd>{data.workdays}</dd></div>
              </dl>
            )}
          </div>
        </section>

        <main className="rp-main">
          {error ? (
            <div className="rp-empty">{error}</div>
          ) : !data ? (
            <div className="ov sk" aria-busy="true"><div className="sk-block" style={{ height: 420 }} /></div>
          ) : (
            <>
              <ul className="rp-list">
                {data.departments.map((d) => {
                  const isOpen = open === d.username;
                  return (
                    <li key={d.id} id={`d-${d.username}`} className={`rp-dept ${isOpen ? 'is-open' : ''}`} style={{ '--c': deptColor(d.id) }}>
                      <button type="button" className={`rp-dept__row ${d.result ? 'has-result' : ''}`} onClick={() => toggle(d.username)} aria-expanded={isOpen}>
                        {d.result && <span className={`rp-place ${d.result.place <= 3 ? `is-${d.result.place}` : ''}`}>{d.result.place}</span>}
                        <DeptAvatar id={d.id} name={d.name} size={40} />
                        <span className="rp-dept__name">
                          <b>{d.name}</b><small>@{d.username}</small>
                          <span className="rp-share" title={`Қаралым: ${fmtInt(d.totalViews)}`}><i style={{ width: `${(d.totalViews / maxViews) * 100}%` }} /></span>
                        </span>
                        <span className="rp-stat"><b>{d.videoCount}</b><small>видео</small></span>
                        <span className="rp-stat"><b>{fmtCompact(d.totalViews)}</b><small>қаралым</small></span>
                        <span className="rp-stat rp-stat--hide"><b>{fmtCompact(d.avgViews)}</b><small>орташа</small></span>
                        <span className="rp-stat rp-stat--hide"><b>{d.postedWorkdays}/{d.totalWorkdays}</b><small>күн</small></span>
                        {d.result && <span className="rp-stat rp-score"><b>{d.result.total.toFixed(1)}</b><small>ұпай</small></span>}
                        <span className="rp-chev" aria-hidden="true">›</span>
                      </button>
                      {isOpen && (
                        <div className="rp-videos">
                          {d.result && (
                            <div className="rp-parts">
                              <span>Тұрақтылық <b>{d.result.stability.toFixed(1)}</b></span>
                              <span>Статистика <b>{d.result.statistics.toFixed(1)}</b></span>
                              <span>Жюри <b>{d.result.jury.toFixed(1)}</b></span>
                              {d.result.bonus > 0 && <span>Бонус <b>+{d.result.bonus.toFixed(1)}</b></span>}
                            </div>
                          )}
                          <div className="rp-videos__bar">
                            <span>{d.videoCount ? `${d.videoCount} видео, жаңасынан бастап` : 'Бұл айда видео жоқ'}</span>
                            <button type="button" className="rp-copy" onClick={() => copyLink(d.username)}>
                              {copied === d.username ? 'Көшірілді ✓' : 'Бөлімнің сілтемесін көшіру'}
                            </button>
                          </div>
                          {d.videos.length > 0 && (
                            <div className="rp-grid">
                              {d.videos.map((v, i) => (
                                <a key={v.id} className="rp-vid" href={v.url} target="_blank" rel="noreferrer"
                                  style={{ '--t2': i % 2 ? '#111827' : '#f59e0b' }} title={fmtDateTime(v.postedAt)}>
                                  {v.hasCover && <img src={coverUrl(v.id)} alt="" loading="lazy" decoding="async" />}
                                  <svg className="rp-vid__play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                                  <span className="rp-vid__date">{fmtDateTime(v.postedAt).split(',')[0]}</span>
                                  <span className="rp-vid__views">{fmtCompact(v.views)}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </main>
      </div>
      </div>
    </AvatarContext.Provider>
  );
}
