import { useEffect, useState } from 'react';
import api from '../services/api';
import { deptColor, initials } from '../utils/deptColor';

// Кіру бетіндегі бөлімдердің TikTok парақшалары (басса — TikTok ашылады).
// Сонымен бірге Google үшін Organization құрылымдық деректерін (sameAs —
// барлық TikTok парақшалары) бетке қосады.
export default function DeptTikToks() {
  const [list, setList] = useState([]);

  useEffect(() => {
    let alive = true;
    fetch(`${api.defaults.baseURL}/tiktok/public/departments`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => alive && Array.isArray(d) && setList(d))
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!list.length) return undefined;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'JuzMedia',
      alternateName: 'JUZ40 Media',
      url: 'https://www.juz40.space/',
      logo: 'https://www.juz40.space/icon-512.png',
      sameAs: list.map((d) => d.url),
    });
    document.head.appendChild(el);
    return () => el.remove();
  }, [list]);

  if (!list.length) return null;
  return (
    <nav className="lg-tiks" aria-label="Бөлімдердің TikTok парақшалары">
      {list.map((d) => {
        const c = deptColor(d.id);
        return (
          <a key={d.id} href={d.url} target="_blank" rel="noreferrer" title={`@${d.username}`} style={{ '--c': c }}>
            {d.avatarVersion
              ? <img src={`${api.defaults.baseURL}/tiktok/avatars/${d.id}?v=${d.avatarVersion}`} alt="" loading="lazy" width="22" height="22" />
              : <i>{initials(d.name)}</i>}
            <span>{d.name}</span>
          </a>
        );
      })}
    </nav>
  );
}
