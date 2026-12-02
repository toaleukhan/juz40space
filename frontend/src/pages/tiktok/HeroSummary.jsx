import { fmtCompact, fmtInt, sumBy } from '../../utils/tiktok';
import DeptAvatar from './DeptAvatar';

// Қою шапкадағы көшбасшы жолы: ава, «… көш бастап тұр», айдың сандары
// және ай барысы. Рейтинг қойындысында ғана.
export default function HeroSummary({ data }) {
  const own = data.videos.filter((v) => !v.isTeam);
  const a = data.leaderboard[0];
  if (!a) return null;
  const win = data.window;
  const monthDays = daysIn(data.allDays);
  const passed = Number(win.effectiveEnd.slice(8, 10));
  return (
    <div className="th-lead">
      <h2>
        <DeptAvatar id={a.departmentId} name={a.name} size={56} live={a.postedToday} />
        <span><b>{a.name}</b> <em>{win.isCurrent ? 'көш бастап тұр' : 'айдың жеңімпазы'}</em></span>
      </h2>
      <div className="th-lead__side">
        <dl>
          <div><dt>Видео</dt><dd>{fmtInt(own.length)}</dd></div>
          <div><dt>Қаралым</dt><dd>{fmtCompact(sumBy(own, 'views'))}</dd></div>
          <div><dt>15K+ хит</dt><dd>{own.filter((v) => v.views >= 15000).length}</dd></div>
        </dl>
        {win.isCurrent && monthDays > 0 && (
          <div className="th-progress" title="Айдың өткен күндері">
            <i><b style={{ width: `${Math.min(100, (passed / monthDays) * 100)}%` }} /></i>
            <span>{passed}/{monthDays} күн</span>
          </div>
        )}
      </div>
    </div>
  );
}

function daysIn(range) {
  if (!range) return 0;
  return Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 864e5) + 1;
}
