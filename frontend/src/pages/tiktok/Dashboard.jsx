import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api';
import { tiktok } from '../../services/tiktokApi';
import { fmtCompact, monthLabel, shiftMonth, MONTHS_KK } from '../../utils/tiktok';
import { monthStats, change, dailyCounts, idleDays, workdaysLeft } from '../../utils/dashboard';
import { deptColor } from '../../utils/deptColor';
import Avatar from './DeptAvatar';
import { Movement } from './LiveBits';
import BadgeIcon from './BadgeIcon';

// «Басты» қойындысы: кабинетке кіргенде бірінші көретін бет.
// Сұрақтары: бүгін не болып жатыр, өткен аймен салыстырғанда қалай,
// кім алда, кімге назар аудару керек?

const WEEKDAYS = ['Жексенбі', 'Дүйсенбі', 'Сейсенбі', 'Сәрсенбі', 'Бейсенбі', 'Жұма', 'Сенбі'];
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const coverOf = (v) => (v.hasCover ? `${api.defaults.baseURL}/tiktok/covers/${encodeURIComponent(v.id)}` : null);

export default function Dashboard({ data, month, onTab, onImage }) {
  const [prev, setPrev] = useState(null);
  useEffect(() => {
    let alive = true;
    tiktok.overview(shiftMonth(month, -1)).then((d) => alive && setPrev(d)).catch(() => {});
    return () => { alive = false; };
  }, [month]);

  const isCurrent = data.window.isCurrent;
  const today = isCurrent ? data.window.effectiveEnd : data.allDays.end;
  const dayNo = Number(today.slice(8, 10));
  const own = useMemo(() => data.videos.filter((v) => !v.isTeam), [data.videos]);
  const rows = data.leaderboard;
  const deptName = useMemo(() => Object.fromEntries(data.departments.map((d) => [d.id, d.name])), [data.departments]);

  const now = monthStats(own, dayNo);
  const before = prev ? monthStats(prev.videos, dayNo) : null;
  const days = dailyCounts(month, own);
  const maxDay = Math.max(1, ...days.map((d) => d.count));
  const posted = rows.filter((r) => r.postedToday).length;
  const idle = idleDays(rows.map((r) => r.departmentId), [...(prev?.videos || []), ...data.videos], today);
  const quiet = rows.filter((r) => idle[r.departmentId] === null || idle[r.departmentId] >= 3)
    .sort((a, b) => (idle[b.departmentId] ?? 99) - (idle[a.departmentId] ?? 99));
  const notToday = rows.filter((r) => !r.postedToday);
  const hits = [...own].sort((a, b) => b.views - a.views).slice(0, 4);
  const [, m, d] = today.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];

  // Айдың алғашқы күндері: өткен айдың қорытындысы
  const prevWinners = prev?.leaderboard.filter((r) => r.place === 1) || [];
  const showRecap = isCurrent && dayNo <= 5 && prevWinners.length > 0;

  return (
    <div className="ov db">
      <div className="db-hello">
        <div>
          <small>{isCurrent ? `${weekday}, ${d} ${MONTHS_KK[m - 1].toLowerCase()}` : monthLabel(month)}</small>
          <h2>
            {isCurrent
              ? <>Бүгін <em>{posted}/{rows.length}</em> бөлім видео салды</>
              : <>Ай қорытындысы: <em>{now.videos}</em> видео</>}
          </h2>
        </div>
        {isCurrent && <div className="db-left"><b>{workdaysLeft(month, today)}</b><span>жұмыс күні<br />қалды</span></div>}
      </div>

      {showRecap && (
        <section className="db-recap">
          <span className="db-recap__cup"><BadgeIcon name="record" size={22} /></span>
          <div>
            <small>{monthLabel(prev.month)} қорытындысы</small>
            <b>{prevWinners.slice(0, 3).map((w) => w.name).join(', ')}{prevWinners.length > 3 ? ` +${prevWinners.length - 3} бөлім` : ''} — {r1(prevWinners[0].total)} ұпай</b>
          </div>
          <button type="button" className="db-btn" onClick={() => onImage(prev)}>Суретін алу</button>
        </section>
      )}

      <div className="db-kpis">
        <Kpi label="Видео" value={now.videos} delta={before && change(now.videos, before.videos)} />
        <Kpi label="Қаралым" value={fmtCompact(now.views)} delta={before && change(now.views, before.views)} />
        <Kpi label="Лүпіл" value={fmtCompact(now.likes)} delta={before && change(now.likes, before.likes)} />
        <Kpi label="15K+ хит" value={now.hits} note={before ? `өткен айдың осы кезінде ${before.hits}` : null} />
      </div>
      {before && <p className="db-hint">Салыстыру: {monthLabel(prev.month)}, алғашқы {dayNo} күн</p>}

      <div className="db-grid">
        <section className="ov-card db-card">
          <header className="db-card__head"><h3>Күн сайынғы видео</h3><span>{now.videos} видео</span></header>
          <div className="db-chart" role="img" aria-label="Ай күндері бойынша видео саны">
            {days.map((x) => (
              <div key={x.iso} className={`db-bar${x.weekend ? ' is-off' : ''}${x.iso === today && isCurrent ? ' is-today' : ''}${x.iso > today ? ' is-future' : ''}`}
                title={`${x.day}-күн: ${x.count} видео`}>
                <i style={{ height: `${(x.count / maxDay) * 100}%` }} />
                {(x.day === 1 || x.day % 5 === 0) && <span>{x.day}</span>}
              </div>
            ))}
          </div>
        </section>

        <section className="ov-card db-card">
          <header className="db-card__head"><h3>Көшбасшылар</h3>
            <button type="button" className="db-link" onClick={() => onTab('rating')}>Толық рейтинг →</button></header>
          <ol className="db-top">
            {rows.slice(0, 5).map((r) => (
              <li key={r.departmentId} style={{ '--c': deptColor(r.departmentId) }}>
                <span className="db-top__n">{r.place}</span>
                <Avatar id={r.departmentId} name={r.name} size={28} live={r.postedToday} />
                <span className="db-top__name">{r.name} <Movement row={r} /></span>
                <b>{r1(r.total)}</b>
              </li>
            ))}
          </ol>
        </section>

        <section className="ov-card db-card">
          <header className="db-card__head"><h3>Назар аудару керек</h3></header>
          <ul className="db-warn">
            {quiet.slice(0, 4).map((r) => (
              <li key={r.departmentId}><i className="is-bad" />{r.name}: {idle[r.departmentId] === null ? 'әлі видео жоқ' : `${idle[r.departmentId]} күннен бері видео жоқ`}</li>
            ))}
            {isCurrent && notToday.length > 0 && (
              <li><i className="is-warn" />Бүгін видео салмағандар: {notToday.length} бөлім</li>
            )}
            {!quiet.length && (!isCurrent || !notToday.length) && <li><i className="is-ok" />Бәрі тұрақты жұмыс істеп жатыр</li>}
            {data.lastSync?.finishedAt && <li className="db-warn__muted">Деректер жаңартылды: {new Date(data.lastSync.finishedAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</li>}
          </ul>
        </section>

        <section className="ov-card db-card">
          <header className="db-card__head"><h3>Айдың хиттері</h3>
            <button type="button" className="db-link" onClick={() => onTab('videos')}>Барлық видео →</button></header>
          {hits.length ? (
            <div className="db-hits">
              {hits.map((v) => (
                <a key={v.id} href={v.url} target="_blank" rel="noreferrer" className="db-hit" style={{ '--c': deptColor(v.departmentId) }}>
                  {coverOf(v) && <img src={coverOf(v)} alt="" loading="lazy" />}
                  <span><b>{fmtCompact(v.views)}</b>{deptName[v.departmentId]}</span>
                </a>
              ))}
            </div>
          ) : <p className="db-empty">Бұл айда әзірге видео жоқ</p>}
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, delta, note }) {
  return (
    <div className="db-kpi">
      <small>{label}</small>
      <b>{value}</b>
      {delta !== null && delta !== undefined
        ? <span className={delta >= 0 ? 'is-up' : 'is-down'}>{delta >= 0 ? '↑' : '↓'} {Math.abs(delta)}% өткен аймен</span>
        : <span>{note || ' '}</span>}
    </div>
  );
}
