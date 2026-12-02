// 🎬 TikTok жарысы — тек «media» рөлі (Media team тимлиді).
//
//   GET    /api/tiktok/overview?month=YYYY-MM   рейтинг + күнтізбе + видеолар + анализ
//   GET    /api/tiktok/departments              бөлімдер тізімі
//   POST   /api/tiktok/departments              бөлім қосу
//   PUT    /api/tiktok/departments/:id          өзгерту
//   DELETE /api/tiktok/departments/:id          өшіру (видеоларымен бірге)
//   POST   /api/tiktok/sync {month}             Apify-ды іске қосу
//   GET    /api/tiktok/sync/:id                 күйін тексеру (дайын болса — базаға жазады)
//   PUT    /api/tiktok/scores/:month/:deptId    жюри ұпайлары
//   POST   /api/tiktok/analysis {month}         Gemini анализі (айына сақталады)
//   GET    /api/tiktok/apify                    токен күйі + аккаунт шығыны (токеннің өзі қайтпайды)
//   PUT    /api/tiktok/apify {token}            жаңа токен (алдымен Apify-да тексеріледі)
//   DELETE /api/tiktok/apify                    сайттағы токенді өшіру (Railway-дегіге қайту)

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const pool = require('../config/db');
const S = require('../tiktok/scoring');
const apify = require('../tiktok/apify');
const { computeInsights, generateAnalysis } = require('../tiktok/insights');
const { coalesce, bytesCache } = require('../utils/coalesce');
const { GeminiError } = require('../custdev/gemini');

const RUN_STALE_MS = 20 * 60 * 1000; // одан ұзақ «running» болса — қайта іске қосуға рұқсат

const APIFY_KEY = 'apify_token';

async function siteToken() {
  const { rows } = await pool.query('SELECT value, updated_at FROM app_settings WHERE key = $1', [APIFY_KEY]);
  return rows[0] || null;
}
apify.setTokenSource(async () => (await siteToken())?.value || null);

// Токенді ешқашан толық көрсетпейміз — тек соңғы 4 таңбасы.
const maskToken = (t) => (t ? `••••••${String(t).slice(-4)}` : null);

const requireMedia = (req, res, next) => {
  if (req.user?.role !== 'media') return res.status(403).json({ error: 'Тек Media team тимлидіне рұқсат' });
  next();
};

const asyncRoute = (fn) => (req, res, next) => fn(req, res, next).catch((err) => {
  if (err instanceof apify.ApifyError) {
    const msg = err.code === 'limit'
      ? 'Apify лимиті таусылды — Apify баптауына жаңа аккаунттың токенін енгізіңіз немесе келесі есеп кезеңін күтіңіз.'
      : err.message;
    const status = err.code === 'no_token' ? 503 : err.code === 'bad_token' ? 400 : 502;
    return res.status(status).json({ error: msg, code: err.code });
  }
  if (err instanceof GeminiError) {
    return res.status(err.code === 'no_key' ? 503 : 502).json({ error: err.message });
  }
  console.error('TikTok маршруты қатесі:', err.message);
  res.status(500).json({ error: 'Сервер қатесі: ' + err.message });
});

// Бөлімнің TikTok авасы. <img> сұранысы токен жібере алмайды, ал ава —
// TikTok-тағы ашық ақпарат, сондықтан бұл жол авторизациясыз.
router.get('/avatars/:id', asyncRoute(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const a = await avatarOnce(id, async () => (await pool.query('SELECT avatar, avatar_type FROM tiktok_departments WHERE id = $1', [id])).rows[0]);
  if (!a?.avatar) return res.status(404).end();
  res.set('Content-Type', a.avatar_type || 'image/jpeg');
  res.set('Cache-Control', 'public, max-age=604800, immutable'); // URL-де ?v= нұсқасы бар
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(a.avatar);
}));

// Мұқаба өзгермейді, сондықтан жадта ұстаймыз (24 МБ-қа дейін).
const coverCache = bytesCache(24 * 1024 * 1024);
const coverOnce = coalesce();
const avatarOnce = coalesce();
const reportOnce = coalesce();

// Видео мұқабасы — ава сияқты ашық ақпарат, <img> үшін авторизациясыз.
router.get('/covers/:id', asyncRoute(async (req, res) => {
  const id = String(req.params.id || '').slice(0, 40);
  const c = coverCache.get(id) || await coverOnce(id, async () => {
    const { rows } = await pool.query('SELECT cover, cover_type FROM tiktok_videos WHERE id = $1', [id]);
    if (rows[0]?.cover) coverCache.set(id, rows[0], rows[0].cover.length);
    return rows[0];
  });
  if (!c?.cover) return res.status(404).end();
  res.set('Content-Type', c.cover_type || 'image/jpeg');
  res.set('Cache-Control', 'public, max-age=2592000, immutable'); // видео мұқабасы өзгермейді
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(c.cover);
}));

// Кіру бетіне: айдың видеолары (?limit=, әдепкі 3, ең көбі 24).
// Авторизациясыз — тек TikTok-та ашық тұрған мәлімет: бөлім атауы,
// қаралым, сілтеме, мұқабаның бар-жоғы. Ұпай, жюри т.б. мұнда жоқ.
// Осы айда видео болмаса — өткен айдікі.
router.get('/public/top-videos', asyncRoute(async (req, res) => {
  const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 3));
  // Алдымен әр бөлімнің ең көп қаралған бір видеосы (барлық бөлім көрінсін),
  // сосын қалған орынды жалпы қаралым бойынша толтырамыз.
  const pickTop = async (month) => {
    const { start, end } = S.monthRange(month);
    const { rows } = await pool.query(
      `SELECT v.id, v.views, v.url, d.name AS department, (v.cover IS NOT NULL) AS has_cover,
              row_number() OVER (PARTITION BY v.department_id ORDER BY v.views DESC) AS rn
       FROM tiktok_videos v JOIN tiktok_departments d ON d.id = v.department_id
       WHERE v.post_day BETWEEN $1 AND $2 AND d.active AND NOT d.is_team_account`, [start, end]
    );
    const byViews = (a, b) => Number(b.views) - Number(a.views);
    const best = rows.filter((r) => Number(r.rn) === 1).sort(byViews);
    const rest = rows.filter((r) => Number(r.rn) > 1).sort(byViews);
    return [...best, ...rest].slice(0, limit).sort(byViews);
  };
  const month = S.currentMonth();
  let rows = await pickTop(month);
  if (!rows.length) {
    const [y, m] = month.split('-').map(Number);
    const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
    rows = await pickTop(prev);
  }
  backfillCovers(rows).catch(() => {}); // фонда, жауапты күтпейміз
  res.set('Cache-Control', 'public, max-age=300');
  res.json(rows.map((r) => ({ id: r.id, department: r.department, views: Number(r.views), url: r.url, hasCover: r.has_cover })));
}));

// ── Бөлісу сілтемесі (жюри мен бөлімдерге) ──
// Құпия токен app_settings-те; сілтемені білетін адам логинсіз ашады.
// Беттегі мәлімет — тек TikTok-та ашық сандар: видео, қаралым, жариялау
// күндері. Ұпай, жюри бағасы, түзетулер мұнда ЖОҚ.
const SHARE_KEY = 'tiktok_share_token';
const newShareToken = () => crypto.randomBytes(18).toString('base64url');
async function shareToken() {
  const { rows } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [SHARE_KEY]);
  return rows[0]?.value || null;
}
const sameToken = (a, b) => {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

router.get('/public/report/:token', asyncRoute(async (req, res) => {
  const stored = await shareToken();
  if (!stored || !sameToken(req.params.token, stored)) return res.status(404).json({ error: 'Сілтеме жарамсыз немесе ескірген' });
  const month = S.isMonth(req.query.month) ? String(req.query.month) : S.currentMonth();
  res.set('X-Robots-Tag', 'noindex');
  const report = await reportOnce(month, () => buildReport(month));
  res.set('Cache-Control', 'private, max-age=60');
  res.json(report);
}));

async function buildReport(month) {
  const window = S.scoringWindow(month);
  const { depts, videos, jury, overrides } = await loadMonth(month);
  const competing = depts.filter((d) => !d.is_team_account && d.active)
    .map((d) => ({ id: d.id, name: d.name, username: d.username, teamTag: d.team_tag }));
  // Ай біткенше бағалар жабық: тек ашық сандар. Ай біткен соң — қорытынды
  // рейтинг (орын, ұпай, құрамы) те көрінеді.
  const finished = !window.isCurrent && window.effectiveEnd >= window.end;
  const board = finished
    ? S.buildLeaderboard({ departments: competing, videos, jury, overrides, window })
    : S.buildLeaderboard({ departments: competing, videos, window });
  const byDept = {};
  videos.filter((v) => !v.isTeam).forEach((v) => { (byDept[v.departmentId] ||= []).push(v); });
  const avatar = Object.fromEntries(depts.map((d) => [d.id, deptOut(d).avatarVersion]));
  const departments = board.map((r) => ({
    id: r.departmentId, name: r.name, username: r.username, avatarVersion: avatar[r.departmentId] || null,
    videoCount: r.videoCount, totalViews: r.totalViews, avgViews: r.avgViews,
    postedWorkdays: r.postedWorkdays, totalWorkdays: r.totalWorkdays,
    ...(finished ? {
      result: {
        place: r.place, total: r.total,
        stability: r.scores.stability, statistics: r.scores.statistics,
        jury: Math.round(Object.entries(r.jury).reduce((a, [k, x]) => a + (k === 'bonus' ? 0 : Number(x) || 0), 0) * 10) / 10,
        bonus: Number(r.jury.bonus) || 0,
      },
    } : {}),
    videos: (byDept[r.departmentId] || []).sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1)).map((v) => ({
      id: v.id, postedAt: v.postedAt, views: v.views, likes: v.likes, comments: v.comments, shares: v.shares,
      url: v.url, hasCover: v.hasCover,
    })),
  })).sort((a, b) => b.totalViews - a.totalViews || a.name.localeCompare(b.name));
  if (finished) departments.sort((a, b) => a.result.place - b.result.place || b.totalViews - a.totalViews);
  return {
    month, isCurrent: window.isCurrent, finished, workdays: window.workdays.length,
    totals: { videos: departments.reduce((a, d) => a + d.videoCount, 0), views: departments.reduce((a, d) => a + d.totalViews, 0) },
    departments,
  };
}

// Бөлімдердің TikTok парақшалары (кіру беті мен Google үшін) — тек атауы,
// @username және TikTok сілтемесі: бәрі TikTok-та ашық.
router.get('/public/departments', asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, name, username, avatar_updated_at, (avatar IS NOT NULL) AS has_avatar
     FROM tiktok_departments WHERE active ORDER BY is_team_account DESC, name`
  );
  res.set('Cache-Control', 'public, max-age=600');
  res.json(rows.map((d) => ({
    id: d.id, name: d.name, username: d.username, url: `https://www.tiktok.com/@${d.username}`,
    avatarVersion: d.has_avatar && d.avatar_updated_at ? new Date(d.avatar_updated_at).getTime() : null,
  })));
}));

// Мұқабалардың жағдайы (тек сандар мен қате түрлері — құпия ештеңе жоқ)
router.get('/public/covers-status', asyncRoute(async (req, res) => {
  const { start, end } = S.monthRange(S.currentMonth());
  const { rows } = await pool.query(
    `SELECT count(*)::int AS videos, count(cover)::int AS with_cover FROM tiktok_videos WHERE post_day BETWEEN $1 AND $2`, [start, end]
  );
  res.set('Cache-Control', 'no-store');
  res.json({ month: rows[0], lastBackfill: coverDiag, busy: backfillBusy });
}));

router.use(auth, requireMedia);

router.get('/share', asyncRoute(async (req, res) => {
  let token = await shareToken();
  if (!token) {
    token = newShareToken();
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,NOW())
       ON CONFLICT (key) DO NOTHING`, [SHARE_KEY, token, req.user.id]
    );
    token = await shareToken();
  }
  res.json({ token });
}));

router.post('/share/rotate', asyncRoute(async (req, res) => {
  const token = newShareToken();
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [SHARE_KEY, token, req.user.id]
  );
  res.json({ token });
}));

/* ───────────── Бөлімдер ───────────── */

const cleanUsername = (u) => String(u || '').trim().replace(/^https?:\/\/(www\.)?tiktok\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
const cleanTag = (t) => String(t || '').trim().replace(/^#/, '').toLowerCase();

const deptOut = (d) => ({
  id: d.id, name: d.name, username: d.username, teamTag: d.team_tag || '',
  isTeamAccount: d.is_team_account, active: d.active,
  // Ава болса — нұсқасы (уақыты), фронтенд кэшті жаңарту үшін URL-ге қосады
  avatarVersion: d.has_avatar && d.avatar_updated_at ? new Date(d.avatar_updated_at).getTime() : null,
});

function validateDept(body) {
  const errors = [];
  const name = String(body.name || '').trim();
  const username = cleanUsername(body.username);
  const teamTag = cleanTag(body.teamTag);
  const isTeamAccount = Boolean(body.isTeamAccount);
  if (!isTeamAccount && (!name || name.length > 120)) errors.push('Бөлім атауын жазыңыз (120 таңбаға дейін)');
  if (!/^[a-z0-9._]{2,32}$/.test(username)) errors.push('TikTok username дұрыс емес (мыс: juz40_fizika)');
  if (teamTag && !/^[\p{L}\p{N}_]{2,60}$/u.test(teamTag)) errors.push('Хештег дұрыс емес (бос орынсыз, мыс: juz40_fizika)');
  return { errors, value: { name: name || 'Juz40_team', username, teamTag: teamTag || null, isTeamAccount } };
}

async function listDepartments() {
  // avatar (BYTEA) бағанын тартпаймыз — тек бар-жоғын
  const { rows } = await pool.query(
    `SELECT id, name, username, team_tag, is_team_account, active, created_at, avatar_updated_at,
            (avatar IS NOT NULL) AS has_avatar
     FROM tiktok_departments ORDER BY is_team_account, name`
  );
  return rows;
}

router.get('/departments', asyncRoute(async (req, res) => {
  res.json((await listDepartments()).map(deptOut));
}));

router.post('/departments', asyncRoute(async (req, res) => {
  const v = validateDept(req.body);
  if (v.errors.length) return res.status(400).json({ error: v.errors.join('; ') });
  if (v.value.isTeamAccount) {
    const { rows } = await pool.query('SELECT id FROM tiktok_departments WHERE is_team_account');
    if (rows.length) return res.status(400).json({ error: 'Juz40_team аккаунты бұрыннан қосылған' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO tiktok_departments (name, username, team_tag, is_team_account) VALUES ($1,$2,$3,$4) RETURNING *`,
      [v.value.name, v.value.username, v.value.teamTag, v.value.isTeamAccount]
    );
    res.status(201).json(deptOut(rows[0]));
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Бұл аккаунт бұрыннан тізімде бар' });
    throw err;
  }
}));

router.put('/departments/:id', asyncRoute(async (req, res) => {
  const { rows: cur } = await pool.query('SELECT * FROM tiktok_departments WHERE id = $1', [Number(req.params.id) || 0]);
  if (!cur.length) return res.status(404).json({ error: 'Бөлім табылмады' });
  const v = validateDept({ ...deptOut(cur[0]), ...req.body, isTeamAccount: cur[0].is_team_account });
  if (v.errors.length) return res.status(400).json({ error: v.errors.join('; ') });
  const active = req.body.active === undefined ? cur[0].active : Boolean(req.body.active);
  try {
    const { rows } = await pool.query(
      `UPDATE tiktok_departments SET name=$1, username=$2, team_tag=$3, active=$4 WHERE id=$5 RETURNING *`,
      [v.value.name, v.value.username, v.value.teamTag, active, cur[0].id]
    );
    res.json(deptOut(rows[0]));
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Бұл аккаунт бұрыннан тізімде бар' });
    throw err;
  }
}));

router.delete('/departments/:id', asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM tiktok_departments WHERE id = $1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
}));

/* ───────────── Apify токені ───────────── */

async function apifyStatus() {
  const site = await siteToken();
  const env = process.env.APIFY_TOKEN || null;
  const active = site?.value || env;
  const out = {
    configured: Boolean(active),
    source: site ? 'site' : env ? 'env' : null,
    masked: maskToken(active),
    updatedAt: site?.updated_at || null,
    account: null,
    accountError: null,
  };
  if (active) {
    try {
      out.account = await apify.accountInfo();
    } catch (err) {
      out.accountError = err.message;
    }
  }
  return out;
}

router.get('/apify', asyncRoute(async (req, res) => {
  res.json(await apifyStatus());
}));

router.put('/apify', asyncRoute(async (req, res) => {
  const t = String(req.body.token || '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(t)) {
    return res.status(400).json({ error: 'Токен дұрыс емес: Apify Console → Settings → API & Integrations бетінен көшіріңіз' });
  }
  // Сақтамас бұрын жұмыс істейтінін тексереміз — қате токен ескісін алмастырмасын
  await apify.accountInfo({ tokenOverride: t });
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [APIFY_KEY, t, req.user.id]
  );
  res.json(await apifyStatus());
}));

router.delete('/apify', asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM app_settings WHERE key = $1', [APIFY_KEY]);
  res.json(await apifyStatus());
}));

/* ───────────── Синхрон (Apify) ───────────── */

const syncOut = (s) => s && ({
  id: s.id, month: s.month.trim(), status: s.status, videoCount: s.video_count,
  error: s.error_message, startedAt: s.started_at, finishedAt: s.finished_at,
});

router.post('/sync', asyncRoute(async (req, res) => {
  const month = String(req.body.month || S.currentMonth());
  if (!S.isMonth(month)) return res.status(400).json({ error: 'Ай форматы YYYY-MM' });
  const win = S.scoringWindow(month);
  if (win.effectiveEnd < win.start) return res.status(400).json({ error: 'Бұл ай әлі басталған жоқ' });

  // Бір айға бір уақытта бір ғана run — қос басу екі есе төлетпесін.
  const { rows: running } = await pool.query(
    `SELECT * FROM tiktok_syncs WHERE month=$1 AND status IN ('running','ingesting') AND started_at > NOW() - ($2 || ' milliseconds')::interval
     ORDER BY id DESC LIMIT 1`, [month, String(RUN_STALE_MS)]
  );
  if (running.length) return res.json(syncOut(running[0]));

  const depts = (await listDepartments()).filter((d) => d.active);
  if (!depts.length) return res.status(400).json({ error: 'Алдымен бөлімдердің TikTok аккаунттарын қосыңыз' });

  const usernames = depts.map((d) => d.username);
  const run = await apify.startRun(usernames, win.start, win.effectiveEnd);
  // Бекітілген видеолар бөлек алынады. Бұл run сәтсіз болса да негізгі
  // синхрон тоқтамайды — тек бекітілгендер келмей қалады.
  let pinned = null;
  try {
    pinned = await apify.startPinnedRun(usernames);
  } catch (err) {
    console.warn('TikTok: бекітілген видеолар run-ы басталмады:', err.message);
  }
  const { rows } = await pool.query(
    `INSERT INTO tiktok_syncs (month, run_id, dataset_id, pinned_run_id, pinned_dataset_id, started_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [month, run.runId, run.datasetId, pinned?.runId || null, pinned?.datasetId || null, req.user.id]
  );
  res.status(201).json(syncOut(rows[0]));
}));

const toArray = (x) => (Array.isArray(x) ? x : []);

async function ingest(sync, datasetId, pinnedDatasetId = null) {
  const main = toArray(await apify.fetchItems(datasetId));
  const items = [...main];
  if (pinnedDatasetId) {
    try {
      items.push(...toArray(await apify.fetchItems(pinnedDatasetId)));
    } catch (err) {
      console.warn('TikTok: бекітілген видеолар алынбады:', err.message);
    }
  }
  const { start, end } = S.monthRange(sync.month.trim());
  const depts = await listDepartments();
  const byUser = new Map(depts.map((d) => [d.username, d.id]));
  const { rows: had } = await pool.query(
    'SELECT username, count(*)::int AS n FROM tiktok_videos WHERE post_day BETWEEN $1 AND $2 GROUP BY username', [start, end]
  );
  const missing = apify.incompleteProfiles(main, depts.filter((d) => d.active).map((d) => d.username),
    Object.fromEntries(had.map((r) => [r.username, r.n])));
  const warning = missing.length
    ? `Толық келмеген болуы мүмкін: ${missing.map((u) => `@${u}`).join(', ')}. Бірнеше минуттан кейін қайта жаңартыңыз.`.slice(0, 480)
    : null;
  const seen = new Set();
  const avatars = new Map(); // username → сурет сілтемесі
  const covers = []; // { id, departmentId, postedAt, url }
  let n = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const raw of items) {
      const v = apify.normalizeItem(raw);
      if (v?.avatar && byUser.has(v.username) && !avatars.has(v.username)) avatars.set(v.username, v.avatar);
      if (!v || seen.has(v.id) || !byUser.has(v.username) || v.postDay < start || v.postDay > end) continue;
      seen.add(v.id);
      if (v.cover) covers.push({ id: v.id, departmentId: byUser.get(v.username), postedAt: v.postedAt, views: v.views, url: v.cover });
      await client.query(
        `INSERT INTO tiktok_videos (id, department_id, username, posted_at, post_day, views, likes, comments, shares,
           duration_sec, music_original, music_name, caption, hashtags, mentions, url, fetched_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
         ON CONFLICT (id) DO UPDATE SET department_id=EXCLUDED.department_id, views=EXCLUDED.views, likes=EXCLUDED.likes,
           comments=EXCLUDED.comments, shares=EXCLUDED.shares, caption=EXCLUDED.caption, hashtags=EXCLUDED.hashtags,
           mentions=EXCLUDED.mentions, duration_sec=EXCLUDED.duration_sec, music_original=EXCLUDED.music_original,
           music_name=EXCLUDED.music_name, fetched_at=NOW()`,
        [v.id, byUser.get(v.username), v.username, v.postedAt, v.postDay, v.views, v.likes, v.comments, v.shares,
          v.durationSec || null, v.musicOriginal, v.musicName, v.caption, v.hashtags, v.mentions, v.url]
      );
      n += 1;
    }
    await client.query(
      `UPDATE tiktok_syncs SET status='done', video_count=$1, error_message=$3, finished_at=NOW() WHERE id=$2`, [n, sync.id, warning]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  await refreshAvatars(avatars, byUser);
  await saveCovers(covers);
}

// Мұқабаларды сақтаймыз: әр бөлімнің ең соңғы COVERS_PER_DEPT видеосы
// (шағын карта үшін) + әр бөлімнің ең көп қаралған видеосы + айдың ең көп
// қаралған COVERS_TOP видеосы (кіру бетіндегі пленка үшін). Бұрын сақталғанын қайта жүктемейміз; жүктелмесе —
// мұқабасыз шығады. TikTok сілтемелерінің мерзімі бітетіндіктен, тек
// синхрон кезінде (сілтеме жаңа кезде) жүктейміз.
const COVERS_PER_DEPT = 3;
const COVERS_TOP = 24; // кіру бетіндегі пленкадағы видеолар саны
async function saveCovers(covers) {
  const byDept = new Map();
  for (const c of covers) {
    if (!byDept.has(c.departmentId)) byDept.set(c.departmentId, []);
    byDept.get(c.departmentId).push(c);
  }
  const latest = [...byDept.values()].flatMap((list) => [...list]
    .sort((a, b) => (a.postedAt < b.postedAt ? 1 : -1)).slice(0, COVERS_PER_DEPT));
  const byViews = (a, b) => (b.views || 0) - (a.views || 0);
  // Пленкадағыдай: әр бөлімнің ең көп қаралған видеосы + жалпы топ
  const bestPerDept = [...byDept.values()].map((list) => [...list].sort(byViews)[0]);
  const top = [...covers].sort(byViews).slice(0, COVERS_TOP);
  const pick = [...new Map([...latest, ...bestPerDept, ...top].map((c) => [c.id, c])).values()];
  if (!pick.length) return;
  const { rows: have } = await pool.query('SELECT id FROM tiktok_videos WHERE id = ANY($1) AND cover IS NOT NULL', [pick.map((c) => c.id)]);
  const done = new Set(have.map((r) => r.id));
  await downloadCovers(pick.filter((c) => !done.has(c.id)));
}

// Мұқабаларды 4-тен параллель жүктеп сақтайды (CDN-ді бірден 40 сұраныспен
// тұншықтырмас үшін). Сәтсіздерін себебімен логқа жазады.
async function downloadCovers(list) {
  let ok = 0; const failed = [];
  const queue = [...list];
  const worker = async () => {
    while (queue.length) {
      const c = queue.shift();
      const img = await apify.downloadImage(c.url);
      if (!img) { failed.push(apify.imageError()); continue; }
      try {
        await pool.query('UPDATE tiktok_videos SET cover=$1, cover_type=$2 WHERE id=$3', [img.data, img.type, c.id]);
        ok += 1;
      } catch (err) { failed.push(err.message); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  if (list.length) console.log(`TikTok мұқабалар: ${ok}/${list.length} сақталды${failed.length ? `; қателер: ${[...new Set(failed)].join(', ')}` : ''}`);
  return ok;
}

// Пленкадағы видеолардың мұқабасы жоқ болса, толтырамыз. Алдымен TikTok
// видео бетінің өзінен (тегін, шағын 270×480 сурет), болмағанын — Apify-дан
// (postURLs). Фонда, бір уақытта біреу, 10 минутта бір реттен жиі емес.
// Нәтиже coverDiag-та — /public/covers-status арқылы көруге болады.
const BACKFILL_COOLDOWN_MS = 10 * 60 * 1000;
let backfillBusy = false;
let backfillAt = 0;
let coverDiag = null;
async function saveCover(id, img) {
  await pool.query('UPDATE tiktok_videos SET cover=$1, cover_type=$2 WHERE id=$3', [img.data, img.type, id]);
}
async function backfillCovers(videoRows) {
  const missing = videoRows.filter((r) => !r.has_cover && r.url).slice(0, 24);
  if (!missing.length || backfillBusy || Date.now() - backfillAt < BACKFILL_COOLDOWN_MS) return;
  backfillBusy = true;
  backfillAt = Date.now();
  const diag = { at: new Date().toISOString(), tried: missing.length, viaPage: 0, viaApify: 0, errors: [] };
  try {
    // 1) TikTok бетінен
    const queue = [...missing];
    const left = [];
    const worker = async () => {
      while (queue.length) {
        const r = queue.shift();
        const url = await apify.coverFromPage(r.url);
        const img = url && await apify.downloadImage(url);
        if (img) { await saveCover(r.id, img).then(() => { diag.viaPage += 1; }).catch((e) => diag.errors.push(e.message)); }
        else { left.push(r); diag.errors.push(apify.imageError()); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));

    // 2) Қалғанын — Apify арқылы
    if (left.length) {
      try {
        let run = await apify.startPostsRun(left.map((r) => r.url));
        for (let i = 0; i < 18 && ['READY', 'RUNNING'].includes(run.status); i += 1) {
          await new Promise((r) => setTimeout(r, 10000));
          run = { ...run, ...(await apify.getRun(run.runId)) };
        }
        if (run.status === 'SUCCEEDED') {
          const want = new Set(left.map((r) => String(r.id)));
          const found = [];
          for (const raw of toArray(await apify.fetchItems(run.datasetId))) {
            const v = apify.normalizeItem(raw);
            if (v?.cover && want.has(v.id)) found.push({ id: v.id, url: v.cover });
          }
          diag.viaApify = await downloadCovers(found);
        } else diag.errors.push(`Apify ${run.status}`);
      } catch (err) {
        diag.errors.push(`Apify: ${err.message}`);
      }
    }
  } catch (err) {
    diag.errors.push(err.message);
  } finally {
    diag.errors = [...new Set(diag.errors.filter(Boolean))].slice(0, 8);
    coverDiag = diag;
    console.log('TikTok мұқаба толтыру:', JSON.stringify(diag));
    backfillBusy = false;
  }
}

// Аваларды жаңарту — синхронның қосымша бөлігі: жүктелмесе, ескісі қалады.
async function refreshAvatars(avatars, byUser) {
  await Promise.all([...avatars].map(async ([username, url]) => {
    const img = await apify.downloadAvatar(url);
    if (!img) return;
    await pool.query(
      'UPDATE tiktok_departments SET avatar=$1, avatar_type=$2, avatar_updated_at=NOW() WHERE id=$3',
      [img.data, img.type, byUser.get(username)]
    ).catch((err) => console.warn('TikTok: ава сақталмады:', err.message));
  }));
}

router.get('/sync/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM tiktok_syncs WHERE id = $1', [Number(req.params.id) || 0]);
  if (!rows.length) return res.status(404).json({ error: 'Синхрон табылмады' });
  const sync = rows[0];
  if (sync.status !== 'running') return res.json(syncOut(sync));

  const run = await apify.getRun(sync.run_id);
  if (['READY', 'RUNNING'].includes(run.status)) return res.json(syncOut(sync));

  if (run.status !== 'SUCCEEDED') {
    const { rows: upd } = await pool.query(
      `UPDATE tiktok_syncs SET status='failed', error_message=$1, finished_at=NOW() WHERE id=$2 RETURNING *`,
      [`Apify жұмысы аяқталмады: ${run.status}`, sync.id]
    );
    return res.json(syncOut(upd[0]));
  }

  // Бекітілген видеолар run-ы әлі жүріп жатса — күтеміз. Сәтсіз болса
  // немесе тексеру қате берсе, оны елемей негізгі деректерді жазамыз.
  let pinnedDatasetId = null;
  if (sync.pinned_run_id) {
    try {
      const pinned = await apify.getRun(sync.pinned_run_id);
      if (['READY', 'RUNNING'].includes(pinned.status)) return res.json(syncOut(sync));
      if (pinned.status === 'SUCCEEDED') pinnedDatasetId = pinned.datasetId || sync.pinned_dataset_id;
    } catch (err) {
      console.warn('TikTok: бекітілген видеолар run-ы тексерілмеді:', err.message);
    }
  }

  // Бір сұраныс қана жазсын: running → ingesting ауысуын атомды түрде аламыз.
  const { rows: claimed } = await pool.query(
    `UPDATE tiktok_syncs SET status='ingesting' WHERE id=$1 AND status='running' RETURNING *`, [sync.id]
  );
  if (!claimed.length) {
    const { rows: now } = await pool.query('SELECT * FROM tiktok_syncs WHERE id = $1', [sync.id]);
    return res.json(syncOut(now[0]));
  }
  try {
    await ingest(claimed[0], run.datasetId || sync.dataset_id, pinnedDatasetId);
  } catch (err) {
    await pool.query(
      `UPDATE tiktok_syncs SET status='failed', error_message=$1, finished_at=NOW() WHERE id=$2`,
      [String(err.message).slice(0, 480), sync.id]
    );
    throw err;
  }
  const { rows: done } = await pool.query('SELECT * FROM tiktok_syncs WHERE id = $1', [sync.id]);
  res.json(syncOut(done[0]));
}));

/* ───────────── Шолу ───────────── */

const videoOut = (v, teamIds) => ({
  id: v.id,
  departmentId: v.department_id,
  isTeam: teamIds.has(v.department_id),
  username: v.username,
  postedAt: v.posted_at,
  postDay: v.day, // SQL-де ::text — node-pg DATE-ті жергілікті уақыт белдеуімен Date-ке айналдырмасын
  views: Number(v.views), likes: Number(v.likes), comments: Number(v.comments), shares: Number(v.shares),
  durationSec: v.duration_sec, musicOriginal: v.music_original, musicName: v.music_name,
  caption: v.caption, hashtags: v.hashtags || [], mentions: v.mentions || [], url: v.url,
  hasCover: Boolean(v.has_cover),
});

const JURY_COLUMNS = { creativity: 'creativity', ethics: 'ethics', crossDept: 'cross_dept', activity: 'activity', teamAccount: 'team_account', bonus: 'bonus' };

async function loadMonth(month) {
  const { start, end } = S.monthRange(month);
  const depts = await listDepartments();
  const teamIds = new Set(depts.filter((d) => d.is_team_account).map((d) => d.id));
  const { rows: vrows } = await pool.query(
    `SELECT id, department_id, username, posted_at, post_day::text AS day, views, likes, comments, shares,
            duration_sec, music_original, music_name, caption, hashtags, mentions, url,
            (cover IS NOT NULL) AS has_cover
     FROM tiktok_videos WHERE post_day BETWEEN $1 AND $2 ORDER BY posted_at`, [start, end]
  );
  const videos = vrows.map((v) => videoOut(v, teamIds));
  const { rows: srows } = await pool.query('SELECT * FROM tiktok_scores WHERE month = $1', [month]);
  const jury = {};
  const overrides = {};
  const num = (x) => (x === null || x === undefined ? null : Number(x));
  srows.forEach((s) => {
    jury[s.department_id] = Object.fromEntries(Object.entries(JURY_COLUMNS)
      .map(([k, col]) => [k, num(s[col])]));
    overrides[s.department_id] = { stability: num(s.stability_override), statistics: num(s.statistics_override) };
  });
  return { depts, videos, jury, overrides, teamIds };
}

router.get('/overview', asyncRoute(async (req, res) => {
  const month = String(req.query.month || S.currentMonth());
  if (!S.isMonth(month)) return res.status(400).json({ error: 'Ай форматы YYYY-MM' });
  const window = S.scoringWindow(month);
  const { depts, videos, jury, overrides } = await loadMonth(month);

  const competing = depts.filter((d) => !d.is_team_account && d.active)
    .map((d) => ({ id: d.id, name: d.name, username: d.username, teamTag: d.team_tag }));
  // Кабинет шапкасындағы пленка үшін: мұқабасы жоқ үздік видеоларды фонда толтырамыз
  if (window.isCurrent) {
    const top = [...videos].filter((v) => !v.isTeam).sort((x, y) => y.views - x.views).slice(0, 24);
    backfillCovers(top.map((v) => ({ id: v.id, url: v.url, has_cover: v.hasCover }))).catch(() => {});
  }
  const leaderboard = S.enrichLeaderboard(
    S.buildLeaderboard({ departments: competing, videos, jury, overrides, window }),
    { departments: competing, videos, jury, overrides, window }
  );
  const insights = computeInsights(videos.filter((v) => competing.some((d) => d.id === v.departmentId)));

  const [{ rows: syncRows }, { rows: analysisRows }] = await Promise.all([
    pool.query('SELECT * FROM tiktok_syncs WHERE month = $1 ORDER BY id DESC LIMIT 1', [month]),
    pool.query('SELECT * FROM tiktok_analyses WHERE month = $1', [month]),
  ]);

  res.json({
    month,
    window: { start: window.start, end: window.end, effectiveEnd: window.effectiveEnd, workdays: window.workdays, isCurrent: window.isCurrent },
    allDays: S.monthRange(month),
    departments: depts.map(deptOut),
    leaderboard,
    juryFields: S.JURY_FIELDS,
    videos,
    insights: { overall: insights.overall, dimensions: insights.dimensions },
    lastSync: syncOut(syncRows[0]) || null,
    analysis: analysisRows[0]
      ? { ...analysisRows[0].content, createdAt: analysisRows[0].created_at, videoCount: analysisRows[0].video_count }
      : null,
  });
}));

/* ───────────── Жюри ───────────── */

// Тұрақтылық пен Статистиканы жүйе өзі есептейді; тимлид керек болса
// қолмен түзете алады (null — автомат мәнге қайту).
const OVERRIDE_FIELDS = [
  { key: 'stabilityOverride', label: 'Тұрақтылық', column: 'stability_override' },
  { key: 'statisticsOverride', label: 'Статистика', column: 'statistics_override' },
];

router.put('/scores/:month/:deptId', asyncRoute(async (req, res) => {
  const month = String(req.params.month);
  const deptId = Number(req.params.deptId);
  if (!S.isMonth(month)) return res.status(400).json({ error: 'Ай форматы YYYY-MM' });
  const { rows: d } = await pool.query('SELECT id FROM tiktok_departments WHERE id=$1 AND NOT is_team_account', [deptId || 0]);
  if (!d.length) return res.status(404).json({ error: 'Бөлім табылмады' });

  const parse = (raw, label, max) => {
    if (raw === null || raw === '' || raw === undefined) return { value: null };
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > max) return { error: `«${label}» 0–${max} аралығында болуы керек` };
    return { value: Math.round(n * 10) / 10 };
  };

  const values = {};
  for (const f of [...S.JURY_FIELDS, ...OVERRIDE_FIELDS.map((o) => ({ ...o, max: 10 }))]) {
    const { value, error } = parse(req.body[f.key], f.label, f.max);
    if (error) return res.status(400).json({ error });
    values[f.key] = value;
  }
  await pool.query(
    `INSERT INTO tiktok_scores (month, department_id, creativity, ethics, cross_dept, activity, team_account, bonus,
                                stability_override, statistics_override, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
     ON CONFLICT (month, department_id) DO UPDATE SET creativity=EXCLUDED.creativity, ethics=EXCLUDED.ethics,
       cross_dept=EXCLUDED.cross_dept, activity=EXCLUDED.activity, team_account=EXCLUDED.team_account,
       bonus=EXCLUDED.bonus, stability_override=EXCLUDED.stability_override,
       statistics_override=EXCLUDED.statistics_override, updated_by=EXCLUDED.updated_by, updated_at=NOW()`,
    [month, deptId, values.creativity, values.ethics, values.crossDept, values.activity, values.teamAccount, values.bonus,
      values.stabilityOverride, values.statisticsOverride, req.user.id]
  );
  const jury = Object.fromEntries(S.JURY_FIELDS.map((f) => [f.key, values[f.key]]));
  res.json({ ok: true, jury, override: { stability: values.stabilityOverride, statistics: values.statisticsOverride } });
}));

/* ───────────── ИИ анализі ───────────── */

router.post('/analysis', asyncRoute(async (req, res) => {
  const month = String(req.body.month || S.currentMonth());
  if (!S.isMonth(month)) return res.status(400).json({ error: 'Ай форматы YYYY-MM' });
  const window = S.scoringWindow(month);
  const { depts, videos, jury, overrides } = await loadMonth(month);
  const competing = depts.filter((d) => !d.is_team_account && d.active)
    .map((d) => ({ id: d.id, name: d.name, username: d.username, teamTag: d.team_tag }));
  const own = videos.filter((v) => competing.some((d) => d.id === v.departmentId));
  if (own.length < 5) return res.status(400).json({ error: 'Анализге кемінде 5 видео керек — алдымен деректерді жаңартыңыз' });

  const leaderboard = S.buildLeaderboard({ departments: competing, videos, jury, overrides, window });
  const insights = computeInsights(own);
  const departmentsById = Object.fromEntries(competing.map((d) => [d.id, d]));
  const content = await generateAnalysis({ month, leaderboard, insights, departmentsById });

  const { rows } = await pool.query(
    `INSERT INTO tiktok_analyses (month, content, video_count, created_at) VALUES ($1,$2,$3,NOW())
     ON CONFLICT (month) DO UPDATE SET content=EXCLUDED.content, video_count=EXCLUDED.video_count, created_at=NOW()
     RETURNING *`,
    [month, JSON.stringify(content), own.length]
  );
  res.json({ ...rows[0].content, createdAt: rows[0].created_at, videoCount: rows[0].video_count });
}));

module.exports = router;
module.exports._internal = { cleanUsername, validateDept };
