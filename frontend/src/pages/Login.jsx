import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import MediaLogo from '../components/MediaLogo';
import { IconAlert } from '../components/icons';
import TelegramLinkForm from '../components/TelegramLinkForm';
import { isTelegramWebApp } from '../utils/telegram';
import FilmStrips from '../components/FilmStrips';
import DeptTikToks from '../components/DeptTikToks';
import WelcomeIntro from '../components/WelcomeIntro';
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
  // Кіру сәтті болса: алдымен шоқжұлдыз сәлемдесуі, сосын кабинет
  const [welcome, setWelcome] = useState(null);
  const enter = useCallback(() => navigate('/dashboard'), [navigate]);

  // Telegram Mini App ішінде — тар WebView-ге арналған жеке ағын.
  // Барлық hook-тардан КЕЙІН тексеріледі (Rules of Hooks).
  if (isTelegramWebApp()) return <TelegramLinkForm />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await login(form.phone, form.password);
      let user = {};
      try { user = JSON.parse(localStorage.getItem('user') || '{}'); } catch { /* бос */ }
      setWelcome({ name: user.fullName || user.username || '' });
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
          <div className="lg-brand"><MediaLogo height={30} tone="dark" /></div>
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
        <small className="lg-copy">© 2026 JUZ40 Online Edu</small>
      </section>

      <BrandPanel />
      {welcome && <WelcomeIntro name={welcome.name} onDone={enter} />}
    </div>
  );
}

// Оң жақ панель: айдың видеолары екі кино пленкасында айқасып жылжиды
function BrandPanel() {
  return (
    <aside className="lg-right" aria-label="TikTok жарысы">
      <div className="lg-grid" />
      <div className="lg-glow" />
      <FilmStrips />
      <div className="lg-mark"><MediaLogo height={24} tone="light" /></div>
      <div className="lg-bottom">
        <h2 className="lg-title">TikTok <em>жарысы</em></h2>
        <DeptTikToks />
      </div>
    </aside>
  );
}
