import { useMemo } from 'react';
import { daysOfMonth, postingMatrix, fmtInt, WEEKDAYS_SHORT } from '../../utils/tiktok';
import { deptColor } from '../../utils/deptColor';
import DeptAvatar from './DeptAvatar';

// Бөлім × күн торы: видео шыққан күн — бөлім түсімен (саны жазылады),
// өтіп кеткен күні видео жоқ — ақшыл қызыл. Жексенбі тұрақтылыққа
// саналмайды: видеосы болса көрсетіледі, бірақ күн болып есептелмейді.
export default function PostingCalendar({ data }) {
  const days = useMemo(() => daysOfMonth(data.month), [data.month]);
  const matrix = useMemo(() => postingMatrix(data.videos.filter((v) => !v.isTeam)), [data.videos]);
  const today = data.window.effectiveEnd;
  const max = Math.max(1, ...Object.values(matrix).flatMap((row) => Object.values(row).map((c) => c.count)));

  return (
    <section className="qz-card" aria-label="Тұрақтылық күнтізбесі">
      <div className="qz-card__head">
        <h2>Тұрақтылық күнтізбесі</h2>
        <span className="qz-card__sub">Ұпай: видео шыққан күн ÷ айдың өткен күні × 10 (жексенбі саналмайды)</span>
      </div>
      <div className="tt-cal-wrap" style={{ padding: '10px 12px 4px' }}>
        <table className="tt-cal">
          <thead>
            <tr>
              <th className="tt-cal__name" />
              {days.map((d) => (
                <th key={d.iso} className={d.weekday === 0 ? 'is-weekend' : ''} title={WEEKDAYS_SHORT[d.weekday]}>
                  <div>{WEEKDAYS_SHORT[d.weekday]}</div>
                  <div>{d.day}</div>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {data.leaderboard.map((r) => (
              <tr key={r.departmentId}>
                <th className="tt-cal__name" scope="row"><span><DeptAvatar id={r.departmentId} name={r.name} size={24} />{r.name}</span></th>
                {days.map((d) => {
                  const cell = matrix[r.departmentId]?.[d.iso];
                  const future = d.iso > today;
                  const cls = ['tt-cell'];
                  if (future) cls.push('is-future');
                  if (!cell && !future && d.weekday !== 0) cls.push('is-miss');
                  const pct = cell ? Math.round(45 + 55 * (cell.count / max)) : 0;
                  return (
                    <td key={d.iso} className={cls.join(' ')}
                      style={cell ? { background: `color-mix(in srgb, ${deptColor(r.departmentId)} ${pct}%, transparent)`, opacity: d.weekday === 0 ? 0.4 : 1 } : undefined}
                      title={cell ? `${d.iso}: ${cell.count} видео, ${fmtInt(cell.views)} қаралым${d.weekday === 0 ? ' (жексенбі, саналмайды)' : ''}` : `${d.iso}: видео жоқ`}>
                      {cell ? cell.count : ''}
                    </td>
                  );
                })}
                <td className="tt-cal__score">{r.scores?.stability ?? r.auto.stability} <small className="tt-pending">({r.postedWorkdays}/{r.totalWorkdays})</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tt-legend">
        <span><i style={{ background: 'var(--pg-ink)', opacity: 0.6 }} />видео шықты (сан — нешеу, түсі — бөлімнің түсі)</span>
        <span><i className="tt-cell is-miss" style={{ width: 12, height: 12 }} />видео жоқ күн</span>
        <span>көмескі — жексенбі, тұрақтылыққа саналмайды</span>
      </div>
    </section>
  );
}
