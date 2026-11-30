import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import Juz40Logo from '../components/Juz40Logo';
import { IconAlert } from '../components/icons';
import TelegramLinkForm from '../components/TelegramLinkForm';
import { isTelegramWebApp } from '../utils/telegram';
import { fmtCompact } from '../utils/tiktok';
import '../styles/juz40-font.css';
import '../styles/login.css';

// Кіру беті: солда жеңіл градиент фондағы рамкаға алынған форма, оңда —
// қою көгілдір бренд-панель, айдың ең көп қаралған 3 TikTok видеосы және
// «TikTok жарысы». Видеолар логинсіз ашық сұраныстан келеді
// (/api/tiktok/public/top-videos — тек бөлім атауы, қаралым, мұқаба).
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ phone: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);

  // Telegram Mini App ішінде — тар WebView-ге арналған жеке ағын.
  // Барлық hook-тардан КЕЙІН тексеріледі (Rules of Hooks).
  if (isTelegramWebApp()) return <TelegramLinkForm />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await login(form.phone, form.password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Телефон немесе пароль қате');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lg">
      <section className="lg-left">
        <form className="lg-box" onSubmit={handleSubmit}>
          <div className="lg-brand"><Juz40Logo height={24} /><span>Media</span></div>
          <h1>Кабинетке кіру</h1>

          {error && <div className="lg-error" role="alert"><IconAlert width={15} height={15} />{error}</div>}

          <label className="lg-field">
            <span>Телефон немесе логин</span>
            <input type="text" autoComplete="username" value={form.phone} autoFocus
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          </label>

          <label className="lg-field">
            <span>Пароль</span>
            <span className="lg-pass">
              <input type={showPass ? 'text' : 'password'} autoComplete="current-password" value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
              <button type="button" onClick={() => setShowPass((v) => !v)}>{showPass ? 'Жасыру' : 'Көрсету'}</button>
            </span>
          </label>

          <button type="submit" className="lg-submit" disabled={loading}>
            {loading ? <><span className="lg-spin" />Кіруде…</> : 'Кіру'}
          </button>
        </form>
        <small className="lg-copy">© 2026 JUZ40 Online Edu · Толеухан Жеңіс</small>
      </section>

      <BrandPanel />
    </div>
  );
}

// Оң жақ панель: айдың топ-3 видеосы телефон түрінде (ортада — №1)
function BrandPanel() {
  const [videos, setVideos] = useState([]);

  useEffect(() => {
    let alive = true;
    fetch(`${api.defaults.baseURL}/tiktok/public/top-videos`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => alive && Array.isArray(list) && setVideos(list.slice(0, 3)))
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Көрсету реті: №2 · №1 · №3. Видео аз болса — бос телефон (безендіру)
  const slots = [videos[1], videos[0], videos[2]];
  const ranks = [2, 1, 3];

  return (
    <aside className="lg-right" aria-label="TikTok жарысы">
      <div className="lg-grid" />
      <div className="lg-glow" />
      <svg className="lg-bigz" viewBox="0 0 60 72" fill="currentColor" aria-hidden="true">
        <path d="M41.282 47.998H14.236L47.181 14.482V0H0V12.001H32.945L1.73 43.757C.625 44.881 0 46.407 0 47.998V54.675C0 57.614 2.344 59.999 5.234 59.999H41.282V72H53.079V36.003H41.282Z" />
      </svg>
      <div className="lg-stage">
        {slots.map((v, i) => <Phone key={i} video={v} rank={ranks[i]} pos={i} />)}
      </div>
      <h2 className="lg-title">TikTok <em>жарысы</em></h2>
    </aside>
  );
}

function Phone({ video, rank, pos }) {
  const cls = `lg-phone lg-phone--${pos}`;
  if (!video) return <div className={`${cls} is-empty`} aria-hidden="true"><span className="lg-play" /></div>;
  const cover = video.hasCover ? `${api.defaults.baseURL}/tiktok/covers/${encodeURIComponent(video.id)}` : null;
  return (
    <a className={cls} href={video.url} target="_blank" rel="noreferrer" aria-label={`${rank}-орын: ${video.department}, ${fmtCompact(video.views)} қаралым`}>
      {cover && <img src={cover} alt="" loading="lazy" decoding="async" />}
      <span className={`lg-rank ${rank === 1 ? 'is-gold' : ''}`}>{rank}</span>
      <span className="lg-play" />
      <small>{video.department}</small>
      <b>{fmtCompact(video.views)}</b>
    </a>
  );
}
