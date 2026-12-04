import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { IconUser, IconCalendar, IconVideo, IconUsers, IconChart, IconBolt, IconMic, IconTikTok } from './icons';
import { getCurrentFilter } from './WeekBookingCalendar';
import { LOGO_PATHS, LOGO_VIEWBOX } from '../utils/juz40LogoPaths';
import '../styles/juz40-font.css';
import '../styles/shell.css';

// Бұрын бұл сол жақтағы рельс-сайдбар еді. Енді медиа кабинетіндегідей
// жоғарғы «капсула» панель + бөлімнің кино-шапкасы. Атауы өзгермеді: әр
// бет <Sidebar />-ды өзі салады, беттерге тиіспеу үшін.

// Жол → шапканың мазмұны. Ең ұзын сәйкестік жеңеді.
const HEROES = [
  { path: '/schedule', title: 'Сабақ кестесі', text: 'Аптаның барлық сабағы мен СТ уақыттары бір жерде.' },
  { path: '/my-schedule', title: 'Менің кестем', text: 'Осы аптадағы сабақтарыңыз.' },
  { path: '/st-recordings', title: 'СТ жазбалар', text: 'Сабақ тапсыру жазбалары, бағалар мен ескертулер.' },
  { path: '/review', title: 'СТ бағалау', text: 'Видеоны көріп, уақыт белгісімен ескерту қалдырыңыз.' },
  { path: '/curators', title: 'Кураторлар базасы', text: 'Барлық куратор, ағын және байланыс бір тізімде.' },
  { path: '/dashboard', title: 'Дэшборд', text: 'Кураторлар мен пәндердің көрсеткіштері.' },
  { path: '/profile', title: 'Менің профилім', text: 'Профиль және СТ жазбаларыңыздың тарихы.' },
  { path: '/quizzes', title: 'Викторина', text: 'Тірі викториналарды құрып, сабақта ойнатыңыз.' },
  { path: '/games', title: 'Ойын нәтижесі', text: 'Ойыншылар, ұпайлар және сұрақтар бойынша талдау.' },
  { path: '/custdev', title: 'CustDev', text: 'Сұхбаттарды протокол мен талдауға айналдыру.' },
];
const heroFor = (pathname) => HEROES
  .filter((h) => pathname === h.path || pathname.startsWith(`${h.path}/`))
  .sort((a, b) => b.path.length - a.path.length)[0] || { title: 'JUZ40 Space', text: '' };

function useUser() {
  try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
}

function linksFor(user) {
  // Сілтеме әрқашан БҮГІНГІ аптаға апарады (бұрын month=1&week=1 қатып
  // жазылған еді, куратор ескі аптаға тіркеліп қалатын).
  const { monthNum, weekNum } = getCurrentFilter();
  const stLink = `/st-recordings?subject=${user.subject || 'ФИЗ'}&stream=${user.streamId || '01'}&month=${monthNum}&week=${weekNum}`;
  switch (user.role) {
    case 'media': return [{ to: '/tiktok', label: 'TikTok жарысы', Icon: IconTikTok }];
    case 'teacher': return [
      { to: '/my-schedule', label: 'Менің кестем', Icon: IconCalendar },
      { to: '/quizzes', label: 'Викторина', Icon: IconBolt },
    ];
    case 'curator':
    case 'coordinator': return [
      { to: '/profile', label: 'Профиль', Icon: IconUser },
      { to: stLink, label: user.role === 'curator' ? 'СТ запись' : 'СТ жазбалар', Icon: IconVideo },
      { to: '/schedule', label: 'Сабақ кестесі', Icon: IconCalendar },
      { to: '/quizzes', label: 'Викторина', Icon: IconBolt },
    ];
    default: return [
      { to: '/schedule', label: 'Кесте', Icon: IconCalendar },
      { to: '/st-recordings', label: 'СТ жазбалар', Icon: IconVideo },
      { to: '/curators', label: 'Кураторлар', Icon: IconUsers },
      { to: '/dashboard', label: 'Дэшборд', Icon: IconChart },
      { to: '/quizzes', label: 'Викторина', Icon: IconBolt },
      { to: '/custdev', label: 'CustDev', Icon: IconMic },
    ];
  }
}

const ROLE_LINE = { media: 'Media team тимлиді', teacher: 'Мұғалім', curator: 'Куратор', coordinator: 'Координатор' };

function Wordmark() {
  return (
    <svg viewBox={`0 0 ${LOGO_VIEWBOX.w} ${LOGO_VIEWBOX.h}`} fill="currentColor" aria-hidden="true">
      {LOGO_PATHS.map((d) => <path key={d.slice(0, 24)} d={d} fillRule="evenodd" />)}
    </svg>
  );
}

function Star() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
    </svg>
  );
}

// Шапканың фоны: түнгі аспан мен ақырын жарқырайтын жұлдыздар
const SKY = Array.from({ length: 46 }, (_, i) => {
  const r = (k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  return { left: `${r(1) * 100}%`, top: `${r(2) * 80}%`, s: r(3) < 0.2 ? 3 : 2, d: `${r(4) * 4}s` };
});

function HeroSky() {
  return (
    <div className="js-hero__media" aria-hidden="true">
      {SKY.map((s, i) => <i key={i} style={{ left: s.left, top: s.top, width: s.s, height: s.s, animationDelay: s.d }} />)}
    </div>
  );
}

export default function Sidebar() {
  const user = useUser();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const links = linksFor(user);
  const hero = heroFor(pathname);
  const name = user.fullName || user.username || '';
  const firstName = name.trim().split(/\s+/)[1] || name.trim().split(/\s+/)[0] || '';
  const [open, setOpen] = useState(null); // 'profile' | 'mobile' | null
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(null); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  // СТ сілтемесінде query бар: белсенділікті тек жолы бойынша анықтаймыз
  const isOn = (to) => {
    const p = to.split('?')[0];
    return pathname === p || pathname.startsWith(`${p}/`);
  };
  const navLinks = links.map(({ to, label, Icon }) => (
    <NavLink key={to} to={to} className={() => (isOn(to) ? 'is-on' : '')} aria-current={isOn(to) ? 'page' : undefined}
      onClick={() => setOpen(null)}>
      <Icon />{label}
    </NavLink>
  ));

  return (
    <div className="js-shell">
      <div className="js-bar-wrap">
        <header className="js-bar" ref={ref}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button type="button" className="js-burger" aria-label="Мәзір" aria-expanded={open === 'mobile'}
              onClick={() => setOpen((o) => (o === 'mobile' ? null : 'mobile'))}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                <path d="M3 5h14M3 10h10M3 15h14" />
              </svg>
            </button>
            <NavLink to="/" className="js-brand" aria-label="JUZ40 Space, басты бет">
              <Wordmark /><i /><span>Space</span>
            </NavLink>
          </div>

          <nav className="js-nav" aria-label="Бөлімдер">{navLinks}</nav>

          <div className="js-right">
            <div className="js-dd">
              <button type="button" className="js-avatar" aria-haspopup="menu" aria-expanded={open === 'profile'} aria-label="Профиль"
                onClick={() => setOpen((o) => (o === 'profile' ? null : 'profile'))}>
                {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : (name.trim()[0] || 'J').toUpperCase()}
              </button>
              {open === 'profile' && (
                <div className="js-menu" role="menu">
                  <div className="js-me"><b>{name}</b><small>{ROLE_LINE[user.role] || 'Басқарушы'}</small></div>
                  <button type="button" role="menuitem" onClick={logout}>Шығу</button>
                </div>
              )}
            </div>
          </div>

          {open === 'mobile' && <nav className="js-sheet" aria-label="Бөлімдер">{navLinks}</nav>}
        </header>
      </div>

      <section className="js-hero">
        <HeroSky />
        <span className="js-hero__shade" />
        <div className="js-hero__inner" key={pathname}>
          <span className="js-hero__eyebrow"><Star />{firstName ? `Сәлем, ${firstName}` : 'JUZ40 Space'}</span>
          <h1>{hero.title}</h1>
          {hero.text && <p>{hero.text}</p>}
        </div>
      </section>
    </div>
  );
}
